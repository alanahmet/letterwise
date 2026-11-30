import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPlan, confirmedDates, daysUntil, planIcs, reminder } from '../src/lib/plan.ts'

const LETTER = `Bitte reichen Sie bis spätestens 14.12.2026 folgende Unterlagen ein: Mietvertrag, Kontoauszüge der letzten drei Monate.
Die Zahlung ist bis zum 5. Januar 2027 fällig.`
const INPUT = {
  deadlines: [
    { what: 'Send the documents', isoDate: '2026-12-14', quote: 'Bitte reichen Sie bis spätestens 14.12.2026 folgende Unterlagen ein' },
    { what: 'Pay', isoDate: '2027-01-05', quote: 'Die Zahlung ist bis zum 5. Januar 2027 fällig.' },
    { what: 'Made up', isoDate: '2026-12-01', quote: 'Bitte reichen Sie bis spätestens 14.12.2026 folgende Unterlagen ein' },
  ],
  steps: [
    { action: 'Pay the amount', quote: 'Die Zahlung ist bis zum 5. Januar 2027 fällig.', dueIsoDate: '2027-01-05' },
    { action: 'Post the papers', quote: '', dueIsoDate: '2026-11-11' },
  ],
  documents: [{ name: 'Rental contract (Mietvertrag)', why: 'Proof of rent', quote: 'Mietvertrag' }],
}

test('only dates the device found in the letter become due dates', () => {
  assert.deepEqual(confirmedDates(INPUT, LETTER), ['2026-12-14', '2027-01-05'])
  const plan = buildPlan(INPUT, LETTER)
  assert.deepEqual(plan.map((t) => [t.kind, t.due]), [['document', '2026-12-14'], ['step', '2027-01-05'], ['step', '2026-12-14']])
})

test('a letter without a confirmed date gives tasks but no dates and no calendar file', () => {
  const input = { ...INPUT, deadlines: [INPUT.deadlines[2]] }
  assert.ok(buildPlan(input, LETTER).every((t) => t.due === ''))
  assert.equal(planIcs(buildPlan(input, LETTER), input, LETTER, 'A letter'), null)
})

test('the calendar file has one event per deadline, three reminders each, and only open tasks', () => {
  const plan = buildPlan(INPUT, LETTER)
  const ics = planIcs(plan, INPUT, LETTER, 'A letter; from the Jobcenter', [plan[2].id])!
  assert.equal(ics.match(/BEGIN:VEVENT/g)!.length, 2)
  assert.equal(ics.match(/BEGIN:VALARM/g)!.length, 6)
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261214') && ics.includes('DTEND;VALUE=DATE:20261215'))
  assert.ok(ics.includes('[ ] Rental contract (Mietvertrag)') && !ics.includes('Post the papers'))
  assert.ok(ics.includes(String.raw`A letter\; from the Jobcenter`))
})

test('the reminder counts open tasks and flags a date three days away or less', () => {
  const plan = buildPlan(INPUT, LETTER)
  const saved = { title: 'x', savedAt: '2026-11-30', tasks: plan, done: [plan[1].id] }
  assert.deepEqual(reminder(saved, '2026-11-30'), { open: 2, nextDue: '2026-12-14', days: 14, urgent: false })
  assert.equal(reminder(saved, '2026-12-12').urgent, true)
  assert.equal(daysUntil('2026-12-14', '2026-12-15'), -1)
})
