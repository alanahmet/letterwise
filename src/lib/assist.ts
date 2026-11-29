import { getGenerativeModel, InferenceMode, Schema, type Part } from 'firebase/ai'
import { ai, configured, policy } from './firebase'
import { run, type Source } from './routing'
import { getDetector, leaks, type Entity } from './redact'

/** Downloads/warms the built-in model. Must be called from a user gesture (Chrome rule). */
export function prepareDevice(onProgress?: (fraction: number) => void) {
  return getDetector().initializeDeviceModel(onProgress)
}

// ---- Photo to text: ONLY_ON_DEVICE, because a photo cannot be redacted first ----
export async function transcribe(file: File): Promise<string> {
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onloadend = () => resolve(String(r.result).split(',')[1])
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
  const model = getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE })
  const image: Part = { type: 'inlineData', inlineData: { data, mimeType: file.type } }
  const { text } = await run('Read photo', 'only_on_device', model, [
    'Transcribe all the text in this photo of a letter or form exactly as written. Output only the text.',
    image,
  ])
  return text.trim()
}

// ---- Gist: ONLY_ON_DEVICE on the raw letter, so it works offline and before consent ----
export async function gist(letter: string, language: string): Promise<string> {
  const model = getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE })
  const { text } = await run(
    'Quick gist',
    'only_on_device',
    model,
    `The letter below may be in another language. In two short sentences in ${language}, say what it is about and whether it needs action soon.\n\nLETTER:\n${letter.slice(0, 6000)}`,
  )
  return text.trim()
}

// ---- Explanation: ONLY_IN_CLOUD, and only ever given the redacted text ----
export type Verdict = 'looks_routine' | 'check_carefully' | 'possible_scam'

export interface Explanation {
  summary: string
  whatTheyWant: string
  /** `quote` is the sentence of the letter the claim rests on, so the reader can check it. */
  /** Language the letter is written in, as detected by the cloud model (e.g. "German"). */
  letterLanguage: string
  /** Official terms kept in the original language with a plain meaning, e.g. "Mahnung". */
  terms: Array<{ term: string; meaning: string }>
  /** `isoDate` is YYYY-MM-DD when the letter gives an exact date, otherwise empty. */
  deadlines: Array<{ what: string; when: string; isoDate: string; quote: string }>
  steps: Array<{ action: string; quote: string }>
  fields: Array<{ label: string; howToFill: string }>
  warnings: string[]
  genuine: { verdict: Verdict; reasons: string[] }
}

const explanationSchema = Schema.object({
  properties: {
    summary: Schema.string(),
    whatTheyWant: Schema.string(),
    letterLanguage: Schema.string(),
    terms: Schema.array({ items: Schema.object({ properties: { term: Schema.string(), meaning: Schema.string() } }) }),
    deadlines: Schema.array({
      items: Schema.object({
        properties: { what: Schema.string(), when: Schema.string(), isoDate: Schema.string(), quote: Schema.string() },
      }),
    }),
    steps: Schema.array({ items: Schema.object({ properties: { action: Schema.string(), quote: Schema.string() } }) }),
    fields: Schema.array({ items: Schema.object({ properties: { label: Schema.string(), howToFill: Schema.string() } }) }),
    warnings: Schema.array({ items: Schema.string() }),
    genuine: Schema.object({
      properties: {
        verdict: Schema.enumString({ enum: ['looks_routine', 'check_carefully', 'possible_scam'] }),
        reasons: Schema.array({ items: Schema.string() }),
      },
    }),
  },
})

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

function assertSafe(outgoing: string, entities: Entity[]) {
  // These messages are shown to the reader as they are.
  if (!configured) throw new Error('Explaining letters is not available right now. Nothing was sent.')
  if (!policy.cloudEnabled) throw new Error('Explaining letters is switched off at the moment. Nothing was sent.')
  const leaked = leaks(outgoing, entities)
  if (leaked.length) {
    throw new Error(
      `Nothing was sent: ${leaked.length} of your hidden details still ${leaked.length === 1 ? 'appears' : 'appear'} in the text. Check the hidden details and try again.`,
    )
  }
}

export async function explain(redacted: string, entities: Entity[], language: string): Promise<Explanation> {
  assertSafe(redacted, entities)
  const model = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: policy.cloudModel,
      generationConfig: { responseMimeType: 'application/json', responseSchema: explanationSchema },
    },
  })
  const prompt = `You help people who have moved to a new country understand official letters written in a
language they do not read well yet. Personal data has been replaced by placeholders such as [NAME_1] or [ID_2].
Keep every placeholder exactly as written; never guess what it stands for.
Write simply, for someone unfamiliar with this country's bureaucracy. Answer in ${language}, except where told otherwise.
- letterLanguage: the language the letter is written in, as an English word (e.g. "German")
- summary: what this letter is and who sent it, in 2-3 plain sentences
- whatTheyWant: what the sender expects the reader to do
- terms: up to 6 official words or phrases from the letter that a newcomer would not know. "term" stays in the
  letter's language exactly as written; "meaning" explains it in ${language}, including what it implies in practice
- deadlines: each deadline and what it is for (empty if none). "when" is the date written out in ${language};
  "isoDate" is YYYY-MM-DD if the letter states an exact date, otherwise an empty string. Today is ${new Date().toISOString().slice(0, 10)}.
- steps: concrete next steps in order
- For every deadline and step, "quote" must be one sentence or phrase copied word for word from the letter,
  in the letter's own language, that the claim is based on. Do not translate or shorten it. Never invent a quote.
- fields: for a form, each field to fill in and how; refer to the reader's own data by placeholder
- warnings: consequences of not acting, fees, or anything unusual
- genuine: does this read like a routine official letter? Use "possible_scam" for pressure to pay immediately,
  unusual payment methods (gift cards, crypto, wire to a person), threats of arrest, requests for passwords or
  PINs, or links that do not match the sender. Use "check_carefully" when something is odd but not conclusive.
  Give short reasons. You only see the text, so say when the sender should be verified through an official channel.
- If the verdict is "possible_scam": say so in the first sentence of the summary, do not present the sender as a
  real authority, do not list paying or sending codes as a step, and make the steps about not paying, not sharing
  anything, and checking with the real authority through contact details the reader finds independently.
  Give no isoDate for the scammer's deadlines.
Explain only. Do not give legal advice.

LETTER:
${redacted}`
  const { text } = await run('Explain letter', 'only_in_cloud', model, prompt)
  return JSON.parse(text) as Explanation
}

// ---- Reply draft: PREFER_IN_CLOUD. The reply is written in the letter's language, which the reader
// may not be able to check, so the stronger cloud model goes first. The input is already redacted,
// so falling back to the on-device model (offline, cloud unavailable) is safe too. ----
export interface Reply {
  /** The reply, in the language of the original letter. */
  letter: string
  /** The same reply in the reader's language, so they know what they are sending. */
  meaning: string
  source: Source
}

const REPLY_JSON = {
  type: 'object',
  properties: { letter: { type: 'string' }, meaning: { type: 'string' } },
  required: ['letter', 'meaning'],
}

export async function draftReply(
  redacted: string,
  entities: Entity[],
  intent: string,
  letterLanguage: string,
  language: string,
): Promise<Reply> {
  assertSafe(redacted + intent, entities)
  const model = getGenerativeModel(ai, {
    mode: InferenceMode.PREFER_IN_CLOUD,
    inCloudParams: {
      model: policy.cloudModel,
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: Schema.object({ properties: { letter: Schema.string(), meaning: Schema.string() } }),
      },
    },
    onDeviceParams: { promptOptions: { responseConstraint: REPLY_JSON } },
  })
  const { text, source } = await run(
    'Draft reply',
    'prefer_in_cloud',
    model,
    `Write a short, polite, formally correct reply to the official letter below.
What the reader wants to say (they may have written it in ${language}): ${intent || 'acknowledge the letter and confirm they will respond in time'}.
- "letter": the reply in ${letterLanguage || 'the language of the letter'}, using the conventions of official correspondence there.
  Layout: the reader's own name and address first (the person the original letter was addressed to), then the
  office's name and address, then today's date (${new Date().toISOString().slice(0, 10)}, in the local date format), the reference numbers, a subject line,
  the salutation, the body, the closing and the reader's name. Address a named caseworker by title and surname
  only. Ask for nothing the reader did not say; invent no facts, dates or reasons beyond what they wrote.
- "meaning": a faithful translation of that reply into ${language}.
Keep placeholders such as [NAME_1] exactly as written in both. Return JSON: {"letter":"...","meaning":"..."}.

LETTER:
${redacted}`,
  )
  const parsed = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  return { letter: String(parsed.letter ?? ''), meaning: String(parsed.meaning ?? ''), source }
}

/** Builds an all-day calendar event (.ics) for a deadline, entirely on this device. */
export function deadlineIcs(isoDate: string, title: string, details: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null
  const day = isoDate.replace(/-/g, '')
  const next = new Date(Date.parse(isoDate + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10).replace(/-/g, '')
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Letterwise//EN',
    'BEGIN:VEVENT',
    `UID:${day}-${Math.abs(hash(title))}@letterwise`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
    `DTSTART;VALUE=DATE:${day}`,
    `DTEND;VALUE=DATE:${next}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(details)}`,
    'BEGIN:VALARM',
    'TRIGGER:-P3D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)
