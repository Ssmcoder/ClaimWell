import { request } from './analysis'
import { Consent, Privacy } from './Consent'
import { poisonMention } from './safety'
import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Clipboard,
  Globe2,
  Settings2,
  MessageSquareText,
  Link2,
  Image,
  ShieldCheck,
  LockKeyhole,
  LoaderCircle,
  BookOpen,
  Trash2,
  Plus,
  Check,
  LifeBuoy,
  X,
  ShieldAlert,
  ArrowUpRight,
  Split,
  ChevronUp,
  Layers,
  FileCheck2,
} from 'lucide-react'
import {
  api,
  copy,
  langs,
  scrub,
  localLevel,
  type Lang,
  type Region,
  type Library,
  type Batch,
  type Entry,
} from './shared'
import { Screenshot } from './Screenshot'
import { VoiceButton } from './VoiceButton'
import { Safety, SourceNote, LibraryView, Method, Examples, Report } from './Evidence'
import { desk } from './shared'
import { Live } from './Live'
import { Resolution, exactNote } from './Resolution'
import { Locale, words, initial } from './i18n'
const Desk = desk ? React.lazy(() => import('./Staff').then((m) => ({ default: m.Staff }))) : null
import './style.css'
import './web.css'
const tabs = [MessageSquareText, Link2, Image]
const types = ['text', 'article', 'ocr']
const blank: Library = { entries: [], topics: {}, hosts: [], instant: '' }
const route = () => location.hash.slice(1) || 'check'
function App() {
  const [page, go] = useState(route),
    [lib, library] = useState<Library>(blank),
    [lang, language] = useState<Lang>(initial),
    [region, locate] = useState<Region>('unknown')
  const [mode, tab] = useState(0),
    [text, write] = useState(''),
    [url, link] = useState(''),
    [exclude, setExclude] = useState(''),
    [parts, edit] = useState<string[]>([]),
    [selected, select] = useState<number[]>([]),
    [batch, show] = useState<Batch>(),
    [level, risk] = useState('low'),
    [message, notify] = useState(''),
    [busy, wait] = useState(''),
    [error, fail] = useState(''),
    [service, offline] = useState(false),
    [consent, agree] = useState(false),
    [sent, send] = useState(false),
    [epoch, restart] = useState(0),
    [settings, display] = useState(''),
    [zoom, big] = useState(false),
    [contrast, dark] = useState(false),
    [lite, simple] = useState(false)
  const [saved, bookmarks] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.cwSaved || '[]').filter((x: unknown) => typeof x === 'string')
    } catch {
      return []
    }
  })
  const controller = useRef(new AbortController()),
    dialog = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLTextAreaElement>(null)
  const [processing, setProcessing] = useState(false)
  const [aiConsent, allowAI] = useState(false)
  const [shared, incoming] = useState<File>()
  const w = words(lang)
  const t = copy[lang],
    reviewing = parts.length > 0 && !batch,
    home = page === 'check',
    checking = home && !reviewing && !batch
  useEffect(() => {
    if (!page.startsWith('incoming-')) return
    const key = page.slice(9)
    const channel = new MessageChannel()
    let active = true
    const finish = (data?: { image?: File; url?: string; text?: string }) => {
      if (!active) return
      active = false
      clearTimeout(timeout)
      channel.port1.close()
      history.replaceState(null, '', '#check')
      go('check')
      if (!data) {
        fail('The share expired. Please paste the text.')
        return
      }
      if (data.image) {
        tab(2)
        incoming(data.image)
      } else if (data.url) {
        tab(1)
        link(data.url)
      } else write(scrub(data.text || ''))
      notify('Check the shared material and remove any personal details before continuing.')
    }
    const timeout = window.setTimeout(() => finish(), 15000)
    channel.port1.onmessage = ({ data }) => finish(data)
    channel.port1.onmessageerror = () => finish()
    void (async () => {
      try {
        if (!navigator.serviceWorker) return finish()
        const reg = await navigator.serviceWorker.ready
        if (!active) return
        const target = navigator.serviceWorker.controller || reg.active
        if (!target) return finish()
        target.postMessage({ key }, [channel.port2])
      } catch {
        finish()
      }
    })()
    return () => {
      active = false
      clearTimeout(timeout)
      channel.port1.close()
    }
  }, [page])
  async function reload() {
    try {
      library(await api('library'))
      offline(false)
    } catch {
      offline(true)
      library(blank)
    }
  }
  useEffect(() => {
    reload()
    window.speechSynthesis?.getVoices()
    const change = () => {
      go(route())
      window.scrollTo(0, 0)
      fail('')
      reload()
      window.speechSynthesis?.cancel()
    }
    let lastFocus = 0
    const onFocus = () => {
      if (!desk) return
      const now = Date.now()
      if (now - lastFocus < 30000) return
      lastFocus = now
      void reload()
    }
    window.addEventListener('hashchange', change)
    window.addEventListener('focus', onFocus)
    const timer = setInterval(() => {
      if (desk && !document.hidden) reload()
    }, 60000)
    if ('serviceWorker' in navigator && import.meta.env.PROD)
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    return () => {
      clearInterval(timer)
      window.removeEventListener('hashchange', change)
      window.removeEventListener('focus', onFocus)
    }
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = 'ClaimWell — ' + w('Health Claim Checker')
    try {
      localStorage.cwLang = lang
    } catch {}
    window.speechSynthesis?.cancel()
    document.documentElement.className = [
      zoom ? 'large' : '',
      contrast ? 'contrast' : '',
      lite ? 'lite' : '',
    ].join(' ')
  }, [zoom, contrast, lite, lang])
  useEffect(() => {
    if (!message) return
    let id = setTimeout(() => notify(''), 3300)
    return () => clearTimeout(id)
  }, [message])
  useEffect(() => {
    if (!batch) return
    const id = setTimeout(() => {
      clear()
      notify('Session expired and cleared.')
    }, 1800000)
    return () => clearTimeout(id)
  }, [batch])
  function nav(s: string) {
    location.hash = s
    if (s === page) window.scrollTo(0, 0)
  }
  function modal(s: string) {
    display(s)
    dialog.current?.showModal()
  }
  function stop() {
    controller.current.abort()
    wait('')
  }
  function undoCheck() {
    if (batch && desk) api('checks/' + batch.id, {}, 'DELETE').catch(() => {})
    show(undefined)
    agree(false)
    send(false)
  }
  function clear() {
    stop()
    window.speechSynthesis?.cancel()
    incoming(undefined)
    allowAI(false)
    edit([])
    select([])
    write('')
    link('')
    setExclude('')
    show(undefined)
    risk('low')
    tab(0)
    restart((v) => v + 1)
    agree(false)
    send(false)
    fail('')
    api('session', {}, 'DELETE')
      .then(() => notify('Private check cleared.'))
      .catch(() => notify('Screen cleared. Server unavailable. Private checks expire after 30 minutes.'))
    nav('check')
  }
  function update(s: string) {
    risk('low')
    if (!s.trim()) setExclude('')
    write(s)
    fail('')
  }
  function save(id: string) {
    const list = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id]
    try {
      localStorage.cwSaved = JSON.stringify(list)
      bookmarks(list)
      notify(list.includes(id) ? 'Public topic saved on this device.' : 'Bookmark removed.')
    } catch {
      notify('Your browser blocked local storage.')
    }
  }
  async function task(title: string, fn: (signal: AbortSignal) => Promise<void>) {
    stop()
    const c = new AbortController()
    controller.current = c
    wait(title)
    fail('')
    try {
      await fn(c.signal)
    } catch (e: any) {
      if (!c.signal.aborted)
        fail(
          e.message === 'shorter'
            ? 'Please use a shorter passage.'
            : title === 'Reading article…'
              ? 'Article unavailable. Paste the article text instead.'
              : title === 'Finding health claims…'
                ? 'Analysis unavailable, try again'
                : 'Could not complete this step.',
        )
    } finally {
      if (!c.signal.aborted) wait('')
    }
  }
  function extracted(data: { claims?: string[]; emergency?: boolean }, original = '') {
    if (data.emergency) {
      risk('emergency')
      return
    }
    const claims = (data.claims || []).map(scrub)
    if (!claims.length) {
      fail('This is not medically associated.')
      return
    }
    write(original || claims.join('\n'))
    edit(claims)
    select(claims.map((_, i) => i))
    window.scrollTo(0, 0)
  }
  function extractText(value: string) {
    if (!value.trim() || localLevel(value) === 'emergency' || level === 'emergency') return
    allowAI(true)
    task('Finding health claims…', async (signal) => {
      const original = scrub(value)
      const data = await request('media', { text: original }, signal)
      if (!signal.aborted) extracted(data, original)
    })
  }
  function prepare(s = text, fastPath = false) {
    if ((processing || busy || level === 'emergency') && !fastPath) return
    if (!s.trim()) {
      fail('Enter a health statement to check.')
      input.current?.focus()
      return
    }
    if (localLevel(s) === 'emergency') {
      write(s)
      return
    }
    if (!desk && mode !== 0 && !fastPath) {
      if (aiConsent) extractText(s)
      return
    }
    task('Finding statements…', async (signal) => {
      const d = await api(
        'intake',
        { text: scrub(s), source: fastPath ? 'text' : types[mode] },
        'POST',
        '',
        signal,
      )
      if (signal.aborted) return
      if (localLevel(s) === 'urgent') d.level = 'urgent'
      if (!d.count) {
        fail('Please add a full statement.')
        return
      }
      write(d.text)
      risk(d.level)
      edit(d.claims)
      select(d.claims.slice(0, 5).map((_: string, i: number) => i))
      window.scrollTo(0, 0)
      if (
        !desk &&
        (fastPath || mode === 0) &&
        d.count === 1 &&
        [...d.claims[0]].length <= 1000 &&
        (fastPath || s === text) &&
        !s.includes('[removed]') &&
        scrub(s) === s
      ) {
        const result = await api<Batch>(
          'checks',
          { claims: d.claims, text: d.text, confirmed: true, source: 'text', region },
          'POST',
          '',
          signal,
        )
        if (!signal.aborted) show(result)
      }
    })
  }
  function run() {
    if (immediate === 'emergency') return
    task('Checking the wording and sources…', async (signal) => {
      const result = await api<Batch>(
        'checks',
        {
          claims: selected.map((i) => scrub(parts[i])),
          text: scrub(text),
          confirmed: true,
          source: types[mode],
          region,
        },
        'POST',
        '',
        signal,
      )
      if (!signal.aborted) {
        await reload()
        if (!signal.aborted) {
          show(result)
          window.scrollTo(0, 0)
        }
      }
    })
  }
  function example(e: Entry) {
    if (processing || busy) return
    setExclude('')
    risk('low')
    tab(0)
    link('')
    const q = lang === 'en' ? e.title : e[lang]
    write(q)
    prepare(q, true)
  }
  function toggle(i: number) {
    if (selected.includes(i)) select(selected.filter((x) => x !== i))
    else if (selected.length < 5) select([...selected, i].sort((a, b) => a - b))
    else fail('Select up to five at a time. Deselect a statement or use a new batch.')
  }
  function restructure(i: number, how: string) {
    const a = [...parts]
    if (how === 'delete') a.splice(i, 1)
    if (how === 'merge') a.splice(i, 2, parts[i] + ' ' + parts[i + 1])
    if (how === 'split') {
      const area = document.getElementById('part' + i) as HTMLTextAreaElement
      const k = area.selectionStart
      const left = parts[i].slice(0, k).trim()
      const right = parts[i].slice(k).trim()
      if (k <= 0 || k >= parts[i].length || !left || !right) {
        fail('Put the cursor inside the statement before splitting.')
        return
      }
      a.splice(i, 1, left, right)
    }
    edit(a)
    select(a.slice(0, 5).map((_, j) => j))
    fail('')
  }
  const immediate = localLevel(text + '\n' + parts.join('\n'))
  const warning =
    level === 'emergency' ? level : immediate === 'emergency' ? immediate : batch?.level || immediate
  const danger = warning === 'emergency'
  const poisoning = poisonMention(text + ' ' + parts.join(' '))
  const sharing = !desk && !danger && (
    <div className="searchNotice">
      {w(
        'AI checks send text to Google Gemini. On the free tier Google may use it to improve its products. Remove personal details first.',
      )}
      {aiConsent && (
        <button className="link" onClick={() => allowAI(false)}>
          {w('Withdraw AI consent')}
        </button>
      )}
    </div>
  )
  const item = lib.entries.find((x) => page === 'note/' + x.id)
  const navItems = [
    ['check', t.home],
    ['library', t.library],
    ['how', t.how],
  ]

  return (
    <Locale.Provider value={lang}>
      <a
        className="skip"
        href="#content"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('content')?.focus()
        }}
      >
        {w('Skip to main content')}
      </a>
      <header>
        <div className="wrap topbar">
          <a className="brand" href="#check">
            <img src="/mark.svg" alt="" />
            Claim<span>Well</span>
          </a>
          <nav>
            {navItems.map(([s, title]) => (
              <a
                key={s}
                href={'#' + s}
                aria-current={page === s || (s === 'library' && item) ? 'page' : undefined}
              >
                {title}
              </a>
            ))}
          </nav>
          <div className="row controls">
            <label className="language">
              <Globe2 />
              <select
                aria-label={w('Language')}
                value={lang}
                onChange={(e) => language(e.target.value as Lang)}
              >
                {Object.entries(langs).map(([code, n]) => (
                  <option key={code} value={code}>
                    {n}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <button
              className="icon"
              title={w('Display and location')}
              aria-label={w('Display and location')}
              onClick={() => modal('settings')}
            >
              <Settings2 />
            </button>
            <button aria-label={w('Get help')} className="help" onClick={() => modal('help')}>
              <LifeBuoy />
              <span>{w('Get help')}</span>
            </button>
          </div>
        </div>
      </header>
      <main tabIndex={-1} id="content" className={checking ? 'landing' : ''}>
        <div className="wrap">
          {service && (
            <div className="warning" role="alert">
              Local service unavailable. Only on-screen safety reminders are available. Start the server and{' '}
              <button onClick={reload}>retry</button>.
            </div>
          )}
          {checking && (
            <>
              <div className="hero">
                <div>
                  <div className="eyebrow">
                    <span></span> {w('HEALTH CLAIM CHECKER')}
                  </div>
                  <h1>
                    {t.hero}
                    <span>.</span>
                  </h1>
                  <p>{t.intro}</p>
                </div>
                <img src="/hero.svg" alt="" />
              </div>
              <div className="panel composer">
                <div className="tabs">
                  {tabs.map((Icon, i) => (
                    <button
                      aria-pressed={mode === i}
                      key={i}
                      onClick={() => {
                        stop()
                        if (mode !== i) link('')
                        tab(i)
                        fail('')
                        risk('low')
                      }}
                    >
                      <Icon />
                      {t.tabs[i]}
                    </button>
                  ))}
                </div>
                <div className="pad">
                  {mode === 1 && (
                    <div className="url">
                      <label>{w('Public health article')}</label>
                      <div className="row">
                        <input
                          type="url"
                          aria-label={w('Article address')}
                          placeholder="https://www.nhs.uk/…"
                          maxLength={4096}
                          disabled={!!busy}
                          value={url}
                          onChange={(e) => link(e.target.value)}
                        />
                        <button
                          className="soft"
                          disabled={!url.trim() || !!busy}
                          onClick={() =>
                            task('Reading article…', async (signal) => {
                              const d = await request('media', { article: url.trim() }, signal)
                              if (signal.aborted) return
                              if (d.emergency) return risk('emergency')
                              update(d.text)
                              setExclude(d.exclude)
                            })
                          }
                        >
                          {w('Read article')}
                        </button>
                      </div>
                      <small>
                        {w(
                          'Use a public HTTPS page. The host contacts the publisher. If access is blocked, paste the article text below.',
                        )}
                      </small>
                    </div>
                  )}
                  {mode === 2 && (
                    <Screenshot
                      key={mode + '-' + epoch}
                      disabled={!!busy || danger}
                      onExtract={(data) => {
                        allowAI(true)
                        setExclude('')
                        extracted(data)
                      }}
                      shared={shared}
                      onSharedUsed={() => incoming(undefined)}
                      lang={lang}
                      onRead={update}
                      onBusy={setProcessing}
                    />
                  )}
                  <div className="field">
                    <textarea
                      ref={input}
                      data-claimwell-input="1"
                      readOnly={processing || !!busy}
                      aria-busy={processing}
                      aria-label={w('Health claim')}
                      rows={4}
                      spellCheck="false"
                      maxLength={16000}
                      value={text}
                      placeholder={
                        mode === 0
                          ? t.placeholder
                          : mode === 1
                            ? w('Or paste a passage from the article…')
                            : w('Review the text from your screenshot…')
                      }
                      onChange={(e) => update(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') prepare()
                      }}
                    />
                    <div className="between bottomline">
                      {mode === 0 && (
                        <VoiceButton
                          key={lang + epoch}
                          lang={lang}
                          text={text}
                          onRead={update}
                          onBusy={setProcessing}
                          disabled={!!busy}
                        />
                      )}
                      {text ? (
                        <button
                          disabled={processing}
                          onClick={() => update('')}
                        >
                          <X />
                          {w('Clear text')}
                        </button>
                      ) : (
                        <button
                          disabled={processing}
                          onClick={async () => {
                            try {
                              const v = await navigator.clipboard.readText()
                              if (v.length > 16000) {
                                fail('Please use a shorter passage.')
                                return
                              }
                              update(v)
                              input.current?.focus()
                            } catch {
                              input.current?.focus()
                              fail('Paste with Ctrl+V or press and hold the text area.')
                            }
                          }}
                        >
                          <Clipboard />
                          {w('Paste')}
                        </button>
                      )}
                      <small>{text.length.toLocaleString('en-US')} / 16,000</small>
                    </div>
                  </div>
                  <Safety poisoning={poisoning} level={warning} region={region} lang={lang} />
                  {text.includes('[removed]') && (
                    <small>
                      {w('Some identifiers were removed. Check for any remaining personal details.')}
                    </small>
                  )}
                  {sharing}
                  {danger && level === 'emergency' && <button onClick={clear}>{w('Delete check')}</button>}
                  {!desk && mode !== 0 && text.trim() && !aiConsent && !danger && !busy && !processing ? (
                    <Consent onAgree={() => extractText(text)} />
                  ) : (
                    !danger && (
                      <div className="between submit">
                        <button className="privacy" onClick={() => modal('privacy')}>
                          <LockKeyhole />
                          {t.privacy}
                        </button>
                        {busy ? (
                          <button onClick={stop}>
                            <LoaderCircle className="spin" />
                            {w(busy)} {w('Cancel')}
                          </button>
                        ) : (
                          <button className="primary" disabled={processing} onClick={() => prepare()}>
                            {!desk && mode !== 0 ? w('Find health claims') : t.action}
                            <ArrowRight />
                          </button>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>
              {error && (
                <p className="error" role="alert">
                  {w(error)}
                </p>
              )}
              <div className="between exampleHead">
                <h2>{t.example}</h2>
                <button className="link" onClick={() => nav('library')}>
                  {t.see}
                  <ArrowRight />
                </button>
              </div>
              <Examples list={lib.entries.slice(0, 3)} select={example} lang={lang} />
              <div className="helper">
                <ShieldCheck />
                {w('Free to use')} <span /> {w('No sign-up')} <span /> {w('No ads')}
              </div>
            </>
          )}
          {home && !checking && (
            <section className="narrow">
              <div className="between">
                <button
                  className="link"
                  onClick={() => {
                    if (batch) undoCheck()
                    else {
                      edit([])
                      risk('low')
                    }
                    fail('')
                  }}
                >
                  <ArrowLeft />
                  {batch ? w('Edit statements') : w('Back to message')}
                </button>
                <button className="link" onClick={clear}>
                  <Trash2 />
                  {w('Delete check')}
                </button>
              </div>
              <h1>{reviewing ? t.review : w('Check results')}</h1>
              <Safety poisoning={poisoning} level={warning} region={region} lang={lang} />
              {danger ? (
                <button className="soft" onClick={clear}>
                  {w('Delete check')}
                </button>
              ) : reviewing ? (
                <div className="panel block">
                  <h3>
                    {w('Selected')} · {selected.length} / {parts.length}
                  </h3>
                  <p>
                    {w(
                      'Confirm up to five statements. Remove names, correct numbers and keep words like “not.” Unselected statements are not assessed.',
                    )}
                  </p>
                  {parts.length > 5 && (
                    <div className="warning">
                      {w('Outside this batch')} · {parts.length - selected.length}
                    </div>
                  )}
                  <details>
                    <summary>{w('View original redacted wording')}</summary>
                    <p className="pre">{text}</p>
                  </details>
                  {parts.map((v, i) => (
                    <div key={i} className="part">
                      <div className="row">
                        <input
                          type="checkbox"
                          aria-label={w('Select statement') + ' ' + (i + 1)}
                          checked={selected.includes(i)}
                          onChange={() => toggle(i)}
                        />
                        <textarea
                          id={'part' + i}
                          rows={2}
                          aria-label={w('Statement') + ' ' + (i + 1)}
                          value={v}
                          onChange={(e) => edit(parts.map((x, j) => (j === i ? e.target.value : x)))}
                        />
                      </div>
                      {[...v].length > 1000 && (
                        <p className="error">
                          {w('Each claim must be 1,000 characters or fewer. Split or shorten it.')}
                        </p>
                      )}
                      <div className="row mini">
                        <button onClick={() => restructure(i, 'split')}>
                          <Split />
                          {w('Split at cursor')}
                        </button>
                        {i < parts.length - 1 && (
                          <button onClick={() => restructure(i, 'merge')}>{w('Merge next')}</button>
                        )}
                        <button onClick={() => restructure(i, 'delete')}>{w('Remove')}</button>
                      </div>
                      {/[\d]|\b(?:not|cannot|never|cure|prevents?|might|mg|mcg|no)\b/i.test(v) && (
                        <small>
                          {w('Check quantities, units, negation and certainty before continuing.')}
                        </small>
                      )}
                    </div>
                  ))}
                  <button
                    className="link"
                    onClick={() => {
                      edit([...parts, ''])
                      if (selected.length < 5) select([...selected, parts.length])
                    }}
                  >
                    <Plus />
                    {w('Add statement')}
                  </button>
                  {sharing}
                  <div className="between submit">
                    <label>
                      {w('Emergency region')}{' '}
                      <select value={region} onChange={(e) => locate(e.target.value as Region)}>
                        <option value="unknown">{w('Unknown')}</option>
                        <option value="IN">{w('India')}</option>
                        <option value="other">{w('Elsewhere')}</option>
                      </select>
                    </label>
                    <button
                      className="primary"
                      disabled={
                        !selected.length ||
                        selected.some((i) => !parts[i]?.trim() || [...parts[i]].length > 1000) ||
                        !!busy
                      }
                      onClick={run}
                    >
                      {w(busy) || t.run}
                      <ArrowRight />
                    </button>
                  </div>
                </div>
              ) : (
                batch && (
                  <>
                    <small>
                      {w('Educational preview · No clinical sign-off')}
                      {parts.length > selected.length && (
                        <>
                          {' '}
                          · {w('Outside this batch')} {parts.length - selected.length}
                        </>
                      )}
                    </small>
                    {!desk && !aiConsent && batch.claims.some((r) => !exactNote(r, lib)) && (
                      <Consent onAgree={() => allowAI(true)} />
                    )}
                    {batch.claims.map((r, i) => {
                      const note =
                        batch.level === 'emergency' || batch.level === 'personal'
                          ? undefined
                          : lib.entries.find((e) => e.id === r.match)
                      const hints = ['emergency', 'urgent', 'personal'].includes(batch.level)
                        ? []
                        : lib.entries.filter((e) => r.related.includes(e.id))
                      return (
                        <div className="panel block result" key={i}>
                          <div className="eyebrow">
                            {w('Statement')} {i + 1}
                          </div>
                          <blockquote>{r.text}</blockquote>
                          {!desk && batch.level !== 'emergency' ? (
                            <Resolution
                              consent={aiConsent}
                              exclude={exclude}
                              region={region}
                              key={r.text}
                              result={r}
                              lib={lib}
                              saved={saved}
                              save={save}
                              reload={reload}
                            />
                          ) : note ? (
                            <>
                              <SourceNote
                                key={note.id}
                                entry={note}
                                lib={lib}
                                saved={saved}
                                save={save}
                                reload={reload}
                                compact
                              />
                            </>
                          ) : (
                            <>
                              <h2>{w('Can’t assess')}</h2>
                              <p>
                                {['emergency', 'urgent', 'personal'].includes(batch.level)
                                  ? t.notice
                                  : w(
                                      'No exact evidence note yet. Check the research below for the same people, intervention and outcome.',
                                    )}
                              </p>
                              {hints.length > 0 && (
                                <>
                                  <h3>{w('Related topics only')}</h3>
                                  <Examples list={hints} select={(e) => nav('note/' + e.id)} lang={lang} />
                                </>
                              )}
                            </>
                          )}
                          {r.level !== 'low' && r.level !== warning && (
                            <Safety level={r.level} region={region} lang={lang} />
                          )}
                          {!['emergency', 'urgent', 'personal'].includes(batch.level) &&
                            desk &&
                            r.reason !== 'out_of_scope' && (
                              <Live key={r.text} claim={r.text} note={note} risk={r.level} />
                            )}
                        </div>
                      )
                    })}
                    {desk && !['personal', 'emergency'].includes(batch.level) && (
                      <>
                        <details>
                          <summary>Request a local review</summary>
                          <p>
                            Only the statements shown above will be sent to this computer’s review desk. Check
                            for personal details first. The request expires with this private check. No
                            clinician is on call.
                          </p>
                          <label className="row">
                            <input
                              type="checkbox"
                              checked={consent}
                              onChange={(e) => agree(e.target.checked)}
                              disabled={sent}
                            />{' '}
                            Allow these statements to be shared locally
                          </label>
                          <button
                            className="soft"
                            disabled={!consent}
                            onClick={() =>
                              task('Saving…', async () => {
                                const d = await api('checks/' + batch.id + '/review', {
                                  share_with_reviewer: !sent,
                                })
                                send(d.sent)
                                if (!d.sent) agree(false)
                              })
                            }
                          >
                            {sent ? 'Remove local request' : 'Send to review desk'}
                          </button>
                        </details>
                      </>
                    )}
                    <Report subject="general" onDone={reload} />
                    <div className="between submit">
                      {parts.length > selected.length && (
                        <button
                          className="soft"
                          onClick={() => {
                            undoCheck()
                            select(
                              parts
                                .map((x, i) => i)
                                .filter((i) => !selected.includes(i))
                                .slice(0, 5),
                            )
                          }}
                        >
                          {w('Choose other claims')}
                        </button>
                      )}
                      <button className="primary" onClick={clear}>
                        {w('Start a new check')} <ArrowRight />
                      </button>
                    </div>
                  </>
                )
              )}
              {error && (
                <p role="alert" className="error">
                  {w(error)}
                </p>
              )}
            </section>
          )}
          {page.startsWith('incoming-') && <p role="status">{w('Finding statements…')}</p>}
          {page === 'library' && (
            <LibraryView lib={lib} lang={lang} saved={saved} choose={(s) => nav('note/' + s)} />
          )}
          {item && (
            <section className="narrow">
              <a href="#library" className="link">
                <ArrowLeft /> {w('Evidence library')}
              </a>
              <div className="panel block">
                <SourceNote entry={item} key={item.id} lib={lib} saved={saved} save={save} reload={reload} />
              </div>
            </section>
          )}
          {page === 'how' && <Method />}
          {Desk && page === 'staff' && (
            <React.Suspense>
              <Desk reload={reload} />
            </React.Suspense>
          )}
          {!page.startsWith('incoming-') &&
            !['library', 'how', 'check', ...(desk ? ['staff'] : [])].includes(page) &&
            !item && (
              <section>
                <h1>{w('Topic unavailable')}</h1>
                <a href="#library">{w('Browse sources')}</a>
              </section>
            )}
        </div>
      </main>
      <footer>
        <div className="wrap between">
          <span>{t.notice}</span>
          <div className="row">
            <button onClick={() => modal('privacy')}>{w('Privacy')}</button>
            {desk && <a href="#staff">Review desk</a>}
          </div>
        </div>
      </footer>
      <dialog
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close()
        }}
      >
        <div className="dialog">
          <div className="between">
            <h2>
              {settings === 'settings'
                ? w('Display and location')
                : settings === 'help'
                  ? w('Get help')
                  : w('Your privacy')}
            </h2>
            <button className="icon" aria-label={w('Close')} onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          {settings === 'settings' ? (
            <>
              <div className="setting">
                <label>{w('Emergency region')}</label>
                <select
                  aria-label={w('Emergency region')}
                  value={region}
                  onChange={(e) => locate(e.target.value as Region)}
                >
                  <option value="unknown">{w('Unknown')}</option>
                  <option value="IN">{w('India')}</option>
                  <option value="other">{w('Elsewhere')}</option>
                </select>
              </div>
              {[
                ['Larger text', zoom, big],
                ['High contrast', contrast, dark],
                ['Simplified layout', lite, simple],
              ].map(([title, on, toggle]: any) => (
                <label key={title} className="setting">
                  {w(title)}
                  <input type="checkbox" checked={on} onChange={() => toggle(!on)} />
                </label>
              ))}
              <button
                className="link"
                onClick={() => {
                  localStorage.removeItem('cwSaved')
                  bookmarks([])
                  notify('Cleared saved topics.')
                }}
              >
                {w('Clear saved topics')}
              </button>
            </>
          ) : settings === 'help' ? (
            <>
              <Safety level="emergency" region={region} lang={lang} />
              <p>
                {w('In India, the emergency number is')} <a href="tel:112">112</a>.{' '}
                {w('If you are elsewhere, use your local emergency service.')}
              </p>
              <p>{t.personal}</p>
            </>
          ) : (
            <>
              <Privacy />
              <button
                className="soft"
                onClick={() => {
                  clear()
                  dialog.current?.close()
                }}
              >
                {w('Delete private check')}
              </button>
            </>
          )}
        </div>
      </dialog>
      {message && (
        <div className="toast" role="status">
          {w(message)}
        </div>
      )}
    </Locale.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
