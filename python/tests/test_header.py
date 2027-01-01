"""Header fields that a shape ties to a predicate with ``sh:codeIdentifier``, from the core
shapes, a profile or the DataBook itself. What each command prints is in
``conformance/commands/cases.json``. ``js/test/header.test.mjs`` has the same tests."""

import json
import re
import shutil
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pyoxigraph as ox
import pytest

from databook.blocks import live_shapes, read_blocks
from databook.cli import main
from databook.contract_shapes import changed_lines
from databook.document import parse
from databook.graphs import pushable_blocks
from databook.header import (
    Profile,
    core_fields,
    document_copies,
    fields_of,
    header_turtle,
    profile_copies,
    profile_from,
    unregistered_prefixes,
    with_copy,
)
from databook.rdf import from_rdf, to_rdf
from databook.shapes import data_blocks

BOOK = (Path(__file__).parents[2] / "conformance/commands/input/header.databook.md").read_text("utf-8")
HEADER = "https://w3id.org/databook/header#"
FIELDS = json.loads((Path(__file__).parents[2] / "conformance/header-fields.json").read_text("utf-8"))
PREFIXES = f"""@prefix sh: <http://www.w3.org/ns/shacl#> . @prefix databook: <{HEADER}> . @prefix ex: <https://example.org/ns#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
"""


def mood(predicate):
    return (
        "[] a sh:NodeShape ; sh:targetClass databook:DataBookHeader ;"
        f' sh:property [ sh:path {predicate} ; sh:codeIdentifier "mood" ] .'
    )


def extended(shapes, source="the shapes", fields=None):
    return (fields or core_fields()).extend(PREFIXES + shapes, source)


def test_without_the_option_the_description_has_no_header_fields():
    assert "databook/header#title" not in to_rdf(BOOK).serialize()


def test_header_fields_in_the_description_change_nothing_that_is_read_back():
    for header in (True, extended(mood("ex:mood"))[0]):
        described = to_rdf(BOOK, header=header)
        assert any(t.predicate.value == HEADER + "title" for t in described.triples)
        assert from_rdf(ox.parse(described.serialize(), ox.RdfFormat.TURTLE)).render() == parse(BOOK).render()


def test_the_first_shapes_to_name_a_field_keep_it():
    one, added, warnings = extended(mood("ex:mood"), "one")
    assert (added, warnings) == (["mood"], [])
    assert extended(mood("ex:mood"), "two", one)[1:] == ([], [])
    _, added, warnings = extended(mood("ex:feeling"), "two", one)
    assert not added
    assert warnings[0].startswith(
        "W_HEADER_SHAPE_CLASH: two would give the header field mood the predicate https://example.org/ns#feeling"
    )
    assert not any(f.key == "mood" for f in core_fields().fields), "the core fields stay as they are"


@pytest.mark.parametrize("case", FIELDS["cases"], ids=lambda case: case["name"])
def test_header_fields(case):
    prefixes = [f"@prefix {p}: <{iri}> ." for p, iri in FIELDS["prefixes"].items()]
    fields, added, warnings = core_fields(), [], []
    for lines in case["shapes"]:
        fields, more, said = fields.extend("\n".join([*prefixes, *lines]))
        added.append(more)
        warnings += said
    facts, undescribed = fields.describe(case["header"], "urn:d")
    assert added == case["added"]
    assert warnings == case["warnings"]
    assert undescribed == case["undescribed"]
    assert [[f.subject, f.predicate, f.value] for f in facts[1:]] == case["triples"]


def test_shapes_that_lead_to_each_other_without_end_are_cut_off():
    steps = "\n".join(
        f"""ex:S{i} a sh:NodeShape ; sh:property [ sh:path ex:a ; sh:codeIdentifier "a" ; sh:node ex:S{i + 1} ] ,
        [ sh:path ex:b ; sh:codeIdentifier "b" ; sh:node ex:S{i + 1} ] ."""
        for i in range(40)
    )
    _, added, warnings = extended("ex:S0 sh:targetClass databook:DataBookHeader .\n" + steps)
    assert len(added) == 1000
    assert warnings == [
        "W_HEADER_SHAPE_MANY: the shapes would add more than 1000 header fields, so the rest are left out"
    ]


def test_shapes_can_add_to_a_part_of_the_header_that_the_core_has():
    fields, added, _ = extended("""[] a sh:NodeShape ; sh:targetClass databook:ProcessStamp ;
        sh:property [ sh:path ex:cost ; sh:codeIdentifier "process.cost" ; sh:datatype xsd:decimal ] .""")
    assert added == ["process.cost"]
    facts, undescribed = fields.describe({"process": {"cost": 0.25}}, "urn:d")
    assert undescribed == []
    assert [(f.subject, f.predicate, f.value) for f in facts if f.key == "process.cost"] == [
        ("urn:d#process", "https://example.org/ns#cost", "0.25")
    ]


def test_shapes_for_data_name_no_header_field():
    assert not extended("""[] a sh:NodeShape ; sh:targetClass ex:Person ;
        sh:property [ sh:path ex:mood ; sh:codeIdentifier "mood" ] .""")[1]


def test_a_profile_gives_its_fields_before_the_databook_does():
    profile = (
        "---\nid: urn:profile\ntitle: Moods\ntype: databook\nversion: 1.0.0\ncreated: 2026-12-31\n---\n\n"
        f"<!-- databook:id: shapes -->\n```shacl\n{PREFIXES}{mood('ex:mood')}\n```\n"
    )

    class Site(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200 if self.path == "/moods" else 404)
            self.end_headers()
            self.wfile.write(profile.encode())

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Site) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            address = f"http://127.0.0.1:{server.server_port}"
            own = [PREFIXES + mood("ex:feeling")]
            header = {"id": "urn:d", "profiles": [f"{address}/moods", f"{address}/gone"], "mood": "calm"}
            said = []
            fields = fields_of(header, own, fetch=True, warn=said.append)
            assert '<https://example.org/ns#mood> "calm"' in header_turtle(header, "d.md", fields)
            assert "gone> could not be read (fetch failed: HTTP 404)" in said[0]
            assert said[1].startswith("W_HEADER_SHAPE_CLASH: the DataBook's own shapes would give the header field mood")
            assert len(said) == 2

            said.clear()
            fields = fields_of(header, own, warn=said.append)
            assert '<https://example.org/ns#feeling> "calm"' in header_turtle(header, "d.md", fields)
            assert len([m for m in said if "--fetch-profiles" in m]) == 2
        finally:
            server.shutdown()


def test_a_value_is_written_with_the_datatype_of_its_shape():
    fields, *_ = extended("""[] a sh:NodeShape ; sh:targetClass databook:DataBookHeader ; sh:property
        [ sh:path ex:on ; sh:codeIdentifier "on" ; sh:datatype xsd:boolean ] ,
        [ sh:path ex:size ; sh:codeIdentifier "size" ; sh:datatype xsd:integer ] ,
        [ sh:path ex:part ; sh:codeIdentifier "part" ; sh:class ex:Part ] .""")

    def said(value):
        return [(f.value, f.datatype and f.datatype.split("#")[1], f.iri) for f in fields.describe(value, "urn:d")[0][1:]]

    assert said({"on": "no"}) == [("false", "boolean", False)]
    assert said({"on": "perhaps"}) == [("perhaps", None, False)]
    assert said({"size": "007"}) == [("7", "integer", False)]
    assert said({"part": "urn:p"}) == [("urn:p", None, True)]


def test_a_value_that_is_not_an_iri_where_its_shape_wants_one_is_left_out_of_the_description():
    described = to_rdf(BOOK.replace("path: examples/header", "domain: not an iri"), header=True)
    assert not any(t.predicate.value == HEADER + "domain" for t in described.triples)
    message = "W_HEADER_NOT_AN_IRI: the header field domain takes an IRI, and 'not an iri' is not one"
    assert any(w.startswith(message) for w in described.warnings)


INPUT = Path(__file__).parents[2] / "conformance/commands/input"
COPY = "heron-copy.databook.md"
NOTES = "https://example.org/profiles/field-notes"


def blocks(name):
    return read_blocks((INPUT / name).read_text("utf-8"), name)


@pytest.mark.parametrize("name, edited", [(COPY, False), ("heron-edited.databook.md", True)])
def test_a_copy_of_a_profile_is_used_in_its_place_unless_it_was_edited(name, edited):
    book = blocks(name)
    [copy] = profile_copies(book.blocks)
    assert (copy.iri, copy.version, copy.edited) == (NOTES, "1.0.0", edited)
    assert document_copies(parse((INPUT / name).read_text("utf-8")).blocks) == [copy]
    assert len(live_shapes(book.blocks)) == 1, "only the shapes of the DataBook itself"
    assert [b.id for b in pushable_blocks(book)] == ["herons", "header-shapes"]
    assert [b.id for b in data_blocks(book)] == ["herons", "header-shapes"]
    said = []
    fields = fields_of(book.frontmatter, [], copies=[copy], warn=said.append)
    assert any(f.key == "weather" for f in fields.fields) is not edited
    assert [m.split(":")[0].split(" ")[0] for m in said] == (["W_PROFILE_COPY_EDITED", "profile"] if edited else [])


def test_a_copy_says_when_its_profile_has_moved_on_and_is_used_all_the_same():
    book = blocks(COPY)
    [copy] = profile_copies(book.blocks)

    def now(name):
        return profile_from((INPUT / name).read_text("utf-8"), NOTES, "network")

    same, warnings = with_copy(now("field-notes.profile.databook.md"), copy)
    assert (same.copy, warnings, list(same.prefixes)) == ("current", [], ["field"])
    later, warnings = with_copy(now("field-notes-1.1.profile.databook.md"), copy)
    assert (later.copy, later.version) == ("behind", "1.0.0")
    assert re.match(r"W_PROFILE_COPY_BEHIND: .* \(1\.0\.0, now 1\.1\.0\)", warnings[0])
    gone, warnings = with_copy(Profile(NOTES, problem="no network"), copy)
    assert (gone.copy, gone.problem, warnings) == ("unchecked", "", [])
    # Without the profile, nothing says which prefixes it registers.
    assert unregistered_prefixes(book.blocks, [gone]) == []


def test_all_the_shapes_shown_for_a_header_are_one_valid_turtle_text(capfdbinary):
    assert main(["profile", str(INPUT / COPY), "--offline-profiles"]) == 0
    quads = list(ox.parse(capfdbinary.readouterr().out, ox.RdfFormat.TURTLE))
    assert {"weather", "graph.triple_count"} <= {getattr(q.object, "value", None) for q in quads}
    assert main(["profile", str(INPUT / COPY), "--offline-profiles", "-f", "json"]) == 0
    found = json.loads(capfdbinary.readouterr().out)
    origins = ["core", "https://w3id.org/holon/databook#", NOTES, "#header-shapes"]
    assert [s["origin"] for s in found["sources"]] == origins
    assert len([f for f in found["fields"] if f["origin"] == "core"]) == len(core_fields().fields)
    assert all(f["description"] and f["predicate"] for f in found["fields"])


def test_including_a_copy_and_updating_it_changes_nothing_else_in_the_file(tmp_path, monkeypatch, capsys):
    monkeypatch.chdir(tmp_path)
    for path in [*INPUT.glob("heron*"), *INPUT.glob("field-notes*")]:
        shutil.copy(path, tmp_path)
    book = tmp_path / "heron.databook.md"
    before = book.read_bytes().replace(b"\n", b"\r\n")
    book.write_bytes(before)

    def run(option, version, *more):
        return main(["profile", book.name, option, "--profile-file", f"field-notes{version}.profile.databook.md", *more])

    assert run("--include", "") == 0
    included = book.read_bytes()
    assert included.startswith(before) and not re.search(rb"[^\r]\n", included)
    assert run("--update", "-1.1", "--no-check") == 0
    updated = book.read_bytes()
    assert updated.startswith(before) and b"version=1.1.0" in updated and b"field:observer" in updated
    assert not profile_copies(blocks(book).blocks)[0].edited
    capsys.readouterr()
    assert run("--update", "-1.1") == 0
    assert "is up to date, version 1.1.0" in capsys.readouterr().err
    assert main(["profile", NOTES, "--update"]) == 2
    assert "never written to its address" in capsys.readouterr().err


def test_an_update_is_refused_when_the_header_fails_the_new_shapes_and_passed_the_old_ones(monkeypatch, capfd):
    pytest.importorskip("pyshacl")
    monkeypatch.chdir(INPUT)
    words = ["profile", COPY, "--update", "--dry-run", "--profile-file", "field-notes-1.1.profile.databook.md"]
    assert main(words) == 1
    said = capfd.readouterr()
    assert said.out == (INPUT / COPY).read_text("utf-8")
    assert re.search(r"W_PROFILE_HEADER_FAILS: .* nothing was changed", said.err)
    assert "\n  https://example.org/field#observer: " in said.err
    assert main([*words, "--force"]) == 0
    assert "version=1.1.0" in capfd.readouterr().out


def test_the_lines_that_change_are_shown_in_order():
    assert changed_lines("a\nb\nc\nd", "a\nc\nx\nd\ne") == ["- b", "+ x", "+ e"]
    assert changed_lines("a", "a") == []
    assert changed_lines("a\nb", "c") == ["- a", "- b", "+ c"]
