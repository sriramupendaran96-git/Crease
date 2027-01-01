import argparse
import io
import json
import os
import sys
import zipfile
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

import requests
from dotenv import load_dotenv

load_dotenv()

CRICSHEET_BASE = "https://cricsheet.org/downloads"

# High-value default league set (keeps Supabase free tier fast and well under 500 MB)
DEFAULT_LEAGUES = [
    "ipl",
    "t20s",
    "odis",
    "tests",
    "bbl",
    "wpl",
    "psl",
    "cpl",
    "sat",
    "ilt",
    "hnd",
    "sma",
]


def init_supabase():
    from supabase import create_client

    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_KEY")
    if not url or not key:
        print("Missing SUPABASE_URL or SUPABASE_KEY in .env.", file=sys.stderr)
        sys.exit(1)
    return create_client(url, key)


def format_overs(legal_balls: int) -> float:
    return float(f"{legal_balls // 6}.{legal_balls % 6}")


def classify_phase(over_num: int, match_type: str | None) -> str:
    """Bucket an over index (0-based) into tactical cricket phases."""
    mtype = (match_type or "").upper()
    if mtype in ("T20", "IT20"):
        if over_num < 6:
            return "powerplay"
        if over_num < 15:
            return "middle"
        return "death"
    if mtype in ("ODI", "ODM"):
        if over_num < 10:
            return "powerplay"
        if over_num < 40:
            return "middle"
        return "death"
    # Test / multi-day matches use session-style buckets
    if over_num < 25:
        return "powerplay"
    if over_num < 65:
        return "middle"
    return "death"


def parse_match_json(match_id: str, league: str, payload: dict) -> tuple[dict, list[dict]]:
    """Parse one Cricsheet JSON match into compact analytics rows + full scorecards."""
    info = payload.get("info") or {}
    teams = info.get("teams") or []
    team_1 = teams[0] if len(teams) > 0 else "Team 1"
    team_2 = teams[1] if len(teams) > 1 else "Team 2"
    match_type = (info.get("match_type") or "").upper()
    dates = info.get("dates") or []
    match_date = dates[0] if dates else None

    outcome = info.get("outcome") or {}
    winner = outcome.get("winner")
    by = outcome.get("by") or {}
    if winner and by.get("runs"):
        result_text = f"{winner} won by {by['runs']} runs"
    elif winner and by.get("wickets"):
        result_text = f"{winner} won by {by['wickets']} wickets"
    elif winner:
        result_text = f"{winner} won"
    else:
        result_text = outcome.get("result") or "No result"

    toss = info.get("toss") or {}
    event = info.get("event") or {}

    innings_summary: list[dict] = []
    phase_pacing: list[dict] = []
    over_progression: list[dict] = []
    scorecards: list[dict] = []
    player_rows: list[dict] = []

    for inn_idx, inn in enumerate(payload.get("innings") or [], start=1):
        batting_team = inn.get("team") or team_1
        bowling_team = team_2 if batting_team == team_1 else team_1

        total_runs = 0
        total_wkts = 0
        total_legal_balls = 0
        extras_total = 0

        # Track per-batter & per-bowler stats for this innings
        bat_stats: dict[str, dict] = {}
        bowl_stats: dict[str, dict] = {}
        phase_stats: dict[str, dict] = {
            "powerplay": {"runs": 0, "wickets": 0, "balls": 0, "dots": 0, "fours": 0, "sixes": 0},
            "middle": {"runs": 0, "wickets": 0, "balls": 0, "dots": 0, "fours": 0, "sixes": 0},
            "death": {"runs": 0, "wickets": 0, "balls": 0, "dots": 0, "fours": 0, "sixes": 0},
        }
        over_points: list[dict] = []

        def ensure_batter(name: str) -> dict:
            if name not in bat_stats:
                bat_stats[name] = {
                    "name": name,
                    "runs": 0,
                    "balls": 0,
                    "fours": 0,
                    "sixes": 0,
                    "dots": 0,
                    "dismissal": "not out",
                    "dismissal_kind": None,
                    "pp_runs": 0,
                    "pp_balls": 0,
                    "mid_runs": 0,
                    "mid_balls": 0,
                    "death_runs": 0,
                    "death_balls": 0,
                }
            return bat_stats[name]

        def ensure_bowler(name: str) -> dict:
            if name not in bowl_stats:
                bowl_stats[name] = {
                    "name": name,
                    "balls": 0,
                    "maidens": 0,
                    "runs": 0,
                    "wickets": 0,
                    "dots": 0,
                    "wides": 0,
                    "noballs": 0,
                }
            return bowl_stats[name]

        for over_obj in inn.get("overs") or []:
            over_num = int(over_obj.get("over") or 0)
            phase = classify_phase(over_num, match_type)
            over_runs_by_bowler: dict[str, int] = defaultdict(int)
            over_legal_by_bowler: dict[str, int] = defaultdict(int)

            for dlv in over_obj.get("deliveries") or []:
                batter = dlv.get("batter") or "Unknown Batter"
                bowler = dlv.get("bowler") or "Unknown Bowler"
                runs_obj = dlv.get("runs") or {}
                extras = dlv.get("extras") or {}

                bat_r = int(runs_obj.get("batter") or 0)
                ext_r = int(runs_obj.get("extras") or 0)
                tot_r = int(runs_obj.get("total") or 0)

                wides = int(extras.get("wides") or 0)
                noballs = int(extras.get("noballs") or 0)
                byes = int(extras.get("byes") or 0)
                legbyes = int(extras.get("legbyes") or 0)
                penalty = int(extras.get("penalty") or 0)

                is_legal_for_team = (wides == 0 and noballs == 0)
                is_ball_faced = (wides == 0)
                is_non_boundary = bool(runs_obj.get("non_boundary"))
                bowler_conceded = tot_r - byes - legbyes - penalty

                total_runs += tot_r
                extras_total += ext_r
                if is_legal_for_team:
                    total_legal_balls += 1
                    phase_stats[phase]["balls"] += 1

                phase_stats[phase]["runs"] += tot_r
                if tot_r == 0 and is_legal_for_team:
                    phase_stats[phase]["dots"] += 1
                if not is_non_boundary and bat_r == 4:
                    phase_stats[phase]["fours"] += 1
                if not is_non_boundary and bat_r == 6:
                    phase_stats[phase]["sixes"] += 1

                b = ensure_batter(batter)
                b["runs"] += bat_r
                if is_ball_faced:
                    b["balls"] += 1
                    if phase == "powerplay":
                        b["pp_balls"] += 1
                    elif phase == "middle":
                        b["mid_balls"] += 1
                    else:
                        b["death_balls"] += 1
                if phase == "powerplay":
                    b["pp_runs"] += bat_r
                elif phase == "middle":
                    b["mid_runs"] += bat_r
                else:
                    b["death_runs"] += bat_r
                if not is_non_boundary and bat_r == 4:
                    b["fours"] += 1
                if not is_non_boundary and bat_r == 6:
                    b["sixes"] += 1
                if bat_r == 0 and is_ball_faced:
                    b["dots"] += 1

                bw = ensure_bowler(bowler)
                bw["runs"] += bowler_conceded
                over_runs_by_bowler[bowler] += bowler_conceded
                if wides:
                    bw["wides"] += wides
                if noballs:
                    bw["noballs"] += noballs
                if is_legal_for_team:
                    bw["balls"] += 1
                    over_legal_by_bowler[bowler] += 1
                    if bowler_conceded == 0:
                        bw["dots"] += 1

                for w in dlv.get("wickets") or []:
                    out_player = w.get("player_out") or batter
                    kind = (w.get("kind") or "out").strip().lower()
                    if kind not in ("retired hurt", "retired not out"):
                        total_wkts += 1
                        phase_stats[phase]["wickets"] += 1
                    fielders = [f.get("name") for f in (w.get("fielders") or []) if f.get("name")]
                    ob = ensure_batter(out_player)
                    ob["dismissal_kind"] = kind
                    if kind == "caught" and fielders:
                        ob["dismissal"] = f"c {fielders[0]} b {bowler}"
                    elif kind == "bowled":
                        ob["dismissal"] = f"b {bowler}"
                    elif kind == "lbw":
                        ob["dismissal"] = f"lbw b {bowler}"
                    elif kind == "run out":
                        ob["dismissal"] = f"run out ({', '.join(fielders)})" if fielders else "run out"
                    elif kind == "stumped" and fielders:
                        ob["dismissal"] = f"st {fielders[0]} b {bowler}"
                    else:
                        ob["dismissal"] = kind
                    if kind not in (
                        "run out",
                        "retired hurt",
                        "retired not out",
                        "retired out",
                        "obstructing the field",
                        "timed out",
                        "handled the ball",
                    ):
                        bw["wickets"] += 1

            for bname, lballs in over_legal_by_bowler.items():
                if lballs >= 6 and over_runs_by_bowler[bname] == 0:
                    bowl_stats[bname]["maidens"] += 1

            over_points.append({"over": over_num + 1, "runs": total_runs, "wickets": total_wkts})

        overs_float = format_overs(total_legal_balls)
        rr = round(total_runs / (total_legal_balls / 6), 2) if total_legal_balls > 0 else 0.0
        innings_summary.append(
            {
                "inning": inn_idx,
                "team": batting_team,
                "runs": total_runs,
                "wickets": total_wkts,
                "overs": overs_float,
                "extras": extras_total,
                "run_rate": rr,
            }
        )

        # Compact phase summary for innings pacing analysis
        phase_out = {}
        for pname, ps in phase_stats.items():
            ov = ps["balls"] / 6 if ps["balls"] > 0 else 0
            phase_out[pname] = {
                **ps,
                "run_rate": round(ps["runs"] / ov, 2) if ov > 0 else 0.0,
            }
        phase_pacing.append({"inning": inn_idx, "team": batting_team, "phases": phase_out})
        over_progression.append({"inning": inn_idx, "team": batting_team, "overs": over_points})

        scorecards.append(
            {
                "inning": inn_idx,
                "title": f"{batting_team} Innings",
                "score": total_runs,
                "wickets": total_wkts,
                "overs": overs_float,
                "batting": [
                    {
                        "name": b["name"],
                        "dismissal": b["dismissal"],
                        "runs": b["runs"],
                        "balls": b["balls"],
                        "fours": b["fours"],
                        "sixes": b["sixes"],
                        "sr": round((b["runs"] / b["balls"]) * 100, 2) if b["balls"] > 0 else 0.0,
                    }
                    for b in bat_stats.values()
                ],
                "bowling": [
                    {
                        "name": bw["name"],
                        "overs": format_overs(bw["balls"]),
                        "maidens": bw["maidens"],
                        "runs": bw["runs"],
                        "wickets": bw["wickets"],
                        "wides": bw["wides"],
                        "noballs": bw["noballs"],
                        "economy": round(bw["runs"] / (bw["balls"] / 6), 2) if bw["balls"] > 0 else 0.0,
                    }
                    for bw in bowl_stats.values()
                ],
            }
        )

        # Emit compact per-player-per-match rows (batting + bowling merged cleanly by player)
        for p_name, b in bat_stats.items():
            player_rows.append(
                {
                    "id": f"{match_id}:{inn_idx}:{batting_team}:{p_name}",
                    "match_id": match_id,
                    "league": league,
                    "match_type": match_type,
                    "match_date": match_date,
                    "venue": info.get("venue"),
                    "inning_number": inn_idx,
                    "player": p_name,
                    "team": batting_team,
                    "opponent": bowling_team,
                    "bat_runs": b["runs"],
                    "bat_balls": b["balls"],
                    "fours": b["fours"],
                    "sixes": b["sixes"],
                    "bat_dots": b["dots"],
                    "dismissal_kind": b["dismissal_kind"],
                    "pp_runs": b["pp_runs"],
                    "pp_balls": b["pp_balls"],
                    "mid_runs": b["mid_runs"],
                    "mid_balls": b["mid_balls"],
                    "death_runs": b["death_runs"],
                    "death_balls": b["death_balls"],
                    "bowl_balls": 0,
                    "bowl_maidens": 0,
                    "bowl_runs": 0,
                    "bowl_wickets": 0,
                    "bowl_dots": 0,
                    "bowl_wides": 0,
                    "bowl_noballs": 0,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            )
        for p_name, bw in bowl_stats.items():
            player_rows.append(
                {
                    "id": f"{match_id}:{inn_idx}:{bowling_team}:{p_name}",
                    "match_id": match_id,
                    "league": league,
                    "match_type": match_type,
                    "match_date": match_date,
                    "venue": info.get("venue"),
                    "inning_number": inn_idx,
                    "player": p_name,
                    "team": bowling_team,
                    "opponent": batting_team,
                    "bat_runs": 0,
                    "bat_balls": 0,
                    "fours": 0,
                    "sixes": 0,
                    "bat_dots": 0,
                    "dismissal_kind": None,
                    "pp_runs": 0,
                    "pp_balls": 0,
                    "mid_runs": 0,
                    "mid_balls": 0,
                    "death_runs": 0,
                    "death_balls": 0,
                    "bowl_balls": bw["balls"],
                    "bowl_maidens": bw["maidens"],
                    "bowl_runs": bw["runs"],
                    "bowl_wickets": bw["wickets"],
                    "bowl_dots": bw["dots"],
                    "bowl_wides": bw["wides"],
                    "bowl_noballs": bw["noballs"],
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
            )

    match_row = {
        "match_id": match_id,
        "league": league,
        "match_type": match_type,
        "gender": info.get("gender"),
        "season": str(info.get("season")) if info.get("season") is not None else None,
        "event_name": event.get("name"),
        "match_date": match_date,
        "venue": info.get("venue"),
        "city": info.get("city"),
        "team_1": team_1,
        "team_2": team_2,
        "toss_winner": toss.get("winner"),
        "toss_decision": toss.get("decision"),
        "winner": winner,
        "result_text": result_text,
        "overs_limit": info.get("overs"),
        "innings_summary": innings_summary,
        "phase_pacing": phase_pacing,
        "over_progression": over_progression,
        "scorecard": scorecards,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    return match_row, player_rows


def fetch_existing_match_ids(supabase, league: str) -> set[str]:
    existing: set[str] = set()
    offset = 0
    while True:
        res = (
            supabase.table("cricsheet_matches")
            .select("match_id")
            .eq("league", league)
            .range(offset, offset + 999)
            .execute()
        )
        rows = res.data or []
        for r in rows:
            mid = r.get("match_id")
            if mid:
                existing.add(mid)
        if len(rows) < 1000:
            break
        offset += 1000
    return existing


def load_league_zip(
    league: str,
    limit: int,
    since_date: date | None,
    teams_filter: set[str] | None = None,
    skip_ids: set[str] | None = None,
) -> tuple[list[dict], list[dict]]:
    url = f"{CRICSHEET_BASE}/{league}_json.zip"
    resp = requests.get(url, timeout=90)
    resp.raise_for_status()

    matches_out: list[dict] = []
    players_out: list[dict] = []
    seen_match_ids: set[str] = set()
    seen_player_ids: set[str] = set()
    skipped_existing = 0

    with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
        json_names = [n for n in zf.namelist() if n.endswith(".json")]
        # Sort newest first by numeric match ID (higher ID = newer on Cricsheet)
        json_names.sort(key=lambda n: int(os.path.splitext(os.path.basename(n))[0]) if os.path.splitext(os.path.basename(n))[0].isdigit() else 0, reverse=True)

        for name in json_names:
            if limit > 0 and len(matches_out) >= limit:
                break
            match_id = f"{league}:{os.path.splitext(os.path.basename(name))[0]}"
            if match_id in seen_match_ids:
                continue
            if skip_ids and match_id in skip_ids:
                skipped_existing += 1
                continue
            raw = json.loads(zf.read(name).decode("utf-8"))
            info = raw.get("info") or {}
            if teams_filter:
                match_teams = {str(t).strip().lower() for t in (info.get("teams") or [])}
                if not (match_teams & teams_filter):
                    continue
            dates = info.get("dates") or []
            if since_date and dates:
                try:
                    if date.fromisoformat(dates[0]) < since_date:
                        continue
                except ValueError:
                    pass
            m_row, p_rows = parse_match_json(match_id, league, raw)
            seen_match_ids.add(match_id)
            matches_out.append(m_row)
            for pr in p_rows:
                if pr["id"] not in seen_player_ids:
                    seen_player_ids.add(pr["id"])
                    players_out.append(pr)

    if skipped_existing:
        print(f"[{league}] Skipped {skipped_existing} already-indexed match(es) (deduplicated).")
    return matches_out, players_out


def batch_upsert(supabase, table: str, rows: list[dict], chunk_size: int = 200) -> None:
    for i in range(0, len(rows), chunk_size):
        supabase.table(table).upsert(rows[i : i + chunk_size]).execute()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Download Cricsheet JSON zips and load analytics-ready data into Supabase."
    )
    parser.add_argument(
        "--leagues",
        default=",".join(DEFAULT_LEAGUES),
        help="Comma-separated Cricsheet league codes (e.g., ipl,t20s,bbl,odis,tests).",
    )
    parser.add_argument(
        "--limit-per-league",
        type=int,
        default=25,
        help="Max newest matches to import per league (0 = all matches; watch Supabase 500 MB free limit).",
    )
    parser.add_argument(
        "--since-days",
        type=int,
        default=0,
        help="Only import matches played within the last N days (0 = no date cutoff).",
    )
    parser.add_argument(
        "--team",
        default="",
        help="Optional comma-separated exact team filter (e.g., --team India or --team 'India,Australia').",
    )
    parser.add_argument(
        "--skip-existing",
        action="store_true",
        help="Skip matches already present in cricsheet_matches (deduplicated incremental backfill).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Download and parse matches without writing to Supabase.",
    )
    args = parser.parse_args()

    leagues = [lg.strip().lower() for lg in args.leagues.split(",") if lg.strip()]
    teams_filter = (
        {t.strip().lower() for t in args.team.split(",") if t.strip()}
        if args.team.strip()
        else None
    )
    since_date = (
        (datetime.now(timezone.utc).date() - timedelta(days=args.since_days))
        if args.since_days > 0
        else None
    )

    client = None if args.dry_run else init_supabase()
    all_matches: list[dict] = []
    all_players: list[dict] = []

    for lg in leagues:
        try:
            skip_ids = fetch_existing_match_ids(client, lg) if (args.skip_existing and client) else None
            m_rows, p_rows = load_league_zip(
                lg,
                args.limit_per_league,
                since_date,
                teams_filter=teams_filter,
                skip_ids=skip_ids,
            )
            print(f"[{lg}] Parsed {len(m_rows)} new match(es), {len(p_rows)} player-inning row(s).")
            all_matches.extend(m_rows)
            all_players.extend(p_rows)
        except Exception as exc:
            print(f"[{lg}] Warning: {exc}", file=sys.stderr)

    # Global deduplication across the run
    dedup_matches = {m["match_id"]: m for m in all_matches}
    dedup_players = {p["id"]: p for p in all_players}
    all_matches = list(dedup_matches.values())
    all_players = list(dedup_players.values())
    print(f"Total unique parsed: {len(all_matches)} matches, {len(all_players)} player-inning rows.")

    if args.dry_run:
        for m in all_matches[:5]:
            phases = ""
            if m["phase_pacing"]:
                p0 = m["phase_pacing"][0]["phases"]
                phases = f" | PP RR {p0['powerplay']['run_rate']} • Mid RR {p0['middle']['run_rate']} • Death RR {p0['death']['run_rate']}"
            print(
                f"- [{m['league']}] {m['match_date']} | {m['team_1']} vs {m['team_2']} "
                f"| {m['result_text']}{phases}"
            )
        return

    batch_upsert(client, "cricsheet_matches", all_matches, chunk_size=50)
    batch_upsert(client, "cricsheet_player_innings", all_players, chunk_size=250)
    print("Upserted Cricsheet historical analytics into Supabase cleanly.")


if __name__ == "__main__":
    main()
