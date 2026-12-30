import argparse
import csv
import os
import re
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone

import requests
from dotenv import load_dotenv

load_dotenv()

DEFAULT_SPORTMONKS_URL = "https://cricket.sportmonks.com/api/v2.0"

SPIN_KEYWORDS = ("offbreak", "legbreak", "orthodox", "chinaman", "googly", "spin", "wrist", "break")
PACE_KEYWORDS = ("fast", "medium", "seam", "pace")


def init_supabase():
    from supabase import create_client

    url = os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_KEY")
    if not url or not key:
        print("Missing SUPABASE_URL or SUPABASE_KEY in .env.", file=sys.stderr)
        sys.exit(1)
    return create_client(url, key)


def classify_bowling_style(style: str | None) -> str | None:
    """Map a Sportmonks bowlingstyle string to 'pace' or 'spin'."""
    if not style:
        return None
    s = style.strip().lower()
    if not s:
        return None
    if any(k in s for k in SPIN_KEYWORDS):
        return "spin"
    if any(k in s for k in PACE_KEYWORDS):
        return "pace"
    if "slow" in s:
        return "spin"
    return None


def normalize_gender(value: str | None) -> str | None:
    if not value:
        return None
    v = value.strip().lower()
    if v in ("m", "male"):
        return "male"
    if v in ("f", "female"):
        return "female"
    return None


def normalize_name(name: str) -> str:
    return re.sub(r"[^a-z0-9\s]", "", (name or "").lower()).strip()


def split_cs_name(cs_name: str) -> tuple[str, str]:
    """Split a Cricsheet name like 'JJ Bumrah' or 'Bumrah' into (given_part, surname)."""
    parts = [p for p in re.split(r"\s+", cs_name.strip()) if p]
    if not parts:
        return "", ""
    if len(parts) == 1:
        return "", parts[0]
    return " ".join(parts[:-1]), parts[-1]


def fetch_country_map(session: requests.Session, base_url: str, token: str) -> dict[str, int]:
    """Fetch Sportmonks country name -> country_id map (1 API call)."""
    resp = session.get(f"{base_url}/countries", params={"api_token": token}, timeout=20)
    if not resp.ok:
        return {}
    mapping: dict[str, int] = {}
    for c in resp.json().get("data") or []:
        name = (c.get("name") or "").strip().lower()
        cid = c.get("id")
        if name and cid is not None:
            mapping[name] = int(cid)
    return mapping


def name_match_score(
    cs_name: str,
    cs_gender: str | None,
    cs_country_ids: set[int],
    sm_player: dict,
) -> int:
    """Score how well a Sportmonks player matches a Cricsheet abbreviated player name.

    Returns 0 for no match, higher is better.
    """
    sm_full = sm_player.get("fullname") or (
        f"{sm_player.get('firstname') or ''} {sm_player.get('lastname') or ''}".strip()
    )
    if not sm_full:
        return 0

    sm_gender = normalize_gender(sm_player.get("gender"))
    if cs_gender and sm_gender and cs_gender != sm_gender:
        return 0

    sm_cid = sm_player.get("country_id")
    country_matched = bool(cs_country_ids and sm_cid is not None and int(sm_cid) in cs_country_ids)
    country_bonus = 30 if country_matched else 0

    pos_name = ((sm_player.get("position") or {}).get("name") or "").lower()
    pos_bonus = 12 if "bowler" in pos_name else (6 if "allround" in pos_name else 0)

    cs_norm = normalize_name(cs_name)
    sm_norm = normalize_name(sm_full)
    if cs_norm and cs_norm == sm_norm:
        return 100 + country_bonus + pos_bonus

    cs_given, cs_last = split_cs_name(cs_name)
    sm_first = sm_player.get("firstname") or ""
    sm_last = sm_player.get("lastname") or ""
    if not sm_last:
        sm_first, sm_last = split_cs_name(sm_full)

    cs_last_norm = normalize_name(cs_last)
    sm_last_norm = normalize_name(sm_last)
    sm_full_tokens = sm_norm.split()
    if not cs_last_norm:
        return 0

    # Last name must match either the Sportmonks lastname or the final token of fullname
    last_matches = cs_last_norm == sm_last_norm or (
        sm_full_tokens and cs_last_norm == sm_full_tokens[-1]
    )
    if not last_matches:
        return 0

    if not cs_given:
        return 10

    cs_given_clean = normalize_name(cs_given).replace(" ", "")
    sm_given_tokens = [t for t in normalize_name(sm_first).split() if t]
    if not sm_given_tokens and len(sm_full_tokens) > 1:
        sm_given_tokens = sm_full_tokens[:-1]
    if not sm_given_tokens:
        return 0

    # Exact first name match
    if cs_given_clean == sm_given_tokens[0]:
        return 85 + country_bonus + pos_bonus

    # Exact initials sequence match (e.g. "JJ" -> "Jasprit Jasbirsingh", "K" -> "Kagiso")
    sm_initials = "".join(t[0] for t in sm_given_tokens)
    if len(cs_given_clean) <= 4 and cs_given_clean == sm_initials:
        return 80 + country_bonus + pos_bonus

    # First initial match (e.g. "MA" -> "Mitchell", "AM" -> "Asitha")
    if cs_given_clean[0] == sm_given_tokens[0][0]:
        if len(cs_given_clean) == 1:
            return 70 + country_bonus + pos_bonus
        if len(cs_given_clean) <= 4 and all(ch in sm_norm.replace(" ", "") for ch in cs_given_clean):
            return 55 + country_bonus + pos_bonus
        if cs_given_clean[:4] == sm_given_tokens[0][:4]:
            return 60 + country_bonus + pos_bonus
        return 40 + country_bonus + pos_bonus

    # Sri Lankan / multi-initial convention where the final initial is the known given name
    # e.g. "NGRP Jayasuriya" -> "Prabath Jayasuriya"
    if len(cs_given_clean) >= 2 and cs_given_clean[-1] == sm_given_tokens[0][0] and country_matched:
        return 50 + country_bonus + pos_bonus

    return 0


def fetch_bowlers_from_supabase(sb, min_balls: int, country_map: dict[str, int]) -> list[dict]:
    """Fetch distinct bowlers ordered by total legal balls bowled (descending)."""
    match_genders: dict[str, str] = {}
    offset = 0
    while True:
        res = (
            sb.table("cricsheet_matches")
            .select("match_id,gender")
            .range(offset, offset + 999)
            .execute()
        )
        rows = res.data or []
        for row in rows:
            g = normalize_gender(row.get("gender"))
            if g:
                match_genders[row["match_id"]] = g
        if len(rows) < 1000:
            break
        offset += 1000

    balls_by_player: dict[str, int] = defaultdict(int)
    gender_counts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    countries_by_player: dict[str, set[int]] = defaultdict(set)

    offset = 0
    while True:
        res = (
            sb.table("cricsheet_player_innings")
            .select("player,match_id,team,bowl_balls")
            .gt("bowl_balls", 0)
            .range(offset, offset + 999)
            .execute()
        )
        rows = res.data or []
        for row in rows:
            player = (row.get("player") or "").strip()
            if not player:
                continue
            balls_by_player[player] += int(row.get("bowl_balls") or 0)
            g = match_genders.get(row.get("match_id"))
            if g:
                gender_counts[player][g] += 1
            team_name = (row.get("team") or "").strip().lower()
            if team_name in country_map:
                countries_by_player[player].add(country_map[team_name])
        if len(rows) < 1000:
            break
        offset += 1000

    bowlers = []
    for player, balls in balls_by_player.items():
        if balls < min_balls:
            continue
        gc = gender_counts.get(player)
        dom_gender = max(gc.items(), key=lambda kv: kv[1])[0] if gc else None
        bowlers.append(
            {
                "player": player,
                "balls": balls,
                "gender": dom_gender,
                "country_ids": countries_by_player.get(player, set()),
            }
        )

    bowlers.sort(key=lambda x: x["balls"], reverse=True)
    return bowlers


def fetch_existing_styles(sb) -> set[str]:
    existing: set[str] = set()
    offset = 0
    while True:
        res = (
            sb.table("player_bowling_styles")
            .select("player")
            .range(offset, offset + 999)
            .execute()
        )
        rows = res.data or []
        for row in rows:
            existing.add(row["player"])
        if len(rows) < 1000:
            break
        offset += 1000
    return existing


def fetch_sportmonks_by_lastname(
    session: requests.Session,
    base_url: str,
    token: str,
    lastname: str,
    max_retries: int = 2,
) -> tuple[list[dict], int | None, bool]:
    """Query Sportmonks /players by lastname.

    Returns (players, rate_limit_remaining, hit_rate_limit).
    """
    params = {"api_token": token, "filter[lastname]": lastname}
    for attempt in range(max_retries):
        resp = session.get(f"{base_url}/players", params=params, timeout=20)
        rem_hdr = resp.headers.get("x-ratelimit-remaining")
        remaining = int(rem_hdr) if rem_hdr and rem_hdr.isdigit() else None
        if resp.status_code == 429:
            return [], remaining or 0, True
        if resp.status_code in (400, 404):
            return [], remaining, False
        if resp.status_code >= 500 and attempt < max_retries - 1:
            time.sleep(2 ** (attempt + 1))
            continue
        resp.raise_for_status()
        return resp.json().get("data") or [], remaining, False
    return [], None, False


def pick_best_bowler_type(
    cs_name: str,
    cs_gender: str | None,
    cs_country_ids: set[int],
    candidates: list[dict],
) -> tuple[str | None, str | None, str]:
    """Return (bowler_type, matched_info, status)."""
    scored = []
    for cand in candidates:
        btype = classify_bowling_style(cand.get("bowlingstyle"))
        if not btype:
            continue
        score = name_match_score(cs_name, cs_gender, cs_country_ids, cand)
        if score > 0:
            scored.append((score, btype, cand))

    if not scored:
        return None, None, "unmatched"

    scored.sort(key=lambda x: x[0], reverse=True)
    top_score = scored[0][0]
    if top_score < 40:
        return None, None, "low_confidence"

    top_matches = [item for item in scored if item[0] == top_score]
    distinct_types = {item[1] for item in top_matches}
    if len(distinct_types) > 1:
        names = ", ".join(
            f"{m[2].get('fullname')} ({m[2].get('bowlingstyle')})" for m in top_matches[:3]
        )
        return None, names, "ambiguous"

    _, best_type, best_cand = top_matches[0]
    info = f"{best_cand.get('fullname')} [{best_cand.get('bowlingstyle')}] (score {top_score})"
    return best_type, info, "matched"


def upsert_styles(sb, rows: list[dict], batch_size: int = 100) -> int:
    total = 0
    for i in range(0, len(rows), batch_size):
        batch = rows[i : i + batch_size]
        sb.table("player_bowling_styles").upsert(batch, on_conflict="player").execute()
        total += len(batch)
    return total


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Classify Cricsheet bowlers into 'pace' or 'spin' using Sportmonks API."
    )
    parser.add_argument("--limit", type=int, default=0, help="Max unclassified bowlers to process (0 = all).")
    parser.add_argument("--min-balls", type=int, default=1, help="Ignore bowlers below this ball count.")
    parser.add_argument("--sleep", type=float, default=0.15, help="Delay in seconds between API calls.")
    parser.add_argument("--overwrite", action="store_true", help="Re-classify players already in table.")
    parser.add_argument("--dry-run", action="store_true", help="Do not write results to Supabase.")
    parser.add_argument(
        "--export-unmatched",
        type=str,
        default="",
        help="Optional CSV path to write unmatched/ambiguous bowlers for manual tagging.",
    )
    args = parser.parse_args()

    token = os.getenv("SPORTMONKS_API_TOKEN")
    base_url = os.getenv("SPORTMONKS_BASE_URL", DEFAULT_SPORTMONKS_URL).rstrip("/")
    if not token:
        print("Missing SPORTMONKS_API_TOKEN in .env.", file=sys.stderr)
        sys.exit(1)

    session = requests.Session()
    sb = init_supabase()
    print("Loading Sportmonks country map...")
    country_map = fetch_country_map(session, base_url, token)
    print(f"Loaded {len(country_map)} countries for team-based disambiguation.")

    print("Loading bowlers from public.cricsheet_player_innings...")
    all_bowlers = fetch_bowlers_from_supabase(sb, min_balls=args.min_balls, country_map=country_map)
    print(f"Found {len(all_bowlers)} distinct bowler(s) with >= {args.min_balls} legal balls.")

    existing = set() if args.overwrite else fetch_existing_styles(sb)
    if existing:
        print(f"Skipping {len(existing)} already-classified bowler(s) in player_bowling_styles.")

    pending = [b for b in all_bowlers if b["player"] not in existing]
    if args.limit > 0:
        pending = pending[: args.limit]

    if not pending:
        print("Nothing to classify. All matching bowlers are already tagged.")
        return

    # Group by surname so shared last names only consume 1 Sportmonks API request
    by_lastname: dict[str, list[dict]] = defaultdict(list)
    for b in pending:
        _, surname = split_cs_name(b["player"])
        key = surname.strip().lower()
        if key:
            by_lastname[key].append(b)

    print(
        f"Classifying {len(pending)} bowler(s) across {len(by_lastname)} unique surname API call(s)..."
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    to_upsert: list[dict] = []
    unmatched_rows: list[dict] = []
    pace_count = 0
    spin_count = 0
    ambiguous_count = 0

    stopped_for_limit = False
    for idx, (surname_key, group) in enumerate(by_lastname.items(), start=1):
        _, query_lastname = split_cs_name(group[0]["player"])
        candidates, remaining, hit_limit = fetch_sportmonks_by_lastname(
            session, base_url, token, query_lastname
        )
        if hit_limit:
            print(
                f"\n[RATE LIMIT] Sportmonks /players hourly limit reached at surname "
                f"{idx}/{len(by_lastname)}. Saving matched progress so far — re-run later to resume."
            )
            stopped_for_limit = True
            break

        for b in group:
            btype, info, status = pick_best_bowler_type(
                b["player"], b["gender"], b["country_ids"], candidates
            )
            if status == "matched" and btype:
                to_upsert.append(
                    {
                        "player": b["player"],
                        "bowler_type": btype,
                        "updated_at": now_iso,
                    }
                )
                if btype == "pace":
                    pace_count += 1
                else:
                    spin_count += 1
                print(f"  [OK] {b['player']:<24} -> {btype:<4} | {info}")
            else:
                if status == "ambiguous":
                    ambiguous_count += 1
                unmatched_rows.append(
                    {
                        "player": b["player"],
                        "balls": b["balls"],
                        "gender": b["gender"] or "",
                        "status": status,
                        "note": info or "",
                    }
                )
                print(f"  [--] {b['player']:<24} -> {status} ({info or 'no match'})")

        if remaining is not None and remaining <= 2:
            print(
                f"\n[RATE LIMIT] Only {remaining} /players requests left this hour. "
                "Stopping cleanly and saving progress — re-run in ~1 hour to continue."
            )
            stopped_for_limit = True
            break

        if idx % 25 == 0:
            rem_label = f" | quota left: {remaining}" if remaining is not None else ""
            print(f"Progress: {idx}/{len(by_lastname)} surnames queried{rem_label}...")

        if args.sleep > 0 and idx < len(by_lastname):
            time.sleep(args.sleep)

    total_balls = sum(b["balls"] for b in all_bowlers)
    matched_names = {r["player"] for r in to_upsert} | existing
    covered_balls = sum(b["balls"] for b in all_bowlers if b["player"] in matched_names)
    coverage_pct = (covered_balls / total_balls * 100.0) if total_balls > 0 else 0.0

    print("\n--- Classification Summary ---")
    print(f"Matched this run : {len(to_upsert)} (pace={pace_count}, spin={spin_count})")
    print(f"Unmatched        : {len(unmatched_rows)} (ambiguous={ambiguous_count})")
    print(f"Balls covered    : {covered_balls}/{total_balls} ({coverage_pct:.1f}% of all bowled balls)")
    if stopped_for_limit:
        print("Resumable        : re-run the same command later to classify the remaining bowlers.")

    if args.export_unmatched and unmatched_rows:
        with open(args.export_unmatched, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=["player", "balls", "gender", "status", "note"])
            writer.writeheader()
            writer.writerows(unmatched_rows)
        print(f"Exported unmatched bowlers to: {args.export_unmatched}")

    if args.dry_run:
        print("DRY RUN: skipped writing to Supabase.")
        return

    if to_upsert:
        written = upsert_styles(sb, to_upsert)
        print(f"Upserted {written} row(s) into public.player_bowling_styles.")
    else:
        print("No rows matched to upsert.")


if __name__ == "__main__":
    main()
