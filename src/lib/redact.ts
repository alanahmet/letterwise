import { getGenerativeModel, InferenceMode, type GenerativeModel } from 'firebase/ai'
import { ai, policy } from './firebase'
import { run } from './routing'

export type EntityType = 'NAME' | 'ADDRESS' | 'ID' | 'BIRTHDATE' | 'PHONE' | 'EMAIL' | 'ACCOUNT' | 'OTHER'
const TYPES: EntityType[] = ['NAME', 'ADDRESS', 'ID', 'BIRTHDATE', 'PHONE', 'EMAIL', 'ACCOUNT', 'OTHER']

export interface Entity {
  text: string
  type: EntityType
  placeholder: string
  enabled: boolean
  by: 'model' | 'rules' | 'you'
}

// ---- 1. Rules: a deterministic safety net that needs no model at all ----
// Dates are deliberately left alone here: deadlines must survive redaction.
const RULES: Array<[EntityType, RegExp]> = [
  ['EMAIL', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ['ACCOUNT', /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g],
  ['PHONE', /(?<![\w/])\+?\d[\d ().-]{7,16}\d(?![\w/])/g],
  // Mixed customer numbers such as 962D118734
  ['ID', /\b(?=[A-Z0-9]*[A-Z])(?=(?:[A-Z0-9]*\d){5})[A-Z0-9]{8,}\b/g],
  // French benefit numbers with a trailing key letter: 4471209 K
  ['ID', /\b\d{6,} ?[A-Z]\b(?! ?\p{L})/gu],
  // German tax numbers: 12/345/67890
  ['ID', /(?<![\d/])\d{2,3}\/\d{3,4}\/\d{4,5}(?![\d/])/g],
  ['ID', /\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]{2,}(?:-[A-Z0-9]{2,})+\b|\b[A-Z]{1,3}\d{5,}[A-Z]?\b|\b\d{6,}\b/g],
]

// The rules cover the letter languages Letterwise targets: English, German, Dutch, French, Spanish, Italian.
const BIRTH =
  /(?:date of birth|born|d\.?o\.?b\.?|geboren am|geburtsdatum|geb\.|geboortedatum|geboren op|n[ée]\(?e?\)? le|date de naissance|fecha de nacimiento|data di nascita)[^\d\n]{0,40}(\d{1,4}[./-]\d{1,2}[./-]\d{1,4})/gi
const TITLES =
  'Herrn?|Frau|Mr\\.?|Mrs\\.?|Ms\\.?|Miss|Dhr\\.?|Mevr\\.?|Mevrouw|Meneer|heer|Madame|Monsieur|Mme\\.?|Sr\\.?|Sra\\.?|Señora?|Sig\\.?|Sig\\.ra|Signora?'
const TITLE_ONLY = new RegExp(`^(?:${TITLES}|Sehr|Dear|Geachte|Beste|Estimad[oa]|Gentile|Ch[eè]re?)$`, 'u')
const NAME_WORD = "\\p{Lu}[\\p{L}'’-]+"
const PARTICLE = '(?:van|von|de|der|den|ten|zu|del|della|di|da|le|la|el|al)'
const SALUTED = new RegExp(
  `(?<![\\p{L}])(?:${TITLES})[ \\t]+((?:${NAME_WORD}[ \\t]+){0,2}(?:${PARTICLE}[ \\t]+){0,2}${NAME_WORD})`,
  'gu',
)
const POSTCODE_LINE = /^[ \t]*(?:\d{5}|\d{4} ?[A-Z]{2})[ \t]+\p{Lu}[\p{L} .'-]+$/u

type Found = Pick<Entity, 'text' | 'type'> & { enabled?: boolean }
const ANY_TITLE = new RegExp(`(?<![\\p{L}])(?:${TITLES})(?![\\p{L}])`, 'u')

function byRules(text: string): Found[] {
  const found: Found[] = []
  for (const [type, re] of RULES) {
    for (const m of text.matchAll(re)) {
      const t = m[0].trim()
      // A phone-shaped match that is really a date (2026-12-14, 14.12.2026) is not private.
      if (type === 'PHONE' && /^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/.test(t)) continue
      // An unbroken run of digits is an ID number (BSN, tax ID), not a phone number.
      found.push({ text: t, type: type === 'PHONE' && /^\d+$/.test(t) ? 'ID' : type })
    }
  }
  // A date is only private when the letter itself calls it a date of birth.
  for (const m of text.matchAll(BIRTH)) found.push({ text: m[1], type: 'BIRTHDATE' })

  // Names: whoever is addressed by title ("Sehr geehrte Frau X", "Geachte heer X", "Dear Ms X"),
  // then every fuller form of that surname elsewhere ("Amara X" in the address block).
  for (const m of text.matchAll(SALUTED)) {
    const name = m[1].trim()
    found.push({ text: name, type: 'NAME' })
    const surname = name.split(/[ \t]+/).pop()!
    // The surname on its own too (a signature line, a later mention).
    if (surname !== name && surname.length > 2) found.push({ text: surname, type: 'NAME' })
    const fuller = new RegExp(`(?:${NAME_WORD}[ \\t]+){1,2}${surname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gu')
    for (const f of text.matchAll(fuller)) {
      if (!TITLE_ONLY.test(f[0].split(/[ \t]+/)[0])) found.push({ text: f[0], type: 'NAME' })
    }
  }

  // Addresses: a "postcode city" line (12345 Berlin, 1234 AB Utrecht, 75011 Paris) and the street line above it.
  // A block that stands before the first form of address ("Frau", "De heer", "Madame") is the sender's
  // letterhead: it is listed but left unhidden, because the office's address is not private and helps the
  // explanation. The reader can still tick it.
  const firstTitle = text.search(ANY_TITLE)
  const lines = text.split('\n')
  let offset = 0
  lines.forEach((line, i) => {
    const start = offset
    offset += line.length + 1
    if (!POSTCODE_LINE.test(line)) return
    const enabled = !(firstTitle >= 0 && start < firstTitle)
    found.push({ text: line.trim(), type: 'ADDRESS', enabled })
    const street = lines[i - 1]?.trim()
    if (street && street.length < 60 && /\d/.test(street) && /\p{L}/u.test(street)) found.push({ text: street, type: 'ADDRESS', enabled })
  })
  return found
}

// ---- 2. On-device model: names, addresses and anything the rules cannot see ----
const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, type: { type: 'string', enum: TYPES } },
        required: ['text', 'type'],
      },
    },
  },
  required: ['items'],
}

let detector: GenerativeModel | null = null
/** ONLY_ON_DEVICE: this request carries the raw letter, so it must never reach the cloud. */
export function getDetector() {
  detector ??= getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { promptOptions: { responseConstraint: SCHEMA } },
  })
  return detector
}

const PROMPT = `You find personal data in a letter so it can be hidden. The letter may be in any language.
List every piece of text that identifies the RECIPIENT or another private person:
- NAME: names of private people (not the organisation that sent the letter)
- ADDRESS: home or postal addresses of private people
- ID: case, reference, tax, insurance, passport or customer numbers
- BIRTHDATE: dates of birth only. Never list deadlines or the letter date.
- PHONE, EMAIL, ACCOUNT (bank or card numbers)
- OTHER: employer, salary figure, medical detail or anything else that identifies the person
Copy each piece exactly as written in the letter. Return JSON: {"items":[{"text":"...","type":"NAME"}]}.

LETTER:
`

function chunks(text: string, size: number): string[] {
  const out: string[] = []
  let cur = ''
  for (const para of text.split(/\n{2,}/)) {
    if (cur && cur.length + para.length > size) {
      out.push(cur)
      cur = ''
    }
    cur += (cur ? '\n\n' : '') + para
    while (cur.length > size) {
      out.push(cur.slice(0, size))
      cur = cur.slice(size)
    }
  }
  if (cur.trim()) out.push(cur)
  return out
}

async function byModel(text: string): Promise<Array<Pick<Entity, 'text' | 'type'>>> {
  const found: Array<Pick<Entity, 'text' | 'type'>> = []
  for (const part of chunks(text, policy.localChunkChars)) {
    const { text: json } = await run('Find personal data', 'only_on_device', getDetector(), PROMPT + part)
    try {
      const items = JSON.parse(json.slice(json.indexOf('{'), json.lastIndexOf('}') + 1)).items
      for (const it of Array.isArray(items) ? items : []) {
        const t = String(it?.text ?? '').trim()
        // Keep only text that is literally in the letter: guards against invented output.
        if (t.length >= 2 && text.includes(t)) found.push({ text: t, type: TYPES.includes(it.type) ? it.type : 'OTHER' })
      }
    } catch {
      // A malformed chunk result is skipped; the rules pass and manual review still apply.
    }
  }
  return found
}

function number(text: string, found: Array<Found & { by: Entity['by'] }>): Entity[] {
  const seen = new Map<string, Entity>()
  const counters: Partial<Record<EntityType, number>> = {}
  for (const f of found) {
    if (seen.has(f.text)) continue
    // Skip a fragment that only ever appears inside something already being hidden (the digits
    // of an IBAN). A surname that also stands alone elsewhere is kept.
    const longer = found.filter((o) => o.text !== f.text && o.text.includes(f.text))
    if (longer.length && !longer.reduce((rest, o) => rest.split(o.text).join('\u0000'), text).includes(f.text)) continue
    const n = (counters[f.type] = (counters[f.type] ?? 0) + 1)
    seen.set(f.text, { ...f, placeholder: `[${f.type}_${n}]`, enabled: f.enabled ?? true })
  }
  return [...seen.values()]
}

/** Finds personal data. `useModel=false` gives the rules-only result (no on-device model). */
export async function detect(text: string, useModel: boolean): Promise<Entity[]> {
  const model = useModel ? (await byModel(text)).map((e) => ({ ...e, by: 'model' as const })) : []
  const rules = byRules(text).map((e) => ({ ...e, by: 'rules' as const }))
  return number(text, [...model, ...rules])
}

export function addManual(entities: Entity[], text: string): Entity[] {
  const t = text.trim()
  if (!t || entities.some((e) => e.text === t)) return entities
  const n = entities.filter((e) => e.type === 'OTHER').length + 1
  return [...entities, { text: t, type: 'OTHER', placeholder: `[OTHER_${n}]`, enabled: true, by: 'you' }]
}

const active = (entities: Entity[]) => entities.filter((e) => e.enabled).sort((a, b) => b.text.length - a.text.length)

/** Swaps every enabled entity for its placeholder. Longest first so partial matches cannot leak. */
export function redact(text: string, entities: Entity[]): string {
  let out = text
  for (const e of active(entities)) out = out.split(e.text).join(e.placeholder)
  return out
}

/** Puts the real values back. Runs locally on text returned from the cloud. */
export function restore(text: string, entities: Entity[]): string {
  let out = text
  for (const e of entities) out = out.split(e.placeholder).join(e.text)
  return out
}

/** Final gate before any cloud call: returns the values that would still leave the device. */
export function leaks(outgoing: string, entities: Entity[]): string[] {
  return active(entities).filter((e) => outgoing.includes(e.text)).map((e) => e.text)
}
