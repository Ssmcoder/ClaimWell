import { scrub, localLevel } from './safety.ts'
import type { Analysis } from './Answer'

export async function request(path: string, body: object, signal: AbortSignal) {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ClaimWell': '1' },
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
    body: JSON.stringify({ ...body, confirm: true }),
  })
  if (!response.ok) throw Error('unavailable')
  return response.json()
}

export async function analyze(text: string, signal: AbortSignal, exclude = ''): Promise<Analysis> {
  const claim = scrub(text.trim())
  if (localLevel(text) === 'emergency' || localLevel(claim) === 'emergency') throw Error('emergency')
  if (!claim || [...claim].length > 1000) throw Error('shorter')
  const data = await request('analyze', exclude ? { claim, exclude } : { claim }, signal)
  if (data?.emergency) throw Error('emergency')
  if (
    !['true', 'mostly_true', 'mixed', 'mostly_false', 'false', 'unproven', 'not_medical'].includes(
      data?.verdict,
    ) ||
    !Array.isArray(data.sources) ||
    !data.sources.every((s: { url: string }) => /^https:\/\//.test(s.url))
  )
    throw Error('unavailable')
  return data
}
