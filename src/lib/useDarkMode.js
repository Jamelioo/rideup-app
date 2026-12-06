import { ref, watchEffect } from 'vue'

// Storage can be blocked (private browsing, some in-app browsers): then the theme simply follows the system.
function savedMode() {
  try { return localStorage.getItem('theme') } catch { return null }
}
const mode = ref(savedMode() || 'system') // 'light' | 'dark' | 'system'

function applyTheme() {
  const isDark =
    mode.value === 'dark' ||
    (mode.value === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)

  document.documentElement.classList.toggle('dark', isDark)
}

// Listen for system theme changes
if (typeof window !== 'undefined') {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme)
  applyTheme()
}

export function useDarkMode() {
  watchEffect(applyTheme)

  function setMode(newMode) {
    mode.value = newMode
    try { localStorage.setItem('theme', newMode) } catch { /* not remembered: storage blocked */ }
    applyTheme()
  }

  return { mode, setMode }
}
