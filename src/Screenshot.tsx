import { useState, useRef, useEffect } from 'react'
import { UploadCloud, RotateCw, ScanText, LoaderCircle, Trash2 } from 'lucide-react'
import { request } from './analysis'
import { resizedImage } from './imageInput'
import { desk } from './shared'
import { words } from './i18n'
import type { Lang } from './shared'

type Props = {
  disabled: boolean
  onExtract: (data: { claims?: string[]; emergency?: boolean }) => void
  lang: Lang
  onRead: (s: string) => void
  onBusy: (b: boolean) => void
  shared?: File
  onSharedUsed?: () => void
}
export function Screenshot({ lang, onRead, shared, onSharedUsed, onBusy, onExtract, disabled }: Props) {
  const w = words(lang)
  const selection = useRef(0)
  const [address, link] = useState('')
  useEffect(() => {
    if (shared) {
      select(shared)
      onSharedUsed?.()
    }
  }, [shared])
  const [file, set] = useState<File>(),
    [preview, url] = useState(''),
    [error, fail] = useState(''),
    [busy, setBusy] = useState(''),
    [rot, turn] = useState(0),
    [boxes, mask] = useState<number[][]>([]),
    [crop, clip] = useState<number[]>(),
    [tool, toolSet] = useState('Hide')
  const board = useRef<HTMLCanvasElement>(null),
    start = useRef<number[]>([]),
    controller = useRef(new AbortController()),
    ocr = useRef<any>(null)
  useEffect(() => {
    onBusy(!!busy)
    return () => onBusy(false)
  }, [busy, onBusy])
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )
  useEffect(
    () => () => {
      selection.current++
      controller.current.abort()
      ocr.current?.terminate()
    },
    [],
  )
  function cancel() {
    controller.current.abort()
    ocr.current?.terminate()
    ocr.current = null
    setBusy('')
  }
  function clear() {
    selection.current++
    cancel()
    fail('')
    url('')
    set(undefined)
    mask([])
    clip(undefined)
    turn(0)
    onRead('')
  }
  async function select(f: File, loaded = false) {
    if (!f || disabled) return
    if (!loaded) clear()
    const token = selection.current
    if (f.size > 1024 * 1024 * 8 || f.size < 12) {
      fail('Use a file within the size limit.')
      return
    }
    let bytes = new Uint8Array(await f.slice(0, 36).arrayBuffer()),
      head = Array.from(bytes, (b) => String.fromCharCode(b)).join('')
    const kind = head.startsWith('\x89PNG\r\n\x1a\n')
      ? 'png'
      : head.startsWith('\xff\xd8\xff')
        ? 'jpeg'
        : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP'
          ? 'webp'
          : ''
    if (!kind || f.type !== 'image/' + kind) {
      fail('Select a valid PNG, JPEG or WebP screenshot.')
      return
    }
    if (kind !== 'jpeg' && /acTL|ANIM/.test(new TextDecoder('latin1').decode(await f.arrayBuffer()))) {
      fail('Animated images are not supported.')
      return
    }
    try {
      const b = await createImageBitmap(f)
      const ok = b.width * b.height <= 16000000
      b.close()
      if (!ok) throw Error()
    } catch {
      fail('Invalid image or over 16 megapixels.')
      return
    }
    if (token !== selection.current) return
    set(f)
    const address = URL.createObjectURL(f)
    url(address)
  }
  useEffect(() => {
    if (!preview) return
    let img = new Image()
    img.onload = () => {
      let c = board.current
      if (!c) return
      const swapped = rot % 180 !== 0
      c.width = swapped ? img.height : img.width
      c.height = swapped ? img.width : img.height
      const x = c.getContext('2d')!
      x.save()
      x.translate(c.width / 2, c.height / 2)
      x.rotate((rot * Math.PI) / 180)
      x.drawImage(img, -img.width / 2, -img.height / 2)
      x.restore()
      x.fillStyle = '#132526'
      boxes.forEach(([a, b, w, h]) => x.fillRect(a, b, w, h))
      if (crop) {
        x.strokeStyle = '#00806a'
        x.lineWidth = Math.max(2, c.width / 250)
        x.strokeRect(crop[0], crop[1], crop[2], crop[3])
      }
    }
    img.src = preview
    return () => {
      img.onload = null
    }
  }, [preview, rot, boxes, crop])
  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget,
      b = c.getBoundingClientRect()
    return [
      Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * c.width,
      Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)) * c.height,
    ]
  }
  async function fromLink() {
    clear()
    const ctrl = (controller.current = new AbortController())
    setBusy('Loading screenshot…')
    try {
      const data = await request('media', { screenshot: address.trim() }, ctrl.signal)
      if (ctrl.signal.aborted) return
      const bytes = Uint8Array.from(atob(data.image), (ch) => ch.charCodeAt(0))
      await select(new File([bytes], 'screenshot', { type: data.mime }), true)
    } catch {
      if (!ctrl.signal.aborted) fail('Screenshot unavailable. Upload the image or paste its text.')
    } finally {
      if (!ctrl.signal.aborted) setBusy('')
    }
  }
  async function readAI() {
    if (
      !file ||
      disabled ||
      !window.confirm(
        w(
          'Send the visible screenshot to Google Gemini? Hide all names, IDs and private details first. On the free tier Google may use the image, text and responses to improve its products.',
        ),
      )
    )
      return
    const ctrl = (controller.current = new AbortController())
    fail('')
    setBusy('Finding health claims…')
    try {
      const image = await resizedImage(file, rot, boxes, crop)
      if (ctrl.signal.aborted) return
      const data = await request('media', { image }, ctrl.signal)
      if (!ctrl.signal.aborted) onExtract(data)
    } catch {
      if (!ctrl.signal.aborted) fail('Analysis unavailable, try again')
    } finally {
      if (!ctrl.signal.aborted) setBusy('')
    }
  }
  async function read() {
    if (!file || !board.current) return
    const ctrl = new AbortController()
    controller.current = ctrl
    fail('')
    try {
      setBusy('Reading image locally…')
      const { createWorker } = await import('tesseract.js')
      const base = location.origin + '/ocr'
      const worker = await createWorker(lang === 'or' ? 'ori+eng' : lang === 'hi' ? 'hin+eng' : 'eng', 1, {
        workerPath: base + '/worker.min.js',
        langPath: base,
        corePath: base,
        workerBlobURL: false,
        cacheMethod: 'none',
      })
      if (ctrl.signal.aborted) {
        worker.terminate()
        return
      }
      ocr.current = worker
      const rectangle = crop
        ? {
            left: Math.floor(crop[0]),
            top: Math.floor(crop[1]),
            width: Math.floor(crop[2]),
            height: Math.floor(crop[3]),
          }
        : undefined
      const out = await worker.recognize(board.current, rectangle ? { rectangle } : {})
      const text = out.data.text
      await worker.terminate()
      if (ctrl.signal.aborted) return
      ocr.current = null
      if (!text.trim() || text.length > 16000) {
        fail('No usable text. Try a smaller passage.')
        return
      }
      onRead(text.trim())
    } catch {
      if (ctrl.signal.aborted) return
      ocr.current?.terminate()
      ocr.current = null
      fail('Could not read this file locally. Paste the wording instead.')
    } finally {
      if (!ctrl.signal.aborted) setBusy('')
    }
  }
  return (
    <div className="media">
      {!file ? (
        <>
          <div className="url">
            <label htmlFor="screenshot-link">{w('Screenshot link')}</label>
            <div className="row">
              <input
                id="screenshot-link"
                type="url"
                maxLength={4096}
                placeholder="https://…/image.png"
                disabled={!!busy || disabled}
                value={address}
                onChange={(e) => link(e.target.value)}
              />
              {busy ? (
                <button onClick={cancel}>
                  <LoaderCircle className="spin" />
                  {w('Cancel')}
                </button>
              ) : (
                <button className="soft" disabled={disabled || !address.trim()} onClick={fromLink}>
                  {w('Load image')}
                </button>
              )}
            </div>
            <small>
              {w(
                'Direct public HTTPS links to PNG, JPEG or WebP only, up to 3 MB. Login pages and social-media posts will not work.',
              )}
            </small>
          </div>
          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              select(e.dataTransfer.files[0])
            }}
          >
            <UploadCloud />
            <strong>{w('Choose or drop a screenshot')}</strong>
            <small>{w('PNG, JPEG or WebP · 8 MB maximum · Text only, no medical scans')}</small>
            <input
              className="sr"
              disabled={disabled || !!busy}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => select(e.target.files![0])}
            />
          </label>
        </>
      ) : (
        <>
          <div className="between">
            <b>{w('Drag over a region to hide it or choose a crop.')}</b>
            <button onClick={clear}>
              <Trash2 /> {w('Remove')}
            </button>
          </div>
          <canvas
            ref={board}
            onPointerDown={(e) => {
              start.current = pos(e)
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerUp={(e) => {
              const [x, y] = start.current,
                [a, b] = pos(e),
                rect = [Math.min(a, x), Math.min(b, y), Math.abs(a - x), Math.abs(b - y)]
              if (rect[2] > 5 && rect[3] > 5) tool === 'Hide' ? mask([...boxes, rect]) : clip(rect)
            }}
          />
          <div className="row">
            {['Hide', 'Crop'].map((k) => (
              <button key={k} aria-pressed={k === tool} onClick={() => toolSet(k)}>
                {w(k)}
              </button>
            ))}
            <button
              onClick={() => {
                clip(undefined)
                mask([])
              }}
            >
              {w('Reset')}
            </button>
            <button disabled={boxes.length > 0 || !!crop} onClick={() => turn(rot + 90)}>
              <RotateCw />
              {w('Rotate')}
            </button>
          </div>
          {busy ? (
            <button onClick={cancel}>
              <LoaderCircle className="spin" />
              {w(busy)} {w('Cancel')}
            </button>
          ) : (
            <div className="row">
              <button className="soft" disabled={disabled} onClick={read}>
                <ScanText />
                {w('Read screenshot')}
              </button>
              {!desk && (
                <button className="soft" disabled={disabled} onClick={readAI}>
                  {w('Read with AI')}
                </button>
              )}
            </div>
          )}
        </>
      )}
      <small>
        {w(
          'Read screenshot uses local OCR. Read with AI sends the cropped, masked image to Google Gemini after confirmation. Check numbers and negations.',
        )}
      </small>
      {error && (
        <p className="error" role="alert">
          {w(error)}
        </p>
      )}
    </div>
  )
}
