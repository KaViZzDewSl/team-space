"""Builds every app sound in renderer/sounds/*.wav  (python tools/make-sounds.py, needs numpy).

One instrument for the whole app: a soft mallet (felt marimba), notes from D major only,
no bells, whooshes, clicks or pops. Rising = something starts, falling = something ends.
Alerts share one loudness; things you do yourself (send, mute) are about 9 dB quieter.
"""
import os, wave
import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "renderer", "sounds")
N = {"E4": 329.63, "A4": 440.0, "B4": 493.88, "D5": 587.33, "E5": 659.26, "Fs5": 739.99, "A5": 880.0, "D4": 293.66, "Fs4": 369.99}


def note(f, tau=0.13, amp=1.0):
    t = np.arange(int(SR * min(1.2, tau * 7))) / SR
    y = np.sin(2 * np.pi * f * t) * np.exp(-t / tau)
    y += 0.10 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / (tau * 0.5))
    y += 0.10 * np.sin(2 * np.pi * 3.93 * f * t) * np.exp(-t / (tau * 0.16))   # the wooden "tok"
    a = int(SR * 0.004)
    y[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    fade = int(SR * 0.02)
    y[-fade:] *= np.linspace(1, 0, fade)
    return amp * y


def phrase(notes):
    """notes: (start seconds, name, decay, level)"""
    parts = [(int(s * SR), note(N[n], tau, amp)) for s, n, tau, amp in notes]
    y = np.zeros(max(s + len(p) for s, p in parts) + int(SR * 0.06))
    for s, p in parts:
        y[s:s + len(p)] += p
    wet = np.zeros_like(y)                                   # a small room, very low
    for ms, g in ((17, 0.09), (29, 0.06), (43, 0.04)):
        d = int(SR * ms / 1000)
        wet[d:] += g * y[:-d]
    return y + wet


def soften(y, hz):
    f = np.fft.rfft(y)
    fr = np.fft.rfftfreq(len(y), 1 / SR)
    return np.fft.irfft(f / np.sqrt(1 + (fr / hz) ** 6), len(y))


def loud(y):
    """loudest 100 ms, dBFS"""
    w = int(SR * 0.1)
    p = np.convolve(np.pad(y, (0, w)) ** 2, np.ones(w) / w, "valid")
    return 10 * np.log10(p.max())


def ringback():
    t = np.arange(SR) / SR
    y = np.sin(2 * np.pi * 425 * t)
    a = int(SR * 0.05)
    env = np.ones(SR); ramp = 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    env[:a] = ramp; env[-a:] = ramp[::-1]
    return y * env


ALERT, SOFT, QUIET = -21, -26, -30
SOUNDS = {
    # chat
    "sent":      (phrase([(0, "A4", 0.05, 1)]), QUIET),
    "receive":   (phrase([(0, "D5", 0.07, 1)]), QUIET),
    "message":   (phrase([(0, "D5", 0.10, 1)]), SOFT),
    "dm":        (phrase([(0, "A4", 0.10, .8), (.095, "D5", 0.15, 1)]), ALERT),
    "mention":   (phrase([(0, "D5", 0.10, .8), (.095, "Fs5", 0.16, 1)]), ALERT),
    "everyone":  (phrase([(0, "A4", 0.10, .8), (.11, "D5", 0.10, .9), (.22, "Fs5", 0.18, 1)]), ALERT),
    # calls
    "ring":      (phrase([(b + s, n, 0.2, a) for b in (0, 1.0) for s, n, a in ((0, "D5", .9), (.18, "Fs5", .9), (.36, "A5", 1), (.6, "Fs5", .75))]), ALERT + 1),
    "ringback":  (ringback(), QUIET + 1),
    "join":      (phrase([(0, "D5", 0.10, .8), (.1, "A5", 0.15, 1)]), SOFT),
    "leave":     (phrase([(0, "A5", 0.09, .8), (.1, "D5", 0.15, 1)]), SOFT),
    "end":       (phrase([(0, "Fs5", 0.09, .8), (.1, "D5", 0.09, .9), (.2, "A4", 0.16, 1)]), SOFT),
    "decline":   (phrase([(0, "A4", 0.09, 1), (.16, "A4", 0.13, .9)]), SOFT),
    "in":        (phrase([(0, "A5", 0.10, 1)]), QUIET + 2),
    "out":       (phrase([(0, "A4", 0.10, 1)]), QUIET + 2),
    "mute":      (phrase([(0, "A4", 0.045, .8), (.07, "E4", 0.06, 1)]), QUIET),
    "unmute":    (phrase([(0, "E4", 0.045, .8), (.07, "A4", 0.06, 1)]), QUIET),
    "hand":      (phrase([(0, "E5", 0.08, 1), (.13, "E5", 0.12, 1)]), SOFT),
    "shareon":   (phrase([(0, "A4", 0.08, .8), (.08, "E5", 0.13, 1)]), QUIET + 2),
    "shareoff":  (phrase([(0, "E5", 0.08, .8), (.08, "A4", 0.13, 1)]), QUIET + 2),
    # rooms and reminders
    "switch":    (phrase([(0, "B4", 0.08, .8), (.08, "D5", 0.10, 1)]), QUIET + 2),
    "warning":   (phrase([(0, "D5", 0.12, 1), (.17, "D5", 0.12, 1), (.34, "A4", 0.22, 1)]), ALERT),
}

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, (y, level) in SOUNDS.items():
        y = soften(y, 4200)
        y *= 10 ** ((level - loud(y)) / 20)
        peak = np.abs(y).max()
        assert peak < 0.9, (name, peak)
        with wave.open(os.path.join(OUT, name + ".wav"), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
            w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
        print(f"{name:9} {len(y) / SR:5.2f}s  loudest {loud(y):6.1f} dB  peak {20 * np.log10(peak):6.1f} dB")
