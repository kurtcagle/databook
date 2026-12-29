"""Every case in conformance/commands/cases.json, run on the real command line."""

import json
import shutil

import pytest

from .helpers import CONFORMANCE, databook

CASES = json.loads((CONFORMANCE / "commands/cases.json").read_text("utf-8"))
INPUT = CONFORMANCE / "commands/input"


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_case(case, scratch):
    folder = scratch / "input"
    shutil.copytree(INPUT, folder)
    result = databook(*case["args"], cwd=folder)
    assert result.code == case["exit"], result.stderr
    assert result.stdout == case["stdout"]
    if "stderr" in case:
        said = [line for line in result.stderr.split("\n") if not line.startswith("warn: W_OLDER_FORM")]
        assert "\n".join(said) == case["stderr"]
    before = {p.name for p in INPUT.iterdir()}
    written = {p.name: p.read_bytes().decode() for p in folder.iterdir() if p.name not in before}
    assert written == case.get("files", {})
    for path in INPUT.iterdir():
        assert (folder / path.name).read_bytes() == path.read_bytes(), f"{path.name} was changed"
