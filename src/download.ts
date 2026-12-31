import { assetRange } from './assetRange'
// Only published model weights and the pinned inference runtime are cached. Text, files and inference results never enter this cache.
let activeId = 0, resumable = false
export function startDownloads(id: number, resume = false) {
  resumable = resume
  activeId = id
  issue = ''
  downloads.clear()
}
const downloads = new Map<string, number>()
export let issue = ''
export function missing() {
  issue = 'missing'
  console.warn(
    'ClaimWell model or runtime file missing (404). Run npm run build to prepare /ort/ and /models/.',
  )
}
export async function weights(url: URL, sha: string) {
  const key = location.origin + '/models/by-sha256/' + sha
  let cache: Cache | undefined
  try {
    cache = await caches.open('cw-models-1')
  } catch {}
  const verify = async (bytes: Uint8Array<ArrayBuffer>) => {
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('')
    return hash === sha
  }
  const response = (bytes: Uint8Array<ArrayBuffer>) =>
    new Response(bytes, {
      headers: { 'content-length': String(bytes.length), 'content-type': 'application/octet-stream' },
    })
  try {
    const old = await cache?.match(key)
    if (old) {
      const bytes = new Uint8Array(await old.arrayBuffer())
      if (await verify(bytes)) return response(bytes)
      await cache?.delete(key)
    }
  } catch {}
  const report = (n: number) => {
    downloads.set(sha, n)
    self.postMessage({
      id: activeId,
      download: Math.round(([...downloads.values()].reduce((a, b) => a + b, 0) / 1048576) * 10) / 10,
    })
  }
  // A failed transfer retries only its current piece. Hosts that ignore Range may send the full file.
  const stride = (resumable ? 1 : 4) * 1024 * 1024
  const prefix = key + '/part/'
  // Only public model ranges enter this cache. Every byte is covered by
  // the whole-file integrity check below, including bytes from older visits.
  const discardParts = async () => {
    if (!resumable || !cache) return
    try {
      for (const req of await cache.keys())
        if (req.url.startsWith(prefix)) await cache.delete(req)
    } catch {}
  }
  let bytes: Uint8Array<ArrayBuffer> | undefined
  let offset = 0
  while (!bytes || offset < bytes.length) {
    const end = Math.min(offset + stride, bytes?.length ?? Infinity) - 1
    const partKey = prefix + offset
    if (resumable && cache) {
      try {
        const part = await cache.match(partKey)
        if (part) {
          const range = assetRange(part.headers.get('X-Range'), offset, end, bytes?.length)
          const piece = new Uint8Array(await part.arrayBuffer())
          if (piece.length === range.length) {
            bytes ??= new Uint8Array(range.total)
            bytes.set(piece, offset)
            offset += piece.length
            report(offset)
            continue
          }
        }
      } catch { /* Ignore malformed or unavailable cache entries. */ }
    }
    for (let tries = 0; ; tries++) {
      // A slow connection can still be healthy. Time out on inactivity,
      // even when individual ranges take a long time.
      const controller = new AbortController()
      let timer: number
      const reset = () => {
        clearTimeout(timer)
        timer = self.setTimeout(() => controller.abort(), 65000)
      }
      reset()
      try {
        const res = await fetch(url, {
          credentials: 'omit',
          redirect: 'error',
          signal: controller.signal,
          headers: { Range: 'bytes=' + offset + '-' + end },
        })
        if (res.status === 404) {
          missing()
          throw Error('missing')
        }
        if (res.status !== 200 && res.status !== 206) throw Error('Invalid asset range')
        const range = res.status === 206
          ? assetRange(res.headers.get('content-range'), offset, end, bytes?.length)
          : undefined
        if (!res.body) throw Error('Empty body')
        const reader = res.body.getReader()
        const parts: Uint8Array<ArrayBuffer>[] = []
        let length = 0, last = 0
        reset()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          length += value.length
          if (length > (range?.length ?? 100000000)) throw Error('Invalid asset length')
          parts.push(value)
          reset()
          if (length - last >= 65536) {
            report((range ? offset : 0) + length)
            last = length
          }
        }
        if (!length) throw Error('Empty asset')
        const piece = new Uint8Array(length)
        let at = 0
        for (const part of parts) {
          piece.set(part, at)
          at += part.length
        }
        if (!range) {
          bytes = piece
          offset = length
          report(offset)
          break
        }
        if (piece.length !== range.length) throw Error('Incomplete asset')
        if (resumable && cache) {
          try {
            await cache.put(partKey, new Response(piece, {
              headers: { 'X-Range': res.headers.get('content-range')! },
            }))
          } catch {}
        }
        bytes ??= new Uint8Array(range.total)
        bytes.set(piece, offset)
        offset += piece.length
        report(offset)
        break
      } catch (e) {
        controller.abort()
        if (issue === 'missing') throw e
        if (tries >= 2) {
          issue = 'download'
          throw e
        }
        await new Promise((done) => setTimeout(done, 700 * (tries + 1)))
      } finally {
        clearTimeout(timer!)
      }
    }
  }
  if (!(await verify(bytes))) {
    await discardParts()
    issue = 'integrity'
    throw Error('integrity')
  }
  try {
    await cache?.put(key, response(bytes))
    await discardParts()
  } catch {}
  return response(bytes)
}
