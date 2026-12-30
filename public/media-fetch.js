// Isolate cross-origin access to this dedicated worker. It receives a URL
// only on explicit import. No health text, cookies, referrer or redirects.
self.onmessage = async ({ data }) => {
  try {
    const url = new URL(data)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) throw Error('invalid')
    let response
    try {
      response = await fetch(url, {
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(35000),
      })
    } catch (e) {
      throw Error(e?.name === 'TimeoutError' ? 'timeout' : 'cors')
    }
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400))
      throw Error('redirect')
    if (!response.ok) return self.postMessage({ error: 'http', status: response.status })
    if (!response.body) throw Error('empty')
    const type = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase()
    const ext = url.pathname.toLowerCase()
    const subtitle = /^text\/vtt$|^application\/x-subrip$/.test(type) || /\.(vtt|srt)$/.test(ext)
    const mime = subtitle
      ? 'text/vtt'
      : type.startsWith('video/') || type.startsWith('audio/')
        ? type
        : /\.(mp4|m4v|mov)$/.test(ext)
          ? 'video/mp4'
          : /\.webm$/.test(ext)
            ? 'video/webm'
            : /\.(?:wav|mp3|ogg|m4a|flac)$/.test(ext) || !type || type === 'application/octet-stream'
              ? 'application/octet-stream'
              : ''
    const limit = subtitle ? 512 * 1024 : 20 * 1024 * 1024
    if (!mime || type === 'text/html') throw Error('mime')
    if (Number(response.headers.get('Content-Length')) > limit) throw Error('size')
    const reader = response.body.getReader(),
      chunks = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel()
        throw Error('size')
      }
      chunks.push(value)
    }
    if (!size) throw Error('empty')
    self.postMessage(new File(chunks, subtitle ? 'captions.vtt' : 'clip', { type: mime }))
  } catch (e) {
    const known = ['size', 'empty', 'mime', 'invalid', 'redirect', 'timeout']
    self.postMessage({
      error: e?.name === 'TimeoutError' ? 'timeout' : known.includes(e?.message) ? e.message : 'cors',
    })
  }
}
