import pytest

from . import helpers


@pytest.fixture(autouse=True, scope="session")
def _home(tmp_path_factory):
    helpers.HOME = tmp_path_factory.mktemp("home")


@pytest.fixture
def scratch(tmp_path):
    """A folder with a space in its name, as in issue #6."""
    folder = tmp_path / "databook test"
    folder.mkdir()
    return folder
