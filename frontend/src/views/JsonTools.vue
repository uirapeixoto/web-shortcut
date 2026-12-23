<template>
  <div class="page jv-page" @dragover.prevent="dragging = true" @dragleave.self="dragging = false" @drop.prevent="onDrop">
    <!-- Cabeçalho -->
    <div class="page-head">
      <div>
        <h1 class="page-title">JSON</h1>
        <p class="page-sub">
          <template v-if="parsed.ok">
            {{ sources.length }} {{ sources.length === 1 ? 'tabela' : 'tabelas' }} · {{ rootInfo }} · {{ formatBytes(byteSize) }}
          </template>
          <template v-else>Cole um JSON ou carregue um arquivo.</template>
          <span class="jv-toast" :class="{ visible: toast }">{{ toast }}</span>
        </p>
      </div>
      <div class="page-actions">
        <button class="btn" @click="fileInput.click()">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
          Carregar arquivo
        </button>
        <button class="btn" :disabled="!parsed.ok" title="Indentar com 2 espaços" @click="reformat(2)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="9" y1="13" x2="15" y2="13" /><line x1="9" y1="17" x2="13" y2="17" /></svg>
          Formatar
        </button>
        <button class="btn" :disabled="!parsed.ok" title="Remover espaços e quebras de linha" @click="reformat(0)">Minificar</button>
        <button class="btn" :disabled="!parsed.ok" title="Ordenar as chaves de todos os objetos (A→Z)" @click="sortKeys">Ordenar chaves</button>
        <button class="btn" :disabled="!parsed.ok" @click="copyValue(data)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
          Copiar
        </button>
        <button class="btn" :disabled="!text" @click="clearAll">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20H7L3 16l10-10 7 7-3.5 3.5" /><line x1="6" y1="11" x2="13" y2="18" /></svg>
          Limpar
        </button>
        <input ref="fileInput" type="file" accept=".json,.ndjson,.jsonl,application/json,text/plain" hidden @change="onFile" />
      </div>
    </div>

    <!-- Entrada -->
    <label class="field-label" for="jv-input">JSON de entrada</label>
    <textarea
      id="jv-input"
      ref="inputEl"
      v-model="text"
      class="jv-input"
      :class="{ 'jv-input--error': parsed.error }"
      spellcheck="false"
      placeholder='{"usuarios": [{"nome": "Ana", "idade": 30}]}'
      @paste="onTextareaPaste"
    ></textarea>

    <div v-if="parsed.error" class="jv-alert jv-alert--error">
      <strong>JSON inválido</strong>
      <span v-if="parsed.error.line"> — linha {{ parsed.error.line }}, coluna {{ parsed.error.col }}</span>
      <div class="jv-alert-msg">{{ parsed.error.message }}</div>
      <pre v-if="parsed.error.snippet">{{ parsed.error.snippet }}</pre>
    </div>
    <div v-else-if="parsed.fixes?.length" class="jv-alert jv-alert--warn">
      <span>
        <strong>JSON corrigido automaticamente:</strong> {{ parsed.fixes.join(', ') }}.
      </span>
      <button class="btn btn-compact" title="Substituir o texto pelo JSON válido equivalente" @click="reformat(2)">Aplicar correção</button>
    </div>
    <div v-if="parsed.ok && parsed.bigNumbers" class="jv-alert jv-alert--warn">
      Inteiros com 16+ dígitos excedem o limite do JavaScript e podem ter sido arredondados (ex.: IDs de 64 bits).
    </div>

    <!-- Estado vazio -->
    <div v-if="!parsed.ok" class="card jv-empty-state">
      <div class="jv-empty-icon">{ }</div>
      <div class="jv-empty-title">Cole um JSON ou carregue um arquivo</div>
      <div class="jv-empty-sub">A árvore e as tabelas aparecem depois da validação.</div>
    </div>

    <template v-else>
      <div class="jv-viewbar">
        <div class="seg">
          <button :class="{ active: view === 'tree' }" @click="view = 'tree'">Objeto</button>
          <button :class="{ active: view === 'table' }" @click="view = 'table'">Tabela</button>
        </div>
      </div>

      <!-- Visão Objeto -->
      <div v-if="view === 'tree'" class="card jv-card">
        <div class="jv-toolbar">
          <div class="jv-search-wrap">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            <input
              ref="searchEl"
              v-model="search"
              class="input jv-search"
              placeholder="Buscar chaves e valores… (Enter = próximo, Ctrl+F)"
              @keydown.enter.exact.prevent="nextHit(1)"
              @keydown.shift.enter.prevent="nextHit(-1)"
            />
          </div>
          <template v-if="search">
            <span class="jv-muted">{{ hitList.length ? hitIndex + 1 : 0 }}/{{ hitList.length }}{{ hitsCapped ? '+' : '' }}</span>
            <button class="btn btn-icon" :disabled="!hitList.length" title="Anterior (Shift+Enter)" @click="nextHit(-1)">↑</button>
            <button class="btn btn-icon" :disabled="!hitList.length" title="Próximo (Enter)" @click="nextHit(1)">↓</button>
          </template>
          <span class="jv-spacer"></span>
          <button class="btn" @click="expandAll">Expandir tudo</button>
          <button class="btn" @click="collapseAll">Recolher</button>
        </div>
        <div ref="treeEl" class="jv-tree">
          <JsonTreeNode :value="data" :path="[]" id="$" />
        </div>
      </div>

      <!-- Visão Tabela -->
      <template v-if="view === 'table'">
        <!-- Tabelas encontradas: dependentes com ↳, na ordem da hierarquia -->
        <div class="jv-chips">
          <button
            v-for="s in sources"
            :key="s.id"
            class="jv-chip"
            :class="{ active: s.id === sourceId, 'jv-chip--custom': s.custom }"
            :title="s.label"
            @click="sourceId = s.id"
          >
            <span v-if="s.level" class="jv-chip-dep">↳</span>
            <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" /><line x1="3" y1="9" x2="21" y2="9" /><line x1="9" y1="21" x2="9" y2="9" /></svg>
            {{ sourceName(s) }}
            <span class="jv-chip-count">{{ s.count }}{{ s.approx ? '+' : '' }}</span>
          </button>
        </div>

        <div class="jv-table-head">
          <div class="jv-table-title">
            <h2>{{ currentSource ? sourceName(currentSource) : '' }}</h2>
            <span class="jv-muted">
              {{ sortedRows.length }} de {{ rows.length }} registros · {{ columns.length }} colunas<template v-if="hiddenCols.size"> ({{ hiddenCols.size }} ocultas)</template>
            </span>
          </div>
          <div class="jv-search-wrap jv-search-grow">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            <input v-model="globalFilter" class="input jv-search" placeholder="Buscar em todas as colunas" />
          </div>
          <button v-if="hasFilters" class="btn" @click="resetFilters">Limpar filtros</button>
          <button class="btn" title="Baixar as linhas filtradas e ordenadas" @click="exportJson">Exportar JSON</button>
          <button class="btn" title="Baixar as linhas filtradas e ordenadas (colunas visíveis)" @click="exportCsv">Exportar CSV</button>
        </div>

        <!-- Navegação entre tabela pai e dependentes -->
        <div v-if="curPath.length > 1 || parentPath" class="jv-crumbbar">
          <nav class="jv-crumbs" title="Clique em um nível para abri-lo como tabela">
            <template v-for="(c, i) in crumbs" :key="i">
              <span v-if="i" class="jv-crumb-sep">›</span>
              <button v-if="c.path" class="jv-crumb" :class="{ current: i === crumbs.length - 1 }" @click="openAsTable(c.path)">{{ c.label }}</button>
              <span v-else class="jv-crumb jv-crumb--wild">{{ c.label }}</span>
            </template>
          </nav>
          <button v-if="parentPath" class="btn btn-compact" :title="'Voltar à tabela pai ' + formatPath(parentPath)" @click="openAsTable(parentPath)">↑ Tabela pai</button>
        </div>

        <div class="card jv-cols">
          <button class="jv-cols-toggle" @click="colsPanelOpen = !colsPanelOpen">
            Colunas visíveis
            <label class="jv-check" title="Objetos aninhados viram colunas a.b.c" @click.stop>
              <input v-model="flatten" type="checkbox" /> achatar objetos
            </label>
            <span class="jv-spacer"></span>
            <svg class="side-chevron" :class="{ open: colsPanelOpen }" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6" /></svg>
          </button>
          <div v-if="colsPanelOpen" class="jv-cols-body">
            <label v-for="c in allColumns" :key="c.id" class="jv-check">
              <input type="checkbox" :checked="!hiddenCols.has(c.id)" @change="toggleCol(c.id)" /> {{ c.label }}
            </label>
            <button v-if="hiddenCols.size" class="btn btn-compact" @click="showAllCols">Mostrar todas</button>
          </div>
        </div>

        <div class="card jv-table-card">
          <div class="jv-table-wrap">
            <table class="jv-table">
              <thead>
                <tr>
                  <th v-for="c in columns" :key="c.id" :class="{ 'jv-sorted': sort.col === c.id }">
                    <div class="jv-th">
                      <button class="jv-th-label" :title="'Ordenar por ' + c.label" @click="toggleSort(c.id)">
                        {{ c.label }}
                        <span class="jv-sort-ind">{{ sort.col === c.id ? (sort.dir > 0 ? '↑' : '↓') : '⇅' }}</span>
                      </button>
                      <button
                        v-if="dependentCols.has(c.id)"
                        class="jv-drill"
                        :title="'Abrir tabela dependente ' + formatPath(dependentPath(c)) + ' (todos os registros)'"
                        @click="openAsTable(dependentPath(c))"
                      >↳</button>
                      <span class="jv-spacer"></span>
                      <span class="jv-sort-btns">
                        <button :class="{ active: sort.col === c.id && sort.dir === 1 }" title="Crescente" @click="sortBy(c.id, 1)">↑</button>
                        <button :class="{ active: sort.col === c.id && sort.dir === -1 }" title="Decrescente" @click="sortBy(c.id, -1)">↓</button>
                      </span>
                    </div>
                    <input
                      v-model="colFilters[c.id]"
                      class="jv-filter"
                      :class="{ 'jv-filter-bad': colFilters[c.id] && !matchers[c.id] }"
                      placeholder="Filtrar"
                      :title="FILTER_HELP"
                    />
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in pageRows" :key="r.key">
                  <td
                    v-for="c in columns"
                    :key="c.id"
                    :class="cellClass(r, c)"
                    :title="cellTitle(r, c)"
                    @dblclick="openCell(r, c)"
                  >
                    <template v-if="c.kind === 'key' && r.parentKey !== null">
                      <button class="jv-drill" :title="'Ir ao registro pai ' + r.parentKey + ' em ' + formatPath(parentPath)" @click.stop="goParent(r)">↑{{ r.parentKey }}</button>
                      {{ String(r.key).slice(r.parentKey.length + KEY_SEP.length) }}
                    </template>
                    <template v-else>
                      <button
                        v-if="c.kind !== 'key' && isDrillable(cellValue(r, c))"
                        class="jv-drill"
                        :title="'Abrir ' + formatPath(cellPath(r, c)) + ' como tabela'"
                        @click.stop="openAsTable(cellPath(r, c))"
                      >↳</button>
                      {{ cellDisplay(r, c) }}
                    </template>
                  </td>
                </tr>
                <tr v-if="!pageRows.length">
                  <td :colspan="columns.length || 1" class="jv-empty">Nenhum registro corresponde aos filtros.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="jv-pager">
          <span class="jv-muted">Linhas por página</span>
          <select v-model.number="pageSize" class="input jv-pagesize">
            <option :value="25">25</option>
            <option :value="50">50</option>
            <option :value="100">100</option>
            <option :value="500">500</option>
          </select>
          <span class="jv-spacer"></span>
          <button class="btn btn-ghost" :disabled="page === 0" @click="page--">Anterior</button>
          <span class="jv-muted">Página {{ page + 1 }} de {{ pageCount }}</span>
          <button class="btn btn-ghost" :disabled="page >= pageCount - 1" @click="page++">Próxima</button>
        </div>
      </template>
    </template>

    <div v-if="dragging" class="jv-drop">Solte o arquivo JSON aqui</div>

    <!-- Modal de conteúdo (duplo clique) -->
    <Teleport to="body">
      <div v-if="modal" class="jv-modal-overlay" @click.self="modal = null">
        <div class="jv-modal">
          <div class="jv-modal-header">
            <code class="jv-modal-path" title="Clique para copiar o caminho" @click="copyText(modal.pathText, 'Caminho copiado')">{{ modal.pathText }}</code>
            <span class="jv-muted">{{ modal.info }}</span>
            <span class="jv-spacer"></span>
            <button v-if="modal.embedded !== undefined" class="btn btn-compact" title="A string contém JSON" @click="modal.showEmbedded = !modal.showEmbedded">
              {{ modal.showEmbedded ? 'Texto original' : 'Formatar JSON embutido' }}
            </button>
            <button v-if="modal.tableable" class="btn btn-compact" @click="openAsTable(modal.path); modal = null">Abrir como tabela</button>
            <button class="btn btn-compact" @click="copyText(modalText, 'Conteúdo copiado')">Copiar</button>
            <button class="btn btn-compact btn-ghost" title="Fechar (Esc)" @click="modal = null">✕</button>
          </div>
          <pre class="jv-modal-body">{{ modalText }}</pre>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, markRaw, nextTick, onMounted, onUnmounted, provide, reactive, ref, shallowRef, watch } from 'vue'
import JsonTreeNode from '../components/JsonTreeNode.vue'
import {
  ancestorIds, buildColumns, buildMatcher, cellPath, cellValue, collectContainerIds, compareValues,
  defaultTableSource, findTableSources, formatBytes, formatPath, getIn, isContainer, isPlainObject,
  KEY_SEP, makeSource, normalize, parentSourcePath, parseJson, resolveRows, searchTree, sortKeysDeep,
  summarize, toCsv, toText, typeOf, WILD,
} from '../utils/json.js'

const STORAGE_KEY = 'ws_json_viewer'
const MAX_PERSIST = 1_500_000
const FILTER_HELP =
  'texto = contém · !texto = não contém · =valor igual · !=valor diferente · = vazio · != preenchido · >10 >=10 <10 <=10 · /regex/'

// ── Entrada / parse ──────────────────────────────────────────────────────
const saved = loadSaved()
const text = ref(saved.text || '')
const view = ref(saved.view || 'tree')
const dragging = ref(false)
const toast = ref('')
const modal = ref(null)

const inputEl = ref(null)
const searchEl = ref(null)
const treeEl = ref(null)
const fileInput = ref(null)

const parsed = shallowRef({ ok: false, empty: true })
const data = computed(() => (parsed.value.ok ? parsed.value.data : undefined))
const byteSize = computed(() => new Blob([text.value]).size)
const rootInfo = computed(() => {
  const d = data.value
  if (Array.isArray(d)) return `array com ${d.length} itens`
  if (isPlainObject(d)) return `objeto com ${Object.keys(d).length} chaves`
  return typeOf(d)
})

let parseTimer = null
watch(text, (t) => {
  clearTimeout(parseTimer)
  // JSON grande: espera mais antes de reparsear durante a digitação
  parseTimer = setTimeout(() => runParse(t), t.length > 200_000 ? 600 : 200)
  persist()
})

function runParse(t) {
  const res = parseJson(t)
  if (res.ok) res.data = markRaw(res.data)
  parsed.value = res
  resetForNewData()
}

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
  } catch {
    return {}
  }
}
let persistTimer = null
function persist() {
  clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    const payload = { view: view.value, text: text.value.length <= MAX_PERSIST ? text.value : '' }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    } catch {
      /* cota do localStorage excedida: ignora */
    }
  }, 500)
}
watch(view, persist)

function setText(t, focusResult = true) {
  text.value = t
  clearTimeout(parseTimer)
  runParse(t)
  if (focusResult && parsed.value.ok) {
    // Array de objetos é mais útil como tabela; o resto, como árvore.
    const d = parsed.value.data
    view.value = Array.isArray(d) && d.some(isPlainObject) ? 'table' : 'tree'
  }
}

function onTextareaPaste(e) {
  // Colar substituindo tudo (textarea vazio ou todo selecionado) → parse imediato e escolhe a visão.
  const el = e.target
  const all = !el.value || (el.selectionStart === 0 && el.selectionEnd === el.value.length)
  if (!all) return
  const t = e.clipboardData?.getData('text')
  if (!t) return
  e.preventDefault()
  setText(t)
}

// Colar com o painel aberto mas sem foco num campo: carrega direto.
function onWindowPaste(e) {
  if (modal.value) return
  const tag = document.activeElement?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  const t = e.clipboardData?.getData('text')
  if (!t) return
  e.preventDefault()
  setText(t)
}

async function readFile(file) {
  if (!file) return
  if (file.size > 50 * 1024 * 1024) return flash('Arquivo muito grande (> 50 MB)')
  setText(await file.text())
  flash(`${file.name} carregado`)
}
function onFile(e) {
  readFile(e.target.files?.[0])
  e.target.value = ''
}
function onDrop(e) {
  dragging.value = false
  readFile(e.dataTransfer?.files?.[0])
}

function reformat(indent) {
  const hadFixes = parsed.value.fixes?.length > 0
  setText(JSON.stringify(data.value, null, indent || undefined), false)
  flash(hadFixes ? 'Correção aplicada' : indent ? 'Formatado' : 'Minificado')
}
function sortKeys() {
  setText(JSON.stringify(sortKeysDeep(data.value), null, 2), false)
  flash('Chaves ordenadas')
}
function clearAll() {
  setText('', false)
  nextTick(() => inputEl.value?.focus())
}

// ── Utilidades de UI ─────────────────────────────────────────────────────
let toastTimer = null
function flash(msg) {
  toast.value = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 1800)
}
async function copyText(t, msg = 'Copiado') {
  try {
    await navigator.clipboard.writeText(t)
    flash(msg)
  } catch {
    flash('Não foi possível copiar')
  }
}
function copyValue(v) {
  copyText(typeof v === 'string' ? v : JSON.stringify(v, null, 2), 'JSON copiado')
}
function copyPath(path) {
  copyText(formatPath(path), `Caminho copiado: ${formatPath(path)}`)
}
function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ── Árvore ───────────────────────────────────────────────────────────────
const expanded = reactive(new Set(['$']))
const search = ref('')
const hitList = shallowRef([])
const hitsCapped = ref(false)
const hitIndex = ref(0)
const hits = computed(() => new Set(hitList.value.map((h) => h.id)))
const pinned = shallowRef(new Set())
const focusId = ref(null)

function toggle(id) {
  expanded.has(id) ? expanded.delete(id) : expanded.add(id)
}
function expandAll() {
  const { ids, capped } = collectContainerIds(data.value)
  ids.forEach((id) => expanded.add(id))
  if (capped) flash(`Expandidos os primeiros ${ids.length} nós`)
}
function collapseAll() {
  expanded.clear()
  expanded.add('$')
}

let searchTimer = null
watch(search, (q) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => runSearch(q), 250)
})
function runSearch(q) {
  if (!parsed.value.ok || !q.trim()) {
    hitList.value = []
    pinned.value = new Set()
    focusId.value = null
    return
  }
  const { hits: found, capped } = searchTree(data.value, q)
  hitList.value = found
  hitsCapped.value = capped
  const pin = new Set()
  for (const h of found) {
    pin.add(h.id)
    for (const a of ancestorIds(h.path)) pin.add(a)
  }
  pinned.value = pin
  hitIndex.value = 0
  if (found.length) focusHit(0)
}
function nextHit(step) {
  const n = hitList.value.length
  if (!n) return
  hitIndex.value = (hitIndex.value + step + n) % n
  focusHit(hitIndex.value)
}
function focusHit(i) {
  const h = hitList.value[i]
  if (!h) return
  ancestorIds(h.path).forEach((id) => expanded.add(id))
  focusId.value = h.id
  nextTick(() => {
    const el = treeEl.value?.querySelector(`[data-jv-id="${CSS.escape(h.id)}"]`)
    el?.scrollIntoView({ block: 'center' })
  })
}

provide('jvTree', {
  expanded,
  hits,
  pinned,
  focusId,
  toggle,
  copyPath,
  copyValue,
  openValue,
  openAsTable,
})

// ── Tabela ───────────────────────────────────────────────────────────────
const sources = shallowRef([])
const sourceId = ref('$')
const flatten = ref(true)
const globalFilter = ref('')
const colFilters = reactive({})
const sort = reactive({ col: null, dir: 1 })
const page = ref(0)
const pageSize = ref(100)

const currentSource = computed(() => sources.value.find((s) => s.id === sourceId.value) || sources.value[0])
const curPath = computed(() => currentSource.value?.path || [])
const isArraySource = computed(() => currentSource.value?.wildcard || Array.isArray(getIn(data.value, curPath.value)))
const rows = computed(() => (currentSource.value ? resolveRows(data.value, curPath.value, Infinity, currentSource.value.single) : []))
const allColumns = computed(() => buildColumns(rows.value, flatten.value, isArraySource.value))
// Colunas ocultas (por id); guardadas por tabela junto com filtros e ordenação
const hiddenCols = reactive(new Set())
const colsPanelOpen = ref(false)
const columns = computed(() => allColumns.value.filter((c) => !hiddenCols.has(c.id)))
function toggleCol(id) {
  hiddenCols.has(id) ? hiddenCols.delete(id) : hiddenCols.add(id)
}
function showAllCols() {
  hiddenCols.clear()
}

// Tabela pai (para caminhos com curinga): $.users[*].pedidos → $.users
const parentPath = computed(() => parentSourcePath(curPath.value))

// Navegação: $ › users › [*] › pedidos — cada nível (exceto [*]) abre como tabela
const crumbs = computed(() => {
  const out = [{ label: '$', path: [] }]
  const p = curPath.value
  for (let i = 0; i < p.length; i++) {
    const seg = p[i]
    out.push({ label: seg === WILD ? '[*]' : String(seg), path: seg === WILD ? null : p.slice(0, i + 1) })
  }
  return out
})

function sourceName(s) {
  if (!s.path.length) return '$ (raiz)'
  if (s.custom) return formatPath(s.path)
  const last = s.path[s.path.length - 1]
  const parent = parentSourcePath(s.path)
  // nome relativo à tabela pai: "end.telefones" em vez de $.users[*].end.telefones
  const rel = parent ? s.path.slice(parent.length + 1) : s.path
  return rel.map((k) => (k === WILD ? '[*]' : String(k))).join('.') || String(last)
}

const isDrillable = (v) => isContainer(v) && (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0)

// Colunas cujos valores são coleções → oferecem a tabela dependente de todos os registros
const dependentCols = computed(() => {
  const set = new Set()
  const sample = rows.value.slice(0, 300)
  for (const c of columns.value) {
    if (c.kind !== 'field') continue
    if (sample.some((r) => isDrillable(cellValue(r, c)))) set.add(c.id)
  }
  return set
})
function dependentPath(col) {
  return [...curPath.value, WILD, ...col.path]
}

// Filtro aplicado pelo watcher de sourceId depois de restaurar o estado da tabela de destino
let pendingKeyFilter = null
function goParent(row) {
  pendingKeyFilter = '=' + row.parentKey
  openAsTable(parentPath.value)
}

const matchers = computed(() => {
  const out = {}
  for (const c of columns.value) out[c.id] = buildMatcher(colFilters[c.id])
  return out
})
const hasFilters = computed(() => !!globalFilter.value.trim() || Object.values(colFilters).some((v) => v && v.trim()))

const filteredRows = computed(() => {
  const cols = columns.value
  const active = cols.filter((c) => matchers.value[c.id])
  const g = normalize(globalFilter.value.trim())
  if (!active.length && !g) return rows.value
  return rows.value.filter((r) => {
    for (const c of active) if (!matchers.value[c.id](cellValue(r, c))) return false
    if (g) return cols.some((c) => normalize(toText(cellValue(r, c))).includes(g))
    return true
  })
})
const sortedRows = computed(() => {
  const col = columns.value.find((c) => c.id === sort.col)
  if (!col) return filteredRows.value
  const dir = sort.dir
  return [...filteredRows.value].sort((a, b) => compareValues(cellValue(a, col), cellValue(b, col), dir))
})
const pageCount = computed(() => Math.max(1, Math.ceil(sortedRows.value.length / pageSize.value)))
const pageRows = computed(() => sortedRows.value.slice(page.value * pageSize.value, (page.value + 1) * pageSize.value))

watch([globalFilter, () => ({ ...colFilters }), pageSize, () => sort.col, () => sort.dir], () => (page.value = 0))
// Filtros e ordenação são guardados por tabela ao navegar entre pai e dependentes
const tableState = new Map()
watch(sourceId, (now, before) => {
  if (before) {
    tableState.set(before, { global: globalFilter.value, filters: { ...colFilters }, col: sort.col, dir: sort.dir, hidden: [...hiddenCols] })
  }
  resetFilters()
  hiddenCols.clear()
  const st = tableState.get(now)
  sort.col = st?.col ?? null
  sort.dir = st?.dir ?? 1
  if (st) {
    globalFilter.value = st.global
    Object.assign(colFilters, st.filters)
    st.hidden.forEach((id) => hiddenCols.add(id))
  }
  if (pendingKeyFilter) {
    colFilters.__key = pendingKeyFilter
    pendingKeyFilter = null
  }
})
watch(flatten, () => {
  resetFilters()
  sort.col = null
})

function sortBy(id, dir) {
  if (sort.col === id && sort.dir === dir) sort.col = null
  else {
    sort.col = id
    sort.dir = dir
  }
}
function toggleSort(id) {
  // asc → desc → sem ordenação
  if (sort.col !== id) {
    sort.col = id
    sort.dir = 1
  } else if (sort.dir === 1) sort.dir = -1
  else sort.col = null
}
function resetFilters() {
  globalFilter.value = ''
  for (const k of Object.keys(colFilters)) delete colFilters[k]
  page.value = 0
}

const CELL_MAX = 120
function cellDisplay(r, c) {
  const v = cellValue(r, c)
  if (v === undefined) return ''
  if (isContainer(v)) return summarize(v)
  const s = typeof v === 'string' ? v : toText(v)
  return s.length > CELL_MAX ? s.slice(0, CELL_MAX) + '…' : s
}
function cellClass(r, c) {
  const v = cellValue(r, c)
  if (c.kind === 'key') return 'jv-cell-key'
  const t = v === undefined ? 'undefined' : typeOf(v)
  return ['jv-t-' + t, { 'jv-cell-big': isContainer(v) || (typeof v === 'string' && v.length > CELL_MAX) }]
}
function cellTitle(r, c) {
  const v = cellValue(r, c)
  if (v === undefined || c.kind === 'key') return ''
  return 'Duplo clique para ver o conteúdo completo'
}
function openCell(r, c) {
  if (c.kind === 'key') return openValue(r.path, r.item)
  const v = cellValue(r, c)
  if (v === undefined) return
  openValue(cellPath(r, c), v)
}

function openAsTable(path) {
  const id = formatPath(path)
  if (!sources.value.some((s) => s.id === id)) {
    const src = makeSource(path, null, resolveRows(data.value, path).length)
    src.custom = true
    sources.value = [...sources.value, src]
  }
  sourceId.value = id
  view.value = 'table'
}

function exportCsv() {
  download(toCsv(sortedRows.value, columns.value), `${fileBase()}.csv`, 'text/csv;charset=utf-8')
}
function filteredJson() {
  return isArraySource.value ? sortedRows.value.map((r) => r.item) : Object.fromEntries(sortedRows.value.map((r) => [r.key, r.item]))
}
function exportJson() {
  download(JSON.stringify(filteredJson(), null, 2), `${fileBase()}.json`, 'application/json')
}
function fileBase() {
  return (currentSource.value ? sourceName(currentSource.value) : 'tabela').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'tabela'
}

// ── Modal ────────────────────────────────────────────────────────────────
function openValue(path, value) {
  let embedded
  if (typeof value === 'string' && /^\s*[[{]/.test(value)) {
    try {
      embedded = JSON.parse(value)
    } catch {
      /* não é JSON */
    }
  }
  let info = typeOf(value)
  if (typeof value === 'string') info += ` · ${value.length} caracteres`
  else if (Array.isArray(value)) info += ` · ${value.length} itens`
  else if (isPlainObject(value)) info += ` · ${Object.keys(value).length} chaves`
  modal.value = reactive({
    path,
    pathText: formatPath(path),
    value: markRaw({ v: value }),
    embedded: embedded === undefined ? undefined : markRaw({ v: embedded }),
    showEmbedded: embedded !== undefined,
    info,
    tableable: isContainer(value) && (Array.isArray(value) ? value.length : Object.keys(value).length) > 0,
  })
}
const modalText = computed(() => {
  const m = modal.value
  if (!m) return ''
  if (m.showEmbedded && m.embedded) return JSON.stringify(m.embedded.v, null, 2)
  const v = m.value.v
  return typeof v === 'string' ? v : JSON.stringify(v, null, 2)
})

// ── Ciclo de vida ────────────────────────────────────────────────────────
function resetForNewData() {
  modal.value = null
  collapseAll()
  focusId.value = null
  if (!parsed.value.ok) {
    sources.value = []
    hitList.value = []
    pinned.value = new Set()
    return
  }
  const d = parsed.value.data
  const srcs = findTableSources(d)
  sources.value = srcs
  const def = defaultTableSource(d, srcs)
  tableState.clear()
  if (def) sourceId.value = def.id
  resetFilters()
  sort.col = null
  if (search.value) runSearch(search.value)
}

function onKeydown(e) {
  if (e.key === 'Escape' && modal.value) {
    e.preventDefault()
    modal.value = null
    return
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'f' && view.value === 'tree' && parsed.value.ok) {
    e.preventDefault()
    searchEl.value?.focus()
    searchEl.value?.select()
  }
}

onMounted(() => {
  nextTick(() => {
    if (!parsed.value.ok) inputEl.value?.focus()
  })
  if (text.value) runParse(text.value)
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('paste', onWindowPaste)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('paste', onWindowPaste)
  clearTimeout(parseTimer)
  clearTimeout(persistTimer)
  clearTimeout(searchTimer)
  clearTimeout(toastTimer)
})
</script>

<style>
/* Sem scoped: JsonTreeNode.vue (filho recursivo) usa as mesmas classes jv-*. */
.jv-page { position: relative; }
.jv-spacer { flex: 1; }
.jv-muted { color: var(--text2); font-size: .78rem; white-space: nowrap; }
.jv-toast { margin-left: .6rem; color: var(--accent); font-weight: 500; opacity: 0; transition: opacity .3s; }
.jv-toast.visible { opacity: 1; }

.jv-input {
  display: block; width: 100%; min-height: 160px; height: 180px; resize: vertical;
  padding: .8rem 1rem; border: 1px solid var(--border); border-radius: var(--radius);
  background: var(--bg2); color: var(--text); box-shadow: var(--shadow); outline: none;
  font: .8rem/1.55 var(--mono); tab-size: 2; transition: border-color var(--trans), box-shadow var(--trans);
}
.jv-input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.jv-input--error { border-color: #dc2626; }

.jv-alert {
  display: flex; align-items: center; gap: .8rem; flex-wrap: wrap; margin-top: .6rem;
  padding: .6rem .9rem; border-radius: var(--radius-sm); font-size: .8rem; border: 1px solid;
}
.jv-alert--error { display: block; background: #dc262610; border-color: #dc262640; color: #b91c1c; }
.jv-alert--warn { background: #d9770612; border-color: #d9770640; color: #a35a05; }
[data-theme='dark'] .jv-alert--error, [data-theme='code'] .jv-alert--error { color: #fca5a5; }
[data-theme='dark'] .jv-alert--warn, [data-theme='code'] .jv-alert--warn { color: #fbbf24; }
.jv-alert-msg { margin-top: .2rem; opacity: .9; }
.jv-alert pre { margin-top: .5rem; font: .75rem/1.45 var(--mono); color: var(--text); white-space: pre; overflow-x: auto; }

.jv-empty-state {
  margin-top: 1rem; min-height: 250px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: .35rem; text-align: center; padding: 2rem; box-shadow: none; background: var(--bg3);
}
.jv-empty-icon { font: 600 1.6rem var(--mono); color: var(--text); margin-bottom: .6rem; }
.jv-empty-title { font-weight: 600; font-size: .95rem; }
.jv-empty-sub { color: var(--text2); font-size: .85rem; }

.jv-viewbar { margin: 1.1rem 0 .9rem; }
.jv-card { overflow: hidden; }
.jv-toolbar { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; padding: .7rem; border-bottom: 1px solid var(--border); }
.jv-search-wrap { position: relative; display: flex; align-items: center; min-width: 240px; flex: 0 1 380px; }
.jv-search-wrap svg { position: absolute; left: .7rem; color: var(--text2); pointer-events: none; }
.jv-search-wrap .jv-search { width: 100%; padding-left: 2rem; }
.jv-search-grow { flex: 1 1 320px; }
.jv-check { display: inline-flex; align-items: center; gap: .35rem; font-size: .8rem; color: var(--text2); cursor: pointer; font-weight: 400; }
.jv-check input { accent-color: var(--accent); }

/* Árvore */
.jv-tree { max-height: 70vh; overflow: auto; padding: .5rem 0 1.5rem; font: .8rem/1.6 var(--mono); }
.jv-line { display: flex; align-items: baseline; gap: .3rem; padding-right: 1rem; white-space: nowrap; border-left: 2px solid transparent; }
.jv-line:hover { background: var(--hover); }
.jv-line:hover .jv-actions { opacity: 1; }
.jv-hit { background: #facc1526; }
.jv-focus { background: #facc1550; border-left-color: #eab308; }
.jv-toggle { width: 12px; flex-shrink: 0; cursor: pointer; color: var(--text2); user-select: none; }
.jv-key { color: var(--accent); cursor: pointer; font-weight: 500; }
.jv-key:hover { text-decoration: underline; }
.jv-key--idx { color: var(--text2); font-weight: 400; }
.jv-colon { color: var(--text2); margin-right: .2rem; }
.jv-brace { color: var(--text2); cursor: pointer; }
.jv-summary { color: var(--text2); font-style: italic; cursor: pointer; overflow: hidden; text-overflow: ellipsis; max-width: 60ch; }
.jv-count { color: var(--text2); font-size: .7rem; opacity: .7; margin-left: .4rem; }
.jv-actions { display: inline-flex; gap: .2rem; margin-left: .5rem; opacity: 0; transition: opacity .15s; }
.jv-actions button {
  background: var(--bg2); border: 1px solid var(--border); border-radius: 4px; color: var(--text2);
  font-size: .66rem; padding: 0 .4rem; cursor: pointer; font-family: var(--font);
}
.jv-actions button:hover { color: var(--accent); border-color: var(--accent-border); }
.jv-val { white-space: pre-wrap; word-break: break-all; }
.jv-more { color: var(--accent); cursor: pointer; font-size: .75rem; padding: .1rem 0; }
.jv-more:hover { text-decoration: underline; }

.jv-t-string { color: #15803d; }
.jv-t-number { color: #1d4ed8; }
.jv-t-boolean { color: #b45309; }
.jv-t-null, .jv-t-undefined { color: var(--text2); font-style: italic; }
.jv-t-object, .jv-t-array { color: var(--text2); font-style: italic; }
[data-theme='dark'] .jv-t-string, [data-theme='code'] .jv-t-string { color: #86efac; }
[data-theme='dark'] .jv-t-number, [data-theme='code'] .jv-t-number { color: #93c5fd; }
[data-theme='dark'] .jv-t-boolean, [data-theme='code'] .jv-t-boolean { color: #fdba74; }

/* Tabelas encontradas */
.jv-chips { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: 1.1rem; }
.jv-chip {
  display: inline-flex; align-items: center; gap: .4rem; height: 32px; padding: 0 .75rem;
  border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg2); color: var(--text);
  font-size: .82rem; cursor: pointer; transition: all var(--trans);
}
.jv-chip svg { color: var(--text2); }
.jv-chip:hover { border-color: var(--border-strong); background: var(--bg3); }
.jv-chip.active { background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent); }
.jv-chip.active svg { color: var(--accent); }
.jv-chip--custom { font-style: italic; }
.jv-chip-dep { color: var(--text2); font-size: .75rem; }
.jv-chip-count { color: var(--text2); font-size: .74rem; }

.jv-table-head { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; margin-bottom: .75rem; }
.jv-table-title { display: flex; flex-direction: column; margin-right: .6rem; min-width: 0; }
.jv-table-title h2 { font: 600 1.05rem var(--mono); letter-spacing: .01em; }

.jv-crumbbar { display: flex; align-items: center; gap: .6rem; margin-bottom: .75rem; }
.jv-crumbs { display: flex; align-items: center; gap: .1rem; flex-wrap: wrap; font: .78rem var(--mono); }
.jv-crumb { background: none; border: none; color: var(--accent); cursor: pointer; padding: .15rem .3rem; border-radius: 4px; font: inherit; }
.jv-crumb:hover { background: var(--accent-soft); }
.jv-crumb.current { color: var(--text); font-weight: 700; cursor: default; background: none; }
.jv-crumb--wild { color: var(--text2); cursor: default; }
.jv-crumb-sep { color: var(--text2); opacity: .6; }

.jv-cols { margin-bottom: .75rem; box-shadow: none; }
.jv-cols-toggle {
  display: flex; align-items: center; gap: 1rem; width: 100%; padding: .7rem .9rem;
  border: none; background: none; color: var(--text); font-size: .9rem; cursor: pointer; text-align: left;
}
.jv-cols-toggle .side-chevron { color: var(--text2); }
.jv-cols-body { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.1rem; padding: .2rem .9rem .9rem; border-top: 1px solid var(--border); padding-top: .8rem; }

/* Tabela */
.jv-table-card { overflow: hidden; }
.jv-table-wrap { overflow: auto; max-height: 68vh; }
.jv-table { border-collapse: separate; border-spacing: 0; font-size: .82rem; min-width: 100%; }
.jv-table th, .jv-table td { padding: .5rem .75rem; border-bottom: 1px solid var(--border); text-align: left; }
.jv-table th + th, .jv-table td + td { border-left: 1px solid var(--border); }
.jv-table thead th { position: sticky; top: 0; z-index: 2; background: var(--bg3); vertical-align: top; min-width: 150px; padding: .55rem .6rem .6rem; }
.jv-th { display: flex; align-items: center; gap: .3rem; margin-bottom: .45rem; }
.jv-th-label {
  display: inline-flex; align-items: center; gap: .3rem; background: none; border: none; padding: 0;
  color: var(--text); font-weight: 600; font-size: .8rem; cursor: pointer; white-space: nowrap;
}
.jv-th-label:hover { color: var(--accent); }
.jv-sort-ind { color: var(--text2); font-size: .75rem; font-weight: 400; }
.jv-sorted .jv-th-label, .jv-sorted .jv-sort-ind { color: var(--accent); }
.jv-sort-btns { display: inline-flex; border: 1px solid var(--border); border-radius: 5px; overflow: hidden; }
.jv-sort-btns button {
  width: 24px; height: 22px; border: none; background: var(--bg2); color: var(--text2); cursor: pointer; font-size: .75rem;
}
.jv-sort-btns button + button { border-left: 1px solid var(--border); }
.jv-sort-btns button:hover { color: var(--text); background: var(--bg3); }
.jv-sort-btns button.active { background: var(--accent); color: #fff; }
.jv-filter {
  width: 100%; height: 30px; padding: 0 .55rem; border: 1px solid var(--border); border-radius: 5px;
  background: var(--bg2); color: var(--text); font-size: .78rem; font-weight: 400; outline: none;
}
.jv-filter:focus { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-soft); }
.jv-filter.jv-filter-bad { border-color: #dc2626; }
.jv-table td { max-width: 380px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text); }
.jv-table tbody tr:nth-child(even) td { background: var(--bg3); }
.jv-table tbody tr:hover td { background: var(--accent-soft); }
.jv-table td.jv-t-number, .jv-table td.jv-cell-key { text-align: right; font-variant-numeric: tabular-nums; }
.jv-table td.jv-t-string { color: var(--text); }
.jv-cell-key { color: var(--text2) !important; }
.jv-cell-big { cursor: zoom-in; }
.jv-cell-big::after { content: ' ⤢'; color: var(--accent); font-size: .7rem; }
.jv-empty { text-align: center !important; color: var(--text2); padding: 2rem !important; }
.jv-drill {
  background: var(--bg2); border: 1px solid var(--border); border-radius: 4px; color: var(--accent);
  font-size: .7rem; padding: 0 .3rem; margin-right: .3rem; cursor: pointer; line-height: 1.5; font-family: var(--mono);
}
.jv-drill:hover { border-color: var(--accent-border); background: var(--accent-soft); }

.jv-pager { display: flex; align-items: center; gap: .5rem; margin-top: .75rem; }
.jv-pagesize { height: 30px; padding: 0 .4rem; }

.jv-drop {
  position: fixed; inset: var(--top-h) 0 0 0; z-index: 250; display: flex; align-items: center; justify-content: center; pointer-events: none;
  background: var(--accent-soft); border: 2px dashed var(--accent); font-size: 1.1rem; color: var(--accent); font-weight: 600;
}

/* Modal */
.jv-modal-overlay {
  position: fixed; inset: 0; z-index: 310; background: #0f172a66; backdrop-filter: blur(2px);
  display: flex; align-items: center; justify-content: center; padding: 2rem;
}
.jv-modal {
  width: 100%; max-width: 900px; max-height: 85vh; display: flex; flex-direction: column;
  background: var(--bg2); border: 1px solid var(--border); border-radius: var(--radius);
  box-shadow: 0 24px 64px rgba(15, 23, 42, .25); overflow: hidden;
}
.jv-modal-header { display: flex; align-items: center; gap: .5rem; padding: .6rem .9rem; background: var(--bg3); border-bottom: 1px solid var(--border); }
.jv-modal-path { color: var(--accent); font: .8rem var(--mono); cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 45%; }
.jv-modal-body {
  flex: 1; overflow: auto; margin: 0; padding: 1rem; background: var(--bg2); color: var(--text);
  font: .8rem/1.55 var(--mono); white-space: pre-wrap; word-break: break-word;
}

@media (max-width: 768px) {
  .jv-search-wrap { min-width: 0; flex: 1 1 100%; }
  .jv-table thead th { min-width: 120px; }
}
</style>
