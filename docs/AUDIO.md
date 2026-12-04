# SafeTrase FM audio

The bundled show runs for **about 99 seconds** before answers, including the optional instrumental breathing break and closing tune. The two questions take under 1.5 seconds each. All eight WAVs are mono 16 kHz, 16-bit PCM; playback needs no speech engine, key or network audio service.

`public/audio/tracks.json` is the broadcast transcript and duration manifest, in program order. Use `/audio/{key}.wav` and `/audio/tracks.json` in the player. `text` includes only the spoken words; `seconds` is the full file length, including instrumental tails. The short response prompts do not contain a baked-in wait. The player can pause for an answer without replaying or cutting off speech.

## Credits and disclosure

- Original host copy, fictional place bulletin (Finch Lane Market), fictional listener note (Jo), score, and mix were created for SafeTrase FM. The family-message line and station signoff use the supplied SafeTrase FM copy.
- Microsoft Catherine (English, Australia) is the host. She asks “Had breakfast?” and “How are you feeling?” without a music bed or a recorded wait. The bulletin and listener tip are each identified as samples in the audio itself.
- Microsoft Zira (English, United States) voices only Mum’s synthetic sample: “Morning darling, the lemon tree’s gone mad. I’m saving you a bag.” Label the sample before playback. A scheduled family recording and its caption replace this track for the day; they do not go through the generator.
- Synthesis is local and uses only the scripted lines below `PROGRAM` in `scripts/generate-audio.py`. No diary text, health data or personal recordings are input or uploaded. No voice is cloned and no engine files are distributed.
- “Window Seat” is the original instrumental theme. Its D-major waltz, melody, chord voicings, and variations live in the generator. Felt keys, plucked strings, bass, and a quiet reed are synthesized from oscillators, with no samples, loops, stock music, or downloaded soundfonts. The same theme introduces the station, opens up during the breathing break, and resolves in the signoff.

## Rebuild or verify

From the project root on Windows, with Python 3.9+ and Windows PowerShell 5.1:

```powershell
python scripts/generate-audio.py
python scripts/generate-audio.py --verify
```

Rebuilding requires the installed Windows OneCore tokens `MSTTS_V110_enAU_CatherineM` and `MSTTS_V110_enUS_ZiraM`. The generator opens each exact token with `SAPI.SpObjectToken`, verifies which voice was selected, and fails if it cannot use that voice. It does not change the registry or install anything. Speech and music are rendered and checked in a temporary directory before publishing to `public/audio/`. Regenerate the set after changing a line or musical cue; speech-engine versions can affect timing.

Verification alone also works off Windows with just Python. It checks the WAV set, manifest order, transcripts, exact sample-derived durations, format, payload sizes, peak levels, instrumental tails, and that response prompts do not end with a long silence. It reports the measured total instead of requiring a target runtime, and does not modify any assets.

## Prefer a real presenter?
Record any of the seven host lines exactly as captioned in `public/audio/tracks.json`. Export each take as mono 16 kHz, 16-bit PCM WAV, under 30 seconds; use the manifest key as its filename (e.g. `breakfast.wav`). Keep the takes outside the repository. On the build PC, run `python scripts/generate-audio.py --host-takes "C:\path\to\takes"` to mix them with the station music. Missing host lines use Catherine; Mum’s scheduled messages are untouched. For an audition that does not change the app, add `--output "C:\path\to\audition"`. If publishing new audio, bump the cache version in `public/sw.js`.
