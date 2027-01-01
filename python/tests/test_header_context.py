"""What a header's own ``@context`` adds to the triples that shapes give. The Node.js
tests have the same in ``js/test/header.test.mjs``."""

import json
import re

import pyoxigraph as ox
import pytest

from databook.header import core_fields
from databook.header_context import header_context

from .helpers import CONFORMANCE, FENCE, TTL, databook
from .store import Triplestore

CASES = json.loads((CONFORMANCE / "commands/contexts.json").read_text("utf-8"))
HEADER = "https://w3id.org/databook/header#"
X = "https://example.org/x"


def plain_lines(text):
    """Blank nodes are named anew in each run, and no case depends on which is which."""
    return sorted(re.sub(r"_:\w+", "_:b", line) for line in text.strip().split("\n") if line)


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_what_a_context_adds(case):
    header = case["header"]
    found = header_context(header, header["id"])
    assert plain_lines(found.triples) == plain_lines(case["triples"])
    assert found.warnings == case["warnings"]
    assert found.left(core_fields().describe(header, header["id"])[1]) == case["left"]


def test_push_keeps_both_what_the_shapes_and_what_the_context_say(scratch):
    (scratch / "x.databook.md").write_text(
        '---\n"@context":\n  ex: https://example.org/ns#\n  id: "@id"\n  confidence: ex:confidence\n'
        f"id: {X}\ntype: databook\ntitle: T\nconfidence: LOW\nprocess:\n  transformer: Script\n---\n\n"
        f"{FENCE}turtle\n{TTL}\n{FENCE}\n"
    )
    with Triplestore() as store:
        result = databook("push", "x.databook.md", "-e", store.endpoint, cwd=scratch)
        meta = store.store.quads_for_pattern(None, None, None, ox.NamedNode(f"{X}#meta"))
        said = {q.predicate.value: q.object.value for q in meta}
    assert result.code == 0 and "warn" not in result.stderr, result.stderr
    assert said["https://example.org/ns#confidence"] == "LOW"
    assert said[f"{HEADER}title"] == "T" and said[f"{HEADER}transformer"] == "Script"


def test_a_shape_of_the_databooks_own_comes_before_the_context():
    shape = (
        "@prefix sh: <http://www.w3.org/ns/shacl#> . "
        f"[] a sh:NodeShape ; sh:targetClass <{HEADER}DataBookHeader> ; "
        'sh:property [ sh:path <https://example.org/ns#mood> ; sh:codeIdentifier "mood" ] .'
    )
    header = {"@context": {"mood": "https://example.org/ns#mood"}, "id": X, "mood": "calm"}
    assert header_context(header, X, core_fields().extend(shape)[0]).triples == ""
    assert header_context(header, X).triples != ""
