/** Theme preference: light, dark or following the device. */
export type ThemePref = 'light' | 'dark' | 'system'

const KEY = 'fms.theme'
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

export function getThemePref(): ThemePref {
  const stored = localStorage.getItem(KEY)
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

export function applyTheme(pref: ThemePref): void {
  const dark = pref === 'dark' || (pref === 'system' && darkQuery().matches)
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0a12' : '#f7f6fb')
  localStorage.setItem(KEY, pref)
}

export function initTheme(): void {
  applyTheme(getThemePref())
  darkQuery().addEventListener('change', () => applyTheme(getThemePref()))
}
