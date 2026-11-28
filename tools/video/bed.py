"""Code-made background bed for the demo video: warm pad + soft plucks, D major, 96 BPM. Usage: bed.py seconds out.wav"""
import sys, numpy as np, wave
dur = float(sys.argv[1]); out = sys.argv[2]; sr = 44100
t = np.arange(int(dur * sr)) / sr
def note(f, start, length, amp, kind='pad'):
    y = np.zeros_like(t); i0 = int(start * sr); i1 = min(len(t), int((start + length) * sr))
    if i0 >= len(t): return y
    tt = t[i0:i1] - start
    if kind == 'pad':
        env = np.minimum(1, tt / 1.2) * np.minimum(1, (length - tt) / 1.5)
        s = sum(np.sin(2 * np.pi * f * k * tt + 0.3 * k) / k ** 1.6 for k in (1, 2, 3)) + 0.5 * np.sin(2 * np.pi * f * 1.003 * tt)
    else:
        env = np.exp(-tt * 5.5) * np.minimum(1, tt / 0.004)
        s = np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * 2 * f * tt) * np.exp(-tt * 9)
    y[i0:i1] = amp * env * s; return y
mid = lambda n: 440 * 2 ** ((n - 69) / 12)
prog = [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 55, 59], [45, 52, 57, 61]]  # D  Bm  G  A
beat = 60 / 96; bar = 4 * beat
y = np.zeros_like(t); b = 0; tm = 0.0
arp = [0, 2, 3, 2, 1, 3, 2, 3]
while tm < dur:
    ch = prog[b % 4]
    for n in ch: y += note(mid(n), tm, bar + 0.6, 0.05)
    for k in range(8):
        if tm + k * beat / 2 < dur - 2: y += note(mid(ch[arp[k]] + 12), tm + k * beat / 2, 0.9, 0.06 if k % 2 == 0 else 0.04, 'pluck')
    tm += bar; b += 1
# simple stereo widening + reverb-ish tail (feedback delays)
L = y.copy(); R = np.roll(y, int(0.011 * sr))
for d, g in ((0.149, 0.28), (0.231, 0.22), (0.337, 0.16)):
    k = int(d * sr); L[k:] += g * R[:-k]; R[k:] += g * L[:-k]
st = np.stack([L, R], 1)
fade = np.minimum(1, np.minimum(t / 2.0, (dur - t) / 3.0))[:, None]; st *= fade
st /= np.max(np.abs(st)) + 1e-9; st *= 0.5
w = wave.open(out, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes((st * 32767).astype(np.int16).tobytes()); w.close()
print('ok', out)
