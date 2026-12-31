"""databook profile: show the shapes that a header has to follow and whose they are, or
keep a copy of its profiles' shapes in the DataBook.

A profile is the authority on its own shapes. A copy is a pinned one, which works without
the network: ``header.with_copy`` says when it is used. Nothing here writes to a profile's
own address."""

from __future__ import annotations

import json
import re

from .. import header
from ..blocks import document_lines, is_profile_copy, live_shapes, match_line_endings, read_blocks, replace_block
from ..contract_shapes import changed_lines, contract_of, version_of, violations_in
from ..shapes import check, jena_shacl, with_shapes
from ..support import CommandError, Stop, block_style, load_blocks, log, read_file, render_block, write_output
from ..yamlio import js_str

FORMATS = ("turtle", "json")


def run(source: str, options) -> None:
    if options.format not in FORMATS:
        raise CommandError(f"unknown format '{options.format}'. Valid formats: {', '.join(FORMATS)}")
    if options.include and options.update:
        raise CommandError("--include and --update are mutually exclusive")
    files = {}
    for name in options.profile_file:
        text = read_file(name, "profile file not found: {}")
        book = read_blocks(text)
        if book is None or not book.frontmatter.get("id"):
            raise CommandError(f"{name} is not a DataBook with an id, so it can't be a profile")
        iri = js_str(book.frontmatter["id"])
        files[iri] = header.profile_from(text, iri, "file")

    def find(iri: str) -> header.Profile:
        return files.get(iri) or header.resolve_profile(iri, bool(options.offline_profiles))

    if re.match(r"https?://", source):
        if options.include or options.update:
            option = "--include" if options.include else "--update"
            raise CommandError(f"{option} needs a DataBook file. A profile is never written to its address")
        profile = find(source)
        if profile.problem:
            raise CommandError(f"profile <{source}> could not be read ({profile.problem})", 1)
        _show(None, [profile], [], False, options)
        return
    _Run(source, find, options).run()


def _say(options, message: str) -> None:
    if not options.quiet:
        log(message)


def _show(id: str | None, profiles: list[header.Profile], own: list, core: bool, options) -> None:
    found = contract_of(profiles, own)
    for message in found.warnings:
        _say(options, f"warn: {message}")
    for p in profiles:
        if p.problem:
            _say(options, f"warn: profile <{p.iri}> could not be read ({p.problem})")
    if options.format == "json":
        output = json.dumps(found.as_json(id, core), indent=2, ensure_ascii=False) + "\n"
    else:
        output = "\n".join(s.as_turtle() for s in found.sources if not s.problem and (core or s.origin != "core"))
    write_output(options.output, output, options.encoding)
    if any(p.problem for p in profiles):
        raise Stop(1)


class _Run:
    def __init__(self, source: str, find, options):
        self.source, self.options = source, options
        self.known: dict[str, header.Profile] = {}
        self._find = find
        self.failed = False
        self.raw = read_file(source)
        self.book = load_blocks(source, self.raw)
        declared = self.book.frontmatter.get("profiles") or []
        self.declared = [js_str(iri) for iri in (declared if isinstance(declared, list) else [declared])]
        for iri in options.profile:
            if iri not in self.declared:
                raise CommandError(
                    f"profile <{iri}> is not among the profiles that {source} declares. "
                    "Add it to `profiles` in the header first"
                )
        self.chosen = [iri for iri in dict.fromkeys(self.declared) if not options.profile or iri in options.profile]
        self.copies = header.profile_copies(self.book.blocks)

    def find(self, iri: str) -> header.Profile:
        if iri not in self.known:
            self.known[iri] = self._find(iri)
        return self.known[iri]

    def copy_of(self, iri: str) -> header.ProfileCopy | None:
        return next((c for c in self.copies if c.iri == iri), None)

    def say(self, message: str) -> None:
        _say(self.options, message)

    def problem(self, message: str) -> None:
        self.say(f"warn: {message}")
        self.failed = True

    def run(self) -> None:
        options = self.options
        if not options.include and not options.update:
            self.show()
            return
        text = self.include() if options.include else self.update()
        if options.dry_run:
            write_output(None, text, options.encoding)
        elif text != self.raw or options.output:
            target = options.output or self.source
            if write_output(target, text, options.encoding):
                self.say(f"info: wrote {target}")
        if self.failed:
            raise Stop(1)

    def show(self) -> None:
        profiles = []
        for iri in self.chosen:
            profile, warnings = header.with_copy(self.find(iri), self.copy_of(iri))
            for message in warnings:
                self.say(f"warn: {message}")
            profiles.append(profile)
        own = [] if self.options.profile else [
            (b.id, b.all_meta.get("label"), b.payload) for b in self.book.blocks if live_shapes([b])
        ]  # fmt: skip
        id = self.book.frontmatter.get("id")
        core = self.options.core and not self.options.profile
        _show(None if id is None else js_str(id), profiles, own, core, self.options)

    def include(self) -> str:
        text = self.raw
        taken = {b.id for b in self.book.blocks}
        if not self.chosen:
            self.say(f"info: {self.source} declares no profiles")
        for iri in self.chosen:
            copy = self.copy_of(iri)
            if copy:
                where = f"block '{copy.id or '(unnamed)'}'"
                self.say(f"info: profile <{iri}> has a copy already, in {where}. --update brings it up to date")
                continue
            profile = self.find(iri)
            if profile.problem:
                self.problem(f"profile <{iri}> could not be read ({profile.problem}), so it was not copied")
                continue
            if not profile.shapes.strip():
                self.say(f"info: profile <{iri}> has no shapes, so there is nothing to copy")
                continue
            block_id = _free_id(iri, taken)
            taken.add(block_id)
            block = render_block(
                id=block_id,
                label="shacl",
                content=profile.shapes,
                meta={
                    "label": profile.title.replace("-->", "->"),
                    "profile": iri,
                    "sha256": header.shapes_checksum(profile.shapes),
                },
                directives={"mode": "reference", "version": _one_word(profile.version)},
            )
            lines = "\n".join(document_lines(text)).rstrip()
            text = match_line_endings(f"{lines}\n\n{block}\n", self.raw)
            self.say(f"info: block '{block_id}' has a copy of the shapes of profile <{iri}>, {version_of(profile)}")
        return text

    def update(self) -> str:
        replaced: list[tuple[header.ProfileCopy, header.Profile]] = []
        if not self.copies:
            self.say(f"info: {self.source} has no copies of profiles' shapes. --include puts them in")
        for copy in self.copies:
            if self.options.profile and copy.iri not in self.options.profile:
                continue
            profile = self._newer(copy)
            if profile:
                replaced.append((copy, profile))
        if not replaced or not self._passes({copy.iri: profile for copy, profile in replaced}):
            return self.raw

        lines = document_lines(self.raw)
        held = [b for b in self.book.blocks if is_profile_copy(b) and not b.quoted]
        # From the last to the first, so that the line numbers stay right.
        for copy, profile in reversed(replaced):
            block = held[self.copies.index(copy)]
            lines = replace_block(
                lines,
                block,
                style=block_style(),
                content=profile.shapes,
                meta={**block.all_meta, "sha256": header.shapes_checksum(profile.shapes)},
                directives={**block.directives, "version": _one_word(profile.version)},
            )
        return match_line_endings("\n".join(lines), self.raw)

    def _newer(self, copy: header.ProfileCopy) -> header.Profile | None:
        """The profile to take a copy anew from, or None when the copy stays as it is."""
        where = f"the copy of profile <{copy.iri}> in block '{copy.id or '(unnamed)'}'"
        if copy.iri not in self.declared:
            self.problem(f"{where} is left alone, because the header doesn't declare that profile")
            return None
        profile = self.find(copy.iri)
        if profile.problem:
            self.problem(f"{where} is left alone, because the profile could not be read ({profile.problem})")
            return None
        if not profile.shapes.strip():
            self.problem(
                f"{where} is left alone, because the profile has no shapes now. `databook drop` removes the block"
            )
            return None
        same = header.shapes_checksum(copy.shapes) == header.shapes_checksum(profile.shapes)
        if same and not copy.edited and copy.version == _one_word(profile.version):
            self.say(f"info: {where} is up to date, {version_of(profile)}")
            return None
        if copy.edited and not same and not self.options.force:
            self.problem(
                f"W_PROFILE_COPY_EDITED: {where} is not the text that its checksum is for, so it is left alone. "
                "--force puts the profile's own text in its place"
            )
            return None
        self.say(f"info: {where} changes, from {version_of(copy)} to {version_of(profile)}")
        for line in changed_lines(copy.shapes, profile.shapes):
            self.say(line)
        return profile

    def _passes(self, newer: dict[str, header.Profile]) -> bool:
        """Whether to take the new shapes over, by what they find wrong with the header."""
        if not self.options.check:
            return True
        try:
            wrong = self._violations(newer)
        except CommandError as exc:
            if "no SHACL engine" not in str(exc):
                raise
            self.say("warn: there is no SHACL engine here, so the header was not checked against the new shapes")
            return True
        if not wrong:
            self.say("info: the header passes with the new shapes")
            return True
        before = self._violations({})
        more = [line for line in wrong if line not in before]
        if not more:
            self.say("info: the header does not pass, but the new shapes find nothing that the old ones did not")
            return True
        stop = "" if self.options.force else ", so nothing was changed. --force takes them over all the same"
        self.say(f"warn: W_PROFILE_HEADER_FAILS: the header does not pass with the new shapes{stop}")
        for line in more:
            self.say(f"  {line}")
        self.failed = self.failed or not self.options.force
        return bool(self.options.force)

    def _violations(self, newer: dict[str, header.Profile]) -> list[str]:
        """What is wrong with the header, with these profiles' shapes in place of their copies."""
        profiles = [newer.get(iri) or header.with_copy(self.find(iri), self.copy_of(iri))[0] for iri in self.declared]
        data, shapes = with_shapes(self.book, self.source, profiles, live_shapes(self.book.blocks))
        return violations_in(check(data, shapes, "turtle", jena_shacl())[0])


def _one_word(version: str | None) -> str | None:
    return version if version and re.fullmatch(r"\S+", version) else None


def _free_id(iri: str, taken: set) -> str:
    """An id for a copy, from the end of the profile's IRI."""
    name = re.split(r"[/#:]", re.sub(r"[#/?]+$", "", iri))[-1].lower()
    name = re.sub(r"[^a-z0-9]+", "-", name).strip("-")
    free = id = f"profile-{name}" if name else "profile"
    n = 2
    while free in taken:
        free, n = f"{id}-{n}", n + 1
    return free
