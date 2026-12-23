import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

export const useThemeStore = defineStore('theme', () => {
  const currentTheme = ref('light')

  // Tokens de design. Toda cor de componente deve sair daqui (var(--x)),
  // nunca de hexadecimais fixos — assim os três temas funcionam em qualquer tela.
  //   bg      fundo da página          bg2   superfícies (cartões, painéis)
  //   bg3     cabeçalhos / campos      border / hover  bordas e realce sutil
  //   side-*  menu lateral (sempre escuro, como no design de referência)
  const themes = {
    light: {
      bg: '#eef1f0',
      bg2: '#ffffff',
      bg3: '#f5f7f6',
      accent: '#1f6f68',
      accent2: '#2b8a7e',
      'accent-soft': '#1f6f6814',
      'accent-border': '#1f6f6855',
      text: '#1f2a33',
      text2: '#5f6b73',
      border: '#dde3e1',
      'border-strong': '#c9d1ce',
      hover: '#0000000a',
      'side-bg': '#1f2d3d',
      'side-text': '#dbe3ea',
      'side-text2': '#93a3b3',
      'side-hover': '#ffffff10',
      'side-active': '#1f5a5c',
      'top-bg': '#f8faf9',
      shadow: '0 1px 2px rgba(16,24,40,.06), 0 1px 3px rgba(16,24,40,.08)',
    },
    dark: {
      bg: '#0f0f1a',
      bg2: '#16162a',
      bg3: '#1e1e35',
      accent: '#6366f1',
      accent2: '#a855f7',
      'accent-soft': '#6366f11f',
      'accent-border': '#6366f166',
      text: '#e2e8f0',
      text2: '#94a3b8',
      border: '#ffffff17',
      'border-strong': '#ffffff26',
      hover: '#ffffff0a',
      'side-bg': '#0b0b16',
      'side-text': '#e2e8f0',
      'side-text2': '#7c88a0',
      'side-hover': '#ffffff0d',
      'side-active': '#6366f133',
      'top-bg': '#16162a',
      shadow: '0 4px 24px rgba(0,0,0,.4)',
    },
    code: {
      bg: '#1e1e1e',
      bg2: '#252526',
      bg3: '#2d2d30',
      accent: '#007acc',
      accent2: '#646695',
      'accent-soft': '#007acc1f',
      'accent-border': '#007acc66',
      text: '#d4d4d4',
      text2: '#858585',
      border: '#ffffff17',
      'border-strong': '#ffffff26',
      hover: '#ffffff0a',
      'side-bg': '#181818',
      'side-text': '#d4d4d4',
      'side-text2': '#858585',
      'side-hover': '#ffffff0d',
      'side-active': '#094771',
      'top-bg': '#252526',
      shadow: '0 4px 24px rgba(0,0,0,.4)',
    },
  }

  function initTheme() {
    // v2 = redesign claro/teal: aplica o novo padrão uma vez; depois respeita a escolha do usuário
    if (!localStorage.getItem('app-theme-v2')) {
      localStorage.setItem('app-theme-v2', '1')
      localStorage.setItem('app-theme', 'light')
    }
    const saved = localStorage.getItem('app-theme')
    if (saved && Object.keys(themes).includes(saved)) {
      currentTheme.value = saved
    }
    applyTheme()
  }

  function applyTheme() {
    const theme = themes[currentTheme.value]
    const root = document.documentElement

    Object.entries(theme).forEach(([key, value]) => {
      root.style.setProperty(`--${key}`, value)
    })

    root.setAttribute('data-theme', currentTheme.value)
  }

  function setTheme(themeName) {
    if (Object.keys(themes).includes(themeName)) {
      currentTheme.value = themeName
      localStorage.setItem('app-theme', themeName)
      applyTheme()
    }
  }

  watch(() => currentTheme.value, applyTheme)

  return {
    currentTheme,
    themes: Object.keys(themes),
    setTheme,
    initTheme,
  }
})
