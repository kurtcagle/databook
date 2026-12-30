"""The ``databook`` command."""

from __future__ import annotations

import importlib
import os
import sys
import traceback

from . import __version__, contract
from .document import DataBookError
from .support import CommandError, Options, Stop, log, start_messages, warn

#: Options in the contract that no release has done anything with. A real run says so.
NO_EFFECT = {
    "create": ("registry",),
    "describe": ("shapes", "symmetric"),
    "pull": ("infer",),
    "validate": ("server", "endpoint", "auth"),
}


def main(words: list[str] | None = None) -> int:
    """Run one command line and return its exit code."""
    words = list(sys.argv[1:] if words is None else words)
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace", newline="\n")
    try:
        return _run(words)
    except Stop as stop:
        return stop.code
    except contract.CommandLineError as exc:
        log(f"error: {exc}")
        return 2
    except contract.HelpRequested as asked:
        print(asked.command.help(contract.load().exit_codes), end="")
        return 0
    except CommandError as exc:
        log(f"error: {exc}")
        return exc.code
    except BrokenPipeError:  # the reader, such as head, has had enough
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
        return 0
    except KeyboardInterrupt:
        return 130
    except (DataBookError, OSError, ValueError) as exc:
        if os.environ.get("DATABOOK_DEBUG"):
            traceback.print_exc()
        log(f"error: {exc}")
        return 1


def _run(words: list[str]) -> int:
    commands = contract.load()
    name = words.pop(0) if words else None
    if name in ("-V", "--version"):
        print(__version__)
        return 0
    if name == "help" and words:
        name, words = words[0], ["--help"]
    if name in ("-h", "--help", "help"):
        print(commands.help(), end="")
        return 0
    if name is None:
        log(commands.help())
        return 1
    command = commands.find(name)
    if command is None:
        kind = "option" if name.startswith("-") else "command"
        raise contract.CommandLineError(f"unknown {kind} '{name}'")

    arguments, values = command.parse(words)
    options = Options(values)
    start_messages(bool(options.quiet))
    if not options.quiet and not options.dry_run:
        for option in command.options:
            if option.attribute in NO_EFFECT.get(command.name, ()) and values.get(option.attribute):
                warn(f"{option.long} has no effect yet")
    module = importlib.import_module(f".commands.{command.name.replace('-', '_')}", __package__)
    module.run(*arguments, options)
    sys.stdout.flush()
    return 0
