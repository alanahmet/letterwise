import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addManual, detectByRules, leaks, redact, restore } from '../src/lib/rules.ts'
import { SAMPLES } from '../src/sample.ts'

const german = SAMPLES.find((s) => s.label.startsWith('German'))!.text

test('the German sample: personal details go, the deadline and the office stay', () => {
  const entities = detectByRules(german)
  const out = redact(german, entities)
  for (const secret of ['Okonkwo-Reyes', 'Birkenweg 17', '962D118734', 'BG-55402-0019873', 'DE89 3704 0044 0532 0130 00', '04.09.1988']) {
    assert.ok(!out.includes(secret), `${secret} should be hidden`)
  }
  assert.ok(out.includes('14.12.2026'), 'the deadline must stay readable')
  assert.ok(out.includes('Jobcenter Lindenau'), 'the sender must stay readable')
  assert.ok(out.includes('Marktallee 12'), 'the office address is listed but left unhidden')
})

test('hiding and restoring gives the original letter back', () => {
  for (const { text } of SAMPLES) {
    const entities = detectByRules(text)
    assert.equal(restore(redact(text, entities), entities), text)
  }
})

test('nothing that is marked hidden is left in the outgoing text', () => {
  for (const { text } of SAMPLES) {
    const entities = detectByRules(text)
    assert.deepEqual(leaks(redact(text, entities), entities), [])
  }
})

test('a detail the reader adds by hand is hidden too', () => {
  const entities = addManual(detectByRules(german), 'Dellmoor Logistik GmbH')
  assert.ok(!redact(german, entities).includes('Dellmoor'))
})

test('a detail the reader switches off is sent as written and is not reported as a leak', () => {
  const entities = detectByRules(german).map((e) => (e.text === '962D118734' ? { ...e, enabled: false } : e))
  const out = redact(german, entities)
  assert.ok(out.includes('962D118734'))
  assert.deepEqual(leaks(out, entities), [])
})
