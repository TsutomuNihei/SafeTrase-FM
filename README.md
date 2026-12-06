# SafeTrase FM

Got us to the finals of Hack of Kindess, Sydney.

A three-minute morning radio show for one person with a weakened immune system, made by the people who love them. The demo follows fictional Sarah, 34, on chemo, and her mum. Family type a message or a yes/no question. The host reads it aloud. Sarah answers by talking. A private check-in report is kept for her doctor. Family see that she checked in, not a list of symptoms.

**Be informed. Not alarmed. Not alone.**

## Known issue

The live QR join still has latency. The stage polls Supabase for new joins every 2.5 seconds, and the phone that scanned the code polls for approval about every 3 seconds. That delay is not fixed yet. If the venue network drops, the scripted show on the laptop still runs.

## What you need

- Chrome or Edge on the presenter laptop. A phone will only turn the microphone on over HTTPS, or on `localhost`.
- An [ElevenLabs](https://elevenlabs.io) API key, with Text to Speech and Voices access. The human host voice is generated with ElevenLabs. Paste the key into the app on the presenter machine. It stays in that browser. Do not commit it, and do not put it in `index.html`. One studio pass of the fixed lines is about 102 lines and roughly 5,000 characters, which fits the free plan's monthly credits. Export the voice pack once, unzip it so `voice-pack/` sits next to `index.html`, and publish that folder. Other phones then play the same voice with no key of their own.
- Optional: a free [Supabase](https://supabase.com) project in the Sydney region for real accounts, the live QR join, and the community feed. `setup.sql` creates the tables, row-level security, storage, and realtime. The page may include the project URL and the publishable anon key. Never put a service-role key, or any AI key, in the page.

The spoken show is fixed lines plus the pre-made voice. It does not ask a language model what to say. If a writing model is connected, it only tidies the diary note, and that text is checked against a banned-words list (diagnosis, dose, and similar). Anything that fails falls back to the plain template.

## Run it locally

There is no install and no build. From this folder:

```powershell
npx --yes serve . -p 8080
```

Open [http://localhost:8080](http://localhost:8080). Leave the terminal open. Ctrl+C stops the server.

The same thing with Python:

```powershell
python -m http.server 8080
```

A window wider than 700px shows the stage: two phone frames and the presenter bar (Start show, show day, QR, voice). A phone, or `?phone` on a laptop, shows the app full screen.

Without an ElevenLabs key the host uses the device voice, and the on-device demo does not need Supabase. With a key, use **Make the voice human**: paste the key, **Load my voices** (an Australian woman is picked first when the account has one), **Preview**, **Make studio voice**, then **Export voice pack**.

## Deployed on Netlify

The public demo is a static site on Netlify. There is no build command. Netlify publishes this folder, with `index.html` at the site root. The same files run locally, as above.

To publish or update a copy:

1. Sign in at [app.netlify.com/drop](https://app.netlify.com/drop).
2. Drag this folder onto the page. You get an `https://….netlify.app` address. Rename it under Site settings if you want.
3. To update, drag the folder again from **Deploys**. Include `voice-pack/` after you export one. Optional extras: `audio/bed.mp3`, `audio/jingle.mp3`, and `demo-voice.mp3` (or `.m4a` / `.webm`).

Connecting this GitHub repository in Netlify does the same job. `netlify.toml` sets the publish directory to `.` and leaves the build command empty. HTTPS from Netlify is what lets a phone use the microphone.

## Addresses

| URL | What it is |
|---|---|
| `/` on a laptop | Stage: Sarah and Mum, plus the presenter bar |
| `/` on a phone | Landing: join, try, or explore |
| `?family` | Join Sarah's circle from the QR and record a message |
| `?try=1` | Be Sarah for one minute. No sign-in. Nothing leaves the phone |
| `?community` | Community: a short video, a voice note, or a tip |
| `?phone` | One full-size phone on a laptop |
| `?accounts` | Email sign-in instead of the on-device demo |

## How the live QR works

1. On the stage, press **QR** and show "Join Sarah's family".
2. The phone opens `?family`, signs in anonymously, and records up to 30 seconds. In the Supabase project, **Allow anonymous sign-ins** has to be on.
3. The phone decides locally whether that was a message, a yes/no question, or good luck for a named day. No AI key is used for that step.
4. Sarah approves on her phone before anything is filed into a show.
5. The stage pulls new joins every 2.5 seconds. That poll is the latency above.
6. **Start show**. The host reads the message. Sarah answers. The judge's phone shows that she heard it and what she answered.

Six messages per person. A second stage tab gives way within about 90 seconds so only one laptop owns the live join.

## Supabase

1. Create a project named `safetrase-fm` in the Sydney region.
2. SQL Editor → paste all of `setup.sql` → Run. It is safe to run again.
3. Authentication → turn **Allow anonymous sign-ins** on for the QR. For a demo, turn **Confirm email** off, then turn it back on afterwards.
4. The app reads `window.FM_CONFIG` at the top of `index.html` (project URL and publishable key). Settings → Accounts backend can store a different URL and key on that device only.

Privacy is enforced in Postgres with row-level security. Sarah's diary is readable only by Sarah. An answer goes back to the person who asked. Family see "checked in" unless she opts that person into a one-word summary (Good / Okay / Not great). A join stays pending until she approves it.

Optional live voice without a key in the browser: deploy `supabase/functions/ai-proxy` and set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` as function secrets (`OPENAI_API_KEY` is the other voice option). The function requires a signed-in user and caps each person at 30 calls a day (`DAILY_LIMIT` overrides that). In the app, Settings → AI & voice providers → **Use my backend proxy**. An exported voice pack does not need the proxy.

## Voice, sound, and the show

One audio engine. The next line loads while the current one plays. A music bed runs under the show and dips when someone talks. A station jingle opens it. Captions light up word by word. Talk is the default way to answer: the microphone opens after a question and stops about 1.3 seconds after speech ends. Tap mode, and a carer answering, are one setting away. A rough day shortens the show to about 30 seconds.

Fallback order: studio voice pack, then live ElevenLabs or OpenAI from the presenter key or the proxy, then the device voice, then captions only.

Drop `audio/bed.mp3` (a calm 60–90 second loop) and `audio/jingle.mp3` (2–3 seconds) to replace the bed and jingle the page generates when those files are missing.

ABC Classic 2 plays inside the show by default, from ABC's public live stream, because it is calm and has no talk. ABC Classic, Country, Double J, and Radio National can be selected. If the stream cannot be reached, the show uses its own music.

Buttons are at least 48px, most of them 64px. Keyboard answers are Y / N / U and 1 / 2 / 3. The layout does not scroll sideways at 390px.

## Layout

| Path | Role |
|---|---|
| `index.html` | The whole app: stage, phones, show, community, QR |
| `setup.sql` | Database, privacy rules, live join, community storage |
| `supabase/functions/ai-proxy` | Optional edge function so paid keys stay off the page |
| `audio/` | Optional bed and jingle |
| `netlify.toml` | Static publish of this folder on Netlify |
| `START_HERE.md` | Short go-live checklist |
| `PRESENTER_NOTES.md` | Pitch script and Q&A |
| `DECISIONS.md` | Why the show is built this way |
| `TEST_REPORT.md` | Automated checks from the hackathon build |
| `SETUP_SUPABASE.md`, `DEPLOY.md` | Longer setup notes |

Everyone, every alert, and every number in the demo is fictional. The show does not give medical advice. Fever, chills, or trouble breathing shows a card to call the care team or 000. The doctor summary is labelled as not a diagnosis.
