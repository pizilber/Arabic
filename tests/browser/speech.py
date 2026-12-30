"""Robotic but speech-like offline voice for tests (espeak-ng through ctypes)."""

import ctypes, numpy as np, espeakng_loader as L

_lib = ctypes.CDLL(L.get_library_path())
CB = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.c_void_p)
_buf = []


@CB
def _cb(wav, n, ev):
    if wav and n:
        _buf.append(np.ctypeslib.as_array(wav, (n,)).copy())
    return 0


_lib.espeak_Initialize.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_char_p, ctypes.c_int]
SR = _lib.espeak_Initialize(1, 0, L.get_data_path().encode(), 0)
_lib.espeak_SetSynthCallback(_cb)


def say(text, lang='ar', rate=150, sr=24000, pitch=50):
    _buf.clear()
    assert _lib.espeak_SetVoiceByName(lang.encode()) == 0, lang
    _lib.espeak_SetParameter(1, rate, 0)
    _lib.espeak_SetParameter(3, pitch, 0)
    b = text.encode()
    _lib.espeak_Synth(b, len(b) + 1, 0, 1, 0, 1, None, None)
    _lib.espeak_Synchronize()
    x = np.concatenate(_buf).astype(np.float32) / 32768 if _buf else np.zeros(1, np.float32)
    n = int(len(x) * sr / SR)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)
