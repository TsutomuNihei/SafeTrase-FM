# SafeTrase FM

A morning radio show for one person, starring someone they love. The demo follows fictional Sarah, who is on chemo, and Mum. **The family gets a receipt, not a symptom report.**

## Try it on another laptop

1. Install [Node.js 24 LTS](https://nodejs.org/en/download) if needed. No API key, database or `npm install` is required to run the demo.
2. Get the project: on GitHub choose **Code → Download ZIP** and extract it, or use `git clone https://github.com/TsutomuNihei/SafeTrase-FM.git`. If someone sent you the ZIP directly, just extract it. Open the folder containing `package.json`.
3. **Windows:** double-click **Start SafeTrase FM.cmd**. **macOS/Linux:** open a terminal in that folder and run `npm start`.
4. Open **[http://localhost:4173](http://localhost:4173)** on that laptop and press **Play my show**. Keep the terminal open; press **Ctrl+C** to stop. For a second phone, open **Family → Create family invitation** and scan the QR code on the same Wi-Fi.

A new laptop starts with an empty diary and its own family invitations. The sample voices and music are included. `localhost` means the device you open it on; send the project or a family invitation, not your laptop’s `localhost` URL.

Node 22.9+ also works. If port 4173 is busy, run `$env:PORT=4174; npm.cmd start` in Windows PowerShell, or `PORT=4174 npm start` on macOS/Linux, and open the address printed by the server.

On Sarah’s first visit, a three-page guide introduces **Family → On air → Diary**. Skip it or replay it from **Settings**. The Australian female host uses short prerecorded prompts. **Mute** and **Volume** also control voice-note playback, not microphone sensitivity. Dates are shown as **DD/MM/YYYY**, regardless of browser language.

## A 90-second judges’ demo

**Before judging:** ask someone who agrees to be part of the demo for a 5–10 second voice memo, e.g. *“Morning darling, the lemon tree’s gone mad. I’m saving you a bag.”* A synthetic example is bundled, so rehearsal does not depend on getting one.

1. **Pair before recording.** Open Sarah’s station on the PC. **Family → Create family invitation**. Scan the QR on Mum’s phone on the same Wi-Fi and leave the family page visible. It should show **No check-in yet.** The invitation is a private bearer link; don’t put it on a public slide.
2. **Make it personal.** In Mum’s family room, **Choose audio file** (or **Record audio** on HTTPS). Choose today, add her words as the description for the caption, preview and **Schedule message**. This changes Sarah’s show, not just a list in the studio.
3. **Play the story.** Sarah: **On air → Play my show**. The first play is audio, not an API spinner. Skip the fictional bulletin with **Next segment** for a short pitch. Let Mum’s postcard play out loud. Answer the breakfast question, then record or type **“Tired. My throat still hurts.”** Show the carer checkbox or large answers if asked.
4. **Prove the boundary.** **Review check-in → Save privately**. Pause: Mum’s screen still hasn’t changed. Choose **Send family receipt**. Her open receiver shows **Sarah checked in ✓** and the date. Vibration is best-effort; there is no SMS or native push.
5. **Show the useful outcome.** **Open private diary → Open entry → Review doctor copy**. Edit out a sentence and download/share only the reviewed text. Audio is never attached. Or **Continue the show** after saving for the breathing break, listener postcard, original music and sign-off.

For repeat performances on the same day the receipt is intentionally idempotent. Create a fresh pair for a fresh “no check-in yet” moment (**Family → Disconnect family → Revoke family link**, create a new invitation, then reschedule the clip). Use fictional check-ins; real recordings with permission only.

### Sarah’s follow-up settings

- **My care plan** is private to Sarah’s browser. “As needed” counts no missed days. With “Daily”, Sarah chooses how many completed days without a saved entry should show a reminder on her station (default: three). She can record her preferred first call, doctor’s number and personal instructions. Call buttons open a dialler; nobody is called automatically.
- **Ask family to call me** is a separate, optional rule for a paired family room. Sarah chooses a number of days without a **shared receipt** and optionally the number to call. When due, the open family room shows “Please call Sarah”, even if her device is closed. Family never sees the rule, diary, doctor’s number or emergency instructions. Disable it in Settings or revoke the family link. This is not an emergency service.

### One screen or unreliable Wi-Fi

With **no pairing**, choose **Family → Open same-device preview** to schedule a postcard on the same browser. Back in Sarah’s station, send a **preview receipt** and re-open the preview to show it. It is not labelled as a phone notification. Scheduled preview clips are local, not copied into a subsequently created live pair. A bare, low-energy check-in takes one tap with **Just check in**.

### Phone microphones

- On a phone using the plain HTTP Wi-Fi URL, browsers generally block the live microphone. Buttons, typing, player, live receipts and audio **file uploads** work. Use the phone’s Voice Memos/Recorder, then choose the file in the family studio or **Use an audio file instead** for Sarah. Try with a short MP3/M4A/WAV under 700 KiB.
- For a live microphone, use the PC’s **localhost** or an **HTTPS** deployment on the phone. Allow the microphone when prompted. On Sarah’s home screen, **Listening options & accessibility → Play with timed voice answers** records the two answers after the prompts and stops automatically. Saving/sharing still requires review. If autoplay is blocked, press Play on the current captioned segment.
- Venue Wi-Fi sometimes isolates clients. Use a private hotspot shared by both devices, one-screen preview, or HTTPS hosting. If Windows prompts, allow the local server on the private network you’re using. No public tunnel is needed.

## GitHub and Vercel

The [GitHub repository](https://github.com/TsutomuNihei/SafeTrase-FM) includes the audio and QR encoder. For private-repo access, the owner can [invite a collaborator](https://github.com/TsutomuNihei/SafeTrase-FM/settings/access). You can also send the source ZIP without granting repo access. The app does not write user recordings into this repository.

1. To host a web demo, import the repository in Vercel using **Add New → Project → Import**, root `.`, framework **Other**, Node **24.x**. The checked-in `vercel.json` selects `public` and routes `/api/fm` to the Node function. No build command or generated assets are required.
2. **Zero-key hosted demo:** deploy without environment variables. The private diary and same-device studio work. There is deliberately no pretend two-device relay on a stateless host.
3. **Two-phone hosted demo:** add `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (write-capable server-side REST credentials for a demo database), then redeploy. Create a *new* pair at the HTTPS URL. Local invitations and diaries do not migrate to the hosted origin.
4. **Optional transcription:** set `GROQ_API_KEY` on the server and restart/redeploy. Locally, copy `.env.example` to `.env`. On Vercel both Redis variables are also needed. After recording a private note, open **Turn my voice into text** and explicitly choose to send that recording. No Gemini, continuously listening service or LLM summariser is used.
5. Verify the hosted URL on two real phones using steps 1–5 above. Use the stable production domain, not a protected preview your judges cannot access. Do not share production secrets or a family token in GitHub.

Any static HTTPS host serving the contents of `public/` at the origin root can run the one-device demonstration without the function. Updating public assets? Bump the service-worker cache name in `public/sw.js` so existing installations fetch the new station bundle.

## Where data goes

- **Patient browser (IndexedDB):** written notes, quick answers, carer flag, private voice clips, invitation credentials, and same-device preview data. No analytics, account, automatic doctor integration, lock or at-rest app encryption. Protect the device; clearing site data loses the diary. A different browser/origin has a different diary.
- **Local relay:** memory in the running Node process. The relay stores pairing hashes, family postcards, the latest shared day and any explicitly enabled family callback rule. Restarting it loses pairings, postcards and callback rules, not the browser diary or private plan.
- **Hosted relay:** server-side Redis with a fixed 30-day pair expiry. Revoke a live invitation to delete that pair’s receipt and postcards. Maximum 31 dated postcards, 700 KiB each; one per date. Receiver polling pauses when hidden and slows after a five-minute demo window. The public demo deliberately limits pairing creation and transcription attempts.
- **Optional third party:** only the explicitly submitted audio goes to Groq via the server; provider processing/retention terms apply. A failed request does not delete the local note. See [feature research and cost calculation](docs/DECISIONS.md).
- **Offline:** after the station’s first complete cache on localhost/HTTPS, bundled audio and the local diary/preview work offline. Remote receipts, paired postcards and cloud transcription need the relay. A failed receipt is not silently claimed as delivered. Re-open a saved diary entry’s **Receipt options** to retry.

## Verify or develop

```powershell
npm.cmd ci
npm.cmd test
npx.cmd playwright install chromium
npm.cmd run test:ui
python scripts/generate-audio.py --verify
```

The browser rehearsal uses separate patient/family browser contexts and a disposable local relay. It uploads a family recording, records Sarah with a test microphone, checks that saving alone sends no receipt, checks the receipt payload, exports a reviewed note, reloads the diary and tests no-key/offline operation. It writes a home-screen screenshot to ignored `artifacts/`. It does not submit user audio to a provider. The optional Redis engine test uses `REDIS_TEST_SERVER` and `REDIS_TEST_CLI` pointing at disposable local Redis executables; see `tests/relay.test.mjs`.

The installed app has **no runtime npm dependencies**. Development dependencies are Playwright and Kazuhiko Arase’s [MIT-licensed QR encoder](https://github.com/kazuhikoarase/qrcode-generator); the bundled encoder renders the invite locally. `node scripts/vendor-qr.mjs` regenerates it. See [audio credits](docs/AUDIO.md), [the build brief](BUILD_PROMPT.md) and [design precedents + next experiment](docs/DECISIONS.md).
