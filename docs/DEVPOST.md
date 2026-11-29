# Devpost submission text

Copy the sections below into the Devpost form. Fill in the three links at the end.

---

## Letterwise

**Your device hides who you are. The cloud explains what the letter says. Your device checks the answer.**

Official letters in a language you are still learning, explained in yours, without choosing between a private tool
and a capable one.

## Inspiration

When you move to a new country, the letterbox becomes a source of dread. A letter from the Jobcenter, the
Belastingdienst or the CAF arrives in official German, Dutch or French, with a deadline. Everyday language skills
are not enough to tell a routine request from a serious one, or a real letter from a scam, and a word-for-word
translation does not say what to do next.

The obvious fix is to paste the letter into a chatbot. But these letters carry exactly what a newcomer can least
afford to leak: full name, home address, tax and case numbers, date of birth, bank details, residence status.
People are also right to distrust AI for paperwork that matters, and many were unhappy to find a multi-gigabyte
model downloaded to their browser without being asked.

So today a newcomer has two imperfect choices. A tool that runs entirely on the device is private, but it can only
understand what a small model or a fixed set of rules covers. A cloud chatbot understands almost any letter in
almost any language, but it sees everything.

Letterwise refuses that trade-off by splitting the work: each step runs where it is allowed to see what it sees.

## What it does

1. **Hide.** Gemini Nano, running in Chrome on the device, finds personal details in the letter and swaps them for
   placeholders such as `[NAME_1]`. Pattern rules for six letter languages catch IBANs, phone, tax and case numbers,
   dates of birth, the person addressed by title and postcode address blocks, as a safety net that needs no model.
2. **Check.** You see the exact text that will be sent and can hide or un-hide anything. The sender's own address is
   recognised and left visible, because it is not private and helps the explanation.
3. **Explain.** A cloud Gemini model explains the redacted letter in one of 17 languages, right-to-left included:
   what it is, what is wanted, deadlines, next steps, warnings, and the official words worth knowing
   ("Mitwirkungspflicht", "bezwaar") with what they mean in practice.
4. **Trust, but verify.** Every deadline and step shows the sentence of the letter it rests on. That quote is checked
   against the letter on the device; a quote that is not literally there is flagged. A "does this look genuine?"
   check points out scam patterns such as gift-card payments or threats of immediate arrest.
5. **Act.** Each deadline can be added to your calendar with a reminder three days before. Say what you want in your
   own language and Letterwise drafts the reply in the letter's language, with a translation so you know what you
   are sending.
6. **Restore.** Placeholders are swapped back to your real details locally, so everything reads naturally without
   the cloud ever seeing them.

A panel called "What happened to your letter" lists every step in plain words, where it ran ("Stayed on this
device" or "Sent online, with your details hidden") and how long it took, so the privacy boundary is something the
reader can see, not a promise in the small print.

## How we built it: hybrid inference with a reason for every route

Letterwise is a React + TypeScript web app built on the **Firebase AI Logic hybrid inference SDK**. The inference
mode of each task follows from its privacy requirement, not from convenience:

| Task | Mode | Why |
|---|---|---|
| Find personal data | `ONLY_ON_DEVICE` + structured JSON output | Carries the raw letter. It must never reach the cloud, so there is deliberately no fallback. |
| Read a photo of a letter | `ONLY_ON_DEVICE` (text + image) | A photo cannot be redacted first. |
| Quick gist | `ONLY_ON_DEVICE` | Works offline and before the user has agreed to send anything. |
| Explain the letter | `ONLY_IN_CLOUD` + response schema | Needs stronger reasoning and many languages; receives redacted text only. |
| Draft a reply | `PREFER_IN_CLOUD` with device fallback | The reader may not be able to check a foreign-language reply, so the stronger model goes first. The input is already redacted, so falling back when offline is safe. |

A final gate blocks any cloud request that still contains a value the user chose to hide.

Other Firebase products:

- **App Check** protects the AI Logic endpoint (reCAPTCHA Enterprise in production, debug provider locally).
- **Remote Config** holds the routing policy: the cloud model name, the on-device chunk size and a cloud kill switch,
  all changeable without a deploy.
- **Anonymous Authentication** so nobody needs an account.
- **Firestore** stores a per-visitor routing log (task, mode, source, size, timing; never content). Firebase AI
  monitoring does not cover on-device calls, so this fills the gap.
- **Hosting** serves the app.

## Proof, not promises

"Your details stay on your device" is easy to claim. Three parts of Letterwise make it checkable.

- **An outgoing-data guard.** A service worker reads every request before it leaves the browser and refuses any
  that contains a detail the reader chose to hide. It is separate from the page's own check, holds the details in
  memory only, and fails closed: a request to the AI endpoint with no list of hidden details is refused. The app
  has a "Test the guard" button that tries to send a made-up hidden value and shows it being stopped, and a
  downloadable receipt with the size and SHA-256 fingerprint of everything that left.
- **A fact check on the device.** The device checks that each quoted sentence is in the letter word for word, reads
  the date in that sentence in six languages, and compares it with the date the cloud gave. A changed date is
  flagged and its calendar link withheld. The explanation shows a count such as "6 of 6 facts found in your letter".
- **Tests and a benchmark in the repository.** `npm test` runs 20 tests with Node's built-in runner. `npm run bench`
  measures the rules-only redaction on invented letters in six languages. On 72 development letters it hides
  452 of 452 private details. On 24 held-out letters, never used to adjust the rules, it hides 109 of 136 (80.1%):
  every number, date of birth, phone, email and bank account, but only 44% of names and 71% of addresses. We report
  the held-out figure because it shows why the on-device model, the reader's review and the guard are all needed.

## Design choices

- **Asking before the download.** Chrome's built-in model is roughly 4 GB. Letterwise says so and offers to continue
  with rules only.
- **Honest degradation.** On phones and other browsers there is no on-device model. The app says "Basic check only",
  disables photo scanning and asks the user to review the outgoing text, instead of quietly sending everything to
  the cloud.
- **Works offline where it can.** Hiding details and the gist run with the network off; the app says clearly which
  step needs a connection.
- **Plain language throughout.** The people this is for are reading in a second or third language, so the interface
  never shows internal names: no "inference modes", "PII" or "redaction" on screen, just what happened and where.

## How it differs from existing letter explainers

Tools that explain official letters already exist, and they fall into two groups. Some run entirely on the device:
private, but limited to what local rules, templates or a small model can understand. Others send the letter to a
cloud model: capable, but the model sees the reader's name, address and numbers. Explaining a letter, spotting a
scam and drafting a reply are common to both groups. What Letterwise adds is the split between them:

1. **The work is divided by what each step may see.** Steps that read the raw letter run only on the device, with no
   cloud fallback. The cloud model gets an anonymised copy that the reader has seen and approved. "What happened to
   your letter" shows that split step by step.
2. **The device checks the cloud.** Every deadline and step comes back with a quote, and the device checks that quote
   against the original letter. Elsewhere, checking the facts is left to the reader, who by definition struggles to
   read the letter.
3. **The letter and the reader speak different languages.** A German, Dutch or French letter is explained in one of
   17 languages, and the reply goes back in the letter's language with a translation in the reader's. That needs a
   strong multilingual model, which is exactly why the cloud step exists.

Around that: the 4 GB on-device model is never downloaded without asking, and the private steps keep working
offline.

## Challenges

- The on-device model accepts one text prompt and one image, with a small context window, so letters are split into
  chunks and every detected item is kept only if it is literally present in the letter.
- Deadlines must survive redaction while dates of birth must not, so a date is hidden only when the letter itself
  labels it as a date of birth, in any of six languages.
- A model can state a deadline that the letter does not contain. Requiring a verbatim quote and checking it locally
  turns that from a silent error into a visible flag.

## Accomplishments

- A privacy boundary that is enforced by the choice of inference mode and can be seen by the user at every step.
- A full path from "I cannot read this" to "I answered it", in the reader's own language.

## What we learned

Hybrid inference is most convincing when the split is a product decision the user can see: the device handles what
is private, the cloud handles what is hard, and the app never pretends otherwise.

## What's next

- Android and iOS versions on the same routing policy, since most post is photographed with a phone.
- More letter languages in the rules, and country-specific glossaries.
- A local history of letters and deadlines that stays on the device.

## Built during the submission period

Letterwise is a new project, created during the submission period: the project was set up on 27 November 2026 and
the first commit is from 29 November 2026. It starts from the standard Vite React + TypeScript template and uses
open-source libraries under their own licences (React, the Firebase JavaScript SDK, Vite; see `package.json`).
Everything else (the redaction rules, prompts, routing, interface and sample letters) was written for this
hackathon. Claude Code was used as an AI coding assistant. No other pre-existing code or work is included.

## Limits

Letterwise explains letters. It does not fill in or submit forms and it is not legal advice.

## Built with

Firebase AI Logic (hybrid inference), Gemini Nano in Chrome, Gemini API, Firebase App Check, Remote Config,
Authentication, Cloud Firestore, Firebase Hosting, React, TypeScript, Vite.

## Links

- Live demo: https://letterwise-85931.web.app
- Source code (Apache 2.0): https://github.com/alanahmet/letterwise
- Video: `<YouTube URL>`

## Testing instructions for judges

1. Open the live demo in Chrome on desktop (139 or later). For the on-device steps, enable
   `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and restart Chrome.
2. Click the "German: Jobcenter" sample link, pick a language under "Explain it in", then press
   "Hide my details". If the model is not downloaded yet, the app asks first; "Continue without it" runs the rules only.
3. Review the outgoing text, then press "Send and explain".
4. Try "Add to calendar" on a deadline and "Draft a reply".
5. Scroll to "What happened to your letter" at the bottom to see which steps stayed on the device and which were
   sent online.
6. Load "Suspicious example" to see the scam check.
7. Scroll to "What happened to your letter" and press "Test the guard": a request carrying a made-up hidden detail
   is stopped before it leaves. "Download a receipt" lists what was sent, by size and fingerprint.
