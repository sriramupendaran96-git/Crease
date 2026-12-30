import argparse
import hashlib
import os
import sys
import time
from datetime import datetime, timezone

import requests
from dotenv import load_dotenv

load_dotenv()

DEFAULT_SPORTMONKS_URL = "https://cricket.sportmonks.com/api/v2.0"
DEFAULT_SPORTMONKS_INCLUDES = "localteam,visitorteam,runs,league,venue,batting,bowling,lineup"
DEFAULT_CRICKETDATA_URL = "https://api.cricapi.com/v1"


def init_supabase():
    """Initialize and return the Supabase client from environment variables."""
    from supabase import create_client

    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_KEY")

    if not url or not key:
        print(
            "Missing SUPABASE_URL or SUPABASE_KEY in .env. "
            "Copy .env.example to .env and fill in your Supabase credentials.",
            file=sys.stderr,
        )
        sys.exit(1)

    return create_client(url, key)


def stable_numeric_id(prefix: str, raw_id: str) -> int:
    """Create a deterministic JS-safe bigint ID for non-integer provider IDs."""
    digest = hashlib.sha256(f"{prefix}:{raw_id}".encode("utf-8")).hexdigest()
    return 1_000_000_000 + (int(digest[:12], 16) % 8_000_000_000_000)


def make_team_code(name: str) -> str:
    """Fallback 3-letter team code when a provider omits shortname."""
    words = [w for w in name.replace("-", " ").split() if w]
    if len(words) >= 2:
        return "".join(w[0] for w in words[:3]).upper()
    return name[:3].upper() or "TM"


# ---------------------------------------------------------------------------
# Provider 1: Sportmonks Cricket API v2.0
# ---------------------------------------------------------------------------
def fetch_sportmonks(endpoint: str, extra_params: dict | None = None) -> list[dict]:
    """Fetch a list of records from Sportmonks Cricket API v2.0."""
    base_url = os.getenv("SPORTMONKS_BASE_URL", DEFAULT_SPORTMONKS_URL).rstrip("/")
    token = os.getenv("SPORTMONKS_API_TOKEN")

    if not token:
        print(
            "Missing SPORTMONKS_API_TOKEN in .env. "
            "Move the token from 'API token.txt' into .env.",
            file=sys.stderr,
        )
        sys.exit(1)

    params = {
        "api_token": token,
        "include": DEFAULT_SPORTMONKS_INCLUDES,
    }
    if extra_params:
        params.update(extra_params)

    response = requests.get(f"{base_url}/{endpoint.lstrip('/')}", params=params, timeout=25)
    response.raise_for_status()
    return response.json().get("data", [])


def _build_sportmonks_scorecard(item: dict) -> list[dict]:
    """Build normalized innings batting & bowling scorecards from Sportmonks payload."""
    local = item.get("localteam") or {}
    visitor = item.get("visitorteam") or {}
    team_names = {
        item.get("localteam_id"): local.get("name") or local.get("code") or "Home",
        item.get("visitorteam_id"): visitor.get("name") or visitor.get("code") or "Away",
    }

    lineup = item.get("lineup") or []
    player_names = {
        p.get("id"): p.get("fullname")
        or f"{p.get('firstname') or ''} {p.get('lastname') or ''}".strip()
        or f"Player {p.get('id')}"
        for p in lineup
        if p.get("id") is not None
    }

    batting_raw = sorted(item.get("batting") or [], key=lambda b: b.get("sort") or 0)
    bowling_raw = sorted(item.get("bowling") or [], key=lambda b: b.get("sort") or 0)
    runs_raw = sorted(item.get("runs") or [], key=lambda r: r.get("inning") or 0)

    if not batting_raw and not bowling_raw:
        return []

    scoreboards = sorted(
        {
            *(b.get("scoreboard") for b in batting_raw if b.get("scoreboard")),
            *(b.get("scoreboard") for b in bowling_raw if b.get("scoreboard")),
        }
    )

    scorecards: list[dict] = []
    for idx, sb_key in enumerate(scoreboards, start=1):
        sb_bat = [b for b in batting_raw if b.get("scoreboard") == sb_key]
        sb_bowl = [b for b in bowling_raw if b.get("scoreboard") == sb_key]

        bat_team_id = sb_bat[0].get("team_id") if sb_bat else None
        run_info = next((r for r in runs_raw if r.get("inning") == idx), None)
        if not run_info and bat_team_id is not None:
            run_info = next((r for r in runs_raw if r.get("team_id") == bat_team_id), None)

        title_team = team_names.get(bat_team_id) or (
            team_names.get(run_info.get("team_id")) if run_info else None
        ) or f"Innings {idx}"

        batting_rows = []
        for b in sb_bat:
            dismissed = b.get("wicket_id") is not None or b.get("batsmanout_id") is not None
            bowler_name = player_names.get(b.get("bowling_player_id"))
            if dismissed and bowler_name:
                dismissal = f"b {bowler_name}"
            elif dismissed:
                dismissal = "out"
            elif b.get("active"):
                dismissal = "batting"
            else:
                dismissal = "not out"

            batting_rows.append(
                {
                    "name": player_names.get(b.get("player_id"), f"Player {b.get('player_id')}"),
                    "dismissal": dismissal,
                    "runs": b.get("score") or 0,
                    "balls": b.get("ball") or 0,
                    "fours": b.get("four_x") or 0,
                    "sixes": b.get("six_x") or 0,
                    "sr": round(float(b.get("rate") or 0), 2),
                }
            )

        bowling_rows = [
            {
                "name": player_names.get(bw.get("player_id"), f"Player {bw.get('player_id')}"),
                "overs": bw.get("overs") or 0,
                "maidens": bw.get("medians") or 0,
                "runs": bw.get("runs") or 0,
                "wickets": bw.get("wickets") or 0,
                "wides": bw.get("wide") or 0,
                "noballs": bw.get("noball") or 0,
                "economy": round(float(bw.get("rate") or 0), 2),
            }
            for bw in sb_bowl
        ]

        scorecards.append(
            {
                "inning": idx,
                "title": f"{title_team} Innings",
                "team_id": bat_team_id,
                "score": run_info.get("score") if run_info else None,
                "wickets": run_info.get("wickets") if run_info else None,
                "overs": run_info.get("overs") if run_info else None,
                "batting": batting_rows,
                "bowling": bowling_rows,
            }
        )

    return scorecards


def normalize_sportmonks(item: dict) -> dict:
    """Map a Sportmonks fixture/livescore object to the public.matches schema."""
    local = item.get("localteam") or {}
    visitor = item.get("visitorteam") or {}
    league = item.get("league") or {}
    venue = item.get("venue") or {}
    scorecard = _build_sportmonks_scorecard(item)

    # Keep raw_payload compact by storing normalized scorecard instead of bulky raw arrays
    compact_meta = {
        "source": "sportmonks",
        "localteam": {
            "id": local.get("id"),
            "name": local.get("name"),
            "code": local.get("code"),
            "image_path": local.get("image_path"),
        },
        "visitorteam": {
            "id": visitor.get("id"),
            "name": visitor.get("name"),
            "code": visitor.get("code"),
            "image_path": visitor.get("image_path"),
        },
        "league": {
            "id": league.get("id"),
            "name": league.get("name"),
            "code": league.get("code"),
            "image_path": league.get("image_path"),
        },
        "venue": {
            "capacity": venue.get("capacity"),
            "floodlight": venue.get("floodlight"),
        },
        "scorecard": scorecard,
    }

    return {
        "match_id": item["id"],
        "league_id": item.get("league_id"),
        "league_name": league.get("name"),
        "season_id": item.get("season_id"),
        "round": item.get("round"),
        "match_type": item.get("type"),
        "status": item.get("status"),
        "note": item.get("note"),
        "starting_at": item.get("starting_at"),
        "localteam_id": item.get("localteam_id"),
        "localteam_name": local.get("name"),
        "localteam_code": local.get("code"),
        "visitorteam_id": item.get("visitorteam_id"),
        "visitorteam_name": visitor.get("name"),
        "visitorteam_code": visitor.get("code"),
        "venue_name": venue.get("name"),
        "venue_city": venue.get("city"),
        "runs": item.get("runs") or [],
        "raw_payload": compact_meta,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


# ---------------------------------------------------------------------------
# Provider 2: CricketData.org (CricAPI) v1
# ---------------------------------------------------------------------------
def fetch_cricketdata(endpoint: str = "currentMatches") -> list[dict]:
    """Fetch matches from CricketData.org (CricAPI) v1."""
    base_url = os.getenv("CRICKETDATA_BASE_URL", DEFAULT_CRICKETDATA_URL).rstrip("/")
    api_key = os.getenv("CRICKETDATA_API_KEY")

    if not api_key:
        print(
            "Missing CRICKETDATA_API_KEY in .env. "
            "Move the key from 'Cricketdata_API_Key.txt' into .env.",
            file=sys.stderr,
        )
        sys.exit(1)

    response = requests.get(
        f"{base_url}/{endpoint.lstrip('/')}",
        params={"apikey": api_key, "offset": 0},
        timeout=20,
    )
    response.raise_for_status()
    payload = response.json()
    if payload.get("status") != "success":
        raise RuntimeError(
            f"CricketData API error: {payload.get('reason') or payload.get('status')}"
        )
    return payload.get("data", [])


def fetch_cricketdata_scorecard(match_uuid: str) -> list[dict]:
    """Fetch and normalize full batting/bowling scorecard for one CricketData match."""
    base_url = os.getenv("CRICKETDATA_BASE_URL", DEFAULT_CRICKETDATA_URL).rstrip("/")
    api_key = os.getenv("CRICKETDATA_API_KEY")
    if not api_key:
        return []

    response = requests.get(
        f"{base_url}/match_scorecard",
        params={"apikey": api_key, "id": match_uuid},
        timeout=20,
    )
    response.raise_for_status()
    payload = response.json()
    if payload.get("status") != "success":
        reason = payload.get("reason") or payload.get("status") or "unknown"
        if "hits limit" in str(reason).lower() or "rate" in str(reason).lower():
            raise RuntimeError(f"CricketData API error: {reason}")
        return []

    raw_cards = (payload.get("data") or {}).get("scorecard") or []
    scorecards: list[dict] = []
    for idx, sc in enumerate(raw_cards, start=1):
        totals = sc.get("totals") or {}
        batting_rows = [
            {
                "name": (b.get("batsman") or {}).get("name") or "Batter",
                "dismissal": b.get("dismissal-text") or b.get("dismissal") or "not out",
                "runs": b.get("r") or 0,
                "balls": b.get("b") or 0,
                "fours": b.get("4s") or 0,
                "sixes": b.get("6s") or 0,
                "sr": round(float(b.get("sr") or 0), 2),
            }
            for b in sc.get("batting") or []
        ]
        bowling_rows = [
            {
                "name": (bw.get("bowler") or {}).get("name") or "Bowler",
                "overs": bw.get("o") or 0,
                "maidens": bw.get("m") or 0,
                "runs": bw.get("r") or 0,
                "wickets": bw.get("w") or 0,
                "wides": bw.get("wd") or 0,
                "noballs": bw.get("nb") or 0,
                "economy": round(float(bw.get("eco") or 0), 2),
            }
            for bw in sc.get("bowling") or []
        ]
        scorecards.append(
            {
                "inning": idx,
                "title": sc.get("inning") or f"Innings {idx}",
                "team_id": None,
                "score": totals.get("R"),
                "wickets": totals.get("W"),
                "overs": totals.get("O"),
                "batting": batting_rows,
                "bowling": bowling_rows,
            }
        )
    return scorecards


def _match_cricketdata_team_id(inning_label: str, home_name: str, away_name: str) -> int:
    label = (inning_label or "").lower()
    home = home_name.lower()
    away = away_name.lower()
    home_pos = label.find(home) if home else -1
    away_pos = label.find(away) if away else -1
    if home_pos != -1 and (away_pos == -1 or home_pos < away_pos):
        return 1
    if away_pos != -1:
        return 2
    return 1


def normalize_cricketdata(item: dict, scorecard: list[dict] | None = None) -> dict:
    """Map a CricketData.org match object to the public.matches schema."""
    teams = item.get("teams") or []
    home_name = teams[0] if len(teams) > 0 else "Home Team"
    away_name = teams[1] if len(teams) > 1 else "Away Team"

    team_info = item.get("teamInfo") or []
    info_by_name = {(t.get("name") or "").lower(): t for t in team_info}
    home_info = info_by_name.get(home_name.lower()) or (team_info[0] if len(team_info) > 0 else {})
    away_info = info_by_name.get(away_name.lower()) or (team_info[1] if len(team_info) > 1 else {})

    home_code = home_info.get("shortname") or make_team_code(home_name)
    away_code = away_info.get("shortname") or make_team_code(away_name)

    match_started = bool(item.get("matchStarted"))
    match_ended = bool(item.get("matchEnded"))
    if match_ended:
        status = "Finished"
    elif match_started:
        status = "Live"
    else:
        status = "NS"

    venue_raw = item.get("venue") or ""
    venue_parts = [p.strip() for p in venue_raw.split(",", 1)]
    venue_name = venue_parts[0] if venue_parts else None
    venue_city = venue_parts[1] if len(venue_parts) > 1 else None

    date_str = item.get("dateTimeGMT")
    if date_str and not date_str.endswith("Z") and "+" not in date_str:
        starting_at = f"{date_str}Z"
    else:
        starting_at = date_str

    raw_name = item.get("name") or ""
    name_parts = [p.strip() for p in raw_name.split(",")]
    round_label = name_parts[1] if len(name_parts) > 1 else None
    series_label = name_parts[2] if len(name_parts) > 2 else "CricketData Feed"

    runs = []
    for idx, s in enumerate(item.get("score") or [], start=1):
        team_id = _match_cricketdata_team_id(s.get("inning", ""), home_name, away_name)
        runs.append(
            {
                "id": idx,
                "team_id": team_id,
                "inning": idx,
                "score": s.get("r"),
                "wickets": s.get("w"),
                "overs": s.get("o"),
            }
        )

    match_type = (item.get("matchType") or "t20").upper()
    return {
        "match_id": stable_numeric_id("cricketdata", item["id"]),
        "league_id": None,
        "league_name": series_label,
        "season_id": None,
        "round": round_label,
        "match_type": match_type,
        "status": status,
        "note": item.get("status"),
        "starting_at": starting_at,
        "localteam_id": 1,
        "localteam_name": home_name,
        "localteam_code": home_code,
        "visitorteam_id": 2,
        "visitorteam_name": away_name,
        "visitorteam_code": away_code,
        "venue_name": venue_name,
        "venue_city": venue_city,
        "runs": runs,
        "raw_payload": {
            "source": "cricketdata",
            "external_id": item["id"],
            "localteam": {
                "name": home_name,
                "code": home_code,
                "image_path": home_info.get("img"),
            },
            "visitorteam": {
                "name": away_name,
                "code": away_code,
                "image_path": away_info.get("img"),
            },
            "scorecard": scorecard or [],
        },
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def upsert_matches(supabase, rows: list[dict]) -> None:
    """Upsert normalized match records into Supabase while preserving saved scorecards."""
    if not rows:
        print("No match rows to upsert.")
        return

    # Prevent overwriting previously saved CricketData scorecards with []
    empty_sc_ids = [
        r["match_id"]
        for r in rows
        if not ((r.get("raw_payload") or {}).get("scorecard"))
    ]
    if empty_sc_ids:
        try:
            existing = (
                supabase.table("matches")
                .select("match_id, raw_payload")
                .in_("match_id", empty_sc_ids)
                .execute()
            )
            saved_by_id = {
                row["match_id"]: (row.get("raw_payload") or {}).get("scorecard") or []
                for row in (existing.data or [])
            }
            for r in rows:
                prev_sc = saved_by_id.get(r["match_id"])
                if prev_sc and not (r["raw_payload"].get("scorecard")):
                    r["raw_payload"]["scorecard"] = prev_sc
        except Exception as exc:
            print(f"Scorecard preserve warning: {exc}", file=sys.stderr)

    result = (
        supabase.table("matches")
        .upsert(rows, on_conflict="match_id")
        .execute()
    )
    print(f"Upserted {len(result.data)} match record(s) into Supabase.")


def _get_saved_scorecard_ids(supabase, match_ids: list[int]) -> set[int]:
    """Return match_ids that already have a non-empty scorecard saved in Supabase."""
    if not supabase or not match_ids:
        return set()
    try:
        res = (
            supabase.table("matches")
            .select("match_id, raw_payload")
            .in_("match_id", match_ids)
            .execute()
        )
        return {
            row["match_id"]
            for row in (res.data or [])
            if (row.get("raw_payload") or {}).get("scorecard")
        }
    except Exception as exc:
        print(f"Saved scorecard lookup warning: {exc}", file=sys.stderr)
        return set()


def backfill_cricketdata_scorecards(supabase, max_fetches: int) -> None:
    """Fetch missing batting/bowling scorecards for existing CricketData rows in Supabase."""
    res = (
        supabase.table("matches")
        .select("match_id, localteam_code, visitorteam_code, league_name, status, raw_payload")
        .in_("status", ["Finished", "Live"])
        .order("starting_at", desc=True)
        .execute()
    )
    missing = [
        row
        for row in (res.data or [])
        if (row.get("raw_payload") or {}).get("source") == "cricketdata"
        and (row.get("raw_payload") or {}).get("external_id")
        and not (row.get("raw_payload") or {}).get("scorecard")
    ]
    print(f"Found {len(missing)} CricketData match(es) missing scorecards in Supabase.")
    if not missing or max_fetches <= 0:
        return

    updated = 0
    for row in missing[:max_fetches]:
        ext_id = row["raw_payload"]["external_id"]
        try:
            sc = fetch_cricketdata_scorecard(ext_id)
        except Exception as exc:
            msg = str(exc)
            print(f"Backfill stopped ({row['match_id']}): {msg}", file=sys.stderr)
            if "hits limit" in msg.lower() or "rate" in msg.lower():
                print("CricketData daily free-tier limit reached; will continue next run.")
                break
            continue

        if sc:
            payload = dict(row["raw_payload"])
            payload["scorecard"] = sc
            supabase.table("matches").update(
                {"raw_payload": payload, "updated_at": datetime.now(timezone.utc).isoformat()}
            ).eq("match_id", row["match_id"]).execute()
            updated += 1
            print(
                f"  Saved scorecard: {row['localteam_code']} vs {row['visitorteam_code']} "
                f"({row['league_name']}, {len(sc)} inn)"
            )
    print(f"Backfilled {updated} CricketData scorecard(s).")


def _match_dedup_key(row: dict) -> tuple[str, str, str]:
    """Build a provider-independent key to prefer Sportmonks when both report the same live match."""
    pair = sorted(
        [
            (row.get("localteam_name") or row.get("localteam_code") or "").strip().lower(),
            (row.get("visitorteam_name") or row.get("visitorteam_code") or "").strip().lower(),
        ]
    )
    day = (row.get("starting_at") or "")[:10]
    return (pair[0], pair[1], day)


def smart_live_sync(max_cd_scorecards: int = 1, supabase=None) -> list[dict]:
    """
    Strictly LIVE-only sync with automatic failover between Sportmonks and CricketData.
    - Primary: Sportmonks /livescores (rich scorecards, 0 extra hits).
    - Fallback / Supplement: CricketData /currentMatches (active live matches only).
    - Deduplicates overlapping matches in favor of Sportmonks.
    - Historical/analysis data is intentionally left to sync_cricsheet.py.
    """
    selected: dict[tuple[str, str, str], dict] = {}
    sm_ok = False
    cd_ok = False
    sm_live = 0
    cd_live = 0

    # 1. Try Sportmonks (primary live source)
    if os.getenv("SPORTMONKS_API_TOKEN"):
        try:
            raw_sm = fetch_sportmonks("livescores")
            sm_rows = [normalize_sportmonks(item) for item in raw_sm]
            sm_live = len(sm_rows)
            sm_ok = True
            for r in sm_rows:
                selected[_match_dedup_key(r)] = r
            print(f"[SMART] Sportmonks /livescores OK -> {sm_live} live match(es).")
        except Exception as exc:
            print(f"[SMART] Sportmonks unavailable ({exc}); will rely on CricketData fallback.", file=sys.stderr)
    else:
        print("[SMART] SPORTMONKS_API_TOKEN not set; skipping Sportmonks.")

    # 2. Try CricketData (supplement & failover — LIVE matches only)
    if os.getenv("CRICKETDATA_API_KEY"):
        try:
            raw_cd = fetch_cricketdata("currentMatches")
            active_cd = [
                it for it in raw_cd if bool(it.get("matchStarted")) and not bool(it.get("matchEnded"))
            ]
            cd_ok = True
            sc_fetched = 0
            for item in active_cd:
                temp_row = normalize_cricketdata(item)
                dkey = _match_dedup_key(temp_row)
                if dkey in selected:
                    continue  # Sportmonks already covers this live match with richer data
                sc: list[dict] = []
                if sc_fetched < max_cd_scorecards:
                    try:
                        sc = fetch_cricketdata_scorecard(item["id"])
                        sc_fetched += 1
                    except Exception as sc_exc:
                        print(f"[SMART] CricketData scorecard skipped ({item.get('id')}): {sc_exc}", file=sys.stderr)
                selected[dkey] = normalize_cricketdata(item, scorecard=sc)
                cd_live += 1
            print(
                f"[SMART] CricketData live OK -> {cd_live} unique live match(es) added "
                f"({sc_fetched} scorecard(s) refreshed)."
            )
        except Exception as exc:
            msg = str(exc)
            if "hits limit" in msg.lower() or "rate" in msg.lower():
                print("[SMART] CricketData hit daily limit -> automatically using Sportmonks only.")
            else:
                print(f"[SMART] CricketData unavailable ({msg}) -> falling back to Sportmonks.", file=sys.stderr)
    else:
        print("[SMART] CRICKETDATA_API_TOKEN not set; skipping CricketData.")

    # Final health decision summary
    if sm_ok and cd_ok:
        decision = f"Sportmonks (primary) + CricketData (supplement) -> {len(selected)} live match(es)"
    elif sm_ok:
        decision = f"Sportmonks ONLY (failover active) -> {len(selected)} live match(es)"
    elif cd_ok:
        decision = f"CricketData ONLY (failover active) -> {len(selected)} live match(es)"
    else:
        decision = "Neither live API available right now (Cricsheet analytics unaffected)."
    print(f"[SMART] DECISION: {decision}")

    # Preserve previously saved scorecards if needed (handled inside upsert_matches too)
    _ = supabase
    return list(selected.values())


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync cricket API data to Supabase.")
    parser.add_argument(
        "--provider",
        choices=["smart", "sportmonks", "cricketdata", "all"],
        default="smart",
        help="Provider mode: 'smart' = live-only with automatic failover (default).",
    )
    parser.add_argument(
        "--mode",
        choices=["livescores", "recent", "upcoming"],
        default="recent",
        help="Sportmonks endpoint/filter to fetch (default: recent).",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=10,
        help="Max number of records to upsert per provider (default: 10).",
    )
    parser.add_argument(
        "--cd-scorecards",
        type=int,
        default=4,
        help="Max CricketData scorecards to fetch per run for matches missing one (default: 4).",
    )
    parser.add_argument(
        "--backfill-scorecards",
        action="store_true",
        help="Backfill missing scorecards for existing CricketData matches in Supabase.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch and print normalized matches without writing to Supabase.",
    )
    parser.add_argument(
        "--watch",
        type=int,
        default=0,
        help="Repeat sync continuously every N seconds (e.g., --watch 60). 0 runs once.",
    )
    args = parser.parse_args()

    def run_once(client=None) -> None:
        rows: list[dict] = []

        if args.provider == "smart":
            rows = smart_live_sync(max_cd_scorecards=args.cd_scorecards, supabase=client)

        if args.provider in ("sportmonks", "all"):
            try:
                if args.mode == "livescores":
                    raw_sm = fetch_sportmonks("livescores")
                elif args.mode == "recent":
                    raw_sm = fetch_sportmonks(
                        "fixtures",
                        {"filter[status]": "Finished", "sort": "-starting_at"},
                    )[: args.limit]
                else:
                    raw_sm = fetch_sportmonks(
                        "fixtures",
                        {"filter[status]": "NS", "sort": "starting_at"},
                    )[: args.limit]
                sm_rows = [normalize_sportmonks(item) for item in raw_sm]
                with_sc = sum(1 for r in sm_rows if (r["raw_payload"].get("scorecard") or []))
                print(
                    f"Fetched {len(sm_rows)} match(es) from Sportmonks ({args.mode}, {with_sc} with full scorecards)."
                )
                rows.extend(sm_rows)
            except Exception as exc:
                print(f"Sportmonks sync warning: {exc}", file=sys.stderr)
                if args.provider == "sportmonks":
                    raise

        if args.provider in ("cricketdata", "all"):
            if args.backfill_scorecards and client is not None:
                backfill_cricketdata_scorecards(client, args.cd_scorecards)
            else:
                try:
                    raw_cd = fetch_cricketdata("currentMatches")[: args.limit]
                    candidate_ids = [stable_numeric_id("cricketdata", it["id"]) for it in raw_cd]
                    saved_sc_ids = _get_saved_scorecard_ids(client, candidate_ids)
                    cd_rows = []
                    sc_fetched = 0
                    sc_skipped = 0
                    limit_hit = False
                    for item in raw_cd:
                        mid = stable_numeric_id("cricketdata", item["id"])
                        is_live = bool(item.get("matchStarted")) and not bool(item.get("matchEnded"))
                        is_done = bool(item.get("matchEnded"))
                        needs_sc = (is_live or (is_done and mid not in saved_sc_ids))
                        sc: list[dict] = []
                        if is_done and mid in saved_sc_ids:
                            sc_skipped += 1
                        elif needs_sc and not limit_hit and sc_fetched < args.cd_scorecards:
                            try:
                                sc = fetch_cricketdata_scorecard(item["id"])
                                sc_fetched += 1
                            except Exception as sc_exc:
                                msg = str(sc_exc)
                                print(f"CricketData scorecard warning ({item.get('id')}): {msg}", file=sys.stderr)
                                if "hits limit" in msg.lower() or "rate" in msg.lower():
                                    limit_hit = True
                        cd_rows.append(normalize_cricketdata(item, scorecard=sc))
                    print(
                        f"Fetched {len(cd_rows)} match(es) from CricketData "
                        f"(currentMatches, {sc_fetched} new scorecard(s), {sc_skipped} already cached)."
                    )
                    rows.extend(cd_rows)
                except Exception as exc:
                    msg = str(exc)
                    print(f"CricketData sync warning: {msg}", file=sys.stderr)
                    if "hits limit" in msg.lower() or "rate" in msg.lower():
                        print(
                            "CricketData daily free-tier limit reached; skipping gracefully until reset."
                        )
                    elif args.provider == "cricketdata":
                        raise

        if args.dry_run:
            for row in rows[:10]:
                src = (row.get("raw_payload") or {}).get("source", "unknown")
                sc_count = len((row.get("raw_payload") or {}).get("scorecard") or [])
                print(
                    f"- [{src}] [{row['match_id']}] {row['localteam_code']} vs {row['visitorteam_code']} "
                    f"| {row['status']} | {sc_count} scorecard inn | {row['note'] or row['starting_at']}"
                )
            return

        assert client is not None
        upsert_matches(client, rows)

    client = None if args.dry_run else init_supabase()
    if client is not None:
        print("Supabase client initialized successfully.")

    if args.watch <= 0:
        run_once(client)
        return

    print(f"Watching mode active: syncing every {args.watch}s (Ctrl+C to stop).")
    while True:
        try:
            print(f"\n[{datetime.now(timezone.utc).isoformat()}] Running sync...")
            run_once(client)
        except Exception as exc:
            print(f"Sync error (will retry): {exc}", file=sys.stderr)
        time.sleep(args.watch)


if __name__ == "__main__":
    main()
