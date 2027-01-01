"""Commands that talk to a triplestore, against a stand-in."""

import json
import os
import stat

import pytest

from databook import config
from databook.blocks import read_blocks
from databook.support import CommandError

from .helpers import FENCE, TTL, Server, databook
from .test_editing import SOURCE, check, roles

ROWS = "application/sparql-results+json"


@pytest.fixture
def book(scratch):
    (scratch / "x.databook.md").write_text(roles([]))
    (scratch / "source.databook.md").write_text(SOURCE)
    return scratch


# --- addresses ---------------------------------------------------------------------------

H = "http://h:1"


@pytest.mark.parametrize(
    ("given", "query", "gsp", "update"),
    [
        ("/ds/sparql", "/ds/sparql", "/ds/data", "/ds/update"),
        ("/ds/query", "/ds/query", "/ds/data", "/ds/update"),
        ("/ds/update", "/ds/update", "/ds/data", "/ds/update"),
        ("/ds", "/ds", "/ds/data", "/ds/update"),
        ("/repositories/R", "/repositories/R", "/repositories/R/rdf-graphs/service", "/repositories/R/statements"),
        ("/repositories/R/statements", "/repositories/R", "/repositories/R/rdf-graphs/service", "/repositories/R/statements"),
        ("/rdf4j/repositories/R", "/rdf4j/repositories/R", "/rdf4j/repositories/R/rdf-graphs/service", "/rdf4j/repositories/R/statements"),
    ],
)  # fmt: skip
def test_issue_4_endpoint_inference(given, query, gsp, update):
    assert config.query_endpoint(H + given) == H + query
    assert config.gsp_endpoint(H + given) == H + gsp
    assert config.update_endpoint(H + given) == H + update


def test_index_graph():
    assert config.index_graph(f"{H}/ds/sparql") == "urn:ds:databook:index#graph"
    assert config.index_graph(f"{H}/repositories/R") == "urn:R:databook:index#graph"
    with pytest.raises(CommandError):
        config.gsp_endpoint("ds")


# --- push, clear, delete, list -------------------------------------------------------------


@pytest.mark.parametrize("suffix", ["", "/statements"])
def test_issue_4_push_goes_to_the_graphdb_repository_it_is_given(book, suffix):
    with Server(lambda r: (204, "text/plain", "")) as server:
        result = databook("push", "x.databook.md", "-e", server.url(f"/repositories/Test{suffix}"), cwd=book)
    address = server.url("/repositories/Test/rdf-graphs/service")
    line = f"pushed to {address}: 2 blocks in 2 graphs, the header in https://example.org/x#meta\n"
    assert (result.code, result.stderr) == (0, line)
    assert [f"{r.method} {r.path.split('?')[0]}" for r in server.requests] == [
        *["PUT /repositories/Test/rdf-graphs/service"] * 3,
        "POST /repositories/Test/statements",
    ]
    assert "WITH <urn:Test:databook:index#graph>" in server.requests[-1].body
    assert server.requests[0].path.endswith("?graph=https%3A%2F%2Fexample.org%2Fx%23a")


@pytest.mark.parametrize("command", [["push"], ["clear", "--force"], ["delete"], ["pull"]])
def test_issue_4_commands_stop_rather_than_use_another_server(book, command):
    name, *more = command
    result = databook(name, "x.databook.md", *more, "-e", "http://localhost:9/some/other/path", "--dry-run", cwd=book)
    assert result.code == 2
    assert "cannot infer GSP endpoint from 'http://localhost:9/some/other/path'; use --gsp-endpoint" in result.stderr
    assert "3030" not in result.stderr


def test_push_exit_codes(book):
    seen = []

    def some_fail(request):
        seen.append(request)
        return (500, "text/plain", "no") if len(seen) == 1 else (204, "text/plain", "")

    with Server(some_fail) as server:
        assert databook("push", "x.databook.md", "-e", server.url("/ds/sparql"), cwd=book).code == 1
    with Server(lambda r: (401, "text/plain", "no")) as server:
        result = databook("push", "x.databook.md", "-e", server.url("/ds/sparql"), cwd=book)
        assert result.code == 3 and "auth rejected by endpoint (HTTP 401)" in result.stderr
    assert databook("push", "x.databook.md", "-e", server.url("/ds/sparql"), cwd=book).code == 4, "closed"


def test_push_leaves_samples_in_a_longer_fence_alone(scratch):
    sample = f"{FENCE}`markdown\n<!-- databook:id: sample -->\n{FENCE}turtle\n{TTL}\n{FENCE}\n{FENCE}`\n"
    (scratch / "x.md").write_text(
        f"---\nid: https://example.org/x\n---\n\n<!-- databook:id: real -->\n{FENCE}turtle\n{TTL}\n{FENCE}\n\n{sample}"
    )
    push = lambda *a: databook("push", "x.md", "-d", "ds", "--no-meta", "--dry-run", *a, cwd=scratch).stderr  # noqa: E731
    assert "#real" in push() and "#sample" not in push()
    assert "W_SAMPLE_SKIPPED: 1 block(s)" in push()
    assert "#sample" in push("-b", "sample")


def test_push_refuses_blocks_that_would_overwrite_each_other(scratch):
    block = f"{FENCE}turtle\n{TTL}\n{FENCE}\n"
    (scratch / "x.md").write_text(f"---\nid: https://example.org/x\n---\n\n{block}\n{block}")
    assert "resolve to the same graph" in databook("push", "x.md", "--dry-run", cwd=scratch).stderr
    assert databook("push", "x.md", "--dry-run", "--merge", cwd=scratch).code == 0


def test_clear_and_delete(book):
    with Server(lambda r: (404 if "%23b" in r.path else 204, "text/plain", "")) as server:
        cleared = databook("clear", "x.databook.md", "-e", server.url("/ds/sparql"), cwd=book)
        assert cleared.code == 0 and "2 graphs cleared." in cleared.stderr
        assert [r.path[-3:] for r in server.requests] == ["23a", "23b", "eta"]
        server.requests.clear()
        deleted = databook("delete", "x.databook.md", "-e", server.url("/ds/sparql"), cwd=book)
        assert deleted.code == 0 and "1 graph deleted" in deleted.stderr
        assert server.requests[-1].path == "/ds/update"
        server.requests.clear()
        aborted = databook("clear", "--all", "-e", server.url("/ds/sparql"), stdin="no\n", cwd=book)
        assert "Aborted" in aborted.stderr and not server.requests
        databook("clear", "--all", "-e", server.url("/ds/sparql"), stdin="yes\n", cwd=book)
        assert server.requests[0].body == "DROP SILENT ALL"


def test_list(book):
    row = {"id": "https://example.org/x", "title": "X", "version": "1.0.0", "path": "a/b", "created": "2026-01-01"}
    answer = {
        "head": {"vars": list(row)},
        "results": {"bindings": [{k: {"type": "literal", "value": v} for k, v in row.items()}]},
    }
    with Server(lambda r: (200, ROWS, json.dumps(answer))) as server:
        run = lambda *a: databook("list", "-e", server.url("/ds/sparql"), *a, cwd=book)  # noqa: E731
        assert json.loads(run("--format", "json").stdout)[0]["title"] == "X"
        assert run().stdout.splitlines()[2].startswith("https://example.org/x  X ")
        assert run("--tree").stdout == "a/\n  b/\n    X (v1.0.0, 2026-01-01)\n"
        assert 'dcterms:title "X"' in run("--format", "turtle").stdout
    assert "GRAPH <urn:ds:databook:index#graph>" in databook("list", "-d", "ds", "-f", "sparql").stdout


# --- queries -----------------------------------------------------------------------------------


def test_what_each_command_wraps(book):
    with Server() as server:
        e = ("-e", server.url("/ds/sparql"))
        for args, block in (
            (["sparql", "source.databook.md#old-query"], "sparql-result"),
            (["describe", "--iri", "https://example.org/a"], "describe-result"),
            (["pull", "source.databook.md", "-g", "https://example.org/g", "--stats"], "pull-result"),
        ):
            result = databook(*args, *e, cwd=book)
            assert result.code == 0, result.stderr
            found = check(result.stdout, [block])
            assert found.blocks[0].payload == TTL
            assert found.frontmatter["process"]["agent"]["name"] == "databook-cli"
            assert "author" not in found.frontmatter, "nobody is named who is not in the source"
            assert databook(*args, *e, "--no-wrap", cwd=book).stdout == TTL
        assert found.frontmatter["graph"]["triple_count"] == 1


def test_sparql_markdown_and_errors(book):
    answer = '{"head":{"vars":["n"]},"results":{"bindings":[{"n":{"type":"literal","value":"Ann"}}]}}'
    (book / "q.rq").write_text("SELECT ?n { ?s ?p ?n }")
    with Server(lambda r: (200, ROWS, answer)) as server:
        args = ("sparql", "-Q", "q.rq", "--no-wrap", "-e", server.url("/ds/sparql"))
        assert databook(*args, "-f", "markdown", cwd=book).stdout == "| n |\n| --- |\n| Ann |\n"
        assert databook(*args, "-f", "nope", cwd=book).code == 2
        assert databook(*args, "--id", "a", cwd=book).code == 2
        databook(*args, "-g", "urn:a", "-g", "urn:b", cwd=book)
        assert server.requests[-1].path == "/ds/sparql?default-graph-uri=urn%3Aa&default-graph-uri=urn%3Ab"
    for status, code in ((400, 1), (403, 3), (404, 5), (500, 1)):
        with Server(lambda r: (status, "text/plain", "why")) as server:
            result = databook("sparql", "-Q", "q.rq", "-e", server.url("/ds/sparql"), cwd=book)
            assert result.code == code and "why" in result.stderr
    assert databook("sparql", "-Q", "q.rq", "-e", server.url("/ds/sparql"), cwd=book).code == 4


def test_sparql_update(book):
    (book / "u.ru").write_text("CLEAR DEFAULT")
    with Server(lambda r: (204, "text/plain", "")) as server:
        result = databook("sparql-update", "-Q", "u.ru", "-e", server.url("/ds/sparql"), cwd=book)
    assert result.code == 0 and "1 operation completed" in result.stderr
    assert (server.requests[0].path, server.requests[0].body) == ("/ds/update", "CLEAR DEFAULT")


def test_pull_replaces_a_block_in_either_form_and_nothing_else(book):
    with Server() as server:
        for block in ("data", "old-query"):
            result = databook(
                "pull", "source.databook.md", "-g", "https://example.org/g", "--replace-block", block,
                "-o", "source.databook.md", "-e", server.url("/ds/sparql"), cwd=book,
            )  # fmt: skip
            assert result.code == 0, result.stderr
    found = check((book / "source.databook.md").read_text(), ["data", "old-query"])
    assert found.blocks[0].directives == {"mode": "executed", "cache": "true"}
    assert found.blocks[1].payload == TTL and "\nProse between.\n" in found.raw_body


def test_pull_recovers_a_databook_from_its_graphs(scratch):
    def answer(request):
        if request.method == "GET":
            return 200, "text/turtle", TTL
        found = (
            {"title": "Kept", "version": "1.2.0"} if "?title" in request.body else {"g": "https://example.org/x#a"}
        )
        return 200, ROWS, json.dumps({"results": {"bindings": [{k: {"value": v} for k, v in found.items()}]}})

    with Server(answer) as server:
        args = ("pull", "--databook-id", "https://example.org/x", "-e", server.url("/ds/sparql"))
        assert databook(*args, "-o", "back.databook.md", cwd=scratch).code == 0
        assert databook(*args, cwd=scratch).code == 0
        assert databook(*args, cwd=scratch).code == 2, "never writes over a file it was not told about"
        bad = databook("pull", "--databook-id", 'x"> } #', "-e", server.url("/ds/sparql"), cwd=scratch)
        assert bad.code == 2 and "cannot be used as an IRI" in bad.stderr
    found = check((scratch / "back.databook.md").read_text(), ["a"])
    assert (found.frontmatter["title"], found.frontmatter["version"]) == ("Kept", "1.2.0")
    assert (scratch / "https-example-org-x.databook.md").exists()


# --- settings and credentials ---------------------------------------------------------------------


def test_named_servers_and_credentials(book):
    with Server(lambda r: (200, ROWS, '{"boolean":true}')) as server:
        (book / "q.rq").write_text("ASK {}")
        (book / "processors.toml").write_text(
            f'[servers.one]\nendpoint = "{server.url("/ds/sparql")}"\nauth = "Bearer from-file"\n'
        )
        folder = book / ".databook"
        folder.mkdir()
        (folder / "processors.toml").write_text(
            f'[endpoints."{server.url("/")}"]\nauth_env = "MY_SECRET"\n'
            f'[default_endpoint]\nsparql = "{server.url("/other/sparql")}"\n'
        )

        def sent(*args, **env):
            server.requests.clear()
            assert databook("sparql", "-Q", "q.rq", "--no-wrap", *args, cwd=book, env=env).code == 0
            return server.requests[0].path, server.requests[0].headers.get("authorization")

        assert sent("-s", "one") == ("/ds/sparql", "Bearer from-file")
        assert sent("-s", "one", "-a", "dXNlcjpwdw==") == ("/ds/sparql", "Basic dXNlcjpwdw==")
        assert sent() == ("/other/sparql", None)
        assert sent(MY_SECRET="Bearer m") == ("/other/sparql", "Bearer m")
        assert sent(MY_SECRET="Bearer m", DATABOOK_FUSEKI_AUTH="abc") == ("/other/sparql", "Basic abc")

    listed = databook("push", "x.databook.md", "-s", "list", cwd=book)
    assert listed.code == 0 and "one" in listed.stdout and "from-file" not in listed.stdout
    unknown = databook("push", "x.databook.md", "-s", "two", cwd=book)
    assert unknown.code == 2 and "Available: one" in unknown.stderr


# --- fetch --------------------------------------------------------------------------------------------


def test_fetch(scratch):
    page = lambda r: (200, "text/markdown", SOURCE) if r.path.startswith("/source") else (404, "text/plain", "")  # noqa: E731
    with Server(page) as server:
        url = server.url("/source.databook.md")
        whole = databook("fetch", url, cwd=scratch)
        assert whole.code == 0 and "document id mismatch" in whole.stderr
        assert (scratch / "source.databook.md").read_text() == SOURCE
        assert databook("fetch", f"{url}#data", "-o", "-", cwd=scratch).stdout == TTL
        assert databook("fetch", f"{url}#data", "-o", "-", "-f", "nt", cwd=scratch).stdout.startswith("<https:")
        databook("fetch", f"{url}#old-query", "--wrap", "-o", "out.md", cwd=scratch)
        check((scratch / "out.md").read_text(), ["old-query"])
        for args, code in (
            ([url, "--verify-id"], 3), ([f"{url}#nobody"], 4), ([server.url("/none")], 1),
            ([url, "--wrap"], 2), (["@nobody"], 2), (["x.md"], 2),
        ):  # fmt: skip
            assert databook("fetch", *args, cwd=scratch).code == code, args
    with Server(lambda r: (200, "text/html", "<p>")) as server:
        assert databook("fetch", server.url("/"), cwd=scratch).code == 6
    with Server(lambda r: (403, "text/plain", "")) as server:
        assert databook("fetch", server.url("/"), cwd=scratch).code == 2


def test_fetch_cache_and_alias(scratch):
    with Server(lambda r: (200, "text/markdown", SOURCE)) as server:
        (scratch / "processors.toml").write_text(
            f'[databook_registry]\ncache_dir = "cache"\ncache_ttl_hours = 1\nsrc = "{server.url("/s")}"\n'
        )
        get = lambda *a: databook("fetch", "@src#data", "-o", "-", *a, cwd=scratch)  # noqa: E731
        assert get().stdout == get().stdout == TTL
        assert len(server.requests) == 1
        get("--no-cache")
        assert len(server.requests) == 2
        old = next((scratch / "cache").iterdir())
        os.utime(old, (0, 0))
        get()
        assert len(server.requests) == 3


def test_fetch_times_out(scratch):
    import time

    with Server(lambda r: time.sleep(1) or (200, "text/plain", "")) as server:
        result = databook("fetch", server.url("/"), "--timeout", "100", cwd=scratch)
    assert result.code == 5 and "timed out" in result.stderr


def test_a_credential_stays_with_its_own_server(scratch):
    with Server(lambda r: (200, "text/markdown", SOURCE)) as other, Server() as first:
        first.reply = lambda r: (
            (302, "text/plain", "", {"Location": other.url("/s")}) if r.path == "/away"
            else (302, "text/plain", "", {"Location": "/s"}) if r.path == "/near"
            else (200, "text/markdown", SOURCE)
        )  # fmt: skip
        away = databook("fetch", first.url("/away#data"), "-a", "Bearer t0ken", "-o", "-", cwd=scratch)
        assert away.stdout == TTL
        assert first.requests[0].headers["authorization"] == "Bearer t0ken"
        assert "authorization" not in other.requests[0].headers
        databook("fetch", first.url("/near#data"), "-a", "Bearer t0ken", "-o", "-", cwd=scratch)
        assert first.requests[-1].path == "/s" and first.requests[-1].headers["authorization"] == "Bearer t0ken"

        other.requests.clear()
        (scratch / "u.ru").write_text("CLEAR ALL")
        first.reply = lambda r: (307, "text/plain", "", {"Location": other.url("/ds/update")})
        moved = databook("sparql-update", "-Q", "u.ru", "-e", first.url("/ds/sparql"), "-a", "t0ken", cwd=scratch)
        assert moved.code == 1 and "redirects" in moved.stderr
        assert other.requests == [], "a write is never sent on"


# --- validate --------------------------------------------------------------------------------------------

SHAPES = """@prefix sh: <http://www.w3.org/ns/shacl#> . @prefix ex: <https://example.org/> .
ex:S a sh:NodeShape ; sh:targetNode ex:a ; sh:property [ sh:path ex:p ; sh:hasValue "%s" ] .
"""


@pytest.mark.parametrize("wanted", ["b", "other"])
def test_validate_with_pyshacl(scratch, wanted):
    pytest.importorskip("pyshacl")
    (scratch / "source.databook.md").write_text(SOURCE)
    (scratch / "shapes.ttl").write_text(SHAPES % wanted)
    env = {"PATH": str(scratch)}  # with no Jena in it
    args = ("validate", "source.databook.md", "--shapes", "shapes.ttl", "--fail-on-violation")
    result = databook(*args, cwd=scratch, env=env)
    ok = wanted == "b"
    assert result.code == (0 if ok else 1), result.stderr
    assert ("CONFORMS" if ok else "VIOLATION") in result.stderr
    assert read_blocks(result.stdout).blocks[0].id == "shacl-report"
    raw = databook(*args, "--no-wrap", "-f", "json-ld", "-q", cwd=scratch, env=env)
    assert raw.stderr == "" and any("ValidationReport" in str(node.get("@type")) for node in json.loads(raw.stdout))


def test_validate_the_header(scratch):
    pytest.importorskip("pyshacl")
    (scratch / "source.databook.md").write_text(SOURCE)
    env = {"PATH": str(scratch)}
    bad = databook("validate", "source.databook.md", "--header", "--fail-on-violation", cwd=scratch, env=env)
    assert bad.code == 1, "the header has no process"
    assert databook("validate", "source.databook.md", cwd=scratch).code == 2
    assert databook("validate", "source.databook.md", "--header", "-b", "data", cwd=scratch).code == 2


@pytest.mark.skipif(os.name == "nt", reason="the stand-in is a shell script")
def test_validate_with_jena(scratch):
    (scratch / "source.databook.md").write_text(SOURCE)
    (scratch / "shapes.ttl").write_text(SHAPES % "b")
    tool = scratch / "shacl"
    args = ("validate", "source.databook.md", "--shapes", "shapes.ttl")
    env = {"PATH": f"{scratch}:{os.environ['PATH']}"}
    for script, code in (
        ("echo '[] a <http://www.w3.org/ns/shacl#ValidationReport> .'", 0),
        ("echo no >&2; exit 1", 3),
    ):
        tool.write_text(f"#!/bin/sh\n{script}\n")
        tool.chmod(tool.stat().st_mode | stat.S_IEXEC)
        result = databook(*args, cwd=scratch, env=env)
        assert result.code == code, result.stderr
        if not code:
            check(result.stdout, ["shacl-report"])
            assert "databook%20test" in result.stdout


# --- profiles --------------------------------------------------------------------------------------------------


def test_profiles():
    from databook.header import header_turtle, resolve_profile, unregistered_prefixes

    holon = resolve_profile("https://w3id.org/holon/databook#", offline=True)
    assert (holon.problem, holon.source, holon.shapes) == ("", "bundled", "")
    assert holon.prefixes == {"holon": "https://ontologist.io/ns/holon#"}
    assert "offline" in resolve_profile("https://example.org/nope", offline=True).problem
    book = read_blocks(SOURCE.replace("holon:layer", "okf:thing"))
    warnings = unregistered_prefixes(book.blocks, [holon])
    assert len(warnings) == 1 and "okf:thing" in warnings[0] and "block 'data'" in warnings[0]
    for kind, name in (
        ("databook", "DataBookHeader"),
        ("processor-registry", "ProcessorRegistryHeader"),
        ("x", "DataBookHeader"),
    ):
        assert f"a <https://w3id.org/databook/header#{name}> ." in header_turtle({"id": "a:b", "type": kind})


def test_a_part_of_a_part_of_the_header_has_an_iri_with_one_hash():
    from databook.header import header_turtle

    process = {"transformer": "m", "inputs": [{"iri": "urn:in", "role": "primary"}]}
    for iri, part in (
        ("https://example.org/d", "#process"),
        ("https://example.org/d#x", "-process"),
        ("urn:d#", "process"),
    ):
        turtle = header_turtle({"id": iri, "type": "databook", "process": process})
        assert f"<{iri}{part}> <https://w3id.org/databook/header#input> <{iri}{part}-inputs-0> ." in turtle


def test_a_fault_deep_in_the_header_is_reported(tmp_path):
    header = "id: urn:x:1\ntitle: T\ntype: databook\nversion: 1.0.0\nprocess:\n  inputs:\n    - iri: urn:in\n"
    (tmp_path / "a.databook.md").write_text(f"---\n{header}---\n")
    done = databook("validate", "a.databook.md", "--header", "--fail-on-violation", cwd=tmp_path)
    assert done.code == 1 and "VIOLATION" in done.stderr, done.stderr
    assert "urn:x:1#process-inputs-0" in done.stdout
