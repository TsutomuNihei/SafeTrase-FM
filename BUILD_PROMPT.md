# SafeTrase FM — the build brief

Build a wellbeing **feature**, not a replacement for SafeTrase. Use the fictional Sarah/Mum story to demonstrate a single flow: hear someone you love → answer honestly → decide what, if anything, leaves your diary.

## What the judge should hear

Every night Sarah says “fine”. Every night Mum wonders what isn’t being said. This morning Sarah presses play: “Morning darling, the lemon tree’s gone mad. I’m saving you a bag.” Later Sarah says, “Tired. My throat still hurts.” Sarah hears or reads back what will be saved. If she chooses, across town Mum sees **Sarah checked in ✓**. She does not see either answer. Sarah can take a separate, reviewed text copy to her doctor. End on: “Be informed. Not alarmed. Not alone.”

## Acceptance criteria

- Pressing play starts bundled audio, not an LLM request. Captions, pause and skip work. The sample bulletin, listener and family voice are identified as examples. No real-time health feed or medical judgments.
- A family member can record or upload a postcard, describe it, preview it and schedule it by day. A scheduled postcard replaces the sample on its day.
- At each question, pause for Sarah. Offer touch, voice or carer-assisted entry. On difficult days, one action saves a bare check-in without symptoms or a notification.
- Private answers and audio stay in the patient browser. Server transcription is optional, specifically disclosed, and its output is editable. Family follow-up is off by default. Sarah can request a call based on missing **shared receipts**, never on her private entries.
- Show an actual second receiver, not an animation. It sees the latest shared day, the family’s postcards, and a call request only if Sarah enabled one and it is due. Support one-screen rehearsal without infrastructure.
- Provide a runnable local project, a GitHub-ready source tree, Vercel deployment instructions, and tests for the privacy boundary and cross-device flow.

Source of scope: Susan Toby’s supplied *SafeTrase wellbeing — Make wellbeing check-ins easier* challenge PDF. The brief asks for fictional data, accessible controls, explicit sharing and a low-cost explanation. Daily engagement, “500,000 Australians”, full hands-free accessibility, and a sub-cent total cost are **not established outcomes of this prototype**. Use measured language in the pitch. See [research and decisions](docs/DECISIONS.md) and [the demo runbook](README.md).
