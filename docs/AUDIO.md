# SafeTrase FM audio

The eight WAVs in `public/audio/` are finished, bundled recordings. Playback needs no speech engine, account, API key, or network audio service. Each file is mono, 16,000 Hz, signed 16-bit linear PCM.

`public/audio/tracks.json` is the broadcast transcript and duration manifest, in program order. Use `/audio/{key}.wav` and `/audio/tracks.json` in the player. `text` includes only the spoken words; `seconds` is the full file length, including instrumental tails. The short response prompts do not contain a baked-in wait. The player can pause for an answer without replaying or cutting off speech.

## Credits and disclosure

- Original host copy, fictional place bulletin (Finch Lane Market), fictional listener note (Jo), score, and mix were created for SafeTrase FM. The family-message line and station signoff use the supplied SafeTrase FM copy.
- Voice performances use the installed Microsoft David Desktop (host) and Microsoft Zira Desktop (family-message placeholder) synthesizers via Windows SAPI. No person’s voice was recorded, copied, or cloned. No voice-engine files are distributed.
- Label the family message in the UI as **Mum · synthetic placeholder** before playback. The recording itself contains only the requested family-message sentence, so this label belongs alongside its title, not in the spoken transcript.
- “Window Seat” is the original instrumental theme. Its D-major waltz, melody, chord voicings, and variations live in the generator. Felt keys, plucked strings, bass, and a quiet reed are synthesized from oscillators, with no samples, loops, stock music, or downloaded soundfonts. The same theme introduces the station, opens up during the breathing break, and resolves in the signoff.

## Rebuild or verify

From the project root on Windows, with Python 3.9+ and Windows PowerShell 5.1:

```powershell
python scripts/generate-audio.py
python scripts/generate-audio.py --verify
```

Rebuilding requires the two named US English desktop voices installed on the machine. Only the Python standard library and built-in .NET `System.Speech` are used. If a voice is unavailable, the build fails instead of substituting a voice. The generator renders speech and music in a temporary directory, decodes and checks all eight finished mixes, then publishes them with their measured durations. Regenerate the whole set after changing a line, pause, or musical phrase. Timing can vary between speech-engine versions.

Verification alone also works off Windows with just Python: it checks all manifest keys, transcripts, exact sample-derived durations, format, payload sizes, peak levels, instrumental tails, and combined program length. It does not regenerate or modify any assets.
