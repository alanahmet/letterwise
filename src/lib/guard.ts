// The page's side of the outgoing-data guard (public/guard-sw.js).

export interface GuardEvent {
  type: 'passed' | 'blocked'
  host: string
  at: number
  /** passed: size of what was sent, how many hidden details it was checked for, and a fingerprint of it. */
  bytes?: number
  checked?: number
  placeholders?: number
  sha256?: string
  /** blocked: how many hidden details were in the request. Never the details themselves. */
  found?: number
  reason?: 'hidden-detail' | 'not-armed'
}

export type GuardState = 'starting' | 'on' | 'off'

type Listener = (state: GuardState, events: GuardEvent[]) => void
let state: GuardState = 'starting'
let events: GuardEvent[] = []
const listeners = new Set<Listener>()
const emit = () => listeners.forEach((l) => l(state, events))

export function onGuard(l: Listener) {
  listeners.add(l)
  l(state, events)
  return () => void listeners.delete(l)
}

const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined

async function start() {
  if (!sw) {
    state = 'off'
    return emit()
  }
  sw.addEventListener('message', (e) => {
    const data = e.data as (GuardEvent & { source?: string }) | undefined
    if (data?.source !== 'letterwise-guard') return
    const { source: _source, ...event } = data
    events = [event, ...events].slice(0, 30)
    emit()
  })
  const update = () => {
    state = sw.controller ? 'on' : 'off'
    emit()
  }
  sw.addEventListener('controllerchange', update)
  try {
    await sw.register('/guard-sw.js', { type: 'module', scope: '/' })
    await sw.ready
    // On the very first visit the worker takes control a moment after it activates.
    if (!sw.controller) await new Promise<void>((done) => (sw.addEventListener('controllerchange', () => done(), { once: true }), setTimeout(done, 3000)))
  } catch (e) {
    console.warn('The outgoing-data guard could not start', e)
  }
  update()
}
const started = start()

function ask<T>(message: unknown): Promise<T | null> {
  const worker = sw?.controller
  if (!worker) return Promise.resolve(null)
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(null), 2000)
    channel.port1.onmessage = (e) => (clearTimeout(timer), resolve(e.data as T))
    worker.postMessage(message, [channel.port2])
  })
}

/**
 * Tells the guard which details must not leave. Called before every online request, because the
 * browser may have restarted the worker since the last one. Resolves to true once the guard holds the list.
 */
export async function arm(hidden: string[]): Promise<boolean> {
  await started
  const reply = await ask<{ armed: boolean }>({ type: 'arm', hidden })
  const armed = Boolean(reply?.armed)
  if (armed !== (state === 'on')) {
    state = armed ? 'on' : 'off'
    emit()
  }
  return armed
}

/**
 * Proves the guard works, with a made-up value instead of a real detail: marks the value as hidden,
 * then tries to send it. The request goes to this site's own address and must come back refused.
 */
export async function selfTest(hidden: string[]): Promise<'blocked' | 'not-blocked' | 'off'> {
  const canary = `LETTERWISE-CANARY-${crypto.randomUUID()}`
  if (!(await arm([...hidden, canary]))) return 'off'
  try {
    const res = await fetch('/guard-self-test', { method: 'POST', body: JSON.stringify({ text: `Test line\n${canary}\nend` }) })
    const blocked = res.status === 403 && (await res.text()).includes('BLOCKED_BY_LETTERWISE_GUARD')
    return blocked ? 'blocked' : 'not-blocked'
  } catch {
    return 'not-blocked'
  } finally {
    await arm(hidden)
  }
}
