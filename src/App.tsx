import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { configured, policyReady } from './lib/firebase'
import { deviceStatus, onRoutes, type DeviceStatus, type RouteEvent, type Source } from './lib/routing'
import { addManual, detect, redact, restore, type Entity } from './lib/redact'
import { deadlineIcs, draftReply, explain, gist, prepareDevice, quoteIsInLetter, transcribe, type Explanation, type Reply, type Verdict } from './lib/assist'
import { SAMPLES } from './sample'

// Languages people read, not the languages letters arrive in (the letter's language is detected).
const LANGUAGES: Array<[code: string, name: string]> = [
  ['en', 'English'], ['ar', 'Arabic'], ['uk', 'Ukrainian'], ['tr', 'Turkish'], ['pl', 'Polish'], ['ro', 'Romanian'],
  ['ru', 'Russian'], ['es', 'Spanish'], ['pt', 'Portuguese'], ['fr', 'French'], ['fa', 'Persian'], ['hi', 'Hindi'],
  ['ur', 'Urdu'], ['vi', 'Vietnamese'], ['zh', 'Chinese'], ['ti', 'Tigrinya'], ['so', 'Somali'],
]
const browserLanguage = () =>
  LANGUAGES.find(([code]) => navigator.language?.toLowerCase().startsWith(code))?.[1] ?? 'English'

function downloadIcs(isoDate: string, title: string, details: string) {
  const ics = deadlineIcs(isoDate, title, details)
  if (!ics) return
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `deadline-${isoDate}.ics` })
  a.click()
  URL.revokeObjectURL(url)
}

function Badge({ source }: { source: Source | 'rules' }) {
  const label = source === 'on_device' ? 'On this device' : source === 'in_cloud' ? 'Cloud' : 'Rules only'
  return <span className={`badge ${source}`}>{label}</span>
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

/** The sentence a claim rests on, checked against the letter on this device. */
function Evidence({ quote, letter }: { quote: string; letter: string }) {
  if (!quote?.trim()) return null
  const found = quoteIsInLetter(quote, letter)
  return (
    <blockquote className={found ? 'evidence' : 'evidence unverified'}>
      <span>{found ? 'From your letter' : 'Not found word for word in your letter, so check this yourself'}</span>
      “{quote}”
    </blockquote>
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
  const fileRef = useRef<HTMLInputElement>(null)
  const [online, setOnline] = useState(() => navigator.onLine)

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
    guard('Finding personal details…', async () => {
      setAskDownload(false)
      setExplanation(null)
      setReply(null)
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
      if (useModel) gist(letter, language).then(setGistText).catch(() => {})
    })

  const onExplain = () =>
    guard('Asking the cloud model…', async () => {
      if (!navigator.onLine) {
        throw new Error('You are offline. Hiding your details works without a connection; the explanation needs one. Your letter is still here.')
      }
      setExplanation(await explain(outgoing, entities!, language))
    })

  const onReply = () =>
    guard('Drafting a reply…', async () => {
      setReply(await draftReply(outgoing, entities!, intent, explanation?.letterLanguage ?? '', language))
    })

  const toggle = (i: number) => setEntities((es) => es!.map((e, j) => (j === i ? { ...e, enabled: !e.enabled } : e)))

  return (
    <div className="page">
      <header>
        <div>
          <h1>Letterwise</h1>
          <p className="tagline">Official letters in a language you are still learning, explained in yours. Your name, address and numbers never leave this device.</p>
        </div>
        <div className={`status ${canUseDevice ? 'ok' : 'off'}`}>
          <strong>{canUseDevice ? 'Private mode ready' : 'Private mode unavailable'}</strong>
          <span>
            {device === 'available' && 'Built-in model is on this device.'}
            {(device === 'downloadable' || device === 'downloading') && 'Built-in model downloads on first use.'}
            {device === 'unavailable' && 'No built-in model here: rules and your own review protect your details.'}
          </span>
          <span className={`net ${online ? 'on' : 'offline'}`}>
            {online ? 'Online: only the text you approve is sent' : 'Offline: hiding details still works'}
          </span>
        </div>
      </header>

      {!configured && (
        <p className="notice">
          No Firebase project is connected yet, so the cloud steps are off. On-device steps still work. See the README to
          add your project keys.
        </p>
      )}

      <main>
        <div className="flow">
          <section className="card">
            <h2><span className="num">1</span> Your letter or form</h2>
            <textarea
              value={letter}
              onChange={(e) => reset(e.target.value)}
              placeholder="Paste the letter here, in whatever language it is written…"
              rows={10}
              aria-label="Letter text"
            />
            <div className="row">
              <select
                className="samples"
                value=""
                aria-label="Try a sample letter"
                onChange={(e) => e.target.value && reset(SAMPLES[Number(e.target.value)].text)}
              >
                <option value="">Try a sample letter…</option>
                {SAMPLES.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}
              </select>
              <button
                type="button"
                className="ghost"
                disabled={device !== 'available' || !!busy}
                title={device === 'available' ? '' : 'A photo cannot be redacted first, so it is only read by the on-device model once that is downloaded.'}
                onClick={() => fileRef.current?.click()}
              >
                Scan a photo
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png"
                hidden
                onChange={(e) => e.target.files?.[0] && onScan(e.target.files[0])}
              />
              <label className="lang">
                Explain in
                <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                  {LANGUAGES.map(([code, name]) => <option key={code}>{name}</option>)}
                </select>
              </label>
              <button type="button" className="primary" disabled={!letter.trim() || !!busy} onClick={onHideClick}>
                Hide my details
              </button>
            </div>
            {askDownload && (
              <div className="consent" role="dialog" aria-label="Download the private model?">
                <strong>Download the private model first?</strong>
                <p>
                  Finding names and addresses on this device uses Chrome's built-in AI model. It is a one-time download
                  of roughly 4 GB, stored by Chrome and reused by other sites. Without it, only pattern rules run
                  (emails, phone and ID numbers) and you hide names yourself.
                </p>
                <div className="row">
                  <button type="button" className="ghost" onClick={() => onHide(false)}>Continue without it</button>
                  <button type="button" className="primary" onClick={() => onHide(true)}>Download and use it</button>
                </div>
              </div>
            )}
          </section>

          {busy && (
            <p className="busy" role="status">
              {busy} {progress !== null && progress < 1 && `Downloading model ${Math.round(progress * 100)}%`}
            </p>
          )}
          {error && <p className="error" role="alert">{error}</p>}

          {entities && (
            <section className="card">
              <h2><span className="num">2</span> Check what will be sent <Badge source={detectedBy} /></h2>
              {gistText && (
                <p className="gist"><Badge source="on_device" /> {gistText}</p>
              )}
              {detectedBy === 'rules' && (
                <p className="hint">
                  Only pattern rules ran: numbers, emails, the person the letter is addressed to and postcode
                  addresses. Other names, employers and details in running text can be missed without the built-in
                  model, so read the text below and add anything that should stay private.
                </p>
              )}
              <p className="hint">Nothing has left this device yet. This is the exact text the cloud model will receive:</p>
              <pre className="outgoing"><Marked text={outgoing} /></pre>

              <h3>Hidden details ({entities.filter((e) => e.enabled).length})</h3>
              {entities.some((e) => !e.enabled && e.by === 'rules') && (
                <p className="hint">Unticked lines look like the sender's own address, which is not private. Tick them to hide them too.</p>
              )}
              <ul className="entities">
                {entities.map((e, i) => (
                  <li key={e.placeholder + e.text}>
                    <label>
                      <input type="checkbox" checked={e.enabled} onChange={() => toggle(i)} />
                      <span className="val">{e.text}</span>
                      <span className="arrow">→</span>
                      <code>{e.placeholder}</code>
                      <small>{e.by === 'model' ? 'found on-device' : e.by === 'rules' ? 'pattern rule' : 'added by you'}</small>
                    </label>
                  </li>
                ))}
                {entities.length === 0 && <li className="empty">Nothing detected.</li>}
              </ul>
              <form
                className="row"
                onSubmit={(ev) => {
                  ev.preventDefault()
                  setEntities(addManual(entities, manual))
                  setManual('')
                }}
              >
                <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Hide something else, e.g. your employer" aria-label="Text to hide" />
                <button type="submit" className="ghost" disabled={!manual.trim()}>Hide this too</button>
                <button type="button" className="primary" disabled={!!busy || !configured} onClick={onExplain}>
                  Send and explain
                </button>
              </form>
            </section>
          )}

          {explanation && entities && (
            <section className="card" dir="auto">
              <h2><span className="num">3</span> What it means <Badge source="in_cloud" /></h2>
              <label className="switch">
                <input type="checkbox" checked={showReal} onChange={(e) => setShowReal(e.target.checked)} />
                Show my real details (put back on this device)
              </label>
              {explanation.genuine && (
                <div className={`genuine ${explanation.genuine.verdict}`}>
                  <strong>{VERDICTS[explanation.genuine.verdict] ?? VERDICTS.check_carefully}</strong>
                  {explanation.genuine.reasons?.length > 0 && (
                    <ul>{explanation.genuine.reasons.map((r, i) => <li key={i}>{show(r)}</li>)}</ul>
                  )}
                  <small>Based on the wording only. If in doubt, contact the sender through a number or website you find yourself.</small>
                </div>
              )}
              <p className="summary">{show(explanation.summary)}</p>
              <h3>What they want from you</h3>
              <p>{show(explanation.whatTheyWant)}</p>
              {explanation.deadlines?.length > 0 && (
                <>
                  <h3>Deadlines</h3>
                  <ul className="deadlines">
                    {explanation.deadlines.map((d, i) => (
                      <li key={i}>
                        <strong>{show(d.when)}</strong> {show(d.what)}
                        {explanation.genuine?.verdict !== 'possible_scam' && deadlineIcs(d.isoDate, '', '') && (
                          <button type="button" className="ghost small" onClick={() => downloadIcs(d.isoDate, show(d.what), show(explanation.summary))}>
                            Add to calendar
                          </button>
                        )}
                        <Evidence quote={show(d.quote)} letter={showReal ? letter : outgoing} />
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {explanation.terms?.length > 0 && (
                <>
                  <h3>Words worth knowing{explanation.letterLanguage ? ` (${explanation.letterLanguage})` : ''}</h3>
                  <dl className="terms">
                    {explanation.terms.map((t, i) => (
                      <div key={i}><dt lang="">{show(t.term)}</dt><dd>{show(t.meaning)}</dd></div>
                    ))}
                  </dl>
                </>
              )}
              {explanation.steps?.length > 0 && (
                <>
                  <h3>What to do next</h3>
                  <ol>
                    {explanation.steps.map((s, i) => (
                      <li key={i}>
                        {show(s.action)}
                        <Evidence quote={show(s.quote)} letter={showReal ? letter : outgoing} />
                      </li>
                    ))}
                  </ol>
                </>
              )}
              {explanation.fields?.length > 0 && (
                <>
                  <h3>Filling in the form</h3>
                  <dl>
                    {explanation.fields.map((f, i) => (
                      <div key={i}><dt>{show(f.label)}</dt><dd>{show(f.howToFill)}</dd></div>
                    ))}
                  </dl>
                </>
              )}
              {explanation.warnings?.length > 0 && (
                <>
                  <h3>Watch out</h3>
                  <ul className="warnings">{explanation.warnings.map((w, i) => <li key={i}>{show(w)}</li>)}</ul>
                </>
              )}

              <h3>Write back</h3>
              <div className="row">
                <input value={intent} onChange={(e) => setIntent(e.target.value)} placeholder="Say it in your own language, e.g. ask for two more weeks" aria-label="What you want to say" />
                <button type="button" className="primary" disabled={!!busy} onClick={onReply}>Draft a reply</button>
              </div>
              {reply && (
                <>
                  <p className="hint">
                    <Badge source={reply.source} /> Written in {explanation.letterLanguage || 'the letter’s language'}. Your details were
                    filled in on this device.
                  </p>
                  <pre className="reply" dir="auto">{show(reply.letter)}</pre>
                  <h3>What your reply says</h3>
                  <pre className="reply meaning" dir="auto">{show(reply.meaning)}</pre>
                </>
              )}
            </section>
          )}
        </div>

        <aside className="card log">
          <h2>Where each step ran</h2>
          <p className="hint">Sizes and timings only. The content of your letter is never logged.</p>
          {routes.length === 0 && <p className="empty">No requests yet.</p>}
          <ul>
            {routes.map((r) => (
              <li key={r.at + r.task}>
                <div><strong>{r.task}</strong><Badge source={r.source} /></div>
                <small>{r.mode} · {r.chars.toLocaleString()} chars · {(r.ms / 1000).toFixed(1)}s</small>
              </li>
            ))}
          </ul>
        </aside>
      </main>
      <footer>
        Letterwise explains letters. It does not fill in or submit forms for you and it is not legal advice. For decisions
        that matter, check with the sender or a qualified adviser.
      </footer>
    </div>
  )
}
