import argparse
import os
import sys
from datetime import datetime, timezone

import requests
from dotenv import load_dotenv

load_dotenv()

DEFAULT_BASE_URL = "https://cricket.sportmonks.com/api/v2.0"
DEFAULT_INCLUDES = "localteam,visitorteam,runs,league,venue"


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


def fetch_sportmonks(endpoint: str, extra_params: dict | None = None) -> list[dict]:
    """Fetch a list of records from Sportmonks Cricket API v2.0."""
    base_url = os.getenv("SPORTMONKS_BASE_URL", DEFAULT_BASE_URL).rstrip("/")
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
        "include": DEFAULT_INCLUDES,
    }
    if extra_params:
        params.update(extra_params)

    response = requests.get(f"{base_url}/{endpoint.lstrip('/')}", params=params, timeout=20)
    response.raise_for_status()
    return response.json().get("data", [])


def normalize_match(item: dict) -> dict:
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
        "raw_payload": item,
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
    parser = argparse.ArgumentParser(description="Sync Sportmonks cricket data to Supabase.")
    parser.add_argument(
        "--mode",
        choices=["livescores", "recent", "upcoming"],
        default="recent",
        help="Which Sportmonks endpoint/filter to fetch (default: recent).",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=10,
        help="Max number of records to upsert when using recent/upcoming (default: 10).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Fetch and print normalized matches without writing to Supabase.",
    )
    args = parser.parse_args()

    if args.mode == "livescores":
        raw_items = fetch_sportmonks("livescores")
    elif args.mode == "recent":
        raw_items = fetch_sportmonks(
            "fixtures",
            {"filter[status]": "Finished", "sort": "-starting_at"},
        )[: args.limit]
    else:
        raw_items = fetch_sportmonks(
            "fixtures",
            {"filter[status]": "NS", "sort": "starting_at"},
        )[: args.limit]

    rows = [normalize_match(item) for item in raw_items]
    print(f"Fetched {len(rows)} match(es) from Sportmonks ({args.mode}).")

    if args.dry_run:
        for row in rows[:5]:
            score_summary = " | ".join(
                f"Inn {r.get('inning')}: {r.get('score')}/{r.get('wickets')} ({r.get('overs')} ov)"
                for r in row["runs"]
            )
            print(
                f"- [{row['match_id']}] {row['localteam_code']} vs {row['visitorteam_code']} "
                f"({row['league_name']}) | {row['status']} | {row['note'] or score_summary or row['starting_at']}"
            )
        return

    client = init_supabase()
    print("Supabase client initialized successfully.")
    upsert_matches(client, rows)


if __name__ == "__main__":
    main()
