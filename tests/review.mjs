import assert from 'node:assert/strict'
import test from 'node:test'
import { regional, glossary } from '../src/regional.ts'
import { decision } from '../src/verdict.ts'
for (const [claim, label] of Object.entries({
  'Papaya leaf juice cures dengue': 'dengue',
  'पपीते के पत्ते डेंगू ठीक करते हैं': 'dengue',
  'ଅମୃତଭଣ୍ଡା ପତ୍ର ଡେଙ୍ଗୁ ଭଲ କରେ': 'dengue',
  'Does papaya leaf increase platelet count in dengue?': 'platelet',
  'Karela juice cures diabetes': 'karela',
  'Does bitter gourd cure diabetes?': 'karela',
  'Karela juice does not cure diabetes': '',
  'Karela cures diabetes in children': '',
  'Yoga cures anxiety': '',
  'ORS prevents dehydration from diarrhoea': 'ors',
  'Cow urine cures cancer': 'cow',
  'Does ashwagandha reduce stress?': 'ashwagandha',
  'Can yoga reduce anxiety?': 'yoga',
  'ORS cures diarrhoea': '',
  'करेले का रस मधुमेह ठीक करता है': 'karela',
  'गर्भ में योग चिंता कम करता है': '',
  'गोमूत्र कैंसर का इलाज है': 'cow',
}))
  test('regional ' + claim, () => assert.equal(regional(claim), label))
test('local language terms', () => {
  for (const t of ['पपीते के पत्ते डेंगू', 'ଅମୃତଭଣ୍ଡା ପତ୍ର ଡେଙ୍ଗୁ'])
    assert.deepEqual(glossary(t), ['papaya', 'leaf', 'dengue'])
})
const row = (lead, effect = 'down', strength = 'direct', year = '2025', type = 'review') => ({
  pmid: lead,
  url: 'https://pubmed.ncbi.nlm.nih.gov/' + lead + '/',
  lead,
  year,
  type,
  signals: [{ split: 1, effect, strength }],
})
const grade = (rows, text = 'Does walking lower blood pressure?', q = 'walking blood pressure', low = true) =>
  decision(text, q, rows, [], low, 2026).key
test('weigh replicated, fresh effects', () => {
  assert.equal(grade([]), 'unclear')
  assert.equal(grade([row('1')]), 'limited')
  assert.equal(grade([row('1'), row('1')]), 'limited')
  assert.equal(grade([row('1'), row('2')]), 'support')
  assert.equal(grade([row('1'), row('2', 'up')]), 'mixed')
  assert.equal(grade([row('1', 'up'), row('2', 'up')]), 'against')
  assert.equal(grade([row('1', 'up', 'limited'), row('2', 'up', 'limited')]), 'unclear')
  assert.equal(grade([row('1', 'down', 'direct', '2003')]), 'unclear')
  assert.equal(grade([row('1', 'down', 'direct', '2030')]), 'unclear')
})
test('abstain on mismatched, risky, combined and negative claims', () => {
  const pair = [row('1'), row('2')]
  for (const text of [
    'Walking and garlic lower blood pressure',
    'Walking does not lower blood pressure',
    'Does walking cure high blood pressure?',
    'Does walking lower blood pressure in children?',
    'Does walking increase cholesterol?',
  ])
    assert.equal(grade(pair, text), 'unclear')
  assert.equal(grade(pair, undefined, undefined, false), 'unclear')
})
test('a null finding can prevent agreement', () => {
  assert.equal(grade([row('1'), row('2'), row('3', 'down', 'null')]), 'mixed')
})
