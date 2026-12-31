import test from 'node:test'
import assert from 'node:assert/strict'
import { deviceSpeech } from '../src/deviceSpeech.ts'

function fixture(t, lang = 'hi', stalled = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let engine
  const text = [],
    done = []
  class Speech {
    constructor() {
      engine = this
    }
    starts = 0
    start() {
      this.starts++
      if (!stalled) this.onstart()
    }
    stop() {
      this.onend()
    }
    abort() {}
    emit(...words) {
      this.onresult({ results: words.map(([transcript, isFinal]) => ({ 0: { transcript }, isFinal })) })
    }
  }
  globalThis.window = { webkitSpeechRecognition: Speech, setTimeout }
  t.after(() => {
    delete globalThis.window
  })
  const events = { phase() {}, text: (v) => text.push(v), done: (v) => done.push(v) }
  const handle = deviceSpeech(lang, 'Draft', events, true)
  return { engine, handle, done, text, events }
}

test('cumulative interim text is replaced and a new turn appends once', (t) => {
  const { engine, handle, text, done } = fixture(t)
  assert.equal(engine.lang, 'hi-IN')
  assert.equal(engine.continuous, true)
  assert.equal(engine.interimResults, true)
  engine.emit(['दवा', false])
  assert.equal(text.at(-1), 'Draft दवा')
  engine.emit(['दवा', true], ['लेना', false])
  engine.emit(['दवा', true], ['नहीं लेना', true])
  assert.equal(text.at(-1), 'Draft दवा नहीं लेना')
  engine.onend()
  t.mock.timers.tick(300)
  assert.equal(engine.starts, 2)
  engine.emit(['आज', true])
  assert.equal(text.at(-1), 'Draft दवा नहीं लेना आज')
  handle.stop()
  t.mock.timers.tick(35000)
  assert.deepEqual(done, ['review'])
  assert.equal(engine.starts, 2)
})

test('spontaneous end does not extend the silence deadline', (t) => {
  const { engine, done } = fixture(t, 'or')
  assert.equal(engine.lang, 'or-IN')
  t.mock.timers.tick(15000)
  engine.onerror({ error: 'no-speech' })
  engine.onend()
  t.mock.timers.tick(14999)
  assert.equal(engine.starts, 2)
  assert.deepEqual(done, [])
  t.mock.timers.tick(1)
  assert.deepEqual(done, ['quiet'])
})

test('stop during scheduled restart never restarts the microphone', (t) => {
  const { engine, handle, done } = fixture(t)
  engine.onend()
  handle.stop()
  t.mock.timers.tick(31000)
  assert.equal(engine.starts, 1)
  assert.deepEqual(done, ['quiet'])
})

test('provider errors preserve draft for fallback, private mode cannot contact a provider', (t) => {
  const { engine, text, done, events } = fixture(t, 'en')
  assert.equal(engine.lang, 'en-IN')
  engine.emit(['one', true], ['two', false])
  engine.onerror({ error: 'network' })
  assert.deepEqual(done, ['provider'])
  assert.equal(text.at(-1), 'Draft one two')
  assert.equal(deviceSpeech('en', 'Draft', events, false), undefined)
  t.mock.timers.tick(31000)
  assert.equal(engine.starts, 1)
})

test('stalled browser start triggers exactly one local fallback', (t) => {
  const { engine, done } = fixture(t, 'en', true)
  t.mock.timers.tick(5999)
  assert.deepEqual(done, [])
  t.mock.timers.tick(1)
  assert.deepEqual(done, ['provider'])
  assert.equal(engine.onstart, null)
  t.mock.timers.tick(30000)
  assert.deepEqual(done, ['provider'])
})

test('permission denial cancels startup fallback', (t) => {
  const { engine, done } = fixture(t, 'en', true)
  engine.onerror({ error: 'not-allowed' })
  t.mock.timers.tick(30000)
  assert.deepEqual(done, ['permission'])
})

test('cancel during startup cannot re-open the microphone', (t) => {
  const { handle, done } = fixture(t, 'en', true)
  handle.cancel()
  t.mock.timers.tick(30000)
  assert.deepEqual(done, [''])
})

test('recognition result before start suppresses the fallback timer', (t) => {
  const { engine, done, handle, text } = fixture(t, 'en', true)
  engine.emit(['live words', false])
  t.mock.timers.tick(7000)
  assert.deepEqual(done, [])
  assert.equal(text.at(-1), 'Draft live words')
  handle.stop()
  assert.deepEqual(done, ['review'])
})
