"""The documentation: its links lead somewhere, and its examples are real."""

import re
from pathlib import Path

import pyoxigraph as ox
import pytest
import yaml
from databook import DataBookParseError, parse, to_rdf

REPO = Path(__file__).parents[2]
PAGES = [
    *REPO.glob("*.md"),
    *(REPO / "docs").glob("*.md"),
    *(REPO / "docs/commands").glob("*.md"),
    *(p for folder in ("spec", "examples", "skill", "python", "viewer", "conformance") for p in (REPO / folder).glob("*.md")),
]
# Excerpts that are not whole documents of their kind.
EXCERPTS = ("ex:MyEntity ex:hasProperty", "VALUES ?entityType")


def prose(text: str) -> str:
    """The passages, without blocks and code."""
    passages = "\n".join(s.text for s in parse(text).segments if hasattr(s, "text"))
    return re.sub(r"(?m)^ {4}.*$", "", re.sub(r"`[^`\n]*`", "", passages))


def anchors(text: str) -> set[str]:
    """The names that GitHub gives to the headings."""
    seen: dict[str, int] = {}
    out = set()
    for heading in re.findall(r"(?m)^#{1,6}\s+(.*)$", "\n".join(s.text for s in parse(text).segments if hasattr(s, "text"))):
        plain = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading).lower()
        name = re.sub(r"[^\w\s-]", "", plain).strip().replace(" ", "-")
        out.add(f"{name}-{seen[name]}" if name in seen else name)
        seen[name] = seen.get(name, 0) + 1
    return out


@pytest.mark.parametrize("page", PAGES, ids=lambda p: p.relative_to(REPO).as_posix())
def test_page(page):
    text = page.read_text("utf-8")
    dead = []
    for link in re.findall(r"\]\(([^)\s]+)\)", prose(text)):
        ours = re.match(r"https://github\.com/kurtcagle/databook/(?:blob|tree)/main/(.*)", link)
        if re.match(r"\w+:", link) and not ours:
            continue
        path, _, name = (ours[1] if ours else link).partition("#")
        target = (REPO / path if ours else page.parent / path) if path else page
        if not target.exists() or (name and target.suffix == ".md" and name not in anchors(target.read_text("utf-8"))):
            dead.append(link)
    assert dead == []
    check_blocks(text)


def check_blocks(text: str) -> None:
    for block in parse(text).blocks:
        if block.source.startswith(EXCERPTS):
            continue
        if block.lang in ("turtle", "turtle12", "shacl", "manifest", "transformer-library", "processor-registry"):
            list(ox.parse(block.source, ox.RdfFormat.TURTLE))
        elif block.lang == "sparql":
            ox.Store().query(block.source)
        elif block.lang == "yaml":
            yaml.safe_load(block.source)
        elif block.lang == "markdown" and block.source.startswith("---\n"):
            check_blocks(block.source)


def test_the_specification_shows_what_to_rdf_gives():
    blocks = parse((REPO / "spec/SPEC.md").read_text("utf-8")).blocks
    document = next(b.source for b in blocks if b.lang == "markdown" and "Who lives where" in b.source)
    shown = next(b.source for b in blocks if b.lang == "turtle" and b.source.startswith("@prefix dbk:"))
    assert to_rdf(parse(document)).serialize("turtle").strip() == shown


def test_the_reader_in_the_skill():
    skill = parse((REPO / "skill/SKILL.md").read_text("utf-8"))
    names = {}
    exec(next(b.source for b in skill.blocks if "def read_databook" in b.source), names)
    for file in [*PAGES, *(REPO / "conformance").rglob("*.md")]:
        text = file.read_bytes().decode("utf-8")
        try:
            book = parse(text)
        except DataBookParseError:
            with pytest.raises((ValueError, yaml.YAMLError)):
                names["read_databook"](text)
            continue
        header, blocks = names["read_databook"](text)
        assert (header if isinstance(header, dict) else {}) == book.frontmatter, file
        assert blocks == [
            {"id": b.id, "lang": b.lang, "meta": b.meta, "directives": b.directives, "source": b.source} for b in book.blocks
        ], file
