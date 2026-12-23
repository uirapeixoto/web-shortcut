// Markdown → HTML da wiki (o mesmo dialeto que a sanitização de frontend/src/utils/wikiHtml.js aceita).
// Funções puras, sem dependências — testáveis com `node`.
//
// Extensões além do Markdown comum:
//   > [!WARNING] título opcional      → destaque (NOTE/INFO, TIP/DICA, WARNING/ATENCAO, CAUTION/DANGER/PERIGO)
//   ```mermaid  flowchart LR ...       → fluxo de ações da wiki (layout automático)
//   ```flow     { "nodes": [...] }     → fluxo em JSON (controle total: cores, pageId)
//   [[Título da página]] / [[Título|texto]] / [texto](wiki:12)   → link interno
//   ![alt](C:\prints\tela.png "50% esquerda")  → imagem (caminho local é enviado pelo servidor MCP)
//   ==realce==, <kbd>Ctrl</kbd>, <mark>, <u>, <sub>, <sup>, <br>

import { normalizeFlow, autoLayout } from '../frontend/src/utils/flow.js'

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const CALLOUTS = {
  note: 'info', info: 'info', important: 'info', nota: 'info', informacao: 'info', importante: 'info',
  tip: 'tip', dica: 'tip', hint: 'tip',
  warning: 'warn', warn: 'warn', atencao: 'warn', aviso: 'warn', cuidado: 'warn',
  caution: 'danger', danger: 'danger', perigo: 'danger', erro: 'danger',
}
const FLOW_LANGS = new Set(['mermaid', 'flow', 'fluxo', 'flowchart'])
const LIST_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const indentOf = l => l.match(/^\s*/)[0].replace(/\t/g, '    ').length
const isLocalSrc = src => !/^(https?:|data:|\/api\/wiki\/images\/)/i.test(src)

/**
 * @param {string} md
 * @param {{ resolvePage?: (ref: string) => number|null, imageUrl?: (src: string) => string|null }} ctx
 * @returns {{ html: string, warnings: string[] }}
 */
export function markdownToWikiHtml(md, ctx = {}) {
  const c = { resolvePage: () => null, imageUrl: s => s, ...ctx, warnings: [] }
  const html = blocks(String(md ?? '').replace(/\r\n?/g, '\n').split('\n'), c)
  return { html, warnings: [...new Set(c.warnings)] }
}

/** Fontes de imagem do Markdown que são arquivos locais (para o servidor enviar antes de converter). */
export function localImageSources(md) {
  const out = new Set()
  const noCode = String(md ?? '').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
  for (const m of noCode.matchAll(/!\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+(?:\s[^)"]*[^)\s"])?)(?:\s+"[^"]*")?\s*\)/g)) {
    const src = unwrapSrc(m[1])
    if (isLocalSrc(src) || src.startsWith('data:')) out.add(src)
  }
  return [...out]
}

const unwrapSrc = s => s.trim().replace(/^<(.*)>$/, '$1')

// ── Blocos ───────────────────────────────────────────────────────────

function isBlockStart(line, next) {
  return /^\s*(`{3,}|~{3,})/.test(line) || /^\s{0,3}#{1,6}\s/.test(line) || /^\s{0,3}>/.test(line) ||
    /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line) || LIST_RE.test(line) || isTableStart(line, next)
}

function isTableStart(line, next) {
  return line.includes('|') && !!next && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(next)
}

function blocks(lines, c) {
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }

    let m = line.match(/^\s*(`{3,}|~{3,})\s*([\w-]*)\s*(.*)$/)
    if (m) {
      const fence = m[1], body = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++])
      i++
      out.push(fenceBlock(m[2].toLowerCase(), body.join('\n'), m[3], c))
      continue
    }

    m = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/)
    if (m) {
      const lvl = Math.min(4, m[1].length)
      out.push(`<h${lvl}>${inline(m[2], c)}</h${lvl}>`)
      i++
      continue
    }

    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push('<hr>'); i++; continue }

    if (isTableStart(line, lines[i + 1])) {
      const rows = [line]
      i += 2
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(lines[i++])
      out.push(table(rows, c))
      continue
    }

    if (/^\s{0,3}>/.test(line)) {
      const body = []
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) body.push(lines[i++].replace(/^\s{0,3}>\s?/, ''))
      out.push(quote(body, c))
      continue
    }

    if (LIST_RE.test(line)) {
      const r = list(lines, i, c)
      out.push(r.html)
      i = r.next
      continue
    }

    const para = []
    while (i < lines.length && lines[i].trim() && (para.length === 0 || !isBlockStart(lines[i], lines[i + 1]))) para.push(lines[i++])
    out.push(paragraph(para, c))
  }
  return out.join('')
}

function paragraph(lines, c) {
  const text = lines.map((l, idx) => {
    const last = idx === lines.length - 1
    const hard = / {2,}$/.test(l) || /\\$/.test(l)
    const t = l.trim().replace(/\\$/, '')
    return t + (last ? '' : hard ? '<br>' : ' ')
  }).join('')
  // imagem sozinha no parágrafo: bloco centralizado (a menos que o título peça outro alinhamento)
  const only = text.match(/^!\[([^\]]*)\]\(\s*(<[^>]+>|[^)\s]+(?:\s[^)"]*[^)\s"])?)(?:\s+"([^"]*)")?\s*\)$/)
  if (only) return `<p>${img(only[1], unwrapSrc(only[2]), only[3], c, 'align-center')}</p>`
  return `<p>${inline(text, c)}</p>`
}

function quote(body, c) {
  const m = body[0]?.match(/^\s*\[!([\p{L}]+)\]\s*(.*)$/u)
  if (m) {
    const type = CALLOUTS[fold(m[1])]
    if (!type) c.warnings.push(`Destaque [!${m[1]}] desconhecido — usei "info"`)
    const title = m[2].trim() ? `<p><strong>${inline(m[2], c)}</strong></p>` : ''
    return `<div class="wiki-callout wiki-callout--${type || 'info'}">${title}${blocks(body.slice(1), c) || '<p><br></p>'}</div>`
  }
  return `<blockquote>${blocks(body, c)}</blockquote>`
}

function list(lines, start, c) {
  const first = lines[start].match(LIST_RE)
  const base = indentOf(first[1])
  const ordered = /\d/.test(first[2])
  const items = []
  let col = 0 // coluna onde começa o conteúdo do item atual
  let i = start
  while (i < lines.length) {
    const line = lines[i]
    const m = line.match(LIST_RE)
    if (m && indentOf(m[1]) === base && /\d/.test(m[2]) === ordered) {
      items.push([m[3]])
      col = base + m[2].length + 1
      i++
      continue
    }
    if (!line.trim()) {
      const next = lines[i + 1]
      if (next && next.trim() && (indentOf(next) > base || (LIST_RE.test(next) && indentOf(next.match(LIST_RE)[1]) === base))) {
        items.at(-1).push('')
        i++
        continue
      }
      break
    }
    if (indentOf(line) > base) { items.at(-1).push(line.replace(/^\s+/, s => ' '.repeat(Math.max(0, s.length - col)))); i++; continue }
    if (!isBlockStart(line, lines[i + 1])) { items.at(-1).push(line); i++; continue } // continuação "preguiçosa"
    break
  }
  const tag = ordered ? 'ol' : 'ul'
  const startAttr = ordered && parseInt(first[2]) !== 1 ? ` start="${parseInt(first[2])}"` : ''
  const lis = items.map(itemLines => {
    let body = blocks(itemLines, c)
    // item "apertado": tira o <p> do primeiro parágrafo
    body = body.replace(/^<p>([\s\S]*?)<\/p>/, '$1')
    body = body.replace(/^\[ \]\s?/, '☐ ').replace(/^\[[xX]\]\s?/, '☑ ')
    return `<li>${body || '<br>'}</li>`
  })
  return { html: `<${tag}${startAttr}>${lis.join('')}</${tag}>`, next: i }
}

function splitRow(row) {
  let r = row.trim()
  if (r.startsWith('|')) r = r.slice(1)
  if (r.endsWith('|') && !r.endsWith('\\|')) r = r.slice(0, -1)
  return r.split(/(?<!\\)\|/).map(x => x.trim().replace(/\\\|/g, '|'))
}

function table(rows, c) {
  const head = splitRow(rows[0])
  const body = rows.slice(1).map(splitRow)
  const cell = (tag, t) => `<${tag}>${t ? inline(t, c) : '<br>'}</${tag}>`
  return `<table><thead><tr>${head.map(h => cell('th', h)).join('')}</tr></thead><tbody>` +
    body.map(r => `<tr>${head.map((_, k) => cell('td', r[k] || '')).join('')}</tr>`).join('') + '</tbody></table>'
}

function fenceBlock(lang, body, info, c) {
  if (FLOW_LANGS.has(lang)) {
    const caption = (info.match(/(?:title|titulo|título|legenda|caption)\s*=\s*"([^"]*)"/i) || [])[1]
    const trimmed = body.trim()
    let flow = null
    if (trimmed.startsWith('{')) {
      try { flow = jsonFlow(JSON.parse(trimmed), c) } catch (e) { c.warnings.push(`Fluxo JSON inválido: ${e.message}`) }
    } else if (/^(flowchart|graph)\b/i.test(trimmed) || lang !== 'mermaid') {
      try { flow = mermaidToFlow(trimmed, c) } catch (e) { c.warnings.push(`Fluxo não reconhecido: ${e.message}`) }
    } else {
      c.warnings.push('Só diagramas "flowchart"/"graph" do Mermaid viram fluxo; o bloco foi mantido como código')
    }
    if (flow && flow.nodes.length) {
      if (caption) flow.caption = caption
      return `<figure class="wiki-flow" data-flow="${esc(JSON.stringify(flow))}"></figure>`
    }
  }
  return `<pre><code>${esc(body)}</code></pre>`
}

// ── Fluxos ───────────────────────────────────────────────────────────

function jsonFlow(raw, c) {
  const nodes = (raw.nodes || []).map(n => {
    if (n.page != null && n.pageId == null) {
      const id = c.resolvePage(String(n.page))
      if (id) n.pageId = id
      else c.warnings.push(`Nó "${n.label}": página "${n.page}" não encontrada`)
    }
    return n
  })
  const flow = normalizeFlow({ ...raw, nodes })
  if (flow.nodes.every(n => !n.x && !n.y)) autoLayout(flow, flow.dir)
  return flow
}

const SHAPES = [
  ['([', '])', 'terminal'], ['((', '))', 'terminal'], ['[(', ')]', 'action'], ['[[', ']]', 'action'],
  ['[/', '/]', 'action'], ['[\\', '\\]', 'action'], ['{{', '}}', 'decision'], ['[', ']', 'action'],
  ['{', '}', 'decision'], ['>', ']', 'note'], ['(', ')', 'action'],
]
const ID_RE = /^[\p{L}\p{N}_-]+/u
const EDGE_RE = /^\s*(?:(-\.->|-\.-|==>|===|-->|---|--[ox])|--\s+(.+?)\s+-->|-\.\s+(.+?)\s+\.->|==\s+(.+?)\s+==>)\s*(?:\|\s*([^|]*?)\s*\|)?\s*/

/** Subconjunto de Mermaid flowchart → modelo de fluxo da wiki (já organizado). */
export function mermaidToFlow(src, c = { resolvePage: () => null, warnings: [] }) {
  let dir = 'LR', caption = ''
  const nodes = new Map(), edges = [], clicks = []

  const parseNode = (s) => {
    const idm = s.match(ID_RE)
    if (!idm) throw new Error(`esperava um nó em "${s.slice(0, 30)}"`)
    const id = idm[0]
    let rest = s.slice(id.length)
    let shape = null, label = null
    const sp = rest.match(/^\s*/)[0]
    for (const [open, close, kind] of SHAPES) {
      if (!rest.startsWith(open, sp.length)) continue
      const end = rest.indexOf(close, sp.length + open.length)
      if (end < 0) continue
      label = rest.slice(sp.length + open.length, end)
      shape = kind
      rest = rest.slice(end + close.length)
      break
    }
    if (label != null) {
      label = label.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/<br\s*\/?>/gi, '\n').replace(/\\n/g, '\n').replace(/&quot;/g, '"')
    }
    const prev = nodes.get(id)
    if (!prev) nodes.set(id, { id, label: label ?? id, kind: shape || 'action' })
    else if (label != null) Object.assign(prev, { label, kind: shape })
    return { id, rest }
  }

  const parseGroup = (s) => {
    const ids = []
    let r = parseNode(s.trimStart())
    ids.push(r.id)
    while (/^\s*&\s*/.test(r.rest)) { r = parseNode(r.rest.replace(/^\s*&\s*/, '')); ids.push(r.id) }
    return { ids, rest: r.rest }
  }

  for (let raw of src.split('\n')) {
    for (let st of raw.split(';')) {
      st = st.trim()
      if (!st) continue
      let m = st.match(/^%%\s*(legenda|caption|title|t[ií]tulo)\s*:\s*(.*)$/i)
      if (m) { caption = m[2].trim(); continue }
      if (st.startsWith('%%')) continue
      m = st.match(/^(flowchart|graph)\b\s*(\w+)?/i)
      if (m) { dir = /^(LR|RL)$/i.test(m[2] || '') ? 'LR' : m[2] ? 'TB' : dir; continue }
      m = st.match(/^click\s+(\S+)\s+(?:href\s+)?"([^"]+)"/i)
      if (m) { clicks.push([m[1], m[2]]); continue }
      if (/^(subgraph\b|end$|style\b|classDef\b|class\b|linkStyle\b|direction\b)/i.test(st)) continue

      let g = parseGroup(st)
      let rest = g.rest
      while (rest.trim()) {
        const e = rest.match(EDGE_RE)
        if (!e) throw new Error(`não entendi "${rest.trim().slice(0, 30)}"`)
        const label = (e[5] ?? e[2] ?? e[3] ?? e[4] ?? '').trim().replace(/^"(.*)"$/, '$1')
        const dashed = !!(e[3] || (e[1] && e[1].startsWith('-.')))
        const to = parseGroup(rest.slice(e[0].length))
        for (const a of g.ids) for (const b of to.ids) edges.push({ id: `e${edges.length + 1}`, from: a, to: b, label, ...(dashed ? { dashed } : {}) })
        g = to
        rest = to.rest
      }
    }
  }

  const incoming = new Set(edges.map(e => e.to)), outgoing = new Set(edges.map(e => e.from))
  const list = [...nodes.values()].map(n => {
    let type = n.kind
    const f = fold(n.label)
    if (type === 'terminal') type = /^(fim|end|final|termino|concluido)\b/.test(f) || (incoming.has(n.id) && !outgoing.has(n.id)) ? 'end' : 'start'
    return { id: n.id, type, label: n.label, x: 0, y: 0 }
  })
  for (const [nid, target] of clicks) {
    const node = list.find(n => n.id === nid)
    const pid = c.resolvePage(String(target).replace(/^wiki:/i, ''))
    if (node && pid) node.pageId = pid
    else c.warnings.push(`click ${nid}: página "${target}" não encontrada`)
  }
  const flow = normalizeFlow({ caption, dir, nodes: list, edges })
  autoLayout(flow, dir)
  return flow
}

// ── Inline ───────────────────────────────────────────────────────────

function img(alt, src, title, c, defaultAlign = '') {
  const url = c.imageUrl(src)
  if (!url) { c.warnings.push(`Imagem "${src}" não pôde ser usada`); return esc(alt ? `[imagem: ${alt}]` : '[imagem]') }
  const t = fold(title || '')
  const width = (t.match(/(\d{1,3})\s*%/) || [])[1]
  const align = /esquerda|left/.test(t) ? 'align-left' : /direita|right/.test(t) ? 'align-right' : /centro|center/.test(t) ? 'align-center' : defaultAlign
  const cls = ['wiki-img', align].filter(Boolean).join(' ')
  const style = width ? ` style="width: ${Math.min(100, +width)}%;"` : ''
  return `<img src="${esc(url)}" alt="${esc(alt)}" class="${cls}"${style}>`
}

function linkHref(href, c) {
  const h = unwrapSrc(href)
  const wiki = h.match(/^wiki:(.+)$/i)
  if (wiki) {
    const id = c.resolvePage(decodeURIComponent(wiki[1]))
    if (!id) c.warnings.push(`Link para página "${wiki[1]}" não encontrada`)
    return id ? `/wiki/${id}` : null
  }
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(h)) return h
  if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(h)) return `https://${h}`
  c.warnings.push(`Link "${h}" ignorado (use http(s)://, mailto:, wiki:ID ou [[Título]])`)
  return null
}

function inline(text, c) {
  const slots = []
  const keep = html => `\u0000${slots.push(html) - 1}\u0000`
  let s = text

  s = s.replace(/(`+)(.+?)\1(?!`)/g, (_, _t, code) => keep(`<code>${esc(code.trim())}</code>`))
  s = s.replace(/!\[([^\]]*)\]\(\s*(<[^>]+>|[^)\s]+(?:\s[^)"]*[^)\s"])?)(?:\s+"([^"]*)")?\s*\)/g,
    (_, alt, src, title) => keep(img(alt, unwrapSrc(src), title, c)))
  s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, ref, label) => {
    const id = c.resolvePage(ref.trim())
    if (!id) { c.warnings.push(`[[${ref}]]: página não encontrada`); return label || ref }
    return keep(`<a href="/wiki/${id}">`) + (label || ref) + keep('</a>')
  })
  s = s.replace(/\[([^\]]+)\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g, (_, label, href) => {
    const h = linkHref(href, c)
    return h ? keep(`<a href="${esc(h)}">`) + label + keep('</a>') : label
  })
  s = s.replace(/<(https?:\/\/[^>\s]+)>/g, (_, u) => keep(`<a href="${esc(u)}">${esc(u)}</a>`))
  s = s.replace(/<(\/?)(kbd|mark|u|sub|sup|br)\s*\/?>/gi, (_, close, tag) =>
    keep(tag.toLowerCase() === 'br' ? '<br>' : `<${close}${tag.toLowerCase()}>`))

  s = esc(s)
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>')
    .replace(/(^|[^*\w])\*(?=[^\s*])([^*]*?[^\s*])\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/(^|[^_\w])_(?=[^\s_])([^_]*?[^\s_])_(?![_\w])/g, '$1<em>$2</em>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>')
    .replace(/==(?=\S)([\s\S]*?\S)==/g, '<mark>$1</mark>')
  for (let k = 0; k < 3 && s.includes('\u0000'); k++) s = s.replace(/\u0000(\d+)\u0000/g, (_, n) => slots[+n])
  return s
}
