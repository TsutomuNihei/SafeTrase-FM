# Real accounts in about 10 minutes (free Supabase)

Without this, SafeTrase FM runs as an on-device demo (both phones on one laptop). With it, Sarah and every family member get real accounts, real privacy rules, voice notes stored online and the live "checked in ✓" buzz between phones.

## 1. Create the project (3 min)
1. Go to supabase.com → Start your project → sign in (GitHub or email).
2. **New project**. Name: `safetrase-fm`. Region: **Sydney**. Set a database password (keep it yourself; the app never needs it). Create.

## 2. Create everything with one paste (1 min)
1. Left menu → **SQL Editor** → New query.
2. Open `setup.sql`, copy all of it, paste, press **Run**. It should say "Success".
   (It creates the tables, the privacy rules, the private `voice-notes` storage bucket, realtime, and two demo tips + one DEMO alert.)

## 3. Sign-in settings (1 min)
Authentication → Sign In / Providers → turn **Allow anonymous sign-ins** ON (judges join from the QR without an email).

## 3b. Make email sign-up instant for the demo (30 sec)
Left menu → **Authentication** → **Sign In / Providers** (or Providers) → **Email** → switch **off "Confirm email"** → Save.
(Turn it back on after the hackathon.)

## 4. Connect the app (1 min)
1. Left menu → **Project Settings** → **API** (or "Data API").
2. Copy the **Project URL** and the **anon / public** key (starts with `eyJ…` or `sb_publishable_…`). This key is meant to be public; the privacy rules protect the data. **Never** use the `service_role` / secret key in the app.
3. Either paste both into the top of `index.html` (`window.FM_CONFIG = { supabaseUrl: "...", supabaseAnonKey: "..." }`) before you deploy, **or** open the app → Settings → **Accounts backend** → paste → Connect and reload (stored on that device only).

## 5. Try it (3 min)
1. Phone A: create an account as Sarah → **Start my show** → My circle → **Share link**.
2. Phone B: open the link → create an account as Mum → **Ask to join**.
3. Phone A: **Approve** on Home. Turn on what Mum can see in My circle.
4. Phone B: Record a message for **Today**. Phone A: Play my show. Phone B buzzes "Sarah checked in ✓".

## Optional: paid AI voice without exposing keys (ai-proxy)
Only if you want a live AI voice for every new line (the exported voice pack does not need this).
1. Supabase → **Edge Functions** → Deploy a new function named `ai-proxy` → paste `supabase/functions/ai-proxy/index.ts` → Deploy.
   (CLI alternative: `supabase functions deploy ai-proxy`.)
2. Edge Functions → **Secrets** → add `ELEVENLABS_API_KEY` + `ELEVENLABS_VOICE_ID` and/or `OPENAI_API_KEY` (and/or `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`). Optional `DAILY_LIMIT` (default 30 calls per user per day).
3. In the app (presenter laptop): Settings → AI & voice providers → switch on **Use my backend proxy**.

## What the privacy rules guarantee (enforced by the database, not the app)
- Sarah's diary: readable only by Sarah. Not even carers.
- Answers to a question: only the person who asked (and Sarah).
- Voice notes and questions: only Sarah and the person who made them.
- One-word daily summary: only people Sarah allowed.
- Shared diary items: only the people Sarah picked.
- Joining: always starts as "pending"; only Sarah can approve or change permissions.

## Troubleshooting
- "That code did not match": codes are 6 characters; make a new one in My circle.
- Nothing syncs: check step 2 ran fully, and that both phones use the same URL/key.
- Voice notes fail to upload: check the `voice-notes` bucket exists (Storage) and step 2 had no errors.
- Free projects pause after a week of no use; resume from the dashboard.
