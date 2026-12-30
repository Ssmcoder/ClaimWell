// Isolate cross-origin access to this dedicated worker. It receives a URL
// only on explicit import. No health text, cookies, referrer or redirects.
self.onmessage = async ({ data }) => {
  try {
    const url = new URL(data)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) throw Error()
    const response = await fetch(url, {
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(35000),
    })
    if (!response.ok || !response.body) throw Error()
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
            : ''
    const limit = subtitle ? 512 * 1024 : 20 * 1024 * 1024
    if (!mime || type === 'text/html' || Number(response.headers.get('Content-Length')) > limit) throw Error()
    const reader = response.body.getReader(),
      chunks = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel()
        throw Error()
      }
      chunks.push(value)
    }
    if (!size) throw Error()
    self.postMessage(new File(chunks, subtitle ? 'captions.vtt' : 'clip', { type: mime }))
  } catch {
    self.postMessage(null)
  }
}
