import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sources, sourcedId } from '../src/sourced.ts'
import { captions, publicLink, playerPage } from '../src/transcript.ts'
import { localLevel } from '../src/safety.ts'
import { readFileSync } from 'node:fs'

const cases = Object.entries(sources)
const original = JSON.parse(readFileSync('server/catalog.json', 'utf8'))
test('100 additional source notes resolve in all three languages and stay searchable', () => {
  assert.equal(cases.length, 100)
  assert.equal(new Set(cases.map(([, x]) => x.q)).size, 100)
  const labels = {}
  for (const [id, note] of cases) {
    assert.match(note.url, /^https:\/\//)
    assert.match(note.q, /^[A-Za-z][A-Za-z0-9 -]{1,93}$/)
    assert.equal(note.phrases.length, 3)
    labels[note.verdict] = (labels[note.verdict] || 0) + 1
    for (const [i, s] of note.phrases.entries()) {
      assert.equal(sourcedId(s), id, s)
      assert.ok(!original.some((e) => [e.title, e.hi, e.or, ...e.aliases].includes(s)))
      assert.match(note.answers[i], [/[a-z]/i, /[ऀ-ॿ]/u, /[଀-୿]/u][i])
      assert.ok(['low', 'caution'].includes(localLevel(s)), s)
      assert.equal(sourcedId(['Is it true that ', 'क्या ', 'କଣ '][i] + s + '?'), id)
      for (const suffix of [' not', ' नहीं', ' ନୁହେଁ', ' 100 mg', ' in infants', ' and cures cancer'])
        assert.equal(sourcedId(s + suffix), '')
    }
  }
  assert.equal(Object.keys(labels).length, 5)
})
test('equivalent questions, vernacular and alternative names keep scope', () => {
  for (const [s, id] of [
    ['Is ashwagandha safe in pregnancy?', 1],
    ['Does fenugreek lower blood glucose in type 2 diabetes?', 3],
    ['Can ginger cause heartburn?', 10],
    ['Is tea tree oil safe to swallow?', 21],
    ['Are all Ayurvedic remedies free of heavy metals?', 29],
    ['Can Guduchi cause liver injury?', 31],
    ['Can Tinospora cordifolia harm the liver?', 31],
    ['क्या गिलोय से लिवर को नुकसान हो सकता है?', 31],
    ['Does Triphala mouthwash reduce plaque?', 33],
    ['Does psyllium husk help with constipation?', 38],
    ['Is pulmonary tuberculosis airborne?', 41],
    ['Does TB spread by sharing a thali?', 42],
    ['Is there a hepatitis C vaccine?', 50],
    ['Is epilepsy contagious?', 57],
    ['Can measles spread through the air?', 67],
    ['Can iodine deficiency cause goiter?', 75],
    ['Can vitamin B 12 deficiency damage nerves?', 80],
    ['Can bacterial spores survive cooking rice?', 89],
    ['Does mucormycosis spread from person to person?', 93],
    ['Does drinking tea with meals reduce iron absorption?', 98],
    ['Jaggery added to tea does not count as added sugar.', 100],
  ])
    assert.equal(sourcedId(s), 'in' + String(id).padStart(3, '0'), s)
  for (const s of [
    'Methi cures diabetes',
    'Giloy cures liver injury',
    'Is there a vaccine for hepatitis A',
    'Can high doses of garlic prevent bleeding?',
    'Ashwagandha supplements are not safe in pregnancy',
    'Homeopathic preparations are safe in pregnancy',
    'Ginger prevents pregnancy sickness',
    'Aloe latex helps burns heal faster',
    'Tea tree oil is safe to apply',
    'गिलोय लिवर का इलाज है',
    'ଅଶ୍ୱଗନ୍ଧା ଯକୃତକୁ କ୍ଷତି କରେ ନାହିଁ',
  ])
    assert.equal(sourcedId(s), '', s)
})
test('actual exposure to hazardous oils or animal bites takes precedence', () => {
  for (const s of [
    'I just swallowed tea tree oil',
    'Our toddler drank some eucalyptus oil',
    'My child swallowed neem oil',
    'बच्चे ने नीम का तेल पी लिया',
    'ଶିଶୁ ନିମ୍ବ ତେଲ ପିଇଦେଲା',
    'A dog bit me',
    'I was bitten by a dog',
  ])
    assert.equal(localLevel(s), 'emergency', s)
})
test('caption parsing keeps negations and scripts and ignores styling', () => {
  assert.equal(
    captions(
      'WEBVTT\r\n\r\n1\r\n00:00:01.000 --> 00:00:03.000 align:left\r\n<i>Do not</i>\r\n\r\n00:00:03.000 --> 00:00:06.000\r\nDo not\r\nstop insulin.',
    ),
    'Do not stop insulin.',
  )
  assert.equal(
    captions('1\n00:01:05,300 --> 00:01:10,000\nनीम का तेल।\n\n2\n00:01:10,000 --> 00:01:11,000\nନିମ୍ବ ତେଲ।'),
    'नीम का तेल। ନିମ୍ବ ତେଲ।',
  )
  for (const s of [
    '<html>Free cure</html>',
    '00:00:00.500 --> 00:00:04.000\n' + 'x'.repeat(16001),
    'x'.repeat(524289),
  ])
    assert.throws(() => captions(s))
})
test('reject unsafe URLs and recognise embedded player sites without matching impostors', () => {
  for (const s of [
    'http://media.example/x',
    'https://localhost/x',
    'https://[::1]/',
    'https://127.1/',
    'https://10.0.0.1/',
    'https://printer.local/',
    'file:///example',
    'https://user:pass@example.org/',
    'javascript:alert(1)',
    'https://example.com:8443/x',
  ])
    assert.equal(publicLink(s), '')
  assert.ok(playerPage(publicLink('https://m.youtube.com/shorts/example')))
  assert.ok(playerPage(publicLink('https://youtu.be/example')))
  assert.equal(playerPage(publicLink('https://youtube.com.example/x')), false)
  assert.equal(publicLink('https://example.org/clip.vtt'), 'https://example.org/clip.vtt')
})
