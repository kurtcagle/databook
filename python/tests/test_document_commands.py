"""to-rdf, from-rdf, query and view."""

import json
import re

import pyoxigraph as ox
import pytest

from databook import parse
from databook.queries import calls_a_service, keywords, query_type

from .helpers import CONFORMANCE, FENCE, Server, databook

EX = "@prefix ex: <https://example.org/ns#> ."
BOOK = f"""---
id: https://example.org/doc
---

<!-- databook:id: one -->
{FENCE}turtle
{EX}
ex:a ex:p "1", "both" .
{FENCE}

<!-- databook:id: two -->
<!-- databook:graph: https://example.org/g2 -->
{FENCE}turtle
{EX}
ex:a ex:p "2", "both" . <#rel> ex:q _:b .
{FENCE}

<!-- databook:id: three -->
{FENCE}trig
{EX}
<https://example.org/named> {{ ex:a ex:p "3" }}
{FENCE}

<!-- databook:id: sample -->
<!-- mode=printed -->
{FENCE}turtle
{EX}
ex:a ex:p "sample" .
{FENCE}

<!-- databook:id: names -->
{FENCE}sparql
PREFIX ex: <https://example.org/ns#>
SELECT ?o {{ ex:a ex:p ?o }} ORDER BY ?o
{FENCE}
"""


@pytest.fixture
def book(scratch):
    (scratch / "x.databook.md").write_text(BOOK)
    return scratch


# --- to-rdf and from-rdf ---------------------------------------------------------------------


def test_round_trip_through_every_format(book):
    canonical = parse(BOOK).render()
    for format, name in (("turtle", "x.ttl"), ("trig", "x.trig"), ("n-triples", "x.nt"), ("json-ld", "x.jsonld")):
        assert databook("to-rdf", "x.databook.md", "-f", format, "-o", name, cwd=book).code == 0
        assert databook("from-rdf", name, cwd=book).stdout == canonical, format
    piped = databook("to-rdf", stdin=BOOK).stdout
    assert databook("from-rdf", stdin=piped).stdout == canonical


def test_payloads(book):
    result = databook("to-rdf", "x.databook.md", "--payloads", cwd=book)
    quads = list(ox.parse(result.stdout, format=ox.RdfFormat.TRIG))
    graphs = {q.graph_name.value for q in quads if isinstance(q.graph_name, ox.NamedNode)}
    # The graphs that push and query use.
    assert graphs == {"https://example.org/doc#one", "https://example.org/g2", "https://example.org/named"}
    linked = {q.subject.value for q in quads if q.predicate.value.endswith("#graph")}
    assert linked == {f"https://example.org/doc#{i}" for i in ("one", "two", "three")}
    (book / "p.trig").write_text(result.stdout)
    assert databook("from-rdf", "p.trig", cwd=book).stdout == parse(BOOK).render()
    assert databook("to-rdf", "x.databook.md", "--payloads", "-f", "n-triples", cwd=book).code == 2
    assert result.stdout == databook("to-rdf", "x.databook.md", "--payloads", cwd=book).stdout, "the same each time"


def test_blocks_that_name_one_graph_share_it(scratch):
    blocks = "\n\n".join(
        f"<!-- databook:id: b{i} -->\n<!-- databook:graph: https://example.org/g -->\n{FENCE}turtle\n<urn:s> <urn:p> {i} .\n{FENCE}"
        for i in (1, 2)
    )
    (scratch / "x.md").write_text(f"---\nid: https://example.org/x\n---\n\n{blocks}\n")
    quads = ox.parse(databook("to-rdf", "x.md", "--payloads", cwd=scratch).stdout, format=ox.RdfFormat.TRIG)
    assert {q.object.value for q in quads if q.graph_name == ox.NamedNode("https://example.org/g")} == {"1", "2"}


def test_a_block_that_does_not_parse_stays_text(scratch):
    (scratch / "x.md").write_text(f"---\nid: https://example.org/x\n---\n\n<!-- databook:id: a -->\n{FENCE}turtle\nnot turtle\n{FENCE}\n")
    result = databook("to-rdf", "x.md", "--payloads", cwd=scratch)
    assert result.code == 0 and "W_PAYLOAD_NOT_PARSED: https://example.org/x#a" in result.stderr
    assert "dbk:graph" not in result.stdout


def test_documents_and_graphs_that_are_refused(scratch):
    for name in ("bad-yaml", "duplicate-id", "unterminated-fence"):
        code = json.loads((CONFORMANCE / f"documents/{name}.json").read_text())["error"]
        result = databook("to-rdf", CONFORMANCE / f"documents/{name}.databook.md")
        assert result.code == 1 and f"{code}:" in result.stderr
    for path in (CONFORMANCE / "graphs/invalid").glob("*.nt"):
        result = databook("from-rdf", path)
        assert (result.code, result.stdout) == (1, ""), path.name
        assert "error: bad-description:" in result.stderr


def test_from_rdf_picks_a_document(scratch):
    one, two = (databook("to-rdf", "--doc-iri", f"https://example.org/{i}", stdin="Hi.\n").stdout for i in "ab")
    (scratch / "x.trig").write_text(one + two)
    assert "expected exactly one dbk:DataBook" in databook("from-rdf", "x.trig", cwd=scratch).stderr
    assert databook("from-rdf", "x.trig", "--doc-iri", "https://example.org/b", cwd=scratch).stdout == "Hi.\n"
    assert databook("from-rdf", "x.trig", "--from", "nonsense", cwd=scratch).code == 2


# --- query -------------------------------------------------------------------------------------------


def ask(folder, query, *args, **kwargs):
    (folder / "q.rq").write_text(query)
    return databook("query", "x.databook.md", "-Q", "q.rq", *args, cwd=folder, **kwargs)


ALL = "SELECT ?o { ?s <https://example.org/ns#p> ?o } ORDER BY ?o"


def values(result):
    assert result.code == 0, result.stderr
    return [row["o"]["value"] for row in json.loads(result.stdout)["results"]["bindings"]]


def test_query_sees_every_block_but_samples(book):
    assert values(databook("query", "x.databook.md#names", cwd=book)) == ["1", "2", "3", "both"]
    assert values(ask(book, ALL, "-b", "one")) == ["1", "both"]
    assert values(ask(book, ALL, "-b", "one", "-b", "sample")) == ["1", "both", "sample"]


def test_query_graph_names(book):
    in_graph = "SELECT ?o { GRAPH <%s> { ?s <https://example.org/ns#p> ?o } } ORDER BY ?o"
    assert values(ask(book, in_graph % "https://example.org/doc#one")) == ["1", "both"]
    assert values(ask(book, in_graph % "https://example.org/g2")) == ["2", "both"]
    assert values(ask(book, in_graph % "https://example.org/named")) == ["3"]
    assert values(ask(book, "SELECT ?o { GRAPH ?g { <#rel> ?p ?b } BIND('x' AS ?o) }")) == ["x"]


def test_from_picks_among_the_loaded_graphs_and_never_fetches(book):
    assert values(ask(book, ALL.replace("{", "FROM <https://example.org/doc#one> {", 1))) == ["1", "both"]
    with Server() as server:
        for clause in (f"FROM <{server.url('/x')}>", f"FROM NAMED <{server.url('/x')}>"):
            assert values(ask(book, ALL.replace("{", clause + " {", 1))) == []
        assert server.requests == []


@pytest.mark.parametrize(
    "query",
    [
        "SELECT * { SERVICE <%s> { ?s ?p ?o } }",
        "select * { service silent <%s> { ?s ?p ?o } }",
        "SELECT * { ?s ?p '# not a comment' . SERVICE <%s> { ?s ?p ?o } }",
        "SELECT * { ?s ?p <https://example.org/#> SERVICE <%s> { ?s ?p ?o } }",
        "SELECT * { \\u0053ERVICE <%s> { ?s ?p ?o } }",
        'SELECT * { ?s ?p """a "quoted" word\\""" . SERVICE <%s> { ?s ?p ?o } }',
        "PREFIX : <a:b>\nSELECT * { ?s : ?o.SERVICE<%s>{ ?s ?p ?o } }",
    ],
)
def test_service_is_refused_before_anything_runs(book, query):
    with Server(lambda r: (200, "application/sparql-results+json", '{"head":{"vars":[]},"results":{"bindings":[]}}')) as server:
        result = ask(book, query % server.url("/sparql"))
        assert (result.code, result.stdout) == (2, "") and "E_QUERY_SERVICE" in result.stderr
        assert server.requests == []


@pytest.mark.parametrize(
    "query",
    [
        "SELECT ?service { ?service ?p ?o }",
        "SELECT * { ?s ?p 'call the SERVICE desk' }",
        "# SERVICE\nSELECT * { ?s ?p ?o }",
        "SELECT * { ?s <https://example.org/SERVICE> ?o }",
        "PREFIX service: <a:> SELECT * { ?s service:x ?o ; <a:b> service:SERVICE }",
        "PREFIX ex: <a:> SELECT * { ?s ex:SERVICE ?o }",
        'SELECT * { ?s ?p """\nSERVICE <a:b>\n""" }',
    ],
)
def test_the_word_service_elsewhere_is_fine(book, query):
    assert not calls_a_service(query)
    assert ask(book, query).code == 0


def test_query_tokens():
    assert keywords("select ?a { ?a a:b 'x' } # ask") == ["SELECT"]
    assert query_type("PREFIX construct: <a:b#ask> ASK {}") == "ASK"
    assert query_type("BASE <a:b> INSERT DATA { <a:b> <a:b> 'SELECT' }") == "UPDATE"


def test_query_changes_nothing(book):
    for update in ("INSERT DATA { <a:b> <a:b> 1 }", "DROP ALL", "LOAD <http://127.0.0.1:9/>", "WITH <a:b> DELETE WHERE { ?s ?p ?o }"):
        result = ask(book, update)
        assert result.code == 2 and "E_QUERY_UPDATE" in result.stderr


def test_query_formats(book):
    assert ask(book, ALL, "-b", "one", "-f", "csv").stdout == "o\r\n1\r\nboth\r\n"
    assert ask(book, ALL, "-b", "one", "-f", "tsv").stdout == '?o\n"1"\n"both"\n'
    assert ask(book, ALL, "-b", "one", "-f", "markdown").stdout == "| o |\n| --- |\n| 1 |\n| both |\n"
    assert json.loads(ask(book, "ASK { ?s ?p 'zzz' }").stdout) == {"head": {}, "boolean": False}
    turtle = ask(book, "CONSTRUCT { ?s ?p ?o } { ?s ?p ?o }", "-b", "one").stdout
    assert "@prefix ex:" in turtle and "ex:a ex:p " in turtle
    assert ask(book, "DESCRIBE <https://example.org/ns#a>").code == 0
    assert ask(book, ALL, "-f", "turtle").code == 2
    assert ask(book, "DESCRIBE <a:b>", "-f", "csv").code == 2
    assert values(ask(book, "SELECT ?o { ?o ?p 'zzz' }")) == [], "no answer is not a failure"
    wrapped = ask(book, ALL, "--wrap").stdout
    assert [(b.id, b.lang) for b in parse(wrapped).blocks] == [("query-result", "sparql-results")]


def test_query_errors(book):
    assert ask(book, "SELECT nonsense").code == 1
    assert databook("query", "x.databook.md", cwd=book).code == 2
    assert databook("query", "x.databook.md#one", cwd=book).code == 2, "not a query"
    assert ask(book, ALL, "-b", "nobody").code == 2
    assert ask(book, ALL, "-b", "names").code == 2
    broken = BOOK.replace('ex:a ex:p "1", "both" .', "ex:a ex:p ;;; oops")
    (book / "x.databook.md").write_text(broken)
    result = ask(book, ALL)
    assert result.code == 1 and "E_BLOCK_PARSE: block 'one'" in result.stderr
    assert values(ask(book, ALL, "-b", "two")) == ["2", "both"]


# --- view -----------------------------------------------------------------------------------------------


def slot(page):
    return re.search(r'<script type="application/json" id="databook-data">(.*?)</script>', page, re.DOTALL)[1]


def test_view_puts_the_document_in_the_page(scratch):
    text = BOOK + "\n</script><script>alert(1)</script> \\1 é\n"
    text += f"\n<!-- mode=hidden -->\n{FENCE}text\nnot for the page\n{FENCE}\n"
    (scratch / "x.databook.md").write_text(text, encoding="utf-8")
    assert databook("view", "x.databook.md", "-o", "x.html", "--header", cwd=scratch).code == 0
    data = slot((scratch / "x.html").read_text("utf-8"))
    assert "<" not in data
    data = json.loads(data)
    assert (data["name"], data["docIri"], data["header"], data["hidden"]) == ("x.databook.md", "https://example.org/doc", True, 1)
    assert "</script><script>alert(1)</script> \\1 é" in data["text"] and "not for the page" not in data["text"]
    assert list(data["engines"]) == (["query"] if "sparql" in BOOK else [])

    result = databook("view", "x.databook.md", "--no-open", cwd=scratch, env={"TMPDIR": str(scratch)})
    path = scratch / result.stdout.strip().split("/")[-1]
    assert path.suffix == ".html" and json.loads(slot(path.read_text("utf-8")))["header"] is False
