import test from 'node:test'
import assert from 'node:assert/strict'
import {directScope} from '../src/scope.ts'
const cold=(sentence,kind='review')=>directScope('Vitamin C prevents colds','vitamin C common cold',sentence,kind,.95)
test('strong similarity cannot substitute for the correct endpoint or intervention',()=>{
 assert.equal(cold('Vitamin C reduced the severity of common colds.'),false)
 assert.equal(cold('Vitamin D reduced the incidence of common colds.'),false)
 assert.equal(cold('The effect of vitamin C on preventing the common cold was investigated.'),false)
 assert.equal(cold('Vitamin C significantly reduced the incidence of common colds in athletes.'),false)
 assert.equal(cold('Vitamin C significantly reduced the incidence of common colds.','other'),false)
 assert.equal(cold('Vitamin C did not reduce the incidence of common colds.'),true)
})
test('check for special populations, numeric claims and study design',()=>{
 const sentence='Ginger reduced postoperative nausea compared with placebo.'
 assert.equal(directScope('Ginger reduces nausea','ginger nausea',sentence,'review',.91),false)
 assert.equal(directScope('Ginger reduces postoperative nausea','ginger postoperative nausea',sentence,'trial',.93),true)
 assert.equal(directScope('Ginger reduces postoperative nausea','ginger postoperative nausea',sentence,'observational',.93),false)
 assert.equal(directScope('Ginger reduces postoperative nausea by 45%','ginger postoperative nausea',sentence,'trial',.93),false)
})
