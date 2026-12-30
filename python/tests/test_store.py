"""push, clear, delete, pull and list against a triplestore in memory. The layouts are
those of js/test/store.test.mjs."""

import json

import pytest

from .helpers import FENCE, databook
from .store import INDEX, Triplestore

ID = "https://example.org/x"
UPDATE = "INSERT DATA { GRAPH <urn:u> { <urn:s> <urn:p> 1 } }"


def ttl(name):
    return f'<https://example.org/{name}> <https://example.org/p> "{name}" .'


def block(id, body, lang="turtle", graph=None):
    lines = [f"<!-- databook:id: {id} -->"] if id else []
    lines += [f"<!-- databook:graph: {graph} -->"] if graph else []
    return "\n".join([*lines, FENCE + lang, body, FENCE, ""])


def book(*blocks, graph=None):
    header = ["---", f"id: {ID}", "type: databook", "title: X", "version: 1.2.0", "created: 2026-05-01"]
    header += ["graph:", f"  named_graph: {graph}"] if graph else []
    return "\n".join([*header, "---", "", *blocks])


@pytest.fixture
def ok(scratch):
    def run(*args, code=0):
        result = databook(*args, "-e", db.endpoint, cwd=scratch)
        assert result.code == code, result.stderr
        return result

    with Triplestore() as db:
        run.db, run.file = db, scratch / "x.databook.md"
        yield run


A, B = block("a", ttl("a")), block("b", ttl("b"))
LAYOUTS = {
    "blocks with ids": (book(A, B), [f"{ID}#a", f"{ID}#b"]),
    "one block and a named graph": (book(A, graph="urn:named"), ["urn:named"]),
    "two blocks and a named graph": (book(A, B, graph="urn:named"), [f"{ID}#a", f"{ID}#b"]),
    "one block and an update": (book(A, block("u", UPDATE, "sparql-update"), graph="urn:named"), [f"{ID}#a", "urn:u"]),
    "two updates with no id": (book(A, *[block(None, UPDATE, "sparql-update")] * 2), [f"{ID}#a", "urn:u"]),
    "a graph named on a block": (
        book(block("a", ttl("a"), graph="urn:noted"), B, graph="urn:named"),
        [f"{ID}#b", "urn:noted"],
    ),
    "a graph named, with no id": (book(block(None, ttl("a"), graph="urn:noted"), B), [f"{ID}#b", "urn:noted"]),
    "a name that is no IRI": (book(block("a", ttl("a"), graph="noted"), B), [f"{ID}#a", f"{ID}#b"]),
}


@pytest.mark.parametrize("layout", LAYOUTS.values(), ids=LAYOUTS)
def test_clear_and_delete_find_what_push_wrote(ok, layout):
    text, graphs = layout
    ok.file.write_text(text)
    ok.db.store.update("INSERT DATA { GRAPH <urn:other> { <urn:s> <urn:p> 2 } <urn:s> <urn:p> 3 }")
    left = ["urn:other", *[g for g in graphs if g == "urn:u"]]

    def push():
        ok("push", ok.file)
        assert ok.db.graphs() == sorted([*graphs, f"{ID}#meta", "urn:other", INDEX])

    push()
    assert "warn" not in ok("clear", ok.file).stderr
    assert ok.db.graphs() == sorted([*left, INDEX])
    push()
    ok("delete", ok.file)
    assert ok.db.graphs() == left
    push()
    ok("delete", "--databook-id", ID)
    assert ok.db.graphs() == sorted([*left, *[g for g in graphs if g == "urn:named"]])


def test_the_index_names_a_graph_only_if_push_wrote_it(ok):
    for text, named in [
        (book(A, graph="urn:named"), "urn:named"),
        (book(A, B, graph="urn:named"), None),
        (book(block("a", ttl("a"), graph="urn:noted")), "urn:noted"),
        (book(A), None),
    ]:
        ok.file.write_text(text)
        ok("push", ok.file)
        assert ok.db.index()[ID].get("namedGraph") == named
    ok("push", ok.file, "-g", "urn:given")
    assert json.loads(ok("list", "-f", "json").stdout)[0]["namedGraph"] == "urn:given"


def test_blocks_that_name_one_graph_are_put_together_in_it(ok, scratch):
    text = book(block("a", ttl("a"), graph="urn:noted"), block("b", ttl("b"), graph="urn:noted"))
    size = "SELECT * { GRAPH <urn:noted> { ?s ?p ?o } }"
    for version in (text, text, text.replace(ttl("a"), ttl("new"))):
        ok.file.write_text(version)
        ok("push", ok.file)
        assert len(list(ok.db.store.query(size))) == 2
    ok("pull", "--databook-id", ID, "-o", "back.databook.md")
    assert "<!-- databook:graph: urn:noted -->" in (scratch / "back.databook.md").read_text()
    assert "new" in ok("pull", ok.file, "--no-wrap").stdout
    ok.file.write_text(book(block(None, ttl("a")), block(None, ttl("b"))))
    ok("push", ok.file, code=2)


def test_data_in_a_graph_that_others_may_share_is_left_with_a_warning(ok, scratch):
    ok.file.write_text(book(block(None, ttl("a")), B))
    ok("push", ok.file)
    for command in ("clear", "delete"):
        assert "W_SHARED_GRAPH: a block with no id was pushed" in ok(command, ok.file).stderr
    assert ok.db.graphs() == [] and len(ok.db.store) == 1

    config = scratch / ".databook" / "processors.toml"
    config.parent.mkdir()
    config.write_text('[default_endpoint]\nnamed_graph = "urn:common"\n')
    ok.file.write_text(book(B))
    ok("push", ok.file)
    assert "the configured graph urn:common can hold other data" in ok("clear", ok.file).stderr
    assert ok.db.graphs() == ["urn:common", INDEX]


def test_the_exit_code_says_whether_the_server_was_away_or_refused(ok):
    ok.file.write_text(book(A))
    ok.db.refuse = lambda request: 401
    for command in (["list"], ["delete", ok.file], ["delete", "--databook-id", ID], ["clear", ok.file], ["push", ok.file]):
        ok(*command, code=3)
        assert databook(*command, "-e", "http://127.0.0.1:9/ds/sparql").code == 4
