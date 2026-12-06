# SafeTrase FM: presenter notes

## Before you go on (10 minutes)
1. Laptop on charger, sound up, notifications off. Open your Netlify link in **Chrome or Edge**, full screen (F11).
2. Top bar: the voice button should read **🎙 Voice: studio**. If it's coral ("Make the voice human"), the studio voice isn't loaded here.
3. **Live · 0 joined** should be green-dotted. If it says "Live: other stage", close other tabs/laptops showing the stage; this one takes over within 90 seconds.
4. **Reset demo** (it starts empty: just Sarah and Mum). Type Mum's message and question. Set **Show day** to today.
5. Press **Start show** once, allow the microphone when Chrome asks, then close the show. (So the permission prompt never appears on stage.)
6. Sarah's Settings → **How I answer**: Talk (default).

## The 2-minute pitch
| Time | Say / do |
|---|---|
| 0:00 | (silence) "Every day, someone asks Sarah how she's going." (pause) "And every day, she says 'fine'." |
| 0:08 | "Sarah's 34. Chemo has knocked out her immune system. She's scared of every cough in the supermarket. But she says 'fine', because she doesn't want her mum to worry." |
| 0:20 | "About half a million Australians are severely immunocompromised. They don't need another form. They need someone to ask gently, and actually listen." |
| 0:30 | "SafeTrase warns them about health risks near the places they go. But alerts are rare. We wanted a reason to open it every morning." |
| 0:38 | "This is SafeTrase FM. A three-minute radio show, made for one person." Press **▶ Start show**. |
| 0:42 | Before you start: on Mum's phone type "Morning love. Dad finally fixed the gate. See you Sunday x" → **Send**, then **Ask** → "Did you manage some breakfast?". Press **Start show**: host greets → reads Mum's message → asks Mum's question (say "Yes") → "How are you feeling?" (say "Honestly? Tired. Throat's still sore.") → done in ~30 s. Report appears; Mum's phone shows **Sarah checked in ✓** and **Yes**. |
| 1:12 | "She told the truth. It went into her diary, for her doctor. Not onto her mum's worry list." |
| 1:20 | "A check-in. A diary for her doctor. A message from the people she loves. One show. No forms." |
| 1:32 | "Can't talk today? Tap. Can't use your hands? Your carer answers. Really bad day? Thirty seconds." |
| 1:42 | "Mum typed that on her lunch break. Sarah heard it, answered, and her doctor gets the report." |
| 1:52 | "SafeTrase FM. Be informed. Not alarmed. Not alone." |

## Community (Sue's priority) — show it in 30 seconds
- Sarah's phone → **Community** tab: today's prompt ("Celebrate a tiny win"), rooms (Good news, Chemo, Transplant, Carers), reactions (💛 Sending love, 🙌 Me too, 🌱 You've got this).
- "People on chemo can't go to support groups: crowds are dangerous. So the support group comes to them." Post a 10-second video on stage, or have a judge scan **QR → Visit the community** and post one. It appears on Sarah's phone within seconds.
- Tap **Play in my show** on a post: tomorrow's show plays it in "From the community". The community feeds the radio, the radio brings people back to the community.
- Safety: first names only, medical-advice words (doses, cures) wait for a check, two reports hide a post.

## Live radio
- Near the end of the show: a few minutes of real **ABC Classic 2** (calm, no talk), live. Switch it off or pick another ABC station in Settings → My show. If the stream can't connect, the show plays its own music instead.

## The live moment (judging / Q&A, ~60 seconds)
1. Press **QR** → "Join Sarah's family". "Scan this. You're now in Sarah's family. Write her a message or a yes/no question."
2. Sarah's phone buzzes "*Name* wants to join". Tap **Approve** on Sarah's phone. (Nothing plays until you approve.)
3. Their message is filed by what they said: "good luck Tuesday" lands on Tuesday. Set **Show day** to that day if needed.
4. **Start show**. The host reads their message or asks their question. Answer **Yes** out loud.
5. "Look at your phone." Their screen shows **Sarah heard it** and **Sarah answered: Yes**. That's the product loop: the answer goes back only to the person who asked.

## If something goes wrong
- Mic mishears / loud room: press **Simulate answer**, or keys **Y / N / U** and **1 / 2 / 3**.
- Skip ahead: **Jump to…**. Show stalls: close it and press Start show again.
- No sound: keep going, the captions light up word by word.
- Live offline (venue Wi-Fi): the rest of the demo still works, everything runs on the laptop.

## Studio voice
- ElevenLabs: make it once on the presenter laptop (102 lines, ~5,000 characters; the free plan has 10,000 a month), export, add the `voice-pack` folder to the Netlify site. The free plan is non-commercial and asks for credit: the try page shows "Host voice by ElevenLabs".
- Judges' names in "Here's a message from Priya" are made live with your key on the presenter laptop; without a key, the host says "someone new in your circle" in the same voice.
- Or **Record host lines**: a teammate reads the lines for the demo day.

## Q&A answers
- **Privacy?** Sarah decides everything. Family see "checked in ✓"; a one-word summary only if she allows it; answers go back only to whoever asked; the diary is hers alone, not even carers. Enforced by the database (38 privacy checks, plus 16 for the live join).
- **Another app?** It's a feature of SafeTrase: the reason to open it every morning.
- **Medical advice?** Never. No diagnosis, no doses. Fever, chills or trouble breathing shows a card to call the care team or 000. Doctor summary says "Not a diagnosis".
- **Cost?** The show runs on templates and a pre-made voice, so close to zero per listener. Live AI is optional.
- **Can't talk?** Tap mode, carer answers (marked "entered by carer"), 30-second rough-day show.
- **Real data?** All fictional; the alert is labelled DEMO.
