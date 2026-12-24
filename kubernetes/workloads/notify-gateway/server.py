"""Notify gateway: lets external agents speak through the Echo via Node-RED.

Agents only get NOTIFY_API_TOKEN, which can speak and announce. Node-RED
handles the Alexa session inside the cluster.

Endpoints (all but /healthz need "Authorization: Bearer <NOTIFY_API_TOKEN>"):
  GET  /healthz
  POST /speak      {"message": "...", "urgent": false}
  POST /announce   {"message": "...", "urgent": false}
  POST /mcp        MCP over Streamable HTTP (stateless JSON responses)
"""

import hmac
import json
import logging
import os
import urllib.error
import urllib.request
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

API_TOKEN = os.environ["NOTIFY_API_TOKEN"]
NODERED_URL = os.environ.get(
    "NODERED_URL",
    "http://nodered.automation.svc.cluster.local:1880/alexa/notify",
).rstrip("/")
ALEXA_DEVICE = os.environ.get("ALEXA_DEVICE", "Nver's Echo")
QUIET_HOURS = os.environ.get("QUIET_HOURS", "22-8")
PORT = int(os.environ.get("PORT", "8080"))

MCP_PROTOCOL_VERSION = "2025-06-18"

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("notify-gateway")


def in_quiet_hours() -> bool:
    if not QUIET_HOURS:
        return False
    start, end = (int(part) for part in QUIET_HOURS.split("-"))
    hour = datetime.now().hour  # TZ comes from the container environment
    if start > end:
        return hour >= start or hour < end
    return start <= hour < end


def notify(mode: str, message: str, urgent: bool) -> dict:
    """Send a message to the Echo. mode is "speak" or "announce"."""
    if not urgent and in_quiet_hours():
        log.info("skipped (quiet hours) %s: %s", mode, message)
        return {"status": "skipped", "reason": f"quiet hours ({QUIET_HOURS}); set urgent to override"}

    body = json.dumps({"mode": mode, "device": ALEXA_DEVICE, "message": message}).encode()
    request = urllib.request.Request(
        NODERED_URL,
        data=body,
        method="POST",
        headers={"Authorization": f"Bearer {API_TOKEN}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            response.read()
    except urllib.error.HTTPError as err:
        detail = err.read().decode(errors="replace").strip()
        log.error("node-red returned %s for %s: %s", err.code, mode, detail)
        raise RuntimeError(f"Alexa backend returned HTTP {err.code}") from err
    except urllib.error.URLError as err:
        log.error("node-red unreachable: %s", err.reason)
        raise RuntimeError("Alexa backend is unreachable") from err

    log.info("sent %s%s: %s", mode, " (urgent)" if urgent else "", message)
    return {"status": "sent"}


MESSAGE_SCHEMA = {
    "type": "object",
    "properties": {
        "message": {"type": "string", "description": "What to say, as plain text."},
        "urgent": {
            "type": "boolean",
            "description": f"Speak even during quiet hours ({QUIET_HOURS}). Use only when it can't wait.",
            "default": False,
        },
    },
    "required": ["message"],
}

TOOLS = [
    {
        "name": "speak",
        "description": "Say a message out loud on the user's Echo speaker. Use for status updates, "
        "finished tasks, or when you need the user's attention.",
        "inputSchema": MESSAGE_SCHEMA,
    },
    {
        "name": "announce",
        "description": "Like speak, but plays Alexa's announcement chime first. Use for things the "
        "user should notice right away.",
        "inputSchema": MESSAGE_SCHEMA,
    },
]


def mcp_result(request_id, result):
    return {"jsonrpc": "2.0", "id": request_id, "result": result}


def mcp_error(request_id, code, message):
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": message}}


def handle_mcp(payload: dict):
    """Handle one JSON-RPC message. Returns None for notifications."""
    method = payload.get("method")
    request_id = payload.get("id")
    if request_id is None:
        return None  # notifications such as notifications/initialized

    if method == "initialize":
        return mcp_result(request_id, {
            "protocolVersion": payload.get("params", {}).get("protocolVersion", MCP_PROTOCOL_VERSION),
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "notify-gateway", "version": "1.0.0"},
        })
    if method == "ping":
        return mcp_result(request_id, {})
    if method == "tools/list":
        return mcp_result(request_id, {"tools": TOOLS})
    if method == "tools/call":
        params = payload.get("params", {})
        name = params.get("name")
        args = params.get("arguments", {}) or {}
        if name not in ("speak", "announce"):
            return mcp_error(request_id, -32602, f"Unknown tool: {name}")
        message = str(args.get("message", "")).strip()
        if not message:
            return mcp_result(request_id, {"content": [{"type": "text", "text": "message is required"}], "isError": True})
        try:
            outcome = notify(name, message, bool(args.get("urgent", False)))
        except RuntimeError as err:
            return mcp_result(request_id, {"content": [{"type": "text", "text": str(err)}], "isError": True})
        text = "Sent." if outcome["status"] == "sent" else f"Not sent: {outcome['reason']}."
        return mcp_result(request_id, {"content": [{"type": "text", "text": text}]})
    return mcp_error(request_id, -32601, f"Method not found: {method}")


class Handler(BaseHTTPRequestHandler):
    server_version = "notify-gateway"

    def log_message(self, fmt, *args):  # keep request logs quiet; notify() logs what matters
        pass

    def send_json(self, status, payload=None):
        self.send_response(status)
        if payload is None:
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        body = json.dumps(payload).encode()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authorized(self) -> bool:
        header = self.headers.get("Authorization", "")
        token = header[7:] if header.startswith("Bearer ") else ""
        if token and hmac.compare_digest(token, API_TOKEN):
            return True
        log.warning("rejected unauthenticated %s %s", self.command, self.path)
        self.send_json(401, {"error": "unauthorized"})
        return False

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        try:
            return json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            return None

    def do_GET(self):
        if self.path == "/healthz":
            self.send_json(200, {"status": "ok"})
        elif self.path == "/mcp":
            self.send_json(405, {"error": "use POST"})  # no server-initiated streams
        else:
            self.send_json(404, {"error": "not found"})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path not in ("/speak", "/announce", "/mcp"):
            self.send_json(404, {"error": "not found"})
            return
        if not self.authorized():
            return
        payload = self.read_json()
        if payload is None:
            self.send_json(400, {"error": "body must be JSON"})
            return

        if path == "/mcp":
            if isinstance(payload, list):
                responses = [r for r in (handle_mcp(p) for p in payload) if r is not None]
                self.send_json(200, responses) if responses else self.send_json(202)
            else:
                response = handle_mcp(payload)
                self.send_json(200, response) if response is not None else self.send_json(202)
            return

        message = str(payload.get("message", "")).strip()
        if not message:
            self.send_json(400, {"error": "message is required"})
            return
        try:
            self.send_json(200, notify(path[1:], message, bool(payload.get("urgent", False))))
        except RuntimeError as err:
            self.send_json(502, {"error": str(err)})


if __name__ == "__main__":
    log.info("listening on :%d, device %s, quiet hours %s", PORT, ALEXA_DEVICE, QUIET_HOURS or "off")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
