"""Header fields that a shape ties to a predicate with ``sh:codeIdentifier``, from the core
shapes, a profile or the DataBook itself. What each command prints is in
``conformance/commands/cases.json``. ``js/test/header.test.mjs`` has the same tests."""

import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pyoxigraph as ox

from databook.document import parse
from databook.header import core_fields, fields_of, header_turtle
from databook.rdf import from_rdf, to_rdf

BOOK = (Path(__file__).parents[2] / "conformance/commands/input/header.databook.md").read_text("utf-8")
HEADER = "https://w3id.org/databook/header#"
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
