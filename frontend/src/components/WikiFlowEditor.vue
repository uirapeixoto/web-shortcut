<template>
  <Teleport to="body">
    <div v-if="open && f" class="fe-overlay" @pointerdown.self="requestClose">
      <div class="fe-modal" @keydown="onKeydown" tabindex="-1" ref="modalEl">
        <header class="fe-head">
          <div class="fe-title">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M9 6h4a2 2 0 0 1 2 2v7"/></svg>
            <input v-model="f.caption" class="input fe-caption" placeholder="Legenda do fluxo (opcional)" maxlength="300" />
          </div>
          <div class="fe-tools">
            <span class="fe-group-label">Adicionar</span>
            <button v-for="(t, key) in NODE_TYPES" :key="key" class="btn btn-compact fe-add" :title="`Adicionar ${t.label}`" @click="addNode(key)">
              <span class="fe-swatch" :class="`fe-swatch--${t.shape}`" :style="{ borderColor: t.color, background: t.color + '22' }"></span>{{ t.label }}
            </button>
            <span class="fe-sep"></span>
            <button class="btn btn-compact" title="Organizar da esquerda para a direita" @click="layout('LR')">⇢ Organizar</button>
            <button class="btn btn-compact" title="Organizar de cima para baixo" @click="layout('TB')">⇣ Organizar</button>
            <button class="btn btn-compact btn-icon" title="Ajustar à tela" @click="fit">⤢</button>
            <button class="btn btn-compact btn-icon" title="Diminuir zoom" @click="zoomBy(1 / 1.2)">−</button>
            <button class="btn btn-compact btn-icon" title="Aumentar zoom" @click="zoomBy(1.2)">+</button>
          </div>
          <div class="fe-actions">
            <button v-if="canRemove" class="btn btn-compact fe-danger" @click="onRemove">Remover fluxo</button>
            <button class="btn btn-compact" @click="requestClose">Cancelar</button>
            <button class="btn btn-compact btn-primary" @click="save">Aplicar</button>
          </div>
        </header>

        <div class="fe-body">
          <svg ref="svgEl" class="fe-canvas" :class="{ panning: drag?.mode === 'pan', connecting: !!connect }"
               @pointerdown="onBgDown" @wheel.prevent="onWheel" @dblclick="onBgDblClick">
            <defs>
              <pattern id="fe-grid" :width="20 * view.k" :height="20 * view.k" patternUnits="userSpaceOnUse"
                       :x="view.x" :y="view.y">
                <circle cx="1" cy="1" r="1" class="fe-grid-dot" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#fe-grid)" />
            <g :transform="`translate(${view.x},${view.y}) scale(${view.k})`">
              <g v-for="e in edgeViews" :key="e.id" class="fe-edge" :class="{ sel: isSel('edge', e.id) }"
                 @pointerdown.stop="select('edge', e.id)">
                <path :d="e.g.d" class="fe-edge-hit" />
                <path :d="e.g.d" class="fe-edge-line" :stroke-dasharray="e.dashed ? '6 4' : null" />
                <path :d="e.g.arrow" class="fe-edge-arrow" />
                <g v-if="e.label">
                  <rect :x="e.g.mx - (e.label.length * 6.4 + 12) / 2" :y="e.g.my - 10" :width="e.label.length * 6.4 + 12" height="20" rx="4" class="fe-edge-label-bg" />
                  <text :x="e.g.mx" :y="e.g.my + 4" text-anchor="middle" class="fe-edge-label">{{ e.label }}</text>
                </g>
              </g>

              <path v-if="connect" :d="connectPath" class="fe-connect-preview" />

              <g v-for="n in nodeViews" :key="n.id" class="fe-node" :class="{ sel: isSel('node', n.id), target: connect && hoverId === n.id && connect.from !== n.id }"
                 @pointerdown.stop="onNodeDown($event, n.node)" @dblclick.stop="focusLabel(n.node)"
                 @pointerenter="hoverId = n.id" @pointerleave="hoverId = null">
                <path :d="n.path" :fill="n.color + '1f'" :stroke="n.color" class="fe-node-shape"
                      :stroke-dasharray="n.node.type === 'note' ? '4 3' : null" />
                <text v-for="(ln, i) in n.size.lines" :key="i" :x="n.node.x" :y="n.top + i * 17" text-anchor="middle"
                      class="fe-node-text" :font-weight="n.node.type === 'start' || n.node.type === 'end' ? 600 : 400">{{ ln }}</text>
                <text v-if="n.node.pageId" :x="n.node.x + n.size.w / 2 - 10" :y="n.node.y - n.size.h / 2 + 13" :fill="n.color" font-size="11" text-anchor="middle">↗</text>
                <g v-if="isSel('node', n.id) || hoverId === n.id" class="fe-handles">
                  <circle v-for="h in n.handles" :key="h.side" :cx="h.x" :cy="h.y" r="6" class="fe-handle"
                          @pointerdown.stop="startConnect($event, n.node)" />
                </g>
              </g>
            </g>
          </svg>

          <aside class="fe-panel">
            <template v-if="selNode">
              <div class="fe-panel-title">Nó</div>
              <label class="field-label">Texto</label>
              <textarea ref="labelEl" v-model="selNode.label" class="input fe-textarea" rows="3" maxlength="300"
                        placeholder="Descreva a ação" @keydown.enter.exact.prevent="finishLabel"></textarea>
              <label class="field-label">Tipo</label>
              <div class="fe-types">
                <button v-for="(t, key) in NODE_TYPES" :key="key" class="btn btn-compact" :class="{ 'btn-primary': selNode.type === key }"
                        @click="selNode.type = key">{{ t.label }}</button>
              </div>
              <label class="field-label">Cor</label>
              <div class="fe-colors">
                <button class="fe-color fe-color--auto" :class="{ active: !selNode.color }" title="Cor do tipo" @click="clearColor">A</button>
                <button v-for="c in PALETTE" :key="c" class="fe-color" :class="{ active: selNode.color === c }"
                        :style="{ background: c }" @click="selNode.color = c"></button>
              </div>
              <label class="field-label">Abre a página</label>
              <select class="input fe-select" :value="selNode.pageId || ''" @change="setPage($event.target.value)">
                <option value="">— nenhuma —</option>
                <option v-for="p in pageOptions" :key="p.id" :value="p.id">{{ p.label }}</option>
              </select>
              <div class="fe-panel-actions">
                <button class="btn btn-compact" title="Tab" @click="addChild">+ Filho</button>
                <button class="btn btn-compact" title="Shift+Enter" @click="addSibling">+ Irmão</button>
                <button class="btn btn-compact fe-danger" title="Delete" @click="removeSelected">Excluir</button>
              </div>
            </template>

            <template v-else-if="selEdge">
              <div class="fe-panel-title">Conexão</div>
              <label class="field-label">Rótulo</label>
              <input ref="labelEl" v-model="selEdge.label" class="input" maxlength="120" placeholder="Ex.: Sim, Não, Após 5 min" />
              <label class="fe-check"><input type="checkbox" v-model="selEdge.dashed" /> Tracejada (opcional / alternativo)</label>
              <div class="fe-panel-actions">
                <button class="btn btn-compact" @click="reverseEdge">⇄ Inverter</button>
                <button class="btn btn-compact fe-danger" @click="removeSelected">Excluir</button>
              </div>
            </template>

            <template v-else>
              <div class="fe-panel-title">Como usar</div>
              <ul class="fe-help">
                <li><b>Arraste</b> um nó para movê-lo; arraste o fundo para navegar; <b>roda do mouse</b> dá zoom.</li>
                <li>Passe o mouse sobre um nó e arraste uma <b>bolinha</b> até outro nó para ligá-los — solte no vazio para criar um nó novo já ligado.</li>
                <li><b>Duplo clique</b> no fundo cria uma ação; num nó, edita o texto.</li>
                <li>Como em mapas mentais: <kbd>Tab</kbd> cria um filho, <kbd>Shift</kbd>+<kbd>Enter</kbd> um irmão, <kbd>F2</kbd> edita o texto.</li>
                <li><kbd>Ctrl</kbd>+<kbd>Enter</kbd> aplica; <kbd>Esc</kbd> fecha.</li>
                <li><kbd>Delete</kbd> remove o item selecionado.</li>
                <li>Um nó pode <b>abrir outra página</b> da wiki — ótimo para detalhar um passo.</li>
              </ul>
            </template>
          </aside>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onUnmounted } from 'vue'
import { NODE_TYPES, PALETTE, emptyFlow, normalizeFlow, nodeSize, nodeShapePath, nodeColor, edgeGeometry, autoLayout, flowBounds, uid } from '../utils/flow.js'

const props = defineProps({
  open: Boolean,
  flow: { type: Object, default: null },
  pages: { type: Array, default: () => [] },
  canRemove: Boolean,
})
const emit = defineEmits(['save', 'remove', 'close'])

const f = ref(null)
const view = reactive({ x: 0, y: 0, k: 1 })
const sel = ref(null)
const hoverId = ref(null)
const connect = ref(null)
const drag = ref(null)
const svgEl = ref(null)
const modalEl = ref(null)
const labelEl = ref(null)
let initialJson = ''

watch(() => props.open, async (o) => {
  if (!o) return
  const src = props.flow ? JSON.parse(JSON.stringify(props.flow)) : emptyFlow()
  f.value = normalizeFlow(src)
  if (f.value.nodes.length && f.value.nodes.every(n => !n.x && !n.y)) autoLayout(f.value)
  initialJson = JSON.stringify(f.value)
  sel.value = null
  await nextTick()
  fit()
  modalEl.value?.focus()
}, { immediate: true })

// ── Visões derivadas ─────────────────────────────────────────────────
const nodeViews = computed(() => (f.value?.nodes || []).map(node => {
  const size = nodeSize(node)
  const { x, y } = node
  return {
    id: node.id, node, size, color: nodeColor(node), path: nodeShapePath(node, size),
    top: y - ((size.lines.length - 1) * 17) / 2 + 4.5,
    handles: [
      { side: 'r', x: x + size.w / 2, y }, { side: 'l', x: x - size.w / 2, y },
      { side: 'b', x, y: y + size.h / 2 }, { side: 't', x, y: y - size.h / 2 },
    ],
  }
}))
const nodeMap = computed(() => new Map(nodeViews.value.map(v => [v.id, v])))
const edgeViews = computed(() => (f.value?.edges || []).map(e => {
  const a = nodeMap.value.get(e.from), b = nodeMap.value.get(e.to)
  return a && b ? { ...e, g: edgeGeometry(a.node, b.node, a.size, b.size) } : null
}).filter(Boolean))

const selNode = computed(() => sel.value?.kind === 'node' ? f.value.nodes.find(n => n.id === sel.value.id) : null)
const selEdge = computed(() => sel.value?.kind === 'edge' ? f.value.edges.find(e => e.id === sel.value.id) : null)
const isSel = (kind, id) => sel.value?.kind === kind && sel.value.id === id

const pageOptions = computed(() => {
  const byParent = new Map()
  for (const p of props.pages) (byParent.get(p.parent_id ?? null) || byParent.set(p.parent_id ?? null, []).get(p.parent_id ?? null)).push(p)
  const out = []
  const walk = (pid, depth) => (byParent.get(pid) || []).forEach(p => { out.push({ id: p.id, label: `${'  '.repeat(depth)}${depth ? '└ ' : ''}${p.title}` }); walk(p.id, depth + 1) })
  walk(null, 0)
  return out
})

const connectPath = computed(() => {
  if (!connect.value) return ''
  const a = nodeMap.value.get(connect.value.from)?.node
  return a ? `M${a.x},${a.y} L${connect.value.x},${connect.value.y}` : ''
})

// ── Coordenadas, zoom e enquadramento ────────────────────────────────
function toWorld(e) {
  const r = svgEl.value.getBoundingClientRect()
  return { x: (e.clientX - r.left - view.x) / view.k, y: (e.clientY - r.top - view.y) / view.k }
}

function zoomAt(factor, cx, cy) {
  const k = Math.min(2.5, Math.max(0.25, view.k * factor))
  view.x = cx - (cx - view.x) * (k / view.k)
  view.y = cy - (cy - view.y) * (k / view.k)
  view.k = k
}
function zoomBy(factor) {
  const r = svgEl.value.getBoundingClientRect()
  zoomAt(factor, r.width / 2, r.height / 2)
}
function onWheel(e) {
  const r = svgEl.value.getBoundingClientRect()
  zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top)
}
function fit() {
  if (!svgEl.value || !f.value) return
  const r = svgEl.value.getBoundingClientRect()
  const b = flowBounds(f.value, 40)
  const k = Math.min(1.4, Math.max(0.25, Math.min(r.width / b.w, r.height / b.h)))
  view.k = k
  view.x = (r.width - b.w * k) / 2 - b.x * k
  view.y = (r.height - b.h * k) / 2 - b.y * k
}

// ── Interação com o mouse ────────────────────────────────────────────
function select(kind, id) { sel.value = kind ? { kind, id } : null }

function onNodeDown(e, node) {
  if (e.button !== 0) return
  select('node', node.id)
  const p = toWorld(e)
  drag.value = { mode: 'node', id: node.id, dx: p.x - node.x, dy: p.y - node.y }
  listen()
}

function onBgDown(e) {
  if (e.button !== 0) return
  drag.value = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false }
  listen()
}

function startConnect(e, node) {
  const p = toWorld(e)
  connect.value = { from: node.id, x: p.x, y: p.y }
  drag.value = { mode: 'connect' }
  listen()
}

function nodeAt(p) {
  for (const v of [...nodeViews.value].reverse()) {
    if (Math.abs(p.x - v.node.x) <= v.size.w / 2 && Math.abs(p.y - v.node.y) <= v.size.h / 2) return v.node
  }
  return null
}

function onMove(e) {
  const d = drag.value
  if (!d) return
  if (d.mode === 'pan') {
    view.x = d.vx + e.clientX - d.sx
    view.y = d.vy + e.clientY - d.sy
    if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3) d.moved = true
  } else if (d.mode === 'node') {
    const n = f.value.nodes.find(x => x.id === d.id)
    const p = toWorld(e)
    const snap = e.shiftKey ? 1 : 10
    n.x = Math.round((p.x - d.dx) / snap) * snap
    n.y = Math.round((p.y - d.dy) / snap) * snap
  } else if (d.mode === 'connect') {
    const p = toWorld(e)
    connect.value.x = p.x
    connect.value.y = p.y
    hoverId.value = nodeAt(p)?.id ?? null
  }
}

function onUp(e) {
  const d = drag.value
  drag.value = null
  unlisten()
  if (!d) return
  if (d.mode === 'pan' && !d.moved) select(null)
  if (d.mode === 'connect' && connect.value) {
    const from = connect.value.from
    const p = toWorld(e)
    const target = nodeAt(p)
    connect.value = null
    if (target && target.id !== from) linkNodes(from, target.id)
    else if (!target) {
      // soltou no vazio: cria um nó já ligado (fluxo rápido, estilo mapa mental)
      const n = createNode('action', p.x, p.y)
      linkNodes(from, n.id)
      focusLabel(n)
    }
  }
}

function listen() { window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp) }
function unlisten() { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp) }
onUnmounted(unlisten)

function onBgDblClick(e) {
  const p = toWorld(e)
  focusLabel(createNode('action', Math.round(p.x / 10) * 10, Math.round(p.y / 10) * 10))
}

// ── Edição ───────────────────────────────────────────────────────────
function createNode(type, x, y, label) {
  const n = { id: uid(), type, label: label ?? (type === 'action' ? 'Nova ação' : NODE_TYPES[type].label), x: Math.round(x), y: Math.round(y) }
  f.value.nodes.push(n)
  return n
}

function linkNodes(from, to) {
  if (from === to || f.value.edges.some(e => e.from === from && e.to === to)) return
  f.value.edges.push({ id: uid('e'), from, to, label: '' })
}

function addNode(type) {
  // posiciona no centro da área visível
  const r = svgEl.value.getBoundingClientRect()
  const cx = (r.width / 2 - view.x) / view.k, cy = (r.height / 2 - view.y) / view.k
  const n = createNode(type, cx + (Math.random() * 40 - 20), cy + (Math.random() * 40 - 20))
  if (selNode.value && type !== 'note') linkNodes(selNode.value.id, n.id)
  focusLabel(n)
}

function childPosition(parent) {
  const kids = f.value.edges.filter(e => e.from === parent.id).map(e => f.value.nodes.find(n => n.id === e.to))
  const ps = nodeSize(parent)
  if (f.value.dir === 'TB') {
    const y = parent.y + ps.h / 2 + 90
    const x = kids.length ? Math.max(...kids.map(k => k.x + nodeSize(k).w / 2)) + 90 : parent.x
    return { x, y }
  }
  const x = parent.x + ps.w / 2 + 160
  const y = kids.length ? Math.max(...kids.map(k => k.y + nodeSize(k).h / 2)) + 50 : parent.y
  return { x, y }
}

function addChild() {
  const parent = selNode.value
  if (!parent) return
  const { x, y } = childPosition(parent)
  const n = createNode('action', x, y)
  linkNodes(parent.id, n.id)
  focusLabel(n)
}

function addSibling() {
  const node = selNode.value
  if (!node) return
  const parentEdge = f.value.edges.find(e => e.to === node.id)
  const parent = parentEdge && f.value.nodes.find(n => n.id === parentEdge.from)
  if (parent) { select('node', parent.id); addChild(); return }
  const s = nodeSize(node)
  focusLabel(f.value.dir === 'TB' ? createNode('action', node.x + s.w + 40, node.y) : createNode('action', node.x, node.y + s.h + 40))
}

function removeSelected() {
  if (!sel.value) return
  if (sel.value.kind === 'node') {
    const id = sel.value.id
    f.value.nodes = f.value.nodes.filter(n => n.id !== id)
    f.value.edges = f.value.edges.filter(e => e.from !== id && e.to !== id)
  } else {
    f.value.edges = f.value.edges.filter(e => e.id !== sel.value.id)
  }
  sel.value = null
}

function reverseEdge() {
  const e = selEdge.value
  if (e) [e.from, e.to] = [e.to, e.from]
}

function clearColor() { delete selNode.value.color }

function finishLabel() { modalEl.value.focus() }

function setPage(v) {
  if (v) selNode.value.pageId = +v
  else delete selNode.value.pageId
}

async function focusLabel(node) {
  select('node', node.id)
  await nextTick()
  labelEl.value?.focus()
  labelEl.value?.select()
}

async function layout(dir) {
  autoLayout(f.value, dir)
  await nextTick()
  fit()
}

// ── Teclado / fechar ─────────────────────────────────────────────────
function onKeydown(e) {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
  if (e.key === 'Escape') {
    e.stopPropagation()
    if (typing) { e.target.blur(); modalEl.value.focus(); return }
    if (sel.value) select(null)
    else requestClose()
    return
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save(); return }
  if (e.key === 'Tab' && selNode.value && !(typing && e.target.tagName !== 'TEXTAREA')) { e.preventDefault(); addChild(); return }
  if (e.key === 'Enter' && e.shiftKey && selNode.value) { e.preventDefault(); addSibling(); return }
  if (typing) return
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected() }
  if (e.key === 'F2' && selNode.value) { e.preventDefault(); focusLabel(selNode.value) }
}

function requestClose() {
  if (JSON.stringify(f.value) !== initialJson && !confirm('Descartar as alterações do fluxo?')) return
  emit('close')
}

function save() {
  // nós de texto vazio viram "…" para não sumirem visualmente
  f.value.nodes.forEach(n => { if (!n.label.trim()) n.label = '…' })
  emit('save', normalizeFlow(JSON.parse(JSON.stringify(f.value))))
}

function onRemove() {
  if (confirm('Remover este fluxo da página?')) emit('remove')
}
</script>

<style scoped>
.fe-overlay { position: fixed; inset: 0; z-index: 400; background: rgba(15, 23, 32, .45); display: flex; align-items: center; justify-content: center; padding: 2vh 2vw; }
.fe-modal { width: 100%; height: 100%; max-width: 1500px; background: var(--bg2); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: 0 20px 60px rgba(0,0,0,.25); display: flex; flex-direction: column; overflow: hidden; outline: none; }
.fe-head { display: flex; align-items: center; gap: .75rem; padding: .65rem .9rem; border-bottom: 1px solid var(--border); flex-wrap: wrap; background: var(--bg3); }
.fe-title { display: flex; align-items: center; gap: .5rem; color: var(--accent); flex: 1 1 220px; min-width: 200px; }
.fe-caption { flex: 1; height: 32px; }
.fe-tools { display: flex; align-items: center; gap: .3rem; flex-wrap: wrap; }
.fe-group-label { font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: var(--text2); margin-right: .15rem; }
.fe-add { gap: .35rem; }
.fe-swatch { width: 12px; height: 10px; border: 1.5px solid; border-radius: 3px; display: inline-block; }
.fe-swatch--pill { border-radius: 6px; }
.fe-swatch--diamond { width: 9px; height: 9px; transform: rotate(45deg); border-radius: 1px; }
.fe-swatch--note { border-style: dashed; border-radius: 1px; }
.fe-sep { width: 1px; height: 20px; background: var(--border); margin: 0 .3rem; }
.fe-actions { display: flex; gap: .4rem; margin-left: auto; }
.fe-danger { color: #dc2626; }
.fe-danger:hover:not(:disabled) { border-color: #dc262666; background: #dc262610; }

.fe-body { flex: 1; display: flex; min-height: 0; }
.fe-canvas { flex: 1; min-width: 0; height: 100%; background: var(--bg); cursor: grab; touch-action: none; user-select: none; }
.fe-canvas.panning { cursor: grabbing; }
.fe-canvas.connecting { cursor: crosshair; }
.fe-grid-dot { fill: var(--border-strong); }

.fe-node { cursor: move; }
.fe-node-shape { stroke-width: 1.6; transition: stroke-width .12s; }
.fe-node:hover .fe-node-shape { stroke-width: 2.2; }
.fe-node.sel .fe-node-shape { stroke-width: 2.8; filter: drop-shadow(0 0 4px var(--accent-border)); }
.fe-node.target .fe-node-shape { stroke-width: 3.2; stroke-dasharray: 5 3; }
.fe-node-text { font-size: 13px; fill: var(--text); pointer-events: none; }
.fe-handle { fill: var(--bg2); stroke: var(--accent); stroke-width: 2; cursor: crosshair; }
.fe-handle:hover { fill: var(--accent); }

.fe-edge { cursor: pointer; }
.fe-edge-hit { stroke: transparent; stroke-width: 14; fill: none; }
.fe-edge-line { stroke: var(--text2); stroke-width: 1.6; fill: none; }
.fe-edge-arrow { fill: var(--text2); }
.fe-edge:hover .fe-edge-line, .fe-edge.sel .fe-edge-line { stroke: var(--accent); stroke-width: 2.4; }
.fe-edge:hover .fe-edge-arrow, .fe-edge.sel .fe-edge-arrow { fill: var(--accent); }
.fe-edge-label-bg { fill: var(--bg2); stroke: var(--border); }
.fe-edge-label { font-size: 11px; fill: var(--text2); }
.fe-connect-preview { stroke: var(--accent); stroke-width: 2; stroke-dasharray: 6 4; fill: none; pointer-events: none; }

.fe-panel { width: 280px; flex-shrink: 0; border-left: 1px solid var(--border); padding: 1rem; overflow-y: auto; display: flex; flex-direction: column; gap: .35rem; background: var(--bg2); }
.fe-panel .field-label { margin: .6rem 0 .15rem; }
.fe-panel-title { font-weight: 700; font-size: .78rem; text-transform: uppercase; letter-spacing: .06em; color: var(--text2); }
.fe-textarea { height: auto; padding: .5rem .65rem; resize: vertical; line-height: 1.4; }
.fe-select { width: 100%; }
.fe-types { display: flex; flex-wrap: wrap; gap: .3rem; }
.fe-colors { display: flex; gap: .35rem; flex-wrap: wrap; }
.fe-color { width: 24px; height: 24px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; box-shadow: inset 0 0 0 2px var(--bg2); }
.fe-color.active { border-color: var(--text); }
.fe-color--auto { background: var(--bg3); color: var(--text2); font-size: .7rem; font-weight: 700; box-shadow: none; border-color: var(--border); }
.fe-color--auto.active { border-color: var(--text); }
.fe-check { display: flex; align-items: center; gap: .45rem; font-size: .82rem; margin-top: .6rem; color: var(--text); }
.fe-panel-actions { display: flex; gap: .35rem; flex-wrap: wrap; margin-top: 1rem; }
.fe-help { font-size: .82rem; color: var(--text2); line-height: 1.5; padding-left: 1rem; display: flex; flex-direction: column; gap: .5rem; margin-top: .3rem; }
.fe-help b { color: var(--text); }
.fe-help kbd { font-family: var(--mono); font-size: .72rem; padding: .05em .35em; border: 1px solid var(--border); border-radius: 4px; background: var(--bg3); }

@media (max-width: 900px) {
  .fe-body { flex-direction: column; }
  .fe-panel { width: auto; max-height: 40%; border-left: 0; border-top: 1px solid var(--border); }
}
</style>
