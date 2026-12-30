"""Put the files that the repository shares with the Node.js CLI into the package.

They are kept once, in ``contract/``, ``schema/`` and ``web/``, and a build copies them in. A
build from a source distribution finds them already there.
"""

from pathlib import Path

from hatchling.builders.hooks.plugin.interface import BuildHookInterface

SHARED = {
    "contract/commands.yaml": "commands.yaml",
    "schema/holon-databook-header.shacl.ttl": "schema/holon-databook-header.shacl.ttl",
    "schema/databook-document.shacl.ttl": "schema/databook-document.shacl.ttl",
    "schema/profiles": "schema/profiles",
    "web": "web",
}


class SharedFiles(BuildHookInterface):
    def initialize(self, version: str, build_data: dict) -> None:
        root = Path(self.root)
        repository = root.parent
        if not (repository / "contract/commands.yaml").exists():
            if not (root / "src/databook/data/commands.yaml").exists():
                raise FileNotFoundError("contract/commands.yaml is not here: build from the repository")
            return
        if version == "editable":
            return  # read from the repository, so that they are never out of date
        inside = "src/databook/data" if self.target_name == "sdist" else "databook/data"
        for source, target in SHARED.items():
            build_data["force_include"][str(repository / source)] = f"{inside}/{target}"
        if self.target_name == "sdist":
            build_data["force_include"][str(repository / "LICENSE")] = "LICENSE"
        else:
            name = f"{self.metadata.name}-{self.metadata.version}"
            build_data["force_include"][str(repository / "LICENSE")] = f"{name}.dist-info/licenses/LICENSE"
