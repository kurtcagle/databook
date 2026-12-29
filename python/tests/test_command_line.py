"""The commands are those of contract/commands.yaml, and parse as the Node.js CLI's do."""

import importlib
import inspect
import re

import pytest
import yaml

from databook import __version__, contract
from databook.cli import NO_EFFECT

from .helpers import ROOT, databook

RAW = yaml.safe_load((ROOT / "contract/commands.yaml").read_text("utf-8"))
MINE = {n: c for n, c in {**RAW["commands"], **RAW["planned"]}.items() if "python" in c["clis"]}


def test_every_command_in_the_contract_is_here():
    commands = contract.load().commands
    renamed = {old: entry["to"] for old, entry in RAW["renamed"].items()}
    assert sorted(commands) == sorted(renamed.get(n, n) for n in MINE)
    for name, entry in MINE.items():
        command = contract.load().find(name)
        module = importlib.import_module(f"databook.commands.{command.name.replace('-', '_')}")
        assert len(inspect.signature(module.run).parameters) == len(entry.get("arguments", [])) + 1, name


def test_every_option_in_the_contract_is_used():
    """An option either does something or is on the list that says it does not."""
    source = "".join(p.read_text("utf-8") for p in (ROOT / "python/src/databook").glob("*.py"))
    for command in contract.load().commands.values():
        module = (ROOT / f"python/src/databook/commands/{command.name.replace('-', '_')}.py").read_text("utf-8")
        for option in command.options:
            found = re.search(rf"options\.{option.attribute}\b", module + source)
            assert found or option.attribute in NO_EFFECT.get(command.name, ()), f"{command.name} {option.flags}"


def parse(name, *words):
    return contract.load().find(name).parse(list(words))


def test_option_forms():
    args, o = parse("head", "x", "--set=a=1", "--set", "b=2", "-qf", "yaml", "-oout.md", "--dry-run")
    assert args == ["x"]
    assert (o["set"], o["quiet"], o["format"], o["output"], o["dry_run"]) == (["a=1", "b=2"], True, "yaml", "out.md", True)
    assert parse("head", "--", "--set")[0] == ["--set"]
    assert parse("head", "-")[0] == ["-"]
    assert parse("head", "-o", "-x")[1]["output"] == "-x", "a value may start with a dash"
    assert parse("create", "a", "b")[0] == [["a", "b"]]


def test_no_options():
    assert parse("sparql")[1]["wrap"] is True
    assert parse("sparql", "--no-wrap")[1]["wrap"] is False
    assert "wrap" not in parse("fetch", "x")[1], "neither form is the default"
    assert parse("fetch", "x", "--no-cache")[1]["cache"] is False
    assert parse("create", "--no-infer")[1]["infer"] is False
    assert parse("view", "x")[1]["open"] is True


@pytest.mark.parametrize(
    ("words", "message"),
    [
        (["drop", "x"], "required option '--id <block-id>' not specified"),
        (["push"], "missing required argument 'file'"),
        (["format"], "missing required argument 'files'"),
        (["head", "x", "--output"], "option '-o, --output <file>' argument missing"),
        (["head", "x", "-z"], "unknown option '-z'"),
        (["head", "x", "--quiet=1"], "option '--quiet' takes no value"),
        (["nonsense"], "unknown command 'nonsense'"),
        (["shacl2sparql", "x"], "unknown command 'shacl2sparql'"),
    ],
)
def test_a_command_line_that_does_not_parse_exits_with_1(words, message):
    result = databook(*words)
    assert (result.code, result.stdout) == (1, "")
    assert f"error: {message}" in result.stderr


def test_help_and_version():
    assert databook("--version").stdout.strip() == __version__
    general = databook("--help")
    assert general.code == 0
    for name in contract.load().commands:
        assert re.search(rf"^  {name} ", general.stdout, re.MULTILINE), name
        shown = databook(name, "--help")
        assert shown.code == 0 and f"Usage: databook {name}" in shown.stdout
    assert "The old name, ingest, still works." in databook("help", "ingest").stdout
    assert databook().code == 1
