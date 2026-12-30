"""The command line, built from ``contract/commands.yaml``.

The contract lists every command with its arguments, options, defaults and exit
codes, for this CLI and the Node.js one. Nothing here repeats it, so the two
cannot drift apart. Parsing follows the conventions of the Node.js CLI: options
and arguments in any order, ``--name=value``, ``-ovalue``, ``-qv``, ``--no-x``, and
``--`` to end the options. A command line that does not parse exits with 1.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from functools import cached_property, lru_cache

import yaml

from . import data


class CommandLineError(Exception):
    pass


class HelpRequested(Exception):
    def __init__(self, command: Command):
        super().__init__(command.name)
        self.command = command


@dataclass
class Option:
    flags: str
    description: str
    repeatable: bool = False
    required: bool = False
    default: object = None

    @cached_property
    def names(self) -> list[str]:
        return [part.split()[0] for part in self.flags.split(", ")]

    @property
    def long(self) -> str:
        return self.names[-1]

    @property
    def takes_value(self) -> bool:
        return "<" in self.flags

    @property
    def negative(self) -> bool:
        return self.long.startswith("--no-")

    @property
    def attribute(self) -> str:
        name = self.long.removeprefix("--no-").removeprefix("--").replace("-", "_")
        return f"{name}_" if name == "from" else name


@dataclass
class Command:
    name: str
    summary: str
    group: str
    arguments: list[str] = field(default_factory=list)
    options: list[Option] = field(default_factory=list)
    exit_codes: dict[int, str] = field(default_factory=dict)
    old_name: str | None = None

    @property
    def synopsis(self) -> str:
        return " ".join(["databook", self.name, "[options]", *self.arguments])

    def parse(self, words: list[str]) -> tuple[list, dict]:
        """The arguments, one for each in the synopsis, and the options by attribute name."""
        by_name = {name: option for option in self.options for name in option.names}
        values: dict = {}
        for option in self.options:
            if option.repeatable:
                values[option.attribute] = []
            elif option.negative:
                if option.long.replace("--no-", "--") not in by_name:
                    values[option.attribute] = True
            elif option.default is not None:
                values[option.attribute] = option.default

        given: list[str] = []
        unknown: str | None = None
        rest = list(words)

        def take(option: Option, value: str | None = None) -> None:
            if option.takes_value:
                if value is None:
                    if not rest:
                        raise CommandLineError(f"option '{option.flags}' argument missing")
                    value = rest.pop(0)
                if option.repeatable:
                    values[option.attribute].append(value)
                else:
                    values[option.attribute] = value
            else:
                values[option.attribute] = not option.negative
            seen.add(option.flags)

        seen: set[str] = set()
        while rest:
            word = rest.pop(0)
            if word == "--":
                given += rest
                break
            if word in ("-h", "--help") and word not in by_name:
                raise HelpRequested(self)
            if word in by_name:
                take(by_name[word])
            elif re.match(r"-[^-].", word) and word[:2] in by_name:
                option = by_name[word[:2]]
                if option.takes_value:
                    take(option, word[2:])
                else:
                    take(option)
                    rest.insert(0, f"-{word[2:]}")
            elif word.startswith("--") and "=" in word and word.split("=")[0] in by_name:
                name, value = word.split("=", 1)
                if not by_name[name].takes_value:
                    raise CommandLineError(f"option '{name}' takes no value")
                take(by_name[name], value)
            elif word.startswith("-") and word != "-":
                unknown = unknown or word
            else:
                given.append(word)

        for option in self.options:
            if option.required and option.flags not in seen:
                raise CommandLineError(f"required option '{option.flags}' not specified")
        if unknown:
            raise CommandLineError(f"unknown option '{unknown}'")

        arguments: list = []
        for spec in self.arguments:
            if "..." in spec:
                found: object = given[len(arguments) :]
            else:
                found = given[len(arguments)] if len(given) > len(arguments) else None
            if not found and found != "" and spec.startswith("<"):
                raise CommandLineError(f"missing required argument '{spec.strip('<>.')}'")
            arguments.append(found)
        return arguments, values

    def help(self, general_codes: dict[int, str]) -> str:
        def table(rows: list[tuple[str, str]]) -> list[str]:
            width = max(len(left) for left, _ in rows)
            return [f"  {left:<{width}}  {right}".rstrip() for left, right in rows]

        rows = []
        for o in self.options:
            said = "default:" in o.description or "(default" in o.description
            notes = [
                *(["required"] if o.required and "required" not in o.description else []),
                *(["repeatable"] if o.repeatable and "repeatable" not in o.description else []),
                *([f"default: {o.default}"] if o.default not in (None, True) and not said else []),
            ]
            rows.append((o.flags, _plain(o.description) + (f" ({', '.join(notes)})" if notes else "")))
        rows.append(("-h, --help", "Show this help"))
        codes = {**general_codes, **self.exit_codes}
        old = [f"The old name, {self.old_name}, still works.", ""] if self.old_name else []
        return "\n".join(
            [
                f"Usage: {self.synopsis}", "", _plain(self.summary), "", *old,
                "Options:", *table(rows), "",
                "Exit codes:", *table([(str(c), _plain(t)) for c, t in sorted(codes.items())]), "",
            ]
        )  # fmt: skip


def _plain(markdown: str) -> str:
    return markdown.replace("`", "")


@dataclass
class Contract:
    version: str
    commands: dict[str, Command]
    groups: dict[str, str]
    exit_codes: dict[int, str]

    def find(self, name: str) -> Command | None:
        return self.commands.get(name) or next((c for c in self.commands.values() if c.old_name == name), None)

    def help(self) -> str:
        lines = ["Usage: databook <command> [options]", "", "Read, write, convert, query and store DataBooks.", ""]
        width = max(map(len, self.commands))
        for group, title in self.groups.items():
            found = [c for c in self.commands.values() if c.group == group]
            if found:
                lines += [f"{title}:", *(f"  {c.name:<{width}}  {_plain(c.summary)}" for c in found), ""]
        return "\n".join([*lines, "databook <command> --help shows the options of one command.", ""])


@lru_cache
def load() -> Contract:
    """The commands that this CLI has: those that list ``python``, under their new names."""
    raw = yaml.safe_load(data.path("commands.yaml").read_text("utf-8"))
    renamed = {old: entry["to"] for old, entry in raw["renamed"].items()}
    commands = {}
    for name, entry in {**raw["commands"], **raw["planned"]}.items():
        if "python" not in entry["clis"]:
            continue
        new = renamed.get(name, name)
        commands[new] = Command(
            new,
            entry["summary"],
            entry["group"],
            entry.get("arguments", []),
            [Option(**o) for o in entry.get("options", [])],
            entry.get("exit_codes", {}),
            name if new != name else None,
        )
    return Contract(raw["contract"], commands, raw["groups"], raw["exit_codes"])
