<template>
  <div class="wiki-page" :class="{ 'side-hidden': sideHidden }">
    <!-- ── Navegação ─────────────────────────────────────────────── -->
    <aside class="wiki-side card" v-show="!sideHidden">
      <div class="wiki-side-head">
        <router-link to="/wiki" class="wiki-side-title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
          Wiki
        </router-link>
        <button class="btn btn-compact btn-primary" title="Novo manual (página principal)" @click="createPage(null)">+ Manual</button>
      </div>
      <div class="wiki-search">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.5" y2="16.5"/></svg>
        <input v-model="query" class="input" placeholder="Buscar nos manuais…" @keydown.esc="query = ''" @keydown.stop />
      </div>

      <div class="wiki-side-scroll">
        <template v-if="query.trim().length >= 2">
          <div class="wiki-side-label">{{ searching ? 'Buscando…' : `${results.length} resultado${results.length === 1 ? '' : 's'}` }}</div>
          <router-link v-for="r in results" :key="r.id" :to="`/wiki/${r.id}`" class="wiki-result">
            <div class="wiki-result-title">{{ r.title }}</div>
            <div v-if="r.snippet" class="wiki-result-snippet" v-html="highlight(r.snippet)"></div>
            <div class="wiki-result-path" v-if="pathOf(r.id).length > 1">{{ pathOf(r.id).slice(0, -1).map(p => p.title).join(' › ') }}</div>
          </router-link>
        </template>
        <template v-else>
          <ul class="wiki-tree" v-if="tree.length">
            <WikiTreeNode v-for="n in tree" :key="n.page.id" :node="n" />
          </ul>
          <div v-if="dragId" class="wiki-root-drop" :class="{ over: rootDropOver }"
               @dragover.prevent="rootDropOver = true" @dragleave="rootDropOver = false" @drop.prevent="dropToRoot">
            Solte aqui para virar um manual (nível principal)
          </div>
          <p v-if="!pages.length && loaded" class="wiki-side-empty">Nenhuma página ainda.</p>
        </template>
      </div>
    </aside>

    <!-- ── Conteúdo ──────────────────────────────────────────────── -->
    <section class="wiki-main card">
      <!-- Início -->
      <div v-if="!page && !loadingPage" class="wiki-home">
        <div class="page-head">
          <div>
            <h1 class="page-title">Manuais</h1>
            <p class="page-sub">Documente procedimentos com texto, imagens e fluxos de ações. Exporte como HTML para compartilhar.</p>
          </div>
          <div class="page-actions">
            <button class="btn btn-primary" @click="createPage(null)">+ Novo manual</button>
          </div>
        </div>
        <div v-if="tree.length" class="wiki-cards">
          <router-link v-for="n in tree" :key="n.page.id" :to="`/wiki/${n.page.id}`" class="wiki-card">
            <span class="wiki-card-icon">{{ n.page.icon || '📘' }}</span>
            <span class="wiki-card-title">{{ n.page.title }}</span>
            <span class="wiki-card-meta">{{ countDesc(n) }} subpágina{{ countDesc(n) === 1 ? '' : 's' }} · {{ fmtDate(n.page.updated_at) }}</span>
          </router-link>
        </div>
        <div v-else-if="loaded" class="wiki-empty">
          <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".35"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
          <p>Nenhum manual ainda.</p>
          <button class="btn btn-primary" @click="createPage(null)">Criar o primeiro manual</button>
        </div>
        <template v-if="recent.length">
          <h2 class="wiki-home-sub">Atualizadas recentemente</h2>
          <ul class="wiki-recent">
            <li v-for="p in recent" :key="p.id">
              <router-link :to="`/wiki/${p.id}`">{{ p.icon || '📄' }} {{ p.title }}</router-link>
              <span>{{ pathOf(p.id).slice(0, -1).map(x => x.title).join(' › ') }}</span>
              <time>{{ fmtDate(p.updated_at) }}</time>
            </li>
          </ul>
        </template>
      </div>

      <div v-else-if="loadingPage && !page" class="wiki-loading">Carregando…</div>

      <!-- Leitura -->
      <template v-else-if="mode === 'view'">
        <header class="wiki-head">
          <div class="wiki-head-left">
            <button class="btn btn-ghost btn-icon btn-compact" :title="sideHidden ? 'Mostrar navegação' : 'Ocultar navegação'" @click="sideHidden = !sideHidden">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
            </button>
            <nav class="wiki-crumbs">
              <template v-for="(p, i) in breadcrumbs" :key="p.id">
                <router-link :to="`/wiki/${p.id}`">{{ p.title }}</router-link>
                <span v-if="i < breadcrumbs.length - 1">›</span>
              </template>
            </nav>
          </div>
          <div class="page-actions">
            <button class="btn btn-compact btn-primary" title="Editar (E)" @click="startEdit">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>Editar
            </button>
            <button class="btn btn-compact" @click="createPage(page.id)">+ Subpágina</button>
            <div class="wiki-menu-wrap">
              <button class="btn btn-compact" @click="exportMenu = !exportMenu" :disabled="exporting">
                {{ exporting ? 'Gerando…' : 'Exportar ▾' }}
              </button>
              <div v-if="exportMenu" class="wiki-menu" @click="exportMenu = false">
                <button @click="exportHtml(false)">📄 HTML — esta página</button>
                <button @click="exportHtml(true)" :disabled="!hasChildren">📚 HTML — com subpáginas (manual)</button>
                <button @click="printManual">🖨 Imprimir / PDF</button>
              </div>
            </div>
            <button class="btn btn-compact btn-icon wiki-del" title="Excluir página" @click="deletePage">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
            </button>
          </div>
        </header>

        <div class="wiki-view-scroll" ref="viewScroll">
          <div class="wiki-view">
            <article class="wiki-article">
              <h1 class="wiki-title"><span v-if="page.icon" class="wiki-title-icon">{{ page.icon }}</span>{{ page.title }}</h1>
              <p class="wiki-meta">Atualizado {{ fmtDate(page.updated_at, true) }} · {{ words }} palavra{{ words === 1 ? '' : 's' }} · ~{{ Math.max(1, Math.round(words / 200)) }} min de leitura</p>
              <div v-if="renderedHtml" ref="viewEl" class="wiki-content" v-html="renderedHtml" @click="onViewClick"></div>
              <div v-else class="wiki-blank">
                <p>Esta página está vazia.</p>
                <button class="btn btn-primary btn-compact" @click="startEdit">Começar a escrever</button>
              </div>

              <div v-if="children.length" class="wiki-children">
                <h2>Nesta seção</h2>
                <router-link v-for="c in children" :key="c.id" :to="`/wiki/${c.id}`" class="wiki-child">
                  <span>{{ c.icon || '📄' }}</span>{{ c.title }}
                </router-link>
              </div>
              <nav v-if="siblings.prev || siblings.next" class="wiki-pager">
                <router-link v-if="siblings.prev" :to="`/wiki/${siblings.prev.id}`" class="wiki-pager-prev"><small>Anterior</small>‹ {{ siblings.prev.title }}</router-link>
                <span v-else></span>
                <router-link v-if="siblings.next" :to="`/wiki/${siblings.next.id}`" class="wiki-pager-next"><small>Próxima</small>{{ siblings.next.title }} ›</router-link>
              </nav>
            </article>
            <aside v-if="toc.length > 1" class="wiki-toc">
              <div class="wiki-toc-title">Nesta página</div>
              <a v-for="t in toc" :key="t.id" :class="`lvl-${t.level}`" href="#" @click.prevent="scrollTo(t.id)">{{ t.text }}</a>
            </aside>
          </div>
        </div>
      </template>

      <!-- Edição -->
      <template v-else>
        <header class="wiki-head wiki-head--edit">
          <div class="wiki-edit-title">
            <input v-model="form.icon" class="input wiki-icon-input" maxlength="4" placeholder="📄" title="Ícone (emoji)" @input="markDirty" @keydown.stop="onTitleKey" />
            <input ref="titleEl" v-model="form.title" class="input wiki-title-input" placeholder="Título da página" maxlength="200"
                   @input="markDirty" @keydown.stop="onTitleKey" />
          </div>
          <div class="page-actions">
            <span class="wiki-status" :class="{ dirty }">{{ statusText }}</span>
            <button class="btn btn-compact" @click="cancelEdit">Cancelar</button>
            <button class="btn btn-compact" :disabled="saving" title="Ctrl+S" @click="save(false)">Salvar</button>
            <button class="btn btn-compact btn-primary" :disabled="saving" @click="save(true)">Concluir</button>
          </div>
        </header>
        <div v-if="draft" class="wiki-draft">
          Há um rascunho não salvo desta página de {{ fmtDate(new Date(draft.at).toISOString(), true) }}.
          <button class="btn btn-compact" @click="restoreDraft">Restaurar</button>
          <button class="btn btn-compact btn-ghost" @click="discardDraft">Descartar</button>
        </div>
        <WikiEditor ref="editorRef" :key="`${page.id}-${editKey}`" :content="editContent" :page-id="page.id" :pages="pages"
                    @change="markDirty" @notify="notify" />
      </template>
    </section>

    <!-- Avisos -->
    <div class="wiki-toasts">
      <TransitionGroup name="wiki-toast">
        <div v-for="t in toasts" :key="t.id" class="wiki-toast" :class="t.type">{{ t.msg }}</div>
      </TransitionGroup>
    </div>

    <!-- Imagem ampliada -->
    <div v-if="lightbox" class="wiki-lightbox" @click="lightbox = null">
      <img :src="lightbox.src" :alt="lightbox.alt" />
      <p v-if="lightbox.alt">{{ lightbox.alt }}</p>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, provide, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import WikiTreeNode from '../components/WikiTreeNode.vue'
import WikiEditor from '../components/WikiEditor.vue'
import { sanitizeWikiHtml, hydrateFlows, buildToc, plainText, buildManualHtml, downloadText, slugify } from '../utils/wikiHtml.js'
import '../styles/wiki-content.css'

const route = useRoute()
const router = useRouter()

const pages = ref([])
const loaded = ref(false)
const page = ref(null)
const loadingPage = ref(false)
const mode = ref('view')
const sideHidden = ref(false)

const query = ref('')
const results = ref([])
const searching = ref(false)

const viewEl = ref(null)
const viewScroll = ref(null)
const toc = ref([])
const lightbox = ref(null)
const exportMenu = ref(false)
const exporting = ref(false)

const editorRef = ref(null)
const titleEl = ref(null)
const form = reactive({ title: '', icon: '' })
const editContent = ref('')
const editKey = ref(0)
const dirty = ref(false)
const saving = ref(false)
const draft = ref(null)
const draftSavedAt = ref(null)

const toasts = ref([])
const expanded = reactive(new Set(JSON.parse(localStorage.getItem('ws_wiki_expanded') || '[]')))
const dragId = ref(null)
const rootDropOver = ref(false)

// ── Árvore ───────────────────────────────────────────────────────────
const byId = computed(() => new Map(pages.value.map(p => [p.id, p])))
const childrenOf = computed(() => {
  const m = new Map()
  for (const p of pages.value) {
    const k = p.parent_id ?? null
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(p)
  }
  for (const list of m.values()) list.sort((a, b) => a.position - b.position || a.id - b.id)
  return m
})
const tree = computed(() => {
  const build = (pid) => (childrenOf.value.get(pid) || []).map(p => ({ page: p, children: build(p.id) }))
  return build(null)
})

function pathOf(id) {
  const out = []
  for (let p = byId.value.get(id), guard = 0; p && guard < 50; p = byId.value.get(p.parent_id), guard++) out.unshift(p)
  return out
}
function isDescendant(id, ancestorId) {
  return pathOf(id).some(p => p.id === ancestorId)
}
function descendantsInOrder(id, depth = 1) {
  return (childrenOf.value.get(id) || []).flatMap(c => [{ id: c.id, depth }, ...descendantsInOrder(c.id, depth + 1)])
}
const countDesc = (n) => n.children.reduce((s, c) => s + 1 + countDesc(c), 0)

const breadcrumbs = computed(() => page.value ? pathOf(page.value.id) : [])
const children = computed(() => page.value ? childrenOf.value.get(page.value.id) || [] : [])
const hasChildren = computed(() => children.value.length > 0)
const siblings = computed(() => {
  if (!page.value) return {}
  const list = childrenOf.value.get(page.value.parent_id ?? null) || []
  const i = list.findIndex(p => p.id === page.value.id)
  return { prev: list[i - 1], next: list[i + 1] }
})
const recent = computed(() => [...pages.value].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '')).slice(0, 8))

watch(() => [...expanded], v => localStorage.setItem('ws_wiki_expanded', JSON.stringify(v)))

provide('wikiTree', {
  expanded,
  activeId: computed(() => page.value?.id),
  dragId,
  isDescendant,
  open: (id) => router.push(`/wiki/${id}`),
  toggle: (id) => expanded.has(id) ? expanded.delete(id) : expanded.add(id),
  add: (id) => createPage(id),
  drop: movePage,
})

// ── Carregamento ─────────────────────────────────────────────────────
async function api(url, opts = {}) {
  const r = await fetch(`/api/wiki${url}`, {
    ...opts,
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(data.detail || `Erro ${r.status}`), { status: r.status })
  return data
}

async function fetchPages() {
  try {
    pages.value = await api('/pages')
  } catch (e) {
    notify(e.message, 'error')
  } finally {
    loaded.value = true
  }
}

async function loadPage(id) {
  if (!id) { page.value = null; mode.value = 'view'; return }
  loadingPage.value = true
  try {
    page.value = await api(`/pages/${id}`)
    pathOf(page.value.id).slice(0, -1).forEach(p => expanded.add(p.id))
    mode.value = 'view'
    if (route.query.edit) {
      router.replace({ path: route.path })
      startEdit()
    }
  } catch (e) {
    page.value = null
    notify(e.status === 404 ? 'Página não encontrada' : e.message, 'error')
    if (e.status === 404) router.replace('/wiki')
  } finally {
    loadingPage.value = false
  }
}

watch(() => route.params.id, id => loadPage(id ? +id : null))

onMounted(async () => {
  await fetchPages()
  if (route.params.id) await loadPage(+route.params.id)
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('beforeunload', onBeforeUnload)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('beforeunload', onBeforeUnload)
  clearTimeout(draftTimer)
  clearTimeout(searchTimer)
})

// ── Leitura ──────────────────────────────────────────────────────────
const renderedHtml = computed(() => page.value ? sanitizeWikiHtml(page.value.content) : '')
const words = computed(() => { const t = plainText(page.value?.content || ''); return t ? t.split(' ').length : 0 })

watch([renderedHtml, mode], async () => {
  toc.value = []
  if (mode.value !== 'view') return
  await nextTick()
  if (!viewEl.value) return
  hydrateFlows(viewEl.value)
  toc.value = buildToc(viewEl.value)
  for (const a of viewEl.value.querySelectorAll('a[href^="http"]')) { a.target = '_blank'; a.rel = 'noopener noreferrer' }
  viewScroll.value?.scrollTo({ top: 0 })
}, { flush: 'post' })

function onViewClick(e) {
  const a = e.target.closest('a[href^="/wiki/"]')
  if (a) { e.preventDefault(); router.push(a.getAttribute('href')); return }
  const g = e.target.closest('[data-page]')
  if (g) { router.push(`/wiki/${g.getAttribute('data-page')}`); return }
  if (e.target.tagName === 'IMG') lightbox.value = { src: e.target.src, alt: e.target.alt }
}

function scrollTo(id) {
  viewEl.value?.querySelector(`#${CSS.escape(id)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// ── Criação, movimentação e exclusão ─────────────────────────────────
async function createPage(parentId) {
  if (!(await confirmLeaveEdit())) return
  try {
    const p = await api('/pages', { method: 'POST', body: { title: parentId ? 'Nova subpágina' : 'Novo manual', parent_id: parentId } })
    pages.value.push(p)
    if (parentId) expanded.add(parentId)
    dirty.value = false
    router.push({ path: `/wiki/${p.id}`, query: { edit: '1' } })
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function movePage(id, targetId, pos) {
  dragId.value = null
  const target = byId.value.get(targetId)
  let parentId, index
  if (pos === 'inside') {
    parentId = targetId
    index = (childrenOf.value.get(targetId) || []).filter(p => p.id !== id).length
    expanded.add(targetId)
  } else {
    parentId = target.parent_id ?? null
    const sibs = (childrenOf.value.get(parentId) || []).filter(p => p.id !== id)
    index = sibs.findIndex(p => p.id === targetId) + (pos === 'after' ? 1 : 0)
  }
  try {
    await api(`/pages/${id}/move`, { method: 'PUT', body: { parent_id: parentId, index } })
    await fetchPages()
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function dropToRoot() {
  rootDropOver.value = false
  const id = dragId.value
  dragId.value = null
  if (!id) return
  try {
    await api(`/pages/${id}/move`, { method: 'PUT', body: { parent_id: null, index: 1e6 } })
    await fetchPages()
  } catch (e) {
    notify(e.message, 'error')
  }
}

async function deletePage() {
  const n = descendantsInOrder(page.value.id).length
  const msg = n
    ? `Excluir "${page.value.title}" e suas ${n} subpágina(s)? As imagens também serão apagadas.`
    : `Excluir "${page.value.title}"? As imagens da página também serão apagadas.`
  if (!confirm(msg)) return
  const parent = page.value.parent_id
  try {
    await api(`/pages/${page.value.id}`, { method: 'DELETE' })
    localStorage.removeItem(draftKey(page.value.id))
    await fetchPages()
    router.push(parent ? `/wiki/${parent}` : '/wiki')
    notify('Página excluída', 'info')
  } catch (e) {
    notify(e.message, 'error')
  }
}

// ── Edição ───────────────────────────────────────────────────────────
const draftKey = (id) => `ws_wiki_draft_${id}`
let draftTimer = null

const statusText = computed(() => {
  if (saving.value) return 'Salvando…'
  if (dirty.value) return draftSavedAt.value ? `Não salvo · rascunho local às ${draftSavedAt.value}` : 'Alterações não salvas'
  return 'Sem alterações'
})

async function startEdit() {
  form.title = page.value.title
  form.icon = page.value.icon || ''
  editContent.value = page.value.content || ''
  editKey.value++
  dirty.value = false
  draftSavedAt.value = null
  try { draft.value = JSON.parse(localStorage.getItem(draftKey(page.value.id)) || 'null') } catch { draft.value = null }
  if (draft.value && draft.value.content === page.value.content && draft.value.title === page.value.title) {
    localStorage.removeItem(draftKey(page.value.id))
    draft.value = null
  }
  mode.value = 'edit'
  await nextTick()
  if (/^Nov[ao] (manual|subpágina)$/.test(form.title)) { titleEl.value?.focus(); titleEl.value?.select() }
  else editorRef.value?.focus()
}

function markDirty() {
  dirty.value = true
  clearTimeout(draftTimer)
  draftTimer = setTimeout(writeDraft, 1000)
}

function writeDraft() {
  if (!page.value || mode.value !== 'edit' || !editorRef.value) return
  try {
    localStorage.setItem(draftKey(page.value.id), JSON.stringify({
      title: form.title, icon: form.icon, content: editorRef.value.getHtml(), at: Date.now(),
    }))
    draftSavedAt.value = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  } catch { /* localStorage cheio: ignora, o salvamento no servidor continua valendo */ }
}

function restoreDraft() {
  form.title = draft.value.title
  form.icon = draft.value.icon || ''
  editContent.value = draft.value.content
  editKey.value++
  draft.value = null
  dirty.value = true
}

function discardDraft() {
  localStorage.removeItem(draftKey(page.value.id))
  draft.value = null
}

async function save(close, force = false) {
  if (saving.value || !editorRef.value) return
  if (editorRef.value.pending > 0) { notify('Aguarde o envio das imagens terminar', 'info'); return }
  if (!form.title.trim()) { notify('Informe um título', 'error'); titleEl.value?.focus(); return }
  saving.value = true
  clearTimeout(draftTimer)
  try {
    const saved = await api(`/pages/${page.value.id}`, {
      method: 'PUT',
      body: { title: form.title, icon: form.icon.trim(), content: editorRef.value.getHtml(), base_updated_at: page.value.updated_at, force },
    })
    page.value = saved
    const i = pages.value.findIndex(p => p.id === saved.id)
    if (i >= 0) pages.value[i] = { ...pages.value[i], title: saved.title, icon: saved.icon, updated_at: saved.updated_at }
    localStorage.removeItem(draftKey(saved.id))
    draft.value = null
    dirty.value = false
    draftSavedAt.value = null
    if (close) mode.value = 'view'
    else notify('Salvo', 'ok')
  } catch (e) {
    if (e.status === 409) {
      saving.value = false
      if (confirm(`${e.message}.\n\nSobrescrever com a sua versão?`)) return save(close, true)
      return
    }
    notify(e.message, 'error')
  } finally {
    saving.value = false
  }
}

async function cancelEdit() {
  if (dirty.value && !confirm('Descartar as alterações não salvas?')) return
  localStorage.removeItem(draftKey(page.value.id))
  clearTimeout(draftTimer)
  dirty.value = false
  draft.value = null
  mode.value = 'view'
}

function onTitleKey(e) {
  if (e.key === 'Enter') { e.preventDefault(); editorRef.value?.focus() }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(false) }
}

async function confirmLeaveEdit() {
  if (mode.value !== 'edit' || !dirty.value) return true
  return confirm('Há alterações não salvas (um rascunho local foi guardado). Sair mesmo assim?')
}

onBeforeRouteLeave(confirmLeaveEdit)
onBeforeRouteUpdate(async (to, from) => {
  if (to.params.id === from.params.id) return true
  return confirmLeaveEdit()
})

function onBeforeUnload(e) {
  if (mode.value === 'edit' && dirty.value) { writeDraft(); e.preventDefault(); e.returnValue = '' }
}

function onKeydown(e) {
  const mod = e.ctrlKey || e.metaKey
  if (mode.value === 'edit' && mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(false); return }
  if (e.key === 'Escape') {
    if (lightbox.value) lightbox.value = null
    else if (exportMenu.value) exportMenu.value = false
    return
  }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable
  if (!typing && !mod && mode.value === 'view' && page.value && e.key === 'e') { e.preventDefault(); startEdit() }
}

// ── Exportação ───────────────────────────────────────────────────────
async function collectPages(withChildren) {
  const list = [{ id: page.value.id, depth: 0 }]
  if (withChildren) list.push(...descendantsInOrder(page.value.id))
  const full = await Promise.all(list.map(async x => x.id === page.value.id ? page.value : api(`/pages/${x.id}`)))
  return full.map((p, i) => ({ id: p.id, title: p.title, content: p.content, depth: list[i].depth }))
}

async function exportHtml(withChildren) {
  exporting.value = true
  try {
    const html = await buildManualHtml({ title: page.value.title, pages: await collectPages(withChildren) })
    downloadText(`${slugify(page.value.title)}.html`, html)
  } catch (e) {
    notify(`Falha ao exportar: ${e.message}`, 'error')
  } finally {
    exporting.value = false
  }
}

async function printManual() {
  const w = window.open('', '_blank')
  if (!w) { notify('Permita pop-ups para imprimir', 'error'); return }
  w.document.write('<p style="font-family:sans-serif;padding:2rem">Gerando…</p>')
  exporting.value = true
  try {
    const html = await buildManualHtml({ title: page.value.title, pages: await collectPages(hasChildren.value) })
    w.document.open()
    w.document.write(html)
    w.document.close()
    // imagens já estão embutidas (data:), então um pequeno atraso basta para o layout
    setTimeout(() => { w.focus(); w.print() }, 500)
  } catch (e) {
    w.close()
    notify(`Falha ao gerar: ${e.message}`, 'error')
  } finally {
    exporting.value = false
  }
}

// ── Busca ────────────────────────────────────────────────────────────
let searchTimer = null
watch(query, q => {
  clearTimeout(searchTimer)
  if (q.trim().length < 2) { results.value = []; return }
  searching.value = true
  searchTimer = setTimeout(async () => {
    try { results.value = await api(`/search?q=${encodeURIComponent(q.trim())}`) }
    catch { results.value = [] }
    finally { searching.value = false }
  }, 250)
})

function highlight(snippet) {
  const esc = snippet.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  const q = query.value.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return q ? esc.replace(new RegExp(`(${q})`, 'gi'), '<mark>$1</mark>') : esc
}

// ── Utilidades ───────────────────────────────────────────────────────
function fmtDate(iso, withTime = false) {
  if (!iso) return ''
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`)
  const opts = withTime ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', year: 'numeric' }
  return d.toLocaleString('pt-BR', opts)
}

let toastSeq = 0
function notify(msg, type = 'info') {
  const id = ++toastSeq
  toasts.value.push({ id, msg, type })
  setTimeout(() => { toasts.value = toasts.value.filter(t => t.id !== id) }, type === 'error' ? 6000 : 3200)
}
</script>

<style scoped>
.wiki-page { display: flex; gap: 1rem; height: calc(100vh - var(--top-h) - 3.75rem); min-height: 480px; }
.wiki-side { width: 270px; flex-shrink: 0; display: flex; flex-direction: column; overflow: hidden; }
.wiki-side-head { display: flex; align-items: center; justify-content: space-between; padding: .8rem .8rem .5rem; }
.wiki-side-title { display: flex; align-items: center; gap: .45rem; font-weight: 700; font-size: .95rem; color: var(--text); }
.wiki-side-title svg { color: var(--accent); }
.wiki-search { position: relative; padding: 0 .8rem .6rem; }
.wiki-search svg { position: absolute; left: 1.4rem; top: 11px; color: var(--text2); }
.wiki-search .input { width: 100%; padding-left: 2rem; height: 34px; }
.wiki-side-scroll { flex: 1; overflow-y: auto; padding: 0 .5rem .8rem; border-top: 1px solid var(--border); padding-top: .5rem; }
.wiki-side-label { font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: var(--text2); padding: .3rem .4rem; }
.wiki-side-empty { font-size: .82rem; color: var(--text2); padding: .6rem; }
.wiki-tree { padding: 0; margin: 0; }
.wiki-root-drop { margin: .6rem .3rem; padding: .7rem; border: 1.5px dashed var(--border-strong); border-radius: var(--radius-sm); font-size: .76rem; color: var(--text2); text-align: center; }
.wiki-root-drop.over { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
.wiki-result { display: block; padding: .55rem .6rem; border-radius: var(--radius-sm); color: var(--text); }
.wiki-result:hover { background: var(--hover); }
.wiki-result.router-link-active { background: var(--accent-soft); }
.wiki-result-title { font-weight: 600; font-size: .86rem; }
.wiki-result-snippet { font-size: .76rem; color: var(--text2); margin-top: .15rem; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.wiki-result-snippet :deep(mark) { background: #fde68a; color: #1f2a33; border-radius: 2px; }
.wiki-result-path { font-size: .7rem; color: var(--text2); margin-top: .2rem; opacity: .8; }

.wiki-main { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
.wiki-loading { padding: 2rem; color: var(--text2); }

.wiki-home { padding: 1.6rem 1.8rem; overflow-y: auto; }
.wiki-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: .8rem; }
.wiki-card { display: flex; flex-direction: column; gap: .35rem; padding: 1rem 1.1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg3); transition: border-color var(--trans), transform var(--trans); }
.wiki-card:hover { border-color: var(--accent); transform: translateY(-1px); }
.wiki-card-icon { font-size: 1.5rem; }
.wiki-card-title { font-weight: 700; color: var(--text); }
.wiki-card-meta { font-size: .76rem; color: var(--text2); }
.wiki-empty { display: flex; flex-direction: column; align-items: center; gap: .8rem; padding: 3rem 1rem; color: var(--text2); }
.wiki-home-sub { font-size: .78rem; text-transform: uppercase; letter-spacing: .06em; color: var(--text2); margin: 2rem 0 .6rem; }
.wiki-recent { list-style: none; padding: 0; margin: 0; border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
.wiki-recent li { display: flex; align-items: center; gap: .8rem; padding: .6rem .9rem; font-size: .86rem; }
.wiki-recent li + li { border-top: 1px solid var(--border); }
.wiki-recent a { font-weight: 600; color: var(--text); }
.wiki-recent a:hover { color: var(--accent); }
.wiki-recent span { flex: 1; color: var(--text2); font-size: .76rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wiki-recent time { color: var(--text2); font-size: .76rem; white-space: nowrap; }

.wiki-head { display: flex; align-items: center; justify-content: space-between; gap: .8rem; padding: .6rem .9rem; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
.wiki-head-left { display: flex; align-items: center; gap: .4rem; min-width: 0; flex: 1; }
.wiki-crumbs { display: flex; align-items: center; gap: .35rem; font-size: .82rem; color: var(--text2); overflow: hidden; white-space: nowrap; }
.wiki-crumbs a { color: var(--text2); overflow: hidden; text-overflow: ellipsis; }
.wiki-crumbs a:hover { color: var(--accent); }
.wiki-crumbs a:last-of-type { color: var(--text); font-weight: 600; }
.wiki-del:hover:not(:disabled) { color: #dc2626; border-color: #dc262666; }
.wiki-menu-wrap { position: relative; }
.wiki-menu { position: absolute; right: 0; top: 38px; z-index: 30; min-width: 260px; background: var(--bg2); border: 1px solid var(--border); border-radius: var(--radius-sm); box-shadow: 0 10px 30px rgba(0,0,0,.14); padding: .3rem; display: flex; flex-direction: column; }
.wiki-menu button { text-align: left; padding: .55rem .7rem; border: 0; background: none; color: var(--text); font-size: .84rem; border-radius: 4px; cursor: pointer; }
.wiki-menu button:hover:not(:disabled) { background: var(--hover); }
.wiki-menu button:disabled { opacity: .45; cursor: default; }

.wiki-view-scroll { flex: 1; overflow-y: auto; }
.wiki-view { display: flex; gap: 2rem; padding: 1.8rem 2rem 4rem; max-width: 1180px; margin: 0 auto; }
.wiki-article { flex: 1; min-width: 0; max-width: 860px; }
.wiki-title { font-size: 1.9rem; font-weight: 800; letter-spacing: -.02em; line-height: 1.2; }
.wiki-title-icon { margin-right: .5rem; }
.wiki-meta { font-size: .78rem; color: var(--text2); margin: .4rem 0 1.6rem; }
.wiki-blank { padding: 2rem; border: 1.5px dashed var(--border-strong); border-radius: var(--radius); text-align: center; color: var(--text2); display: flex; flex-direction: column; gap: .8rem; align-items: center; }
.wiki-content :deep(img.wiki-img) { cursor: zoom-in; }
.wiki-children { margin-top: 2.5rem; padding-top: 1.2rem; border-top: 1px solid var(--border); }
.wiki-children h2 { font-size: .78rem; text-transform: uppercase; letter-spacing: .06em; color: var(--text2); margin-bottom: .6rem; }
.wiki-child { display: flex; align-items: center; gap: .55rem; padding: .55rem .75rem; border: 1px solid var(--border); border-radius: var(--radius-sm); margin-bottom: .4rem; color: var(--text); font-size: .9rem; font-weight: 500; }
.wiki-child:hover { border-color: var(--accent); color: var(--accent); }
.wiki-pager { display: flex; justify-content: space-between; gap: 1rem; margin-top: 2rem; }
.wiki-pager a { flex: 0 1 48%; padding: .7rem .9rem; border: 1px solid var(--border); border-radius: var(--radius-sm); color: var(--text); font-weight: 600; font-size: .88rem; }
.wiki-pager a:hover { border-color: var(--accent); color: var(--accent); }
.wiki-pager small { display: block; font-size: .7rem; font-weight: 500; color: var(--text2); text-transform: uppercase; letter-spacing: .05em; }
.wiki-pager-next { text-align: right; margin-left: auto; }
.wiki-toc { width: 220px; flex-shrink: 0; position: sticky; top: 0; align-self: flex-start; display: flex; flex-direction: column; gap: .1rem; border-left: 1px solid var(--border); padding-left: 1rem; }
.wiki-toc-title { font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: var(--text2); margin-bottom: .4rem; font-weight: 700; }
.wiki-toc a { font-size: .8rem; color: var(--text2); padding: .2rem 0; line-height: 1.35; }
.wiki-toc a:hover { color: var(--accent); }
.wiki-toc a.lvl-2 { padding-left: .8rem; }
.wiki-toc a.lvl-3 { padding-left: 1.6rem; font-size: .76rem; }

.wiki-head--edit { background: var(--bg3); }
.wiki-edit-title { display: flex; gap: .5rem; flex: 1; min-width: 260px; }
.wiki-icon-input { width: 52px; text-align: center; font-size: 1.1rem; padding: 0; }
.wiki-title-input { flex: 1; font-size: 1.05rem; font-weight: 700; }
.wiki-status { font-size: .76rem; color: var(--text2); align-self: center; margin-right: .3rem; }
.wiki-status.dirty { color: #d97706; }
.wiki-draft { display: flex; align-items: center; gap: .6rem; padding: .5rem .9rem; background: #d9770614; border-bottom: 1px solid #d9770640; font-size: .82rem; color: var(--text); flex-wrap: wrap; }

.wiki-toasts { position: fixed; right: 1.2rem; bottom: 1.2rem; z-index: 500; display: flex; flex-direction: column; gap: .5rem; align-items: flex-end; }
.wiki-toast { padding: .6rem .9rem; border-radius: var(--radius-sm); background: var(--side-bg); color: var(--side-text); font-size: .84rem; box-shadow: 0 8px 24px rgba(0,0,0,.2); max-width: 380px; border-left: 3px solid var(--accent2); }
.wiki-toast.error { border-left-color: #ef4444; }
.wiki-toast.ok { border-left-color: #22c55e; }
.wiki-toast-enter-active, .wiki-toast-leave-active { transition: all .2s ease; }
.wiki-toast-enter-from, .wiki-toast-leave-to { opacity: 0; transform: translateY(8px); }

.wiki-lightbox { position: fixed; inset: 0; z-index: 450; background: rgba(10, 14, 20, .88); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .8rem; padding: 2rem; cursor: zoom-out; }
.wiki-lightbox img { max-width: 100%; max-height: 88vh; border-radius: 6px; box-shadow: 0 20px 60px rgba(0,0,0,.5); background: #fff; }
.wiki-lightbox p { color: #e2e8f0; font-size: .9rem; }

@media (max-width: 1100px) { .wiki-toc { display: none; } }
@media (max-width: 860px) {
  .wiki-page { flex-direction: column; height: auto; }
  .wiki-side { width: auto; max-height: 40vh; }
  .wiki-main { min-height: 70vh; }
  .wiki-view { padding: 1.2rem 1rem 3rem; }
}
</style>
