import { useLayoutEffect, useRef, useState } from 'react'
import { Mic, Square, X } from 'lucide-react'
import { useLanguage } from './i18n'
import { langs, type Lang } from './shared'
import { deviceSpeech, findLocalSpeech } from './deviceSpeech'
import { listen, type Events, type VoiceIssue, type VoiceState } from './listen'

type Props = {
  lang: Lang
  text: string
  onRead: (value: string) => void
  onBusy: (busy: boolean) => void
  disabled: boolean
}

export function VoiceButton({ lang, text, onRead, onBusy, disabled }: Props) {
  const { tr, w } = useLanguage()
  const session = useRef<ReturnType<typeof listen> | null>(null)
  const [phase, setPhase] = useState<VoiceState>('idle')
  const [issue, message] = useState<VoiceIssue>('')
  const [progress, download] = useState<number | null>(null)
  const active = phase !== 'idle'
  const listening = phase === 'listening'
  const notes: Record<VoiceIssue, string> = {
    '': '',
    review: tr('Check the wording, especially numbers and medicine names.', 'शब्द जाँचें, खासकर संख्याएँ और दवाओं के नाम।', 'ଲେଖା ଯାଞ୍ଚ କରନ୍ତୁ, ବିଶେଷ କରି ସଂଖ୍ୟା ଓ ଔଷଧର ନାମ।'),
    permission: tr('Allow microphone access in your browser and try again.', 'ब्राउज़र में माइक्रोफ़ोन की अनुमति दें और फिर कोशिश करें।', 'ବ୍ରାଉଜରରେ ମାଇକ୍‌ ପାଇଁ ଅନୁମତି ଦେଇ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'),
    device: tr('Could not start the microphone. Check your device and try again.', 'माइक्रोफ़ोन चालू नहीं हुआ। डिवाइस जाँचकर फिर कोशिश करें।', 'ମାଇକ୍‌ ଚାଲିଲାନି। ଡିଭାଇସ୍ ଯାଞ୍ଚ କରି ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'),
    unsupported: tr('Voice typing is unavailable here. Use your keyboard or another browser.', 'यहाँ बोलकर लिखने की सुविधा उपलब्ध नहीं है। कीबोर्ड या दूसरा ब्राउज़र इस्तेमाल करें।', 'ଏଠାରେ କହି ଲେଖିବା ସୁବିଧା ନାହିଁ। କୀବୋର୍ଡ ବା ଅନ୍ୟ ବ୍ରାଉଜର ବ୍ୟବହାର କରନ୍ତୁ।'),
    quiet: tr('No speech detected. Try again closer to the microphone.', 'आवाज़ नहीं मिली। माइक्रोफ़ोन के पास बोलकर फिर कोशिश करें।', 'ସ୍ୱର ଶୁଣାଗଲାନି। ମାଇକ୍‌ ପାଖରେ କହି ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'),
    limit: tr('No room for the last phrase. Shorten the text and try again.', 'अंतिम वाक्य के लिए जगह नहीं है। पाठ छोटा करके फिर कोशिश करें।', 'ଶେଷ ବାକ୍ୟ ପାଇଁ ଜାଗା ନାହିଁ। ଲେଖା ଛୋଟ କରି ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'),
    missing: tr('Speech files unavailable. Reload and try again.', 'आवाज़ पहचानने की फ़ाइलें उपलब्ध नहीं हैं। पेज फिर खोलें।', 'ସ୍ୱର ଚିହ୍ନିବା ପାଇଁ ଫାଇଲ ମିଳିଲାନି। ପୃଷ୍ଠା ପୁଣି ଖୋଲନ୍ତୁ।'),
    timeout: tr('Voice typing timed out. Please try again.', 'समय समाप्त हो गया। फिर कोशिश करें।', 'ସମୟ ସରିଗଲା। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'),
    runtime: w('The local AI engine (ONNX/WebAssembly) could not start. Close other tabs or try another browser.'),
    download: w('The model download was incomplete. Check your connection and retry.'),
    integrity: w('The downloaded model failed verification and was blocked. Reload to try again.'),
  }
  useLayoutEffect(() => {
    void findLocalSpeech(lang)
    const cancel = () => session.current?.cancel()
    const hide = () => { if (document.hidden) cancel() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel() }
    window.addEventListener('pagehide', cancel)
    document.addEventListener('visibilitychange', hide)
    document.addEventListener('keydown', key)
    return () => {
      cancel()
      window.removeEventListener('pagehide', cancel)
      document.removeEventListener('visibilitychange', hide)
      document.removeEventListener('keydown', key)
    }
  }, [lang])
  function toggle() {
    if (active) {
      if (listening) session.current?.stop()
      else session.current?.cancel()
      return
    }
    if (text.length >= 16000) return message('limit')
    window.speechSynthesis?.cancel()
    message('')
    download(null)
    onBusy(true)
    const handlers: Events = {
      phase: setPhase,
      progress: download,
      text: onRead,
      done(result) {
        session.current = null
        download(null)
        message(result)
        setPhase('idle')
        onBusy(false)
      },
    }
    session.current = deviceSpeech(lang, text, handlers) ?? listen(lang, text, handlers)
  }
  const label = !active ? tr('Speak', 'बोलें', 'କୁହନ୍ତୁ') : listening ? tr('Stop', 'रोकें', 'ବନ୍ଦ କରନ୍ତୁ') : w('Cancel')
  const status = phase === 'starting' ? tr('Starting microphone…', 'माइक्रोफ़ोन चालू हो रहा है…', 'ମାଇକ୍‌ ଚାଲୁ ହେଉଛି…')
    : listening ? tr('Listening… Pause to see your words.', 'सुन रहे हैं… शब्द देखने के लिए थोड़ा रुकें।', 'ଶୁଣୁଛି… ଲେଖା ଦେଖିବାକୁ ଟିକେ ରୁହନ୍ତୁ।')
    : phase === 'finishing' ? tr('Converting speech to text…', 'आवाज़ को पाठ में बदल रहे हैं…', 'କଥାକୁ ଲେଖାରେ ବଦଳାଯାଉଛି…')
    : issue === 'review' && !text ? '' : notes[issue]
  const title = tr('Voice typing on this device', 'इसी डिवाइस पर बोलकर लिखें', 'ଏହି ଡିଭାଇସରେ କହି ଲେଖନ୍ତୁ') + ' · ' + langs[lang]
  return (
    <>
      <button type="button" className="dictate" onClick={toggle} disabled={disabled}
        aria-label={label + ' · ' + title} aria-pressed={active} title={title}>
        {listening ? <Square fill="currentColor" /> : active ? <X /> : <Mic />}
        {label}
      </button>
      <small className={'voiceStatus' + (issue && issue !== 'review' ? ' problem' : '')} role="status">
        {status}
        {progress !== null && ' · ' + tr('Preparing voice typing', 'आवाज़ की तैयारी', 'ସ୍ୱର ଚିହ୍ନିବା ପାଇଁ ପ୍ରସ୍ତୁତି') + ' ' + progress + ' MB'}
      </small>
    </>
  )
}
