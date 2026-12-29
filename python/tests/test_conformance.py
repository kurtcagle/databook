"""The shared test set in conformance/, read by this implementation."""

import json

import pyoxigraph as ox
import pytest

from databook import DataBookParseError, document_iri, from_rdf, parse, segment_iris, to_rdf
from databook.document import ProseSegment
from databook.rdf import DataBookRdfError

from .helpers import CONFORMANCE

DOCUMENTS = CONFORMANCE / "documents"
NAMES = sorted(p.stem for p in DOCUMENTS.glob("*.json"))


def text_of(path):
    return path.read_bytes().decode("utf-8")


def quads(path):
    return list(ox.parse(path=path, format=ox.RdfFormat.N_TRIPLES))


def canonical(triples):
    data = ox.Dataset(ox.Quad(t.subject, t.predicate, t.object) for t in triples)
    data.canonicalize(ox.CanonicalizationAlgorithm.UNSTABLE)
    return set(data)


@pytest.mark.parametrize("name", NAMES)
def test_document(name):
    text = text_of(DOCUMENTS / f"{name}.databook.md")
    expected = json.loads(text_of(DOCUMENTS / f"{name}.json"))
    if "error" in expected:
        with pytest.raises(DataBookParseError) as caught:
            parse(text)
        assert caught.value.code == expected["error"]
        return

    book = parse(text)
    # An older form without an absolute id would hash differently. None has one.
    iri = document_iri(book, text)
    segments = []
    for segment, node in zip(book.segments, segment_iris(book, iri)):
        if isinstance(segment, ProseSegment):
            segments.append({"iri": node, "prose": segment.text})
        else:
            segments.append(
                {
                    "iri": node, "info": segment.info, "language": segment.lang, "id": segment.id,
                    "meta": segment.meta, "directives": segment.directives, "source": segment.source,
                }  # fmt: skip
            )
    assert {"document": iri, "frontmatter": book.frontmatter_raw, "segments": segments} == expected
    assert bool(book.older_forms) == name.startswith("older-")

    rendered = text_of(DOCUMENTS / f"{name}.canonical.md")
    assert book.render() == rendered
    assert parse(rendered).render() == rendered

    described = to_rdf(book, doc_iri=iri)
    wanted = canonical(quads(DOCUMENTS / f"{name}.nt"))
    assert canonical(described.triples) == wanted
    assert from_rdf(described.triples) == book
    for format, parser in (
        ("turtle", ox.RdfFormat.TURTLE),
        ("n-triples", ox.RdfFormat.N_TRIPLES),
        ("json-ld", ox.RdfFormat.JSON_LD),
    ):
        assert canonical(ox.parse(described.serialize(format), format=parser)) == wanted, format


@pytest.mark.parametrize("name", [n for n in NAMES if (DOCUMENTS / f"{n}.nt").exists()])
def test_document_from_its_graph(name):
    book = from_rdf(quads(DOCUMENTS / f"{name}.nt"))
    assert book.render() == text_of(DOCUMENTS / f"{name}.canonical.md")


def test_valid_graph():
    assert len(from_rdf(quads(CONFORMANCE / "graphs/valid/base.nt")).segments) == 2


@pytest.mark.parametrize("path", sorted((CONFORMANCE / "graphs/invalid").glob("*.nt")), ids=lambda p: p.stem)
def test_invalid_graph(path):
    with pytest.raises(DataBookRdfError):
        from_rdf(quads(path))


def test_the_shapes_agree():
    """schema/databook-document.shacl.ttl accepts and refuses the same graphs."""
    pyshacl = pytest.importorskip("pyshacl")
    rdflib = pytest.importorskip("rdflib")
    shapes = rdflib.Graph().parse(CONFORMANCE.parent / "schema/databook-document.shacl.ttl")
    good = [*DOCUMENTS.glob("*.nt"), *(CONFORMANCE / "graphs/valid").glob("*.nt")]
    bad = list((CONFORMANCE / "graphs/invalid").glob("*.nt"))
    assert good and bad
    for path in [*good, *bad]:
        try:
            conforms, _, report = pyshacl.validate(rdflib.Graph().parse(path, format="nt"), shacl_graph=shapes)
        except ValueError as exc:
            # pySHACL 0.40.2 finds the loop, then fails when it writes the list into its message.
            assert path.stem == "sequence-loops" and "recursive rdf:rest" in str(exc)
            continue
        assert conforms == (path in good), f"{path.name}\n{report}"
