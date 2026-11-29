import assert from 'node:assert/strict'
import { test } from 'node:test'
// @ts-expect-error plain JavaScript shared with the service worker
import { contains, countPlaceholders, findLeaks } from '../public/guard-core.js'
import { detectByRules, redact } from '../src/lib/rules.ts'
import { SAMPLES } from '../src/sample.ts'

/** A request body shaped like the one the Firebase AI SDK sends. */
const body = (text: string) => JSON.stringify({ contents: [{ role: 'user', parts: [{ text: `Explain this letter.\n\nLETTER:\n${text}` }] }] })

test('a hidden detail in a JSON body is found, also at the start of a line', () => {
  const b = body('Frau\nAmara Okonkwo-Reyes\nBirkenweg 17')
  assert.deepEqual(findLeaks(b, 'https://x.example/v1', ['Amara Okonkwo-Reyes', 'Birkenweg 17']), ['Amara Okonkwo-Reyes', 'Birkenweg 17'])
})

test('a body with only placeholders passes', () => {
  const b = body('Frau\n[NAME_1]\n[ADDRESS_1]\nKundennummer: [ID_1]')
  assert.deepEqual(findLeaks(b, 'https://x.example/v1', ['Amara Okonkwo-Reyes', '962D118734']), [])
  assert.equal(countPlaceholders(b), 3)
})

test('a short name is not confused with part of a longer word', () => {
  assert.equal(contains('The quality of the personal data', 'Ali'), false)
  assert.equal(contains('the letter for Ali, born in 1990', 'Ali'), true)
  assert.equal(contains('reference 1234567', '3456'), false)
})

test('details are found in form-encoded bodies and in the address of a request', () => {
  assert.deepEqual(findLeaks('q=Amara+Okonkwo-Reyes&x=1', 'https://x.example/', ['Amara Okonkwo-Reyes']), ['Amara Okonkwo-Reyes'])
  assert.deepEqual(findLeaks('', 'https://x.example/?iban=DE89%203704%200044', ['DE89 3704 0044']), ['DE89 3704 0044'])
})

test('extra spaces do not hide a detail', () => {
  assert.deepEqual(findLeaks(body('IBAN DE89  3704   0044'), '', ['DE89 3704 0044']), ['DE89 3704 0044'])
})

for (const sample of SAMPLES) {
  test(`sample "${sample.label}": the raw letter is blocked, the hidden version passes`, () => {
    const entities = detectByRules(sample.text)
    const hidden = entities.filter((e) => e.enabled).map((e) => e.text)
    assert.ok(hidden.length > 0)
    assert.ok(findLeaks(body(sample.text), '', hidden).length > 0, 'raw letter must be blocked')
    assert.deepEqual(findLeaks(body(redact(sample.text, entities)), '', hidden), [])
  })
}
