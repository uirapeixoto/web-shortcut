// HTML da wiki: sanitização por lista branca, fluxos (SVG regerado do JSON),
// sumário por títulos e exportação de manual como HTML único autocontido.
//
// Regra de segurança: todo HTML passa por sanitizeWikiHtml() ao ser colado, salvo
// e exibido. O conteúdo de <figure class="wiki-flow"> é sempre descartado e
// regerado de data-flow por hydrateFlows() — SVG salvo nunca é confiado.

import { normalizeFlow, renderFlowSvg } from './flow.js'
import contentCss from '../styles/wiki-content.css?raw'

const ATTRS = {
  P: [], BR: [], H1: [], H2: [], H3: [], H4: [], STRONG: [], EM: [], U: [], S: [], CODE: [],
  PRE: [], BLOCKQUOTE: [], UL: [], OL: ['start'], LI: [], A: ['href', 'title'],
  IMG: ['src', 'alt', 'title'], HR: [], TABLE: [], THEAD: [], TBODY: [], TR: [],
  TH: ['colspan', 'rowspan'], TD: ['colspan', 'rowspan'], FIGURE: ['data-flow'],
  DIV: [], MARK: [], SUB: [], SUP: [], KBD: [],
}
const RENAME = { B: 'STRONG', I: 'EM', DEL: 'S', STRIKE: 'S', H5: 'H4', H6: 'H4' }
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'MATH',
  'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'LINK', 'META', 'TITLE', 'HEAD', 'CANVAS', 'VIDEO', 'AUDIO', 'FIGCAPTION'])
const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'PRE', 'BLOCKQUOTE', 'UL', 'OL', 'TABLE', 'FIGURE', 'DIV', 'HR'])
const CLASSES = {
  DIV: /^wiki-callout(--(info|tip|warn|danger))?$/,
  IMG: /^(wiki-img|align-(left|center|right))$/,
  FIGURE: /^wiki-flow$/,
}
export const CALLOUTS = {
  info: { label: 'Informação', icon: 'ℹ️' },
  tip: { label: 'Dica', icon: '💡' },
  warn: { label: 'Atenção', icon: '⚠️' },
  danger: { label: 'Perigo', icon: '⛔' },
}

const SAFE_HREF = /^(https?:|mailto:|tel:|\/|#)/i
const SAFE_IMG = /^(\/api\/wiki\/images\/[0-9a-f-]{36}\.(png|jpg|gif|webp)$|https?:|data:image\/(png|jpe?g|gif|webp);base64,)/i
const SAFE_WIDTH = /^(\d{1,3}(\.\d+)?%|\d{1,4}px)$/

function unwrap(el) {
  el.replaceWith(...el.childNodes)
}

function rename(el, tag) {
  const n = el.ownerDocument.createElement(tag)
  n.append(...el.childNodes)
  for (const a of el.attributes) n.setAttribute(a.name, a.value)
  el.replaceWith(n)
  return n
}

function cleanElement(el) {
  let tag = el.tagName
  if (DROP.has(tag)) { el.remove(); return }

  // Google Docs embrulha tudo em <b style="font-weight:normal">
  if (tag === 'B' && /font-weight:\s*(normal|400)/i.test(el.getAttribute('style') || '')) { cleanChildren(el); unwrap(el); return }
  // negrito/itálico via estilo (Docs, Word) vira tag semântica
  if (tag === 'SPAN') {
    const st = el.style
    let inner = el
    if (/^(bold|[6-9]00)$/.test(st.fontWeight)) { const s = el.ownerDocument.createElement('strong'); s.append(...el.childNodes); el.append(s); inner = s }
    if (st.fontStyle === 'italic') { const s = el.ownerDocument.createElement('em'); s.append(...inner.childNodes); inner.append(s) }
    cleanChildren(el); unwrap(el); return
  }
  if (RENAME[tag]) { el = rename(el, RENAME[tag]); tag = el.tagName }

  if (!ATTRS[tag]) { cleanChildren(el); unwrap(el); return }

  // <div> que não é callout: vira <p> se só tem conteúdo inline, senão é desembrulhado
  if (tag === 'DIV' && !CLASSES.DIV.test((el.getAttribute('class') || '').split(/\s+/)[0] || '')) {
    const hasBlock = [...el.children].some(c => BLOCKS.has(c.tagName))
    if (hasBlock) { cleanChildren(el); unwrap(el); return }
    el = rename(el, 'P'); tag = 'P'
  }

  const keepWidth = tag === 'IMG' && SAFE_WIDTH.test(el.style.width || '') ? el.style.width : ''
  const classes = CLASSES[tag] ? (el.getAttribute('class') || '').split(/\s+/).filter(c => CLASSES[tag].test(c)) : []
  for (const a of [...el.attributes]) if (!ATTRS[tag].includes(a.name)) el.removeAttribute(a.name)
  if (classes.length) el.setAttribute('class', classes.join(' '))
  if (keepWidth) el.style.width = keepWidth

  if (tag === 'A') {
    const href = (el.getAttribute('href') || '').trim()
    if (!SAFE_HREF.test(href)) el.removeAttribute('href')
  }
  if (tag === 'IMG') {
    if (!SAFE_IMG.test(el.getAttribute('src') || '')) { el.remove(); return }
    if (!el.classList.contains('wiki-img')) el.classList.add('wiki-img')
  }
  if (tag === 'FIGURE') {
    let flow = null
    try { flow = normalizeFlow(JSON.parse(el.getAttribute('data-flow') || '')) } catch { /* inválido */ }
    if (!flow || !el.classList.contains('wiki-flow')) { cleanChildren(el); unwrap(el); return }
    el.textContent = ''
    el.setAttribute('data-flow', JSON.stringify(flow))
    return
  }
  cleanChildren(el)
}

function cleanChildren(parent) {
  for (const child of [...parent.childNodes]) {
    if (child.nodeType === 1) cleanElement(child)
    else if (child.nodeType !== 3) child.remove() // comentários etc.
  }
}

/** Sanitiza HTML por lista branca. DOMParser não executa scripts nem carrega recursos. */
export function sanitizeWikiHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html')
  cleanChildren(doc.body)
  return doc.body.innerHTML
}

/** Renderiza o SVG dos fluxos de `root` a partir do data-flow. */
export function hydrateFlows(root, { editable = false } = {}) {
  for (const fig of root.querySelectorAll('figure.wiki-flow')) {
    let flow
    try { flow = normalizeFlow(JSON.parse(fig.getAttribute('data-flow') || '{}')) } catch { flow = normalizeFlow({}) }
    fig.innerHTML = renderFlowSvg(flow) +
      (flow.caption ? `<figcaption>${flow.caption.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</figcaption>` : '')
    if (editable) {
      fig.contentEditable = 'false'
      fig.title = 'Clique para editar o fluxo'
    }
  }
}

/** HTML do editor → HTML a salvar (sem SVG, sem atributos de edição, sanitizado). */
export function serializeEditor(root) {
  const clone = root.cloneNode(true)
  clone.querySelectorAll('figure.wiki-flow').forEach(f => { f.textContent = '' })
  clone.querySelectorAll('img[data-upload]').forEach(i => i.remove())
  // sentinela "\n" que o editor põe no fim do <pre> para a linha nova aparecer
  clone.querySelectorAll('pre').forEach(pre => {
    const last = pre.lastChild
    if (last?.nodeType === 3 && last.data.endsWith('\n')) last.data = last.data.slice(0, -1)
  })
  // espaços de largura zero usados para "sair" de <code>/<kbd>/<mark>
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT)
  for (let t = walker.nextNode(); t; t = walker.nextNode()) if (t.data.includes('\u200b')) t.data = t.data.replace(/\u200b/g, '')
  // parágrafos vazios no fim não carregam informação
  while (clone.lastElementChild?.tagName === 'P' && !clone.lastElementChild.textContent.trim() && !clone.lastElementChild.querySelector('img'))
    clone.lastElementChild.remove()
  return sanitizeWikiHtml(clone.innerHTML)
}

export function slugify(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'secao'
}

/** Dá id aos títulos (âncoras) e devolve o sumário. */
export function buildToc(root, prefix = '') {
  const used = new Set(), toc = []
  for (const h of root.querySelectorAll('h1, h2, h3')) {
    let id = prefix + slugify(h.textContent), i = 2
    while (used.has(id)) id = `${prefix}${slugify(h.textContent)}-${i++}`
    used.add(id)
    h.id = id
    toc.push({ id, text: h.textContent.trim(), level: +h.tagName[1] })
  }
  return toc
}

/** Texto puro aproximado (contagem de palavras, tempo de leitura). */
export function plainText(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html')
  return doc.body.textContent.replace(/\s+/g, ' ').trim()
}

// ── Exportação ───────────────────────────────────────────────────────

async function toDataUrl(src) {
  const r = await fetch(src)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const blob = await r.blob()
  return new Promise((res, rej) => {
    const fr = new FileReader()
    fr.onload = () => res(fr.result)
    fr.onerror = rej
    fr.readAsDataURL(blob)
  })
}

const escHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/**
 * Gera um HTML único e autocontido (imagens em base64, fluxos em SVG, sumário).
 * @param {{title: string, pages: {id:number, title:string, content:string, depth:number}[]}} opts
 */
export async function buildManualHtml({ title, pages }) {
  const ids = new Set(pages.map(p => p.id))
  const cache = new Map()
  const sections = [], toc = []

  for (const p of pages) {
    const holder = document.createElement('div')
    holder.innerHTML = sanitizeWikiHtml(p.content)
    hydrateFlows(holder)
    for (const img of holder.querySelectorAll('img')) {
      const src = img.getAttribute('src')
      if (!src.startsWith('/api/')) continue
      if (!cache.has(src)) cache.set(src, toDataUrl(src).catch(() => null))
      const data = await cache.get(src)
      if (data) img.setAttribute('src', data)
      else img.replaceWith(Object.assign(document.createElement('em'), { textContent: '[imagem indisponível]' }))
    }
    for (const a of holder.querySelectorAll('a[href^="/wiki/"]')) {
      const id = +a.getAttribute('href').split('/')[2]
      if (ids.has(id)) a.setAttribute('href', `#page-${id}`)
      else a.removeAttribute('href')
    }
    for (const a of holder.querySelectorAll('a[href^="http"]')) a.setAttribute('target', '_blank')
    for (const g of holder.querySelectorAll('[data-page]')) g.removeAttribute('data-page')
    const headings = buildToc(holder, `p${p.id}-`)
    const level = Math.min(p.depth, 2)
    toc.push(`<li class="lvl-${level}"><a href="#page-${p.id}">${escHtml(p.title)}</a>` +
      (pages.length === 1 && headings.length ? `<ul>${headings.filter(h => h.level <= 2).map(h => `<li><a href="#${h.id}">${escHtml(h.text)}</a></li>`).join('')}</ul>` : '') + '</li>')
    sections.push(`<section class="page" id="page-${p.id}"><h1 class="page-title">${escHtml(p.title)}</h1><div class="wiki-content">${holder.innerHTML}</div></section>`)
  }

  const date = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
  const showToc = pages.length > 1 || toc.some(t => t.includes('<ul>'))
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}</title>
<style>
:root{--bg:#eef1f0;--bg2:#fff;--bg3:#f5f7f6;--accent:#1f6f68;--accent-soft:#1f6f6814;--text:#1f2a33;--text2:#5f6b73;--border:#dde3e1;--radius:10px;--radius-sm:6px;--mono:ui-monospace,'Cascadia Code',Consolas,monospace}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:'Inter','Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.doc{max-width:900px;margin:2rem auto;padding:0 1rem}
.cover{background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);padding:2rem 2.2rem;margin-bottom:1.2rem}
.cover h1{margin:0;font-size:1.9rem}.cover p{margin:.4rem 0 0;color:var(--text2)}
nav.toc{background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);padding:1.2rem 1.6rem;margin-bottom:1.2rem}
nav.toc h2{margin:0 0 .6rem;font-size:.8rem;text-transform:uppercase;letter-spacing:.06em;color:var(--text2)}
nav.toc ul{margin:0;padding-left:1.1rem}nav.toc li{margin:.2rem 0}nav.toc .lvl-1{margin-left:1rem}nav.toc .lvl-2{margin-left:2rem}
nav.toc a{color:var(--accent);text-decoration:none}
.page{background:var(--bg2);border:1px solid var(--border);border-radius:var(--radius);padding:2rem 2.2rem;margin-bottom:1.2rem}
.page-title{margin:0 0 1rem;font-size:1.6rem;padding-bottom:.6rem;border-bottom:1px solid var(--border)}
@media print{body{background:#fff}.doc{margin:0;max-width:none}.cover,.page,nav.toc{border:none;padding:0}.page{break-before:page}}
${contentCss}
</style>
</head>
<body>
<div class="doc">
<header class="cover"><h1>${escHtml(title)}</h1><p>Gerado em ${date}</p></header>
${showToc ? `<nav class="toc"><h2>Sumário</h2><ul>${toc.join('')}</ul></nav>` : ''}
${sections.join('\n')}
</div>
</body>
</html>`
}

export function downloadText(filename, text, type = 'text/html') {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
