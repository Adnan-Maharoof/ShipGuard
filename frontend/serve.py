"""Local static frontend + fixed-route reverse proxy for ShipGuard."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import json
import os
import socket

ROOT = Path(__file__).resolve().parent
API = "http://127.0.0.1:8000"
PORT = 5174

class Dashboard(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def send_json(self, status, message):
        payload = json.dumps({"detail": message}).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def proxy(self, endpoint, method, body=None):
        request = Request(API + endpoint, data=body, method=method,
                          headers={"Content-Type": "application/json", "Accept": "application/json"})
        try:
            with urlopen(request, timeout=18) as result:
                payload = result.read()
                status = result.status
        except HTTPError as error:
            status, payload = error.code, error.read()
        except (URLError, TimeoutError, ConnectionError, socket.timeout):
            self.send_json(503, "ShipGuard API is unavailable. Start FastAPI on port 8000.")
            return
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/health":
            self.proxy("/", "GET")
        elif path in ("/", "/index.html", "/styles.css", "/app.js", "/favicon.ico"):
            super().do_GET()
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path != "/api/predict":
            self.send_json(404, "Unknown route.")
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json(400, "Invalid request size.")
            return
        if not 0 < size <= 32768:
            self.send_json(413, "Invalid request size.")
            return
        self.proxy("/predict", "POST", self.rfile.read(size))

if __name__ == "__main__":
    print(f"ShipGuard dashboard: http://127.0.0.1:{PORT}", flush=True)
    print("Keep FastAPI running separately on http://127.0.0.1:8000", flush=True)
    with ThreadingHTTPServer(("127.0.0.1", PORT), Dashboard) as server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nDashboard stopped.")
