#!/usr/bin/env python3
"""Synthesise the bells and build the track the app plays.

    python3 tools/make_audio.py                 # writes audio/sit-v1.mp3.gz
    python3 tools/make_audio.py --samples DIR   # writes a preview clip per bell

The whole sit is one audio file, so nothing has to run on the phone while the
bells ring. It needs numpy and GStreamer's lamemp3enc, and no downloads.
"""
import argparse
import gzip
import subprocess
import tempfile
from pathlib import Path

import numpy as np

RATE = 16000  # Hz. The highest bell partial is well under 8 kHz.
KBPS = 24  # Constant bitrate, so the browser knows exactly where it is.

# Timing in seconds. app.js also knows SETTLE, so change both together.
SETTLE = 10  # The first bell, which is minute 0.
INTERVAL = 10 * 60
SIT = 3 * 60 * 60  # The track ends here: the auto-stop.
TAIL = 12  # Lets the last bells ring out.
DOUBLE_GAP = 2.0  # Between the two strikes of a double.
DEEP = 0.6  # Pitch ratio of the bells on each hour.

# name: (fundamental Hz, ring length s, attack s, [(frequency ratio, loudness, decay s)])
BELLS = {
    "warm-bowl": (528, 7.0, 0.012, [
        (1.0, 1.0, 2.6), (1.0035, 0.55, 2.6), (2.76, 0.38, 1.5),
        (2.768, 0.18, 1.5), (5.40, 0.14, 0.7), (8.93, 0.05, 0.3)]),
    "bright-bell": (784, 6.0, 0.006, [
        (0.5, 0.25, 2.2), (1.0, 1.0, 1.6), (1.19, 0.25, 1.0),
        (2.0, 0.40, 0.9), (2.74, 0.20, 0.5)]),
    "soft-chime": (660, 6.0, 0.015, [
        (1.0, 1.0, 2.0), (2.0, 0.18, 1.2), (3.0, 0.06, 0.6), (4.07, 0.08, 0.35)]),
}
BELL = "warm-bowl"  # The bell the app uses.


def strike(name, deep=False):
    f0, ring, attack, partials = BELLS[name]
    if deep:
        f0 *= DEEP
    t = np.arange(int(ring * RATE)) / RATE
    y = sum(a * np.exp(-t / d) * np.sin(2 * np.pi * f0 * r * t) for r, a, d in partials)
    rise = int(attack * RATE)
    y[:rise] *= np.sin(np.linspace(0, np.pi / 2, rise)) ** 2
    fade = int(1.5 * RATE)
    y[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    # Leaves headroom for the second strike landing on the first one's tail.
    return 0.65 * y / np.abs(y).max()


def chime(name, strikes, deep=False):
    one = strike(name, deep)
    gap = int(DOUBLE_GAP * RATE)
    out = np.zeros(len(one) + gap * (strikes - 1))
    for i in range(strikes):
        out[i * gap : i * gap + len(one)] += one
    return out


def schedule():
    """Yield (second, strikes, deep) for every bell in the track."""
    yield SETTLE, 1, False
    for n in range(1, SIT // INTERVAL + 1):
        yield SETTLE + n * INTERVAL, 1 if n % 2 else 2, n * INTERVAL % 3600 == 0


def track(name):
    position = 0
    for second, strikes, deep in schedule():
        start = second * RATE
        yield np.zeros(start - position)
        sound = chime(name, strikes, deep)
        yield sound
        position = start + len(sound)
    yield np.zeros((SETTLE + SIT + TAIL) * RATE - position)


def encode(blocks, path):
    """Encode blocks of samples (floats in -1..1) to a mono MP3."""
    command = [
        "gst-launch-1.0", "-q", "fdsrc", "fd=0", "!",
        "rawaudioparse", "format=pcm", "pcm-format=s16le",
        f"sample-rate={RATE}", "num-channels=1", "!",
        "audioconvert", "!",
        "lamemp3enc", "target=bitrate", f"bitrate={KBPS}", "cbr=true", "!",
        "filesink", f"location={path}",
    ]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as process:
        for block in blocks:
            process.stdin.write((block * 32767).astype("<i2").tobytes())
        process.stdin.close()
    if process.returncode:
        raise SystemExit(f"gst-launch-1.0 failed with exit code {process.returncode}")


def build_track():
    target = Path(__file__).resolve().parent.parent / "audio" / "sit-v1.mp3.gz"
    target.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        mp3 = Path(folder) / "sit.mp3"
        encode(track(BELL), mp3)
        raw = mp3.read_bytes()
    target.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
    print(f"{target}: {BELL}, {len(raw) / 1e6:.1f} MB of audio, "
          f"{target.stat().st_size / 1e3:.0f} kB to download")


def build_samples(folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    pause = np.zeros(RATE // 2)
    rows = []
    for name in BELLS:
        clip = [chime(name, 1), pause, chime(name, 2), pause, chime(name, 2, deep=True)]
        encode(clip, folder / f"{name}.mp3")
        rows.append(
            f'<h2>{name.replace("-", " ").title()}</h2>'
            f'<audio controls preload="auto" src="{name}.mp3"></audio>')
    (folder / "index.html").write_text(
        '<!doctype html><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        "<title>Bell samples</title>"
        "<style>body{font-family:system-ui;background:#111;color:#ddd;"
        "max-width:28rem;margin:2rem auto;padding:0 1rem}audio{width:100%}</style>"
        "<h1>Pick a bell</h1>"
        "<p>Each clip plays one strike (10 minutes), then two (20 minutes), "
        "then the deeper pair you hear on the hour.</p>"
        + "".join(rows))
    print(f"{len(BELLS)} samples in {folder}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--samples", metavar="DIR", help="write preview clips instead")
    options = parser.parse_args()
    build_samples(options.samples) if options.samples else build_track()
