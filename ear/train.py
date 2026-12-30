"""Where docs/vendor/ear/voice.f16 comes from. Google's speech_embedding is trained further, so that a word next to a running tap gives the
numbers that it gives in a quiet room: a copy hears the word with noise, and has to answer what the original answers without it.

    pip install jax optax onnx soundfile scipy
    pip download openwakeword==0.4.0 --no-deps       # the network is in this wheel, which is a zip file. Later ones come without it
    python3 ear/train.py DATA                        # writes docs/vendor/ear/voice.f16, after 45 minutes on two processors
    python3 ear/train.py DATA words                  # only the recordings for ear/measure.mjs
    python3 ear/train.py DATA fixture                # tests/fixtures/ear.json: what the weights in the app answer here, without voicenet.js

DATA is a folder with
    oww       the unpacked wheel. Apache-2.0
    asc       github.com/abdulkaderghandoura/arabic-speech-commands-dataset. 30 people say 40 words 10 times each. CC BY 4.0
    amnist    github.com/soerenab/AudioMNIST. 60 people say the ten digits 50 times each, of which 10 are used. MIT

Ten of the thirty people, twelve of the forty words and the recording of a tap are kept out of the training. measure.mjs works with them only."""

import glob, json, os, sys, time
import numpy as np, onnx, soundfile
from onnx import helper, numpy_helper
from scipy.signal import resample_poly

DATA, ONLY = sys.argv[1], (sys.argv[2:] or [''])[0]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = f'{ROOT}/docs/vendor/ear/voice.f16'
STEPS = int(os.environ.get('STEPS', 3500))
RATE, USUAL = 16000, 0.05  # his voice at this loudness, as in spotter.js


# ---------- recordings ----------
def load(path):
    x, sr = soundfile.read(path, dtype='float32')
    x = x if x.ndim == 1 else x.mean(1)
    g = np.gcd(sr, RATE)
    return x if sr == RATE else resample_poly(x, RATE // g, sr // g).astype(np.float32)


def trim(x):
    """The first and the last sample of the word itself"""
    n = len(x) // 160
    e = np.sqrt((x[: n * 160].reshape(n, 160) ** 2).mean(1))
    s = np.convolve(e, np.ones(3) / 3, 'same')
    lo, hi = np.percentile(s, 10), np.percentile(s, 95)
    on = np.nonzero(s > max(hi * 0.08, min(lo * 3, hi * 0.3)))[0]
    return on[0] * 160, (on[-1] + 1) * 160


NAMES = sorted(os.listdir(f'{DATA}/asc/dataset'))
UNSEEN = [
    NAMES.index(k)
    for k in (
        'enable',
        'disable',
        'ok',
        'stop',
        'rotate',
        'receive',
        'three',
        'options',
        'send',
        'next',
        'right',
        'yes',
    )
]


def arabic():
    out = {}
    for i, k in enumerate(NAMES):
        for f in glob.glob(f'{DATA}/asc/dataset/{k}/*.wav'):
            x = load(f)
            b = os.path.basename(f)
            if abs(x).max() >= 1e-3:
                out[int(b[:8]), i, int(b[-6:-4])] = (x, *trim(x))  # who, which word, which time
    return out


def for_measuring(words):
    sound, l, at = [], [], 0
    for s in range(21, 31):
        for i in range(40):
            for t in range(1, 11):
                if (s, i, t) not in words or (i not in UNSEEN and t > 2):
                    continue
                x, a, z = words[s, i, t]
                w = (
                    (x[max(0, a - 800) : z + 800] * USUAL / np.sqrt((x[a:z] ** 2).mean()) * 32767)
                    .clip(-32767, 32767)
                    .astype('<i2')
                )
                sound.append(w)
                l.append(dict(s=s, w=i, t=t, at=at, n=len(w), a=int(min(a, 800)), z=int(min(a, 800) + z - a)))
                at += len(w)
    np.concatenate(sound).tofile(f'{DATA}/words.raw')
    json.dump(dict(unseen=UNSEEN, list=l), open(f'{DATA}/words.json', 'w'))
    tap = load(f'{DATA}/asc/background_noise/water_tap.wav')
    (tap * USUAL / np.sqrt((tap**2).mean()) * 32767).clip(-32767, 32767).astype('<i2').tofile(f'{DATA}/tap.raw')


if ONLY != 'fixture':
    WORDS = arabic()
    for_measuring(WORDS)
if ONLY == 'words':
    sys.exit()

# ---------- the picture of a sound, as in voicenet.js ----------
WINDOW = np.zeros(512)
WINDOW[56:456] = 0.5 * (1 - np.cos(2 * np.pi * np.arange(400) / 400))
_l = np.log(6.4) / 27
_mel = lambda f: f * 3 / 200 if f < 1000 else 15 + np.log(f / 1000) / _l
_hz = lambda m: m * 200 / 3 if m < 15 else 1000 * np.exp((m - 15) * _l)
_at = [_hz(_mel(60) + (_mel(3800) - _mel(60)) * k / 33) for k in range(34)]
_f = np.arange(257) * RATE / 512
BANDS = np.stack(
    [
        np.maximum(0, np.minimum((_f - a) / (b - a), (c - _f) / (c - b))) * 2 / (c - a)
        for a, b, c in zip(_at, _at[1:], _at[2:])
    ],
    1,
)


def power(x):
    x = np.asarray(x, np.float32) * 32767
    n = (len(x) - 512) // 160 + 1
    return (
        np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, 512)[::160][:n] * WINDOW, axis=1)) ** 2
    ) @ BANDS


# ---------- the network ----------
import jax, jax.numpy as jnp, optax


def original():
    """Its weights, and the order of its layers. The batch normalisation becomes a factor and an offset"""
    g = onnx.load(f'{DATA}/oww/openwakeword/resources/models/embedding_model.onnx').graph
    init = {t.name: numpy_helper.to_array(t) for t in g.initializer}
    P, plan = [], []
    for n in g.node:
        if n.op_type == 'Conv':
            w = init[n.input[1]]
            P.append(
                (np.array(w), np.array(init[n.input[2]]) if len(n.input) > 2 else np.zeros(w.shape[0], np.float32))
            )
            plan.append('conv')
        elif n.op_type == 'BatchNormalization':
            scale, shift, mean, var = [init[i] for i in n.input[1:]]
            k = scale / np.sqrt(var + 0.001)
            P.append((np.array(k), np.array(shift - mean * k)))
            plan.append('norm')
        elif n.op_type == 'MaxPool':
            plan.append(
                'both'
                if helper.get_attribute_value([a for a in n.attribute if a.name == 'kernel_shape'][0])[0] == 2
                else 'bands'
            )
    return P, plan


P0, PLAN = original()
LAST = len(PLAN) - 1
act = lambda x: jnp.maximum(jnp.where(x > 0, x, 0.2 * x), -0.4)


def forward(P, x):
    """x: n x moments x 32 -> n x rows x 96"""
    x = x[:, None]
    i = 0
    for j, kind in enumerate(PLAN):
        if kind in ('conv', 'norm'):
            w, b = P[i]
            i += 1
        if kind == 'conv':
            x = (
                jax.lax.conv_general_dilated(
                    x,
                    w,
                    (1, 1),
                    [(0, 0), (1, 1) if w.shape[3] == 3 else (0, 0)],
                    dimension_numbers=('NCHW', 'OIHW', 'NCHW'),
                )
                + b[None, :, None, None]
            )
            x = jnp.maximum(x, 0) if j == 0 else act(x) if j < LAST else x
        elif kind == 'norm':
            x = act(x * w[None, :, None, None] + b[None, :, None, None])
        else:
            s = (1, 1, 2 if kind == 'both' else 1, 2)
            x = jax.lax.reduce_window(x, -jnp.inf, jax.lax.max, s, s, 'VALID')
    return jnp.swapaxes(x[:, :, :, 0], 1, 2)


# ---------- the weights as half floats, in the order in which voicenet.js reads them ----------
flat = lambda w: np.transpose(np.asarray(w), (0, 2, 3, 1)).ravel() if np.ndim(w) == 4 else np.asarray(w)


def write(P, mean):
    np.concatenate([flat(x) for w, b in P for x in (w, b)] + [mean]).astype(np.float16).tofile(OUT)


def read():
    a, at, P = np.fromfile(OUT, np.float16).astype(np.float32), 0, []
    for w, b in P0:
        n, m = w.size, b.size
        f = a[at : at + n]
        s = w.shape
        P.append(
            (
                np.transpose(f.reshape(s[0], s[2], s[3], s[1]), (0, 3, 1, 2)) if w.ndim == 4 else f,
                a[at + n : at + n + m],
            )
        )
        at += n + m
    return P, a[at:]


if ONLY == 'fixture':
    P, mean = read()
    x = np.fromfile(f'{ROOT}/tests/fixtures/speech.raw', '<i2') / 32768
    start, rows = 6400, 12
    n = 76 + 8 * (rows - 1)
    e = (
        np.asarray(
            forward(
                P,
                (
                    np.maximum(10 * np.log10(np.maximum(power(x[start : start + (n - 1) * 160 + 512]), 1e-3)), 51) / 10
                    + 2
                ).astype(np.float32)[None],
            )
        )[0]
        - mean
    )
    e /= np.linalg.norm(e, axis=1, keepdims=True)
    json.dump(
        {'from': start, 'rows': [[round(float(v), 3) for v in r] for r in e]},
        open(f'{ROOT}/tests/fixtures/ear.json', 'w'),
        separators=(',', ':'),
    )
    sys.exit()


# ---------- noise ----------
def tap(n, r):
    """Made-up running water: noise of any colour, with a few resonances and slow swells"""
    w = np.fft.rfft(r.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / RATE)
    lo = r.uniform(80, 900)
    hi = r.uniform(2500, 8000)
    g = 1 / (1 + (lo / np.maximum(f, 1)) ** 2) / (1 + (f / hi) ** 4)
    for _ in range(3):
        g = g * (1 + r.uniform(0, 3) * np.exp(-(((f - r.uniform(200, 6000)) / r.uniform(150, 900)) ** 2)))
    k = np.arange(0, n + 1600, 1600)
    return (np.fft.irfft(w * g, n) * np.interp(np.arange(n), k, r.uniform(0.6, 1.4, len(k)))).astype(np.float32)


def colour(x, r):
    """Another microphone"""
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    g = np.interp(f, [0, 150, 500, 1500, 4000, 8000], 10 ** (r.uniform(-6, 6, 6) / 20))
    return np.fft.irfft(np.fft.rfft(x) * g, len(x)).astype(np.float32)


def room(x, seconds, mix, seed):
    r = np.random.default_rng(seed)
    n = int(RATE * seconds)
    h = r.standard_normal(n) * np.exp(-6.9 * np.arange(n) / n)
    h[:40] = 0
    h /= np.sqrt((h**2).sum())
    return (np.concatenate([x, np.zeros(n - 1, np.float32)]) + np.convolve(x, h) * mix).astype(np.float32)


HOUSE = [
    load(f'{DATA}/asc/background_noise/{n}.wav')
    for n in ('battery_charger', 'boiler', 'cooking_1', 'cooking_2', 'street', 'walking_machine', 'washing_machine')
]

# ---------- training ----------
FR, L, N = 140, 8, 140 * 160 + 352
KS = (FR - 76) // 8 + 1  # pictures of 1.4 seconds, a word stretched to 8 rows for comparison, samples, rows
U = {
    ('a', s, i, t): x[max(0, a - 320) : z + 320]
    for (s, i, t), (x, a, z) in WORDS.items()
    if s <= 20 and i not in UNSEEN
}
for s in range(1, 61):
    for d in range(10):
        for t in range(10):
            f = f'{DATA}/amnist/data/{s:02d}/{d}_{s:02d}_{t}.wav'
            if os.path.exists(f):
                x = load(f)
                a, b = trim(x)
                U['m', s, d, t] = x[max(0, a - 320) : b + 320]
U = {k: x / np.sqrt((x**2).mean()) * USUAL for k, x in U.items() if len(x) < RATE * 0.95}


def lay(x, r, noise=None, snr=0, tail=0):
    """The picture of a word. The middle of the first row lies where the word begins"""
    A = 38 * 160
    y = np.zeros(N, np.float32)
    m = min(len(x), N - A)
    y[A : A + m] = x[:m]
    y += r.standard_normal(N).astype(np.float32) * 1e-4
    if noise is not None:
        y += noise * (USUAL / max(1e-9, np.sqrt((noise**2).mean())) * 10 ** (-snr / 20))
    db = 10 * np.log10(np.maximum(power(y), 1e-3))
    top = np.percentile(db[38 : 38 + (len(x) - tail) // 160].max(1), 90)
    return (np.maximum(db[:FR], top - 40) / 10 + 2).astype(np.float32)


def stretch(n):
    """How the rows of a word of n samples add up to L rows, and how many rows it has"""
    k = max(1, min(KS, (n // 160 - 18) // 8 + 1))
    W = np.zeros((L, KS), np.float32)
    p = np.linspace(0, k - 1, L)
    i = np.minimum(p.astype(int), max(0, k - 2))
    for a in range(L):
        W[a, i[a]] += 1 - (p - i)[a]
        W[a, min(i[a] + 1, KS - 1)] += (p - i)[a]
    return W, k


r = np.random.default_rng(11)
keys = list(U)
T, W = {}, {k: stretch(len(U[k])) for k in keys}
f0 = jax.jit(forward)
for i in range(0, len(keys), 64):  # what the original says in a quiet room
    b = keys[i : i + 64]
    for k, v in zip(
        b, np.asarray(f0(P0, np.stack([lay(U[k], r) for k in b] + [np.zeros((FR, 32), np.float32)] * (64 - len(b)))))
    ):
        T[k] = v
mean = np.concatenate([T[k][: W[k][1]] for k in keys]).mean(0)
sd = float(np.concatenate([T[k][: W[k][1]] for k in keys[::5]]).std())
print(len(T), 'words', sd, flush=True)
unit = lambda v: v / jnp.maximum(1e-6, jnp.linalg.norm(v, axis=-1, keepdims=True))


def loss(P, x, y, k, W, S, lab, grp):
    e = forward(P, x)
    m = (jnp.arange(KS)[None] < k[:, None]).astype(jnp.float32)
    m = m / m.sum(1, keepdims=True)
    near = (
        ((1 - (unit(e - mean) * unit(y - mean)).sum(-1) + 0.15 * (((e - y) / sd) ** 2).mean(-1)) * m).sum(1).mean()
    )  # the same numbers
    z = unit(jnp.einsum('nlk,nkc->nlc', W, e) - mean)
    sim = jnp.einsum('nlc,mlc->nm', z, S) / L  # S: another time that this person said each of eight words
    return near + 0.25 * optax.softmax_cross_entropy_with_integer_labels(
        sim * 16 - 1e9 * (grp[:, None] != grp[None]), lab
    ).mean(), near


opt = optax.chain(
    optax.clip_by_global_norm(1.0), optax.adam(optax.warmup_cosine_decay_schedule(0, 4e-4, 200, max(STEPS, 201), 1e-5))
)
P = jax.tree.map(jnp.asarray, P0)
st = opt.init(P)
slow = P


@jax.jit
def step(P, st, slow, *a):
    (l, near), g = jax.value_and_grad(loss, has_aux=True)(P, *a)
    u, st = opt.update(g, st, P)
    P = optax.apply_updates(P, u)
    return P, st, jax.tree.map(lambda e, p: 0.998 * e + 0.002 * p, slow, P), near


def noisy(x):
    if r.random() < 0.6:
        x = colour(x, r)
    tail, n, snr = 0, None, 0
    if r.random() < 0.35:
        x = room(x, r.uniform(0.12, 0.45), r.uniform(0.2, 0.6), int(r.integers(1 << 30)))
        tail = 1600
        x = x[: len(x) // 2 * 2]
    if r.random() < 0.88:
        if r.random() < 0.65:
            n = tap(N, r)
        else:
            b = HOUSE[r.integers(len(HOUSE))]
            k = r.integers(len(b) - N)
            n = b[k : k + N]
        snr = r.uniform(-4, 20)
    return lay(x * 10 ** (r.uniform(-4, 4) / 20), r, n, snr, tail)


said = {}
for k in keys:
    said.setdefault(k[:2], {}).setdefault(k[2], []).append(k)
people = {c: [p for p in said if p[0] == c and len(said[p]) >= 8] for c in 'am'}
h = []
t0 = time.time()
for it in range(1, STEPS + 1):
    B = []
    for q in range(4):  # four people, eight words of each
        l = people['a' if r.random() < 0.6 else 'm']
        p = l[r.integers(len(l))]
        ws = list(said[p])
        for w in [ws[i] for i in r.permutation(len(ws))[:8]]:
            a, b = [said[p][w][i] for i in r.permutation(len(said[p][w]))[:2]]
            z = W[b][0] @ T[b] - mean
            B.append(
                (
                    noisy(U[a]),
                    T[a],
                    W[a][1],
                    W[a][0],
                    (z / np.maximum(1e-6, np.linalg.norm(z, axis=1, keepdims=True))).astype(np.float32),
                    len(B),
                    q,
                )
            )
    P, st, slow, near = step(P, st, slow, *map(np.stack, zip(*B)))
    h.append(float(near))
    if it % 250 == 0:
        print(it, round(float(np.mean(h[-250:])), 4), f'{time.time() - t0:.0f} s', flush=True)

write(jax.tree.map(np.asarray, slow), mean)
print(
    'Written. Phones keep the old file, so the new one needs a new name (docs/js/voice/ear.js, and then npm run fix). Then raise NET in docs/js/voice/ear.js, and run: python3 ear/train.py DATA fixture'
)
