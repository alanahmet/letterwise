import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { configured, policy, policyReady } from './lib/firebase'
import { deviceStatus, onRoutes, type DeviceStatus, type RouteEvent, type Source } from './lib/routing'
import { addManual, detect, redact, restore, type Entity } from './lib/redact'
import { buildPlan, daysUntil, planIcs, reminder, type SavedPlan } from './lib/plan'
import { deadlineIcs, draftReply, explain, gist, prepareDevice, research, transcribe, type Explanation, type Reply, type Research, type Verdict } from './lib/assist'
import { onGuard, selfTest, type GuardEvent, type GuardState } from './lib/guard'
import { checkClaim, tally } from './lib/verify'
import { SAMPLES } from './sample'

// Languages people read, not the languages letters arrive in (the letter's language is detected).
const LANGUAGES: Array<[code: string, name: string]> = [
  ['en', 'English'], ['ar', 'Arabic'], ['uk', 'Ukrainian'], ['tr', 'Turkish'], ['pl', 'Polish'], ['ro', 'Romanian'],
  ['ru', 'Russian'], ['es', 'Spanish'], ['pt', 'Portuguese'], ['fr', 'French'], ['fa', 'Persian'], ['hi', 'Hindi'],
  ['ur', 'Urdu'], ['vi', 'Vietnamese'], ['zh', 'Chinese'], ['ti', 'Tigrinya'], ['so', 'Somali'],
]
const browserLanguage = () =>
  LANGUAGES.find(([code]) => navigator.language?.toLowerCase().startsWith(code))?.[1] ?? 'English'

function saveIcs(ics: string | null, name: string) {
  if (!ics) return
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  URL.revokeObjectURL(url)
}
const downloadIcs = (isoDate: string, title: string, details: string) =>
  saveIcs(deadlineIcs(isoDate, title, details), `deadline-${isoDate}.ics`)

// The plan for the last letter, kept in this browser only so the app can remind the reader next time.
const PLAN_KEY = 'letterwise.plan'
const today = () => new Date().toISOString().slice(0, 10)
function loadPlan(): SavedPlan | null {
  try {
    const plan = JSON.parse(localStorage.getItem(PLAN_KEY) ?? 'null')
    return plan && Array.isArray(plan.tasks) && Array.isArray(plan.done) ? plan : null
  } catch {
    return null
  }
}
function storePlan(plan: SavedPlan | null) {
  try {
    if (plan) localStorage.setItem(PLAN_KEY, JSON.stringify(plan))
    else localStorage.removeItem(PLAN_KEY)
  } catch {
    // Private windows may refuse storage; the plan still works for this visit.
  }
}
const dueLabel = (due: string) => {
  const days = daysUntil(due, today())
  return days < 0 ? `was due ${longDate(due)}` : days === 0 ? 'due today' : days === 1 ? 'due tomorrow' : `due ${longDate(due)}, in ${days} days`
}

function Badge({ source }: { source: Source | 'rules' }) {
  const label = source === 'on_device' ? 'On this device' : source === 'in_cloud' ? 'Online' : 'Basic check'
  return <span className={`badge ${source}`}>{label}</span>
}

// The activity list speaks to the reader: what happened and where, never internal task or mode names.
const STEP_LABEL: Record<string, string> = {
  'Read photo': 'Read your photo',
  'Find personal data': 'Found your personal details',
  'Quick gist': 'Wrote a short summary',
  'Explain letter': 'Explained your letter',
  'Research rules': 'Looked up the rules on official sites',
  'Draft reply': 'Drafted your reply',
}
// Every cloud request sends only the hidden version (assist.ts blocks it otherwise).
const WHERE_LABEL: Record<Source, string> = {
  on_device: 'Stayed on this device',
  in_cloud: 'Sent online, with your details hidden',
}

function duration(ms: number) {
  const s = Math.round(ms / 1000)
  if (s < 1) return 'Less than a second'
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`
  const m = Math.floor(s / 60)
  const rest = s % 60
  return `${m} minute${m === 1 ? '' : 's'}${rest ? ` ${rest} second${rest === 1 ? '' : 's'}` : ''}`
}

/** Oldest first. A long letter is checked in parts; back-to-back parts of one step show as one row. */
function activity(routes: RouteEvent[]) {
  const rows: Array<{ key: string; task: string; source: Source; ms: number; end: number }> = []
  for (const r of [...routes].reverse()) {
    const last = rows.at(-1)
    if (last && last.task === r.task && last.source === r.source && r.at - r.ms - last.end < 2000) {
      last.ms += r.ms
      last.end = r.at
    } else {
      rows.push({ key: `${r.at}-${r.task}`, task: r.task, source: r.source, ms: r.ms, end: r.at })
    }
  }
  return rows
}

/**
 * Google requires its "Search suggestions" to be shown, as provided, with any answer that used
 * Google Search. A shadow root keeps its styles and the page's styles apart.
 */
function SearchSuggestions({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = ref.current
    if (!host) return
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' })
    root.innerHTML = html
    root.querySelectorAll('a').forEach((a) => {
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
    })
  }, [html])
  return <div ref={ref} className="search-suggestions" />
}

const SENDER: Record<Research['sender']['status'], string> = {
  matches: 'The sender’s contact details match the official ones',
  differs: 'The sender’s contact details do not match the official ones',
  unknown: 'The sender’s contact details could not be confirmed',
}

/** Renders text with [PLACEHOLDER_1] tokens highlighted. */
function Marked({ text }: { text: string }) {
  const parts = text.split(/(\[[A-Z]+_\d+\])/g)
  return (
    <>
      {parts.map((p, i) => (/^\[[A-Z]+_\d+\]$/.test(p) ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>))}
    </>
  )
}

const VERDICTS: Record<Verdict, string> = {
  looks_routine: 'Reads like a routine official letter',
  check_carefully: 'Check this letter carefully',
  possible_scam: 'This may be a scam',
}

const longDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { dateStyle: 'long' })

/**
 * The sentence a claim rests on, checked against the letter on this device: the quote must be in
 * the letter word for word, and an exact date must be the date written in that sentence.
 */
function Evidence({ quote, letter, isoDate = '' }: { quote: string; letter: string; isoDate?: string }) {
  if (!quote?.trim()) return null
  const check = checkClaim(quote, isoDate, letter)
  if (check.status === 'not-found') {
    return <p className="src bad">Not found word for word in your letter, so check this yourself: “{quote}”</p>
  }
  if (check.status === 'date-differs') {
    return (
      <p className="src bad">
        This date does not match your letter. Your letter says {check.letterDates.map(longDate).join(' or ')}: “{quote}”
      </p>
    )
  }
  return (
    <details className="src">
      <summary>{isoDate && check.status === 'confirmed' ? 'Date found in your letter' : 'Found in your letter'}</summary>
      <blockquote>“{quote}”</blockquote>
      {isoDate && check.status === 'quote-only' && <small>The exact date is worked out from this sentence. It is not written in your letter.</small>}
    </details>
  )
}

const kb = (bytes: number) => (bytes < 1024 ? `${bytes} bytes` : `${(bytes / 1024).toFixed(1)} KB`)

/** What the outgoing-data guard has done, in the reader's words. */
function GuardLine({ event }: { event: GuardEvent }) {
  if (event.type === 'blocked') {
    return (
      <li className="stopped">
        {event.reason === 'not-armed'
          ? 'Stopped a request because the guard had no list of hidden details for it.'
          : `Stopped a request that contained ${event.found} hidden detail${event.found === 1 ? '' : 's'}. Nothing was sent.`}
      </li>
    )
  }
  return (
    <li>
      Checked {kb(event.bytes ?? 0)} before it left: none of your {event.checked} hidden detail{event.checked === 1 ? '' : 's'} in it
      {event.placeholders ? `, ${event.placeholders} placeholder${event.placeholders === 1 ? '' : 's'} in their place` : ''}.
    </li>
  )
}

const TYPE_LABEL: Record<Entity['type'], string> = {
  NAME: 'Name', ADDRESS: 'Address', ID: 'Number', BIRTHDATE: 'Birth date', PHONE: 'Phone', EMAIL: 'Email', ACCOUNT: 'Bank', OTHER: 'Other',
}
const STEPS = ['Your letter', 'Check', 'Understand']

const GUIDE: Array<{ title: string; text: string; where: Source }> = [
  { title: 'Paste your letter', text: 'In any language. A photo works too once the private model is on this device.', where: 'on_device' },
  { title: 'Your details are hidden here', text: 'Names, addresses and numbers are swapped for placeholders on this device. You see exactly what will be sent and can change it.', where: 'on_device' },
  { title: 'Get it explained in your language', text: 'Only the hidden version is sent online. You get the deadlines, the next steps, a scam check and a reply you can send.', where: 'in_cloud' },
]
const GUIDE_SEEN = 'letterwise-guide-seen'
const guideSeen = () => {
  try {
    return localStorage.getItem(GUIDE_SEEN) === '1'
  } catch {
    return true
  }
}

/** A short "how it works" pop-up: shown on the first visit and from the header button. */
function Guide({ onClose }: { onClose: () => void }) {
  const done = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    done.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="overlay" onClick={onClose}>
      <div className="guide" role="dialog" aria-modal="true" aria-labelledby="guide-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="guide-title">How Letterwise works</h2>
        <p className="lead">Understand an official letter without handing your personal details to an AI service.</p>
        <ol>
          {GUIDE.map((g, i) => (
            <li key={g.title}>
              <span className="n">{i + 1}</span>
              <div>
                <strong>{g.title}</strong> <Badge source={g.where} />
                <p>{g.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="hint">New here? Close this and click one of the sample letters to try it without a real document.</p>
        <div className="bar end">
          <span className="hint">Letterwise explains letters. It is not legal advice.</span>
          <button type="button" className="primary" ref={done} onClick={onClose}>Got it</button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [device, setDevice] = useState<DeviceStatus>('unavailable')
  const [progress, setProgress] = useState<number | null>(null)
  const [routes, setRoutes] = useState<RouteEvent[]>([])

  const [letter, setLetter] = useState('')
  const [language, setLanguage] = useState(browserLanguage)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [entities, setEntities] = useState<Entity[] | null>(null)
  const [detectedBy, setDetectedBy] = useState<Source | 'rules'>('rules')
  const [gistText, setGistText] = useState<string | null>(null)
  const [manual, setManual] = useState('')
  const [askDownload, setAskDownload] = useState(false)

  const [explanation, setExplanation] = useState<Explanation | null>(null)
  const [showReal, setShowReal] = useState(true)
  const [intent, setIntent] = useState('')
  const [reply, setReply] = useState<Reply | null>(null)
  const [rules, setRules] = useState<Research | null>(null)
  const [saved, setSaved] = useState<SavedPlan | null>(loadPlan)
  const fileRef = useRef<HTMLInputElement>(null)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [view, setView] = useState(1)
  const [guide, setGuide] = useState(() => !guideSeen())
  const [guardState, setGuardState] = useState<GuardState>('starting')
  const [guardEvents, setGuardEvents] = useState<GuardEvent[]>([])
  const [guardTest, setGuardTest] = useState<string | null>(null)
  useEffect(() => onGuard((state, events) => (setGuardState(state), setGuardEvents(events))), [])
  const closeGuide = useCallback(() => {
    setGuide(false)
    try {
      localStorage.setItem(GUIDE_SEEN, '1')
    } catch {
      // Storage can be blocked; the guide then simply shows again next time.
    }
  }, [])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  useEffect(() => {
    deviceStatus().then(setDevice)
    void policyReady
    return onRoutes(setRoutes)
  }, [])

  const canUseDevice = device !== 'unavailable'
  const outgoing = useMemo(() => (entities ? redact(letter, entities) : ''), [letter, entities])
  const show = (text: string) => (showReal && entities ? restore(text, entities) : text)

  async function guard(label: string, fn: () => Promise<void>) {
    setBusy(label)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  async function ensureDevice() {
    await prepareDevice((f) => setProgress(f))
    setDevice(await deviceStatus())
  }

  function reset(next: string) {
    setLetter(next)
    setEntities(null)
    setGistText(null)
    setExplanation(null)
    setReply(null)
    setRules(null)
    setError(null)
    setView(1)
  }

  const onScan = (file: File) =>
    guard('Reading the photo on this device…', async () => {
      await ensureDevice()
      reset(await transcribe(file))
    })

  // Chrome's built-in model is a multi-gigabyte download. Never start it without asking.
  const needsDownload = device === 'downloadable'
  const onHideClick = () => (needsDownload ? setAskDownload(true) : onHide(canUseDevice))

  const onHide = (wantModel: boolean) =>
    guard('Finding personal details on this device…', async () => {
      setAskDownload(false)
      setExplanation(null)
      setReply(null)
      setRules(null)
    setRules(null)
      setGistText(null)
      let useModel = wantModel
      if (useModel) {
        try {
          await ensureDevice()
        } catch {
          useModel = false
        }
      }
      setEntities(await detect(letter, useModel))
      setDetectedBy(useModel ? 'on_device' : 'rules')
      setView(2)
      if (useModel) gist(letter, language).then(setGistText).catch(() => {})
    })

  const onExplain = () =>
    guard('Explaining your letter…', async () => {
      if (!navigator.onLine) {
        throw new Error('There is no internet connection. Hiding your details works without one, but explaining the letter needs it. Your letter is still here.')
      }
      setExplanation(await explain(outgoing, entities!, language))
      setView(3)
    })

  const onReply = (wanted = intent) =>
    guard('Drafting a reply…', async () => {
      const found = rules?.rules.map((r) => `- ${r.title}: ${r.text}`).join('\n') ?? ''
      setReply(await draftReply(outgoing, entities!, wanted, explanation?.letterLanguage ?? '', language, found))
    })

  // Runs only when the reader asks for it: most letters are clear without a web search.
  const onResearch = () =>
    guard('Looking up the rules on official sites…', async () => {
      if (!navigator.onLine) throw new Error('There is no internet connection. Looking up the rules needs one.')
      try {
        setRules(await research(outgoing, entities!, explanation!.summary, language))
      } catch (e) {
        console.warn('Rules lookup failed', e)
        throw new Error('Looking up the rules did not work this time. Nothing else is affected: you can still write a reply below.', { cause: e })
      }
    })

  const toggle = (i: number) => {
    setEntities((es) => es!.map((e, j) => (j === i ? { ...e, enabled: !e.enabled } : e)))
    // The explanation was made from the previous outgoing text.
    setExplanation(null)
    setReply(null)
    setRules(null)
  }

  const hiddenValues = () => (entities ?? []).filter((e) => e.enabled).map((e) => e.text)
  const onGuardTest = async () => {
    setGuardTest('Testing…')
    const result = await selfTest(hiddenValues())
    setGuardTest(
      result === 'blocked'
        ? 'It works: a test request carrying a made-up hidden detail was stopped before it left.'
        : result === 'off'
          ? 'The guard is not running in this browser, so there was nothing to test.'
          : 'The test request was not stopped. Do not rely on the guard in this browser.',
    )
  }
  const downloadReceipt = () => {
    const receipt = {
      about: 'Letterwise receipt: what left this device. Sizes and fingerprints only; no letter text is recorded.',
      made: new Date().toISOString(),
      guard: guardState,
      requests: guardEvents,
      steps: routes.map(({ task, source, ms, chars, at }) => ({ step: STEP_LABEL[task] ?? task, where: WHERE_LABEL[source], ms, chars, at })),
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: 'letterwise-receipt.json' }).click()
    URL.revokeObjectURL(url)
  }

  // Every deadline and step the cloud gave, checked against the letter on this device.
  const checkedLetter = showReal ? letter : outgoing
  const facts = explanation
    ? tally([
        ...(explanation.deadlines ?? []).map((d) => checkClaim(show(d.quote), d.isoDate, checkedLetter)),
        ...(explanation.steps ?? []).map((st) => checkClaim(show(st.quote), '', checkedLetter)),
        ...(explanation.documents ?? []).map((d) => checkClaim(show(d.quote), '', checkedLetter)),
      ])
    : null

  // The task list: built on this device from the cloud's answer, using only dates found in the letter.
  // Placeholders are compared with the text that was sent, then shown with the reader's own details.
  const scam = explanation?.genuine?.verdict === 'possible_scam'
  const tasks = explanation ? buildPlan(explanation, outgoing) : []
  const planId = explanation ? explanation.summary.slice(0, 80) : ''
  const done = saved && saved.title === planId ? saved.done : []
  const openTasks = tasks.filter((t) => !done.includes(t.id))
  const planFile = explanation && !scam ? planIcs(tasks.map((t) => ({ ...t, title: show(t.title) })), { ...explanation, deadlines: explanation.deadlines?.map((d) => ({ ...d, what: show(d.what) })) }, outgoing, show(explanation.summary), done) : null
  function keepPlan(nextDone: string[]) {
    const plan: SavedPlan = { title: planId, savedAt: today(), done: nextDone, tasks: tasks.map((t) => ({ id: t.id, kind: t.kind, due: t.due, title: show(t.title) })) }
    storePlan(plan)
    setSaved(plan)
  }
  const toggleTask = (id: string) => keepPlan(done.includes(id) ? done.filter((d) => d !== id) : [...done, id])
  const remind = saved ? reminder(saved, today()) : null

  const reached = explanation ? 3 : entities ? 2 : 1
  const hiddenCount = entities?.filter((e) => e.enabled).length ?? 0
  const modeLabel = device === 'available' ? 'Private model ready' : canUseDevice ? 'Private model available' : 'Basic check only'
  const modeHelp =
    device === 'available'
      ? 'The AI built into Chrome is on this device and finds your personal details without sending them anywhere.'
      : canUseDevice
        ? 'The AI built into Chrome can be downloaded the first time you use it.'
        : 'This browser has no built-in AI. A basic check and your own review keep your details hidden.'

  return (
    <div className="page">
      <header>
        <div className="brand">
          <h1>Letterwise</h1>
          <p>Official letters, explained in your language. Your personal details stay on this device.</p>
        </div>
        <div className="pills">
          <button type="button" className="pill help" onClick={() => setGuide(true)}>How it works</button>
          <span className={`pill ${canUseDevice ? 'ok' : ''}`} title={modeHelp}>{modeLabel}</span>
          <span className={`pill net ${online ? 'ok' : 'offline'}`}>{online ? 'Connected' : 'No internet'}</span>
        </div>
      </header>

      <nav className="steps" aria-label="Progress">
        {STEPS.map((label, i) => (
          <button
            type="button"
            key={label}
            className={view === i + 1 ? 'current' : i + 1 < view ? 'done' : ''}
            disabled={i + 1 > reached || !!busy}
            aria-current={view === i + 1 ? 'step' : undefined}
            onClick={() => setView(i + 1)}
          >
            <span>{i + 1}</span> {label}
          </button>
        ))}
      </nav>

      {!configured && (
        <p className="notice">Explaining letters is not available right now. You can still hide your details.</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      <main>
        {view === 1 && saved && remind && remind.open > 0 && (
          <section className={`card reminder${remind.urgent ? ' urgent' : ''}`}>
            <div className="cardhead">
              <h2>{remind.open} {remind.open === 1 ? 'task' : 'tasks'} open from your last letter</h2>
              <Badge source="on_device" />
            </div>
            {remind.nextDue && <p className="lead">The next one is {dueLabel(remind.nextDue)}.</p>}
            <ul className="plan">
              {saved.tasks.filter((t) => !saved.done.includes(t.id)).map((t) => (
                <li key={t.id}>
                  <label>
                    <input type="checkbox" checked={false} onChange={() => { const next = { ...saved, done: [...saved.done, t.id] }; storePlan(next); setSaved(next) }} />
                    <span>{t.title}</span>
                  </label>
                </li>
              ))}
            </ul>
            <p className="src">Saved in this browser only. <button type="button" className="link" onClick={() => { storePlan(null); setSaved(null) }}>Forget this list</button></p>
          </section>
        )}
        {view === 1 && (
          <section className="card">
            <h2>Paste your letter</h2>
            <p className="lead">Any language. Nothing is sent anywhere until you have checked it.</p>
            <textarea
              value={letter}
              onChange={(e) => reset(e.target.value)}
              placeholder="Paste the text of the letter here…"
              rows={11}
              aria-label="Letter text"
            />
            <div className="samples">
              <span>No letter at hand? Try</span>
              {SAMPLES.map((s) => (
                <button type="button" key={s.label} className="link" onClick={() => reset(s.text)}>{s.label}</button>
              ))}
            </div>
            <div className="bar">
              <label className="lang">
                Explain it in
                <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                  {LANGUAGES.map(([code, name]) => <option key={code}>{name}</option>)}
                </select>
              </label>
              <button
                type="button"
                className="ghost"
                disabled={device !== 'available' || !!busy}
                title={device === 'available' ? 'The photo is read on this device and is not sent anywhere.' : 'Details in a photo cannot be hidden before sending, so photos are only read on this device. This needs the private model to be downloaded first.'}
                onClick={() => fileRef.current?.click()}
              >
                Scan a photo
              </button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => e.target.files?.[0] && onScan(e.target.files[0])} />
              <button type="button" className="primary" disabled={!letter.trim() || !!busy} onClick={onHideClick}>
                Hide my details
              </button>
            </div>
            {askDownload && (
              <div className="consent" role="dialog" aria-label="Download the private model?">
                <strong>Download the private model first?</strong>
                <p>
                  Finding names and addresses on this device uses the AI model built into Chrome: a one-time download of
                  roughly 4 GB, stored by Chrome. Without it, a basic check still hides numbers, emails and addresses.
                </p>
                <div className="bar">
                  <button type="button" className="ghost" onClick={() => onHide(false)}>Continue without it</button>
                  <button type="button" className="primary" onClick={() => onHide(true)}>Download and use it</button>
                </div>
              </div>
            )}
          </section>
        )}

        {view === 2 && entities && (
          <section className="card">
            <h2>Check what will be sent <Badge source={detectedBy} /></h2>
            <p className="lead">
              {hiddenCount} personal detail{hiddenCount === 1 ? '' : 's'} hidden. Nothing has left this device yet. This is
              exactly what will be sent online to explain your letter.
            </p>
            {gistText && <p className="gist"><Badge source="on_device" /> {gistText}</p>}
            <pre className="sheet"><Marked text={outgoing} /></pre>

            <h3>Hidden details <small>tap one to show or hide it</small></h3>
            <div className="chips">
              {entities.map((e, i) => (
                <button
                  type="button"
                  key={e.placeholder + e.text}
                  className={`chip ${e.enabled ? 'on' : 'off'}`}
                  aria-pressed={e.enabled}
                  title={e.enabled ? `Sent as ${e.placeholder}` : 'Sent as written'}
                  onClick={() => toggle(i)}
                >
                  <small>{TYPE_LABEL[e.type]}</small> {e.text}
                </button>
              ))}
              {entities.length === 0 && <span className="empty">Nothing detected.</span>}
            </div>
            {entities.some((e) => !e.enabled && e.by === 'rules') && (
              <p className="hint">Greyed-out items look like the sender's own address, which is not private.</p>
            )}
            {detectedBy === 'rules' && (
              <p className="hint">
                Only the basic check ran, so it can miss things like an employer or a name inside a sentence. Add anything else below.
              </p>
            )}
            <form
              className="bar"
              onSubmit={(ev) => {
                ev.preventDefault()
                setEntities(addManual(entities, manual))
                setManual('')
              }}
            >
              <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Hide something else, e.g. your employer" aria-label="Text to hide" />
              <button type="submit" className="ghost" disabled={!manual.trim()}>Hide</button>
            </form>
            <div className="bar end">
              <button type="button" className="ghost" onClick={() => setView(1)}>Back</button>
              <button type="button" className="primary" disabled={!!busy || !configured} onClick={onExplain}>
                Send and explain
              </button>
            </div>
          </section>
        )}

        {view === 3 && explanation && entities && (
          <>
            <section className="card" dir="auto">
              <div className="cardhead">
                <h2>What it means <Badge source="in_cloud" /></h2>
                <label className="switch">
                  <input type="checkbox" checked={showReal} onChange={(e) => setShowReal(e.target.checked)} />
                  Show my real details
                </label>
              </div>
              {explanation.genuine && (
                <details className={`genuine ${explanation.genuine.verdict}`} open={explanation.genuine.verdict !== 'looks_routine'}>
                  <summary>{VERDICTS[explanation.genuine.verdict] ?? VERDICTS.check_carefully}</summary>
                  {explanation.genuine.reasons?.length > 0 && (
                    <ul>{explanation.genuine.reasons.map((r, i) => <li key={i}>{show(r)}</li>)}</ul>
                  )}
                  <small>Based on the wording only. If in doubt, contact the sender through a number or website you find yourself.</small>
                </details>
              )}
              <p className="summary">{show(explanation.summary)}</p>
              {facts && facts.total > 0 && (
                <p className={`checked ${facts.confirmed < facts.total ? 'partly' : ''}`}>
                  <Badge source="on_device" /> {facts.confirmed} of {facts.total} facts found in your letter, checked on this device.
                  {facts.wrongDates > 0 && ` ${facts.wrongDates} date${facts.wrongDates === 1 ? ' does' : 's do'} not match your letter.`}
                </p>
              )}

              <div className="facts">
                <div>
                  <h3>What they want from you</h3>
                  <p>{show(explanation.whatTheyWant)}</p>
                </div>
                {explanation.deadlines?.length > 0 && (
                  <div>
                    <h3>Deadlines</h3>
                    <ul className="deadlines">
                      {explanation.deadlines.map((d, i) => (
                        <li key={i}>
                          <strong>{show(d.when)}</strong>
                          <span>{show(d.what)}</span>
                          {explanation.genuine?.verdict !== 'possible_scam' && deadlineIcs(d.isoDate, '', '') && checkClaim(show(d.quote), d.isoDate, checkedLetter).status !== 'date-differs' && (
                            <button type="button" className="link" onClick={() => downloadIcs(d.isoDate, show(d.what), show(explanation.summary))}>
                              Add to calendar
                            </button>
                          )}
                          <Evidence quote={show(d.quote)} letter={checkedLetter} isoDate={d.isoDate} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {tasks.length > 0 && (
                <>
                  <div className="planhead">
                    <h3>Your to-do list</h3>
                    <span className="src">{tasks.length - openTasks.length} of {tasks.length} done</span>
                  </div>
                  <ul className="plan">
                    {tasks.map((t) => (
                      <li key={t.id} className={done.includes(t.id) ? 'done' : ''}>
                        <label>
                          <input type="checkbox" checked={done.includes(t.id)} onChange={() => toggleTask(t.id)} />
                          <span>
                            {t.kind === 'document' && <em className="kind">Prepare</em>}
                            {show(t.title)}
                            {t.note && <small>{show(t.note)}</small>}
                            {t.due && !scam && <small className="due">{dueLabel(t.due)}</small>}
                          </span>
                        </label>
                        <Evidence quote={show(t.quote)} letter={checkedLetter} />
                      </li>
                    ))}
                  </ul>
                  <p className="planactions">
                    {planFile && (
                      <button type="button" className="ghost" onClick={() => { keepPlan(done); saveIcs(planFile, 'letterwise-plan.ics') }}>
                        Set reminders in my calendar
                      </button>
                    )}
                    <span className="src">
                      {planFile ? 'One calendar file with every deadline, the open tasks, and reminders 7, 3 and 1 days before. ' : ''}
                      Your list is kept in this browser only and shown again when you come back.
                    </span>
                  </p>
                </>
              )}
              {explanation.warnings?.length > 0 && (
                <>
                  <h3>Watch out</h3>
                  <ul className="warnings">{explanation.warnings.map((w, i) => <li key={i}>{show(w)}</li>)}</ul>
                </>
              )}
              {explanation.terms?.length > 0 && (
                <details className="more">
                  <summary>Words worth knowing{explanation.letterLanguage ? ` (${explanation.letterLanguage})` : ''}</summary>
                  <dl className="terms">
                    {explanation.terms.map((t, i) => (
                      <div key={i}><dt lang="">{show(t.term)}</dt><dd>{show(t.meaning)}</dd></div>
                    ))}
                  </dl>
                </details>
              )}
              {explanation.fields?.length > 0 && (
                <details className="more">
                  <summary>Filling in the form</summary>
                  <dl>
                    {explanation.fields.map((f, i) => (
                      <div key={i}><dt>{show(f.label)}</dt><dd>{show(f.howToFill)}</dd></div>
                    ))}
                  </dl>
                </details>
              )}
            </section>

            {rules && (
              <section className="card" dir="auto">
                <h2>Your options <Badge source="in_cloud" /></h2>
                <p className={`sender ${rules.sender.status}`}>
                  <strong>{SENDER[rules.sender.status]}.</strong> {show(rules.sender.text)}
                </p>
                {rules.rules.length > 0 && (
                  <>
                    <h3>What the rules say</h3>
                    <dl className="rules">
                      {rules.rules.map((r, i) => (
                        <div key={i}><dt>{show(r.title)}</dt><dd>{show(r.text)}</dd></div>
                      ))}
                    </dl>
                  </>
                )}
                {rules.options.length > 0 && (
                  <>
                    <h3>What you could write back</h3>
                    <ul className="options">
                      {rules.options.map((o, i) => (
                        <li key={i}>
                          <div>
                            <strong>{show(o.label)}</strong>
                            <span>{show(o.text)}</span>
                          </div>
                          <button
                            type="button"
                            className="ghost"
                            disabled={!!busy}
                            onClick={() => {
                              setIntent(o.intent)
                              void onReply(o.intent)
                            }}
                          >
                            Write this reply
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {rules.sources.length > 0 && (
                  <p className="sources">
                    <span>Looked up on:</span>
                    {rules.sources.map((s, i) => (
                      <a key={i} href={s.uri} target="_blank" rel="noopener noreferrer">{s.title || 'source'}</a>
                    ))}
                  </p>
                )}
                {rules.searchHtml && <SearchSuggestions html={rules.searchHtml} />}
                <small className="fineprint">
                  This comes from the web, not from your letter. Open the sources to check it. It is information, not legal advice.
                </small>
              </section>
            )}

            <section className="card" dir="auto">
              <h2>Write back</h2>
              <p className="lead">Say what you want in your own language. The reply is written in {explanation.letterLanguage || 'the language of the letter'}.</p>
              {!rules && policy.webLookup && (
                <p className={`lookup ${explanation.lookupHelps ? 'suggested' : ''}`}>
                  {explanation.lookupHelps
                    ? 'Not sure what you are allowed to ask for? The rules behind this letter can be looked up on official sites.'
                    : 'This letter looks clear as it is. You can still check the rules on official sites.'}{' '}
                  <button type="button" className="link" disabled={!!busy} onClick={onResearch}>Look up the rules</button>
                  <small>Only the version with your details hidden is used for the search.</small>
                </p>
              )}
              <div className="bar">
                <input value={intent} onChange={(e) => setIntent(e.target.value)} placeholder="For example: I need two more weeks" aria-label="What you want to say" />
                <button type="button" className="primary" disabled={!!busy} onClick={() => onReply()}>Draft a reply</button>
              </div>
              {reply && (
                <div className="replies">
                  <div>
                    <h3>Your reply <Badge source={reply.source} /></h3>
                    <pre className="sheet">{show(reply.letter)}</pre>
                  </div>
                  <div>
                    <h3>What it says</h3>
                    <pre className="sheet soft">{show(reply.meaning)}</pre>
                  </div>
                </div>
              )}
            </section>
            <div className="bar end">
              <button type="button" className="ghost" onClick={() => setView(2)}>Back</button>
              <button type="button" className="ghost" onClick={() => reset('')}>Start a new letter</button>
            </div>
          </>
        )}

        {busy && (
          <p className="busy" role="status">
            <span className="spin" aria-hidden="true" /> {busy} {progress !== null && progress < 1 && `Downloading the private model: ${Math.round(progress * 100)}%`}
          </p>
        )}
      </main>

      <section className="trail" aria-labelledby="trail-title">
        <h3 id="trail-title">What happened to your letter</h3>
        <p className="trail-note">Where each step happened. The words of your letter are never recorded here.</p>
        {routes.length === 0 ? (
          <p className="empty">Your letter has not been sent anywhere yet.</p>
        ) : (
          <ol>
            {activity(routes).map((s) => (
              <li key={s.key}>
                <span className="what">{STEP_LABEL[s.task] ?? s.task}</span>
                <span className={`where ${s.source}`}>{WHERE_LABEL[s.source]}</span>
                <span className="took">{duration(s.ms)}</span>
              </li>
            ))}
          </ol>
        )}
        <div className="guard">
          <p>
            <strong>Outgoing-data guard: {guardState === 'on' ? 'on' : guardState === 'off' ? 'not running' : 'starting'}.</strong>{' '}
            {guardState === 'off'
              ? 'This browser did not start it. The page’s own check still stops a hidden detail from being sent.'
              : 'A second, separate check in your browser reads every request before it leaves and stops any that contains a detail you chose to hide.'}
          </p>
          {guardEvents.length > 0 && <ul>{guardEvents.slice(0, 4).map((e) => <GuardLine key={`${e.at}-${e.type}-${e.sha256 ?? ''}`} event={e} />)}</ul>}
          <p className="guard-actions">
            <button type="button" className="link" onClick={onGuardTest}>Test the guard</button>
            {(guardEvents.length > 0 || routes.length > 0) && <button type="button" className="link" onClick={downloadReceipt}>Download a receipt</button>}
            {guardTest && <span role="status">{guardTest}</span>}
          </p>
        </div>
      </section>

      {guide && <Guide onClose={closeGuide} />}

      <footer>
        Letterwise explains letters. It does not fill in or submit forms for you and it is not legal advice. For decisions
        that matter, check with the sender or a qualified adviser.
      </footer>
    </div>
  )
}
