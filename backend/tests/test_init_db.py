"""init_db deve commitar o schema antes do ALTER legado de is_admin."""

import pytest

from app.core import database


class _Conn:
    def __init__(self, log: list[str]) -> None:
        self._log = log

    async def run_sync(self, fn) -> None:
        assert getattr(fn, "__func__", None) is type(database.Base.metadata).create_all
        self._log.append("create_all")

    async def execute(self, statement) -> None:
        sql = str(statement)
        assert "ADD COLUMN is_admin" in sql
        self._log.append("alter")
        raise RuntimeError("column is_admin already exists")


class _Begin:
    def __init__(self, log: list[str]) -> None:
        self._log = log

    async def __aenter__(self) -> _Conn:
        self._log.append("begin")
        return _Conn(self._log)

    async def __aexit__(self, exc_type, exc, tb) -> bool:
        self._log.append("rollback" if exc_type else "commit")
        return False


class _Engine:
    def __init__(self) -> None:
        self.log: list[str] = []

    def begin(self) -> _Begin:
        return _Begin(self.log)


@pytest.mark.asyncio
async def test_init_db_runs_alter_outside_create_all_transaction(monkeypatch: pytest.MonkeyPatch) -> None:
    engine = _Engine()
    monkeypatch.setattr(database, "engine", engine)

    await database.init_db()

    assert engine.log == [
        "begin",
        "create_all",
        "commit",
        "begin",
        "alter",
        "rollback",
    ]
