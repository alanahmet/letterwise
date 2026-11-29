// Checks of the cloud's answer that run on this device. Plain text processing: no model, no network.

const squash = (s: string) => s.replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * Checks a quote returned by the cloud against the letter, on this device.
 * A quote that is not literally in the letter is flagged rather than trusted.
 */
export function quoteIsInLetter(quote: string, redactedLetter: string): boolean {
  const letter = squash(redactedLetter)
  // A quote the model shortened with "…" counts only if every remaining piece is in the letter.
  const pieces = squash(quote)
    .split(/…|\.{3}/)
    .map((p) => p.replace(/^["'“”«» ]+|["'“”«».,;: ]+$/g, ''))
    .filter(Boolean)
  return pieces.length > 0 && pieces.join('').length >= 8 && pieces.every((p) => letter.includes(p))
}

// Month names in the letter languages Letterwise targets: English, German, Dutch, French, Spanish, Italian.
const MONTHS: string[][] = [
  ['january', 'jan', 'januar', 'jänner', 'januari', 'janvier', 'enero', 'gennaio'],
  ['february', 'feb', 'februar', 'februari', 'février', 'fevrier', 'febrero', 'febbraio'],
  ['march', 'mar', 'märz', 'maerz', 'maart', 'mars', 'marzo'],
  ['april', 'apr', 'avril', 'abril', 'aprile'],
  ['may', 'mai', 'mei', 'mayo', 'maggio'],
  ['june', 'jun', 'juni', 'juin', 'junio', 'giugno'],
  ['july', 'jul', 'juli', 'juillet', 'julio', 'luglio'],
  ['august', 'aug', 'augustus', 'août', 'aout', 'agosto'],
  ['september', 'sep', 'sept', 'septembre', 'septiembre', 'setiembre', 'settembre'],
  ['october', 'oct', 'oktober', 'okt', 'octobre', 'octubre', 'ottobre'],
  ['november', 'nov', 'novembre', 'noviembre'],
  ['december', 'dec', 'dezember', 'dez', 'décembre', 'decembre', 'diciembre', 'dicembre'],
]
const MONTH = new Map(MONTHS.flatMap((names, i) => names.map((n) => [n, i + 1] as const)))
const NAMES = [...MONTH.keys()].sort((a, b) => b.length - a.length).join('|')

const iso = (y: number, m: number, d: number) => {
  if (y < 100) y += 2000
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null
  const date = new Date(Date.UTC(y, m - 1, d))
  // 31.02. and the like are not dates.
  if (date.getUTCMonth() !== m - 1) return null
  return date.toISOString().slice(0, 10)
}

/**
 * Every calendar date written in a piece of text, as YYYY-MM-DD. A numeric date such as 03/04/2026
 * is day-first in most of Europe and month-first in the US, so both readings are returned.
 */
export function datesIn(text: string): string[] {
  const found = new Set<string>()
  const add = (v: string | null) => v && found.add(v)
  const t = text.toLowerCase()
  for (const m of t.matchAll(/(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g)) add(iso(+m[1], +m[2], +m[3]))
  for (const m of t.matchAll(/(?<![\d./-])(\d{1,2})[./-] ?(\d{1,2})[./-] ?(\d{4}|\d{2})(?![\d./-]\d)/g)) {
    add(iso(+m[3], +m[2], +m[1]))
    if (m[0].includes('/')) add(iso(+m[3], +m[1], +m[2]))
  }
  // 14 December 2026, 14. Dezember 2026, le 14 décembre 2026, 1er mars 2027, 14 de diciembre de 2026
  for (const m of t.matchAll(new RegExp(`(?<!\\d)(\\d{1,2})(?:\\.|er|e|º|°|st|nd|rd|th)?\\s+(?:de\\s+|di\\s+)?(${NAMES})\\.?,?\\s+(?:de\\s+|del\\s+)?(\\d{4})`, 'gu'))) {
    add(iso(+m[3], MONTH.get(m[2])!, +m[1]))
  }
  // December 14, 2026
  for (const m of t.matchAll(new RegExp(`(?<![\\p{L}])(${NAMES})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})`, 'gu'))) {
    add(iso(+m[3], MONTH.get(m[1])!, +m[2]))
  }
  return [...found]
}

/**
 * - `confirmed`: the quote is in the letter and, if the cloud gave an exact date, the same date is written in that quote.
 * - `quote-only`: the quote is in the letter but names no date itself (for example "within one month"), so an exact date cannot be confirmed.
 * - `date-differs`: the quote is in the letter but the date written there is not the one the cloud gave.
 * - `not-found`: the quote is not in the letter word for word.
 */
export type Check = 'confirmed' | 'quote-only' | 'date-differs' | 'not-found'

export interface Checked {
  status: Check
  /** For `date-differs`: the dates the letter itself gives in that sentence. */
  letterDates: string[]
}

/** Checks one claim of the cloud against the letter. `isoDate` is empty for a claim without an exact date. */
export function checkClaim(quote: string, isoDate: string, letter: string): Checked {
  if (!quote?.trim() || !quoteIsInLetter(quote, letter)) return { status: 'not-found', letterDates: [] }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate ?? '')) return { status: 'confirmed', letterDates: [] }
  const letterDates = datesIn(quote)
  if (letterDates.includes(isoDate)) return { status: 'confirmed', letterDates }
  return { status: letterDates.length ? 'date-differs' : 'quote-only', letterDates }
}

/** How much of an explanation could be confirmed on this device. */
export function tally(checks: Checked[]) {
  const confirmed = checks.filter((c) => c.status === 'confirmed' || c.status === 'quote-only').length
  return { confirmed, total: checks.length, wrongDates: checks.filter((c) => c.status === 'date-differs').length }
}
