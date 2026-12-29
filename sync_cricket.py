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
DEFAULT_SPORTMONKS_INCLUDES = "localteam,visitorteam,runs,league,venue"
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

    response = requests.get(f"{base_url}/{endpoint.lstrip('/')}", params=params, timeout=20)
    response.raise_for_status()
    return response.json().get("data", [])


def normalize_sportmonks(item: dict) -> dict:
    """Map a Sportmonks fixture/livescore object to the public.matches schema."""
    local = item.get("localteam") or {}
    visitor = item.get("visitorteam") or {}
    league = item.get("league") or {}
    venue = item.get("venue") or {}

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
        "raw_payload": {**item, "source": "sportmonks"},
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


def _match_cricketdata_team_id(inning_label: str, home_name: str, away_name: str) -> int:
    label = (inning_label or "").lower()
    home = home_name.lower()
    away = away_name.lower()
    # If both team names appear (CricAPI sometimes concatenates them), prefer the first mentioned.
    home_pos = label.find(home) if home else -1
    away_pos = label.find(away) if away else -1
    if home_pos != -1 and (away_pos == -1 or home_pos < away_pos):
        return 1
    if away_pos != -1:
        return 2
    return 1


def normalize_cricketdata(item: dict) -> dict:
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
            "original": item,
        },
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def upsert_matches(supabase, rows: list[dict]) -> None:
    """Upsert normalized match records into Supabase."""
    if not rows:
        print("No match rows to upsert.")
        return

    result = (
        supabase.table("matches")
        .upsert(rows, on_conflict="match_id")
        .execute()
    )
    print(f"Upserted {len(result.data)} match record(s) into Supabase.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync cricket API data to Supabase.")
    parser.add_argument(
        "--provider",
        choices=["sportmonks", "cricketdata", "all"],
        default="sportmonks",
        help="Which cricket API provider to sync (default: sportmonks).",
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
                print(f"Fetched {len(sm_rows)} match(es) from Sportmonks ({args.mode}).")
                rows.extend(sm_rows)
            except Exception as exc:
                print(f"Sportmonks sync warning: {exc}", file=sys.stderr)
                if args.provider == "sportmonks":
                    raise

        if args.provider in ("cricketdata", "all"):
            try:
                raw_cd = fetch_cricketdata("currentMatches")[: args.limit]
                cd_rows = [normalize_cricketdata(item) for item in raw_cd]
                print(f"Fetched {len(cd_rows)} match(es) from CricketData (currentMatches).")
                rows.extend(cd_rows)
            except Exception as exc:
                print(f"CricketData sync warning: {exc}", file=sys.stderr)
                if args.provider == "cricketdata":
                    raise

        if args.dry_run:
            for row in rows[:10]:
                src = (row.get("raw_payload") or {}).get("source", "unknown")
                print(
                    f"- [{src}] [{row['match_id']}] {row['localteam_code']} vs {row['visitorteam_code']} "
                    f"({row['league_name']}) | {row['status']} | {row['note'] or row['starting_at']}"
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
