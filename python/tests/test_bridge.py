"""store, render, sequence and land, against a stand-in for HolonBridge."""

import json

import pytest

from databook import document_iri, parse

from .helpers import FENCE, Server, databook

SECRET = "hb-s3cret-token"
BOOK = f"---\nid: https://example.org/x\n---\n\nHi.\n\n<!-- databook:id: a -->\n{FENCE}turtle\n{FENCE}\n"
OLD = f'<script language="application/yaml">\ntitle: Old\n</script>\n\n{FENCE}turtle\n<!-- databook:id: a -->\n{FENCE}\n'


def bridge(request):
    path = request.path.split("?")[0]
    answers = {
        "/databook/store": {"doc_iri": "https://example.org/x", "graph": "urn:g", "replaced": True, "segments": 2},
        "/databook/render": {"doc_iri": "https://example.org/x", "databook": BOOK},
        "/databook/sequence": {"segments": [{"index": 0, "segment": "https://example.org/x#p", "type": "Prose"}]},
        "/ingest": {"graph": "urn:g", "conforms": True},
    }
    return 200, "application/json", json.dumps(answers[path])


@pytest.fixture
def book(scratch):
    (scratch / "x.md").write_text(BOOK)
    (scratch / "old.md").write_text(OLD)
    return scratch


ENV = {"DATABOOK_BRIDGE_AUTH": SECRET}


def test_the_four_commands(book):
    with Server(bridge) as server:
        env = {**ENV, "DATABOOK_BRIDGE_ENDPOINT": server.url("/")}
        run = lambda *a: databook(*a, cwd=book, env=env)  # noqa: E731
        stored = run("store", "x.md", "-g", "urn:g", "-d", "ds1")
        assert stored.code == 0 and "replaced: https://example.org/x in urn:g (2 segments)" in stored.stderr
        assert run("render", "-g", "urn:g", "--doc-iri", "https://example.org/x").stdout == BOOK
        assert run("sequence", "-g", "urn:g").stdout.splitlines()[1] == "   0  Prose  https://example.org/x#p"
        assert json.loads(run("sequence", "-g", "urn:g", "-f", "json").stdout)["segments"][0]["type"] == "Prose"
        landed = run("land", "x.md", "-g", "urn:g", "--replace", "--pipeline", "p", "--shapes-graph", "urn:s")
        assert json.loads(landed.stdout)["conforms"] is True

    store, render, *_, land = server.requests
    assert (store.method, store.path) == ("POST", "/databook/store")
    assert json.loads(store.body) == {"databook": BOOK, "graph_iri": "urn:g"}
    assert store.headers["authorization"] == f"Bearer {SECRET}"
    assert store.headers["x-dataset-override"] == "ds1"
    assert render.path == "/databook/render?graph=urn%3Ag&doc=https%3A%2F%2Fexample.org%2Fx"
    assert "x-dataset-override" not in render.headers
    assert json.loads(land.body) == {
        "databook": BOOK, "graph_iri": "urn:g", "mode": "replace", "shapes_graph": "urn:s", "pipeline": "p",
    }  # fmt: skip


def test_an_older_document_is_sent_in_the_current_form(book):
    with Server(bridge) as server:
        databook("store", "old.md", "-g", "urn:g", "-e", server.url(), cwd=book)
    sent = json.loads(server.requests[0].body)
    assert sent["databook"] == parse(OLD).render()
    assert sent["doc_iri"] == document_iri(parse(OLD), OLD)


def test_named_bridge_and_order(book):
    with Server(bridge) as server:
        (book / "processors.toml").write_text(
            f'[bridges.home]\nendpoint = "{server.url()}"\nauth_env = "HOME_TOKEN"\ndataset = "ds2"\n'
        )
        env = {**ENV, "HOME_TOKEN": "from-home", "DATABOOK_BRIDGE_ENDPOINT": "http://127.0.0.1:9"}
        for args, auth, dataset in (
            ([], "Bearer from-home", "ds2"),
            (["-a", "Basic abc", "-d", "ds3"], "Basic abc", "ds3"),
        ):
            assert databook("sequence", "-g", "urn:g", "-s", "home", *args, cwd=book, env=env).code == 0
            headers = server.requests[-1].headers
            assert (headers["authorization"], headers["x-dataset-override"]) == (auth, dataset)
        unknown = databook("sequence", "-g", "urn:g", "-s", "away", cwd=book, env=env)
        assert unknown.code == 2 and "Available: home" in unknown.stderr
    none = databook("sequence", "-g", "urn:g", cwd=book)
    assert none.code == 2 and "no HolonBridge address" in none.stderr


def test_the_token_is_never_shown(book):
    replies = [
        bridge,
        lambda r: (401, "application/json", '{"detail":"bad token"}'),
        lambda r: (409, "application/json", '{"detail":{"error":"graph_not_dedicated","message":"holds something else"}}'),
        lambda r: (200, "text/html", "<p>"),
        lambda r: (302, "text/plain", "", {"Location": "http://127.0.0.1:9/"}),
    ]
    codes, said = [], ""
    for reply in replies:
        with Server(reply) as server:
            result = databook("store", "x.md", "-g", "urn:g", "-e", server.url(), cwd=book, env={**ENV, "DATABOOK_DEBUG": "1"})
            codes.append(result.code)
            said += result.stdout + result.stderr
    assert codes == [0, 3, 1, 1, 1]
    assert "bad token" in said and "holds something else" in said
    dry = databook("store", "x.md", "-g", "urn:g", "-e", "http://127.0.0.1:9", "--dry-run", cwd=book, env=ENV)
    assert dry.code == 0 and "Authorization: (set)" in dry.stderr and "[not sent]" in dry.stderr
    gone = databook("land", "x.md", "-e", "http://127.0.0.1:9", cwd=book, env=ENV)
    broken = databook("land", "x.md", "-e", "http://127.0.0.1:9", "-a", f"{SECRET}\nX: y", cwd=book)
    assert (gone.code, broken.code) == (4, 4)
    assert SECRET not in said + dry.stderr + dry.stdout + gone.stderr + broken.stderr


@pytest.mark.parametrize("args", [["render", "-g", "urn:g"], ["store", "x.md", "-g", "urn:g"]])
def test_the_token_does_not_follow_a_redirect_to_another_server(book, args):
    with Server(bridge) as other, Server() as first:
        first.reply = lambda r: (307, "text/plain", "", {"Location": other.url(r.path)})
        databook(*args, "-e", first.url(), cwd=book, env=ENV)
        assert first.requests[0].headers["authorization"] == f"Bearer {SECRET}"
        assert all("authorization" not in r.headers for r in other.requests)
        assert args[0] == "render" or other.requests == []


def test_a_document_with_errors_is_not_sent(book):
    (book / "bad.md").write_text(f"---\nid: x\n---\n{FENCE}turtle\n")
    with Server(bridge) as server:
        assert databook("store", "bad.md", "-g", "urn:g", "-e", server.url(), cwd=book).code == 1
        assert databook("store", "x.md", "-e", server.url(), cwd=book).code == 1, "--graph is required"
    assert server.requests == []
