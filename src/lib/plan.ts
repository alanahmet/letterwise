// Turns the cloud's explanation into a task list with due dates and reminders, on this device.
// A date is used only if the device confirmed it is written in the letter. No model, no network.
import { checkClaim } from './verify.ts'

export interface Task {
  id: string
  kind: 'step' | 'document'
  title: string
  /** Why a document is needed; empty for a step. */
  note: string
  /** YYYY-MM-DD, or empty when the letter gives no date the device could confirm. */
  due: string
  quote: string
}

export interface PlanInput {
  deadlines?: Array<{ what: string; isoDate: string; quote: string }>
  steps?: Array<{ action: string; quote: string; dueIsoDate?: string }>
  documents?: Array<{ name: string; why: string; quote: string }>
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
const hash = (s: string) => Math.abs([...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36)

/** The deadline dates the device found written in the letter, earliest first. */
export function confirmedDates(input: PlanInput, letter: string): string[] {
  return [
    ...new Set(
      (input.deadlines ?? [])
        .filter((d) => ISO.test(d.isoDate ?? '') && checkClaim(d.quote, d.isoDate, letter).status === 'confirmed')
        .map((d) => d.isoDate),
    ),
  ].sort()
}

/**
 * Documents to prepare first, then the steps. A task is due on the date the cloud gave only if that
 * date is a confirmed deadline; otherwise it is due by the earliest confirmed deadline, if there is one.
 */
export function buildPlan(input: PlanInput, letter: string): Task[] {
  const dates = confirmedDates(input, letter)
  const first = dates[0] ?? ''
  const documents = (input.documents ?? [])
    .filter((d) => d.name?.trim())
    .map((d): Task => ({ id: 'd' + hash(d.name), kind: 'document', title: d.name.trim(), note: d.why?.trim() ?? '', due: first, quote: d.quote ?? '' }))
  const steps = (input.steps ?? [])
    .filter((s) => s.action?.trim())
    .map((s): Task => ({
      id: 's' + hash(s.action),
      kind: 'step',
      title: s.action.trim(),
      note: '',
      due: dates.includes(s.dueIsoDate ?? '') ? s.dueIsoDate! : first,
      quote: s.quote ?? '',
    }))
  return [...documents, ...steps]
}

/** Whole days from `today` (YYYY-MM-DD) until `due`. Negative when the date has passed. */
export function daysUntil(due: string, today: string): number {
  return Math.round((Date.parse(due + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000)
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1')
const compact = (iso: string) => iso.replace(/-/g, '')
const dayAfter = (iso: string) => new Date(Date.parse(iso + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10)

/**
 * One calendar file for the whole letter: an all-day event on each confirmed deadline, carrying the
 * tasks still open for that date as a checklist, with reminders 7, 3 and 1 days before.
 */
export function planIcs(tasks: Task[], input: PlanInput, letter: string, summary: string, done: string[] = []): string | null {
  const dates = confirmedDates(input, letter)
  if (!dates.length) return null
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')
  const events = dates.flatMap((date) => {
    const what = (input.deadlines ?? []).filter((d) => d.isoDate === date).map((d) => d.what).join(' / ')
    const open = tasks.filter((t) => t.due === date && !done.includes(t.id))
    const list = open.map((t) => `[ ] ${t.title}`).join('\n')
    const alarm = (days: number) => ['BEGIN:VALARM', `TRIGGER:-P${days}D`, 'ACTION:DISPLAY', `DESCRIPTION:${esc(what)}`, 'END:VALARM']
    return [
      'BEGIN:VEVENT',
      `UID:${compact(date)}-${hash(what + summary)}@letterwise`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(date)}`,
      `DTEND;VALUE=DATE:${compact(dayAfter(date))}`,
      `SUMMARY:${esc(what)}`,
      `DESCRIPTION:${esc([summary, list].filter(Boolean).join('\n\n'))}`,
      ...alarm(7),
      ...alarm(3),
      ...alarm(1),
      'END:VEVENT',
    ]
  })
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Letterwise//EN', ...events, 'END:VCALENDAR'].join('\r\n')
}

// ---- The saved plan: kept in this browser only, so the app can remind the reader next time ----
export interface SavedPlan {
  title: string
  savedAt: string
  tasks: Array<Pick<Task, 'id' | 'title' | 'due' | 'kind'>>
  done: string[]
}

/** What to tell the reader when they come back: how many tasks are open and how soon the next is due. */
export function reminder(plan: SavedPlan, today: string): { open: number; nextDue: string; days: number | null; urgent: boolean } {
  const open = plan.tasks.filter((t) => !plan.done.includes(t.id))
  const nextDue = open.map((t) => t.due).filter(Boolean).sort()[0] ?? ''
  const days = nextDue ? daysUntil(nextDue, today) : null
  return { open: open.length, nextDue, days, urgent: days !== null && days <= 3 }
}
