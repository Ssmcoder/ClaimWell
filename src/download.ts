import { assetRange } from './assetRange'
// Only published model weights and the pinned inference runtime are cached. Text, files and inference results never enter this cache.
let activeId = 0
export function startDownloads(id: number) {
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
  const stride = 4 * 1024 * 1024
  let bytes: Uint8Array<ArrayBuffer> | undefined
  let offset = 0
  while (!bytes || offset < bytes.length) {
    const end = Math.min(offset + stride, bytes?.length ?? Infinity) - 1
    for (let tries = 0; ; tries++) {
      try {
        const res = await fetch(url, {
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(65000),
          headers: { Range: 'bytes=' + offset + '-' + end },
        })
        if (res.status === 404) {
          missing()
          throw Error('missing')
        }
        if (res.status === 200) {
          const full = new Uint8Array(await res.arrayBuffer())
          if (full.byteLength < 1 || full.byteLength > 100000000) throw Error('Invalid asset length')
          bytes = full
          offset = full.length
          report(offset)
          break
        }
        if (res.status !== 206) throw Error('Invalid asset range')
        const range = assetRange(res.headers.get('content-range'), offset, end, bytes?.length)
        const piece = new Uint8Array(await res.arrayBuffer())
        if (piece.length !== range.length) throw Error('Incomplete asset')
        bytes ??= new Uint8Array(range.total)
        bytes.set(piece, offset)
        offset += piece.length
        report(offset)
        break
      } catch (e) {
        if (issue === 'missing') throw e
        if (tries >= 2) {
          issue = 'download'
          throw e
        }
        await new Promise((done) => setTimeout(done, 700 * (tries + 1)))
      }
    }
  }
  if (!(await verify(bytes))) {
    issue = 'integrity'
    throw Error('integrity')
  }
  try {
    await cache?.put(key, response(bytes))
  } catch {}
  return response(bytes)
}
