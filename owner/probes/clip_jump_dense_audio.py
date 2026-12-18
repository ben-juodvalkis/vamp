"""Where each click of a clip_jump_dense_run.js take landed.

    uv run --no-project --with numpy --with soundfile python owner/probes/clip_jump_dense_audio.py <take> <run.json> [-v]

Every step of a phase asked for the start of a beat of a metronome loop, so
the take should click on every step, high when beat 1 was asked for. Prints,
per phase, how many steps clicked within 40 ms of their line, how far off,
and how many carried the right click. The take starts at the run's `start`.
"""
import json
import sys

import numpy as np
import soundfile as sf

x, sr = sf.read(sys.argv[1], always_2d=True)
x = x.mean(1)
run = json.load(open(sys.argv[2]))
spb = 60.0 / run["tempo"]
env = np.abs(x)
th = 0.08 * np.percentile(env, 99.9)
# An onset: the first sample over the threshold after 15 ms under it.
loud = np.where(env > th)[0]
on = loud[np.r_[True, np.diff(loud) > 0.015 * sr]]


def high(i):
    seg = x[i:i + int(0.02 * sr)]
    f = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), sr))
    return int(np.argmax(f)) > 1340


clicks = [(run["start"] + i / sr / spb, high(i)) for i in on if i + 0.02 * sr < len(x)]
pre = [c for c in clicks if run["origin"] + 0.5 < c[0] < run["phases"][0]["start"] - 0.5]
off = [(t - round(t)) * spb * 1000 for t, _ in pre]
base = float(np.median(off))
print("%d clicks; before any jump they sit %.2f ms off the beat (%d clicks)" % (len(clicks), base, len(off)))
for p in run["phases"]:
    steps = [s for s in run["steps"] if s["phase"] == p["name"] and not s["restore"]]
    errs, right = [], 0
    for s in steps:
        near = [(abs(t - s["line"]), t, h) for t, h in clicks if abs(t - s["line"]) * spb < 0.040]
        if not near:
            continue
        _, t, h = min(near)
        errs.append((t - s["line"]) * spb * 1000 - base)
        right += h == (s["beat"] == 0)
    heard = [c for c in clicks if p["start"] - 0.05 < c[0] < p["end"] - 0.05]
    print("%-10s step %3.0f ms: %2d steps, %2d clicked on their line, %2d the right beat; %2d clicks heard; off the grid %s" % (
        p["name"], p["step"] * spb * 1000, len(steps), len(errs), right, len(heard),
        "-" if not errs else "median %.2f, %.2f to %.2f ms" % (np.median(errs), min(errs), max(errs))))
    if "-v" in sys.argv:
        print("   ", " ".join("%.3f%s" % (t - p["start"], "H" if h else "") for t, h in heard))
