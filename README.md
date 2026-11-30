# Letterwise

**Your device hides who you are. The cloud explains what the letter says. Your device checks the answer.**

Official letters in a language you are still learning, explained in yours, without choosing between a private tool and a capable one.

**Live demo:** https://letterwise-85931.web.app (Chrome on desktop for the on-device steps)

Built for [#BuildHybridAI 2026](https://firebasehybridaihackathon.devpost.com/) (Web / Chrome) with the
**Firebase AI Logic hybrid inference SDK**.

## The problem

When you move to a new country, the letterbox becomes a source of dread. A letter from the Jobcenter, the
Belastingdienst or the CAF arrives in official German, Dutch or French, with a deadline, and everyday language
skills are not enough to tell a routine request from a serious one, or a real letter from a scam. Translating
it word for word does not say what to do next.

The obvious fix is to paste it into a chatbot. But these letters carry exactly what a newcomer can least afford
to leak: full name, home address, tax and case numbers, date of birth, bank details, residence status.

Letterwise is for that person: the letter can be in a language they do not read, the explanation comes in the one
they do, and the cloud never learns who they are.

## What Letterwise does

1. **Hide** — the on-device model (Gemini Nano in Chrome) finds personal details in the letter and swaps them
   for placeholders such as `[NAME_1]`. Pattern rules catch emails, phone numbers, IBANs and ID numbers as a
   safety net.
2. **Check** — you see the exact text that will be sent and can un-hide or hide anything before it goes.
   The sender's own address is recognised and left visible, since it is not private and helps the explanation.
3. **Explain** — a cloud Gemini model explains the redacted letter in your language (17 to choose from, right-to-left
   included): what it is, what is wanted, deadlines, next steps and warnings. It also lists the official words worth
   knowing ("Mitwirkungspflicht", "bezwaar") with what they mean in practice.
4. **Plan** — the letter becomes a to-do list: the papers you have to prepare and the steps to take, each with its
   due date. A date is used only if the device found it written in the letter. One click downloads a calendar file
   with reminders 7, 3 and 1 days before, and the list is kept in the browser and shown again when you come back.
5. **Write back** — say what you want in your own language. Letterwise drafts the reply in the letter's language,
   in the expected formal style, and shows you a translation so you know what you are sending.
6. **Restore** — placeholders are swapped back to your real details locally, so the explanation and the reply
   read naturally without the cloud ever seeing them.

Each step is labelled with where it ran ("On this device" or "Online"). Hiding details and the gist keep working
with the network off; the app says which step needs a connection.

Three things are there to earn trust, because people are right to be wary of AI for paperwork that matters:

- **Quoted evidence** — every deadline and step shows the sentence of the letter it is based on. The quote is
  checked against the letter on the device; a quote that is not literally there is flagged, not trusted.
- **"Does this look genuine?"** — a check for scam patterns such as pressure to pay at once or unusual payment
  methods, with the reasons shown.
- **Asking before the download** — Chrome's built-in model is roughly 4 GB. Letterwise says so and lets the user
  continue with rules only instead of starting the download silently.

Four fictional sample letters are built in (German Jobcenter, Dutch Belastingdienst, French CAF and a suspicious
"final warning") so the whole flow can be tried without a real document.

## How it uses Firebase AI Logic hybrid inference

Each task uses the inference mode that its privacy requirement calls for:

| Task | Mode | Why |
|---|---|---|
| Find personal data | `ONLY_ON_DEVICE` + structured JSON output | Carries the raw letter. Must never reach the cloud, so there is deliberately no cloud fallback: without the model, only the rules run. |
| Read a photo of a letter | `ONLY_ON_DEVICE` (text + image) | A photo cannot be redacted first. |
| Quick gist | `ONLY_ON_DEVICE` | Works offline and before the user consents to anything. |
| Explain the letter | `ONLY_IN_CLOUD` + response schema | Needs stronger reasoning and many languages; only receives redacted text. |
| Draft a reply | `PREFER_IN_CLOUD` (device fallback) | The reply is in a language the reader may not be able to check, so the stronger model goes first. Input is already redacted, so falling back to the device when offline is safe. |

When no on-device model is available (phones, other browsers), Letterwise degrades honestly: only the pattern
rules run, the UI says so, photo scanning is disabled, and the user must review the outgoing text. The rules
are written for English, German, Dutch, French, Spanish and Italian letters: IBANs, phone, tax and case numbers,
dates of birth, the person addressed by title ("Sehr geehrte Frau …", "Geachte heer …", "Madame …") and
postcode address blocks. A final
check blocks any cloud request that still contains a hidden value.

Code: [`src/lib/redact.ts`](src/lib/redact.ts), [`src/lib/assist.ts`](src/lib/assist.ts),
[`src/lib/routing.ts`](src/lib/routing.ts), [`src/lib/firebase.ts`](src/lib/firebase.ts).

### Other Firebase products

- **App Check** — required by AI Logic; reCAPTCHA Enterprise in production, debug provider locally.
- **Remote Config** — the routing policy (`cloud_model`, `local_chunk_chars`,
  `cloud_enabled` kill switch) can change without a deploy.
- **Authentication** — anonymous sign-in, so nobody needs an account.
- **Firestore** — a per-visitor routing log (task, mode, source, size, timing; never content). Firebase AI
  monitoring does not cover on-device calls, so this fills the gap.
- **Hosting** — serves the built app.

## Proof, not promises

Three things back the claim that personal details stay on the device.

**1. An outgoing-data guard.** A service worker (`public/guard-sw.js`) sits between the page and the network and
reads every request that carries a body. If a request contains a detail the reader chose to hide, it is refused
before it leaves. This check is separate from the page's own check in `src/lib/assist.ts`, so a bug in the page
cannot send a hidden detail on its own. The hidden details are held in memory only. A request to the AI endpoint
that arrives when the guard has no list is refused: it fails closed. The guard runs in the
background and has no panel of its own; its behaviour is covered by `tests/guard.test.ts`.

**2. A fact check on the device.** For every deadline and step the cloud returns, the device checks that the quoted
sentence is in the letter word for word, reads the date written in that sentence, and compares it with the date the
cloud gave (`src/lib/verify.ts`). A changed date is shown as "This date does not match your letter", and the
calendar link is withheld. The explanation carries a count such as "6 of 6 facts found in your letter".

**3. Tests and a benchmark.** No extra tooling is needed; both use Node's built-in test runner.

```bash
npm test        # 24 tests: guard matching, date and quote checks, redaction rules, task list and reminders
npm run bench   # redaction measured on invented letters in six languages
```

The benchmark measures the basic check alone: the rules that run when no on-device model is available.

| Set | Letters | Private details hidden | Names | Addresses | Numbers, dates of birth, phones, emails, bank accounts |
|---|---|---|---|---|---|
| Development (the rules were adjusted against these) | 72 | 452 of 452 (100%) | 100% | 100% | 100% |
| Held-out (never used to adjust the rules) | 24 | 109 of 136 (80.1%) | 44.4% | 70.8% | 100% |

In both sets the deadline and the sender stayed readable in every letter, and the guard agreed with the page on
every letter. The held-out figure is the honest one: rules catch every number, but miss names and addresses in
layouts they have not seen. That gap is what the on-device model and the reader's own review are for, and it is why
the guard exists: whatever is marked hidden cannot leave. Employers are not covered by the rules at all (0 of 44).

## Run it locally

Requires Node 20+ and Chrome desktop 139+.

```bash
npm install
cp .env.example .env.local   # then fill in your Firebase web config
npm run dev
```

1. In the [Firebase console](https://console.firebase.google.com/), create a project, add a Web app, and open
   **AI Services > AI Logic > Get started**. Choose the **Gemini Developer API** (free tier).
2. Enable **Authentication > Anonymous**, create a **Firestore** database, and deploy the rules:
   `npx firebase deploy --only firestore:rules`.
3. Open the app, copy the **App Check debug token** printed in the browser console, and register it under
   **App Check > Apps > Manage debug tokens**.
4. In Chrome, enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and restart. The model
   downloads on first use (several minutes).

Without a Firebase project the app still runs in local-only mode: on-device steps work, cloud steps are off.

## Deploy

```bash
npm run build
npx firebase deploy --only hosting,firestore:rules
```

Set `VITE_APPCHECK_SITE_KEY` to a reCAPTCHA Enterprise (Google Cloud Fraud Defense) site key registered in App Check before building for production.

The local App Check debug token is used only by the dev server. `vite.config.ts` fails any build whose output would
contain it, so it cannot be deployed by accident.

## Project layout

| Path | What it holds |
|---|---|
| `src/lib/redact.ts`, `src/lib/rules.ts` | Finding and hiding personal details on the device |
| `src/lib/assist.ts`, `src/lib/routing.ts` | The model calls and the inference mode of each task |
| `src/lib/verify.ts` | The on-device check of quotes and dates |
| `src/lib/plan.ts` | The to-do list, due dates and calendar reminders |
| `src/lib/guard.ts`, `public/guard-sw.js` | The outgoing-data guard |
| `tests/`, `bench/` | Tests and the redaction benchmark |
| `docs/adr/` | Architecture decision records |

## Documentation

- [Architecture decision records](docs/adr/README.md)
- [Devpost text](docs/DEVPOST.md)
- [Demo video script](docs/DEMO_SCRIPT.md)

## Limits

- On-device inference needs Chrome on desktop. Elsewhere the rules-only path applies.
- Automatic detection is a helper, not a guarantee: always read the outgoing text before sending.
- Letterwise explains letters; it does not give legal advice.

## License

[Apache 2.0](LICENSE)
