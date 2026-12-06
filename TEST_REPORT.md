# Test report: SafeTrase FM (Sat 5 Dec 2026, simplified 30-second build)

**125 of 125 automated checks passed.** Headless Chrome; real PostgreSQL 16 with a Supabase stand-in.

| Suite | Result |
|---|---|
| The 30-second check-in | 14/14 |
| Live QR join | 20/20 |
| Community, radio, calm UI | 12/12 |
| Human voice (ElevenLabs mocked) | 16/16 |
| Database: accounts privacy | 38/38 |
| Database: live join | 16/16 |
| Database: community | 9/9 |

## The 30-second check-in
- ✅ left phone: Sarah's check-in home
- ✅ right phone: Mum can write to Sarah
- ✅ only Sarah and Mum, no sample messages or questions
- ✅ message waits to be read today
- ✅ check-in = hello, Mum’s message, Mum’s question, how are you, done
- ✅ Mum’s text is read out in the host voice
- ✅ the host said every line, in order
- ✅ check-in report shows mood and Mum’s question + answer
- ✅ Mum sees "Sarah checked in"
- ✅ Mum sees Sarah’s answer
- ✅ answers are saved in Sarah’s private diary (for the doctor)
- ✅ radio button offered after the check-in
- ✅ tap mode setting exists
- ✅ no page errors

## Live QR join
- ✅ stage connects to live join
- ✅ show-day picker moves the whole app to that day
- ✅ judge lands on record screen, waiting for Sarah
- ✅ stage shows the join live
- ✅ Sarah's phone shows the request to approve
- ✅ judge sees "we think this is a yes/no question"
- ✅ default day = the stage's show day
- ✅ judge sees "Sent to Sarah"
- ✅ approved question filed into that day
- ✅ judge's phone updates: Sarah let you in
- ✅ Priya's question is in today's check-in
- ✅ check-in asked Priya’s question
- ✅ judge's phone shows Sarah heard it
- ✅ judge's phone shows Sarah's answer: Yes
- ✅ understands good luck + day
- ✅ understands a yes/no question
- ✅ plain message stays a message for the show day
- ✅ Back to today resets the day
- ✅ Tap mode: big buttons, no listening
- ✅ no page errors

## Community, radio, calm UI
- ✅ Sarah's phone has a Community tab with today's prompt
- ✅ no fake example posts
- ✅ video records with the camera (fake camera)
- ✅ video uploads and the post is shared live
- ✅ stage feed shows Kim's post live
- ✅ reacting adds a heart
- ✅ community post is in the morning show
- ✅ medical-advice post waits for a check
- ✅ live ABC radio is on by default (ABC Classic 2)
- ✅ settings show the radio switch
- ✅ calm palette in use
- ✅ no page errors

## Human voice (ElevenLabs mocked)
- ✅ voice studio card visible in Sarah settings
- ✅ whole show fits the 10k free ElevenLabs credits
- ✅ wrong key explains itself
- ✅ voices load, Australian woman first and selected
- ✅ preview calls ElevenLabs with chosen voice + model
- ✅ studio voice made for every line
- ✅ status shows studio voice on (ElevenLabs)
- ✅ show uses the studio voice
- ✅ every fixed line of today's check-in has studio audio
- ✅ export zip has manifest + mp3 per line
- ✅ judge's phone (no key) plays the hosted studio voice
- ✅ try page credits ElevenLabs
- ✅ remove studio voice clears it
- ✅ record-the-host saves a line
- ✅ show plays the recorded human line
- ✅ no page errors

## Database: accounts privacy
- ✅ profiles created by sign-up trigger
- ✅ profile name falls back to email name
- ✅ listener creates own circle
- ✅ (checked) cannot create a circle for someone else
- ✅ join by code (case-insensitive)
- ✅ new member starts pending
- ✅ pending member cannot post notes
- ✅ pending member cannot approve self
- ✅ member update of own status is ignored
- ✅ wrong code is refused
- ✅ listener sees 3 join requests
- ✅ listener sees names of people asking to join
- ✅ active member uploads voice note
- ✅ active member asks a question
- ✅ listener hears Mum's note
- ✅ listener can download Mum's audio
- ✅ check-in upsert works twice
- ✅ listener writes diary, check-in, summary, answer, share
- ✅ Mum cannot read Sarah's diary
- ✅ Mum sees "checked in"
- ✅ Mum does not see the one-word summary (not allowed)
- ✅ Mum sees the answer to her question
- ✅ Mum does not see what Sarah shared with Priya
- ✅ Mum cannot fake an answer
- ✅ Mum cannot give herself more permissions
- ✅ Priya cannot see Mum's answer
- ✅ Priya cannot hear Mum's note
- ✅ Priya cannot download Mum's audio
- ✅ Priya cannot see Mum's question
- ✅ Priya sees what Sarah shared with her
- ✅ Jake sees the one-word summary
- ✅ Jake (carer) still cannot read the diary
- ✅ carer checks in, notes and summarises for Sarah
- ✅ stranger sees nothing
- ✅ stranger sees only own profile
- ✅ approved tips visible to everyone
- ✅ signed-out visitor sees nothing
- ✅ removed member loses access

## Database: live join
- ✅ judge joins (row created with own id)
- ✅ judge cannot approve self, fake answers or "heard"
- ✅ judge sends the message
- ✅ another judge cannot see it
- ✅ stage functions refuse a wrong key
- ✅ first stage claims the demo
- ✅ a second stage cannot take over
- ✅ stage sees the drop
- ✅ stage fetches the audio
- ✅ judges can read the show day
- ✅ judge sees approved, heard and Sarah's answer
- ✅ judge cannot undo approval
- ✅ six messages per person maximum
- ✅ signed-out visitor sees no drops
- ✅ a closed stage hands over to a new laptop
- ✅ the old stage key stops working

## Database: community
- ✅ medical-advice post is held for a check
- ✅ member uploads media into own folder
- ✅ cannot upload into someone else's folder
- ✅ others see only live posts
- ✅ reacting works
- ✅ cannot post as someone else
- ✅ cannot delete someone else's post
- ✅ two reports hide a post
- ✅ signed-out visitors see no hidden posts

## Not tested here
- Real phones, real mics, your Supabase project, your ElevenLabs key, the ABC streams (no internet in this workspace).
