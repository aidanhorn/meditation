#!/usr/bin/env python3
"""Decode the built track and check that every bell is where the spec says.

    python3 tools/check_audio.py

Spec: one bell at 10 minutes, two at 20, one at 30 and so on, deeper on each
hour, ending at 3 hours, with minute 0 marked 10 seconds after Start.
"""
import gzip
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from make_audio import BELL, BELLS, DEEP, RATE  # noqa: E402

TRACK = HERE.parent / "audio" / "sit-v1.mp3.gz"

# Written out from the spec, not taken from make_audio, so a mistake there shows.
EXPECTED = [(10, 1, False)] + [
    (10 + minutes * 60, 1 if minutes % 20 == 10 else 2, minutes % 60 == 0)
    for minutes in range(10, 181, 10)
]


def decode(path):
    with tempfile.TemporaryDirectory() as folder:
        mp3 = Path(folder) / "sit.mp3"
        mp3.write_bytes(gzip.decompress(path.read_bytes()))
        raw = subprocess.run(
            ["gst-launch-1.0", "-q", "filesrc", f"location={mp3}", "!", "decodebin", "!",
             "audioconvert", "!", f"audio/x-raw,format=S16LE,channels=1,rate={RATE}", "!",
             "fdsink", "fd=1"],
            check=True, capture_output=True).stdout
    return np.frombuffer(raw, "<i2")


def main():
    pcm = decode(TRACK)
    loud = np.flatnonzero(np.abs(pcm.astype(np.int32)) > 250)
    bells = np.split(loud, np.flatnonzero(np.diff(loud) > RATE) + 1)
    lengths = [(b[-1] - b[0]) / RATE for b in bells]
    single = min(lengths)
    f0 = BELLS[BELL][0]

    found = []
    for bell, length in zip(bells, lengths):
        first_second = pcm[bell[0] : bell[0] + RATE]
        pitch = np.argmax(np.abs(np.fft.rfft(first_second))) * RATE / len(first_second)
        deep = abs(pitch - f0 * DEEP) < abs(pitch - f0)
        found.append((bell[0] / RATE, 2 if length > single + 1.5 else 1, deep))

    problems = []
    if len(found) != len(EXPECTED):
        problems.append(f"expected {len(EXPECTED)} bells, found {len(found)}")
    for (want_s, want_n, want_deep), (got_s, got_n, got_deep) in zip(EXPECTED, found):
        label = f"{int(got_s - 10) // 60:>3} min  {got_n} x {'deep' if got_deep else 'normal'}"
        ok = abs(got_s - want_s) < 0.3 and (got_n, got_deep) == (want_n, want_deep)
        print(f"{label:<22} at {got_s:9.2f} s  {'ok' if ok else 'WRONG'}")
        if not ok:
            problems.append(f"wrong bell at {got_s:.2f} s, wanted {want_n} at {want_s} s")

    print(f"track length {len(pcm) / RATE:.1f} s, peak {np.abs(pcm.astype(np.int32)).max()} of 32767")
    if problems:
        raise SystemExit("\n".join(problems))
    print("all bells match the spec")


if __name__ == "__main__":
    main()
