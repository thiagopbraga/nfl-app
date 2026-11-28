"""Cálculo do Playoff Picture (Seeds 1-7 + In the Hunt) a partir da classificação."""

from app.schemas.nfl import (
    ConferencePlayoffPicture,
    PlayoffMatchup,
    PlayoffPictureResponse,
    PlayoffSeedEntry,
    StandingsResponse,
    StandingsTeamEntry,
)


def _to_seed_entry(
    team: StandingsTeamEntry,
    division: str,
    seed: int,
    is_division_leader: bool,
) -> PlayoffSeedEntry:
    return PlayoffSeedEntry(
        seed=seed,
        abbr=team.abbr,
        name=team.name,
        logo_url=team.logo_url,
        division=division,
        wins=team.wins,
        losses=team.losses,
        ties=team.ties,
        win_pct=team.win_pct,
        point_diff=team.point_diff,
        is_division_leader=is_division_leader,
    )


def _sort_key(item: tuple[StandingsTeamEntry, str]) -> tuple[float, int, int, str]:
    t, _ = item
    return (-t.win_pct, -t.wins, -t.point_diff, t.abbr)


def _build_conference_picture(standings: StandingsResponse, conference: str) -> ConferencePlayoffPicture:
    conf_divs = [d for d in standings.divisions if d.conference == conference]

    division_winners: list[tuple[StandingsTeamEntry, str]] = []
    remaining: list[tuple[StandingsTeamEntry, str]] = []

    for div in conf_divs:
        sorted_teams = sorted(
            div.teams,
            key=lambda t: (-t.win_pct, -t.wins, -t.point_diff, t.abbr),
        )
        if sorted_teams:
            division_winners.append((sorted_teams[0], div.division))
            for team in sorted_teams[1:]:
                remaining.append((team, div.division))

    division_winners.sort(key=_sort_key)
    remaining.sort(key=_sort_key)

    seeds: list[PlayoffSeedEntry] = []
    for idx, (team, div_name) in enumerate(division_winners[:4], start=1):
        seeds.append(_to_seed_entry(team, div_name, seed=idx, is_division_leader=True))

    for offset, (team, div_name) in enumerate(remaining[:3], start=5):
        seeds.append(_to_seed_entry(team, div_name, seed=offset, is_division_leader=False))

    in_the_hunt = [
        _to_seed_entry(team, div_name, seed=offset, is_division_leader=False)
        for offset, (team, div_name) in enumerate(remaining[3:7], start=8)
    ]

    wildcard_matchups: list[PlayoffMatchup] = []
    if len(seeds) >= 7:
        wildcard_matchups = [
            PlayoffMatchup(high_seed=seeds[1], low_seed=seeds[6]),  # 2 vs 7
            PlayoffMatchup(high_seed=seeds[2], low_seed=seeds[5]),  # 3 vs 6
            PlayoffMatchup(high_seed=seeds[3], low_seed=seeds[4]),  # 4 vs 5
        ]

    return ConferencePlayoffPicture(
        conference=conference,
        seeds=seeds,
        in_the_hunt=in_the_hunt,
        wildcard_matchups=wildcard_matchups,
    )


def build_playoff_picture(standings: StandingsResponse) -> PlayoffPictureResponse:
    """Constrói o quadro de playoffs da AFC e NFC com Seeds 1-7 e confrontos projetados."""
    return PlayoffPictureResponse(
        season=standings.season,
        afc=_build_conference_picture(standings, "AFC"),
        nfc=_build_conference_picture(standings, "NFC"),
    )
