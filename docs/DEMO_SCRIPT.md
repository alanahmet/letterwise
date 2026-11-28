# Demo video script (target 2:45, hard limit 3:00)

Record in Chrome on desktop with the built-in model already downloaded, window at about 1400 px wide so the
"Where each step ran" panel is visible. Speak in English. Keep the routing panel in frame whenever possible.

Before recording: set "Explain in" to the language you will read aloud from (English is easiest for judges), and
do one full run so the model is warm.

| Time | On screen | Say |
|---|---|---|
| 0:00–0:15 | The app, empty. Then the German Jobcenter sample loading into the box. | "You've just moved to Germany. This arrives. It's official German, there's a deadline, and it has your name, address, tax number and bank account in it. You could paste it into a chatbot, and hand all of that to the cloud." |
| 0:15–0:25 | Header: "Private mode ready". | "Letterwise explains letters like this in your own language, and your personal details never leave your device. It's built on Firebase AI Logic hybrid inference." |
| 0:25–0:50 | Click "Hide my details". Step 2 appears. Point at the routing panel: "Find personal data · only_on_device". Scroll the outgoing text with highlighted placeholders. | "First, Gemini Nano runs in Chrome, on this machine, and finds the personal details. This step is on-device only, with no cloud fallback, because it sees the raw letter. Names, address, case number, IBAN and date of birth become placeholders. The deadline stays, and so does the office's own address." |
| 0:50–1:00 | Untick and re-tick one item; type an employer name into "Hide something else". | "Nothing has been sent yet. This is the exact text that will leave, and I can change it." |
| 1:00–1:30 | Click "Send and explain". Step 3: genuineness banner, summary, deadline with the quote box. | "Now the cloud model gets only the redacted text. It tells me what the letter is, what they want, and the deadline. Every claim shows the sentence it's based on, and that quote is checked against my letter on the device. If the model invented it, I'd see a warning." |
| 1:30–1:45 | "Words worth knowing"; click "Add to calendar". | "It explains the official words I'll meet again, and puts the deadline in my calendar with a reminder." |
| 1:45–2:05 | Type "I need two more weeks, my employer is late with the payslips" in another language; click "Draft a reply". Show the German reply and the translation. | "I answer in my own language. The reply comes back in formal German, with a translation so I know what I'm sending. My real name and case number are filled in locally." |
| 2:05–2:20 | Load "Suspicious example", hide, explain. Red banner. | "And this one demands gift cards today or I'll be arrested. Letterwise flags it as a possible scam and says why." |
| 2:20–2:35 | Turn the network off (DevTools → Network → Offline, or unplug). Header shows "Offline". Load the Dutch sample, "Hide my details" still works. Press "Send and explain": the clear offline message. | "With no connection at all, hiding details still works, because it never needed the cloud. The app says honestly which step does." |
| 2:35–2:45 | Routing panel full of device and cloud rows. | "Device for what's private, cloud for what's hard, and you can see which is which. That's Letterwise." |

## Recording tips

- If the model download prompt appears on camera, keep it: showing "roughly 4 GB, download or continue without" is a
  design point.
- If a quote shows "Not found word for word", either keep it and say "and here it caught one", or re-run.
- Cut waiting time in editing; do not speed up the voice.
- Upload to YouTube as Public or Unlisted and paste the link into Devpost.
