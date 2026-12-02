<template>
  <!-- Full-screen reader mode -->
  <Teleport to="body">
    <Transition name="reader-fade">
      <div class="reader-portal" v-if="activeBook">
        <EpubFlipReader
          :url="`/api/ebooks/${activeBook.id}/book.epub`"
          :book-title="activeBook.title"
          :ebook-id="activeBook.id"
          @close="onCloseReader"
        />
      </div>
    </Transition>
  </Teleport>

  <!-- Library page -->
  <div class="page ebooks-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">Biblioteca EPUB</h1>
        <p class="page-sub">Faça upload de arquivos .epub e leia com efeito de virar página</p>
      </div>
    </div>

    <!-- Upload area -->
    <div
      class="upload-zone"
      :class="{ dragging: isDragging, uploading: isUploading }"
      @dragover.prevent="isDragging = true"
      @dragleave.prevent="isDragging = false"
      @drop.prevent="onDrop"
      @click="fileInput?.click()"
    >
      <input
        ref="fileInput"
        type="file"
        accept=".epub"
        class="hidden-input"
        @change="onFileChange"
      />
      <div class="upload-icon">
        <svg v-if="!isUploading" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
        <div v-else class="spin-icon"></div>
      </div>
      <div class="upload-text">
        <span v-if="isUploading">Enviando… {{ uploadProgress }}%</span>
        <span v-else-if="isDragging">Solte o arquivo aqui</span>
        <span v-else>Clique ou arraste um arquivo <strong>.epub</strong></span>
      </div>
      <div class="upload-sub" v-if="!isUploading">
        Os arquivos são salvos em <code>upload/ebook/epub/</code>
      </div>
      <div class="upload-progress-bar" v-if="isUploading">
        <div class="upload-progress-fill" :style="{ width: uploadProgress + '%' }"></div>
      </div>
    </div>

    <!-- Error message -->
    <Transition name="fade">
      <div class="error-bar" v-if="errorMsg">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        {{ errorMsg }}
        <button @click="errorMsg = ''">×</button>
      </div>
    </Transition>

    <!-- Sort controls + count -->
    <div class="toolbar" v-if="books.length">
      <span class="book-count">{{ books.length }} livro{{ books.length !== 1 ? 's' : '' }}</span>
      <div class="sort-group">
        <button
          v-for="opt in sortOptions"
          :key="opt.key"
          class="sort-btn"
          :class="{ active: sortKey === opt.key }"
          :title="opt.label"
          @click="setSortKey(opt.key)"
        >
          <span class="sort-btn-icon" v-html="opt.icon"></span>
          <span class="sort-btn-label">{{ opt.label }}</span>
        </button>
      </div>
    </div>

    <div class="books-grid" v-if="books.length">
      <div
        class="book-card"
        v-for="book in sortedBooks"
        :key="book.id"
        @click="openBook(book)"
      >
        <div class="book-cover-art" :style="coverStyle(book)">
          <div class="book-spine-art"></div>
          <div class="book-pages-art"></div>
          <div class="book-cover-art-face">
            <span class="cover-title">{{ book.title }}</span>
            <span class="cover-rule"></span>
            <span v-if="book.author" class="cover-author">{{ book.author }}</span>
          </div>
          <div class="progress-overlay" v-if="progressMap[book.id]?.percentage > 0">
            <span class="progress-overlay-pct">{{ Math.round(progressMap[book.id].percentage) }}%</span>
            <span class="progress-overlay-label">lido</span>
            <div class="progress-overlay-bar">
              <div class="progress-overlay-fill" :style="{ width: progressMap[book.id].percentage + '%' }"></div>
            </div>
          </div>
        </div>
        <div class="book-info">
          <div class="book-title">{{ book.title }}</div>
          <div class="book-author" v-if="book.author">{{ book.author }}</div>
          <div class="book-meta">
            <span>{{ formatSize(book.size) }}</span>
            <span>{{ formatDate(book.created_at) }}</span>
          </div>
        </div>
        <div class="book-actions" @click.stop>
          <button class="action-btn read-btn" @click="openBook(book)" title="Ler">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
            Ler
          </button>
          <button class="action-btn del-btn" @click="deleteBook(book)" title="Excluir">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
      </div>
    </div>

    <!-- Empty state -->
    <div class="empty-state" v-else-if="!isLoading">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" opacity="0.3"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
      <p>Nenhum livro ainda. Faça upload de um arquivo .epub!</p>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import EpubFlipReader from '../components/EpubFlipReader.vue'

const books       = ref([])
const activeBook  = ref(null)
const progressMap = ref({})
const fileInput   = ref(null)
const isDragging  = ref(false)
const isUploading = ref(false)
const uploadProgress = ref(0)
const isLoading   = ref(true)
const errorMsg    = ref('')
const sortKey     = ref(localStorage.getItem('ebooks_sort') || 'newest')

const sortOptions = [
  {
    key: 'last_read',
    label: 'Lido recentemente',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  },
  {
    key: 'reading',
    label: 'Em leitura',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>',
  },
  {
    key: 'newest',
    label: 'Mais recentes',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  },
  {
    key: 'oldest',
    label: 'Mais antigos',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  },
  {
    key: 'progress_desc',
    label: 'Mais lido',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>',
  },
  {
    key: 'progress_asc',
    label: 'Menos lido',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="14"/><line x1="12" y1="20" x2="12" y2="10"/><line x1="6" y1="20" x2="6" y2="4"/></svg>',
  },
  {
    key: 'title_asc',
    label: 'Título A→Z',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="14" y2="12"/><line x1="4" y1="18" x2="9" y2="18"/></svg>',
  },
  {
    key: 'title_desc',
    label: 'Título Z→A',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="6" x2="9" y2="6"/><line x1="4" y1="12" x2="14" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>',
  },
  {
    key: 'author_asc',
    label: 'Autor A→Z',
    icon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  },
]

function setSortKey(key) {
  sortKey.value = key
  localStorage.setItem('ebooks_sort', key)
}

const sortedBooks = computed(() => {
  const list = [...books.value]
  const pct  = (b) => progressMap.value[b.id]?.percentage ?? 0
  const lastRead = (b) => progressMap.value[b.id]?.updated_at ?? ''
  const locale = 'pt-BR'

  switch (sortKey.value) {
    case 'last_read':
      return list.sort((a, b) => {
        const da = lastRead(a), db = lastRead(b)
        if (!da && !db) return 0
        if (!da) return 1
        if (!db) return -1
        return db.localeCompare(da)
      })
    case 'reading':
      return list.sort((a, b) => {
        const pa = pct(a), pb = pct(b)
        const rank = (p) => (p > 0 && p < 100 ? 0 : p === 0 ? 1 : 2)
        const diff = rank(pa) - rank(pb)
        if (diff !== 0) return diff
        return lastRead(b).localeCompare(lastRead(a))
      })
    case 'newest':
      return list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
    case 'oldest':
      return list.sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''))
    case 'progress_desc':
      return list.sort((a, b) => pct(b) - pct(a))
    case 'progress_asc':
      return list.sort((a, b) => pct(a) - pct(b))
    case 'title_asc':
      return list.sort((a, b) => a.title.localeCompare(b.title, locale))
    case 'title_desc':
      return list.sort((a, b) => b.title.localeCompare(a.title, locale))
    case 'author_asc':
      return list.sort((a, b) => {
        const aa = a.author || '', ba = b.author || ''
        if (!aa && !ba) return a.title.localeCompare(b.title, locale)
        if (!aa) return 1
        if (!ba) return -1
        return aa.localeCompare(ba, locale)
      })
    default:
      return list
  }
})

onMounted(async () => {
  await fetchBooks()
  await fetchProgress()
})

async function fetchBooks() {
  isLoading.value = true
  try {
    const r = await fetch('/api/ebooks/')
    books.value = await r.json()
  } catch {
    errorMsg.value = 'Erro ao carregar biblioteca'
  } finally {
    isLoading.value = false
  }
}

async function fetchProgress() {
  try {
    const r = await fetch('/api/ebooks/progress')
    if (r.ok) progressMap.value = await r.json()
  } catch (_) {}
}

function onCloseReader() {
  activeBook.value = null
  fetchProgress()
}

function onDrop(e) {
  isDragging.value = false
  const file = e.dataTransfer?.files?.[0]
  if (file) uploadFile(file)
}

function onFileChange(e) {
  const file = e.target.files?.[0]
  if (file) uploadFile(file)
  if (fileInput.value) fileInput.value.value = ''
}

async function uploadFile(file) {
  if (!file.name.toLowerCase().endsWith('.epub')) {
    errorMsg.value = 'Apenas arquivos .epub são suportados'
    return
  }
  isUploading.value = true
  uploadProgress.value = 0
  errorMsg.value = ''

  const formData = new FormData()
  formData.append('file', file)

  try {
    const xhr = new XMLHttpRequest()
    await new Promise((resolve, reject) => {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) uploadProgress.value = Math.round((e.loaded / e.total) * 100)
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText))
        else reject(new Error(xhr.responseText))
      }
      xhr.onerror = reject
      xhr.open('POST', '/api/ebooks/upload')
      xhr.send(formData)
    })
    await fetchBooks()
  } catch (err) {
    errorMsg.value = 'Erro ao enviar arquivo. Tente novamente.'
  } finally {
    isUploading.value = false
    uploadProgress.value = 0
  }
}

async function deleteBook(book) {
  if (!confirm(`Excluir "${book.title}"?`)) return
  try {
    await fetch(`/api/ebooks/${book.id}`, { method: 'DELETE' })
    books.value = books.value.filter(b => b.id !== book.id)
  } catch {
    errorMsg.value = 'Erro ao excluir livro'
  }
}

function openBook(book) {
  activeBook.value = book
}

// Capas de couro de livros antigos (marrons) + um verde de tecido que conversa
// com o accent do design. A cor sai do id, então cada livro mantém sempre a sua.
const COVERS = [
  ['#6b4226', '#4a2c18'], // couro marrom
  ['#7a4b2a', '#55331c'], // conhaque
  ['#5b3a29', '#3d261a'], // chocolate
  ['#8a5a35', '#603d22'], // caramelo
  ['#4e3524', '#33221a'], // tabaco
  ['#1f5a53', '#143c37'], // verde-petróleo (accent)
  ['#6e2f26', '#4b1f19'], // bordô envelhecido
]
function coverStyle(book) {
  const key = String(book.id ?? book.title ?? '')
  let h = 0
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const [c1, c2] = COVERS[h % COVERS.length]
  return { '--cover-1': c1, '--cover-2': c2 }
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

function formatDate(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return ''
  }
}
</script>

<style scoped>
/* ─── Reader portal ──────────────────────────── */
.reader-portal {
  position: fixed;
  inset: 0;
  z-index: 9999;
}
.reader-fade-enter-active, .reader-fade-leave-active { transition: opacity 0.3s; }
.reader-fade-enter-from, .reader-fade-leave-to { opacity: 0; }

/* ─── Page ───────────────────────────────────── */
/* Paleta "biblioteca": couro marrom + dourado gasto; o verde do design fica nas ações */
.ebooks-page {
  --gold: #c9a45c;
  --gold-soft: #e6cf9a;
}

/* ─── Upload zone ────────────────────────────── */
.upload-zone {
  border: 2px dashed var(--border-strong);
  border-radius: var(--radius);
  padding: 36px 24px;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
  position: relative;
  overflow: hidden;
  margin-bottom: 24px;
  background: var(--bg2);
}
.upload-zone:hover,
.upload-zone.dragging {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.upload-zone.uploading { cursor: default; }
.hidden-input { display: none; }

.upload-icon {
  display: flex;
  justify-content: center;
  margin-bottom: 12px;
  color: var(--accent);
}
.spin-icon {
  width: 36px; height: 36px;
  border: 3px solid var(--accent-soft);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

.upload-text { font-size: 1rem; color: var(--text); margin-bottom: 6px; font-weight: 500; }
.upload-sub { font-size: 0.8rem; color: var(--text2); }
.upload-sub code { background: var(--bg3); padding: 1px 5px; border-radius: 3px; font-size: 0.78rem; }

.upload-progress-bar {
  margin-top: 16px;
  height: 4px;
  background: var(--accent-soft);
  border-radius: 2px;
  overflow: hidden;
}
.upload-progress-fill {
  height: 100%;
  background: var(--accent);
  border-radius: 2px;
  transition: width 0.2s;
}

/* ─── Error bar ───────────────────────────────── */
.error-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: rgba(239,68,68,0.1);
  border: 1px solid rgba(239,68,68,0.3);
  border-radius: 8px;
  font-size: 0.85rem;
  color: #dc2626;
  margin-bottom: 20px;
}
.error-bar button {
  margin-left: auto;
  background: none;
  border: none;
  color: #dc2626;
  cursor: pointer;
  font-size: 1.1rem;
  line-height: 1;
}
.fade-enter-active, .fade-leave-active { transition: opacity 0.3s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* ─── Toolbar ─────────────────────────────────── */
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;
  flex-wrap: wrap;
}
.book-count {
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text2);
  white-space: nowrap;
}
.sort-group { display: flex; flex-wrap: wrap; gap: 6px; flex: 1; }
.sort-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--bg2);
  color: var(--text);
  font-size: 0.76rem;
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
}
.sort-btn:hover { border-color: var(--border-strong); background: var(--bg3); }
.sort-btn.active { border-color: var(--accent); background: var(--accent); color: #fff; }
.sort-btn-icon { display: flex; align-items: center; flex-shrink: 0; }
.sort-btn-label { line-height: 1; }

/* ─── Books grid ─────────────────────────────── */
.books-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 22px;
}
.book-card {
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--bg2);
  box-shadow: var(--shadow);
  overflow: hidden;
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
  display: flex;
  flex-direction: column;
}
.book-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 28px rgba(60, 36, 20, 0.18);
}

/* Capa: couro com textura, moldura dourada e lombada com nervuras */
.book-cover-art {
  height: 220px;
  background:
    radial-gradient(ellipse at 30% 20%, rgba(255,255,255,0.10), transparent 55%),
    radial-gradient(ellipse at 80% 90%, rgba(0,0,0,0.28), transparent 60%),
    linear-gradient(160deg, var(--cover-1, #6b4226) 0%, var(--cover-2, #4a2c18) 100%);
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
}
/* grão do couro */
.book-cover-art::before {
  content: '';
  position: absolute;
  inset: 0;
  background: repeating-radial-gradient(circle at 40% 60%, rgba(0,0,0,0.05) 0 1px, transparent 1px 3px);
  pointer-events: none;
}
/* moldura dourada dupla */
.book-cover-art::after {
  content: '';
  position: absolute;
  inset: 12px 14px 12px 24px;
  border: 1px solid rgba(201, 164, 92, 0.55);
  outline: 1px solid rgba(201, 164, 92, 0.3);
  outline-offset: 3px;
  border-radius: 2px;
  pointer-events: none;
}
.book-spine-art {
  position: absolute;
  left: 0; top: 0; bottom: 0;
  width: 14px;
  background:
    linear-gradient(to bottom,
      transparent 18%, var(--gold) 18%, var(--gold) 19.5%, transparent 19.5%,
      transparent 80.5%, var(--gold) 80.5%, var(--gold) 82%, transparent 82%),
    linear-gradient(to right, rgba(0,0,0,0.45), rgba(0,0,0,0.15));
  opacity: 0.9;
}
.book-pages-art {
  position: absolute;
  right: 0; top: 5px; bottom: 5px;
  width: 5px;
  background: repeating-linear-gradient(to bottom, #f3ead7 0px, #f3ead7 1px, #d9ccb0 1px, #d9ccb0 2px);
  border-radius: 0 2px 2px 0;
}
.book-cover-art-face {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 0 30px 0 38px;
  text-align: center;
}
.cover-title {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 0.98rem;
  font-weight: 700;
  line-height: 1.3;
  color: var(--gold-soft);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  word-break: break-word;
}
.cover-rule { width: 36px; height: 1px; background: var(--gold); opacity: 0.8; }
.cover-author {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 0.72rem;
  font-style: italic;
  color: rgba(243, 234, 215, 0.85);
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* Book info */
.book-info { padding: 12px 14px 6px; flex: 1; }
.book-title {
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.35;
  color: var(--text);
  margin-bottom: 3px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.book-author {
  font-size: 0.76rem;
  color: var(--accent);
  margin-bottom: 4px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.book-meta { display: flex; gap: 8px; font-size: 0.72rem; color: var(--text2); }

/* Book actions */
.book-actions { display: flex; gap: 6px; padding: 8px 12px 12px; }
.action-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: none;
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.15s;
}
.read-btn { flex: 1; justify-content: center; background: var(--accent); color: #fff; }
.read-btn:hover { background: var(--accent2); }
.del-btn { background: rgba(220,38,38,0.08); color: #dc2626; padding: 0 9px; }
.del-btn:hover { background: rgba(220,38,38,0.16); }

/* ─── Empty state ────────────────────────────── */
.empty-state {
  text-align: center;
  padding: 60px 0;
  color: var(--text2);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}
.empty-state p { font-size: 0.95rem; margin: 0; }

/* ─── Progresso de leitura: faixa na base da capa (não cobre o título) ─── */
.progress-overlay {
  position: absolute;
  left: 0; right: 0; bottom: 0;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: center;
  gap: 5px;
  padding: 28px 20px 12px 28px;
  background: linear-gradient(to top, rgba(20, 12, 6, 0.88), rgba(20, 12, 6, 0));
}
.progress-overlay-pct {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 1rem;
  font-weight: 700;
  color: var(--gold-soft);
  line-height: 1;
}
.progress-overlay-label {
  font-size: 0.62rem;
  color: rgba(243, 234, 215, 0.8);
  text-transform: uppercase;
  letter-spacing: 0.12em;
  font-weight: 600;
}
.progress-overlay-bar {
  flex-basis: 100%;
  height: 3px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 2px;
  overflow: hidden;
  margin-top: 4px;
}
.progress-overlay-fill { height: 100%; background: var(--gold); border-radius: 2px; transition: width 0.3s; }
</style>
