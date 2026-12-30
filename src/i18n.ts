import { createContext, useContext } from 'react'
import type { Lang } from './shared'
import ui from './ui.json' with { type: 'json' }
export function formatDate(d: string, l: Lang) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(d)
  return new Date(day ? d + 'T12:00:00Z' : d).toLocaleDateString(l === 'en' ? 'en-GB' : l + '-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(day ? { timeZone: 'UTC' } : {}),
  })
}
export const Locale = createContext<Lang>('en')
const table: Record<string, string[]> = ui
export const initial = (): Lang => {
  try {
    const l = localStorage.cwLang
    return l === 'hi' || l === 'or' ? l : 'en'
  } catch {
    return 'en'
  }
}
export const words = (l: Lang) => (s: string) => (l === 'en' ? s : (table[s]?.[l === 'hi' ? 0 : 1] ?? s))
export function useLanguage() {
  const l = useContext(Locale)
  const tr = (en: string, hi: string, or: string) => (l === 'hi' ? hi : l === 'or' ? or : en)
  const date = (d: string) => formatDate(d, l)
  return { l, tr, date, w: words(l) }
}
