import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkClaim, datesIn, quoteIsInLetter, tally } from '../src/lib/verify.ts'

const LETTER = `Bitte reichen Sie bis spätestens 14.12.2026 folgende Unterlagen ein:
Gegen diesen Bescheid können Sie innerhalb eines Monats nach Bekanntgabe Widerspruch erheben.
Vous devez répondre avant le 3 mars 2027. Payment is due on January 5, 2027.`

test('dates are read in the formats official letters use', () => {
  assert.deepEqual(datesIn('bis spätestens 14.12.2026'), ['2026-12-14'])
  assert.deepEqual(datesIn('uiterlijk 14-12-2026'), ['2026-12-14'])
  assert.deepEqual(datesIn('am 14. Dezember 2026'), ['2026-12-14'])
  assert.deepEqual(datesIn('avant le 1er mars 2027'), ['2027-03-01'])
  assert.deepEqual(datesIn('antes del 14 de diciembre de 2026'), ['2026-12-14'])
  assert.deepEqual(datesIn('entro il 14 dicembre 2026'), ['2026-12-14'])
  assert.deepEqual(datesIn('by December 14, 2026'), ['2026-12-14'])
  assert.deepEqual(datesIn('due 2026-12-14.'), ['2026-12-14'])
  assert.deepEqual(datesIn('on 03/04/2026').sort(), ['2026-03-04', '2026-04-03'])
  assert.deepEqual(datesIn('31.02.2026 and § 60 SGB I and 412,50 Euro'), [])
})

test('a deadline whose date is written in the quoted sentence is confirmed', () => {
  assert.equal(checkClaim('Bitte reichen Sie bis spätestens 14.12.2026 folgende Unterlagen ein:', '2026-12-14', LETTER).status, 'confirmed')
  assert.equal(checkClaim('Vous devez répondre avant le 3 mars 2027.', '2027-03-03', LETTER).status, 'confirmed')
})

test('a date the cloud changed is caught, and the letter’s own date is reported', () => {
  const c = checkClaim('Bitte reichen Sie bis spätestens 14.12.2026 folgende Unterlagen ein:', '2026-12-24', LETTER)
  assert.equal(c.status, 'date-differs')
  assert.deepEqual(c.letterDates, ['2026-12-14'])
})

test('a deadline given as a period cannot have its exact date confirmed', () => {
  const c = checkClaim('innerhalb eines Monats nach Bekanntgabe', '2026-12-23', LETTER)
  assert.equal(c.status, 'quote-only')
})

test('an invented or reworded quote is not found', () => {
  assert.equal(checkClaim('Bitte senden Sie die Unterlagen bis 14.12.2026', '2026-12-14', LETTER).status, 'not-found')
  assert.equal(quoteIsInLetter('Payment is due … January 5, 2027', LETTER), true)
  assert.equal(quoteIsInLetter('short', LETTER), false)
})

test('the tally counts what was confirmed and flags wrong dates', () => {
  const t = tally([
    checkClaim('Payment is due on January 5, 2027.', '2027-01-05', LETTER),
    checkClaim('Payment is due on January 5, 2027.', '2027-05-01', LETTER),
    checkClaim('never written', '', LETTER),
  ])
  assert.deepEqual(t, { confirmed: 1, total: 3, wrongDates: 1 })
})
