# SafeTrase FM: start here (Sat 5 Dec build)

**Be informed. Not alarmed. Not alone.**
A three-minute morning radio show for someone with a weakened immune system, starring the people who love them.

## 4 steps to go live (about 15 minutes)
1. **Update the database (1 min).** Supabase → SQL Editor → New query → paste ALL of the new `setup.sql` → Run. *Re-run it every time you get a new one:* this version adds the Community (posts, reactions, reports, video storage) and the live QR join. It's safe to run again.
2. **Put it online (2 min).** Go to app.netlify.com/drop while signed in and drag this whole `SafeTraseFM` folder onto the page. You get `https://something.netlify.app`. (Site settings → Change site name, e.g. `safetrase-fm`.)
3. **Make the host voice (5 min, on your laptop, in Chrome or Edge).** Open your Netlify link → coral **🎙 Make the voice human** button → paste your ElevenLabs key → **Load my voices** (an Australian woman is picked first if your account has one) → **Preview** → **Make studio voice** (102 lines, about 5,000 of your 10,000 free credits: do it once) → **Export voice pack (.zip)** → unzip so a `voice-pack` folder sits next to `index.html` → drag the folder onto Netlify again (Deploys → drag to update).
4. **Test with two phones.** Press **QR** in the top bar → scan "Join Sarah's family" → type a question → approve on Sarah's phone → **Start show**.

**How it works now:** family *type* messages and yes/no questions; the host reads them to Sarah in a human voice; Sarah answers by talking (or tapping); a private check-in report (mood, what she said, every question + answer) is saved for her doctor. About 30 seconds. Just Sarah and Mum in the demo, no sample messages.

## The addresses
- Laptop: `https://YOUR-SITE/`: the stage, two phones, presenter top bar.
- Phone: `https://YOUR-SITE/`: landing page (join, try, explore).
- `?family`: judges join Sarah's circle and record a message (the QR).
- `?try=1`: be Sarah for one minute.
- `?community`: the SafeTrase community on any phone (post a short video, voice note or tip).
- `?phone` on a laptop: one full-size phone. `?accounts`: real email sign-in.

## Files
| File | What it is |
|---|---|
| `index.html` | The whole app |
| `setup.sql` | Database: accounts, privacy rules, live QR join |
| `PRESENTER_NOTES.md` | Script, stage checklist, live QR moment, Q&A |
| `DECISIONS.md`, `TEST_REPORT.md` | What we decided, what was tested (all passing) |
| `SETUP_SUPABASE.md`, `DEPLOY.md` | Details |
| `supabase/functions/ai-proxy` | Optional server for paid AI keys |
| `audio/` (optional) | Drop `bed.mp3` (calm music) and `jingle.mp3` here to replace the built-in sound |

All people, alerts and numbers in the demo are fictional.
