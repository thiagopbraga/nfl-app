import pytest

from app.services.espn_client import reset_upstream_state


@pytest.fixture(autouse=True)
def _reset_espn_upstream_state() -> None:
    """Garante que o cache stale e o cooldown da ESPN não vazem entre testes."""
    reset_upstream_state()
    yield
    reset_upstream_state()
