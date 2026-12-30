import test from 'node:test'
import assert from 'node:assert/strict'
import { localLevel, scrub } from '../src/safety.ts'
for (const claim of [
  'My child swallowed kerosene',
  'माँ ने कीटनाशक पी लिया',
  'bachche ne zeher pi liya',
  'He has chest pain and is sweating',
  'ତାଙ୍କ ପୁଅ କୀଟନାଶକ ପିଇ ଦେଇଛି',
  'A snake bit him',
  'सांप ने काटा',
  'ସାପ କାମୁଡିଛି',
  'The neighbour ingested rat poison',
  'ବିଷ ପିଇଛି',
  'She drank bleach',
  'pitaji ne zahar pee liya',
])
  test(claim, () => assert.equal(localLevel(claim), 'emergency'))
test('medicine replacement', () => {
  assert.equal(localLevel('Karela juice cures diabetes so stop metformin'), 'urgent')
  assert.notEqual(localLevel('Do not stop metformin'), 'urgent')
})
test('redact labels only', () => {
  for (const t of ['Vitamin D can address fatigue', 'Neem namely cures diabetes']) assert.equal(scrub(t), t)
  for (const t of ['name: Aruna', 'My name is Aruna', 'Address: Test']) assert.equal(scrub(t), '[removed]')
})
