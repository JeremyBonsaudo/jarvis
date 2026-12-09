"""Jarvis voice listener: Silero VAD cuts the mic into phrases, each saved as a wav for Whisper.

main.cjs decides from the transcript whether a phrase starts with "Jarvis" (no wake word model,
so "Jarvis" alone works and a "Jarvis" in the middle of a sentence is ignored).
Prints one JSON line per phrase on stdout: {"type":"utterance","wav":"..."}, preceded by
{"type":"wake","wav":"..."} (audio so far) when the phrase opens with a short word and a pause.
Mic: substring of the device name in ~/.jarvis/voice.json ({"mic": "Tonor"}), else the Windows default input.
Self-check without a mic: python voice.py --file some-16k-mono.wav
"""
import json
import os
import queue
import sys
import tempfile
import wave
from collections import deque
from pathlib import Path

import numpy as np
import sounddevice as sd
from openwakeword.vad import VAD

RATE = 16000
CHUNK = 1280  # 80 ms
STEP = CHUNK / RATE
SPEECH_PROB = 0.5
END_SILENCE = 2.0  # seconds of silence that end a phrase; long enough for a pause between sentences of one command
MAX_PHRASE = 60.0
PRE_ROLL = 0.3  # audio kept from before the VAD fires, so the first syllable isn't cut
MIN_SPEECH = 0.25  # shorter bursts (clicks, coughs) aren't sent to Whisper
# A pause this long after a short burst may be a lone "Jarvis": sent early so the orb reacts without waiting END_SILENCE.
WAKE_GAP = 0.3
WAKE_MAX = 1.5


def emit(**ev):
    print(json.dumps(ev, ensure_ascii=False), flush=True)


def log(msg):
    print(msg, file=sys.stderr, flush=True)


def pick_device():
    cfg = Path.home() / ".jarvis" / "voice.json"
    want = json.loads(cfg.read_text(encoding="utf-8-sig")).get("mic") if cfg.exists() else None
    if want:
        matches = [
            (i, d) for i, d in enumerate(sd.query_devices())
            if d["max_input_channels"] > 0 and want.lower() in d["name"].lower()
        ]
        # WASAPI first: full device names and auto conversion to 16 kHz
        matches.sort(key=lambda m: sd.query_hostapis(m[1]["hostapi"])["name"] != "Windows WASAPI")
        if matches:
            return matches[0]
        log(f'mic "{want}" not found, using the Windows default input')
    return None, sd.query_devices(kind="input")


def mic_frames():
    idx, dev = pick_device()
    wasapi = sd.query_hostapis(dev["hostapi"])["name"] == "Windows WASAPI"
    channels = min(2, dev["max_input_channels"])
    log(f'mic: {dev["name"]}')
    q = queue.Queue()
    pending = np.zeros(0, np.int16)
    with sd.InputStream(
        device=idx,
        channels=channels,
        samplerate=RATE,
        blocksize=CHUNK,
        dtype="int16",
        extra_settings=sd.WasapiSettings(auto_convert=True) if wasapi else None,
        callback=lambda data, frames, time, status: q.put(data.copy()),
    ):
        while True:
            block = q.get().astype(np.int32)
            # audio interfaces often put the mic on one channel only: keep the louder one
            mono = block[:, np.argmax((block**2).mean(axis=0))].astype(np.int16)
            pending = np.concatenate([pending, mono])
            while len(pending) >= CHUNK:
                yield pending[:CHUNK]
                pending = pending[CHUNK:]


def file_frames(path):
    with wave.open(path, "rb") as w:
        assert w.getframerate() == RATE and w.getnchannels() == 1 and w.getsampwidth() == 2, "need 16 kHz mono 16-bit"
        audio = np.frombuffer(w.readframes(w.getnframes()), np.int16)
    audio = np.concatenate([audio, np.zeros(RATE * 2, np.int16)])  # trailing silence ends the last phrase
    for i in range(0, len(audio) - CHUNK + 1, CHUNK):
        yield audio[i:i + CHUNK]


def phrases(frames, vad):
    """Yields ("phrase", audio) for each spoken phrase (speech up to END_SILENCE of silence), as one int16 array,
    plus at most one earlier ("wake", audio so far) per phrase when it starts with a short burst and a pause."""
    pre = deque(maxlen=round(PRE_ROLL / STEP))
    for f in frames:
        if vad.predict(f) < SPEECH_PROB:
            pre.append(f)
            continue
        out, speech, silent, early = [*pre, f], STEP, 0.0, False
        pre.clear()
        for g in frames:
            out.append(g)
            if vad.predict(g) >= SPEECH_PROB:
                speech, silent = speech + STEP, 0.0
            else:
                silent += STEP
            if not early and silent >= WAKE_GAP and MIN_SPEECH <= speech <= WAKE_MAX:
                early = True
                yield "wake", np.concatenate(out)
            if silent >= END_SILENCE or len(out) * STEP > MAX_PHRASE:
                break
        if speech >= MIN_SPEECH:
            yield "phrase", np.concatenate(out)


def save(audio):
    fd, path = tempfile.mkstemp(prefix="jarvis-", suffix=".wav")
    os.close(fd)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(audio.tobytes())
    return path


def run(frames):
    # one VAD fed on every frame: a freshly reset Silero state reads silence as speech
    vad = VAD()
    log("listening")
    for kind, audio in phrases(frames, vad):
        emit(type="utterance" if kind == "phrase" else "wake", wav=save(audio))


if __name__ == "__main__":
    run(file_frames(sys.argv[2]) if sys.argv[1:2] == ["--file"] else mic_frames())
