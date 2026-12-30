import {makeIndex} from '../src/semantic.ts'
import {statement} from '../src/scope.ts'
import {readFileSync as read} from 'node:fs'
import {createHash} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'

const json=f=>JSON.parse(read(f,'utf8'))
const folder='public/semantic/'
const meta=json(folder+'index.json'),topics=json(folder+'topics.json').topics,weights=read(folder+'mini.bin')
const index=makeIndex(meta,topics,new Int8Array(weights),json('src/shapes.json'))
test('pinned vectors and real topic origins',()=>{
 assert.equal(createHash('sha256').update(weights).digest('hex'),meta.hash)
 assert.ok(topics.length>=1000)
 assert.ok(topics.every(([,url])=>/^https:\/\/medlineplus\.gov\/[a-z0-9-]+\.html$/.test(url)))
 assert.equal(meta.groups.length,21)
 assert.ok(meta.groups.every(g=>g.phrases.length>=3))
 assert.ok(Object.values(json('src/briefs.json')).every(b=>b.answers.length===3&&['www.who.int','www.nccih.nih.gov','www.mayoclinic.org','www.cdc.gov','www.cancer.gov','ods.od.nih.gov'].includes(new URL(b.url).hostname)))
})
for (const [text,id] of Object.entries({
 'Does too much sodium push up blood pressure?':'salt',
 'Going for a daily stroll benefits the heart':'walking',
 'Can ascorbic acid ward off the sniffles?':'vitamin-c',
 'Do antibiotics work against influenza?':'flu',
 'Can ginger relieve morning sickness?':'ginger',
 'Do vaccines cause autism?':'vaccines',
 'Does cinnamon cure diabetes?':'cinnamon',
 'Can garlic lower blood pressure?':'garlic',
 'Does melatonin help jet lag?':'melatonin',
 'Drinking coffee helps hydration':'hydration',
 'Can turmeric cure cancer?':'turmeric',
 'Does smoking cause lung cancer?':'smoking',
 'Apple cider vinegar helps weight loss':'vinegar',
 'How does creatine boost sprint performance?':'creatine',
}))test('alternate wording / '+text,()=>assert.equal(index.lookup(text).found,id))
for(const text of ['Vaccines do not cause autism','Do vaccines prevent autism?','Walking worsens heart health','Walking cures heart disease','No study found that vitamin C prevents a cold','Vitamin C shortens the common cold','Vitamin D prevents colds','Does ginger ease nausea after chemotherapy?','Do antibiotics cure pneumonia?','Does 5 mg of melatonin always prevent jet lag?','Does low sodium increase blood pressure?','Lowering salt intake raises blood pressure','Salt lowers blood pressure','Does garlic raise blood pressure?','Does lung cancer cause smoking?','Does stopping smoking cause lung cancer?','Can coffee cure cancer?','Can apple cider vinegar cure diabetes?','Cinnamon reverses diabetes in children','Does yoga help anxiety?','a new claim nobody has seen'])test('preserve scope / '+text,()=>assert.equal(index.lookup(text).found,undefined))
test('retain topic boundaries and relevant public links',()=>{
 assert.equal(index.lookup('Can high sodium intake raise blood pressure?').related.some(t=>t.name==='Low Blood Pressure'),false)
 assert.ok(index.lookup('Magnesium for migraine headaches').related.some(t=>t.name==='Migraine'))
})
test('preserve modality and refuse negative or open questions',()=>{
 assert.equal(statement('Can yoga ease anxiety?'),'yoga can ease anxiety')
 assert.equal(statement('Does yoga reduce anxiety?'),'yoga reduces anxiety')
 assert.equal(statement('Does yoga not reduce anxiety?'),'')
 assert.equal(statement('How safe is this?'),'')
})
