"""HTTP, with the exit codes the commands share: 3 refused, 4 unreachable, 5 not found."""

from __future__ import annotations

import http.client
import urllib.error
import urllib.request
from dataclasses import dataclass
from urllib.parse import quote, urlencode, urlsplit

from .support import CommandError

_LOOPBACK = {"localhost", "127.0.0.1", "::1"}


@dataclass
class Response:
    status: int
    body: str
    url: str

    @property
    def ok(self) -> bool:
        return 200 <= self.status < 300


def _origin(url: str) -> tuple:
    parts = urlsplit(url)
    return parts.scheme, parts.hostname, parts.port or {"http": 80, "https": 443}.get(parts.scheme)


class _Redirects(urllib.request.HTTPRedirectHandler):
    """Follow a redirect for a read only, and keep the credential with its own server."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if req.get_method() not in ("GET", "HEAD") or urlsplit(newurl).scheme not in ("http", "https"):
            return None
        new = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new and req.has_header("Authorization") and _origin(newurl) == _origin(req.full_url):
            new.add_unredirected_header("Authorization", req.get_header("Authorization"))
        return new


def request(
    method: str,
    url: str,
    *,
    body: str | None = None,
    headers: dict[str, str] | None = None,
    auth: str | None = None,
    timeout: float = 300,
) -> Response:
    """Send a request and return whatever the server answers. Raises only if it cannot."""
    if urlsplit(url).scheme not in ("http", "https"):
        raise CommandError(f"not an HTTP address: {url}")
    handlers: list = [_Redirects]
    if urlsplit(url).hostname in _LOOPBACK:
        handlers.append(urllib.request.ProxyHandler({}))
    try:
        message = urllib.request.Request(
            url, method=method, data=None if body is None else body.encode("utf-8"), headers=headers or {}
        )
        message.add_header("User-Agent", "databook-cli")
        if auth:  # "unredirected", so that urllib does not copy it to another host
            message.add_unredirected_header("Authorization", auth)
        with urllib.request.build_opener(*handlers).open(message, timeout=timeout) as answer:
            return Response(answer.status, answer.read().decode("utf-8", "replace"), answer.url)
    except urllib.error.HTTPError as exc:
        return Response(exc.code, exc.read().decode("utf-8", "replace"), url)
    except TimeoutError as exc:
        raise Timeout(f"request timed out after {timeout:g} s: {url}") from exc
    except (urllib.error.URLError, http.client.HTTPException, OSError, ValueError) as exc:
        reason = getattr(exc, "reason", exc)
        if isinstance(reason, TimeoutError):
            raise Timeout(f"request timed out after {timeout:g} s: {url}") from exc
        # The reason could repeat a header, so a ValueError is not quoted.
        detail = "" if isinstance(exc, ValueError) else f" ({reason})"
        raise CommandError(f"cannot reach endpoint: {url}{detail}", 4) from exc


class Timeout(CommandError):
    def __init__(self, message: str):
        super().__init__(message, 4)


def check(response: Response, context: str) -> Response:
    if response.ok:
        return response
    where = f" — {context} [{response.url}]"
    detail = f"\n  {response.body[:300]}" if response.body.strip() else ""
    status = response.status
    if status in (401, 403):
        raise CommandError(f"auth rejected by endpoint (HTTP {status}){where}{detail}", 3)
    if status == 404:
        raise CommandError(f"not found (HTTP 404){where}{detail}", 5)
    if 300 <= status < 400:
        raise CommandError(f"the server redirects this request (HTTP {status}), which is not followed{where}", 1)
    kind = "client error" if status < 500 else "server error"
    raise CommandError(f"{kind} (HTTP {status}){where}{detail}", 1)


# --- SPARQL over HTTP ------------------------------------------------------------------------


def sparql_query(target, query: str, accept: str, graphs: list[str] = ()) -> Response:
    """Send a query. ``graphs`` are put together as its default graph, in place of the server's."""
    url = target.query
    if graphs:
        url += ("&" if "?" in url else "?") + urlencode([("default-graph-uri", g) for g in graphs])
    headers = {"Content-Type": "application/sparql-query", "Accept": accept}
    return request("POST", url, body=query, headers=headers, auth=target.auth(target.endpoint))


def sparql_update(target, update: str) -> Response:
    headers = {"Content-Type": "application/sparql-update"}
    return request("POST", target.update, body=update, headers=headers, auth=target.auth(target.update))


def graph_store(
    target, method: str, graph: str | None, *, body: str | None = None, type: str = "text/turtle"
) -> Response:
    """A Graph Store Protocol request. ``graph=None`` is the default graph."""
    url = f"{target.gsp}?{'default' if graph is None else 'graph=' + quote(graph, safe='')}"
    headers = {"Accept": type} if method == "GET" else {"Content-Type": type} if body is not None else {}
    return request(method, url, body=body, headers=headers, auth=target.auth(target.gsp))
