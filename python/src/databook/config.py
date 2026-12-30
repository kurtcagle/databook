"""Where servers are and how to sign in to them, from options, files and the environment.

Named servers come from the first of these that exists: ``$DATABOOK_PROCESSORS``,
``./processors.toml``, ``~/.databook/processors.toml``. Defaults and credentials
for an address come from ``~/.config/databook/processors.toml`` and then
``./.databook/processors.toml``, where the second wins.
"""

from __future__ import annotations

import os
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from .support import CommandError, Options, Stop, warn

if sys.version_info >= (3, 11):
    import tomllib
else:
    import tomli as tomllib

LOCALHOST = "http://localhost:3030/ds/sparql"


# --- Files ---------------------------------------------------------------------------


def _read_toml(path: Path) -> dict | None:
    try:
        return tomllib.loads(path.read_text("utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        warn(f"could not parse {path.name} at {path}: {exc}")
        return None


def processors() -> dict:
    """The ``processors.toml`` with named servers, bridges and DataBook aliases."""
    named = os.environ.get("DATABOOK_PROCESSORS")
    for path in [*([Path(named)] if named else []), Path("processors.toml"), Path.home() / ".databook/processors.toml"]:
        found = _read_toml(path)
        if found is not None:
            return found
    return {}


def _defaults() -> dict:
    merged: dict = {"endpoints": {}, "default_endpoint": {}}
    for path in (Path.home() / ".config/databook/processors.toml", Path(".databook/processors.toml")):
        found = _read_toml(path) or {}
        for section in merged:
            merged[section].update(found.get(section) or {})
    return merged


def default_named_graph() -> str | None:
    return _defaults()["default_endpoint"].get("named_graph")


def named_entry(section: str, name: str) -> dict:
    entries = processors().get(section) or {}
    if name in entries:
        return entries[name]
    known = f"Available: {', '.join(entries)}" if entries else f"No [{section}.*] entries found."
    raise CommandError(
        f"E_SERVER_NOT_FOUND: '{name}' is not in [{section}.*] of processors.toml. {known}\n"
        "  Searched: $DATABOOK_PROCESSORS, ./processors.toml, ~/.databook/processors.toml"
    )


# --- Credentials -------------------------------------------------------------------------


def authorization(credential: str, scheme: str = "Basic") -> str:
    """The Authorization header for a credential. A bare one is taken as ``scheme``."""
    credential = credential.strip()
    return credential if credential.startswith(("Basic ", "Bearer ")) else f"{scheme} {credential}"


def entry_credential(entry: dict) -> str | None:
    if entry.get("auth"):
        return entry["auth"]
    return os.environ.get(entry["auth_env"]) if entry.get("auth_env") else None


def triplestore_auth(url: str, given: str | None = None) -> str | None:
    """--auth, then ``DATABOOK_FUSEKI_AUTH``, then ``[endpoints."<url>"]``."""
    credential = given or os.environ.get("DATABOOK_FUSEKI_AUTH")
    if not credential:
        entries = _defaults()["endpoints"]
        entry = entries.get(url) or next((v for k, v in entries.items() if url.startswith(k)), {})
        credential = entry_credential(entry)
    return authorization(credential) if credential else None


# --- Addresses of a triplestore -------------------------------------------------------------

# A GraphDB or RDF4J repository, with /statements when the address takes writes.
_REPOSITORY = re.compile(r"^(.*/repositories/[^/]+)(?:/statements)?/?$")


def _with_path(url: str, path: str) -> str:
    return urlunsplit(urlsplit(url)._replace(path=path))


def query_endpoint(url: str) -> str:
    """Where to send a query. Only a GraphDB or RDF4J /statements address differs."""
    repository = _REPOSITORY.match(urlsplit(url).path)
    return _with_path(url, repository[1]) if repository else url


def gsp_endpoint(url: str) -> str:
    """The Graph Store Protocol address that goes with a SPARQL address.

    Stops for an address it does not know. It never falls back to another
    server, because the user named this one.
    """
    parts = urlsplit(url)
    if not parts.scheme or not parts.netloc:
        raise CommandError(f"endpoint is not a valid URL: '{url}'")
    path = parts.path
    repository = _REPOSITORY.match(path)
    if repository:
        return _with_path(url, f"{repository[1]}/rdf-graphs/service")
    if re.search(r"/(sparql|query|update)$", path):
        return _with_path(url, re.sub(r"[^/]+$", "data", path))
    if path.endswith("/data"):
        return url
    if re.match(r"^/[^/]+/?$", path):  # a bare Fuseki dataset
        return _with_path(url, f"{path.rstrip('/')}/data")
    raise CommandError(f"cannot infer GSP endpoint from '{url}'; use --gsp-endpoint")


def update_endpoint(url: str) -> str:
    path = urlsplit(url).path
    repository = _REPOSITORY.match(path)
    if repository:
        return _with_path(url, f"{repository[1]}/statements")
    if re.search(r"/(sparql|query|data|update)$", path):
        return _with_path(url, re.sub(r"[^/]+$", "update", path))
    return _with_path(url, f"{path.rstrip('/')}/update")


def index_graph(url: str) -> str | None:
    """The index graph of the dataset: ``urn:ds:databook:index#graph``."""
    path = urlsplit(url).path
    repository = _REPOSITORY.match(path)
    parts = [p for p in path.split("/") if p]
    dataset = repository[1].rsplit("/", 1)[-1] if repository else parts[-2] if len(parts) > 1 else "".join(parts)
    return f"urn:{dataset}:databook:index#graph" if dataset else None


@dataclass
class Target:
    """The triplestore a command talks to."""

    endpoint: str
    #: --auth or the named server's credential. The rest depends on the address.
    credential: str | None
    _gsp: str | None = None

    @property
    def gsp(self) -> str:
        if self._gsp is None:
            self._gsp = gsp_endpoint(self.endpoint)
        return self._gsp

    @property
    def query(self) -> str:
        return query_endpoint(self.endpoint)

    @property
    def update(self) -> str:
        return update_endpoint(self.endpoint)

    def auth(self, url: str) -> str | None:
        return triplestore_auth(url, self.credential) or triplestore_auth(self.endpoint, self.credential)


def triplestore(options: Options) -> Target:
    """Work out the target from --endpoint, --server, --dataset and the defaults, in that order."""
    server: dict = {}
    if options.server == "list":
        list_servers()
        raise Stop
    if options.server:
        server = named_entry("servers", options.server)
    gsp = options.gsp_endpoint
    if options.endpoint:
        endpoint = options.endpoint
    elif server.get("endpoint"):
        endpoint, gsp = server["endpoint"], gsp or server.get("gsp")
    elif options.dataset:
        endpoint = f"http://localhost:3030/{options.dataset}/sparql"
    else:
        endpoint = _defaults()["default_endpoint"].get("sparql") or LOCALHOST
    return Target(endpoint, options.auth or entry_credential(server), gsp)


def list_servers() -> None:
    servers = processors().get("servers") or {}
    if not servers:
        print("No servers configured in processors.toml.")
    for name, entry in servers.items():
        signed = "  auth: (set)" if entry.get("auth") or entry.get("auth_env") else ""
        print(f"  {name:<16} {entry.get('endpoint') or '(no endpoint)'}{signed}")


# --- HolonBridge ------------------------------------------------------------------------------


@dataclass
class Bridge:
    endpoint: str
    auth: str | None
    dataset: str | None


def bridge(options: Options) -> Bridge:
    """--endpoint, ``[bridges.NAME]`` or ``DATABOOK_BRIDGE_ENDPOINT``. There is no default."""
    entry = named_entry("bridges", options.server) if options.server else {}
    endpoint = options.endpoint or entry.get("endpoint") or os.environ.get("DATABOOK_BRIDGE_ENDPOINT")
    if not endpoint:
        raise CommandError(
            "no HolonBridge address: use --endpoint, --server with a [bridges.NAME] entry in "
            "processors.toml, or DATABOOK_BRIDGE_ENDPOINT"
        )
    if urlsplit(endpoint).scheme not in ("http", "https") or not urlsplit(endpoint).netloc:
        raise CommandError(f"endpoint is not a valid URL: '{endpoint}'")
    credential = options.auth or entry_credential(entry) or os.environ.get("DATABOOK_BRIDGE_AUTH")
    return Bridge(
        endpoint.rstrip("/"),
        authorization(credential, "Bearer") if credential else None,
        options.dataset or entry.get("dataset"),
    )
