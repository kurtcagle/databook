"""YAML as the Node.js CLI reads and writes it, so that the two agree.

Reading follows the JSON schema of YAML 1.2: only null, true, false and numbers
are typed, and a date stays the text that was written. Writing follows the layout
of js-yaml 4: which strings are quoted, folded or written as a block.

The layout rules are those of js-yaml, (c) 2011-2015 Vitaly Puzrin, MIT licence.
"""

from __future__ import annotations

import math
import re

import yaml

YamlError = yaml.YAMLError

# --- Reading -------------------------------------------------------------------


class _JsonSchemaLoader(yaml.SafeLoader):
    yaml_implicit_resolvers: dict = {}


_INT = r"[-+]?(?:0b[01_]+|0x[0-9a-fA-F_]+|0o[0-7_]+|[0-9][0-9_]*)"
_FLOAT = (
    r"(?:[-+]?(?:[0-9][0-9_]*)(?:\.[0-9_]*)?(?:[eE][-+]?[0-9]+)?|\.[0-9_]+(?:[eE][-+]?[0-9]+)?"
    r"|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))"
)
for _tag, _pattern, _first in (
    ("null", r"(?:~|null|Null|NULL|)$", ["~", "n", "N", ""]),
    ("bool", r"(?:true|True|TRUE|false|False|FALSE)$", list("tTfF")),
    ("int", rf"{_INT}(?<!_)$", list("-+0123456789")),
    ("float", rf"{_FLOAT}(?<!_)$", list("-+0123456789.")),
):
    _JsonSchemaLoader.add_implicit_resolver(f"tag:yaml.org,2002:{_tag}", re.compile(_pattern), _first)


def number(value: float) -> int | float:
    """A whole float as an int, since JavaScript has one kind of number."""
    return int(value) if math.isfinite(value) and value == int(value) else value


def _int(loader, node) -> int:
    text = node.value.replace("_", "")
    sign = -1 if text.startswith("-") else 1
    digits = text.lstrip("+-")
    base = {"0b": 2, "0x": 16, "0o": 8}.get(digits[:2], 10)
    return sign * int(digits[2:] if base != 10 else digits, base)


def _float(loader, node) -> int | float:
    text = node.value.replace("_", "").lower()
    if text.endswith((".inf", ".nan")):
        return float(text.replace(".", ""))
    return number(float(text))


_JsonSchemaLoader.add_constructor("tag:yaml.org,2002:int", _int)
_JsonSchemaLoader.add_constructor("tag:yaml.org,2002:float", _float)


def load_json_schema(text: str):
    # js-yaml ends the text with a line break, which a trailing ">" or "|" scalar keeps.
    return yaml.load(text if text.endswith("\n") else text + "\n", Loader=_JsonSchemaLoader)


# --- Writing -------------------------------------------------------------------

_LOOKS_TYPED = re.compile(
    r"""(?:~|null|Null|NULL|true|True|TRUE|false|False|FALSE|<<
    |[-+]?(?:0b[01_]+|0x[0-9a-fA-F_]+|0o[0-7_]+|[0-9][0-9_]*)
    |[-+]?[0-9][0-9_]*(?:\.[0-9_]*)?(?:[eE][-+]?[0-9]+)?|\.[0-9_]+(?:[eE][-+]?[0-9]+)?
    |[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN)
    |[0-9]{4}-[0-9]{2}-[0-9]{2}
    |[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}(?:[Tt]|[ \t]+)[0-9]{1,2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]*)?
     (?:[ \t]*(?:Z|[-+][0-9][0-9]?(?::[0-9][0-9])?))?
    |y|Y|yes|Yes|YES|on|On|ON|n|N|no|No|NO|off|Off|OFF
    |[-+]?[0-9_]+(?::[0-9_]+)+(?:\.[0-9_]*)?)\Z""",
    re.VERBOSE,
)
_ESCAPES = {
    0: "\\0", 7: "\\a", 8: "\\b", 9: "\\t", 10: "\\n", 11: "\\v", 12: "\\f", 13: "\\r", 27: "\\e",
    34: '\\"', 92: "\\\\", 0x85: "\\N", 0xA0: "\\_", 0x2028: "\\L", 0x2029: "\\P",
}  # fmt: skip


def dump(value, *, width: int = 80, quote: str = "'") -> str:
    return _node(value, 0, width, quote, compact=True) + "\n"


def _node(value, level: int, width: int, quote: str, *, compact: bool, key: bool = False) -> str:
    if value is None:
        return "null"
    if value is True or value is False:
        return "true" if value else "false"
    if isinstance(value, float) and not math.isfinite(value):
        return ".nan" if value != value else ".inf" if value > 0 else "-.inf"
    if isinstance(value, (int, float)):
        text = js_str(value)
        return re.sub(r"^(-?\d+)e", r"\1.e", text) if isinstance(value, float) else text
    pad = "\n" + "  " * level
    if isinstance(value, dict):
        if not value:
            return "{}"
        pairs = []
        for k, v in value.items():
            head = _node(js_str(k), level + 1, width, quote, compact=True, key=True)
            body = _node(v, level + 1, width, quote, compact=False)
            pairs.append(f"{head}:{'' if body.startswith(chr(10)) else ' '}{body}")
        text = pad.join(pairs)
        return text if compact else pad + text
    if isinstance(value, (list, tuple)):
        if not value:
            return "[]"
        text = pad.join("- " + _node(v, level + 1, width, quote, compact=True) for v in value)
        return text if compact else pad + text
    return _scalar(str(value), level, width, quote, key)


def _scalar(text: str, level: int, width: int, quote: str, key: bool) -> str:
    if text == "":
        return quote * 2
    indent = 2 * max(1, level)
    limit = max(min(width, 40), width - indent)
    if any(not _printable(c) for c in text if key or c != "\n"):
        return _double(text)
    lines = text.split("\n")
    # js-yaml counts UTF-16 units, so a character outside the BMP counts twice.
    long = not key and any(_units(line) > limit and not line.startswith(" ") for line in lines)
    if len(lines) == 1 and not long:
        if _plain(text) and not _LOOKS_TYPED.match(text):
            return text
        return _double(text) if quote == '"' else "'" + text.replace("'", "''") + "'"
    body = _fold(text, limit) if long else text
    pad = " " * indent
    body = "\n".join(pad + line if line else line for line in body.split("\n")).removesuffix("\n")
    hint = "2" if re.match(r"\n* ", text) else ""
    chomp = "-" if not text.endswith("\n") else "+" if text.endswith("\n\n") or text == "\n" else ""
    return f"{'>' if long else '|'}{hint}{chomp}\n{body}"


def _units(text: str) -> int:
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


def _printable(char: str) -> bool:
    c = ord(char)
    return (
        0x20 <= c <= 0x7E
        or (0xA1 <= c <= 0xD7FF and c not in (0x2028, 0x2029))
        or (0xE000 <= c <= 0xFFFD and c != 0xFEFF)
        or c >= 0x10000
    )


def _plain(text: str) -> bool:
    if text[0] in " \t-?:,[]{}#&*!|=>'\"%@`" or text[-1] in " \t:":
        return False
    # "# " needs quoting only after a space, and ":" only before one.
    return not re.search(r"[ \t]#|:[ \t]", text)


def _double(text: str) -> str:
    def escape(char: str) -> str:
        c = ord(char)
        if c in _ESCAPES:
            return _ESCAPES[c]
        if _printable(char):
            return char
        return f"\\x{c:02X}" if c <= 0xFF else f"\\u{c:04X}"

    return '"' + "".join(map(escape, text)) + '"'


def _fold(text: str, width: int) -> str:
    first, *rest = re.split(r"(\n+)", text)
    out = _fold_line(first, width)
    indented = text[0] in "\n "
    for gap, line in zip(rest[::2], rest[1::2]):
        more = line.startswith(" ")
        out += gap + ("\n" if not indented and not more and line else "") + _fold_line(line, width)
        indented = more
    return out


def _fold_line(line: str, width: int) -> str:
    if not line or line[0] == " ":
        return line
    out: list[str] = []
    start = last = 0
    for m in re.finditer(r" [^ ]", line):
        at = m.start()
        if at - start > width:
            end = last if last > start else at
            out.append(line[start:end])
            start = end + 1
        last = at
    if len(line) - start > width and last > start:
        out += [line[start:last], line[last + 1 :]]
    else:
        out.append(line[start:])
    return "\n".join(out)


def js_str(value) -> str:
    """The text JavaScript makes of a value: ``true``, ``null``, ``1`` for 1.0."""
    if value is True or value is False:
        return "true" if value else "false"
    if value is None:
        return "null"
    if isinstance(value, float):
        value = number(value)
        if isinstance(value, float):
            text = repr(value)
            return re.sub(r"e([-+])0*(\d)", r"e\1\2", text)
    if isinstance(value, (list, tuple)):
        return ",".join("" if v is None else js_str(v) for v in value)
    return str(value)
