export type Signal = { split: number; effect: string; strength: string }
type Finding = {
  type: string
  pmid: string
  year: string
  corrected?: boolean
  lead?: string
  signals?: Signal[]
  title: string
  url: string
}
export type Ref = { title: string; url: string; source?: string; signals?: Signal[]; inspected?: boolean }
export type Summary = {
  key: string
  links: { url: string; title: string }[]
  reason: string
  explanation?: string[]
}
const effect: Record<string, string> = {
  reduce: 'down',
  ease: 'down',
  decrease: 'down',
  relieve: 'down',
  lower: 'down',
  raise: 'up',
  increase: 'up',
  improve: 'better',
  prevent: 'prevent',
  cause: 'cause',
}
export function decision(
  raw: string,
  q: string,
  items: Finding[],
  refs: Ref[],
  low: boolean,
  now = new Date().getFullYear(),
): Summary {
  const pending = (reason: string): Summary => ({ key: 'unclear', links: [], reason })
  const text = raw
    .toLowerCase()
    .trim()
    .replace(/[?.!]+$/g, '')
    .replace(/^(?:does|can|do) /, '')
  if (
    /(?:\b(?:no|not|cannot|never|neither|and|or|but|without|versus|isn't|except|if|always|everyone|sometimes|permanently)\b|[^\x20-\x7e]|\d)/.test(
      text,
    )
  )
    return pending('complex')
  if (/\b(cures?|heals?|reverses?|eradicates?)\b/.test(text)) return pending('cure')
  const m = text.match(
    /^([a-z][a-z -]{1,50}?) (?:can |may |helps? )?(reduce|ease|decrease|relieve|lower|raise|increase|improve|prevent|cause)s? ([a-z][a-z -]{1,60})$/,
  )
  if (
    !m ||
    !low ||
    /^(?:an? |the |no |all |just |any )| (?:in|of|with|at|on|by|for|more|only|than|much|to|rather|after|before|from|less|over|under|low|high|using|every|excess|most|some|too|when) /.test(
      text,
    )
  )
    return pending('scope')
  const clean = (s: string) => s.toLowerCase().replace(/-/g, ' ').trim().replace(/\s+/g, ' ')
  if (clean(m[1] + ' ' + m[3]) !== clean(q)) return pending('scope')
  const target = effect[m[2]],
    split = clean(m[1]).split(' ').length
  const meaning: Record<string, string[]> = {
    down: ['reduce', 'कम', 'କମି'],
    up: ['increase', 'बढ़', 'ବଢ଼ି'],
    better: ['improve', 'बेहतर हो', 'ଉନ୍ନତ ହୋଇ'],
    prevent: ['help prevent', 'की रोकथाम हो', 'ରୋକି'],
    cause: ['cause', 'हो', 'ହୋଇ'],
  }
  const explanation = (direction: string) => {
    const [en, hi, or] = meaning[direction]
    const subject = m[1][0].toUpperCase() + m[1].slice(1)
    const endpoint = /^(?:anxiety|depression)$/.test(m[3]) && direction === 'down' ? m[3] + ' symptoms' : m[3]
    return [
      subject + ' may ' + en + ' ' + endpoint + ' in some people.',
      subject + ' से कुछ लोगों में ' + m[3] + ' ' + hi + ' सकता है।',
      subject + ' ଦ୍ୱାରା କିଛି ଲୋକଙ୍କର ' + m[3] + ' ' + or + ' ପାରେ।',
    ]
  }
  const same = new Map<string, Finding>(),
    opposite = new Map<string, Finding>()
  const limited = new Map<string, Finding>()
  const oppositeOf: Record<string, string> = { up: 'down', down: 'up' }
  let weakConflict = false
  const conflicts: (Finding | Ref)[] = []
  for (const p of items) {
    const age = now - Number(p.year)
    if (
      p.corrected ||
      !['trial', 'review', 'guideline'].includes(p.type) ||
      age < 0 ||
      age > 8 ||
      !p.year ||
      !Number.isFinite(age)
    )
      continue
    for (const sig of p.signals || []) {
      if (sig.split !== split) continue
      const match = sig.effect === target,
        reverse = sig.effect === oppositeOf[target]
      if (!match && !reverse) continue
      if (sig.strength === 'null') {
        conflicts.push(p)
        weakConflict = true
        continue
      }
      if (sig.strength !== 'direct' || !p.lead || age > 5 || p.type === 'trial') {
        if (match) limited.set(p.pmid, p)
        if (reverse) weakConflict = true
        continue
      }
      const id = p.lead.trim().toLowerCase()
      if (!id) continue
      ;(match ? same : opposite).set(id, p)
    }
  }
  const official = refs.filter((r) =>
    /^https:\/\/(?:medlineplus\.gov|www\.who\.int|www\.nccih\.nih\.gov)\//.test(r.url),
  )
  const agency = official.filter((r) =>
    r.signals?.some((s) => s.split === split && s.effect === target && s.strength === 'direct'),
  )
  for (const ref of official) {
    if (
      ref.signals?.some(
        (s) =>
          s.split === split &&
          (s.effect === oppositeOf[target] || (s.effect === target && s.strength === 'null')),
      )
    ) {
      weakConflict = true
      conflicts.push(ref)
    }
  }
  const a = [...same.values()],
    b = [...opposite.values()],
    c = [...limited.values()]
  const links = (rows: (Finding | Ref)[]) =>
    rows
      .slice(0, 3)
      .map((x) => ({ url: x.url, title: 'pmid' in x ? 'PubMed · ' + x.pmid : new URL(x.url).hostname }))
  if (a.length + c.length + agency.length && (b.length || weakConflict))
    return {
      key: 'mixed',
      links: links([
        ...new Set([
          ...a.slice(0, 1),
          ...agency.slice(0, 1),
          ...conflicts.slice(0, 1),
          ...b.slice(0, 1),
          ...c.slice(0, 1),
        ]),
      ]),
      reason: 'conflict',
    }
  if (a.length >= 2 || (a.length && agency.length))
    return {
      key: 'support',
      explanation: explanation(target),
      links: links([...a, ...agency]),
      reason: target,
    }
  if (b.length >= 2)
    return { key: 'against', explanation: explanation(oppositeOf[target]), links: links(b), reason: target }
  if (
    !weakConflict &&
    !b.length &&
    (a.length || c.some((p) => p.type === 'review' || p.type === 'guideline'))
  )
    return {
      key: 'limited',
      explanation: explanation(target),
      links: links([...a, ...c.filter((p) => p.type !== 'trial'), ...agency]),
      reason: 'weak',
    }
  if (a.length + c.length + agency.length)
    return { key: 'unclear', links: links([...a, ...c, ...agency]), reason: 'single' }
  return pending('scope')
}
