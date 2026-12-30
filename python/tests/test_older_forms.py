"""Backwards compatibility: nothing that release 1.5.0 reads may read differently."""

import hashlib
import json

import pytest

from databook import parse
from databook.blocks import read_blocks
from databook.commands.migrate import current_form, reading
from databook.document import DataBookParseError

from .helpers import CONFORMANCE, FENCE, ROOT, databook

RECORDED = json.loads((CONFORMANCE / "read-by-1.5.0.json").read_text("utf-8"))


def summary(text):
    book = read_blocks(text)
    return {
        "id": book.frontmatter.get("id"),
        "frontmatter_keys": len(book.frontmatter),
        "blocks": [
            {
                "id": b.id, "label": b.label, "role": b.role, "display_only": b.display_only,
                "meta": {k: v for k, v in sorted(b.all_meta.items()) if k != "id"},
                "directives": b.directives, "lines": b.line_count,
                "sha256": hashlib.sha256(b.payload.encode()).hexdigest()[:16],
            }
            for b in book.blocks
        ],
    }  # fmt: skip


@pytest.mark.parametrize("name", RECORDED)
def test_reads_as_1_5_0_did(name):
    raw = (ROOT / name).read_bytes().decode("utf-8")
    assert summary(raw) == RECORDED[name]
    migrated = current_form(raw, name)
    assert reading(migrated) == reading(raw)
    assert read_blocks(migrated).older_forms == []
    assert current_form(migrated, name) == migrated


@pytest.mark.parametrize("name", RECORDED)
def test_the_strict_model_reads_every_block_too(name):
    raw = (ROOT / name).read_bytes().decode("utf-8")
    try:
        book = parse(raw)
    except DataBookParseError as exc:
        # The model says what is wrong with these, where 1.5.0 said nothing.
        assert exc.code in ("duplicate-id", "unterminated-fence")
        return
    ids = {b.id: b.source for b in book.blocks if b.id}
    for block in read_blocks(raw).blocks:
        if block.id and not block.quoted:
            assert ids[block.id] == block.split()[1]


def test_both_older_forms_are_among_the_files():
    forms = {f for name in RECORDED for f in read_blocks((ROOT / name).read_text("utf-8")).older_forms}
    assert forms == {"annotations-inside-fence", "script-frontmatter"}


OLD = (
    '<script language="application/yaml">\n---\nid: https://example.org/old\n---\n</script>\n\n'
    f"{FENCE}turtle\n<!-- databook:id: a -->\n<a:s> <a:p> 1 .\n{FENCE}\n"
)


def test_an_older_file_is_mentioned_once_and_not_under_quiet(scratch):
    (scratch / "old.databook.md").write_text(OLD)
    for args in (["extract", "--list"], ["to-rdf"], ["query", "-Q", "q.rq"]):
        (scratch / "q.rq").write_text("ASK {}")
        name, *rest = args
        loud = databook(name, "old.databook.md", *rest, cwd=scratch)
        assert loud.code == 0, loud.stderr
        assert loud.stderr.count("W_OLDER_FORM: old.databook.md has") == 1
        assert loud.stdout == databook(name, "old.databook.md", *rest, "-q", cwd=scratch).stdout
        assert "W_OLDER_FORM" not in databook(name, "old.databook.md", *rest, "-q", cwd=scratch).stderr


def test_migrate(scratch):
    current = OLD.replace('<script language="application/yaml">\n', "").replace("</script>\n", "")
    current = current.replace(f"{FENCE}turtle\n<!-- databook:id: a -->\n", f"<!-- databook:id: a -->\n{FENCE}turtle\n")
    odd = "\n\nProse  with   its own spacing.\n\n\n* a\n"
    (scratch / "old.databook.md").write_bytes((OLD + odd).replace("\n", "\r\n").encode())
    (scratch / "new.databook.md").write_text(current)
    check = databook("migrate", "--check", "old.databook.md", "new.databook.md", cwd=scratch)
    assert (check.code, check.stdout) == (1, "old.databook.md\n")

    done = databook("migrate", "old.databook.md", "new.databook.md", cwd=scratch)
    assert done.code == 0 and "rewritten: old.databook.md" in done.stderr and "new" not in done.stderr
    assert (scratch / "old.databook.md").read_bytes() == (current + odd).replace("\n", "\r\n").encode()
    assert databook("migrate", "--check", "old.databook.md", "new.databook.md", cwd=scratch).code == 0


def test_migrate_goes_on_after_a_file_it_cannot_read(scratch):
    (scratch / "plain.md").write_text("# No header\n")
    (scratch / "old.databook.md").write_text(OLD)
    done = databook("migrate", "plain.md", "old.databook.md", cwd=scratch)
    assert done.code == 1 and "plain.md: not a DataBook" in done.stderr
    assert (scratch / "old.databook.md").read_text().startswith("---\n")


def test_format(scratch):
    source = f"---\nid: https://example.org/x\n---\n# T\n<!-- databook:label: L -->\n<!-- databook:id: a -->\n{FENCE}turtle\n{FENCE}\n"
    (scratch / "x.md").write_text(source)
    assert databook("format", "--check", "x.md", cwd=scratch).stdout == "x.md\n"
    shown = databook("format", "--dry-run", "x.md", cwd=scratch).stdout
    assert (scratch / "x.md").read_text() == source
    assert databook("format", "x.md", cwd=scratch).code == 0
    assert (scratch / "x.md").read_text() == shown == parse(source).render()
    assert databook("format", "--check", "x.md", cwd=scratch).code == 0

    (scratch / "bad.md").write_text(f"---\nid: x\n---\n{FENCE}turtle\n")
    bad = databook("format", "bad.md", cwd=scratch)
    assert bad.code == 1 and "bad.md: unterminated-fence:" in bad.stderr
    assert databook("format", "x.md", "bad.md", "-o", "y.md", cwd=scratch).code == 2
