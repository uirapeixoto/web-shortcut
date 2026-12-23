import hashlib
import os
import secrets
import sys
from datetime import datetime, timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

router = APIRouter(prefix="/auth", tags=["auth"])

# ── Single user, configured via environment ───────────────────────────
# Credentials never live in the code. Set them as environment variables
# (or in backend/.env, which is git-ignored):
#   WS_USER_NAME       display name
#   WS_USER_EMAIL      login e-mail
#   WS_PASSWORD_HASH   output of:  python -m routes.auth "<new password>"
#   WS_WIKI_TOKEN_SHA256  (opcional) hash do token do MCP da wiki:  python -m routes.auth --wiki-token

_ENV_FILE = Path(__file__).resolve().parent.parent / ".env"
_PBKDF2_ITERATIONS = 600_000


def _load_env_file(path: Path) -> None:
    """Minimal .env loader (KEY=VALUE lines); real env vars take precedence."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        os.environ.setdefault(key.strip(), value)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), _PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt}${digest.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    try:
        algo, iterations, salt, expected = stored.split("$")
        if algo != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), int(iterations))
    except ValueError:
        return False
    return secrets.compare_digest(digest.hex(), expected)


_load_env_file(_ENV_FILE)

_USER = {
    "name":          os.environ.get("WS_USER_NAME", "Usuário"),
    "email":         os.environ.get("WS_USER_EMAIL", "").strip().lower(),
    "password_hash": os.environ.get("WS_PASSWORD_HASH", "").strip(),
}

# Token de integração (MCP da wiki). Guardamos só o SHA-256: o token é aleatório
# (256 bits), então não precisa de PBKDF2. Vale APENAS para as rotas /wiki.
_WIKI_TOKEN_SHA256 = os.environ.get("WS_WIKI_TOKEN_SHA256", "").strip().lower()

if not _USER["email"] or not _USER["password_hash"]:
    print(
        "[auth] WS_USER_EMAIL / WS_PASSWORD_HASH não configurados — login desabilitado. "
        "Veja backend/.env.example.",
        file=sys.stderr,
    )

# ── In-memory session store {token: expires_at} ───────────────────────
_sessions: dict[str, datetime] = {}

COOKIE_NAME  = "ws_session"
SESSION_DAYS = 30


def get_current_user(request: Request) -> dict:
    """FastAPI dependency — raises 401 if session is missing or expired."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Não autenticado")
    expires = _sessions.get(token)
    if not expires or expires < datetime.utcnow():
        _sessions.pop(token, None)
        raise HTTPException(status_code=401, detail="Sessão expirada")
    return _USER


def get_wiki_user(request: Request) -> dict:
    """Dependency das rotas /wiki: cookie de sessão OU `Authorization: Bearer <token da wiki>`."""
    auth = request.headers.get("authorization", "")
    if auth[:7].lower() == "bearer ":
        token = auth[7:].strip()
        if _WIKI_TOKEN_SHA256 and secrets.compare_digest(
            hashlib.sha256(token.encode()).hexdigest(), _WIKI_TOKEN_SHA256
        ):
            return _USER
        raise HTTPException(status_code=401, detail="Token da wiki inválido ou não configurado")
    return get_current_user(request)


# ── Endpoints ─────────────────────────────────────────────────────────

class LoginIn(BaseModel):
    email: str
    password: str


@router.post("/login")
def login(data: LoginIn, response: Response):
    if not _USER["email"] or not _USER["password_hash"]:
        raise HTTPException(status_code=503, detail="Login não configurado no servidor")
    if (
        data.email.strip().lower() != _USER["email"]
        or not _verify_password(data.password, _USER["password_hash"])
    ):
        raise HTTPException(status_code=401, detail="E-mail ou senha incorretos")

    token   = secrets.token_urlsafe(32)
    expires = datetime.utcnow() + timedelta(days=SESSION_DAYS)
    _sessions[token] = expires

    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=SESSION_DAYS * 86_400,
        # secure=True  # habilitar com HTTPS em produção
    )
    return {"name": _USER["name"], "email": _USER["email"]}


@router.post("/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE_NAME)
    if token:
        _sessions.pop(token, None)
    response.delete_cookie(COOKIE_NAME)
    return {"ok": True}


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return {"name": user["name"], "email": user["email"]}


if __name__ == "__main__":
    # Generate a value for WS_PASSWORD_HASH:  python -m routes.auth "<password>"
    # Generate a wiki MCP token:              python -m routes.auth --wiki-token
    if sys.argv[1:] == ["--wiki-token"]:
        tok = secrets.token_urlsafe(32)
        print("# backend/.env  (só o hash fica no servidor)")
        print(f"WS_WIKI_TOKEN_SHA256={hashlib.sha256(tok.encode()).hexdigest()}")
        print("# configuração do MCP (WIKI_TOKEN) — guarde, não é exibido de novo")
        print(f"WIKI_TOKEN={tok}")
        sys.exit(0)
    import getpass
    pw = sys.argv[1] if len(sys.argv) > 1 else getpass.getpass("Nova senha: ")
    print(hash_password(pw))
