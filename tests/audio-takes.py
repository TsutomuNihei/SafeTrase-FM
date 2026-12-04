"""Windows build rehearsal: mix an alternate host take without touching the app."""
import json
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

root = Path(__file__).resolve().parents[1]
generate = [sys.executable, str(root / "scripts" / "generate-audio.py")]
with tempfile.TemporaryDirectory() as t:
    takes, output = Path(t) / "takes", Path(t) / "audition"
    takes.mkdir()
    # Use a bundled prompt as a stand-in for a consenting presenter's dry take.
    with wave.open(str(root / "public" / "audio" / "checkin.wav"), "rb") as src:
        with wave.open(str(takes / "breakfast.wav"), "wb") as target:
            target.setparams(src.getparams())
            target.writeframes(src.readframes(src.getnframes()))
    run = subprocess.run(generate + ["--host-takes", str(takes), "--output", str(output)],
                         check=True, capture_output=True, text=True)
    assert "breakfast: recorded presenter take" in run.stdout
    before = json.loads((root / "public" / "audio" / "tracks.json").read_text(encoding="utf-8"))
    after = json.loads((output / "tracks.json").read_text(encoding="utf-8"))
    assert before.keys() == after.keys()
    assert before["breakfast"]["text"] == after["breakfast"]["text"]
    assert before["breakfast"]["seconds"] != after["breakfast"]["seconds"]
    subprocess.run(generate + ["--verify", "--output", str(output)], check=True)
print("Alternate presenter take mixed and verified outside the app.")
