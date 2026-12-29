"""Requests to HolonBridge's REST interface."""

from __future__ import annotations

import json
from urllib.parse import urlencode

from . import web
from .config import Bridge, bridge
from .support import CommandError, log


def call(
    options, command: str, method: str, path: str, *, query: dict | None = None, body: dict | None = None
) -> dict | None:
    """Send one request and return the JSON answer. None with --dry-run.

    The access token is never printed. It is not sent to any other server than the
    one that was named, even if that server redirects there.
    """
    to = bridge(options)
    sent = {k: v for k, v in (query or {}).items() if v is not None}
    url = f"{to.endpoint}{path}{'?' + urlencode(sent) if sent else ''}"
    if options.dry_run:
        _describe(command, method, url, to, body or {})
        return None
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if to.dataset:
        headers["x-dataset-override"] = to.dataset
    answer = web.request(
        method, url, body=None if body is None else json.dumps(_given(body)), headers=headers, auth=to.auth
    )
    if not answer.ok:
        answer.body = _problem(answer.body)
        if answer.status in (401, 403) and not to.auth:
            answer.body += "\n  No access token was given. Set DATABOOK_BRIDGE_AUTH."
    web.check(answer, command)
    try:
        return json.loads(answer.body)
    except ValueError as exc:
        raise CommandError(f"{url} did not answer with JSON. Is it a HolonBridge?", 1) from exc


def _given(body: dict) -> dict:
    return {k: v for k, v in body.items() if v is not None}


def _describe(command: str, method: str, url: str, to: Bridge, body: dict) -> None:
    log(f"[{command}] {method} {url}")
    log(f"[{command}]       Authorization: {'(set)' if to.auth else '(none)'}")
    if to.dataset:
        log(f"[{command}]       Dataset: {to.dataset}")
    for key, value in _given(body).items():
        shown = f"{len(value.splitlines())} lines" if key == "databook" else value
        log(f"[{command}]       {key}: {shown}")
    log(f"[{command}]       [not sent]")


def _problem(body: str) -> str:
    """The message in an error answer, which FastAPI puts under ``detail``."""
    try:
        detail = json.loads(body).get("detail", body)
    except (ValueError, AttributeError):
        return body
    if isinstance(detail, dict):
        return str(detail.get("message") or json.dumps(detail, ensure_ascii=False))
    return detail if isinstance(detail, str) else json.dumps(detail, ensure_ascii=False)
