# Demo video script (target 2:50, hard limit 3:00)

Record in Chrome on desktop with the built-in model already downloaded, window at about 1400 px wide. Speak in
English. The spoken text below is about 400 words, which fits 2:50 at a calm pace.

The video has one job: show that "your details stay on your device" can be checked, not just claimed. The three
moments that prove it are the guard stopping a request (1:35), the fact count (1:10) and the panel at the end.

Before recording: set "Explain in" to English, do one full run so the model is warm, and press "Test the guard"
once to make sure it reports "It works".

| Time | On screen | Say |
|---|---|---|
| 0:00–0:15 | The app, empty. Then the German Jobcenter sample loading into the box. | "You've just moved to Germany and this arrives: official German, a deadline, and your name, address, tax number and bank account. A chatbot could explain it, but it would see all of that." |
| 0:15–0:30 | Header: "Private model ready". | "Most hybrid apps send short text to the device and long text to the cloud. Letterwise splits the work by what each step is allowed to see. Your device hides who you are, the cloud explains the letter, and your device checks the answer." |
| 0:30–0:50 | Click "Hide my details". Step 2 appears, with the placeholders marked in the outgoing text. | "Gemini Nano runs in Chrome, on this machine, and finds the personal details. This step is on-device only, with no cloud fallback, because it reads the real letter. Names, address, case number and bank account become placeholders. The deadline stays readable." |
| 0:50–1:00 | Untick and re-tick one item; type an employer name into "Hide something else". | "Nothing has been sent yet. This is the exact text that will leave, and I can change it." |
| 1:00–1:10 | Click "Send and explain". Step 3: the genuineness banner, the summary. | "Now the cloud model gets only the hidden version, through Firebase AI Logic. It tells me what the letter is and what they want." |
| 1:10–1:35 | Point at the line "6 of 6 facts found in your letter, checked on this device." Open one deadline's "Date found in your letter" to show the quoted sentence. Scroll to "Your to-do list": tick one paper, then click "Set reminders in my calendar". | "The device does not take the cloud's word for it. Every deadline and step comes with the sentence it is based on. The device checks that the sentence is in my letter word for word, reads the date written there, and compares it with the date the cloud gave. Then it turns the letter into a to-do list: the papers I have to prepare, each with its due date. One click puts the deadline and reminders in my calendar, and the list is waiting when I come back." |
| 1:35–2:05 | Scroll to "What happened to your letter". Show "Outgoing-data guard: on." and the line "Checked … before it left: none of your … hidden details in it". Click "Test the guard"; the message "It works: a test request carrying a made-up hidden detail was stopped before it left." appears. Click "Download a receipt". | "And this is the part I can prove. A second, separate check sits between the page and the network. It reads every request before it leaves and refuses any that contains a detail I chose to hide. I can test it: this request carries a made-up hidden detail, and it is stopped. The receipt lists everything that left, by size and fingerprint." |
| 2:05–2:25 | Type "I need two more weeks, my employer is late with the payslips" in another language; click "Draft a reply". Show the German reply and the translation. | "I answer in my own language. The reply comes back in formal German, with a translation so I know what I'm sending. My real name and case number are filled in on the device." |
| 2:25–2:38 | Load "Suspicious example", hide, explain. Red banner. | "This one demands gift cards today or I'll be arrested. Letterwise flags it as a possible scam and says why." |
| 2:38–2:50 | "What happened to your letter" with both kinds of row: "Stayed on this device" and "Sent online, with your details hidden". | "Device for what's private, cloud for what's hard, and a guard between them that you can test yourself. That's Letterwise." |

## If you have time left over

- **Offline (10 seconds):** turn the network off (DevTools → Network → Offline). The header shows "No internet",
  "Hide my details" still works, and "Send and explain" says clearly that it needs a connection. Say: "With no
  connection, hiding details still works, because it never needed the cloud." Put it after the scam example and
  shorten the reply segment to make room.
- **Coming back (5 seconds):** go to step 1 after ticking a task. The card "3 tasks open from your last letter"
  shows what is still open and when it is due. It is saved in this browser only.

## Recording tips

- The fact count depends on the letter and the answer. If it reads "5 of 6", say the number on screen and add
  "and here it caught one I should check myself". Do not re-record to get a perfect count.
- If a quote shows "Not found word for word", either keep it and say "and here it caught one", or re-run.
- If the guard line says "starting" or "not running", reload the page once before recording.
- If the model download prompt appears on camera, keep it: showing "roughly 4 GB, download or continue without" is
  a design point.
- Cut waiting time in editing; do not speed up the voice.
- Keep it at or under 3:00 and in English (or add English subtitles): only the first 3 minutes are judged.
- Upload to YouTube as **Public**: the rules require the video to be publicly visible, so do not use Unlisted or
  Private. Paste the link into Devpost and into `docs/DEVPOST.md`.
