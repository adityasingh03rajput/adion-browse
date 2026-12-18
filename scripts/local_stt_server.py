#!/usr/bin/env python3
"""
Adion Browse - Local Offline Whisper STT HTTP Server
Compatible with STTEngine.queryLocalWhisper (POST /inference with audio/wav body).
Uses cached faster-whisper models. The configured model is preferred, but any
fully cached model (base/tiny) is used as a fallback so offline mode still works.
"""

import io
import json
import os
import sys
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from faster_whisper import WhisperModel

HOST = os.environ.get("ADION_LOCAL_STT_HOST", "127.0.0.1")
PORT = int(os.environ.get("ADION_LOCAL_STT_PORT", "8080"))
MODEL_NAME = os.environ.get("ADION_LOCAL_STT_MODEL", "base")
MAX_AUDIO_BYTES = 15 * 1024 * 1024  # 15 MB cap per utterance

_model = None
_model_name = MODEL_NAME


def extract_wav_bytes(body: bytes, content_type: str) -> bytes:
    """Accept either a raw audio/wav body or whisper.cpp-style multipart/form-data."""
    if "multipart/form-data" not in (content_type or ""):
        return body
    boundary = ""
    for part in (content_type or "").split(";"):
        part = part.strip()
        if part.lower().startswith("boundary="):
            boundary = part.split("=", 1)[1].strip().strip('"')
            break
    if not boundary:
        return body
    marker = b"\r\n\r\n"
    header_end = body.find(marker)
    if header_end == -1:
        return body
    start = header_end + len(marker)
    end_marker = b"\r\n--" + boundary.encode("utf-8")
    end = body.find(end_marker, start)
    if end == -1:
        end = len(body)
    return body[start:end]


def model_candidates():
    candidates = [MODEL_NAME, "base", "tiny"]
    seen = set()
    out = []
    for name in candidates:
        if name and name not in seen:
            seen.add(name)
            out.append(name)
    return out


def wav_bytes_to_float32(audio_bytes: bytes) -> np.ndarray:
    """Decode a PCM WAV payload to mono float32 @16kHz without PyAV."""
    with wave.open(io.BytesIO(audio_bytes), "rb") as wf:
        channels = wf.getnchannels()
        width = wf.getsampwidth()
        rate = wf.getframerate()
        frames = wf.readframes(wf.getnframes())

    if width == 2:
        data = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    elif width == 1:
        data = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    elif width == 4:
        data = np.frombuffer(frames, dtype="<i4").astype(np.float32) / 2147483648.0
    else:
        raise ValueError(f"Unsupported WAV sample width: {width}")

    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)

    if rate != 16000 and data.size > 1:
        new_len = max(1, int(round(data.size * 16000 / rate)))
        data = np.interp(
            np.linspace(0, data.size - 1, new_len),
            np.linspace(0, data.size - 1, data.size),
            data,
        ).astype(np.float32)

    return data.astype(np.float32, copy=False)


def get_model():
    global _model, _model_name
    if _model is not None:
        return _model

    # Offline-first: use any fully cached model before attempting a download.
    for name in model_candidates():
        try:
            print(f"[LocalSTT] Loading cached faster-whisper '{name}' (cpu/int8)...", flush=True)
            _model = WhisperModel(name, device="cpu", compute_type="int8", local_files_only=True)
            _model_name = name
            print(f"[LocalSTT] Model '{name}' ready on http://{HOST}:{PORT}/inference", flush=True)
            return _model
        except Exception as exc:
            print(f"[LocalSTT] Cached model '{name}' unavailable: {exc}", flush=True)

    # Nothing cached: allow the configured model to download once, then fallbacks.
    for name in model_candidates():
        try:
            print(f"[LocalSTT] Downloading faster-whisper '{name}' (cpu/int8)...", flush=True)
            _model = WhisperModel(name, device="cpu", compute_type="int8")
            _model_name = name
            print(f"[LocalSTT] Model '{name}' ready on http://{HOST}:{PORT}/inference", flush=True)
            return _model
        except Exception as exc:
            print(f"[LocalSTT] Model '{name}' failed: {exc}", flush=True)
    raise RuntimeError("No faster-whisper model could be loaded")


class LocalSTTHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # Keep stdout clean; emit only errors or explicit lifecycle logs
        pass

    def _send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            self._send_json(200, {"ok": True, "model": _model_name or MODEL_NAME, "ready": _model is not None})
            return
        self._send_json(404, {"error": "Not Found"})

    def do_POST(self):
        if self.path != "/inference":
            self._send_json(404, {"error": "Not Found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length"})
            return

        if length <= 44 or length > MAX_AUDIO_BYTES:
            self._send_json(400, {"error": "Invalid audio payload size"})
            return

        content_type = self.headers.get("Content-Type", "")
        audio_bytes = extract_wav_bytes(self.rfile.read(length), content_type)
        if len(audio_bytes) <= 44:
            self._send_json(400, {"error": "Invalid audio payload size"})
            return
        try:
            audio = wav_bytes_to_float32(audio_bytes)
            if audio.size < 1600:
                self._send_json(200, {"text": ""})
                return

            model = get_model()
            segments, _info = model.transcribe(
                audio,
                beam_size=1,
                best_of=1,
                vad_filter=True,
                condition_on_previous_text=False,
            )
            text = " ".join(seg.text.strip() for seg in segments if seg.text).strip()
            self._send_json(200, {"text": text})
        except Exception as exc:
            print(f"[LocalSTT] Inference error: {exc}", file=sys.stderr, flush=True)
            self._send_json(500, {"error": str(exc)})


def main():
    # Preload cached model at startup so first voice utterance has zero cold-start lag
    get_model()
    server = ThreadingHTTPServer((HOST, PORT), LocalSTTHandler)
    print(f"[LocalSTT] Listening on http://{HOST}:{PORT}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
