import { getGenerativeModel, InferenceMode, Schema, type Part } from 'firebase/ai'
import { ai, configured, policy } from './firebase'
import { run, type Source } from './routing'
import { getDetector, leaks, type Entity } from './redact'
import { arm } from './guard'

export { quoteIsInLetter } from './verify'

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
  /** `dueIsoDate` is the deadline this step must be done by, copied from `deadlines`, or empty. */
  steps: Array<{ action: string; quote: string; dueIsoDate: string }>
  /** Papers the reader has to find, fill in, copy or write before they can answer. */
  documents: Array<{ name: string; why: string; quote: string }>
  fields: Array<{ label: string; howToFill: string }>
  warnings: string[]
  genuine: { verdict: Verdict; reasons: string[] }
  /** True when the reader would need rules that are not in the letter to answer it well. */
  lookupHelps: boolean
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
    steps: Schema.array({
      items: Schema.object({ properties: { action: Schema.string(), quote: Schema.string(), dueIsoDate: Schema.string() } }),
    }),
    documents: Schema.array({
      items: Schema.object({ properties: { name: Schema.string(), why: Schema.string(), quote: Schema.string() } }),
    }),
    fields: Schema.array({ items: Schema.object({ properties: { label: Schema.string(), howToFill: Schema.string() } }) }),
    warnings: Schema.array({ items: Schema.string() }),
    lookupHelps: Schema.boolean(),
    genuine: Schema.object({
      properties: {
        verdict: Schema.enumString({ enum: ['looks_routine', 'check_carefully', 'possible_scam'] }),
        reasons: Schema.array({ items: Schema.string() }),
      },
    }),
  },
})

/**
 * The gate every online request passes. First the page's own check, then the outgoing-data guard
 * is told which details must not leave, so the request is checked a second time on its way out.
 */
async function assertSafe(outgoing: string, entities: Entity[]) {
  // These messages are shown to the reader as they are.
  if (!configured) throw new Error('Explaining letters is not available right now. Nothing was sent.')
  if (!policy.cloudEnabled) throw new Error('Explaining letters is switched off at the moment. Nothing was sent.')
  const leaked = leaks(outgoing, entities)
  if (leaked.length) {
    throw new Error(
      `Nothing was sent: ${leaked.length} of your hidden details still ${leaked.length === 1 ? 'appears' : 'appear'} in the text. Check the hidden details and try again.`,
    )
  }
  await arm(entities.filter((e) => e.enabled).map((e) => e.text))
}

export async function explain(redacted: string, entities: Entity[], language: string): Promise<Explanation> {
  await assertSafe(redacted, entities)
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
- steps: concrete next steps in order, each one a single task the reader can tick off. "dueIsoDate" is the
  isoDate of the deadline that step must be done by, copied exactly from deadlines, or an empty string.
- documents: every paper the reader has to find, copy, fill in or write to answer this letter (for example a
  rental contract, bank statements, a signed form, a written reply), one entry per paper. "name" is the paper in
  ${language}, with the official word from the letter in brackets; "why" says in one short sentence what it is
  for or where to get it. Empty if the letter asks for no papers. Do not repeat these as steps one by one.
- For every deadline, step and document, "quote" must be one sentence or phrase copied word for word from the letter,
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
- lookupHelps: true when the reader has something to lose and the letter does not spell out their choices: it
  sets a deadline with consequences, demands money, refuses or reduces something, or the sender is doubtful, so
  knowing whether an extension, an objection or instalments are possible would change what they do.
  false for a letter that only informs, confirms, or asks for something simple with no consequences.
Explain only. Do not give legal advice.

LETTER:
${redacted}`
  const { text } = await run('Explain letter', 'only_in_cloud', model, prompt)
  return JSON.parse(text) as Explanation
}

// ---- Research: ONLY_IN_CLOUD with Google Search. The reader rarely knows what they may ask for,
// so the cloud looks up the rules behind the letter on official sites. Only the redacted text is
// sent, so the search queries the model writes cannot contain the reader's details. ----
export interface Research {
  /** What the rules behind this letter say, in the reader's language. */
  rules: Array<{ title: string; text: string }>
  /** Things the reader could write back. `intent` is fed to the reply draft as it is. */
  options: Array<{ label: string; text: string; intent: string }>
  /** Do the sender's contact details in the letter match the real authority's? */
  sender: { status: 'matches' | 'differs' | 'unknown'; text: string }
  sources: Array<{ title: string; uri: string }>
  /** Google's own "Search suggestions" markup, which must be shown with a grounded answer. */
  searchHtml: string
}

export async function research(redacted: string, entities: Entity[], summary: string, language: string): Promise<Research> {
  await assertSafe(redacted, entities)
  const model = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: policy.cloudModel, tools: [{ googleSearch: {} }] },
  })
  const { text, grounding } = await run(
    'Research rules',
    'only_in_cloud',
    model,
    `Someone who recently moved to a new country received the official letter below and does not know the rules
or how to answer. Personal data has been replaced by placeholders such as [NAME_1]; keep them as written and never
put them in a search. Use Google Search to look up, on official sources first (the authority's own website,
government portals, the text of the law): the rules or legal provisions this letter relies on, what the
recipient is allowed to do in response (for example ask for more time, object or appeal and within how long, pay in
instalments, send documents another way), and the sender's real contact details.
Answer in ${language}, simply, as JSON only, with no text around it:
{"rules":[{"title":"...","text":"..."}],
 "options":[{"label":"...","text":"...","intent":"..."}],
 "sender":{"status":"matches|differs|unknown","text":"..."}}
- rules: up to 4. "title" names the rule (keep the official name or paragraph in the original language); "text"
  says in one or two sentences what it means for the reader. Report what official sources say; do not advise.
- options: up to 4 things the reader could write back that the rules actually allow in this situation. "label" is
  3-5 words; "text" is one sentence on when this fits and any time limit; "intent" is one sentence in the first
  person stating that request, ready to be turned into a formal letter, naming the rule it relies on.
- sender: compare the address, phone, email or website in the letter with the authority's real ones.
  "matches" only if you found them and they agree; "differs" if they conflict; otherwise "unknown". Say which in one sentence.
- If the letter looks like a scam: options must be empty, rules should say what the real authority states about
  such messages, and sender should say how to reach the real authority.

WHAT THE LETTER IS: ${summary}

LETTER:
${redacted}`,
  )
  const parsed = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  const seen = new Set<string>()
  const sources = (grounding?.groundingChunks ?? [])
    .map((c) => ({ title: c.web?.title ?? '', uri: c.web?.uri ?? '' }))
    .filter((s) => /^https:\/\//.test(s.uri) && !seen.has(s.title || s.uri) && seen.add(s.title || s.uri))
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const list = (v: unknown) => (Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [])
  const status = str(parsed.sender?.status)
  return {
    rules: list(parsed.rules).map((r) => ({ title: str(r.title), text: str(r.text) })).filter((r) => r.text),
    options: list(parsed.options)
      .map((o) => ({ label: str(o.label), text: str(o.text), intent: str(o.intent) }))
      .filter((o) => o.label && o.intent),
    sender: { status: status === 'matches' || status === 'differs' ? status : 'unknown', text: str(parsed.sender?.text) },
    sources,
    searchHtml: grounding?.searchEntryPoint?.renderedContent ?? '',
  }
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
  /** Rules found by research(), so the reply can name the right provision. */
  rules = '',
): Promise<Reply> {
  await assertSafe(redacted + intent, entities)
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
${rules ? `
Rules that apply, looked up on official sources. Refer to one only where it supports what the reader asks:
${rules}
` : ''}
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
