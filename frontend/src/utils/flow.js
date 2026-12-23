// Fluxo de ações / mapa mental da wiki — funções puras (sem Vue, testáveis com `node`).
//
// Modelo:  { caption, dir, nodes: [{ id, type, label, x, y, color?, pageId? }],
//            edges: [{ id, from, to, label?, dashed? }] }
// (x, y) é o CENTRO do nó. O fluxo é guardado como JSON no atributo data-flow de
// <figure class="wiki-flow">; o SVG é sempre regerado a partir dele (nunca se
// confia em SVG salvo), então o editor e a leitura usam a mesma geometria daqui.

export const NODE_TYPES = {
  start:    { label: 'Início',  color: '#16a34a', shape: 'pill' },
  action:   { label: 'Ação',    color: '#1f6f68', shape: 'rect' },
  decision: { label: 'Decisão', color: '#d97706', shape: 'diamond' },
  end:      { label: 'Fim',     color: '#dc2626', shape: 'pill' },
  note:     { label: 'Nota',    color: '#64748b', shape: 'note' },
}

export const PALETTE = ['#1f6f68', '#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#64748b']

const CHAR_W = 7.1   // largura média de caractere a 13px
const LINE_H = 17
const PAD_X = 16
const PAD_Y = 12

let _seq = 0
export const uid = (p = 'n') => `${p}${Date.now().toString(36)}${(_seq++).toString(36)}`

export function emptyFlow() {
  const a = { id: uid(), type: 'start', label: 'Início', x: 120, y: 80 }
  const b = { id: uid(), type: 'action', label: 'Primeira ação', x: 340, y: 80 }
  return { caption: '', dir: 'LR', nodes: [a, b], edges: [{ id: uid('e'), from: a.id, to: b.id, label: '' }] }
}

/** Normaliza qualquer JSON recebido (atributo editado à mão, versão antiga) para o modelo. */
export function normalizeFlow(raw) {
  const f = raw && typeof raw === 'object' ? raw : {}
  const nodes = (Array.isArray(f.nodes) ? f.nodes : [])
    .filter(n => n && n.id != null)
    .map(n => ({
      id: String(n.id),
      type: NODE_TYPES[n.type] ? n.type : 'action',
      label: String(n.label ?? '').slice(0, 300),
      x: Number.isFinite(+n.x) ? +n.x : 0,
      y: Number.isFinite(+n.y) ? +n.y : 0,
      ...(typeof n.color === 'string' && /^#[0-9a-f]{6}$/i.test(n.color) ? { color: n.color } : {}),
      ...(Number.isInteger(+n.pageId) && +n.pageId > 0 ? { pageId: +n.pageId } : {}),
    }))
  const ids = new Set(nodes.map(n => n.id))
  const edges = (Array.isArray(f.edges) ? f.edges : [])
    .filter(e => e && ids.has(String(e.from)) && ids.has(String(e.to)) && String(e.from) !== String(e.to))
    .map(e => ({ id: String(e.id ?? uid('e')), from: String(e.from), to: String(e.to),
                 label: String(e.label ?? '').slice(0, 120), ...(e.dashed ? { dashed: true } : {}) }))
  return { caption: String(f.caption ?? '').slice(0, 300), dir: f.dir === 'TB' ? 'TB' : 'LR', nodes, edges }
}

// ── Texto e tamanho ──────────────────────────────────────────────────

export function wrapLabel(label, max = 24) {
  const lines = []
  for (const para of String(label || '').split('\n')) {
    let cur = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (!cur) cur = word
      else if ((cur + ' ' + word).length <= max) cur += ' ' + word
      else { lines.push(cur); cur = word }
      while (cur.length > max) { lines.push(cur.slice(0, max)); cur = cur.slice(max) }
    }
    lines.push(cur)
  }
  return lines.length ? lines.slice(0, 8) : ['']
}

export function nodeSize(node) {
  const lines = wrapLabel(node.label, node.type === 'decision' ? 18 : 24)
  const longest = Math.max(...lines.map(l => l.length), 4)
  let w = Math.min(260, Math.max(node.type === 'note' ? 130 : 120, longest * CHAR_W + PAD_X * 2))
  let h = Math.max(44, lines.length * LINE_H + PAD_Y * 2)
  if (node.type === 'decision') { w = w * 1.35 + 10; h = h * 1.5 + 6 }
  return { w, h, lines }
}

/** Contorno do nó centrado em (x, y) como `d` de <path>. */
export function nodeShapePath(node, size = nodeSize(node)) {
  const { x, y } = node, hw = size.w / 2, hh = size.h / 2
  const shape = NODE_TYPES[node.type]?.shape || 'rect'
  if (shape === 'diamond') return `M${x},${y - hh} L${x + hw},${y} L${x},${y + hh} L${x - hw},${y} Z`
  const r = shape === 'pill' ? hh : shape === 'note' ? 2 : 8
  if (shape === 'note') {
    const f = 12 // canto dobrado
    return `M${x - hw},${y - hh} H${x + hw - f} L${x + hw},${y - hh + f} V${y + hh} H${x - hw} Z M${x + hw - f},${y - hh} V${y - hh + f} H${x + hw}`
  }
  return `M${x - hw + r},${y - hh} H${x + hw - r} A${r},${r} 0 0 1 ${x + hw},${y - hh + r} V${y + hh - r} ` +
    `A${r},${r} 0 0 1 ${x + hw - r},${y + hh} H${x - hw + r} A${r},${r} 0 0 1 ${x - hw},${y + hh - r} ` +
    `V${y - hh + r} A${r},${r} 0 0 1 ${x - hw + r},${y - hh} Z`
}

export const nodeColor = (n) => n.color || NODE_TYPES[n.type]?.color || '#1f6f68'

// ── Arestas ──────────────────────────────────────────────────────────

const SIDES = { right: [1, 0], left: [-1, 0], bottom: [0, 1], top: [0, -1] }

function sideToward(node, size, tx, ty) {
  const dx = (tx - node.x) / size.w, dy = (ty - node.y) / size.h
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top')
}

function anchor(node, size, side) {
  const [nx, ny] = SIDES[side]
  return [node.x + nx * size.w / 2, node.y + ny * size.h / 2]
}

/** Geometria de uma aresta: path bezier, ponta de seta e ponto do rótulo. */
export function edgeGeometry(a, b, sa = nodeSize(a), sb = nodeSize(b)) {
  const s1 = sideToward(a, sa, b.x, b.y), s2 = sideToward(b, sb, a.x, a.y)
  const [x1, y1] = anchor(a, sa, s1), [x2, y2] = anchor(b, sb, s2)
  const dist = Math.hypot(x2 - x1, y2 - y1)
  const k = Math.max(24, Math.min(120, dist / 2.4))
  const c1 = [x1 + SIDES[s1][0] * k, y1 + SIDES[s1][1] * k]
  const c2 = [x2 + SIDES[s2][0] * k, y2 + SIDES[s2][1] * k]
  // a seta aponta na direção c2 → p2
  const ang = Math.atan2(y2 - c2[1], x2 - c2[0]), L = 10, W = 5
  const bx = x2 - Math.cos(ang) * L, by = y2 - Math.sin(ang) * L
  const arrow = `M${x2},${y2} L${bx - Math.sin(ang) * W},${by + Math.cos(ang) * W} L${bx + Math.sin(ang) * W},${by - Math.cos(ang) * W} Z`
  // ponto em t = 0.5 da cúbica
  const mx = 0.125 * x1 + 0.375 * c1[0] + 0.375 * c2[0] + 0.125 * x2
  const my = 0.125 * y1 + 0.375 * c1[1] + 0.375 * c2[1] + 0.125 * y2
  // termina o traço na base da seta para não "vazar" pela ponta
  const d = `M${x1},${y1} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${bx},${by}`
  return { d, arrow, mx, my }
}

// ── Layout automático (camadas, estilo fluxograma/mapa mental) ───────

export function autoLayout(flow, dir = flow.dir || 'LR') {
  const nodes = flow.nodes
  if (!nodes.length) return flow
  const byId = new Map(nodes.map(n => [n.id, n]))
  const out = new Map(nodes.map(n => [n.id, []])), inc = new Map(nodes.map(n => [n.id, []]))
  for (const e of flow.edges) { out.get(e.from)?.push(e.to); inc.get(e.to)?.push(e.from) }

  // Rank = maior distância a partir de uma raiz, ignorando arestas de retorno (ciclos)
  const rank = new Map()
  let roots = nodes.filter(n => !inc.get(n.id).length).map(n => n.id)
  if (!roots.length) roots = [nodes[0].id]
  const onStack = new Set()
  const visit = (id, r) => {
    if (onStack.has(id) || (rank.has(id) && rank.get(id) >= r)) return
    rank.set(id, r)
    onStack.add(id)
    for (const t of out.get(id)) visit(t, r + 1)
    onStack.delete(id)
  }
  roots.forEach(id => visit(id, 0))
  for (const n of nodes) if (!rank.has(n.id)) visit(n.id, 0) // componentes soltos

  const layers = []
  for (const n of nodes) (layers[rank.get(n.id)] ||= []).push(n)
  // ordena cada camada pelo baricentro dos pais (reduz cruzamentos)
  const order = new Map()
  layers.forEach((layer, li) => {
    if (li > 0) {
      const bc = n => { const ps = inc.get(n.id).filter(p => order.has(p)); return ps.length ? ps.reduce((s, p) => s + order.get(p), 0) / ps.length : 1e9 }
      layer.sort((a, b) => bc(a) - bc(b))
    }
    layer.forEach((n, i) => order.set(n.id, i))
  })

  const horiz = dir !== 'TB'
  const sizes = new Map(nodes.map(n => [n.id, nodeSize(n)]))
  const GAP_MAIN = 70, GAP_CROSS = 28
  let main = 60
  for (const layer of layers.filter(Boolean)) {
    const thick = Math.max(...layer.map(n => horiz ? sizes.get(n.id).w : sizes.get(n.id).h))
    const total = layer.reduce((s, n) => s + (horiz ? sizes.get(n.id).h : sizes.get(n.id).w), 0) + GAP_CROSS * (layer.length - 1)
    let cross = -total / 2
    for (const n of layer) {
      const len = horiz ? sizes.get(n.id).h : sizes.get(n.id).w
      const c = cross + len / 2
      const node = byId.get(n.id)
      if (horiz) { node.x = Math.round(main + thick / 2); node.y = Math.round(c) }
      else { node.y = Math.round(main + thick / 2); node.x = Math.round(c) }
      cross += len + GAP_CROSS
    }
    main += thick + GAP_MAIN
  }
  flow.dir = horiz ? 'LR' : 'TB'
  return flow
}

export function flowBounds(flow, pad = 24) {
  if (!flow.nodes.length) return { x: 0, y: 0, w: 400, h: 160 }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const n of flow.nodes) {
    const { w, h } = nodeSize(n)
    x0 = Math.min(x0, n.x - w / 2); y0 = Math.min(y0, n.y - h / 2)
    x1 = Math.max(x1, n.x + w / 2); y1 = Math.max(y1, n.y + h / 2)
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 }
}

// ── SVG estático (leitura, editor de página e exportação HTML) ───────

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function renderFlowSvg(raw) {
  const flow = normalizeFlow(raw)
  const b = flowBounds(flow)
  const byId = new Map(flow.nodes.map(n => [n.id, n]))
  const sizes = new Map(flow.nodes.map(n => [n.id, nodeSize(n)]))
  const parts = []
  for (const e of flow.edges) {
    const a = byId.get(e.from), c = byId.get(e.to)
    const g = edgeGeometry(a, c, sizes.get(a.id), sizes.get(c.id))
    parts.push(`<path d="${g.d}" fill="none" style="stroke:var(--text2,#5f6b73)" stroke-width="1.6"${e.dashed ? ' stroke-dasharray="6 4"' : ''}/>`)
    parts.push(`<path d="${g.arrow}" style="fill:var(--text2,#5f6b73)"/>`)
    if (e.label) {
      const w = e.label.length * 6.4 + 12
      parts.push(`<rect x="${g.mx - w / 2}" y="${g.my - 10}" width="${w}" height="20" rx="4" style="fill:var(--bg2,#fff);stroke:var(--border,#dde3e1)"/>`)
      parts.push(`<text x="${g.mx}" y="${g.my + 4}" text-anchor="middle" font-size="11" style="fill:var(--text2,#5f6b73)">${esc(e.label)}</text>`)
    }
  }
  for (const n of flow.nodes) {
    const s = sizes.get(n.id), col = nodeColor(n)
    const link = n.pageId ? ` data-page="${n.pageId}" class="wiki-flow-link"` : ''
    parts.push(`<g${link}>`)
    parts.push(`<path d="${nodeShapePath(n, s)}" fill="${col}1f" stroke="${col}" stroke-width="1.6"${n.type === 'note' ? ' stroke-dasharray="4 3"' : ''}/>`)
    const top = n.y - ((s.lines.length - 1) * LINE_H) / 2 + 4.5
    s.lines.forEach((ln, i) => parts.push(
      `<text x="${n.x}" y="${top + i * LINE_H}" text-anchor="middle" font-size="13"${n.type === 'start' || n.type === 'end' ? ' font-weight="600"' : ''} style="fill:var(--text,#1f2a33)">${esc(ln)}</text>`))
    if (n.pageId) parts.push(`<text x="${n.x + s.w / 2 - 10}" y="${n.y - s.h / 2 + 13}" text-anchor="middle" font-size="11" fill="${col}">↗</text>`)
    parts.push('</g>')
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${b.w} ${b.h}" width="${Math.round(b.w)}" ` +
    `style="max-width:100%;height:auto;font-family:inherit" role="img" aria-label="${esc(flow.caption || 'Fluxo de ações')}">${parts.join('')}</svg>`
}
