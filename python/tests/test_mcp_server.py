"""The MCP server, called by a real client."""

import asyncio
from pathlib import Path
import json
import sys

import pytest

pytest.importorskip("mcp.server.mcpserver", reason="needs version 2 of the MCP library")
from mcp import Client, StdioServerParameters

from databook import mcp_server, web
from databook.mcp_server import Workspace, build

from .helpers import CONFORMANCE, databook

BOOK = """\
---
id: https://example.org/databooks/people
title: People
type: databook
version: 1.0.0
created: 2026-01-01
---

# People

<!-- databook:id: people -->
```turtle
@prefix ex: <https://example.org/> .
ex:ann ex:knows ex:bo .
```

<!-- databook:id: sample -->
<!-- mode=printed -->
```turtle
<urn:sample> <urn:p> 1 .
```

<!-- databook:id: who -->
```sparql
SELECT ?who WHERE { ?who <https://example.org/knows> ?other }
```
"""
OLDER = """\
<script language="application/yaml">
---
id: urn:x:older
title: Older
---
</script>

```turtle
<!-- databook:id: data -->
<urn:a> <urn:b> <urn:c> .
```
"""
SHAPES = """\
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix ex: <https://example.org/> .
ex:Shape a sh:NodeShape ; sh:targetSubjectsOf ex:knows ; sh:property [ sh:path ex:name ; sh:minCount 1 ] .
"""
#: The tools of HolonBridge that work with DataBooks or do something close to one here.
BRIDGE_TOOLS = {
    "create_holon", "create_message", "databook_to_rdf", "rdf_to_databook", "store_databook", "render_stored_databook",
    "get_databook_sequence", "ingest", "validate_turtle", "sparql_select", "sparql_construct",
}  # fmt: skip


@pytest.fixture
def folder(tmp_path):
    root = tmp_path / "work"
    root.mkdir()
    (root / "people.databook.md").write_text(BOOK)
    (root / "older.databook.md").write_text(OLDER)
    (root / "shapes.ttl").write_text(SHAPES)
    (root / "notes.md").write_text("Only notes.\n")
    (tmp_path / "secret.databook.md").write_text(BOOK)
    return root


class Failed(Exception):
    pass


def call(target, name, **arguments):
    """The structured answer of one tool, or Failed with what it said."""

    async def run():
        async with Client(target) as client:
            return await client.call_tool(name, arguments)

    answer = asyncio.run(run())
    if answer.is_error:
        raise Failed(answer.content[0].text)
    return answer.structured_content


@pytest.fixture
def ask(folder):
    server = build(Workspace(folder))
    return lambda name, **arguments: call(server, name, **arguments)


# --- The tools as Claude sees them ------------------------------------------------------------


def listed(workspace):
    async def run():
        async with Client(build(workspace)) as client:
            return (await client.list_tools()).tools

    return asyncio.run(run())


def test_there_are_eleven_tools_and_none_shares_a_name_with_the_bridge(folder):
    tools = listed(Workspace(folder))
    assert [t.name for t in tools] == [
        "inspect_databook", "create_databook", "validate_databook", "show_header_fields", "format_databook",
        "migrate_databook",
        "convert_databook_block", "fetch_databook", "write_databook_as_rdf", "read_databook_from_rdf", "query_databook",
    ]  # fmt: skip
    assert not {t.name for t in tools} & BRIDGE_TOOLS
    for tool in tools:
        assert tool.title and tool.description


def test_what_a_description_names_in_the_bridge_exists_there(folder):
    text = " ".join(t.description for t in listed(Workspace(folder))) + mcp_server.INSTRUCTIONS
    for name in ("create_holon", "store_databook", "render_stored_databook", "validate_turtle", "sparql_select"):
        assert name in text and name in BRIDGE_TOOLS


def test_only_fetch_reaches_the_network_and_read_only_is_declared(folder):
    tools = {t.name: t.annotations for t in listed(Workspace(folder))}
    assert [n for n, a in tools.items() if a.open_world_hint] == ["fetch_databook"]
    assert [n for n, a in tools.items() if a.read_only_hint] == ["inspect_databook", "validate_databook", "show_header_fields"]
    assert all(t.annotations.read_only_hint for t in listed(Workspace(folder, read_only=True)))


# --- What each tool does ------------------------------------------------------------------------


def test_inspect(ask):
    assert ask("inspect_databook") == {"files": ["older.databook.md", "people.databook.md"]}
    found = ask("inspect_databook", file="people.databook.md")
    assert found["header"]["title"] == "People"
    assert [(b["id"], b["language"]) for b in found["blocks"]] == [
        ("people", "turtle"), ("sample", "turtle"), ("who", "sparql"),
    ]  # fmt: skip
    assert found["blocks"][1]["to_read_only"] is True and "warnings" not in found
    assert ask("inspect_databook", file="people.databook.md", full_text=True) == {"document": BOOK}
    block = ask("inspect_databook", text=BOOK, block_id="who")
    assert block["content"].startswith("SELECT ?who") and block["language"] == "sparql"


def test_a_warning_comes_with_the_answer_each_time(ask):
    for _ in range(2):
        found = ask("inspect_databook", file="older.databook.md")
        assert found["blocks"][0]["id"] == "data"
        assert len(found["warnings"]) == 1 and found["warnings"][0].startswith("W_OLDER_FORM")


def test_create(ask, folder):
    (folder / "data.ttl").write_text("<urn:a> <urn:b> 1 .\n")
    blocks = [
        {"id": "data", "language": "turtle", "file": "data.ttl", "label": "The data"},
        {"id": "example", "language": "turtle", "content": "<urn:e> <urn:b> 2 .", "mode": "printed"},
    ]
    made = ask(
        "create_databook", title="A title", blocks=blocks, prose="Before {{block:example}} after {{title}}.",
        header={"author": [{"name": "Ann"}], "graph": {"named_graph": "urn:g"}}, save_as="new/made.databook.md",
    )  # fmt: skip
    assert made["saved"] == "new/made.databook.md" and "warnings" not in made
    text = (folder / "new/made.databook.md").read_text()
    assert text.index("Before") < text.index("urn:e") < text.index("after {{title}}.") < text.index("urn:a")
    found = ask("inspect_databook", file="new/made.databook.md")
    assert found["header"]["author"] == [{"name": "Ann"}]
    assert found["header"]["graph"] == {"named_graph": "urn:g", "triple_count": 2, "subjects": 2, "rdf_version": "1.1"}
    assert ask("validate_databook", file="new/made.databook.md")["conforms"] is True
    assert ask("format_databook", file="new/made.databook.md")["changed"] is False


def test_create_refuses_what_would_not_be_a_databook(ask):
    block = {"id": "a", "language": "text", "content": "x"}
    for wrong, why in [
        ({"blocks": [block, block]}, "more than one block"),
        ({"blocks": [{"id": "a", "language": "text"}]}, "either content or file"),
        ({"prose": "{{block:none}}"}, "not given: none"),
        ({"prose": "```turtle\nnever closed"}, "unterminated-fence"),
        ({"id": "just-a-name"}, "absolute IRI"),
    ]:
        with pytest.raises(Failed, match=why):
            ask("create_databook", title="T", **wrong)


def test_validate(ask, folder):
    checked = ask("validate_databook", file="people.databook.md", shapes_file="shapes.ttl")
    assert checked["conforms"] is False and "MinCountConstraintComponent" in checked["report"]
    good = SHAPES.replace("ex:name", "ex:knows")
    assert ask("validate_databook", file="people.databook.md", shapes_text=good)["conforms"] is True
    (folder / "shapes.databook.md").write_text(
        f"---\nid: urn:s\n---\n\n<!-- databook:id: s -->\n```shacl\n{SHAPES}```\n"
    )
    inside = ask("validate_databook", file="people.databook.md", shapes_file="shapes.databook.md#s")
    assert inside["conforms"] is False
    assert ask("validate_databook", file="people.databook.md")["conforms"] is False  # the header has no process


def test_format_and_migrate_change_a_file_only_when_told_to(ask, folder):
    before = (folder / "older.databook.md").read_text()
    moved = ask("migrate_databook", file="older.databook.md")
    assert moved["changed"] is True and "<script" not in moved["document"]
    assert (folder / "older.databook.md").read_text() == before
    with pytest.raises(Failed, match="exists already"):
        ask("migrate_databook", file="older.databook.md", save_as="older.databook.md")
    ask("migrate_databook", file="older.databook.md", save_as="older.databook.md", overwrite=True)
    assert (folder / "older.databook.md").read_text() == moved["document"]
    assert ask("format_databook", text=BOOK) == {"document": BOOK, "changed": False}


def test_convert(ask):
    made = ask("convert_databook_block", file="people.databook.md", block_id="people", to="json-ld")
    assert json.loads(made["content"])[0]["@id"] == "https://example.org/ann" and made["lossy"] is False
    assert ask("convert_databook_block", file="older.databook.md", to="csv")["lossy"] is True
    with pytest.raises(Failed, match="block_id: people, sample, who"):
        ask("convert_databook_block", file="people.databook.md", to="csv")
    with pytest.raises(Failed, match="not RDF"):
        ask("convert_databook_block", file="people.databook.md", block_id="who", to="turtle")


def test_the_round_trip_through_rdf(ask, folder):
    made = ask("write_databook_as_rdf", file="people.databook.md")
    assert made["doc_iri"] == "https://example.org/databooks/people"
    assert ask("read_databook_from_rdf", rdf=made["rdf"]) == {"document": BOOK}
    ask("write_databook_as_rdf", file="people.databook.md", format="trig", payloads=True, save_as="out.trig")
    assert "urn:sample" not in (folder / "out.trig").read_text().replace("<urn:sample> <urn:p> 1", "")
    assert ask("read_databook_from_rdf", rdf_file="out.trig") == {"document": BOOK}


def test_header_fields_as_rdf(ask):
    text = (CONFORMANCE.parent / "examples/header-fields.databook.md").read_text("utf-8")
    assert "ns#score" not in ask("write_databook_as_rdf", text=text)["rdf"].split("dbk:sequence")[0]
    made = ask("write_databook_as_rdf", text=text, header=True)
    assert '<https://example.org/ns#score> "4.5"^^xsd:decimal' in made["rdf"]
    assert ask("read_databook_from_rdf", rdf=made["rdf"]) == {"document": text}
    made = ask("write_databook_as_rdf", text=text.replace("review:", "opinion:", 1), header=True)
    assert "W_HEADER_NO_SHAPE" in str(made["warnings"]) and "opinion" in str(made["warnings"])
    assert ask("validate_databook", text=text)["conforms"] is True
    report = ask("validate_databook", text=text.replace("status: approved", "status: maybe"))
    assert report["conforms"] is False and "#review>" in report["report"] and '"status"' in report["report"]
    # The example tells an agent to check the review. That is its author's word, and not for a report.
    assert "sh:agentInstruction" in text and "agentInstruction" not in report["report"]
    assert report["warnings"][0].startswith("W_AGENT_INSTRUCTION") and "sh:description" in report["report"]


def test_query(ask, folder):
    asked = ask("query_databook", file="people.databook.md", query_id="who", format="json")
    cli = databook("query", "people.databook.md#who", cwd=folder)
    assert json.loads(asked["result"]) == json.loads(cli.stdout)
    everything = "SELECT ?s WHERE { ?s ?p ?o }"
    assert "urn:sample" not in ask("query_databook", text=BOOK, query=everything)["result"]
    named = ask("query_databook", text=BOOK, query=everything, data_blocks=["sample"])
    assert "urn:sample" in named["result"] and "ann" not in named["result"]
    newer = BOOK.replace("ex:ann ex:knows ex:bo .", "ex:ann ex:knows ex:bo {| ex:since 2020 |} .")
    found = ask("query_databook", text=newer, query="CONSTRUCT WHERE { ?r <https://example.org/since> ?y }")
    assert found["format"] == "turtle" and "2020" in found["result"]


def test_query_reaches_nothing_outside(ask):
    for query, why in [
        ("SELECT * { SERVICE <http://example.org/> { ?s ?p ?o } }", "E_QUERY_SERVICE"),
        ("LOAD <http://example.org/>", "E_QUERY_UPDATE"),
        ("SELECT nonsense", "E_QUERY_FAILED"),
    ]:
        with pytest.raises(Failed, match=why):
            ask("query_databook", text=BOOK, query=query)
    with pytest.raises(Failed, match="Queries in the text: who"):
        ask("query_databook", text=BOOK)


# --- Limits ----------------------------------------------------------------------------------------


@pytest.mark.parametrize("name", ["../secret.databook.md", "link.databook.md", "away/secret.databook.md"])
def test_nothing_outside_the_folder_is_opened(ask, folder, name):
    try:
        (folder / "link.databook.md").symlink_to(folder.parent / "secret.databook.md")
        (folder / "away").symlink_to(folder.parent)
    except OSError:
        pytest.skip("cannot make links here")
    for arguments in ({"file": name}, {"file": str(folder.parent / "secret.databook.md")}):
        with pytest.raises(Failed, match="outside the folder"):
            ask("inspect_databook", **arguments)
    with pytest.raises(Failed, match="outside the folder"):
        ask("format_databook", text=BOOK, save_as=name, overwrite=True)
    with pytest.raises(Failed, match="outside the folder"):
        ask("create_databook", title="T", blocks=[{"id": "a", "language": "text", "file": name}])
    assert "link.databook.md" not in ask("inspect_databook")["files"]


def test_hidden_files_and_programs_are_left_alone(ask, folder):
    (folder / ".env").write_text("KEY=1\n")
    for name in (".env", ".git/hooks/pre-commit.md"):
        with pytest.raises(Failed, match="hidden"):
            ask("create_databook", title="T", blocks=[{"id": "a", "language": "text", "file": name}])
        with pytest.raises(Failed, match="hidden"):
            ask("format_databook", text=BOOK, save_as=name, overwrite=True)
    for name in ("run.sh", "Makefile", "x.py", "page.html"):
        with pytest.raises(Failed, match="has to end in"):
            ask("format_databook", text=BOOK, save_as=name)
    assert not (folder / "run.sh").exists()


def test_read_only_and_no_folder(folder):
    server = build(Workspace(folder, read_only=True))
    with pytest.raises(Failed, match="read-only"):
        call(server, "format_databook", file="people.databook.md", save_as="new.databook.md")
    assert not (folder / "new.databook.md").exists()
    server = build(Workspace())
    assert call(server, "format_databook", text=BOOK)["changed"] is False
    with pytest.raises(Failed, match="without a folder"):
        call(server, "inspect_databook", file="people.databook.md")


def test_a_long_answer_has_to_go_to_a_file(ask, folder, monkeypatch):
    monkeypatch.setattr(mcp_server, "MAX_ANSWER", 50)
    with pytest.raises(Failed, match="save_as"):
        ask("format_databook", file="people.databook.md")
    assert ask("format_databook", file="people.databook.md", save_as="big.md")["characters"] == len(BOOK)


def test_a_query_that_never_ends_is_stopped(ask, monkeypatch):
    monkeypatch.setattr(mcp_server, "TIME_LIMIT", 3)
    rows = " ".join(f"<urn:s{i}> <urn:p> {i} ." for i in range(300))
    book = f"---\nid: urn:x\n---\n\n```turtle\n{rows}\n```\n"
    slow = "SELECT (COUNT(*) AS ?n) { ?a ?b ?c . ?d ?e ?f . ?g ?h ?i . ?j ?k ?l . ?m ?n1 ?o }"
    with pytest.raises(Failed, match="stopped after 3 seconds"):
        ask("query_databook", text=book, query=slow)
    assert ask("inspect_databook", text=BOOK)


def test_shapes_cannot_call_another_server(ask):
    constraint = SHAPES + (
        'ex:Shape sh:sparql [ sh:select "SELECT $this { SERVICE <http://example.org/> { $this ?p ?o } }" ] .\n'
    )
    for shapes in (constraint, constraint.replace("SERVICE", "SERV\\\\u0049CE")):
        with pytest.raises(Failed, match="SERVICE"):
            ask("validate_databook", text=BOOK, shapes_text=shapes)


def test_a_header_check_fetches_no_profile(ask, monkeypatch):
    monkeypatch.setattr(web, "request", lambda *a, **k: pytest.fail("went to the network"))
    book = BOOK.replace("type: databook", "type: databook\nprofiles:\n  - https://example.org/profile")
    checked = ask("validate_databook", text=book)
    assert any("could not be resolved" in w for w in checked["warnings"])


def test_fetch(ask, monkeypatch, folder):
    calls = []

    def request(method, url, **options):
        calls.append((url, options))
        return web.Response(200, BOOK if "book" in url else "<html></html>", url)

    monkeypatch.setattr(web, "request", request)
    monkeypatch.setenv("DATABOOK_AUTH", "a-secret")
    address = "https://example.org/people.databook.md"
    assert ask("fetch_databook", url=address)["document"] == BOOK
    assert ask("fetch_databook", url=f"{address}#who", save_as="who.txt")["language"] == "sparql"
    assert (folder / "who.txt").read_text().startswith("SELECT")
    assert all(o["public"] and "auth" not in o and "a-secret" not in str(o) for _, o in calls)
    with pytest.raises(Failed, match="not a DataBook"):
        ask("fetch_databook", url="https://example.org/page")
    with pytest.raises(Failed, match="https://"):
        ask("fetch_databook", url="file:///etc/passwd")


@pytest.mark.parametrize(
    "url",
    ["https://localhost/x", "https://127.0.0.1:3030/x", "https://2130706433/", "https://[::1]/", "https://10.0.0.8/",
     "https://169.254.169.254/latest", "https://[::ffff:192.168.0.1]/", "https://bridge.internal/", "https://[fe80::1%25a]/"],
)  # fmt: skip
def test_fetch_refuses_this_computer_and_its_network(ask, url):
    with pytest.raises(Failed, match="not a public address"):
        ask("fetch_databook", url=url)


def test_a_redirect_to_this_computer_is_refused():
    handler = web._Redirects(public=True)
    request = web.urllib.request.Request("https://example.org/a")
    with pytest.raises(web.CommandError, match="not a public address"):
        handler.redirect_request(request, None, 302, "Found", {}, "http://127.0.0.1/admin")


# --- As a program ------------------------------------------------------------------------------------


def test_over_standard_input_from_the_persons_own_folder(folder):
    # A module of the same name in that folder must not be the one that runs.
    (folder / "databook.py").write_text("raise SystemExit('the wrong databook')\n")
    server = StdioServerParameters(
        command=sys.executable,
        args=["-P" if sys.version_info >= (3, 11) else "-B", "-m", "databook.mcp_server", str(folder)],
    )
    assert call(server, "query_databook", file="people.databook.md", query_id="who")["query_type"] == "SELECT"


def test_every_document_of_the_shared_set_reads_the_same_here(folder):
    server = build(Workspace(CONFORMANCE / "documents"))
    names = [p.name for p in sorted((CONFORMANCE / "documents").glob("*.canonical.md"))]

    async def run():
        async with Client(server) as client:
            for name in names:
                answer = await client.call_tool("format_databook", {"file": name.replace(".canonical.", ".databook.")})
                expected = (CONFORMANCE / "documents" / name).read_bytes().decode()
                assert not answer.is_error and answer.structured_content["document"] == expected, name

    asyncio.run(run())
    assert len(names) > 25


def test_the_header_fields_have_their_origin_and_a_senders_instructions_are_marked(ask):
    core = ask("show_header_fields")
    assert {f["origin"] for f in core["fields"]} == {"core"} and "warnings" not in core
    name = Path(__file__).parents[2] / "conformance/commands/input/heron-copy.databook.md"
    found = ask("show_header_fields", text=name.read_text("utf-8"), core=False)
    assert [f["key"] for f in found["fields"]] == ["weather", "site", "mood"]
    assert found["fields"][0]["origin"] == "https://example.org/profiles/field-notes"
    plain = ask("show_header_fields", text=name.with_name("plain-names.databook.md").read_text("utf-8"), core=False)
    assert [f["key"] for f in plain["fields"]][:3] == ["review", "audits", "process.cost"]
    assert {"review.status", "audits.status", "review.reviewer.name"} <= {f["key"] for f in plain["fields"]}
    assert found["fields"][0]["agent_instruction"] == ["Leave it out when the notes don't say."]
    assert [s["copy"] for s in found["sources"]] == [None, "unchecked", None]
    assert len(found["warnings"]) == 1 and found["warnings"][0].startswith("W_AGENT_INSTRUCTION")
