"""Shared by the tests: run the real command line, and stand in for a server so
that nothing here needs a network."""

import os
import subprocess
import sys
import threading
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONFORMANCE = ROOT / "conformance"

TTL = '@prefix ex: <https://example.org/> .\nex:a ex:p "b" .'
FENCE = "```"

#: Set by tests/conftest.py to an empty folder, so that no settings of the person
#: who runs the tests are read.
HOME = None


@dataclass
class Result:
    code: int
    stdout: str
    stderr: str


def databook(*args, cwd=None, env=None, stdin=None) -> Result:
    """Run ``databook ARGS`` as a program of its own."""
    clean = {k: v for k, v in os.environ.items() if not k.startswith(("DATABOOK_", "JENA_"))}
    done = subprocess.run(
        [sys.executable, "-m", "databook", *map(str, args)],
        cwd=cwd,
        env={**clean, "HOME": str(HOME), "USERPROFILE": str(HOME), **(env or {})},
        input=(stdin or "").encode(),
        capture_output=True,
        timeout=60,
    )
    return Result(done.returncode, done.stdout.decode(), done.stderr.decode())


@dataclass
class Request:
    method: str
    path: str
    headers: dict
    body: str


@dataclass
class Server:
    """A server that records each request and answers with ``reply(request)``, a tuple
    of status, content type and body, with headers as an optional fourth."""

    reply: object = None
    requests: list = field(default_factory=list)

    def __enter__(self):
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def answer(self):
                length = int(self.headers.get("Content-Length") or 0)
                request = Request(
                    self.command,
                    self.path,
                    {k.lower(): v for k, v in self.headers.items()},
                    self.rfile.read(length).decode(),
                )
                outer.requests.append(request)
                answer = outer.reply(request) if outer.reply else (200, "text/turtle", TTL)
                status, kind, body, *more = answer
                data = body.encode()
                self.send_response(status)
                self.send_header("Content-Type", kind)
                self.send_header("Content-Length", str(len(data)))
                for name, value in (more[0] if more else {}).items():
                    self.send_header(name, value)
                self.end_headers()
                self.wfile.write(data)

            do_GET = do_POST = do_PUT = do_DELETE = answer

            def log_message(self, *args):
                pass

        self.http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *_):
        self.http.shutdown()
        self.http.server_close()

    def url(self, path: str = "") -> str:
        return f"http://127.0.0.1:{self.http.server_port}{path}"
