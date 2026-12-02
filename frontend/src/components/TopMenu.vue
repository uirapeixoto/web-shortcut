<template>
  <header class="top-menu">
    <div class="top-left">
      <button class="toggle-btn" @click="store.sideOpen = !store.sideOpen" title="Recolher/expandir menu">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" />
        </svg>
      </button>
      <router-link to="/shortcuts" class="brand">
        <span class="brand-logo">W</span>
        <span class="brand-text">
          <span class="brand-name">WebShortcut</span>
          <span class="brand-sub">{{ pageTitle }}</span>
        </span>
      </router-link>
    </div>

    <div class="top-user" v-if="auth.user">
      <button class="btn" title="Recarregar categorias e atalhos" :disabled="reloading" @click="reload">
        <svg :class="{ spin: reloading }" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
          <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
        </svg>
        <span class="hide-sm">Recarregar</span>
      </button>
      <ThemeSelector />
      <router-link to="/admin" class="btn btn-icon" title="Gerenciar categorias e atalhos">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </router-link>
      <span class="top-sep"></span>
      <div class="user-avatar" :title="auth.user.name">{{ initials }}</div>
      <span class="user-name hide-sm">{{ firstName }}</span>
      <button class="btn btn-icon btn-ghost" @click="doLogout" title="Sair">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      </button>
    </div>
  </header>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from '../store/index.js'
import { useAuthStore } from '../store/auth.js'
import ThemeSelector from './ThemeSelector.vue'

const store = useStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const reloading = ref(false)

const TITLES = {
  '/shortcuts': 'Atalhos',
  '/admin': 'Gerenciar',
  '/ebooks': 'Livros EPUB',
  '/docs': 'Documentação local',
  '/json': 'Visualizador JSON',
  '/kanban': 'Kanban',
  '/markdown': 'Bloco de notas Markdown',
}
const pageTitle = computed(() => {
  if (route.params.categoryId) {
    const cat = store.categories.find((c) => String(c.id) === String(route.params.categoryId))
    if (cat) return `Atalhos · ${cat.name}`
  }
  return TITLES[route.path] || ''
})

const initials = computed(() => {
  if (!auth.user?.name) return '?'
  return auth.user.name.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()
})
const firstName = computed(() => auth.user?.name?.split(' ')[0] ?? '')

async function reload() {
  reloading.value = true
  try {
    await store.fetchCategories()
    if (route.path.startsWith('/shortcuts')) await store.fetchShortcuts(route.params.categoryId || null)
  } finally {
    reloading.value = false
  }
}

async function doLogout() {
  await auth.logout()
  router.push('/login')
}
</script>

<style scoped>
.top-user { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.top-sep { width: 1px; height: 22px; background: var(--border); margin: 0 4px; }
.user-avatar {
  width: 30px; height: 30px; border-radius: 50%;
  background: var(--accent); color: #fff;
  display: flex; align-items: center; justify-content: center;
  font-size: 0.66rem; font-weight: 700; cursor: default; flex-shrink: 0;
}
.user-name { font-size: 0.82rem; color: var(--text); font-weight: 500; white-space: nowrap; }
.spin { animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (max-width: 640px) {
  .hide-sm { display: none; }
}
</style>
