"""A triplestore in memory, for the dataset ``ds``: SPARQL queries, updates and the
Graph Store Protocol. The Node.js tests have the same in ``js/test/helpers.mjs``."""

from urllib.parse import parse_qs, urlsplit

import pyoxigraph as ox

from .helpers import Server

RESULTS = "application/sparql-results+json"
INDEX = "urn:ds:databook:index#graph"


class Triplestore(Server):
    """``refuse(request)`` may return a status to answer with instead."""

    def __init__(self, refuse=lambda request: None):
        super().__init__(self._reply)
        self.refuse = refuse
        self.store = ox.Store()

    @property
    def endpoint(self) -> str:
        return self.url("/ds/sparql")

    def graphs(self) -> list[str]:
        return sorted({q.graph_name.value for q in self.store if q.graph_name != ox.DefaultGraph()})

    def index(self) -> dict[str, dict[str, str]]:
        """What the index says: ``{id: {predicate: value}}``."""
        found: dict = {}
        for q in self.store.quads_for_pattern(None, None, None, ox.NamedNode(INDEX)):
            if not q.predicate.value.endswith("rdf-syntax-ns#type"):
                name = q.predicate.value.replace("#", "/").split("/")[-1]
                found.setdefault(q.subject.value, {})[name] = q.object.value
        return found

    def _reply(self, request):
        status = self.refuse(request)
        if status:
            return status, "text/plain", ""
        address = urlsplit(request.path)
        try:
            if address.path == "/ds/update":
                self.store.update(request.body)
                return 204, "text/plain", ""
            if address.path == "/ds/sparql":
                return 200, RESULTS, self.store.query(request.body).serialize(format=ox.QueryResultsFormat.JSON).decode()
        except SyntaxError as exc:
            return 400, "text/plain", str(exc)
        name = parse_qs(address.query).get("graph")
        graph = ox.NamedNode(name[0]) if name else ox.DefaultGraph()
        held = list(self.store.quads_for_pattern(None, None, None, graph))
        if request.method in ("GET", "DELETE") and name and not held:
            return 404, "text/plain", ""
        if request.method == "GET":
            triples = [ox.Triple(q.subject, q.predicate, q.object) for q in held]
            return 200, "text/turtle", ox.serialize(triples, format=ox.RdfFormat.TURTLE).decode()
        if request.method != "POST":
            for quad in held:
                self.store.remove(quad)
        if request.method != "DELETE":
            type_ = ox.RdfFormat.from_media_type(request.headers["content-type"])
            self.store.load(request.body.encode(), format=type_, to_graph=graph)
        return 204, "text/plain", ""
