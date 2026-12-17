#!/usr/bin/env python3
"""
Adion Browse - Local Offline Whisper STT HTTP Server
Compatible with STTEngine.queryLocalWhisper (POST /inference with audio/wav body).
Uses cached faster-whisper models (default: 'base' on CPU int8).
"""

import json
import os
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from faster_whisper import WhisperModel

HOST = os.environ.get("ADION_LOCAL_STT_HOST", "127.0.0.1")
PORT = int(os.environ.get("ADION_LOCAL_STT_PORT", "8080"))
MODEL_NAME = os.environ.get("ADION_LOCAL_STT_MODEL", "base")
MAX_AUDIO_BYTES = 15 * 1024 * 1024  # 15 MB cap per utterance

_model = None


def get_model():
    global _model
    if _model is None:
        print(f"[LocalSTT] Loading faster-whisper '{MODEL_NAME}' (cpu/int8)...", flush=True)
        try:
            _model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8", local_files_only=True)
        except Exception:
            _model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8")
        print(f"[LocalSTT] Model '{MODEL_NAME}' ready on http://{HOST}:{PORT}/inference", flush=True)
    return _model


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
            self._send_json(200, {"ok": True, "model": MODEL_NAME, "ready": _model is not None})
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

        audio_bytes = self.rfile.read(length)
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
                tf.write(audio_bytes)
                tmp_path = tf.name

            model = get_model()
            segments, _info = model.transcribe(
                tmp_path,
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
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass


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
