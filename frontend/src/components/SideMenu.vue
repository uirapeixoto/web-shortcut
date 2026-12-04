<template>
  <aside class="side-menu" :class="{ closed: !store.sideOpen }">
    <ul>
      <!-- Documentação -->
      <li class="side-section">
        <router-link to="/docs" class="side-item side-item--section" :title="tip('Documentação local')" @click="maybeClose">
          <span class="side-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
            </svg>
          </span>
          <span v-if="store.sideOpen" class="side-label">Documentação</span>
        </router-link>
      </li>

      <!-- Wiki de manuais -->
      <li class="side-section">
        <router-link to="/wiki" class="side-item side-item--section" :class="{ active: route.path.startsWith('/wiki') }" :title="tip('Wiki de manuais')" @click="maybeClose">
          <span class="side-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="6" height="6" rx="1" /><rect x="15" y="15" width="6" height="6" rx="1" /><path d="M9 6h4a2 2 0 0 1 2 2v7" /><path d="M3 15h6M3 19h9" />
            </svg>
          </span>
          <span v-if="store.sideOpen" class="side-label">Wiki</span>
        </router-link>
      </li>

      <!-- Kanban (painel sobreposto) -->
      <li class="side-section">
        <router-link to="/kanban" class="side-item side-item--section" :title="tip('Kanban (Ctrl+K)')" @click="maybeClose">
          <span class="side-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
          </span>
          <span v-if="store.sideOpen" class="side-label">Kanban<kbd class="md-kbd">Ctrl K</kbd></span>
        </router-link>
      </li>

      <!-- Atalhos (grupo com as categorias) -->
      <li class="side-section">
        <button
          class="side-item side-item--section"
          :class="{ active: !store.sideOpen && route.path.startsWith('/shortcuts') }"
          :title="tip('Atalhos')"
          @click="onShortcutsClick"
        >
          <span class="side-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
          </span>
          <span v-if="store.sideOpen" class="side-label">Atalhos</span>
          <svg v-if="store.sideOpen" class="side-chevron" :class="{ open: shortcutsOpen }" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6" /></svg>
        </button>
        <ul v-if="store.sideOpen && shortcutsOpen">
          <li>
            <router-link to="/shortcuts" class="side-item side-item--child" @click="maybeClose">
              <svg class="side-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6" /></svg>
              <span class="side-label">Todos</span>
            </router-link>
          </li>
          <li v-for="cat in store.categories" :key="cat.id">
            <router-link :to="`/shortcuts/${cat.id}`" class="side-item side-item--child" :title="cat.name" @click="maybeClose">
              <svg class="side-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6" /></svg>
              <span class="side-label">{{ cat.name }}</span>
              <span class="cat-dot" :style="{ background: cat.color }"></span>
            </router-link>
          </li>
          <li>
            <router-link to="/admin" class="side-item side-item--child" @click="maybeClose">
              <span class="side-icon">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3" /><path d="M12 1v3M12 20v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M1 12h3M20 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12" /></svg>
              </span>
              <span class="side-label">Gerenciar</span>
            </router-link>
          </li>
        </ul>
      </li>

      <!-- JSON (página) -->
      <li class="side-section">
        <router-link to="/json" class="side-item side-item--section" :title="tip('Visualizador JSON (Ctrl+J)')" @click="maybeClose">
          <span class="side-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1" /><path d="M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1" />
            </svg>
          </span>
          <span v-if="store.sideOpen" class="side-label">JSON<kbd class="md-kbd">Ctrl J</kbd></span>
        </router-link>
      </li>

      <li class="side-divider"></li>

      <li class="side-section">
        <router-link to="/ebooks" class="side-item side-item--section" :title="tip('Livros EPUB')" @click="maybeClose">
          <span class="side-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          </span>
          <span v-if="store.sideOpen" class="side-label">Livros EPUB</span>
        </router-link>
      </li>

      <li class="side-section">
        <button class="side-item side-item--section" :class="{ active: schedOpen }" :title="tip('Agendador (Ctrl+A)')" @click="schedOpen = !schedOpen">
          <span class="side-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </span>
          <span v-if="store.sideOpen" class="side-label">Agendador<kbd class="md-kbd">Ctrl A</kbd></span>
          <span v-if="schedulerStore.activeAlarms.length > 0" class="alarm-dot"></span>
        </button>
      </li>

      <li class="side-section">
        <router-link to="/markdown" class="side-item side-item--section" :title="tip('Markdown (Ctrl+M)')" @click="maybeClose">
          <span class="side-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" />
            </svg>
          </span>
          <span v-if="store.sideOpen" class="side-label">Markdown<kbd class="md-kbd">Ctrl M</kbd></span>
        </router-link>
      </li>
    </ul>

    <TaskScheduler v-model:open="schedOpen" />
  </aside>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from '../store/index.js'
import { useSchedulerStore } from '../store/scheduler.js'
import TaskScheduler from './TaskScheduler.vue'

const store = useStore()
const schedulerStore = useSchedulerStore()
const route = useRoute()
const router = useRouter()
const schedOpen = ref(false)
const shortcutsOpen = ref(localStorage.getItem('ws_side_shortcuts') !== '0')

// Com o menu recolhido só há ícones: o título vira tooltip
const tip = (t) => (store.sideOpen ? '' : t)

function onShortcutsClick() {
  if (!store.sideOpen) return router.push('/shortcuts')
  shortcutsOpen.value = !shortcutsOpen.value
  localStorage.setItem('ws_side_shortcuts', shortcutsOpen.value ? '1' : '0')
}

function maybeClose() {
  if (window.innerWidth < 768) store.sideOpen = false
}

function onKeydown(e) {
  if (!(e.ctrlKey || e.metaKey)) return
  // Páginas: o atalho abre a página; repetido na própria página, volta aos atalhos
  const pages = { m: '/markdown', k: '/kanban', j: '/json' }
  if (pages[e.key]) {
    e.preventDefault()
    router.push(route.path === pages[e.key] ? '/shortcuts' : pages[e.key])
  }
  if (e.key === 'a') { e.preventDefault(); schedOpen.value = !schedOpen.value }
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<style scoped>
.alarm-dot {
  position: absolute;
  top: 8px; right: 10px;
  width: 8px; height: 8px;
  border-radius: 50%;
  background: #ef4444;
  animation: dot-pulse 1.2s ease-in-out infinite;
}
@keyframes dot-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50%       { opacity: 0.5; transform: scale(1.3); }
}
</style>
