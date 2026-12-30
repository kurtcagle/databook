#!/usr/bin/env python3
"""Write the expected answers in documents/ from HolonBridge's DataBook reader.

    python3 conformance/build_expected.py PATH/TO/holon-bridge-python [--check]

HolonBridge's holonbridge/databook_rdf.py is the reference. For each
NAME.databook.md this writes NAME.json (what the document holds),
NAME.canonical.md (its canonical form) and NAME.nt (its RDF description).

HolonBridge does not read the two older forms in full yet. A document in one of
them has NAME.current.databook.md beside it, the same document written by hand
in the current form, and the answers are taken from that.

Needs rdflib and PyYAML, as HolonBridge does. --check writes nothing and fails
if an answer has changed.
"""
import importlib.util
import json
import sys
from pathlib import Path

DOCUMENTS = Path(__file__).parent / "documents"
RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
ERRORS = {"unterminated code fence": "unterminated-fence", "duplicate databook:id": "duplicate-id",
          "frontmatter is not valid YAML": "bad-frontmatter"}


def load_reader(bridge: Path):
    # By path, because importing the holonbridge package starts the server's imports.
    spec = importlib.util.spec_from_file_location("databook_rdf", bridge / "holonbridge" / "databook_rdf.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def n_triples(graph) -> str:
    """Sorted N-Triples, with the list cells named _:c0, _:c1 … in list order."""
    triples = [tuple(t) for t in graph]
    rest = {str(s): o for s, p, o in triples if str(p) == RDF + "rest"}
    cell = next(o for _, p, o in triples if str(p).endswith("doc#sequence"))
    names = {}
    while str(cell) in rest:
        names[str(cell)] = f"_:c{len(names)}"
        cell = rest[str(cell)]

    def term(value) -> str:
        if str(value) in names:
            return names[str(value)]
        if type(value).__name__ == "Literal":
            escapes = {"\\": "\\\\", '"': '\\"', "\n": "\\n", "\r": "\\r", "\t": "\\t"}
            text = "".join(escapes.get(ch, ch) for ch in str(value))
            return f'"{text}"' + (f"^^<{value.datatype}>" if value.datatype else "")
        return f"<{value}>"

    return "\n".join(sorted(f"{term(s)} {term(p)} {term(o)} ." for s, p, o in triples)) + "\n"


def answers(reader, name: str) -> dict[str, str]:
    current = DOCUMENTS / f"{name}.current.databook.md"
    source = current if current.exists() else DOCUMENTS / f"{name}.databook.md"
    text = source.read_bytes().decode("utf-8")
    try:
        book = reader.parse(text)
    except reader.DataBookParseError as exc:
        code = next(code for words, code in ERRORS.items() if words in str(exc))
        return {".json": dump({"error": code})}
    rdf = reader.to_rdf(text)
    segments = []
    for segment, iri in zip(book.segments, reader.segment_iris(book, rdf.doc_iri)):
        if isinstance(segment, reader.ProseSegment):
            segments.append({"iri": str(iri), "prose": segment.text})
        else:
            segments.append({"iri": str(iri), "info": segment.info, "language": segment.lang, "id": segment.id,
                             "meta": segment.meta, "directives": segment.directives, "source": segment.source})
    canonical = book.render()
    assert reader.parse(canonical).render() == canonical, name
    return {".json": dump({"document": rdf.doc_iri, "frontmatter": book.frontmatter_raw, "segments": segments}),
            ".canonical.md": canonical, ".nt": n_triples(rdf.graph)}


def dump(value) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2) + "\n"


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--check"]
    if len(args) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    check = "--check" in sys.argv
    reader = load_reader(Path(args[0]))
    changed = 0
    for path in sorted(DOCUMENTS.glob("*.databook.md")):
        name = path.name.removesuffix(".databook.md")
        if name.endswith(".current"):
            continue
        for suffix, text in answers(reader, name).items():
            target = DOCUMENTS / f"{name}{suffix}"
            data = text.encode("utf-8")
            if target.exists() and target.read_bytes() == data:
                continue
            changed += 1
            print(f"{'changed' if check else 'wrote'}: {target.name}")
            if not check:
                target.write_bytes(data)
    return 1 if check and changed else 0


if __name__ == "__main__":
    sys.exit(main())
