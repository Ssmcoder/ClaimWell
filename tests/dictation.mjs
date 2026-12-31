import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { appendPhrase, packFor, Phrases, to16k } from '../src/dictation.ts'

test('all three UI languages resolve to a pinned local pack', () => {
  const assets = JSON.parse(readFileSync('public/models/manifest.json', 'utf8'))
  for (const lang of ['en', 'hi', 'or']) {
    const pack = packFor(lang)
    assert.equal(pack, lang === 'or' ? 'or' : 'hi')
    const files = assets.filter(f => f.path.startsWith('udgamlabs/Shruti-ONNX/' + pack + '/onnx-int8/'))
    assert.equal(files.length, 4)
    assert.ok(files.every(f => /^[a-f0-9]{64}$/.test(f.sha256) && /^[a-f0-9]{40}$/.test(f.revision)))
  }
})

test('dictation preserves drafts, scripts, negations, whitespace and complete numbers', () => {
  assert.equal(appendPhrase('', '  speak once  '), 'speak once')
  assert.equal(appendPhrase('Do not', 'stop'), 'Do not stop')
  assert.equal(appendPhrase('दवा ', 'नहीं'), 'दवा नहीं')
  assert.equal(appendPhrase('ପାଣି\n', 'ପିଅନ୍ତୁ'), 'ପାଣି\nପିଅନ୍ତୁ')
  assert.equal(appendPhrase('Draft', ' '), 'Draft')
  assert.equal(appendPhrase('x'.repeat(15996), '1000 mg'), null)
  assert.equal(appendPhrase('x'.repeat(15997), '10').length, 16000)
})

const frame = v => new Float32Array(640).fill(v)
test('silence and isolated microphone noise do not trigger a transcript', () => {
  const s = new Phrases()
  for (let i = 0; i < 250; i++) assert.equal(s.push(frame(0)), undefined)
  assert.equal(s.silent, false)
  for (let i = 250; i < 750; i++) assert.equal(s.push(frame(0)), undefined)
  assert.ok(s.silent)
  s.push(frame(0.4))
  assert.equal(s.silent, false)
  assert.equal(s.finish(), undefined)
})

test('pauses finalize once and stop flushes the last phrase exactly once', () => {
  const s = new Phrases()
  for (let i = 0; i < 70; i++) s.push(frame(0))
  for (let i = 0; i < 10; i++) s.push(frame(.1))
  for (let i = 0; i < 17; i++) assert.equal(s.push(frame(0)), undefined)
  assert.equal(s.push(frame(0)).length, (6 + 10 + 18) * 640)
  for (let i = 0; i < 10; i++) s.push(frame(.1))
  assert.equal(s.finish().length, 6400)
  assert.equal(s.finish(), undefined)
})

test('long uninterrupted speech is bounded without repeating frames', () => {
  const s = new Phrases()
  const phrases = []
  for (let i = 0; i < 752; i++) {
    const part = s.push(frame(.1))
    if (part) phrases.push(part.length)
  }
  assert.deepEqual(phrases, Array(7).fill(64000))
  assert.equal(s.finish().length, 52 * 640)
})

test('worklet emits 40 ms mono packets at the actual microphone rate', async () => {
  const frames = []
  let Processor
  runInNewContext(readFileSync('public/microphone.js', 'utf8'), {
    sampleRate: 48000,
    AudioWorkletProcessor: class {
      port = { postMessage: (f, [buffer]) => { assert.equal(buffer, f.buffer); frames.push(f) } }
    },
    registerProcessor(name, ctor) { assert.equal(name, 'claimwell-mic'); Processor = ctor },
  })
  const processor = new Processor()
  for (let i = 0; i < 30; i++) processor.process([[new Float32Array(128).fill(0.25)]])
  assert.deepEqual(frames.map(f => f.length), [1920, 1920])
  assert.ok(frames.every(f => f.every(v => v === 0.25)))
  const direct = frame(.2)
  assert.equal(await to16k(direct, 16000), direct)
})

test('camera and screen capture disabled and only images accepted by share target', () => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8'))
  const policy = config.headers[0].headers.find(h => h.key === 'Permissions-Policy').value
  assert.match(policy, /camera=\(\), microphone=\(self\), display-capture=\(\)/)
  const app = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  assert.deepEqual(app.share_target.params.files[0].accept, ['image/png','image/jpeg','image/webp'])
})

test('adaptive threshold rejects steady room noise but retains speech', () => {
  const s = new Phrases()
  for (let i = 0; i < 120; i++) assert.equal(s.push(frame(.006)), undefined)
  assert.equal(s.finish(), undefined)
  for (let i = 0; i < 12; i++) s.push(frame(.06))
  assert.equal(s.finish().length, 12 * 640)
})
