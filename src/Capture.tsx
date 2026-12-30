import { useEffect, useRef, useState } from 'react'
import { Mic, Video, Square, ScreenShare, Link2, ExternalLink, FileText } from 'lucide-react'
import { useLanguage } from './i18n'
import { captions, publicLink, playerPage } from './transcript'

type Mode = 'camera' | 'mic' | 'tab'
type Props = {
  video: boolean
  receive: (file: File) => void
  onText: (value: string) => void
  lock: (busy: boolean) => void
}

export function Capture({ video, receive, onText, lock }: Props) {
  const { tr } = useLanguage()
  const [active, setActive] = useState<Mode | 'link' | ''>(''),
    [started, start] = useState(false)
  const [seconds, tick] = useState(0),
    [error, fail] = useState(''),
    [address, edit] = useState(''),
    [done, ready] = useState(false)
  const preview = useRef<HTMLVideoElement>(null)
  const job = useRef<{ cancel: () => void; stop?: () => void } | undefined>(undefined)
  const link = publicLink(address),
    player = playerPage(link)
  const tabOK = !!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== 'undefined'
  const captureOK = !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
  const linkError = tr(
    'This link could not be read. Try a public MP4, WebM, VTT or SRT link, or share tab audio.',
    'लिंक नहीं पढ़ सके। सार्वजनिक MP4, WebM, VTT या SRT लिंक या टैब का ऑडियो आज़माएँ।',
    'ଲିଙ୍କ ପଢ଼ି ହେଲାନି। ସାର୍ବଜନୀନ MP4, WebM, VTT ବା SRT ଲିଙ୍କ କିମ୍ବା ଟ୍ୟାବ ଅଡିଓ ଦିଅନ୍ତୁ।',
  )
  const invalid = tr(
    'Use a public HTTPS link without login details.',
    'बिना लॉगिन विवरण का सार्वजनिक HTTPS लिंक दें।',
    'ଲଗଇନ ତଥ୍ୟ ବିନା ସାର୍ବଜନୀନ HTTPS ଲିଙ୍କ ଦିଅନ୍ତୁ।',
  )
  const subtitleError = tr(
    'Use VTT or SRT captions up to 512 KB and 16,000 characters.',
    '512 KB और 16,000 अक्षरों तक के VTT या SRT उपशीर्षक दें।',
    '୫୧୨ KB ଓ ୧୬,୦୦୦ ଅକ୍ଷର ପର୍ଯ୍ୟନ୍ତ VTT ବା SRT ଉପଶୀର୍ଷକ ଦିଅନ୍ତୁ।',
  )
  useEffect(
    () => () => {
      job.current?.cancel()
    },
    [],
  )
  function reset() {
    job.current = undefined
    setActive('')
    start(false)
    lock(false)
    tick(0)
  }
  function discard() {
    job.current?.cancel()
    reset()
  }
  async function record(mode: Mode) {
    if (job.current) return
    setActive(mode)
    lock(true)
    fail('')
    ready(false)
    let stream: MediaStream | undefined,
      recorder: MediaRecorder | undefined,
      timer = 0,
      flush = 0,
      stopping = false,
      cancelled = false
    const release = () => {
      clearInterval(timer)
      clearTimeout(flush)
      stream?.getTracks().forEach((t) => t.stop())
      if (preview.current && preview.current.srcObject === stream) preview.current.srcObject = null
    }
    const cancel = () => {
      cancelled = true
      try {
        if (recorder && recorder.state !== 'inactive') recorder.stop()
      } catch {
        /* the device may already be disconnected */
      }
      release()
    }
    const stop = () => {
      if (cancelled || stopping || !recorder) return
      stopping = true
      clearInterval(timer)
      // Normal stop waits for dataavailable and onstop. If the browser loses
      // the device without sending onstop, never leave it open indefinitely.
      const failed = () => {
        if (cancelled) return
        cancel()
        reset()
        fail(
          tr(
            'Recording could not finish. Try again.',
            'रिकॉर्डिंग पूरी नहीं हुई। फिर कोशिश करें।',
            'ରେକର୍ଡିଂ ସମ୍ପୂର୍ଣ୍ଣ ହେଲାନି। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
          ),
        )
      }
      flush = window.setTimeout(failed, 10000)
      try {
        if (recorder.state !== 'inactive') recorder.stop()
      } catch {
        failed()
      }
    }
    job.current = { cancel, stop }
    try {
      stream =
        mode === 'tab'
          ? await navigator.mediaDevices.getDisplayMedia({
              audio: true,
              video: { displaySurface: 'browser' },
            })
          : await navigator.mediaDevices.getUserMedia({
              audio: true,
              video:
                mode === 'camera'
                  ? { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 15 } }
                  : false,
            })
      if (cancelled) {
        release()
        return
      }
      if (!stream.getAudioTracks().length) throw Error()
      if (mode === 'tab') {
        const track = stream.getVideoTracks()[0]
        const surface = track?.getSettings?.().displaySurface
        if (surface && surface !== 'browser') throw Error()
        // Browsers require requesting video. Never keep or encode screen pixels.
        stream.getVideoTracks().forEach((t) => t.stop())
      }
      const withVideo = mode === 'camera'
      if (withVideo && preview.current) preview.current.srcObject = stream
      const input = withVideo ? stream : new MediaStream(stream.getAudioTracks())
      const mimeType = (
        withVideo
          ? ['video/webm;codecs=vp8,opus', 'video/mp4']
          : ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
      ).find((t) => MediaRecorder.isTypeSupported?.(t))
      const r = (recorder = new MediaRecorder(input, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 64000,
        ...(withVideo ? { videoBitsPerSecond: 550000 } : {}),
      }))
      let bytes = 0
      const parts: Blob[] = []
      const reject = () => {
        if (cancelled) return
        cancel()
        reset()
        fail(
          tr(
            'Recording failed or reached 20 MB. Try a shorter clip.',
            'रिकॉर्डिंग विफल हुई या 20 MB तक पहुँच गई। छोटी क्लिप आज़माएँ।',
            'ରେକର୍ଡିଂ ବିଫଳ ବା ୨୦ MB ହୋଇଗଲା। ଛୋଟ କ୍ଲିପ ଦିଅନ୍ତୁ।',
          ),
        )
      }
      r.ondataavailable = (e) => {
        if (cancelled) return
        bytes += e.data.size
        if (bytes > 20 * 1024 * 1024) return reject()
        if (e.data.size) parts.push(e.data)
      }
      r.onerror = reject
      r.onstop = () => {
        if (cancelled) return
        if (!bytes) return reject()
        release()
        reset()
        receive(
          new File(parts, 'recording', {
            type: parts[0].type || r.mimeType || (withVideo ? 'video/webm' : 'audio/webm'),
          }),
        )
      }
      input.getTracks().forEach((t) => t.addEventListener('ended', stop, { once: true }))
      r.start(500)
      const began = performance.now()
      start(true)
      timer = window.setInterval(() => {
        const elapsed = Math.floor((performance.now() - began) / 1000)
        tick(elapsed)
        if (elapsed >= 119) stop()
      }, 250)
    } catch {
      if (cancelled) return
      cancel()
      reset()
      fail(
        mode === 'tab'
          ? tr(
              'Select a browser tab and allow tab audio.',
              'ब्राउज़र टैब चुनें और टैब ऑडियो की अनुमति दें।',
              'ବ୍ରାଉଜର ଟ୍ୟାବ ବାଛି ଟ୍ୟାବ ଅଡିଓ ଅନୁମତି ଦିଅନ୍ତୁ।',
            )
          : tr(
              'Check device permissions or choose a file.',
              'डिवाइस की अनुमति जाँचें या फ़ाइल चुनें।',
              'ଡିଭାଇସ ଅନୁମତି ଯାଞ୍ଚ କରନ୍ତୁ ବା ଫାଇଲ ବାଛନ୍ତୁ।',
            ),
      )
    }
  }
  async function importClip(file?: File) {
    if (job.current || (!file && !link)) return
    let worker: Worker | undefined,
      cancelled = false,
      timeout = 0
    const clean = () => {
      clearTimeout(timeout)
      worker?.terminate()
    }
    job.current = {
      cancel: () => {
        cancelled = true
        clean()
      },
    }
    setActive('link')
    lock(true)
    fail('')
    ready(false)
    let subtitle = !!file
    try {
      const clip =
        file ||
        (await new Promise<File>((resolve, reject) => {
          worker = new Worker('/media-fetch.js')
          timeout = window.setTimeout(() => reject(Error('timeout')), 40000)
          worker.onmessage = (e) => {
            if (e.data instanceof File) resolve(e.data)
            else
              reject(
                Error(
                  e.data?.error === 'http'
                    ? 'http ' + Number(e.data.status)
                    : typeof e.data?.error === 'string'
                      ? e.data.error
                      : 'cors',
                ),
              )
          }
          worker.onerror = () => reject(Error('worker'))
          worker.postMessage(link)
        }))
      if (cancelled) return
      if (file || clip.type === 'text/vtt') {
        subtitle = true
        if (clip.size > 524288) throw Error()
        const text = captions(await clip.text())
        if (!cancelled) {
          onText(text)
          ready(true)
        }
      } else receive(clip)
    } catch (e: any) {
      if (!cancelled) {
        const code = e?.message || ''
        if (subtitle) fail(subtitleError)
        else if (code === 'size')
          fail(
            tr(
              'This file is larger than the limit (20 MB for media, 512 KB for captions).',
              'यह फ़ाइल सीमा से बड़ी है (मीडिया 20 MB, उपशीर्षक 512 KB)।',
              'ଏହି ଫାଇଲ ସୀମାରୁ ବଡ଼ (ମିଡିଆ 20 MB, ଉପଶୀର୍ଷକ 512 KB)।',
            ),
          )
        else if (code === 'timeout')
          fail(
            tr(
              'The link took too long to respond. Try a smaller clip or upload the file.',
              'लिंक से जवाब में अधिक समय लगा। छोटी क्लिप या फ़ाइल अपलोड करें।',
              'ଲିଙ୍କ ଉତ୍ତର ଦେବାକୁ ବେଶି ସମୟ ନେଲା। ଛୋଟ କ୍ଲିପ ବା ଫାଇଲ ଅପଲୋଡ କରନ୍ତୁ।',
            ),
          )
        else if (code === 'mime')
          fail(
            tr(
              'This link did not return a supported MP4, WebM, VTT or SRT file.',
              'इस लिंक से समर्थित MP4, WebM, VTT या SRT फ़ाइल नहीं मिली।',
              'ଏହି ଲିଙ୍କରୁ ସମର୍ଥିତ MP4, WebM, VTT ବା SRT ଫାଇଲ ମିଳିଲା ନାହିଁ।',
            ),
          )
        else if (code === 'redirect')
          fail(
            tr(
              'This link redirects. Paste the final public file link or choose a file.',
              'लिंक दूसरी जगह भेजता है। अंतिम सार्वजनिक लिंक दें या फ़ाइल चुनें।',
              'ଲିଙ୍କ ଅନ୍ୟ ଠିକଣାକୁ ପଠାଉଛି। ଅନ୍ତିମ ସାର୍ବଜନୀନ ଲିଙ୍କ ବା ଫାଇଲ ଦିଅନ୍ତୁ।',
            ),
          )
        else if (code === 'cors')
          fail(
            tr(
              'Network error or browser access blocked by the host (CORS). Choose a file or share tab audio.',
              'नेटवर्क समस्या है या होस्ट ने ब्राउज़र को रोका (CORS)। फ़ाइल चुनें या टैब का ऑडियो दें।',
              'ନେଟୱର୍କ ସମସ୍ୟା ବା ହୋଷ୍ଟ ଅନୁମତି ଦେଇନି (CORS)। ଫାଇଲ ବା ଟ୍ୟାବ ଅଡିଓ ଦିଅନ୍ତୁ।',
            ),
          )
        else if (/^http \d{3}$/.test(code))
          fail(
            tr('The host could not serve the file.', 'होस्ट फ़ाइल नहीं दे सका।', 'ହୋଷ୍ଟ ଫାଇଲ ଦେଇ ପାରିଲାନି।') +
              ' HTTP ' +
              code.slice(-3),
          )
        else if (code === 'empty') fail(tr('The file is empty.', 'फ़ाइल खाली है।', 'ଫାଇଲ ଖାଲି ଅଛି।'))
        else if (code === 'worker')
          fail(
            tr(
              'Link reader unavailable. Reload the app.',
              'लिंक रीडर उपलब्ध नहीं है। ऐप फिर खोलें।',
              'ଲିଙ୍କ ରିଡର ଉପଲବ୍ଧ ନାହିଁ। ଆପ୍ ପୁଣି ଖୋଲନ୍ତୁ।',
            ),
          )
        else fail(linkError)
      }
    } finally {
      clean()
      if (!cancelled) reset()
    }
  }
  const RecordIcon = video ? Video : Mic
  const button = captureOK && (
    <button className="soft record" onClick={() => record(video ? 'camera' : 'mic')}>
      <RecordIcon />
      {video
        ? tr('Record video', 'वीडियो रिकॉर्ड करें', 'ଭିଡିଓ ରେକର୍ଡ କରନ୍ତୁ')
        : tr('Record audio', 'ऑडियो रिकॉर्ड करें', 'ଅଡିଓ ରେକର୍ଡ କରନ୍ତୁ')}
    </button>
  )
  return (
    <div className="capture">
      {active ? (
        <div className="recording">
          {active === 'camera' && <video ref={preview} autoPlay muted playsInline />}
          <div className="row">
            {started ? (
              <>
                <strong className="timer">
                  ● {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
                </strong>
                <button className="soft finish" onClick={() => job.current?.stop?.()}>
                  <Square />
                  {tr('Stop & transcribe', 'रोकें और टेक्स्ट बनाएँ', 'ରୋକି ଲେଖା କରନ୍ତୁ')}
                </button>
              </>
            ) : (
              <span role="status">
                {active === 'link'
                  ? tr('Reading link…', 'लिंक पढ़ रहे हैं…', 'ଲିଙ୍କ ପଢ଼ୁଛୁ…')
                  : tr('Waiting for permission…', 'अनुमति का इंतज़ार…', 'ଅନୁମତି ଅପେକ୍ଷାରେ…')}
              </span>
            )}
            <button className="discard" onClick={discard}>
              {tr('Cancel', 'रद्द करें', 'ବାତିଲ')}
            </button>
          </div>
        </div>
      ) : (
        <>
          {video && (
            <div className="importBox">
              <label htmlFor="clipUrl">
                <Link2 />
                {tr('Video or caption link', 'वीडियो या उपशीर्षक लिंक', 'ଭିଡିଓ ବା ଉପଶୀର୍ଷକ ଲିଙ୍କ')}
              </label>
              <div className="row">
                <input
                  id="clipUrl"
                  type="url"
                  autoComplete="off"
                  spellCheck="false"
                  placeholder="https://…"
                  maxLength={2048}
                  value={address}
                  onChange={(e) => {
                    edit(e.target.value)
                    fail('')
                    ready(false)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !player) void importClip()
                  }}
                />
                {player ? (
                  <a className="pubLink" href={link} target="_blank" rel="noopener noreferrer">
                    {tr('Open video', 'वीडियो खोलें', 'ଭିଡିଓ ଖୋଲନ୍ତୁ')} <ExternalLink />
                  </a>
                ) : (
                  <button className="soft importClip" disabled={!link} onClick={() => importClip()}>
                    {tr('Get transcript', 'टेक्स्ट निकालें', 'ଲେଖା ବାହାର କରନ୍ତୁ')}
                  </button>
                )}
              </div>
              {address && !link && <small role="alert">{invalid}</small>}
              {!player && (
                <small>
                  {tr(
                    'Direct MP4, WebM, VTT or SRT. Import contacts the public host, which must allow browser access.',
                    'सीधा MP4, WebM, VTT या SRT लिंक दें। ब्राउज़र होस्ट से जुड़ेगा और उसकी अनुमति ज़रूरी है।',
                    'ସିଧା MP4, WebM, VTT ବା SRT ଲିଙ୍କ। ବ୍ରାଉଜର ହୋଷ୍ଟ ସହ ଯୋଗାଯୋଗ କରିବ ଓ ତାହାର ଅନୁମତି ଦରକାର।',
                  )}
                </small>
              )}
              {(player || error) && (
                <>
                  {link && !player && (
                    <a className="pubLink" href={link} target="_blank" rel="noopener noreferrer">
                      {tr('Open video', 'वीडियो खोलें', 'ଭିଡିଓ ଖୋଲନ୍ତୁ')} <ExternalLink />
                    </a>
                  )}
                  <p>
                    {tabOK
                      ? tr(
                          'Open the video in another tab. Choose that tab with audio sharing on, then play the spoken part. Only sound is recorded.',
                          'वीडियो दूसरे टैब में खोलें। ऑडियो शेयर करने के साथ वह टैब चुनें, फिर भाषण चलाएँ। केवल आवाज़ रिकॉर्ड होगी।',
                          'ଅନ୍ୟ ଟ୍ୟାବରେ ଭିଡିଓ ଖୋଲନ୍ତୁ। ଅଡିଓ ସହ ସେହି ଟ୍ୟାବ ବାଛି କଥା ଥିବା ଅଂଶ ଚଲାନ୍ତୁ। କେବଳ ଶବ୍ଦ ରେକର୍ଡ ହେବ।',
                        )
                      : tr(
                          'Upload captions or paste the transcript below.',
                          'उपशीर्षक चुनें या नीचे टेक्स्ट डालें।',
                          'ଉପଶୀର୍ଷକ ବାଛନ୍ତୁ ବା ତଳେ ଲେଖା ଦିଅନ୍ତୁ।',
                        )}
                  </p>
                  {tabOK && (
                    <button className="soft tabAudio" onClick={() => record('tab')}>
                      <ScreenShare />
                      {tr('Capture tab audio', 'टैब का ऑडियो लें', 'ଟ୍ୟାବର ଅଡିଓ ନିଅନ୍ତୁ')}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          <div className="row captureActions">
            {button}
            {video && (
              <label className="captionPick">
                <FileText />
                {tr('Use captions', 'उपशीर्षक चुनें', 'ଉପଶୀର୍ଷକ ବାଛନ୍ତୁ')}
                <input
                  type="file"
                  className="sr"
                  accept=".srt,.vtt"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) void importClip(f)
                    e.target.value = ''
                  }}
                />
              </label>
            )}
          </div>
          {done && (
            <small role="status">
              {tr(
                'Captions loaded. Review the text below.',
                'उपशीर्षक आ गए। नीचे टेक्स्ट जाँचें।',
                'ଉପଶୀର୍ଷକ ଆସିଛି। ତଳେ ଲେଖା ଯାଞ୍ଚ କରନ୍ତୁ।',
              )}
            </small>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  )
}
