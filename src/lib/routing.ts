import { addDoc, collection } from 'firebase/firestore'
import type { GenerativeModel, GroundingMetadata, Part } from 'firebase/ai'
import { db, uidReady } from './firebase'

export type Source = 'on_device' | 'in_cloud'

export interface RouteEvent {
  task: string
  mode: string
  source: Source
  ms: number
  /** Size only. The content of a request is never logged. */
  chars: number
  at: number
}

type Listener = (events: RouteEvent[]) => void
let events: RouteEvent[] = []
const listeners = new Set<Listener>()

export function onRoutes(l: Listener) {
  listeners.add(l)
  l(events)
  return () => void listeners.delete(l)
}

function record(e: RouteEvent) {
  events = [e, ...events].slice(0, 50)
  listeners.forEach((l) => l(events))
  // Firebase AI monitoring shows nothing for on-device calls, so we keep our own log.
  if (db) {
    uidReady
      .then((uid) => {
        if (uid) return addDoc(collection(db!, 'users', uid, 'routes'), e)
      })
      .catch(() => {})
  }
}

/** Runs one request and records which side (device or cloud) actually answered. */
export async function run(
  task: string,
  mode: string,
  model: GenerativeModel,
  request: string | Array<string | Part>,
): Promise<{ text: string; source: Source; grounding?: GroundingMetadata }> {
  const chars = typeof request === 'string' ? request.length : request.map((p) => (typeof p === 'string' ? p.length : 0)).reduce((a, b) => a + b, 0)
  const t0 = performance.now()
  const result = await model.generateContent(request).catch((e: unknown) => {
    // The outgoing-data guard (public/guard-sw.js) refused the request. Say so in the reader's words.
    if (String(e instanceof Error ? e.message : e).includes('BLOCKED_BY_LETTERWISE_GUARD')) {
      throw new Error('Nothing was sent: the guard in your browser found a hidden detail in the request and stopped it. Check the hidden details and try again.', { cause: e })
    }
    throw e
  })
  const source: Source = result.response.inferenceSource ?? (mode.includes('cloud') ? 'in_cloud' : 'on_device')
  record({ task, mode, source, ms: Math.round(performance.now() - t0), chars, at: Date.now() })
  return { text: result.response.text(), source, grounding: result.response.candidates?.[0]?.groundingMetadata }
}

export type DeviceStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable'

/** Asks Chrome whether the built-in model can run here. */
export async function deviceStatus(): Promise<DeviceStatus> {
  const lm = (globalThis as { LanguageModel?: { availability: () => Promise<DeviceStatus> } }).LanguageModel
  if (!lm) return 'unavailable'
  try {
    return await lm.availability()
  } catch {
    return 'unavailable'
  }
}
