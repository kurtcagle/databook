"""Every case in conformance/commands/cases.json, run on the real command line."""

import json
import shutil

import pytest
from rdflib import Graph
from rdflib.compare import isomorphic

from .helpers import CONFORMANCE, databook

CASES = json.loads((CONFORMANCE / "commands/cases.json").read_text("utf-8"))
INPUT = CONFORMANCE / "commands/input"


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_case(case, scratch):
    folder = scratch / "input"
    shutil.copytree(INPUT, folder)
    result = databook(*case["args"], cwd=folder)
    assert result.code == case["exit"], result.stderr
    if case.get("compare") == "graph":
        answer, expected = (Graph().parse(data=t, format="turtle") for t in (result.stdout, case["stdout"]))
        assert isomorphic(answer, expected)
    else:
        assert result.stdout == case["stdout"]
    if "stderr" in case:
        said = [line for line in result.stderr.split("\n") if not line.startswith("warn: W_OLDER_FORM")]
        assert "\n".join(said) == case["stderr"]
    before = {p.name: p.read_bytes().decode() for p in INPUT.iterdir()}
    after = {p.name: p.read_bytes().decode() for p in folder.iterdir()}
    assert after == before | case.get("files", {})
