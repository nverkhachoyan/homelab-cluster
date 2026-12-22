"""Turn a Reolink doorbell press into a Frigate alert.

The doorbell POSTs a webhook for every alarm it raises (motion, people, a
button press, tests). Only button presses ("VISITOR") become Frigate events.
"""

import hmac
import json
import os
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock

PATH = "/ring/" + os.environ["RING_TOKEN"]
FRIGATE_URL = os.environ["FRIGATE_EVENT_URL"]
REPEAT_SECONDS = 5  # the doorbell can report one press more than once
MAX_BODY = 64 * 1024

lock = Lock()
last_ring = float("-inf")


def is_repeat() -> bool:
    global last_ring
    with lock:
        now = time.monotonic()
        repeat = now - last_ring < REPEAT_SECONDS
        if not repeat:
            last_ring = now
        return repeat


def create_event() -> None:
    request = urllib.request.Request(
        FRIGATE_URL,
        json.dumps({"duration": 20, "score": 1}).encode(),
        {"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        response.read()


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def reply(self, status: int) -> None:
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_POST(self) -> None:
        if not hmac.compare_digest(self.path.encode(), PATH.encode()):
            return self.reply(404)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= MAX_BODY:
                return self.reply(400)
            alarm = json.loads(self.rfile.read(length))["alarm"]["type"]
        except (ValueError, KeyError, TypeError):
            print("ignored a message that isn't a Reolink alarm", flush=True)
            return self.reply(400)

        if alarm != "VISITOR":
            print(f"ignored {alarm!r}", flush=True)
        elif is_repeat():
            print("ignored a repeated ring", flush=True)
        else:
            try:
                create_event()
                print("ring sent to Frigate", flush=True)
            except OSError as error:
                print(f"ring FAILED to reach Frigate: {error}", flush=True)
                return self.reply(502)
        self.reply(200)

    def log_message(self, *args) -> None:
        """Skip the default access log, which would print the token."""


ThreadingHTTPServer(("", 8080), Handler).serve_forever()
