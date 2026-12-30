import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { formatDate } from '../src/i18n.ts'
import { decision } from '../src/verdict.ts'
import { publicTerms } from '../src/terms.ts'
import { glossary } from '../src/regional.ts'
import { makeIndex } from '../src/semantic.ts'
import { mediaType, decodeSpeech } from '../src/audio.ts'
import { assetRange } from '../src/assetRange.ts'
import { compute } from '../src/compute.ts'

const read = (path) => readFileSync(path, 'utf8')
test('same privacy and medical search cases as the gateway', () => {
  for (const [q, expected] of JSON.parse(read('tests/term_cases.json')))
    assert.equal(publicTerms(q), expected, q)
  for (const entry of Object.values(JSON.parse(read('src/sourced.json'))))
    assert.equal(publicTerms(entry.q), entry.q)
  for (const q of ['गुडूची', 'ଗିଲୋୟ']) assert.ok(glossary(q).includes('Tinospora cordifolia'))
})
test('a matching null agency finding blocks support and limited labels and is cited', () => {
  const papers = ['1', '2'].map((pmid) => ({
    lead: pmid,
    pmid,
    type: 'review',
    url: 'https://pubmed.ncbi.nlm.nih.gov/' + pmid + '/',
    year: '2025',
    signals: [{ split: 1, effect: 'down', strength: 'direct' }],
  }))
  const grade = (rows, split = 1) =>
    decision(
      'Walking lowers blood pressure',
      'walking blood pressure',
      rows,
      [
        {
          title: 'Agency',
          url: 'https://www.who.int/test',
          signals: [{ split, effect: 'down', strength: 'null' }],
        },
      ],
      true,
      2026,
    )
  for (const subset of [papers, papers.slice(0, 1)]) {
    const res = grade(subset)
    assert.equal(res.key, 'mixed')
    assert.ok(res.links.some((x) => x.url === 'https://www.who.int/test'))
  }
  assert.equal(grade(papers, 2).key, 'support')
  assert.equal(grade(papers.map((p) => ({ ...p, corrected: true }))).key, 'unclear')
})
test('calendar dates are invariant across UTC boundaries and instants still localize', () => {
  const original = process.env.TZ
  try {
    for (const zone of ['America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Kolkata']) {
      process.env.TZ = zone
      for (const lang of ['en', 'hi', 'or']) {
        const opts = { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }
        assert.equal(
          formatDate('2026-12-29', lang),
          new Date('2026-12-29').toLocaleDateString(lang === 'en' ? 'en-GB' : lang + '-IN', opts),
        )
      }
    }
  } finally {
    if (original) process.env.TZ = original
    else delete process.env.TZ
  }
})
test('short vector groups never yield an invalid score or a single unopposed match', () => {
  for (const phrases of [[], [0], [0, 0]]) {
    const model = { words: {}, groups: [{ id: 'fixture', phrases }], labels: [], count: 1 }
    const out = makeIndex(model, [], new Int8Array(384), [{ id: 'fixture', slots: [] }]).lookup('unknown')
    assert.ok(Number.isFinite(out.ranked[0].score))
    assert.equal(out.found, undefined)
  }
})
test('partial 206 responses are contiguous, bounded and length consistent', () => {
  assert.deepEqual(assetRange('bytes 10-13/55', 10, 29, 55), { total: 55, length: 4 })
  assert.deepEqual(assetRange('bytes 54-54/55', 54, 80), { total: 55, length: 1 })
  for (const h of [
    'bytes 9-10/55',
    'bytes 10-9/55',
    'bytes 10-30/55',
    'bytes 10-29/29',
    'bytes 10-20/100000001',
    'bytes 10-11/56',
    null,
  ])
    assert.throws(() => assetRange(h, 10, 29, 55))
})
test('media type uses container signatures with fallback for mobile MIME, never accepts a renamed image', () => {
  assert.equal(mediaType('....ftypisom', '', true), 'video/mp4')
  assert.equal(mediaType('....ftypisom', 'video/mp4', false), 'video/mp4')
  assert.equal(mediaType('RIFF....WAVE', 'application/octet-stream', false), 'audio/wav')
  assert.equal(mediaType('RIFF....WEBP', 'video/mp4', true), '')
  assert.equal(mediaType('not video', 'audio/mpeg', true), '')
})
test('resampling uses the actual decoded rate, downmixes channels, and checks duration', async (t) => {
  let seconds = 1,
    closed = 0
  const decoded = {
    sampleRate: 48000,
    length: 48000,
    numberOfChannels: 2,
    get duration() {
      return seconds
    },
    getChannelData: (i) => new Float32Array(48000).fill(i),
  }
  const saved = [globalThis.AudioContext, globalThis.OfflineAudioContext]
  t.after(() => {
    ;[globalThis.AudioContext, globalThis.OfflineAudioContext] = saved
  })
  globalThis.AudioContext = class {
    constructor(...args) {
      assert.equal(args.length, 0)
    }
    async decodeAudioData() {
      return decoded
    }
    async close() {
      closed++
    }
  }
  globalThis.OfflineAudioContext = class {
    constructor(...args) {
      assert.deepEqual(args, [1, 16000, 16000])
    }
    createBufferSource() {
      return { start() {}, connect() {} }
    }
    createBuffer(c, n, hz) {
      assert.deepEqual([c, n, hz], [1, 48000, 48000])
      return {
        copyToChannel(x) {
          assert.equal(x[120], 0.5)
        },
      }
    }
    async startRendering() {
      return { getChannelData: () => new Float32Array(16000) }
    }
  }
  const run = () => decodeSpeech(new File(['fixture'], 'test'), new AbortController().signal)
  assert.equal((await run()).length, 16000)
  seconds = 121
  await assert.rejects(run(), /duration/)
  assert.equal(closed, 2)
})
test('cancelled inference leaves the model warm and cannot deliver stale replies', async (t) => {
  const saved = [globalThis.Worker, globalThis.window]
  t.after(() => {
    ;[globalThis.Worker, globalThis.window] = saved
  })
  let instance,
    launches = 0,
    packets = []
  globalThis.window = {
    clearTimeout() {},
    setTimeout() {
      return 1
    },
  }
  globalThis.Worker = class {
    constructor() {
      launches++
      instance = this
    }
    postMessage(d, transfer) {
      packets.push([d.id, transfer])
    }
    terminate() {
      throw Error('unexpected teardown')
    }
  }
  const ctrl = new AbortController(),
    buf = new ArrayBuffer(12)
  const first = compute({ audio: new Float32Array(buf) }, ctrl.signal, undefined, [buf])
  await Promise.resolve()
  ctrl.abort()
  await assert.rejects(first, /Cancelled/)
  const next = compute({ texts: ['test'] }, new AbortController().signal)
  assert.equal(packets[0][1][0], buf)
  instance.onmessage({ data: { id: packets[0][0], text: 'old' } })
  await new Promise((r) => setImmediate(r))
  assert.equal(launches, 1)
  const send = (id, text) => instance.onmessage({ data: { id, text } })
  send(packets[0][0], 'stale')
  send(packets[1][0], 'new')
  assert.equal((await next).text, 'new')
})
test('link worker reports distinct failures without disclosing a private URL', async () => {
  const code = read('public/media-fetch.js')
  for (const [expected, response] of [
    ['redirect', { type: 'opaqueredirect', status: 0 }],
    ['http', new Response('no', { status: 403 })],
    ['cors', new TypeError('blocked')],
    ['timeout', new DOMException('slow', 'TimeoutError')],
    ['mime', new Response('no', { headers: { 'Content-Type': 'text/html' } })],
    ['size', new Response('no', { headers: { 'Content-Type': 'video/webm', 'Content-Length': '22000000' } })],
    ['empty', new Response('', { headers: { 'Content-Type': 'video/webm' } })],
  ]) {
    let reply
    const self = {
      postMessage: (v) => {
        reply = v
      },
    }
    runInNewContext(code, {
      self,
      URL,
      AbortSignal,
      File,
      fetch: async (_, opts) => {
        assert.equal(opts.credentials, 'omit')
        assert.equal(opts.redirect, 'manual')
        if (response instanceof Error) throw response
        return response
      },
    })
    await self.onmessage({ data: 'https://media.example/clip.webm?secret=xyz' })
    assert.equal(reply.error, expected)
    assert.ok(!JSON.stringify(reply).includes('xyz'))
  }
})
