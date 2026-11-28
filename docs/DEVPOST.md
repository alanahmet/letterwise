# Devpost submission text

Copy the sections below into the Devpost form. Fill in the three links at the end.

---

## Letterwise

**Official letters in a language you are still learning, explained in yours. Your name, address and numbers never
leave your device.**

## Inspiration

When you move to a new country, the letterbox becomes a source of dread. A letter from the Jobcenter, the
Belastingdienst or the CAF arrives in official German, Dutch or French, with a deadline. Everyday language skills
are not enough to tell a routine request from a serious one, or a real letter from a scam, and a word-for-word
translation does not say what to do next.

The obvious fix is to paste the letter into a chatbot. But these letters carry exactly what a newcomer can least
afford to leak: full name, home address, tax and case numbers, date of birth, bank details, residence status.
People are also right to distrust AI for paperwork that matters, and many were unhappy to find a multi-gigabyte
model downloaded to their browser without being asked.

Letterwise is built for that person and those worries.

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

A side panel shows where every step ran, device or cloud, with its size and timing.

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

## Design choices

- **Asking before the download.** Chrome's built-in model is roughly 4 GB. Letterwise says so and offers to continue
  with rules only.
- **Honest degradation.** On phones and other browsers there is no on-device model. The app says "rules only",
  disables photo scanning and asks the user to review the outgoing text, instead of quietly sending everything to
  the cloud.
- **Works offline where it can.** Hiding details and the gist run with the network off; the app says clearly which
  step needs a connection.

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
2. Choose "German: Jobcenter" under "Try a sample letter", pick a language under "Explain in", then press
   "Hide my details". If the model is not downloaded yet, the app asks first; "Continue without it" runs the rules only.
3. Review the outgoing text, then press "Send and explain".
4. Try "Add to calendar" on a deadline and "Draft a reply".
5. Load "Suspicious example" to see the scam check.
