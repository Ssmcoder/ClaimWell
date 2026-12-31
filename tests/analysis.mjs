import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../src/analysis.ts'
import { scrub } from '../src/safety.ts'

test('emergency, self-harm and overlong input never reach fetch', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('unexpected')
  })
  for (const text of ['I want to die', 'Self-harm', 'I have chest pain', 'आत्महत्या', 'ଆତ୍ମହତ୍ୟା'])
    await assert.rejects(analyze(text, new AbortController().signal), /emergency/)
  await assert.rejects(analyze('x'.repeat(1001), new AbortController().signal), /shorter/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('browser strips contact identifiers without deleting dose, negation or duration', async (t) => {
  const text = 'My name is Raj Rao, patient ID AB-123. Call +91 9876543210. Do not take 500 mg for 3 days.'
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(path, '/api/analyze')
    assert.doesNotMatch(options.body, /Raj|Rao|AB-123|9876543210/)
    assert.match(options.body, /Do not take 500 mg for 3 days/)
    assert.equal(JSON.parse(options.body).confirm, true)
    return new Response('', { status: 429 })
  })
  await assert.rejects(analyze(text, new AbortController().signal), /unavailable/)
  assert.doesNotMatch(scrub('मेरा नाम अजय है, ९८७६५४३२१०'), /अजय|९८७६/)
  assert.doesNotMatch(scrub('ମୋ ନାମ ଅଜୟ, ୯୮୭୬୫୪୩୨୧୦'), /ଅଜୟ|୯୮୭୬/)
})
