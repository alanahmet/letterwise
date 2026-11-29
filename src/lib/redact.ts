import { getGenerativeModel, InferenceMode, type GenerativeModel } from 'firebase/ai'
import { ai, policy } from './firebase'
import { run } from './routing'
import { byRules, number, type Entity, type EntityType } from './rules'

export { addManual, leaks, redact, restore, type Entity, type EntityType } from './rules'

const TYPES: EntityType[] = ['NAME', 'ADDRESS', 'ID', 'BIRTHDATE', 'PHONE', 'EMAIL', 'ACCOUNT', 'OTHER']

// ---- 1. Rules: a deterministic safety net that needs no model at all (rules.ts) ----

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

/** Finds personal data. `useModel=false` gives the rules-only result (no on-device model). */
export async function detect(text: string, useModel: boolean): Promise<Entity[]> {
  const model = useModel ? (await byModel(text)).map((e) => ({ ...e, by: 'model' as const })) : []
  const rules = byRules(text).map((e) => ({ ...e, by: 'rules' as const }))
  return number(text, [...model, ...rules])
}

