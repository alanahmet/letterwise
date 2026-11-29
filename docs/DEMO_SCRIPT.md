# Demo video script (target 2:45, hard limit 3:00)

Record in Chrome on desktop with the built-in model already downloaded, window at about 1400 px wide so the
"What happened to your letter" panel at the bottom is easy to scroll to. Speak in English. Show that panel after
each step: its rows say in plain words which steps "Stayed on this device" and which were "Sent online, with your
details hidden".

Before recording: set "Explain in" to the language you will read aloud from (English is easiest for judges), and
do one full run so the model is warm.

| Time | On screen | Say |
|---|---|---|
| 0:00–0:15 | The app, empty. Then the German Jobcenter sample loading into the box. | "You've just moved to Germany. This arrives: official German, a deadline, and your name, address, tax number and bank account. A chatbot could explain it, but it would see all of that. A tool that stays on your device is private, but far less capable." |
| 0:15–0:25 | Header: "Private model ready". | "Letterwise doesn't make you choose. Your device hides who you are, the cloud explains what the letter says, and your device checks the answer. That split is Firebase AI Logic hybrid inference." |
| 0:25–0:50 | Click "Hide my details". Step 2 appears. Scroll to "What happened to your letter": "Found your personal details · Stayed on this device". Back up to the outgoing text with highlighted placeholders. | "First, Gemini Nano runs in Chrome, on this machine, and finds the personal details. This step is on-device only, with no cloud fallback, because it sees the raw letter. Names, address, case number, IBAN and date of birth become placeholders. The deadline stays, and so does the office's own address." |
| 0:50–1:00 | Untick and re-tick one item; type an employer name into "Hide something else". | "Nothing has been sent yet. This is the exact text that will leave, and I can change it." |
| 1:00–1:30 | Click "Send and explain". Step 3: genuineness banner, summary, deadline with the quote box. Briefly show the new panel row: "Explained your letter · Sent online, with your details hidden". | "Now the cloud model gets only the redacted text. It tells me what the letter is, what they want, and the deadline. Every claim shows the sentence it's based on, and that quote is checked against my letter on the device. If the model invented it, I'd see a warning." |
| 1:30–1:45 | "Words worth knowing"; click "Add to calendar". | "It explains the official words I'll meet again, and puts the deadline in my calendar with a reminder." |
| 1:45–2:05 | Type "I need two more weeks, my employer is late with the payslips" in another language; click "Draft a reply". Show the German reply and the translation. | "I answer in my own language. The reply comes back in formal German, with a translation so I know what I'm sending. My real name and case number are filled in locally." |
| 2:05–2:20 | Load "Suspicious example", hide, explain. Red banner. | "And this one demands gift cards today or I'll be arrested. Letterwise flags it as a possible scam and says why." |
| 2:20–2:35 | Turn the network off (DevTools → Network → Offline, or unplug). Header shows "No internet". Load the Dutch sample, "Hide my details" still works. Press "Send and explain": the clear offline message. | "With no connection at all, hiding details still works, because it never needed the cloud. The app says honestly which step does." |
| 2:35–2:45 | "What happened to your letter" with both kinds of row: "Stayed on this device" and "Sent online, with your details hidden". | "Device for what's private, cloud for what's hard, and you can see which is which. That's Letterwise." |

## Recording tips

- If the model download prompt appears on camera, keep it: showing "roughly 4 GB, download or continue without" is a
  design point.
- If a quote shows "Not found word for word", either keep it and say "and here it caught one", or re-run.
- Cut waiting time in editing; do not speed up the voice.
- Keep it at or under 3:00 and in English (or add English subtitles): only the first 3 minutes are judged.
- Upload to YouTube as **Public**: the rules require the video to be publicly visible, so do not use Unlisted or
  Private. Paste the link into Devpost and into `docs/DEVPOST.md`.
