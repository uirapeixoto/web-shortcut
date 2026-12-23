<template>
  <div class="we">
    <!-- Barra de formatação: @mousedown.prevent mantém a seleção dentro do editor -->
    <div class="we-toolbar" @mousedown="onToolbarMouseDown">
      <select class="input we-block" :value="state.block" title="Estilo do parágrafo" @change="setBlock($event.target.value)">
        <option value="p">Parágrafo</option>
        <option value="h1">Título 1</option>
        <option value="h2">Título 2</option>
        <option value="h3">Título 3</option>
        <option value="h4">Título 4</option>
        <option value="pre">Código</option>
      </select>
      <span class="we-sep"></span>
      <button class="we-btn" :class="{ on: state.bold }" title="Negrito (Ctrl+B)" @click="exec('bold')"><b>B</b></button>
      <button class="we-btn" :class="{ on: state.italic }" title="Itálico (Ctrl+I)" @click="exec('italic')"><i>I</i></button>
      <button class="we-btn" :class="{ on: state.underline }" title="Sublinhado (Ctrl+U)" @click="exec('underline')"><u>U</u></button>
      <button class="we-btn" :class="{ on: state.strike }" title="Tachado" @click="exec('strikeThrough')"><s>S</s></button>
      <button class="we-btn we-mono" title="Código em linha" @click="wrapInline('code')">&lt;/&gt;</button>
      <button class="we-btn" title="Realce" @click="wrapInline('mark')"><span class="we-mark">A</span></button>
      <button class="we-btn" title="Tecla (ex.: Ctrl)" @click="wrapInline('kbd')"><span class="we-kbd">⌘</span></button>
      <span class="we-sep"></span>
      <button class="we-btn" :class="{ on: state.ul }" title="Lista (- espaço)" @click="toggleList('ul')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/></svg>
      </button>
      <button class="we-btn" :class="{ on: state.ol }" title="Lista numerada (1. espaço)" @click="toggleList('ol')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="10" y1="6" x2="20" y2="6"/><line x1="10" y1="12" x2="20" y2="12"/><line x1="10" y1="18" x2="20" y2="18"/><text x="2" y="8.5" font-size="7" fill="currentColor" stroke="none">1</text><text x="2" y="14.5" font-size="7" fill="currentColor" stroke="none">2</text><text x="2" y="20.5" font-size="7" fill="currentColor" stroke="none">3</text></svg>
      </button>
      <button class="we-btn" :class="{ on: state.block === 'blockquote' }" title="Citação (> espaço)" @click="toggleQuote">❝</button>
      <div class="we-menu-wrap">
        <button class="we-btn we-btn--wide" :class="{ on: state.callout }" title="Destaque (informação, dica, atenção, perigo)" @click="calloutMenu = !calloutMenu">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>▾
        </button>
        <div v-if="calloutMenu" class="we-menu">
          <button v-for="(c, key) in CALLOUTS" :key="key" @click="setCallout(key)">{{ c.icon }} {{ c.label }}</button>
          <button v-if="state.callout" @click="setCallout(null)">✕ Remover destaque</button>
        </div>
      </div>
      <span class="we-sep"></span>
      <button class="we-btn" title="Link (Ctrl+K)" @click="openLink">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
      </button>
      <button class="we-btn" title="Imagem (também pode colar ou arrastar)" @click="pickImage">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
      </button>
      <button class="we-btn we-btn--wide we-flow-btn" title="Fluxo de ações / mapa mental" @click="openFlow(null)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M9 6h4a2 2 0 0 1 2 2v7"/></svg>
        Fluxo
      </button>
      <button class="we-btn" title="Tabela" @click="insertTable">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="12" y1="3" x2="12" y2="21"/></svg>
      </button>
      <button class="we-btn" title="Linha divisória" @click="exec('insertHorizontalRule'); ensureTrailingParagraph()">―</button>
      <span class="we-sep"></span>
      <button class="we-btn" title="Desfazer (Ctrl+Z)" @click="exec('undo')">↶</button>
      <button class="we-btn" title="Refazer (Ctrl+Y)" @click="exec('redo')">↷</button>
      <button class="we-btn" title="Limpar formatação" @click="exec('removeFormat')"><span class="we-clear">T<sub>x</sub></span></button>
      <span v-if="pending" class="we-uploading"><span class="we-spinner"></span> Enviando {{ pending }} imagem{{ pending > 1 ? 'ns' : '' }}…</span>
    </div>

    <!-- Barra contextual da tabela -->
    <div v-if="state.inTable" class="we-subbar" @mousedown.prevent>
      <span class="we-subbar-label">Tabela</span>
      <button class="btn btn-compact" @click="tableOp('rowAbove')">+ Linha acima</button>
      <button class="btn btn-compact" @click="tableOp('rowBelow')">+ Linha abaixo</button>
      <button class="btn btn-compact" @click="tableOp('colLeft')">+ Coluna à esquerda</button>
      <button class="btn btn-compact" @click="tableOp('colRight')">+ Coluna à direita</button>
      <button class="btn btn-compact" @click="tableOp('delRow')">− Linha</button>
      <button class="btn btn-compact" @click="tableOp('delCol')">− Coluna</button>
      <button class="btn btn-compact we-danger" @click="tableOp('delTable')">Excluir tabela</button>
    </div>

    <div class="we-scroll" ref="scrollEl" @scroll="positionImgBar">
      <div ref="ed" class="wiki-content we-area" :class="{ 'is-empty': isEmpty }" contenteditable="true" spellcheck="true"
           data-placeholder="Comece a escrever o manual…  Dicas: “## ” cria um título, “- ” uma lista, cole imagens com Ctrl+V."
           @input="onInput" @paste="onPaste" @dragover="onDragOver" @drop="onDrop"
           @keydown="onKeydown" @click="onClick"></div>

      <!-- Barra flutuante da imagem selecionada -->
      <div v-if="selImg" class="we-imgbar" :style="imgBarStyle" @mousedown.prevent>
        <button v-for="w in ['25%', '50%', '75%', '100%']" :key="w" :class="{ on: selImg.style.width === w }" @click="setImgWidth(w)">{{ w }}</button>
        <button :class="{ on: !selImg.style.width }" title="Tamanho original" @click="setImgWidth('')">auto</button>
        <span class="we-sep"></span>
        <button v-for="a in aligns" :key="a.cls" :class="{ on: selImg.classList.contains(a.cls) }" :title="a.title" @click="setImgAlign(a.cls)">{{ a.icon }}</button>
        <span class="we-sep"></span>
        <button title="Texto alternativo (acessibilidade e busca)" @click="setImgAlt">Alt</button>
        <button class="we-danger" title="Remover imagem" @click="removeImg">✕</button>
      </div>
    </div>

    <input ref="fileEl" type="file" accept="image/*" multiple hidden @change="onFilePicked" />

    <!-- Diálogo de link -->
    <div v-if="link.open" class="we-dialog-overlay" @mousedown.self="link.open = false">
      <form class="we-dialog card" @submit.prevent="applyLink" @keydown.esc.stop="link.open = false">
        <h3>Link</h3>
        <label class="field-label">Texto</label>
        <input v-model="link.text" class="input" placeholder="Texto exibido" />
        <label class="field-label">Página da wiki</label>
        <select class="input" v-model="link.pageId" @change="link.href = link.pageId ? `/wiki/${link.pageId}` : link.href">
          <option value="">— endereço externo —</option>
          <option v-for="p in pageOptions" :key="p.id" :value="String(p.id)">{{ p.label }}</option>
        </select>
        <label class="field-label">Endereço</label>
        <input ref="linkHrefEl" v-model="link.href" class="input" placeholder="https://…" :disabled="!!link.pageId" />
        <div class="we-dialog-actions">
          <button v-if="link.anchor" type="button" class="btn btn-compact we-danger" @click="removeLink">Remover link</button>
          <span style="flex:1"></span>
          <button type="button" class="btn btn-compact" @click="link.open = false">Cancelar</button>
          <button type="submit" class="btn btn-compact btn-primary" :disabled="!link.href.trim()">Aplicar</button>
        </div>
      </form>
    </div>

    <WikiFlowEditor :open="flowEd.open" :flow="flowEd.flow" :pages="pages" :can-remove="!!flowEd.fig"
                    @save="onFlowSave" @remove="onFlowRemove" @close="flowEd.open = false" />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted, nextTick } from 'vue'
import WikiFlowEditor from './WikiFlowEditor.vue'
import { sanitizeWikiHtml, hydrateFlows, serializeEditor, plainText, CALLOUTS } from '../utils/wikiHtml.js'
import { uploadWikiImage, dataUrlToBlob, formatBytes } from '../utils/image.js'

const props = defineProps({
  content: { type: String, default: '' },
  pageId: { type: Number, required: true },
  pages: { type: Array, default: () => [] },
})
const emit = defineEmits(['change', 'notify'])

const ed = ref(null)
const scrollEl = ref(null)
const fileEl = ref(null)
const linkHrefEl = ref(null)
const pending = ref(0)
const isEmpty = ref(false)
const calloutMenu = ref(false)
const selImg = ref(null)
const imgBarStyle = ref({})
const state = reactive({ block: 'p', bold: false, italic: false, underline: false, strike: false, ul: false, ol: false, callout: false, inTable: false })
const link = reactive({ open: false, text: '', href: '', pageId: '', anchor: null })
const flowEd = reactive({ open: false, flow: null, fig: null, range: null })
const aligns = [
  { cls: 'align-left', icon: '⇤', title: 'À esquerda, texto ao lado' },
  { cls: 'align-center', icon: '↔', title: 'Centralizada' },
  { cls: 'align-right', icon: '⇥', title: 'À direita, texto ao lado' },
]
let savedRange = null
let uploadSeq = 0
const blobUrls = new Set()

const pageOptions = computed(() => {
  const byParent = new Map()
  for (const p of props.pages) {
    const k = p.parent_id ?? null
    if (!byParent.has(k)) byParent.set(k, [])
    byParent.get(k).push(p)
  }
  const out = []
  const walk = (pid, depth) => (byParent.get(pid) || []).forEach(p => {
    if (p.id !== props.pageId) out.push({ id: p.id, label: `${'  '.repeat(depth)}${depth ? '└ ' : ''}${p.title}` })
    walk(p.id, depth + 1)
  })
  walk(null, 0)
  return out
})

// ── Ciclo de vida ────────────────────────────────────────────────────
onMounted(() => {
  document.execCommand('defaultParagraphSeparator', false, 'p')
  ed.value.innerHTML = sanitizeWikiHtml(props.content)
  hydrateFlows(ed.value, { editable: true })
  ensureTrailingParagraph()
  checkEmpty()
  document.addEventListener('selectionchange', onSelectionChange)
  document.addEventListener('mousedown', onDocMouseDown)
  uploadDataImages()
})
onUnmounted(() => {
  document.removeEventListener('selectionchange', onSelectionChange)
  document.removeEventListener('mousedown', onDocMouseDown)
  blobUrls.forEach(u => URL.revokeObjectURL(u))
})

defineExpose({
  getHtml: () => serializeEditor(ed.value),
  focus: () => ed.value?.focus(),
  pending,
})

// ── Seleção ──────────────────────────────────────────────────────────
function inEditor(node) { return node && ed.value && ed.value.contains(node) }

function onSelectionChange() {
  const s = document.getSelection()
  if (!s.rangeCount || !inEditor(s.anchorNode)) return
  savedRange = s.getRangeAt(0).cloneRange()
  updateState()
}

function restoreSelection() {
  ed.value.focus()
  if (savedRange && inEditor(savedRange.startContainer)) {
    const s = document.getSelection()
    s.removeAllRanges()
    s.addRange(savedRange)
  }
}

function anchorEl() {
  const s = document.getSelection()
  let n = s.rangeCount ? s.anchorNode : null
  if (!inEditor(n)) return null
  return n.nodeType === 1 ? n : n.parentElement
}

function closestIn(sel) {
  const el = anchorEl()
  const found = el?.closest(sel)
  return found && inEditor(found) && found !== ed.value ? found : null
}

/** Bloco de nível superior (filho direto do editor) que contém o cursor. */
function topBlock() {
  let el = anchorEl()
  if (!el || el === ed.value) return null
  while (el.parentElement !== ed.value) el = el.parentElement
  return el
}

function updateState() {
  const q = c => { try { return document.queryCommandState(c) } catch { return false } }
  Object.assign(state, {
    bold: q('bold'), italic: q('italic'), underline: q('underline'), strike: q('strikeThrough'),
    ul: closestIn('ul, ol')?.tagName === 'UL', ol: closestIn('ul, ol')?.tagName === 'OL',
    callout: !!closestIn('.wiki-callout'), inTable: !!closestIn('table'),
  })
  const b = closestIn('h1, h2, h3, h4, pre, blockquote')
  state.block = b ? b.tagName.toLowerCase() : 'p'
}

function onToolbarMouseDown(e) {
  // mantém a seleção do editor; <select> precisa do mousedown para abrir
  if (e.target.tagName !== 'SELECT') e.preventDefault()
}

function onDocMouseDown(e) {
  if (calloutMenu.value && !e.target.closest('.we-menu-wrap')) calloutMenu.value = false
  if (selImg.value && e.target !== selImg.value && !e.target.closest('.we-imgbar')) selImg.value = null
}

// ── Comandos ─────────────────────────────────────────────────────────
function checkEmpty() {
  const el = ed.value
  isEmpty.value = !!el && !el.textContent.trim() && !el.querySelector('img, figure, table, hr, ul, ol, pre, blockquote, .wiki-callout, h1, h2, h3, h4')
}

function changed() {
  checkEmpty()
  emit('change')
  updateState()
}

function exec(cmd, value = null) {
  restoreSelection()
  document.execCommand(cmd, false, value)
  changed()
}

function setBlock(tag) {
  restoreSelection()
  document.execCommand('formatBlock', false, `<${tag}>`)
  if (tag === 'pre') ensureTrailingParagraph()
  changed()
}

/**
 * Listas feitas à mão: o execCommand('insertUnorderedList') do Chrome, num <p>,
 * gera <p><ul>…</ul></p> (HTML inválido que quebra o resto da edição).
 */
function toggleList(tag) {
  restoreSelection()
  const list = closestIn('ul, ol')
  if (list) {
    if (list.tagName.toLowerCase() === tag) {
      // desfaz a lista: cada item vira parágrafo
      const ps = [...list.children].map(li => { const p = document.createElement('p'); p.append(...li.childNodes); if (!p.firstChild) p.innerHTML = '<br>'; return p })
      list.replaceWith(...ps)
      if (ps[0]) placeCaret(ps[0], true)
    } else {
      const other = document.createElement(tag)
      other.append(...list.childNodes)
      list.replaceWith(other)
    }
    return changed()
  }
  const block = closestIn('p, h1, h2, h3, h4') || topBlock()
  const ul = document.createElement(tag)
  const li = document.createElement('li')
  ul.append(li)
  if (block && block !== ed.value) {
    li.append(...block.childNodes)
    block.replaceWith(ul)
  } else {
    insertBlockNode(ul)
  }
  if (!li.firstChild) li.innerHTML = '<br>'
  placeCaret(li, true)
  ensureTrailingParagraph()
  changed()
}

function toggleQuote() {
  setBlock(state.block === 'blockquote' ? 'p' : 'blockquote')
}

function wrapInline(tag) {
  restoreSelection()
  const existing = closestIn(tag)
  if (existing) { // alterna: remove o elemento
    existing.replaceWith(...existing.childNodes)
    return changed()
  }
  const s = document.getSelection()
  const text = s.toString() || (tag === 'kbd' ? 'Ctrl' : tag === 'code' ? 'código' : 'texto')
  const esc = text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
  // zero-width space depois permite continuar digitando fora do elemento
  document.execCommand('insertHTML', false, `<${tag}>${esc}</${tag}>​`)
  changed()
}

function setCallout(type) {
  calloutMenu.value = false
  restoreSelection()
  const existing = closestIn('.wiki-callout')
  if (existing) {
    if (!type) existing.replaceWith(...existing.childNodes)
    else existing.className = `wiki-callout wiki-callout--${type}`
    return changed()
  }
  if (!type) return
  let block = topBlock()
  if (!block) {
    block = document.createElement('p')
    block.innerHTML = '<br>'
    ed.value.append(block)
  }
  const box = document.createElement('div')
  box.className = `wiki-callout wiki-callout--${type}`
  block.before(box)
  box.append(block)
  placeCaret(block, true)
  ensureTrailingParagraph()
  changed()
}

function placeCaret(node, atEnd = false) {
  const r = document.createRange()
  r.selectNodeContents(node)
  r.collapse(!atEnd)
  const s = document.getSelection()
  s.removeAllRanges()
  s.addRange(r)
  savedRange = r.cloneRange()
}

/** Garante um parágrafo editável no fim (dá para sair de tabela/fluxo/código/destaque). */
function ensureTrailingParagraph() {
  const last = ed.value.lastElementChild
  if (!last || last.tagName !== 'P' || last.closest('.wiki-callout') !== null) {
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    ed.value.append(p)
  }
}

function insertBlockNode(node) {
  restoreSelection()
  const block = topBlock()
  if (block && !block.textContent.trim() && block.tagName === 'P' && !block.querySelector('img')) block.replaceWith(node)
  else if (block) block.after(node)
  else ed.value.append(node)
  if (!node.nextElementSibling) {
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    node.after(p)
  }
  ensureTrailingParagraph()
}

// ── Teclado ──────────────────────────────────────────────────────────
const MD_TRIGGERS = { '#': 'h1', '##': 'h2', '###': 'h3', '####': 'h4', '>': 'blockquote', '```': 'pre', '-': 'ul', '*': 'ul', '1.': 'ol' }

function onKeydown(e) {
  const mod = e.ctrlKey || e.metaKey
  // atalhos globais do app (Ctrl+K kanban, Ctrl+A agendador…) não devem roubar teclas do editor
  if (mod && ['k', 'a', 'm', 'j'].includes(e.key.toLowerCase())) e.stopPropagation()
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openLink(); return }

  if (e.key === 'Tab') {
    if (closestIn('pre')) { e.preventDefault(); document.execCommand('insertText', false, '  '); return }
    if (closestIn('li')) { e.preventDefault(); document.execCommand(e.shiftKey ? 'outdent' : 'indent'); changed(); return }
    const cell = closestIn('td, th')
    if (cell) { e.preventDefault(); moveCell(cell, e.shiftKey ? -1 : 1); return }
  }

  if (e.key === 'Enter' && !e.shiftKey && !mod) {
    const pre = closestIn('pre')
    if (pre) { e.preventDefault(); newlineInPre(pre); changed(); return }
    // Enter numa linha vazia dentro de destaque/citação sai do bloco
    const p = closestIn('p')
    const box = p && (p.parentElement.closest('.wiki-callout, blockquote'))
    if (p && box && inEditor(box) && !p.textContent.trim() && !p.nextElementSibling && p.parentElement === box) {
      e.preventDefault()
      box.after(p)
      if (!box.textContent.trim()) box.remove()
      placeCaret(p)
      changed()
      return
    }
  }

  if (e.key === ' ' && !mod) {
    const block = topBlock()
    const s = document.getSelection()
    if (block && block.tagName === 'P' && s.isCollapsed) {
      const trigger = MD_TRIGGERS[block.textContent]
      const atEnd = s.anchorNode.nodeType === 3 ? s.anchorOffset === s.anchorNode.length : true
      if (trigger && atEnd) {
        e.preventDefault()
        block.innerHTML = '<br>'
        placeCaret(block)
        if (trigger === 'ul' || trigger === 'ol') { toggleList(trigger); return }
        document.execCommand('formatBlock', false, `<${trigger}>`)
        if (trigger === 'pre') ensureTrailingParagraph()
        changed()
      }
    }
  }
}

function newlineInPre(pre) {
  const s = document.getSelection()
  const r = s.getRangeAt(0)
  r.deleteContents()
  const nl = document.createTextNode('\n')
  r.insertNode(nl)
  // o navegador só mostra a linha nova no fim do <pre> se houver algo depois dela
  const after = document.createRange()
  after.setStartAfter(nl)
  after.setEndAfter(pre.lastChild)
  if (!after.toString().length) nl.after(document.createTextNode('\n'))
  r.setStartAfter(nl)
  r.collapse(true)
  s.removeAllRanges()
  s.addRange(r)
}

function moveCell(cell, dir) {
  const cells = [...cell.closest('table').querySelectorAll('th, td')]
  const next = cells[cells.indexOf(cell) + dir]
  if (next) selectCell(next)
  else if (dir > 0) { tableOp('rowBelow'); const c2 = [...cell.closest('table').querySelectorAll('th, td')]; selectCell(c2[cells.indexOf(cell) + 1] || cell) }
}

/** Seleciona o conteúdo da célula (como planilhas): digitar substitui, ex.: "Coluna 1". */
function selectCell(cell) {
  const r = document.createRange()
  if (cell.textContent) r.selectNodeContents(cell)
  else { r.setStart(cell, 0); r.collapse(true) }
  const s = document.getSelection()
  s.removeAllRanges()
  s.addRange(r)
  savedRange = r.cloneRange()
}

function onInput() {
  if (!ed.value.firstElementChild && !ed.value.textContent) ensureTrailingParagraph()
  if (selImg.value && !ed.value.contains(selImg.value)) selImg.value = null
  positionImgBar()
  changed()
}

// ── Clique: imagens e fluxos ─────────────────────────────────────────
function onClick(e) {
  const fig = e.target.closest('figure.wiki-flow')
  if (fig && inEditor(fig)) { openFlow(fig); return }
  if (e.target.tagName === 'IMG' && inEditor(e.target)) {
    selImg.value = e.target
    nextTick(positionImgBar)
  }
}

function positionImgBar() {
  if (!selImg.value) return
  const wrap = scrollEl.value.getBoundingClientRect()
  const r = selImg.value.getBoundingClientRect()
  imgBarStyle.value = {
    top: `${Math.max(4, r.top - wrap.top + scrollEl.value.scrollTop - 42)}px`,
    left: `${Math.max(4, r.left - wrap.left + r.width / 2)}px`,
  }
}

function setImgWidth(w) {
  selImg.value.style.width = w
  if (!w) selImg.value.removeAttribute('style')
  nextTick(positionImgBar)
  changed()
}

function setImgAlign(cls) {
  const img = selImg.value
  const had = img.classList.contains(cls)
  aligns.forEach(a => img.classList.remove(a.cls))
  if (!had) img.classList.add(cls)
  nextTick(positionImgBar)
  changed()
}

function setImgAlt() {
  const alt = prompt('Texto alternativo da imagem:', selImg.value.alt || '')
  if (alt !== null) { selImg.value.alt = alt.trim(); changed() }
}

function removeImg() {
  selImg.value.remove()
  selImg.value = null
  changed()
}

// ── Imagens: upload, colar, arrastar ─────────────────────────────────
function pickImage() {
  fileEl.value.value = ''
  fileEl.value.click()
}

function onFilePicked(e) {
  const files = [...e.target.files]
  restoreSelection()
  insertImages(files)
}

function insertImages(files) {
  for (const file of files.filter(f => f.type.startsWith('image/'))) {
    const id = `up${++uploadSeq}`
    const url = URL.createObjectURL(file)
    blobUrls.add(url)
    document.execCommand('insertHTML', false, `<img class="wiki-img align-center" data-upload="${id}" src="${url}" alt="">`)
    upload(id, file)
  }
  changed()
}

async function upload(id, file) {
  pending.value++
  try {
    const res = await uploadWikiImage(file, props.pageId)
    const img = ed.value?.querySelector(`img[data-upload="${id}"]`)
    if (img) {
      img.src = res.url
      img.removeAttribute('data-upload')
      if (!img.alt) img.alt = (file.name || '').replace(/\.[^.]+$/, '').replace(/^image$/, '')
    }
    if (res.prepared.resized) {
      emit('notify', `Imagem redimensionada: ${formatBytes(res.prepared.originalSize)} → ${formatBytes(res.prepared.blob.size)}`, 'info')
    }
  } catch (err) {
    ed.value?.querySelector(`img[data-upload="${id}"]`)?.remove()
    emit('notify', err.message || 'Falha ao enviar imagem', 'error')
  } finally {
    pending.value--
    changed()
  }
}

/** Imagens embutidas como data: (vindas de HTML colado) viram uploads normais. */
async function uploadDataImages() {
  for (const img of ed.value.querySelectorAll('img[src^="data:"]:not([data-upload])')) {
    const id = `up${++uploadSeq}`
    img.setAttribute('data-upload', id)
    try {
      const blob = await dataUrlToBlob(img.src)
      upload(id, new File([blob], 'colada', { type: blob.type }))
    } catch {
      img.remove()
    }
  }
}

function onPaste(e) {
  const cd = e.clipboardData
  if (!cd) return
  const files = [...cd.files].filter(f => f.type.startsWith('image/'))
  const html = cd.getData('text/html')
  const text = cd.getData('text/plain')
  // Imagem pura (print, "copiar imagem"): envia o arquivo. HTML com texto (Word, sites) tem prioridade.
  if (files.length && (!html || !plainText(html))) {
    e.preventDefault()
    insertImages(files)
    return
  }
  if (closestIn('pre')) {
    e.preventDefault()
    document.execCommand('insertText', false, text)
    return
  }
  if (html) {
    e.preventDefault()
    const clean = sanitizeWikiHtml(html.replace(/<!--StartFragment-->|<!--EndFragment-->/g, ''))
    document.execCommand('insertHTML', false, clean)
    hydrateFlows(ed.value, { editable: true })
    uploadDataImages()
    changed()
  }
}

function onDragOver(e) {
  if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault()
}

function onDrop(e) {
  const files = [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/'))
  if (!files.length) return
  e.preventDefault()
  // posiciona o cursor onde a imagem foi solta
  let range = null
  if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(e.clientX, e.clientY)
  else if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(e.clientX, e.clientY)
    if (pos) { range = document.createRange(); range.setStart(pos.offsetNode, pos.offset) }
  }
  ed.value.focus()
  if (range && inEditor(range.startContainer)) {
    const s = document.getSelection()
    s.removeAllRanges()
    s.addRange(range)
  }
  insertImages(files)
}

// ── Links ────────────────────────────────────────────────────────────
async function openLink() {
  const a = closestIn('a')
  const s = document.getSelection()
  if (s.rangeCount && inEditor(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange()
  const href = a?.getAttribute('href') || ''
  const m = href.match(/^\/wiki\/(\d+)$/)
  Object.assign(link, {
    open: true, anchor: a, href,
    text: a ? a.textContent : s.toString(),
    pageId: m ? m[1] : '',
  })
  await nextTick()
  linkHrefEl.value?.focus()
}

function applyLink() {
  let href = link.href.trim()
  if (!href) return
  if (!/^(https?:|mailto:|tel:|\/|#)/i.test(href)) href = `https://${href}`
  const text = link.text.trim() || (link.pageId ? pageOptions.value.find(p => String(p.id) === link.pageId)?.label.trim().replace(/^└ /, '') : href)
  link.open = false
  restoreSelection()
  if (link.anchor && inEditor(link.anchor)) {
    link.anchor.setAttribute('href', href)
    if (text && link.anchor.textContent !== text) link.anchor.textContent = text
  } else {
    const a = document.createElement('a')
    a.href = href
    a.textContent = text
    document.execCommand('insertHTML', false, a.outerHTML)
  }
  changed()
}

function removeLink() {
  const a = link.anchor
  link.open = false
  if (a && inEditor(a)) a.replaceWith(...a.childNodes)
  changed()
}

// ── Tabelas ──────────────────────────────────────────────────────────
function insertTable() {
  const head = '<th>Coluna 1</th><th>Coluna 2</th><th>Coluna 3</th>'
  const row = '<td><br></td><td><br></td><td><br></td>'
  const t = document.createElement('table')
  t.innerHTML = `<thead><tr>${head}</tr></thead><tbody><tr>${row}</tr><tr>${row}</tr></tbody>`
  insertBlockNode(t)
  selectCell(t.querySelector('th'))
  changed()
}

function tableOp(op) {
  const cell = closestIn('td, th')
  if (!cell) return
  const row = cell.parentElement
  const table = cell.closest('table')
  const idx = cell.cellIndex
  const emptyRow = () => {
    const tr = document.createElement('tr')
    for (let i = 0; i < row.cells.length; i++) tr.insertCell().innerHTML = '<br>'
    return tr
  }
  if (op === 'rowAbove' || op === 'rowBelow') {
    const tr = emptyRow()
    if (row.parentElement.tagName === 'THEAD') {
      if (table.tBodies[0]) table.tBodies[0].prepend(tr)
      else table.createTBody().append(tr)
    } else if (op === 'rowAbove') row.before(tr)
    else row.after(tr)
    placeCaret(tr.cells[Math.min(idx, tr.cells.length - 1)])
  } else if (op === 'colLeft' || op === 'colRight') {
    for (const r of table.rows) {
      const ref = r.cells[idx]
      const c = document.createElement(r.parentElement.tagName === 'THEAD' ? 'th' : 'td')
      c.innerHTML = '<br>'
      if (!ref) r.append(c)
      else if (op === 'colLeft') ref.before(c)
      else ref.after(c)
    }
  } else if (op === 'delRow') {
    row.remove()
    if (!table.querySelector('td, th')) table.remove()
  } else if (op === 'delCol') {
    for (const r of [...table.rows]) r.cells[idx]?.remove()
    if (!table.querySelector('td, th')) table.remove()
  } else if (op === 'delTable') {
    table.remove()
  }
  ensureTrailingParagraph()
  changed()
}

// ── Fluxos ───────────────────────────────────────────────────────────
function openFlow(fig) {
  if (!fig) {
    const s = document.getSelection()
    if (s.rangeCount && inEditor(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange()
  }
  let flow = null
  if (fig) { try { flow = JSON.parse(fig.getAttribute('data-flow')) } catch { flow = null } }
  Object.assign(flowEd, { open: true, flow, fig })
}

function onFlowSave(flow) {
  let fig = flowEd.fig
  if (!fig || !inEditor(fig)) {
    fig = document.createElement('figure')
    fig.className = 'wiki-flow'
    insertBlockNode(fig)
  }
  fig.setAttribute('data-flow', JSON.stringify(flow))
  hydrateFlows(fig.parentElement, { editable: true })
  flowEd.open = false
  changed()
}

function onFlowRemove() {
  flowEd.fig?.remove()
  flowEd.open = false
  ensureTrailingParagraph()
  changed()
}
</script>

<style scoped>
.we { display: flex; flex-direction: column; min-height: 0; flex: 1; background: var(--bg2); }
.we-toolbar { display: flex; align-items: center; gap: 2px; flex-wrap: wrap; padding: .45rem .6rem; border-bottom: 1px solid var(--border); background: var(--bg3); position: sticky; top: 0; z-index: 5; }
.we-block { height: 30px; padding: 0 .4rem; font-size: .8rem; width: 112px; margin-right: 2px; }
.we-btn { min-width: 30px; height: 30px; padding: 0 .35rem; display: inline-flex; align-items: center; justify-content: center; gap: .25rem; border: 1px solid transparent; border-radius: var(--radius-sm); background: transparent; color: var(--text); cursor: pointer; font-size: .88rem; }
.we-btn:hover { background: var(--hover); border-color: var(--border); }
.we-btn.on { background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent); }
.we-btn--wide { padding: 0 .5rem; }
.we-flow-btn { color: var(--accent); font-weight: 600; font-size: .8rem; }
.we-mono { font-family: var(--mono); font-size: .78rem; }
.we-mark { background: #fde68a; color: #1f2a33; padding: 0 .25em; border-radius: 2px; font-weight: 600; }
.we-kbd { font-size: .8rem; border: 1px solid var(--border-strong); border-bottom-width: 2px; border-radius: 3px; padding: 0 .25em; }
.we-clear sub { font-size: .6em; }
.we-sep { width: 1px; height: 18px; background: var(--border-strong); margin: 0 .3rem; }
.we-menu-wrap { position: relative; }
.we-menu { position: absolute; top: 34px; left: 0; z-index: 20; background: var(--bg2); border: 1px solid var(--border); border-radius: var(--radius-sm); box-shadow: 0 8px 24px rgba(0,0,0,.12); padding: .25rem; display: flex; flex-direction: column; min-width: 170px; }
.we-menu button { text-align: left; padding: .45rem .6rem; border: 0; background: none; color: var(--text); font-size: .84rem; border-radius: 4px; cursor: pointer; }
.we-menu button:hover { background: var(--hover); }
.we-uploading { margin-left: auto; font-size: .78rem; color: var(--text2); display: inline-flex; align-items: center; gap: .4rem; }
.we-spinner { width: 12px; height: 12px; border: 2px solid var(--border-strong); border-top-color: var(--accent); border-radius: 50%; animation: we-spin .8s linear infinite; }
@keyframes we-spin { to { transform: rotate(360deg); } }

.we-subbar { display: flex; align-items: center; gap: .35rem; flex-wrap: wrap; padding: .35rem .6rem; border-bottom: 1px solid var(--border); background: var(--accent-soft); }
.we-subbar-label { font-size: .72rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--accent); margin-right: .3rem; }
.we-danger { color: #dc2626 !important; }

.we-scroll { flex: 1; overflow-y: auto; position: relative; }
.we-area { min-height: 100%; padding: 1.6rem 2rem 30vh; outline: none; max-width: 900px; margin: 0 auto; }
.we-area { position: relative; }
.we-area.is-empty::before { content: attr(data-placeholder); color: var(--text2); opacity: .7; position: absolute; top: 1.6rem; left: 2rem; right: 2rem; pointer-events: none; }

/* Elementos editáveis: feedback visual */
.we-area :deep(img.wiki-img) { cursor: pointer; }
.we-area :deep(img.wiki-img:hover) { outline: 2px solid var(--accent-border); outline-offset: 2px; }
.we-area :deep(img[data-upload]) { opacity: .45; filter: grayscale(.5); }
.we-area :deep(figure.wiki-flow) { cursor: pointer; position: relative; user-select: none; }
.we-area :deep(figure.wiki-flow:hover) { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.we-area :deep(figure.wiki-flow:hover)::after { content: '✎ Clique para editar o fluxo'; position: absolute; top: 8px; right: 10px; font-size: .72rem; color: var(--accent); background: var(--bg2); border: 1px solid var(--accent-border); border-radius: 4px; padding: .15rem .45rem; }
.we-area :deep(td), .we-area :deep(th) { min-width: 80px; }

.we-imgbar { position: absolute; transform: translateX(-50%); z-index: 10; display: flex; align-items: center; gap: 2px; background: var(--side-bg); color: var(--side-text); border-radius: var(--radius-sm); padding: 3px; box-shadow: 0 6px 20px rgba(0,0,0,.25); }
.we-imgbar button { border: 0; background: transparent; color: inherit; font-size: .75rem; padding: .3rem .45rem; border-radius: 4px; cursor: pointer; }
.we-imgbar button:hover { background: var(--side-hover); }
.we-imgbar button.on { background: var(--side-active); color: #fff; }
.we-imgbar .we-sep { background: #ffffff30; }

.we-dialog-overlay { position: fixed; inset: 0; z-index: 350; background: rgba(15,23,32,.35); display: flex; align-items: flex-start; justify-content: center; padding-top: 14vh; }
.we-dialog { width: min(440px, 92vw); padding: 1.2rem 1.3rem; display: flex; flex-direction: column; gap: .2rem; }
.we-dialog h3 { font-size: 1rem; margin-bottom: .4rem; }
.we-dialog .field-label { margin: .5rem 0 .1rem; }
.we-dialog .input { width: 100%; }
.we-dialog-actions { display: flex; gap: .4rem; margin-top: 1rem; align-items: center; }

@media (max-width: 768px) { .we-area { padding: 1rem 1rem 30vh; } }
</style>
