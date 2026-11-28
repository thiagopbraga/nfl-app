"""Gerador de arquivos de calendário RFC 5545 (.ics) para times e jogos."""

from datetime import datetime, timedelta, timezone

from icalendar import Calendar, Event

from app.schemas.nfl import GameCard, TeamDetailResponse

GAME_DURATION = timedelta(hours=3, minutes=15)


def _parse_utc(date_str: str) -> datetime | None:
    if not date_str:
        return None
    try:
        return datetime.fromisoformat(date_str.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return None


def generate_team_schedule_ics(detail: TeamDetailResponse, lang: str = "pt-BR") -> bytes:
    """Gera arquivo .ics com todos os jogos da temporada de uma franquia."""
    is_pt = lang.lower().startswith("pt")
    cal = Calendar()
    cal.add("prodid", "-//Gridiron Hub//NFL Schedule//PT-BR")
    cal.add("version", "2.0")
    cal.add("x-wr-calname", f"{detail.team.name} — NFL")

    now_utc = datetime.now(timezone.utc)
    for item in detail.schedule:
        dt_start = _parse_utc(item.date_utc)
        if dt_start is None:
            continue

        event = Event()
        event.add("uid", f"gridiron-hub-{item.game_id}-{detail.team.abbr}@gridironhub.local")
        event.add("dtstamp", now_utc)
        event.add("dtstart", dt_start)
        event.add("dtend", dt_start + GAME_DURATION)

        if item.is_home:
            summary = f"{item.opponent_abbr} @ {detail.team.abbr} ({detail.team.short_name})"
        else:
            summary = f"{detail.team.abbr} @ {item.opponent_abbr} ({item.opponent_name})"

        week_prefix = f"Semana {item.week}" if is_pt else f"Week {item.week}"
        event.add("summary", f"NFL {week_prefix}: {summary}")

        if item.is_home:
            event.add("location", detail.team.stadium)

        desc_parts = [
            f"{detail.team.name} vs {item.opponent_name}",
            f"Status: {item.status_detail}",
        ]
        if item.result and item.team_score is not None and item.opponent_score is not None:
            desc_parts.append(f"Placar: {item.team_score} - {item.opponent_score} ({item.result})")
        event.add("description", " | ".join(desc_parts))
        cal.add_component(event)

    return cal.to_ical()


def generate_single_game_ics(game: GameCard, lang: str = "pt-BR") -> bytes:
    """Gera arquivo .ics para uma única partida da NFL."""
    is_pt = lang.lower().startswith("pt")
    cal = Calendar()
    cal.add("prodid", "-//Gridiron Hub//NFL Game//PT-BR")
    cal.add("version", "2.0")

    dt_start = _parse_utc(game.date_utc) or datetime.now(timezone.utc)
    event = Event()
    event.add("uid", f"gridiron-hub-game-{game.id}@gridironhub.local")
    event.add("dtstamp", datetime.now(timezone.utc))
    event.add("dtstart", dt_start)
    event.add("dtend", dt_start + GAME_DURATION)

    week_label = f"Semana {game.week}" if is_pt else f"Week {game.week}"
    event.add("summary", f"NFL {week_label}: {game.away.team_abbr} @ {game.home.team_abbr}")
    if game.venue:
        loc = f"{game.venue}, {game.city}" if game.city else game.venue
        event.add("location", loc)

    broadcast_names = ", ".join(b.name for b in game.broadcasts)
    desc = f"{game.away.team_name} @ {game.home.team_name}"
    if broadcast_names:
        prefix = "Onde assistir" if is_pt else "Where to watch"
        desc += f" | {prefix}: {broadcast_names}"
    event.add("description", desc)

    cal.add_component(event)
    return cal.to_ical()
