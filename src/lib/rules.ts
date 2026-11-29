// Everything in this file is plain text processing: no model, no network, no Firebase.
// That keeps it testable from the command line (see tests/ and bench/).

export type EntityType = 'NAME' | 'ADDRESS' | 'ID' | 'BIRTHDATE' | 'PHONE' | 'EMAIL' | 'ACCOUNT' | 'OTHER'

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
  // UK National Insurance numbers: QQ 12 34 56 C
  ['ID', /\b[A-Z]{2} ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/g],
  // German tax numbers: 12/345/67890
  ['ID', /(?<![\d/])\d{2,3}\/\d{3,4}\/\d{4,5}(?![\d/])/g],
  ['ID', /\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]{2,}(?:-[A-Z0-9]{2,})+\b|\b[A-Z]{1,3}\d{5,}[A-Z]?\b|\b\d{6,}\b/g],
]

// The rules cover the letter languages Letterwise targets: English, German, Dutch, French, Spanish, Italian.
const DATE = "\\d{1,4}[./-]\\d{1,2}[./-]\\d{1,4}|\\d{1,2}(?:\\.|er)? \\p{L}{3,10}\\.? \\d{4}"
const BIRTH = new RegExp(
  `(?:date of birth|born|d\\.?o\\.?b\\.?|geboren am|geburtsdatum|geb\\.|geboortedatum|geboren op|n[ée]\\(?e?\\)? le|date de naissance|fecha de nacimiento|nacid[oa] el|data di nascita|nat[oa] il)[^\\d\\n]{0,40}(${DATE})`,
  'giu',
)
const TITLES =
  'Herrn?|Frau|Mr\\.?|Mrs\\.?|Ms\\.?|Miss|Dhr\\.?|dhr\\.?|Mevr\\.?|mevr\\.?|Mevrouw|mevrouw|Meneer|meneer|heer|Madame|Monsieur|Mme\\.?|M\\.|Sr\\.?|Sra\\.?|Señora?|Sig\\.ra|Sig\\.?|Signora?'
const TITLE_ONLY = new RegExp(`^(?:${TITLES}|Sehr|Dear|Geachte|Beste|Estimad[oa]|Gentile|Egregio|Ch[eè]re?)$`, 'u')
const NAME_WORD = "\\p{Lu}[\\p{L}'’-]+"
const PARTICLE = '(?:van|von|de|der|den|ten|zu|del|della|di|da|le|la|el|al|bin|ben)'
const SALUTED = new RegExp(
  `(?<![\\p{L}])(?:${TITLES})[ \\t]+((?:${NAME_WORD}[ \\t]+){0,2}(?:${PARTICLE}[ \\t]+){0,2}${NAME_WORD})`,
  'gu',
)
// A greeting without a title: "Guten Tag Yusuf Demirtaş,", "Beste Fatima,", "Hola Valentina:".
const GREETED = new RegExp(
  `(?<![\\p{L}])(?:Guten Tag|Hallo|Liebe[rs]?|Beste|Dag|Hoi|Bonjour|Cher|Chère|Hola|Buenos días|Buongiorno|Ciao|Car[oa]|Dear|Hello|Hi)[ \\t]+((?:${NAME_WORD}|${PARTICLE})(?:[ \\t]+(?:${NAME_WORD}|${PARTICLE})){0,3})[ \\t]*[,:!\\n]`,
  'gu',
)
// A line that is a person's name and nothing else, as in an address block.
const NAME_LINE = new RegExp(`^(?:${NAME_WORD}|${PARTICLE})(?:[ \\t]+(?:${NAME_WORD}|${PARTICLE})){1,4}$`, 'u')
// Words that mark a line as an organisation, not a person.
const ORG =
  /amt\b|Amt\b|Jobcenter|Agentur|Kasse|Versicherung|Stadt|Behörde|Gemeinde|Office|Council|Department|Service|Team|Agency|Court|Gemeente|Belastingdienst|Ministerie|Caisse|Préfecture|Direction|Mairie|Tribunal|Agencia|Tesorería|Oficina|Ayuntamiento|Delegación|Agenzia|Questura|Comune|Sede|Ufficio|Bank|Banco|Banque|GmbH|Ltd|SARL|Srl|\bBV\b|\bSL\b|\bAG\b|\b[A-Z]{3,}\b/u
const POSTCODE = '(?:\\d{5}|\\d{4} ?[A-Z]{2})'
const UK_POSTCODE = '[A-Z]{1,2}\\d[A-Z\\d]? ?\\d[A-Z]{2}'
const CITY = "\\p{Lu}[\\p{L}'’-]+(?: \\p{Lu}[\\p{L}'’-]+){0,2}"
const POSTCODE_LINE = new RegExp(`^[ \\t]*(?:${POSTCODE}[ \\t]+\\p{Lu}[\\p{L} .'-]+|\\p{Lu}[\\p{L} .'-]+ ${UK_POSTCODE})$`, 'u')
// An address written on one line: "Ahornweg 4, 50667 Köln", "14 rue des Lilas, 69003 Lyon", "42 Canal Street, Manchester M1 3HZ".
const STREET = "(?:Flat \\d+\\p{L}?, )?(?:\\p{Lu}[\\p{L}.'’-]*(?: [\\p{L}.'’-]+){0,4} \\d+[\\p{L}\\d/-]{0,6}|\\d+[\\p{L}]?(?: bis| ter)?,? \\p{L}[\\p{L}.'’-]*(?: [\\p{L}.'’-]+){0,4})"
const INLINE_ADDRESS = new RegExp(`(${STREET}(?:, [^,\\n]{1,10})?), ((?:${POSTCODE} ${CITY})|(?:${CITY} ${UK_POSTCODE}))`, 'gu')

export type Found = Pick<Entity, 'text' | 'type'> & { enabled?: boolean }
const ANY_TITLE = new RegExp(`(?<![\\p{L}])(?:${TITLES})(?![\\p{L}])`, 'u')
const PARTICLE_ONLY = new RegExp(`^${PARTICLE}$`, 'u')
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function byRules(text: string): Found[] {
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

  // Names. Once a person's name is known, every form of it is hidden: the full name, the surname on
  // its own (a signature line, "Frau X"), the given name on its own ("Beste Fatima"), and fuller
  // forms of the surname elsewhere ("Amara X" in the address block).
  const addName = (full: string, enabled = true) => {
    const name = full.trim()
    const words = name.split(/[ \t]+/).filter((w) => !PARTICLE_ONLY.test(w))
    if (!words.length || TITLE_ONLY.test(words[0])) return
    found.push({ text: name, type: 'NAME', enabled })
    for (const w of words) if (w !== name && w.length > 2) found.push({ text: w, type: 'NAME', enabled })
    const surname = words[words.length - 1]
    const fuller = new RegExp(`(?:${NAME_WORD}[ \\t]+){1,2}(?:${PARTICLE}[ \\t]+){0,2}${escape(surname)}(?![\\p{L}])`, 'gu')
    for (const f of text.matchAll(fuller)) {
      const first = f[0].split(/[ \t]+/)[0]
      if (TITLE_ONLY.test(first)) continue
      found.push({ text: f[0], type: 'NAME', enabled })
      if (first.length > 2 && !ORG.test(first)) found.push({ text: first, type: 'NAME', enabled })
    }
  }
  // Whoever is addressed by title ("Sehr geehrte Frau X", "Geachte heer X", "Dear Ms X") or greeted by name.
  for (const m of text.matchAll(SALUTED)) addName(m[1])
  for (const m of text.matchAll(GREETED)) if (!ANY_TITLE.test(m[1]) && !/^(?:Sir|Madam|Customer|Client)/.test(m[1])) addName(m[1])

  // Addresses: a "postcode city" line (12345 Berlin, 1234 AB Utrecht, 75011 Paris, Leeds LS1 4AP) and the
  // street line above it. A block that stands before the first form of address ("Frau", "De heer",
  // "Madame") is the sender's letterhead: it is listed but left unhidden, because the office's address is
  // not private and helps the explanation. The reader can still tick it.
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
    if (!(street && street.length < 60 && /\d/.test(street) && /\p{L}/u.test(street))) return
    found.push({ text: street, type: 'ADDRESS', enabled })
    // The line above the street is who lives there, unless it reads like an organisation.
    const who = lines[i - 2]?.trim().replace(new RegExp(`^(?:${TITLES})[ \\t]+`, 'u'), '')
    if (who && enabled && NAME_LINE.test(who) && !ORG.test(who)) addName(who)
  })
  for (const m of text.matchAll(INLINE_ADDRESS)) {
    found.push({ text: m[1].trim(), type: 'ADDRESS' })
    found.push({ text: m[2].trim(), type: 'ADDRESS' })
  }
  return found
}

export function number(text: string, found: Array<Found & { by: Entity['by'] }>): Entity[] {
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

/** The rules-only result: what is found with no on-device model at all. */
export function detectByRules(text: string): Entity[] {
  return number(text, byRules(text).map((e) => ({ ...e, by: 'rules' as const })))
}

export function addManual(entities: Entity[], text: string): Entity[] {
  const t = text.trim()
  if (!t || entities.some((e) => e.text === t)) return entities
  const n = entities.filter((e) => e.type === 'OTHER').length + 1
  return [...entities, { text: t, type: 'OTHER', placeholder: `[OTHER_${n}]`, enabled: true, by: 'you' }]
}

const active = (entities: Entity[]) => entities.filter((e) => e.enabled).sort((a, b) => b.text.length - a.text.length)

// A short value ("Wei", "Mei") must stand on its own to count: it must not be cut out of a longer
// word ("Weitere"). A longer value is matched wherever it appears, so "Lohmanns" still loses "Lohmann".
const SHORT = 5
const WORD = /[\p{L}\p{N}]/u
function occurrences(text: string, value: string): number[] {
  const at: number[] = []
  for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + value.length)) {
    if (value.length < SHORT && (WORD.test(text[i - 1] ?? '') || WORD.test(text[i + value.length] ?? ''))) continue
    at.push(i)
  }
  return at
}

/** Swaps every enabled entity for its placeholder. Longest first so partial matches cannot leak. */
export function redact(text: string, entities: Entity[]): string {
  let out = text
  for (const e of active(entities)) {
    const at = occurrences(out, e.text)
    for (let k = at.length - 1; k >= 0; k--) out = out.slice(0, at[k]) + e.placeholder + out.slice(at[k] + e.text.length)
  }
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
  return active(entities).filter((e) => occurrences(outgoing, e.text).length > 0).map((e) => e.text)
}
