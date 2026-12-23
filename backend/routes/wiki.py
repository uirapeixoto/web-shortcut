"""Wiki de manuais: páginas HTML hierárquicas + imagens enviadas.

O HTML chega já sanitizado pelo cliente (utils/wikiHtml.js) e é sanitizado de
novo na renderização; o backend só guarda, organiza e busca. Imagens chegam
redimensionadas pelo navegador (<= 2 MB) — o limite é revalidado aqui.
"""
import html
import json
import os
import re
import unicodedata
import uuid
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import WikiImage, WikiPage, get_db

UPLOAD_DIR = "upload/wiki"
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_CONTENT_BYTES = 8 * 1024 * 1024
ORPHAN_GRACE = timedelta(hours=24)  # imagem não referenciada só some após esse prazo (permite desfazer)

# Assinaturas (magic bytes) aceitas → (mime, extensão)
_SIGNATURES = [
    (b"\x89PNG\r\n\x1a\n", "image/png", "png"),
    (b"\xff\xd8\xff", "image/jpeg", "jpg"),
    (b"GIF87a", "image/gif", "gif"),
    (b"GIF89a", "image/gif", "gif"),
]
# URL da imagem usa o nome UUID do arquivo (nunca reutilizado, ao contrário do id do SQLite),
# o que permite cache "immutable" sem risco de servir uma imagem antiga.
_IMG_REF = re.compile(r"/api/wiki/images/([0-9a-f-]{36}\.(?:png|jpg|gif|webp))")
_FLOW_ATTR = re.compile(r'data-flow="([^"]*)"')
_TAGS = re.compile(r"<[^>]+>")

router = APIRouter(prefix="/wiki", tags=["wiki"])


def _now() -> str:
    return datetime.utcnow().isoformat()


def _sniff(data: bytes):
    for sig, mime, ext in _SIGNATURES:
        if data.startswith(sig):
            return mime, ext
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", "webp"
    return None, None


def _fold(s: str) -> str:
    """minúsculas e sem acentos — busca 'configuracao' encontra 'Configuração'."""
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


def _plain_text(content: str) -> str:
    """Texto pesquisável: corpo sem tags + rótulos dos fluxos (que vivem em data-flow)."""
    labels = []
    for raw in _FLOW_ATTR.findall(content or ""):
        try:
            flow = json.loads(html.unescape(raw))
            labels += [n.get("label", "") for n in flow.get("nodes", [])]
            labels += [e.get("label", "") for e in flow.get("edges", [])]
            labels.append(flow.get("caption", ""))
        except (ValueError, AttributeError):
            pass
    text = html.unescape(_TAGS.sub(" ", content or ""))
    return re.sub(r"\s+", " ", f"{text} {' '.join(l for l in labels if l)}").strip()


def _summary(p: WikiPage) -> dict:
    return {"id": p.id, "title": p.title, "parent_id": p.parent_id, "position": p.position,
            "icon": p.icon or "", "updated_at": p.updated_at}


def _full(p: WikiPage) -> dict:
    return {**_summary(p), "content": p.content or "", "created_at": p.created_at}


def _get_page(db: Session, page_id: int) -> WikiPage:
    page = db.query(WikiPage).filter(WikiPage.id == page_id).first()
    if not page:
        raise HTTPException(status_code=404, detail="Página não encontrada")
    return page


def _descendant_ids(db: Session, root_id: int) -> set[int]:
    children: dict[int | None, list[int]] = {}
    for pid, parent in db.query(WikiPage.id, WikiPage.parent_id).all():
        children.setdefault(parent, []).append(pid)
    out, stack = set(), [root_id]
    while stack:
        cur = stack.pop()
        if cur in out:
            continue
        out.add(cur)
        stack.extend(children.get(cur, []))
    return out


def _referenced_images(db: Session, exclude: set[int] = frozenset()) -> set[str]:
    names = set()
    for pid, content in db.query(WikiPage.id, WikiPage.content).all():
        if pid not in exclude:
            names.update(_IMG_REF.findall(content or ""))
    return names


def _delete_images(db: Session, images) -> None:
    for img in images:
        path = os.path.join(UPLOAD_DIR, img.filename)
        if os.path.exists(path):
            os.remove(path)
        db.delete(img)


# ── Páginas ───────────────────────────────────────────────────────────

class PageCreate(BaseModel):
    title: str
    parent_id: int | None = None
    icon: str = ""


class PageUpdate(BaseModel):
    title: str
    content: str
    icon: str | None = None
    base_updated_at: str | None = None  # versão que o editor abriu — detecta edição concorrente (outra aba)
    force: bool = False


class PageMove(BaseModel):
    parent_id: int | None = None
    index: int = 0


@router.get("/pages")
def list_pages(db: Session = Depends(get_db)):
    pages = db.query(WikiPage).order_by(WikiPage.parent_id, WikiPage.position, WikiPage.id).all()
    return [_summary(p) for p in pages]


@router.post("/pages")
def create_page(data: PageCreate, db: Session = Depends(get_db)):
    title = data.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Título é obrigatório")
    if data.parent_id is not None:
        _get_page(db, data.parent_id)
    last = (db.query(WikiPage.position).filter(WikiPage.parent_id == data.parent_id)
            .order_by(WikiPage.position.desc()).first())
    now = _now()
    page = WikiPage(title=title, parent_id=data.parent_id, icon=data.icon,
                    position=(last[0] + 1) if last else 0, content="",
                    created_at=now, updated_at=now)
    db.add(page)
    db.commit()
    db.refresh(page)
    return _full(page)


@router.get("/pages/{page_id}")
def get_page(page_id: int, db: Session = Depends(get_db)):
    return _full(_get_page(db, page_id))


@router.put("/pages/{page_id}")
def update_page(page_id: int, data: PageUpdate, db: Session = Depends(get_db)):
    page = _get_page(db, page_id)
    title = data.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Título é obrigatório")
    if len(data.content.encode("utf-8")) > MAX_CONTENT_BYTES:
        raise HTTPException(status_code=413, detail="Conteúdo grande demais (máx. 8 MB)")
    if data.base_updated_at and not data.force and data.base_updated_at != page.updated_at:
        raise HTTPException(status_code=409, detail="A página foi alterada em outro lugar desde que você começou a editar")

    page.title = title
    page.content = data.content
    if data.icon is not None:
        page.icon = data.icon
    page.updated_at = _now()
    db.flush()

    # Limpa imagens desta página que nenhuma página referencia mais (após o prazo de carência)
    limit = (datetime.utcnow() - ORPHAN_GRACE).isoformat()
    candidates = (db.query(WikiImage)
                  .filter(WikiImage.page_id == page_id, WikiImage.created_at < limit).all())
    if candidates:
        used = _referenced_images(db)
        _delete_images(db, [i for i in candidates if i.filename not in used])

    db.commit()
    db.refresh(page)
    return _full(page)


@router.put("/pages/{page_id}/move")
def move_page(page_id: int, data: PageMove, db: Session = Depends(get_db)):
    page = _get_page(db, page_id)
    if data.parent_id is not None:
        _get_page(db, data.parent_id)
        if data.parent_id in _descendant_ids(db, page_id):
            raise HTTPException(status_code=400, detail="Não é possível mover uma página para dentro dela mesma")

    siblings = (db.query(WikiPage)
                .filter(WikiPage.parent_id == data.parent_id, WikiPage.id != page_id)
                .order_by(WikiPage.position, WikiPage.id).all())
    index = max(0, min(data.index, len(siblings)))
    siblings.insert(index, page)
    page.parent_id = data.parent_id
    for pos, p in enumerate(siblings):
        p.position = pos
    db.commit()
    return {"ok": True}


@router.delete("/pages/{page_id}")
def delete_page(page_id: int, db: Session = Depends(get_db)):
    _get_page(db, page_id)
    ids = _descendant_ids(db, page_id)
    # Imagens dessas páginas que outras páginas ainda usam (HTML copiado entre páginas) são preservadas
    still_used = _referenced_images(db, exclude=ids)
    images = db.query(WikiImage).filter(WikiImage.page_id.in_(ids)).all()
    _delete_images(db, [i for i in images if i.filename not in still_used])
    db.query(WikiPage).filter(WikiPage.id.in_(ids)).delete(synchronize_session=False)
    db.commit()
    return {"ok": True, "deleted": len(ids)}


@router.get("/search")
def search(q: str = "", db: Session = Depends(get_db)):
    needle = _fold(q.strip())
    if len(needle) < 2:
        return []
    results = []
    for p in db.query(WikiPage).all():
        text = _plain_text(p.content)
        folded = _fold(text)
        in_title = needle in _fold(p.title)
        pos = folded.find(needle)
        if not in_title and pos < 0:
            continue
        snippet = ""
        if pos >= 0:
            # _fold preserva o comprimento para caracteres latinos comuns, então o índice serve no texto original
            start = max(0, pos - 60)
            snippet = ("…" if start else "") + text[start:pos + len(needle) + 90].strip() + "…"
        results.append({"id": p.id, "title": p.title, "snippet": snippet, "score": 2 if in_title else 1})
    results.sort(key=lambda r: (-r["score"], r["title"].lower()))
    return results[:40]


# ── Imagens ───────────────────────────────────────────────────────────

@router.post("/images")
async def upload_image(file: UploadFile = File(...), page_id: int | None = Form(None),
                       db: Session = Depends(get_db)):
    data = await file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Imagem acima de 2 MB — deveria ter sido redimensionada no navegador")
    mime, ext = _sniff(data)
    if not mime:
        raise HTTPException(status_code=400, detail="Formato não suportado (use PNG, JPEG, GIF ou WebP)")
    filename = f"{uuid.uuid4()}.{ext}"
    with open(os.path.join(UPLOAD_DIR, filename), "wb") as f:
        f.write(data)
    img = WikiImage(page_id=page_id, filename=filename, mime=mime, size=len(data), created_at=_now())
    db.add(img)
    db.commit()
    db.refresh(img)
    return {"id": img.id, "url": f"/api/wiki/images/{filename}", "size": img.size, "mime": mime}


@router.get("/images/{name}")
def get_image(name: str, db: Session = Depends(get_db)):
    img = db.query(WikiImage).filter(WikiImage.filename == name).first()
    path = os.path.join(UPLOAD_DIR, img.filename) if img else ""
    if not img or not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Imagem não encontrada")
    # Imagens são imutáveis (novo upload = novo UUID): cache longo e privado
    return FileResponse(path, media_type=img.mime,
                        headers={"Cache-Control": "private, max-age=31536000, immutable"})
