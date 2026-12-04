"""Render SafeTrase FM offline with installed Windows OneCore voices."""

import argparse
from array import array
import base64
from dataclasses import dataclass
from functools import lru_cache
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import wave


ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "public" / "audio"
SR = 16000
CATHERINE = "MSTTS_V110_enAU_CatherineM"
ZIRA = "MSTTS_V110_enUS_ZiraM"


@dataclass(frozen=True)
class Track:
    text: str
    lead: float = 0.08
    tail: float = 0.12
    voice: str = CATHERINE


# Let the voice phrase a complete thought. Music cues are relative to the
# actual performance; the two questions hand straight back to the player.
PROGRAM = {
    "intro": Track("Morning, Sarah. Here’s your show.", lead=0.46, tail=0.65),
    "places": Track("Sample bulletin: Finch Lane Market opens on Tuesday.", lead=0.21, tail=0.40),
    "mum": Track("Morning darling, the lemon tree’s gone mad. I’m saving you a bag.", voice=ZIRA),
    "breakfast": Track("Had breakfast?"),
    "checkin": Track("How are you feeling?"),
    "breathe": Track("Take a breath, if you like.", lead=0.42, tail=34.0),
    "listener": Track("A sample tip from Jo: put a star beside your favourite recipes.", lead=0.23, tail=0.45),
    "signoff": Track("Be informed. Not alarmed. Not alone.", lead=0.25, tail=36.0),
}


SAPI = r"""
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$dir = $env:SAFETRASE_AUDIO_TMP
$list = Get-Content -Raw -Encoding UTF8 (Join-Path $dir 'prompts.json') | ConvertFrom-Json
$prefix = 'HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens\'
foreach ($p in $list) {
    $speaker = New-Object -ComObject SAPI.SpVoice
    $token = New-Object -ComObject SAPI.SpObjectToken
    $id = $prefix + $p.voice
    $token.SetId($id, '', $false) # Open this installed token; never create one.
    $speaker.Voice = $token
    if ($speaker.Voice.Id -ne $id) { throw "Voice mismatch: expected $id" }
    Write-Output ($p.key + ': ' + $speaker.Voice.GetDescription())
    $stream = New-Object -ComObject SAPI.SpFileStream
    $fmt = New-Object -ComObject SAPI.SpAudioFormat
    $fmt.Type = 18 # SAFT16kHz16BitMono
    $stream.Format = $fmt
    $stream.Open((Join-Path $dir ($p.key + '.wav')), 3, $false)
    try {
        $speaker.AllowAudioOutputFormatChangesOnNextSet = $false
        $speaker.AudioOutputStream = $stream
        $null = $speaker.Speak($p.text, 16) # SVSFIsNotXML, synchronous
    } finally { $stream.Close() }
}
"""


def synthesize(directory, takes=None):
    # A recorded performance can replace any presenter line, without changing
    # captions, cue timing or the mix. Never use these takes for Mum's postcard.
    prompts = []
    for key, track in PROGRAM.items():
        path = takes / f"{key}.wav" if takes and key != "mum" else None
        if path and path.is_file():
            samples = decode(path)
            if len(samples) > SR * 30 or not any(abs(n) > 700 for n in samples):
                raise ValueError(f"{path}: expected an audible spoken take under 30 seconds")
            (directory / f"{key}.wav").write_bytes(path.read_bytes())
            print(f"{key}: recorded presenter take", flush=True)
        else:
            prompts.append(dict(key=key, voice=track.voice, text=track.text))
    (directory / "prompts.json").write_text(json.dumps(prompts), encoding="utf-8")
    env = dict(os.environ, SAFETRASE_AUDIO_TMP=str(directory))
    subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand",
                    base64.b64encode(SAPI.encode("utf-16le")).decode("ascii")],
                   env=env, check=True)


def decode(path):
    with wave.open(str(path), "rb") as wav:
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth(), wav.getcomptype()) != (
                SR, 1, 2, "NONE"):
            raise ValueError(f"{path}: expected mono {SR} Hz 16-bit PCM")
        count = wav.getnframes()
        samples = array("h", wav.readframes(count))
    if sys.byteorder != "little":
        samples.byteswap()
    if count != len(samples) or not count:
        raise ValueError(f"{path}: empty or truncated sample data")
    return samples


def voice_stem(path, personal):
    data = decode(path)
    # Trim only engine padding. Retain low-energy onset/release consonants.
    first = next(i for i, n in enumerate(data) if abs(n) > 85)
    last = next(i for i, n in enumerate(reversed(data)) if abs(n) > 85)
    data = data[max(0, first - 640):min(len(data), len(data) - last + 720)]
    voiced = [n for n in data if abs(n) > 700]
    rms = math.sqrt(sum(n*n for n in voiced) / len(voiced)) / 32768
    gain = min(3.0, 0.168 / rms)
    # A gentle high-pass takes out DC; a high shelf softens the synthetic
    # sibilants. The personal message has a slightly closer, warmer sound.
    stem = array("f")
    prev = hp = lp = 0.0
    for n in data:
        x = n / 32768
        hp = 0.982 * (hp + x - prev)
        prev = x
        lp += (0.50 if personal else 0.64) * (hp - lp)
        y = gain * (0.78 * lp + 0.22 * hp)
        if abs(y) > 0.58:
            y = math.copysign(0.58 + 0.22 * math.tanh((abs(y)-0.58)/0.22), y)
        stem.append(y)
    return stem


TAU = math.tau


@lru_cache(maxsize=384)
def tone(kind, midi, duration):
    """Original additive instruments, no samples or soundfonts."""
    f = 440 * 2 ** ((midi - 69) / 12)
    partials = {
        "felt": ((1, 1, 0.91), (2.002, 0.30, 2.9), (3.006, 0.12, 4.3),
                 (5.008, 0.045, 7.8)),
        "string": ((1, 0.93, 1.22), (2, 0.35, 2.9), (3, 0.17, 4.7),
                   (4.003, 0.07, 6.2)),
        "bass": ((1, 1, 0.95), (2, 0.31, 1.9), (3, 0.12, 3.8)),
        "reed": ((1, 1, 0.12), (2, 0.08, 0.35), (3, 0.055, 0.4)),
    }[kind]
    attack = {"felt": 0.023, "string": 0.011, "bass": 0.044, "reed": 0.31}[kind]
    release = min(duration * 0.5, 0.38 if kind == "reed" else 0.30)
    n = round(duration * SR)
    result = array("f", [0.0]) * n
    for multiple, amp, decay in partials:
        # Second-order sine oscillator + exponential decay, calculated once
        # per unique note. No RNG or machine-specific instrument presets.
        w = TAU * f * multiple / SR
        coef = 2 * math.cos(w)
        x, y = 0.0, math.sin(w)
        factor = math.exp(-decay / SR)
        for i in range(n):
            result[i] += x * amp
            x, y = y, coef*y - x
            amp *= factor
    for i, val in enumerate(result):
        rise = min(1.0, i / (SR*attack))
        fall = min(1.0, (n-i-1) / (SR*release))
        result[i] = val * rise * fall * (2-fall)
    return result


def play(bus, seconds, kind, pitch, length, gain):
    if seconds >= len(bus)/SR:
        return
    note = tone(kind, pitch, round(length, 3))
    start = round(seconds*SR)
    for i in range(min(len(note), len(bus)-start)):
        bus[start+i] += note[i]*gain


# "Window Seat" -- 3/4 in D. Bass roots and inversions, upper voices and
# written melody cells; not a recording or an arrangement of another tune.
VOICINGS = [
    (50, (57, 61, 64, 66)), (47, (54, 57, 62, 66)),
    (43, (55, 59, 62, 66)), (45, (55, 59, 61, 64)),
    (42, (54, 57, 62, 64)), (43, (55, 59, 62, 69)),
    (45, (57, 59, 62, 64)), (50, (54, 57, 61, 64)),
]
TUNE = [
    ((0, 66, 0.86), (1, 69, 0.51), (1.66, 76, 1.22)),
    ((0, 74, 1.72), (2, 69, 0.78)),
    ((0.50, 71, 0.82), (1.50, 69, 0.48), (2.16, 66, 0.74)),
    ((0, 64, 2.28),),
    ((0, 66, 0.86), (1, 69, 0.51), (1.66, 73, 1.22)),
    ((0, 71, 1.50), (1.83, 74, 0.92)),
    ((0, 69, 1.34), (1.50, 64, 1.30)),
    ((0, 62, 2.60),),
]


def music(key, length):
    bus = array("f", [0]) * round(length*SR)
    if key in ("mum", "breakfast", "checkin"):
        return bus  # intimate message and response prompts are intentionally dry
    beat = 0.90 if key == "breathe" else 0.80
    bar = 3*beat
    initial = {"intro": 0, "places": 2, "breathe": 0, "listener": 4,
               "signoff": 0}[key]
    for n in range(math.ceil(length/bar)):
        t = 0.05 + n*bar
        chord = (initial+n) % 8
        if t >= length-0.60:
            break
        if key == "signoff" and t+bar >= length-0.60:
            chord = 7  # let the closing chord resolve
        root, upper = VOICINGS[chord]
        play(bus, t, "bass", root, 2.35*beat, 0.083)
        # A rolled chord on one; quiet thumb-and-finger answers on two/three.
        for k, pitch in enumerate(upper[:3]):
            play(bus, t+0.07+0.027*k, "felt", pitch, 1.75*beat, 0.033-0.002*k)
        play(bus, t+beat*1.04, "string", upper[2], 1.40*beat, 0.042)
        if n % 4 != 3:
            play(bus, t+beat*2.08, "string", upper[3], 0.92*beat, 0.031)
        if key == "breathe" and n % 8 in (2, 3, 5, 6):
            play(bus, t+0.14, "reed", upper[1], 2.58*beat, 0.022)
        # Bulletins have fewer melodic phrases; the instrumental sections
        # let the theme finish a thought instead of looping a short earcon.
        if key in ("breathe", "signoff", "intro") or n % 4 == 3:
            for when, pitch, hold in TUNE[chord]:
                play(bus, t+when*beat, "felt", pitch, (hold+0.15)*beat, 0.093)
    return bus


def render(key, directory):
    track = PROGRAM[key]
    speech = voice_stem(directory / (key+".wav"), track.voice == ZIRA)
    start = round(track.lead*SR)
    end = start + len(speech)
    length = end/SR + track.tail
    bed = music(key, length)
    output = array("h")
    for i, dry in enumerate(bed):
        t = i/SR
        # A little early reflection on instruments only. A smooth handoff to
        # the foreground melody after the host stops, with no pumping on words.
        wet = dry + (0.15 * bed[i-1053] if i >= 1053 else 0)
        wet += 0.085 * bed[i-1981] if i >= 1981 else 0
        before = max(0, min(1, (track.lead-t)/0.34))
        after = max(0, min(1, (t-end/SR)/1.20))
        duck = 0.29 + 0.71 * max(before, after)
        fade = min(1.0, t/0.04, (len(bed)-1-i)/(SR*1.22))
        mixed = wet * duck * max(0, fade) + (speech[i-start] if start <= i < end else 0)
        output.append(round(32767 * max(-0.96, min(0.96, mixed))))
    if sys.byteorder != "little":
        output.byteswap()
    path = directory / "mix" / (key+".wav")
    with wave.open(str(path), "wb") as target:
        target.setparams((1, 2, SR, 0, "NONE", "not compressed"))
        target.writeframes(output.tobytes())
    return dict(text=track.text, seconds=len(output)/SR)


def verify(directory):
    metadata = json.loads((directory / "tracks.json").read_text(encoding="utf-8"))
    if list(metadata) != list(PROGRAM):
        raise ValueError("Manifest keys or order do not match the broadcast")
    if {p.stem for p in directory.glob("*.wav")} != PROGRAM.keys():
        raise ValueError("WAV set does not match the broadcast")
    total_frames = 0
    for key in PROGRAM:
        path = directory / (key+".wav")
        samples = decode(path)
        secs = len(samples)/SR
        peak = max(map(abs, samples))/32768
        if metadata[key] != dict(text=PROGRAM[key].text, seconds=secs):
            raise ValueError(f"{key}: manifest does not describe the rendered file")
        if not (0.10 < peak < 0.97):
            raise ValueError(f"{key}: unexpected peak level {peak:.3f}")
        if path.stat().st_size != 44 + 2*len(samples):
            raise ValueError(f"{key}: output size does not match canonical PCM payload")
        if key in ("breathe", "signoff"):
            phrase = samples[-2*SR:-SR]
            rms = math.sqrt(sum(n*n for n in phrase)/len(phrase))
            if rms < 200:
                raise ValueError(f"{key}: expected an audible instrumental outro")
        if key in ("breakfast", "checkin"):
            silence = next(i for i, n in enumerate(reversed(samples)) if abs(n) > 85)
            if silence > SR*0.35:
                raise ValueError(f"{key}: response prompt contains a baked-in wait")
        print(f"{key:10s} {str(secs):>10s} s  {path.stat().st_size:9,d} B  "
              f"peak {20*math.log10(peak):5.1f} dBFS")
        total_frames += len(samples)
    print(f"Total: {total_frames/SR} seconds")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--verify", action="store_true", help="decode and check the existing assets")
    parser.add_argument("--host-takes", type=Path, help="optional folder of presenter recordings, e.g. intro.wav (mono 16 kHz, 16-bit PCM)")
    parser.add_argument("--output", type=Path, default=DEST, help="output or verification directory (default: public/audio)")
    args = parser.parse_args()
    if args.verify:
        verify(args.output)
        return
    with tempfile.TemporaryDirectory(prefix="safetrase-fm-") as tmp:
        directory = Path(tmp)
        mix = directory / "mix"
        mix.mkdir()
        if args.host_takes and (not args.host_takes.is_dir() or not any(
                (args.host_takes / f"{k}.wav").is_file() for k in PROGRAM if k != "mum")):
            parser.error("--host-takes must contain at least one named presenter WAV")
        synthesize(directory, args.host_takes)
        manifest = {k: render(k, directory) for k in PROGRAM}
        (mix / "tracks.json").write_bytes(
            (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))
        verify(mix)
        args.output.mkdir(parents=True, exist_ok=True)
        for name in [k+".wav" for k in PROGRAM] + ["tracks.json"]:
            # Stage on the destination volume so each file replacement is atomic.
            with tempfile.NamedTemporaryFile(dir=args.output, delete=False) as stage:
                staged = Path(stage.name)
                try:
                    stage.write((mix / name).read_bytes())
                    stage.close()
                    os.replace(staged, args.output / name)
                finally:
                    stage.close()
                    staged.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
