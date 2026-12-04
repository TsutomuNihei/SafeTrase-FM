# What belongs on the station?

The strongest demo is not “AI plays eight things”; it is **one family conversation with two deliberately different audiences**. The private answer can be honest because the family receipt says so little.

## Feature map

1. **Few reasons to open the existing alerts app → a familiar morning voice.** Use a reusable episode shell and Mum’s dated postcard. Let her record ahead. Test whether that actually improves return visits; do not claim retention from a hackathon demo.
2. **Low energy → fork the entrance, not the product.** Press Play when the show is welcome. “Just check in” writes a private entry in one tap and leaves sharing optional. No streaks, guilt or mandatory questions.
3. **A truthful answer → private review → two separate exits.** Sarah chooses and reviews a doctor copy. By default family gets only the dated receipt she sends. Sarah can separately ask for a callback after a gap in shared receipts; this never reads her private answers. “Checked in” doesn’t mean “clinically okay”.
4. **Tired hands or speech difficulty → several input paths.** Timed spoken turns, typed notes, big choices and a named carer-assisted mode. No cloud transcription is required to listen back to a voice note.
5. **Cost and latency → reuse audio; compute only on request.** A model is an optional transcriber, not the presenter or an interpreter of symptoms. One fictional listener tip demonstrates the community slot without creating a moderation queue.

## What other builders demonstrated

- [Symmie](https://github.com/NixePix/symmie-the-symptom-tracker): its README describes a local PWA diary, low-friction symptom entry and a doctor export. This supports local storage and an explicitly prepared consultation copy. It is a similar-purpose project, not cited as a competition winner.
- [DigiMemoir, Roche Dementia Hackathon](https://github.com/nathanyaqueby/roche-dementia-hackathon): a team prototype makes family memories speak when a person or object is recognised. The transferable idea is the familiar story, not the camera recognition. Hackathon participation, not a verified prize.
- [MemoryBridge](https://github.com/CryptonV8/memorybridge): the team reports an “Award 1” in Agents for Good in its README. It separates caregiver and assisted-user experiences and requires approval before a routine activates. Borrow the explicit approval, **not** missed-routine escalation; Sue’s brief asks for privacy, not surveillance. Award claim is repository-reported, not independently adjudicated here.

These are design precedents; no application code, audio or artwork was copied from these projects.

## Latency & budget

The first play is an ordinary static media play. Bundled audio, typed/quick answers and a private microphone recording use **zero model calls**. The public station assets are cached after the first successful load on HTTPS/localhost. Microphone and autoplay permissions remain browser-dependent.

Optional [Groq Whisper Large V3 Turbo](https://console.groq.com/docs/speech-to-text): listed at **US$0.04 per audio hour**, with a 10-second minimum per request. A 20-second answer costs `20 / 3600 × $0.04 ≈ US$0.00022` (0.022 US cents) for transcription alone. One such clip daily for 1,000 people is roughly US$6.67 per 30 days in speech processing, excluding retries. The demo limits paid submissions; it is not provisioned for that population. Network upload, cold starts and queuing dominate short clips; the vendor’s 216× processing figure is not an end-to-end response-time promise. Instrument tap-to-audio and stop-to-editable-text on the target network before quoting timings.

PC/LAN mode needs no paid account. Hosting, Redis commands, bandwidth and stored audio are separate from transcription. A constantly polling receiver is not free at scale: a short fast demo window, slower idle polling and pausing hidden tabs keep requests down. For production, budget against actual active minutes and usage; consider platform push only with opt-in. No per-person total-cost guarantee.

## What to add next (after user testing)

First test: can five intended users on their own devices finish a difficult-day check-in, say who can see it, recover from a denied mic, and review a doctor copy? Ask family members if they can schedule tomorrow’s postcard unaided. Invite users to try it for a week before claiming a daily habit.

If recordings are loved but creating one per day is work, test **“evergreen postcard”**: Mum explicitly marks one short clip reusable when there is no new message; Sarah hears it labelled as a favourite, never passed off as newly recorded. This offers more sustainable personalisation than a bigger AI model.

Defer open community posting, automated diagnoses, public song catalogues, emergency escalation and voice cloning. Exa credits could fund an editor’s discovery of non-medical material **off the playback path**, never health alerts or queries derived from the diary. AutoHand/Prune trials are optional development resources, not runtime dependencies. The prototype continues to work after all three offers expire.
