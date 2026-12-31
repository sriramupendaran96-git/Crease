import argparse
import hashlib
import io
import json
import os
import sys
import zipfile
from collections import defaultdict
from datetime import datetime, timezone

import requests
from dotenv import load_dotenv

load_dotenv()

CRICSHEET_BASE = "https://cricsheet.org/downloads"
NON_DISMISSAL_RETIREMENTS = {
    "retired hurt",
    "retired not out",
}
NON_BOWLER_WICKETS = {
    "run out",
    "retired hurt",
    "retired not out",
    "retired out",
    "obstructing the field",
    "timed out",
    "handled the ball",
}


def init_supabase():
    from supabase import create_client

    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_KEY")
    if not url or not key:
        print("Missing SUPABASE_URL or SUPABASE_KEY in .env.", file=sys.stderr)
        sys.exit(1)
    return create_client(url, key)


def short_id(*parts: str) -> str:
    raw = "|".join(str(p) for p in parts)
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:20]


def entry_bucket_for_over(over_num_1based: int, fmt: str) -> str:
    if fmt in ("T20", "IT20"):
        if over_num_1based <= 3:
            return "1-3"
        if over_num_1based <= 10:
            return "4-10"
        if over_num_1based <= 15:
            return "11-15"
        return "16+"
    if fmt in ("ODI", "ODM"):
        if over_num_1based <= 10:
            return "1-10"
        if over_num_1based <= 25:
            return "11-25"
        if over_num_1based <= 40:
            return "26-40"
        return "41+"
    # Test / multi-day
    if over_num_1based <= 20:
        return "1-20"
    if over_num_1based <= 50:
        return "21-50"
    if over_num_1based <= 80:
        return "51-80"
    return "81+"


def fetch_existing_match_ids(sb) -> dict[str, set[str]]:
    """Fetch match IDs already loaded in public.cricsheet_matches grouped by league."""
    by_league: dict[str, set[str]] = defaultdict(set)
    offset = 0
    while True:
        res = (
            sb.table("cricsheet_matches")
            .select("match_id,league")
            .range(offset, offset + 999)
            .execute()
        )
        rows = res.data or []
        for row in rows:
            mid = row.get("match_id") or ""
            lg = row.get("league") or ""
            if ":" in mid and lg:
                raw_code = mid.split(":", 1)[1]
                by_league[lg].add(raw_code)
        if len(rows) < 1000:
            break
        offset += 1000
    return by_league


def parse_match_deliveries(
    match_id: str,
    raw: dict,
    matchups: dict[tuple[str, str, str], dict],
    bowler_overs: dict[tuple[str, str, int], dict],
    entry_rows: list[dict],
    now_iso: str,
) -> None:
    info = raw.get("info") or {}
    fmt = (info.get("match_type") or "").strip().upper()
    if not fmt:
        return

    for inn_idx, inn in enumerate(raw.get("innings") or [], start=1):
        # Track entry state per batter in this innings
        batter_state: dict[str, dict] = {}
        seen_bowler_over: set[tuple[str, int]] = set()
        total_wkts = 0
        recent_wkt_balls: list[int] = []  # legal ball index of each wicket
        legal_ball_idx = 0

        for over_obj in inn.get("overs") or []:
            over_0 = int(over_obj.get("over") or 0)
            over_1 = over_0 + 1

            for dlv in over_obj.get("deliveries") or []:
                batter = (dlv.get("batter") or "").strip()
                bowler = (dlv.get("bowler") or "").strip()
                if not batter or not bowler:
                    continue

                extras = dlv.get("extras") or {}
                runs_obj = dlv.get("runs") or {}
                bat_runs = int(runs_obj.get("batter") or 0)
                total_runs = int(runs_obj.get("total") or 0)
                wides = int(extras.get("wides") or 0)
                noballs = int(extras.get("noballs") or 0)
                byes = int(extras.get("byes") or 0)
                legbyes = int(extras.get("legbyes") or 0)
                penalty = int(extras.get("penalty") or 0)

                is_wide = wides > 0
                is_noball = noballs > 0
                is_legal_for_batter = not is_wide
                is_legal_for_bowler = not is_wide and not is_noball
                is_non_boundary = bool(runs_obj.get("non_boundary"))
                bowler_conceded = total_runs - byes - legbyes - penalty
                max_track_over = 20 if fmt in ("T20", "IT20") else (50 if fmt in ("ODI", "ODM") else 999)

                # Record batter entry state on first ball seen
                if batter not in batter_state:
                    recent_count = sum(1 for wb in recent_wkt_balls if legal_ball_idx - wb <= 18)
                    batter_state[batter] = {
                        "entry_over": over_1,
                        "entry_bucket": entry_bucket_for_over(over_1, fmt),
                        "wickets_at_entry": total_wkts,
                        "after_collapse": recent_count >= 2,
                        "runs": 0,
                        "balls": 0,
                        "fours": 0,
                        "sixes": 0,
                        "dots": 0,
                        "dismissal_kind": None,
                    }

                bs = batter_state[batter]
                bs["runs"] += bat_runs
                if is_legal_for_batter:
                    bs["balls"] += 1
                    if bat_runs == 0:
                        bs["dots"] += 1
                if not is_non_boundary:
                    if bat_runs == 4:
                        bs["fours"] += 1
                    elif bat_runs == 6:
                        bs["sixes"] += 1

                # Matchup aggregation (batter x bowler x format)
                mkey = (batter, bowler, fmt)
                mu = matchups[mkey]
                mu["runs"] += bat_runs
                if is_legal_for_batter:
                    mu["balls"] += 1
                    if bat_runs == 0:
                        mu["dots"] += 1
                if not is_non_boundary:
                    if bat_runs == 4:
                        mu["fours"] += 1
                    elif bat_runs == 6:
                        mu["sixes"] += 1

                # Bowler over heatmap (T20: 1..20, ODI: 1..50, TEST: all overs)
                if over_1 <= max_track_over:
                    bkey = (bowler, fmt, over_1)
                    bo = bowler_overs[bkey]
                    bo["runs"] += bowler_conceded
                    if is_legal_for_bowler:
                        bo["balls"] += 1
                        if bowler_conceded == 0:
                            bo["dots"] += 1
                    if (bowler, over_1) not in seen_bowler_over:
                        seen_bowler_over.add((bowler, over_1))
                        bo["spells"] += 1

                if is_legal_for_bowler:
                    legal_ball_idx += 1

                for w in dlv.get("wickets") or []:
                    kind = (w.get("kind") or "out").strip().lower()
                    out_player = (w.get("player_out") or batter).strip()
                    if kind not in NON_DISMISSAL_RETIREMENTS:
                        total_wkts += 1
                        recent_wkt_balls.append(legal_ball_idx)
                    if out_player in batter_state:
                        batter_state[out_player]["dismissal_kind"] = kind
                    if kind not in NON_BOWLER_WICKETS:
                        if out_player == batter:
                            mu["dismissals"] += 1
                        if over_1 <= max_track_over:
                            bowler_overs[(bowler, fmt, over_1)]["wickets"] += 1

        # Save entry-point rows for every batter who faced a ball or was dismissed
        for bname, bs in batter_state.items():
            if bs["balls"] == 0 and bs["runs"] == 0 and not bs["dismissal_kind"]:
                continue
            entry_rows.append(
                {
                    "id": short_id(match_id, inn_idx, bname),
                    "match_id": match_id,
                    "inning_number": inn_idx,
                    "batter": bname,
                    "format": fmt,
                    "entry_over": bs["entry_over"],
                    "entry_bucket": bs["entry_bucket"],
                    "wickets_at_entry": bs["wickets_at_entry"],
                    "after_collapse": bs["after_collapse"],
                    "bat_runs": bs["runs"],
                    "bat_balls": bs["balls"],
                    "fours": bs["fours"],
                    "sixes": bs["sixes"],
                    "bat_dots": bs["dots"],
                    "dismissal_kind": bs["dismissal_kind"],
                    "updated_at": now_iso,
                }
            )


def batch_upsert(sb, table: str, rows: list[dict], chunk_size: int = 400) -> int:
    total = 0
    for i in range(0, len(rows), chunk_size):
        sb.table(table).upsert(rows[i : i + chunk_size]).execute()
        total += len(rows[i : i + chunk_size])
    return total


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build compact delivery-level analytics (Matchups, Entry Points, Bowler Over Heatmap) from Cricsheet JSONs."
    )
    parser.add_argument(
        "--leagues",
        default="",
        help="Optional comma-separated league filter (default: all leagues already in cricsheet_matches).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Parse and summarize without writing to Supabase.",
    )
    args = parser.parse_args()

    sb = init_supabase()
    print("Loading existing match IDs from public.cricsheet_matches...")
    by_league = fetch_existing_match_ids(sb)
    if args.leagues.strip():
        wanted = {x.strip().lower() for x in args.leagues.split(",") if x.strip()}
        by_league = {k: v for k, v in by_league.items() if k in wanted}

    total_targets = sum(len(v) for v in by_league.values())
    print(f"Found {total_targets} existing matches across {len(by_league)} league(s).")

    now_iso = datetime.now(timezone.utc).isoformat()
    matchups: dict[tuple[str, str, str], dict] = defaultdict(
        lambda: {"runs": 0, "balls": 0, "dots": 0, "fours": 0, "sixes": 0, "dismissals": 0}
    )
    bowler_overs: dict[tuple[str, str, int], dict] = defaultdict(
        lambda: {"balls": 0, "runs": 0, "wickets": 0, "dots": 0, "spells": 0}
    )
    entry_rows: list[dict] = []

    parsed_matches = 0
    for league, raw_codes in sorted(by_league.items()):
        url = f"{CRICSHEET_BASE}/{league}_json.zip"
        try:
            resp = requests.get(url, timeout=90)
            resp.raise_for_status()
        except Exception as exc:
            print(f"  [{league}] Download failed: {exc}", file=sys.stderr)
            continue

        matched_here = 0
        with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
            for name in zf.namelist():
                if not name.endswith(".json"):
                    continue
                code = os.path.splitext(os.path.basename(name))[0]
                if code not in raw_codes:
                    continue
                raw = json.loads(zf.read(name).decode("utf-8"))
                parse_match_deliveries(
                    f"{league}:{code}", raw, matchups, bowler_overs, entry_rows, now_iso
                )
                matched_here += 1
                parsed_matches += 1
        print(f"  [{league}] Parsed {matched_here}/{len(raw_codes)} matches.")

    matchup_rows = [
        {
            "id": short_id(batter, bowler, fmt),
            "batter": batter,
            "bowler": bowler,
            "format": fmt,
            **stats,
            "updated_at": now_iso,
        }
        for (batter, bowler, fmt), stats in matchups.items()
        if stats["balls"] > 0 or stats["dismissals"] > 0
    ]
    over_rows = [
        {
            "id": short_id(bowler, fmt, over_num),
            "bowler": bowler,
            "format": fmt,
            "over_number": over_num,
            **stats,
            "updated_at": now_iso,
        }
        for (bowler, fmt, over_num), stats in bowler_overs.items()
        if stats["balls"] > 0
    ]

    print("\n--- Delivery Aggregation Summary ---")
    print(f"Matches parsed       : {parsed_matches}")
    print(f"Matchup rows         : {len(matchup_rows)} (batter x bowler x format)")
    print(f"Entry-point rows     : {len(entry_rows)} (batter innings)")
    print(f"Bowler over rows     : {len(over_rows)} (bowler x over 1..50)")

    if args.dry_run:
        print("DRY RUN: skipped writing to Supabase.")
        # Show a fun sample (V Kohli matchups if present)
        kohli = sorted(
            [r for r in matchup_rows if r["batter"] == "V Kohli" and r["format"] == "TEST"],
            key=lambda x: x["balls"],
            reverse=True,
        )[:3]
        if kohli:
            print("Sample V Kohli TEST matchups:", kohli)
        return

    print("Uploading to Supabase...")
    n1 = batch_upsert(sb, "cricsheet_matchups", matchup_rows)
    n2 = batch_upsert(sb, "cricsheet_entry_points", entry_rows)
    n3 = batch_upsert(sb, "cricsheet_bowler_overs", over_rows)
    print(f"Done! Upserted matchups={n1}, entry_points={n2}, bowler_overs={n3}.")


if __name__ == "__main__":
    main()
