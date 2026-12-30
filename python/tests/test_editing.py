"""Commands that read and write files: what they write is in the current form."""

import json

import pytest
import yaml

from databook.blocks import read_blocks

from .helpers import CONFORMANCE, FENCE, TTL, databook

SOURCE = f"""---
id: https://example.org/books/source
title: Source
type: databook
version: 1.0.0
created: 2026-01-01
---

# Source

<!-- databook:id: data -->
<!-- holon:layer: scene -->
<!-- mode=executed cache=true -->
{FENCE}turtle
{TTL}
{FENCE}

Prose between.

{FENCE}sparql
<!-- databook:id: old-query -->
CONSTRUCT WHERE {{ ?s ?p ?o }}
{FENCE}
"""


@pytest.fixture
def source(scratch):
    (scratch / "source.databook.md").write_text(SOURCE)
    return scratch


def check(text, ids):
    """The document written is in the current form, and has these blocks."""
    assert text.startswith("---\n") and "<script" not in text
    book = read_blocks(text)
    assert book.older_forms == []
    assert [b.id for b in book.blocks] == ids
    return book


def roles(inputs):
    block = lambda i: f"<!-- databook:id: {i} -->\n{FENCE}turtle\n{TTL}\n{FENCE}\n"  # noqa: E731
    return f"---\nid: https://example.org/x\nprocess:\n  inputs: {json.dumps(inputs)}\n---\n\n{block('a')}\n{block('b')}"


def test_issue_3_head_warns_about_roles_only_when_some_blocks_have_one(scratch):
    (scratch / "x.md").write_text(roles([]))
    result = databook("head", "x.md", cwd=scratch)
    assert result.stderr == "" and json.loads(result.stdout)["blocks"][0]["role"] is None
    (scratch / "x.md").write_text(roles([{"block_id": "a", "role": "primary"}]))
    assert "W_HEAD_ROLE_UNRESOLVED: process.inputs gives no role for: b\n" in databook("head", "x.md", cwd=scratch).stderr
    assert databook("head", "x.md", "-q", cwd=scratch).stderr == ""


def test_head_from_stdin_and_values(source):
    piped = databook("head", "--format", "json", stdin=SOURCE)
    assert json.loads(piped.stdout)["frontmatter"]["created"] == "2026-01-01"
    result = databook(
        "head", "source.databook.md", "--set", "graph.triple_count=47", "--set", "draft=true", "--set", "version=2.0.0",
        "--set", "ratio=1.50", "--json", '{"license":"CC-BY-4.0"}', "--dry-run", cwd=source,
    )  # fmt: skip
    header = read_blocks(result.stdout).frontmatter
    assert header["graph"] == {"triple_count": 47}
    assert (header["draft"], header["version"], header["ratio"], header["license"]) == (True, "2.0.0", 1.5, "CC-BY-4.0")
    assert (source / "source.databook.md").read_text() == SOURCE


def test_head_keeps_prose_above_a_script_header(scratch):
    old = 'Hello.\n\n<script language="application/yaml">\nid: x\n</script>\n\nBody.\n'
    (scratch / "old.md").write_text(old)
    databook("head", "old.md", "--set", "id=z", cwd=scratch)
    assert (scratch / "old.md").read_text() == "---\nid: z\n---\n\nHello.\n\nBody.\n"


def test_insert_and_drop_treat_every_annotation_as_part_of_the_block(source):
    file = source / "source.databook.md"
    file.write_bytes(SOURCE.replace("\n", "\r\n").encode())
    (source / "new.ttl").write_text(TTL.replace('"b"', '"c"'))
    databook("insert", file, "new.ttl", "--id", "data", "--force", "-q", cwd=source)
    text = file.read_bytes().decode()
    assert "\n" not in text.replace("\r\n", ""), "keeps CRLF line endings"
    block = read_blocks(text).blocks[0]
    assert block.mode == "executed" and '"c"' in block.payload

    databook("drop", file, "--id", "data", "-q", cwd=source)
    text = file.read_bytes().decode()
    assert "mode=executed" not in text and "holon:layer" not in text
    assert [b.id for b in read_blocks(text).blocks] == ["old-query"]


def test_insert_again_does_not_add_blank_lines(source):
    (source / "new.ttl").write_text(TTL)
    run = lambda: databook("insert", "source.databook.md", "new.ttl", "--id", "data", "--force", cwd=source)  # noqa: E731
    run()
    once = (source / "source.databook.md").read_text()
    run()
    assert (source / "source.databook.md").read_text() == once


@pytest.mark.parametrize(
    ("mode", "expected"),
    [("append", "end.\n\nNEW\n"), ("prepend", "---\n\nNEW\n\nstart"), ("replace", "---\n\nNEW\n\n<!-- databook:id: a")],
)
def test_insert_prose(scratch, mode, expected):
    text = f"---\nid: x\n---\n\nstart\n\n<!-- databook:id: a -->\n{FENCE}turtle\n{FENCE}\n\nend.\n"
    (scratch / "x.md").write_text(text)
    result = databook("insert", "x.md", "--markdown", "NEW", "--markdown-mode", mode, "--dry-run", cwd=scratch)
    assert expected in result.stdout
    assert [b.id for b in read_blocks(result.stdout).blocks] == ["a"]


def test_insert_usage_errors(source):
    (source / "new.ttl").write_text(TTL)
    for args, code in (
        (["new.ttl", "--id", "data"], "E_INSERT_ID_EXISTS"),
        (["new.ttl", "--id", "n", "--after", "zz"], "E_INSERT_ANCHOR_NOT_FOUND"),
        (["new.ttl", "--id", "n", "--after", "data", "--before", "data"], "E_INSERT_ANCHOR_CONFLICT"),
        (["--id", "n"], "E_INSERT_NO_DATA"),
        ([], "E_INSERT_PROSE_NO_MARKDOWN"),
    ):
        result = databook("insert", "source.databook.md", *args, cwd=source)
        assert result.code == 2 and code in result.stderr
    assert (source / "source.databook.md").read_text() == SOURCE


def test_extract_in_both_block_styles(source):
    want = f"<!-- databook:id: old-query -->\n{FENCE}sparql\nCONSTRUCT WHERE {{ ?s ?p ?o }}\n{FENCE}\n"
    inline = f"{FENCE}sparql\n<!-- databook:id: old-query -->\nCONSTRUCT WHERE {{ ?s ?p ?o }}\n{FENCE}\n"
    args = ("extract", "source.databook.md#old-query", "--fence", "-q")
    assert databook(*args, cwd=source).stdout == want
    assert databook(*args, cwd=source, env={"DATABOOK_BLOCK_STYLE": "inline"}).stdout == inline
    assert "W_BLOCK_STYLE" in databook(*args, cwd=source, env={"DATABOOK_BLOCK_STYLE": "x"}).stderr


def test_extract_with_metadata_from_either_form(source):
    get = lambda ref, *a: databook("extract", ref, "-q", *a, cwd=source).stdout  # noqa: E731
    annotated = f"<!-- databook:id: data -->\n<!-- holon:layer: scene -->\n{TTL}\n"
    assert get("source.databook.md#data", "--with-metadata") == annotated
    old = "<!-- databook:id: old-query -->\nCONSTRUCT WHERE { ?s ?p ?o }\n"
    assert get("source.databook.md#old-query", "--with-metadata") == old
    assert get("source.databook.md#data") == f"{TTL}\n"


def test_output_names_and_encodings(source):
    databook("extract", "source.databook.md#data", "-o", ".", cwd=source)
    assert (source / "data.ttl").read_text() == f"{TTL}\n"
    databook("convert", "source.databook.md#data", "--to", "nt", "-o", "x", "--encoding", "utf16", cwd=source)
    assert (source / "x.nt").read_bytes().decode("utf-16").startswith("<https://example.org/a>")
    assert databook("extract", "source.databook.md#data", "--encoding", "latin1", cwd=source).code == 2


def test_a_failed_write_leaves_the_file(source):
    folder = source / "folder.md"
    folder.mkdir()
    result = databook("drop", "source.databook.md", "--id", "data", "-o", "missing/x.md", cwd=source)
    assert result.code == 1 and "cannot write missing/x.md" in result.stderr
    assert (source / "source.databook.md").read_text() == SOURCE
    assert not [p for p in source.iterdir() if p.name.startswith(".databook-")]


# --- create -------------------------------------------------------------------------------


def test_issue_5_create_takes_id_and_description(scratch):
    (scratch / "papers.ttl").write_text(TTL)
    result = databook(
        "create", "papers.ttl", "--id", "https://example.org/databooks/research-registry-v1", "--title", "Papers",
        "--description", "Registry of papers.", "-o", "registry.databook.md", cwd=scratch,
    )  # fmt: skip
    assert result.code == 0 and "warn" not in result.stderr
    book = check((scratch / "registry.databook.md").read_text(), ["papers-block"])
    assert book.frontmatter["id"] == "https://example.org/databooks/research-registry-v1"
    assert book.frontmatter["description"] == "Registry of papers." and "Registry of papers." in book.raw_body
    assert (book.frontmatter["path"], book.frontmatter["graph"]["triple_count"]) == ("registry", 1)

    generated = databook("create", "papers.ttl", "-o", "-", cwd=scratch)
    assert "W_ID_GENERATED: no --id option provided; using generated ID (as an IRI): https:" in generated.stderr
    bad = databook("create", "papers.ttl", "--id", "two words", "-o", "-", cwd=scratch)
    assert bad.code == 2 and "E_ID_INVALID" in bad.stderr
    again = databook("create", "papers.ttl", "-o", "registry.databook.md", cwd=scratch)
    assert again.code == 2 and "E_OUTPUT_EXISTS" in again.stderr


def test_issue_6_a_path_with_a_space_gives_a_valid_iri(scratch):
    (scratch / "my papers.ttl").write_text(TTL)
    first = databook("create", "my papers.ttl", "-o", "-", "-q", cwd=scratch)
    iri = read_blocks(first.stdout).frontmatter["process"]["inputs"][0]["iri"]
    assert iri.startswith("file:///") and iri.endswith("/databook%20test/my%20papers.ttl")
    # That IRI, copied into a config, finds the same file again.
    (scratch / "c.yaml").write_text(f"inputs:\n  - iri: {iri}\n")
    again = databook("create", "-C", "c.yaml", "-o", "-", "-q", cwd=scratch)
    assert again.code == 0, again.stderr
    check(again.stdout, ["my-papers-block"])


def test_create_from_a_databook_keeps_every_annotation(source):
    result = databook("create", "source.databook.md", "-o", "-", "-q", cwd=source)
    book = check(result.stdout, ["data", "old-query"])
    assert book.blocks[0].all_meta["holon:layer"] == "scene"
    assert book.blocks[0].directives == {"mode": "executed", "cache": "true"}


def test_create_fills_a_template_once(scratch):
    tricky = f'{TTL}\nex:a ex:pattern "$& {{{{title}}}} {{{{blocks}}}}" .'
    (scratch / "a.ttl").write_text(tricky)
    (scratch / "t.md").write_text("# {{title}}\n\n{{blocks}}\n\n{{nothing}}\n")
    result = databook("create", "a.ttl", "--template", "t.md", "--title", "T", "-o", "-", cwd=scratch)
    book = check(result.stdout, ["a-block"])
    assert book.blocks[0].payload == tricky, "what is in the data stays as it is"
    assert "\n# T\n" in result.stdout and "W_TEMPLATE_UNRESOLVED: {{nothing}}" in result.stderr


def test_create_options(scratch):
    (scratch / "a.ttl").write_text(TTL)
    (scratch / "s.shacl.ttl").write_text(TTL)
    (scratch / "c.yaml").write_text("status: draft\nauthor:\n  - name: A. Writer\n")
    result = databook("create", "a.ttl", "s.shacl.ttl", "-C", "c.yaml", "--set", "version=2.0.0", "-o", "-", "-q", cwd=scratch)
    header = read_blocks(result.stdout).frontmatter
    assert (header["status"], header["version"]) == ("draft", "2.0.0")
    assert [i["role"] for i in header["process"]["inputs"]] == ["primary", "constraint"]
    bare = databook("create", "a.ttl", "--no-infer", "-o", "-", "-q", cwd=scratch)
    assert "role" not in read_blocks(bare.stdout).frontmatter["process"]["inputs"][0]
    assert databook("create", "a.ttl", "--set", "nope=1", "-o", "-", cwd=scratch).code == 2
    assert databook("create", cwd=scratch).code == 2
    body = databook("create", "--body", "Words.", "--filepath", "reports/kenya", "-q", cwd=scratch)
    assert body.code == 0 and "Words." in (scratch / "kenya.databook.md").read_text()


# --- from-markdown -----------------------------------------------------------------------------

PLAIN = f"""---
title: My notes
author: A. Writer
tags: [x, y]
weather: fine
---

# Notes

## People

{FENCE}turtle
{TTL}
{FENCE}

{FENCE}sparql
ASK {{}}
{FENCE}

<!-- databook:label: Kept -->
{FENCE}python
print()
{FENCE}

{FENCE}python
print()
{FENCE}
"""


@pytest.mark.parametrize("name", ["from-markdown", "ingest"])
def test_from_markdown(scratch, name):
    (scratch / "notes.md").write_text(PLAIN)
    result = databook(name, "notes.md", cwd=scratch)
    assert result.code == 0, result.stderr
    book = check(result.stdout, ["people", "people-2", "people-3", None])
    assert book.blocks[2].all_meta["label"] == "Kept"
    header = book.frontmatter
    assert (header["id"], header["graph"]["triple_count"]) == ("urn:databook:my-notes-v1.0.0", 1)
    assert header["author"] == [{"name": "A. Writer", "role": "orchestrator"}]
    assert (header["subject"], header["source-metadata"]) == (["x", "y"], {"weather": "fine"})
    assert header["process"]["inputs"][0]["iri"].endswith("/databook%20test/notes.md")
    body = result.stdout.split("---\n", 2)[2]
    unnamed = "".join(line for line in body.splitlines(True) if "databook:id:" not in line)
    assert unnamed == PLAIN.split("---\n", 2)[2], "nothing but the ids is added"


def test_from_markdown_dry_run(scratch):
    result = databook("from-markdown", "--dry-run", stdin=PLAIN)
    assert result.stdout == "" and "Uplifted blocks:  3" in result.stderr


# --- convert ------------------------------------------------------------------------------------


def test_convert_from_stdin():
    result = databook("convert", "--from", "turtle", "--to", "csv", stdin=TTL)
    assert result.stdout == "subject,predicate,object\nhttps://example.org/a,https://example.org/p,b\n"
    assert "lossy" in result.stderr
    assert databook("convert", "--to", "csv", stdin=TTL).code == 2
    assert databook("convert", "--from", "sparql", "--to", "csv", stdin=TTL).code == 2
    assert databook("convert", "--from", "turtle", "--to", "csv", stdin="nonsense").code == 2


def test_convert_keeps_the_graph():
    import pyoxigraph as ox

    from databook.convert import convert

    text = (
        '@prefix ex: <https://example.org/ns#> .\nex:z a ex:T ; ex:l ( 1 ex:a ( "n"@en ) ) ; ex:e () ; ex:p <rel> .\n'
        "ex:z ex:p [ ex:p 1.5 ; ex:q [ a ex:T ] ] .\n"
    )
    formats = {"turtle12": "TURTLE", "ntriples": "N_TRIPLES", "trig": "TRIG", "json-ld": "JSON_LD",
               "json-ld-compact": "JSON_LD", "xml-rdf": "RDF_XML"}  # fmt: skip

    def graph(content, format):
        data = ox.Dataset(ox.parse(content, format=getattr(ox.RdfFormat, format), base_iri="https://example.org/"))
        data.canonicalize(ox.CanonicalizationAlgorithm.UNSTABLE)
        return set(data)

    for target, format in formats.items():
        result = convert(text, "turtle", target)
        assert graph(result.content, format) == graph(text, "TURTLE"), target
        assert convert(text, "turtle", target) == result, "the same each time"


def test_rdf_12():
    text = 'PREFIX : <https://example.org/>\n:a :b :c {| :source "x" |} .'
    kept = databook("convert", "--from", "turtle12", "--to", "nt", stdin=text)
    assert "<<( <https://example.org/a> <https://example.org/b> <https://example.org/c> )>>" in kept.stdout
    lost = databook("convert", "--from", "turtle12", "--to", "json-ld", stdin=text)
    assert lost.code == 2 and "triple terms" in lost.stderr


def test_sparql_results():
    from databook.convert import convert

    results = json.dumps(
        {
            "head": {"vars": ["s", "n"]},
            "results": {"bindings": [{"s": {"type": "uri", "value": "a:b"}, "n": {"type": "literal", "value": 'x|"y"'}}, {}]},
        }
    )
    assert convert(results, "sparql-results", "csv").content == 's,n\n<a:b>,"x|""y"""\n,'
    assert convert(results, "json", "markdown").content == '| s | n |\n| --- | --- |\n| `a:b` | x\\|"y" |\n|  |  |'
    assert yaml.safe_load(convert(results, "json", "yaml").content) == [{"s": "a:b", "n": 'x|"y"'}, {"s": None, "n": None}]
    assert convert('{"boolean":true}', "json", "csv").content == "result\ntrue"


def test_yaml_layout_of_a_header():
    folder = CONFORMANCE / "commands/input"
    shown = databook("head", "current.databook.md", "--format", "yaml", cwd=folder).stdout
    assert yaml.safe_load(shown)["blocks"][0]["id"] == "people"
