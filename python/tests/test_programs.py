"""How Jena is found and started, what happens when it fails without saying so, and what
a command says of its result. The Node.js tests have the same in
``js/test/programs.test.mjs``."""

import json
import os

import pytest

from databook import shapes
from databook.blocks import read_blocks
from databook.convert import block_label, rdf_version
from databook.graphs import pushed_line

from .helpers import CONFORMANCE, FENCE, TTL, databook
from .store import Triplestore

NEWER = '@prefix ex: <https://example.org/> .\nex:a ex:p "b" ~ ex:r {| ex:q 1 |} .'
X = "https://example.org/x"


def cases(name):
    found = json.loads((CONFORMANCE / f"commands/{name}.json").read_text("utf-8"))
    return pytest.mark.parametrize("case", found, ids=lambda c: c["name"])


def document(*blocks):
    parts = (f"<!-- databook:id: {id} -->\n{FENCE}turtle\n{text}\n{FENCE}\n" for id, text in blocks)
    return f"---\nid: {X}\n---\n\n" + "\n".join(parts)


@cases("labels")
def test_labels(case):
    label, content = case["label"], case["content"]
    assert {"label": block_label(label, content), "rdf_version": rdf_version(label, content)} == case["expect"]


@cases("pushed")
def test_what_push_says(case):
    assert pushed_line(case["address"], case["graphs"], case["updates"], case["header"]) == case["line"]


def test_push_says_what_it_sent_unless_it_is_told_not_to(scratch):
    (scratch / "x.databook.md").write_text(document(("a", TTL)))
    with Triplestore() as store:
        said = [
            databook("push", "x.databook.md", "-e", store.endpoint, *more, cwd=scratch)
            for more in ([], ["-q"], ["-v"], ["--dry-run"])
        ]
        line = f"pushed to {store.url('/ds/data')}: 1 block in {X}#a, the header in {X}#meta\n"
    assert (said[0].code, said[0].stdout, said[0].stderr) == (0, "", line)
    assert said[1].stderr == ""
    assert all(r.code == 0 and "pushed to" not in r.stderr for r in said[1:])


def test_push_that_sends_only_some_blocks_says_what_arrived(scratch):
    (scratch / "x.databook.md").write_text(document(("a", TTL), ("b", TTL)))
    with Triplestore(lambda r: 400 if r.path.endswith("%23b") else None) as store:
        result = databook("push", "x.databook.md", "-e", store.endpoint, "--no-meta", cwd=scratch)
    assert result.code == 1
    assert f": 1 block in {X}#a\n" in result.stderr


def test_pull_labels_turtle_in_rdf_12(scratch):
    (scratch / "x.databook.md").write_text(document(("new", NEWER), ("old", TTL)))
    with Triplestore() as store:

        def read(*args):
            result = databook(*args, "-e", store.endpoint, cwd=scratch)
            assert result.code == 0, result.stderr
            return read_blocks(result.stdout) if result.stdout else None

        def seen(*args):
            book = read(*args)
            return [b.label for b in book.blocks], str(book.frontmatter.get("graph", {}).get("rdf_version"))

        read("push", "x.databook.md")
        assert seen("pull", "x.databook.md", "-g", f"{X}#new") == (["turtle12"], "1.2")
        assert seen("pull", "x.databook.md", "-g", f"{X}#old") == (["turtle"], "1.1")
        recovered = read("pull", "--databook-id", X, "-o", "-")
        assert [(b.id, b.label) for b in recovered.blocks] == [("new", "turtle12"), ("old", "turtle")]
        placed = read("pull", "x.databook.md", "-g", f"{X}#new", "--replace-block", "old", "-o", "-")
        assert [b.label for b in placed.blocks] == ["turtle", "turtle12"]


# --- Jena ------------------------------------------------------------------------------


def test_where_jenas_shacl_is(tmp_path, monkeypatch):
    for folder, name in (("bin", "shacl"), ("bat", "shacl.bat")):
        (tmp_path / folder).mkdir()
        (tmp_path / folder / name).write_text("")
        (tmp_path / folder / name).chmod(0o755)
    monkeypatch.setenv("PATH", "")
    monkeypatch.setenv("JENA_HOME", str(tmp_path))
    assert shapes.jena_shacl(windows=False) == str(tmp_path / "bin" / "shacl")
    assert shapes.jena_shacl(windows=True) == str(tmp_path / "bat" / "shacl.bat")
    monkeypatch.delenv("JENA_HOME")
    assert shapes.jena_shacl(windows=True) is None


def test_jena_is_told_where_it_is(tmp_path, monkeypatch):
    for name in ("JENA_HOME", "JENAROOT"):
        monkeypatch.delenv(name, raising=False)
    engine = str(tmp_path / "bat" / "shacl.bat")
    assert "JENA_HOME" not in shapes._jena_environment(engine), "it has no Jena beside it"
    (tmp_path / "lib").mkdir()
    assert shapes._jena_environment(engine)["JENA_HOME"] == str(tmp_path)
    monkeypatch.setenv("JENA_HOME", "other")
    assert shapes._jena_environment(engine)["JENA_HOME"] == "other"


@pytest.mark.skipif(os.name == "nt", reason="the stand-in is a shell script")
@pytest.mark.parametrize("said", ["JENA_HOME not set", TTL])
def test_validate_does_not_take_an_error_for_a_report(scratch, said):
    (scratch / "x.databook.md").write_text(document(("a", TTL)))
    (scratch / "shapes.ttl").write_text(TTL)
    tool = scratch / "shacl"
    tool.write_text(f"#!/bin/sh\ncat <<'EOF'\n{said}\nEOF\n")
    tool.chmod(0o755)
    env = {"PATH": f"{scratch}{os.pathsep}{os.environ['PATH']}"}
    result = databook("validate", "x.databook.md", "--shapes", "shapes.ttl", cwd=scratch, env=env)
    assert (result.code, result.stdout) == (3, "")
    assert "did not write a report" in result.stderr and "CONFORMS" not in result.stderr
