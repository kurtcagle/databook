"""Files that ship with the package. In a copy of the repository the shared ones
are read from ``contract/`` and ``schema/``; the build copies them in here."""

from pathlib import Path

_HERE = Path(__file__).parent
_REPOSITORY = _HERE.parents[3]


def path(name: str) -> Path:
    """``commands.yaml``, ``schema/...`` or ``view.html``."""
    packaged = _HERE / name
    if packaged.exists():
        return packaged
    return _REPOSITORY / ("contract/commands.yaml" if name == "commands.yaml" else name)
