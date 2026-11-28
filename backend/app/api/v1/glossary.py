"""Endpoint do glossário bilíngue da NFL para iniciantes e fãs."""

from functools import lru_cache
import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Query

from app.schemas.nfl import GlossaryEntry, GlossaryResponse

DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data"

router = APIRouter(prefix="/glossary", tags=["Glossary"])


@lru_cache
def _load_glossary_raw() -> list[dict[str, Any]]:
    path = DATA_DIR / "glossary.json"
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


@router.get("", response_model=GlossaryResponse)
async def get_glossary(
    lang: str = Query(default="pt-BR"),
    category: str | None = Query(default=None),
    q: str | None = Query(default=None),
) -> GlossaryResponse:
    locale_key = "pt" if lang.lower().startswith("pt") else "en"
    query = q.strip().lower() if q else ""

    items: list[GlossaryEntry] = []
    for raw in _load_glossary_raw():
        if category and category != "all" and raw.get("category") != category:
            continue
        loc = raw.get(locale_key) or raw.get("pt") or {}
        term = str(loc.get("term") or raw.get("term") or "")
        definition = str(loc.get("definition") or "")
        example = str(loc.get("example") or "")

        if query and not (
            query in term.lower()
            or query in definition.lower()
            or query in example.lower()
        ):
            continue

        items.append(
            GlossaryEntry(
                id=str(raw["id"]),
                term=term,
                category=str(raw["category"]),
                definition=definition,
                example=example,
            )
        )

    return GlossaryResponse(items=items)
