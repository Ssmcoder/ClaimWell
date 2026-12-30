// A caller may leave immediately. The queue stays occupied until the worker
// acknowledges its request so the next operation can reuse the loaded models.
let worker: Worker | undefined,
  idle: number | undefined,
  sequence = 0
let queue = Promise.resolve()
function release() {
  window.clearTimeout(idle)
  worker?.terminate()
  worker = undefined
}
export function compute(
  data: object,
  signal: AbortSignal,
  progress?: (n: number) => void,
  transfer: Transferable[] = [],
): Promise<any> {
  return new Promise((resolve, reject) => {
    const cancel = () => reject(Error('Cancelled'))
    if (signal.aborted) return cancel()
    signal.addEventListener('abort', cancel, { once: true })
    const run = () =>
      new Promise<void>((done) => {
        const id = ++sequence
        if (signal.aborted) {
          done()
          return
        }
        window.clearTimeout(idle)
        let timeout: number
        const finish = (error?: string, value?: unknown, fatal = false) => {
          window.clearTimeout(timeout)
          signal.removeEventListener('abort', cancel)
          if (worker) worker.onerror = worker.onmessage = worker.onmessageerror = null
          if (fatal) release()
          else idle = window.setTimeout(release, 180000)
          if (!signal.aborted) {
            if (error) reject(Error(error))
            else resolve(value)
          }
          done()
        }
        try {
          worker ??= new Worker(new URL('./local.worker.ts', import.meta.url), { type: 'module' })
          timeout = window.setTimeout(() => finish('timeout', undefined, true), 480000)
          worker.onmessage = (event) => {
            if (event.data.id !== id) return
            if (typeof event.data.download === 'number') {
              if (!signal.aborted) progress?.(event.data.download)
              return
            }
            finish(event.data.error, event.data, event.data.error === 'runtime')
          }
          worker.onerror = worker.onmessageerror = () => finish('worker', undefined, true)
          worker.postMessage({ ...data, id }, transfer)
        } catch {
          finish('worker', undefined, true)
        }
      })
    queue = queue.then(run, run)
  })
}
