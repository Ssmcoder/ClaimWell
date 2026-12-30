// Direct links are fetched from the user's browser without cookies or redirects.
// Reject local addresses even before showing the external navigation action.
export function publicLink(value: string) {
  try {
    const url = new URL(value.trim())
    const h = url.hostname.toLowerCase()
    if (
      value.length > 2048 ||
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/.test(h) ||
      /(?:^|\.)(?:local|localhost|internal|lan|home|onion|arpa)$/.test(h)
    )
      return ''
    return url.href
  } catch {
    return ''
  }
}
export function playerPage(value: string) {
  return (
    !!value &&
    /(^|\.)(?:youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|instagram\.com|facebook\.com|tiktok\.com)$/i.test(
      new URL(value).hostname,
    )
  )
}

// Preserve the order and wording of cues, including short negations.
// Omit adjacent repeated lines in rolling subtitles, never inject HTML.
export function captions(raw: string) {
  if (raw.length > 512 * 1024 || raw.includes('\u0000')) throw Error()
  const lines: string[] = []
  const cues = raw.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)
  const timing = /^\s*(?:\d{1,3}:)?\d\d:\d\d[.,]\d{3}\s+-->\s+(?:\d{1,3}:)?\d\d:\d\d[.,]\d{3}(?:\s.*)?$/
  for (const cue of cues) {
    const parts = cue.trim().split('\n')
    if (/^(?:NOTE|STYLE|REGION)\b/.test(parts[0])) continue
    const i = parts.findIndex((s) => timing.test(s))
    if (i < 0 || i > 1) continue
    for (const s of parts.slice(i + 1)) {
      const line = s
        .replace(/<\/?(?:[ibu]|ruby|rt|c|v|lang)(?:[ .][^>]*)?>|<[\d:.]+>/g, '')
        .replace(
          /&(?:amp|lt|gt|nbsp|quot|#39);/g,
          (c) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'" })[c]!,
        )
        .replace(/\s+/g, ' ')
        .trim()
      if (line && lines.at(-1) !== line) lines.push(line)
    }
  }
  const text = lines.join(' ')
  if (!text || text.length > 16000) throw Error()
  return text
}
