import rules from '../server/terms.json' with { type: 'json' }
const format = new RegExp('^' + rules.pattern + '$')
const blocked = new RegExp(rules.blocked, 'i'),
  titles = new RegExp(rules.titles, 'i')
export function sensitive(text: string) {
  return blocked.test(text) || titles.test(text) || /\b(?:ms|mr)\./i.test(text)
}
export function publicTerms(input: string) {
  const words = input.trim().split(/\s+/)
  const text = words.join(' ')
  if (!format.test(text) || words.length > rules.maxWords || sensitive(text)) return ''
  const clean = words.filter((w) => !rules.omit.includes(w.toLowerCase())).join(' ')
  return format.test(clean) && !sensitive(clean) ? clean : ''
}
