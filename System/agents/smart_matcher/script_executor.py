"""
script_executor.py — Executes the demand-filtering template against live RIS + Skill data.

The template is a fixed, well-tested Python script. LLM-extracted SO parameters
are safely injected via string substitution — no LLM-generated logic is executed.

3-Tier Priority:
  P1 — Available Bench:       Task Type == "NE"
  P2 — Future Bench:          Task Type == "BE" AND Resource End Date within 30 days
  P3 — Non-Billable Internal: Task Type == "NI" AND has ≥ 1 matching skill

Match Score = Skills(50%) + Grade(30%) + Location(20%)
Grade matching uses IS-normalised levels with +/-1 level tolerance for suggestions.
Bench employees (NE) have 0% allocation; max per individual is 100%.
"""

import io
import json
import logging
import threading
from datetime import datetime, timedelta

import pandas as pd
import numpy as np

from core.data_loader import get_store
from agents.config import GRADE_TO_IS, IS_GRADE_LEVEL, normalize_to_is_grade

logger = logging.getLogger(__name__)

EXECUTION_TIMEOUT_SECONDS = 30

# ---------------------------------------------------------------------------
# Scoring helpers (used directly in Python, not via exec)
# ---------------------------------------------------------------------------

def _compute_skill_score(emp_id: str, required_skills: list, skills_df: pd.DataFrame) -> tuple:
    """
    Returns (skill_score 0-100, exact_matched list, close_matched list, missing_skills list).

    - exact_matched:   list[str]  — required skill has a direct Leaf Skill match → green ✓
    - close_matched:   list[dict] — {"required": <demanded skill>, "actual": <employee's related skill>}
                       employee has no exact match but holds a subgroup/group/substring relative → show
                       required in red ✗ and the actual employee skill in yellow ≈
    - missing:         list[str]  — no match of any kind → red ✗
    """
    if not required_skills:
        return 100.0, [], [], []

    emp_skills = skills_df[skills_df["Employee ID"] == emp_id]
    if emp_skills.empty:
        return 0.0, [], [], [s for s in required_skills]

    emp_leaf = set(emp_skills["Leaf Skill"].str.lower().str.strip().dropna())
    emp_subgroup = set(emp_skills["Skill Sub-Group"].str.lower().str.strip().dropna()) if "Skill Sub-Group" in emp_skills.columns else set()
    emp_group = set(emp_skills["Skill Group"].str.lower().str.strip().dropna()) if "Skill Group" in emp_skills.columns else set()

    # Build lookup: subgroup/group lower-key → first matching leaf skill (original case)
    # and leaf lower-key → original-case leaf name
    sg_to_leaf: dict = {}
    g_to_leaf: dict = {}
    leaf_lower_to_orig: dict = {}
    for _, r in emp_skills.iterrows():
        leaf_orig = str(r.get("Leaf Skill", "")).strip()
        leaf_lo = leaf_orig.lower()
        if leaf_orig:
            leaf_lower_to_orig[leaf_lo] = leaf_orig
        if "Skill Sub-Group" in emp_skills.columns:
            sg = str(r.get("Skill Sub-Group", "")).lower().strip()
            if sg and leaf_orig and sg not in sg_to_leaf:
                sg_to_leaf[sg] = leaf_orig
        if "Skill Group" in emp_skills.columns:
            g = str(r.get("Skill Group", "")).lower().strip()
            if g and leaf_orig and g not in g_to_leaf:
                g_to_leaf[g] = leaf_orig

    exact_matched: list = []
    close_matched: list = []   # list of {"required": str, "actual": str}
    missing: list = []

    for skill in required_skills:
        sk = skill.lower().strip()
        if sk in emp_leaf:
            exact_matched.append(skill)
        elif sk in emp_subgroup:
            actual = sg_to_leaf.get(sk, skill)
            close_matched.append({"required": skill, "actual": actual})
        elif sk in emp_group:
            actual = g_to_leaf.get(sk, skill)
            close_matched.append({"required": skill, "actual": actual})
        else:
            # Substring match — find the specific leaf the employee actually has
            found = next(
                (orig for lo, orig in leaf_lower_to_orig.items()
                 if len(lo) > 3 and (sk in lo or lo in sk)),
                None,
            )
            if found:
                close_matched.append({"required": skill, "actual": found})
            else:
                missing.append(skill)

    # Close matches count at 60% weight vs exact (full weight)
    score_numerator = len(exact_matched) * 1.0 + len(close_matched) * 0.6
    overlap = (score_numerator / len(required_skills)) * 100
    return round(overlap, 1), exact_matched, close_matched, missing


def _compute_grade_score(demand_grade_norm: str, emp_grade_raw: str) -> float:
    """
    Returns grade score (0-100) using IS-normalised grade levels.
    ±0 diff → 100, ±1 → 70, ±2 → 40, ±3+ → 10.
    Contract grades → 0 (non-comparable).
    Also returns score of 50 if emp is within +/-1 level (for suggestion boundary).
    """
    emp_norm = normalize_to_is_grade(emp_grade_raw)
    if "Contract" in (demand_grade_norm, emp_norm):
        return 0.0
    d_level = IS_GRADE_LEVEL.get(demand_grade_norm, 3.0)
    e_level = IS_GRADE_LEVEL.get(emp_norm, 3.0)
    diff = abs(d_level - e_level)
    if diff == 0:
        return 100.0
    elif diff <= 1:
        return 70.0
    elif diff <= 2:
        return 40.0
    else:
        return 10.0


def _compute_location_score(so_loc_cat: str, so_country: str,
                            emp_loc_cat: str, emp_country: str) -> float:
    """
    Location Category + Country match → 100
    Location Category only → 60
    No match → 0
    """
    if not so_loc_cat:
        return 60.0  # no preference specified — neutral

    cat_match = so_loc_cat.strip().lower() == emp_loc_cat.strip().lower()
    country_match = (
        bool(so_country) and
        so_country.strip().lower() == emp_country.strip().lower()
    )

    if cat_match and country_match:
        return 100.0
    elif cat_match:
        return 60.0
    else:
        return 0.0


def _score_candidate(row: pd.Series, emp_id: str, skills_df: pd.DataFrame,
                     required_skills: list, demand_grade_norm: str,
                     so_loc_cat: str, so_country: str) -> dict:
    """Compute full match score for one candidate row."""
    skill_score, exact_matched, close_matched, missing = _compute_skill_score(
        str(emp_id), required_skills, skills_df
    )
    grade_score = _compute_grade_score(demand_grade_norm, str(row.get("Grade", "")))
    loc_score = _compute_location_score(
        so_loc_cat, so_country,
        str(row.get("Location Category", "")),
        str(row.get("Country", "")),
    )
    match_score = round(skill_score * 0.50 + grade_score * 0.30 + loc_score * 0.20, 1)

    emp_grade_raw = str(row.get("Grade", ""))
    return {
        "employee_id": str(emp_id),
        "employee_name": str(row.get("Employee Name", "")),
        "grade": emp_grade_raw,
        "normalized_grade": normalize_to_is_grade(emp_grade_raw),
        "location_category": str(row.get("Location Category", "")),
        "country": str(row.get("Country", "")),
        "city": str(row.get("City", "")),
        "task_type": str(row.get("Task Type", "")),
        "resource_end_date": str(row.get("Resource End Date", "")) if pd.notna(row.get("Resource End Date")) else None,
        "bench_aging_days": int(row.get("Bench aging", 0) or 0),
        "total_allocation_pct": int(row.get("Total Allocation %", 0) or 0),
        "matched_skills": exact_matched,        # exact leaf-skill match → green
        "close_matched_skills": close_matched,  # subgroup/substring match → yellow
        "missing_skills": missing,              # no match → red / excluded
        "match_score": match_score,
        "skill_score": skill_score,
        "grade_score": grade_score,
        "location_score": loc_score,
    }


# ---------------------------------------------------------------------------
# Main execution function
# ---------------------------------------------------------------------------

def run_smart_match(params: dict) -> dict:
    """
    Execute the 3-tier demand matching against live RIS + Skill data.

    Args:
        params: dict with keys:
            required_skills, normalized_grade, location_category, country, city,
            grade (raw), additional_hints

    Returns:
        dict with priority_1, priority_2, priority_3 lists + metadata.
    """
    store = get_store()
    ris_df = store.ris.copy()
    skills_df = store.skills.copy()

    required_skills: list = params.get("required_skills", [])
    demand_grade_norm: str = params.get("normalized_grade", "")
    so_loc_cat: str = params.get("location_category", "")
    so_country: str = params.get("country", "")

    today = datetime.today().date()
    cutoff_30d = today + timedelta(days=30)

    # -----------------------------------------------------------------------
    # Priority 1: Available Bench — Task Type == "NE"
    # These employees have 0% allocation and are immediately available.
    # -----------------------------------------------------------------------
    p1_rows = ris_df[ris_df["Task Type"] == "NE"]

    # -----------------------------------------------------------------------
    # Priority 2: Future Bench — Task Type == "BE"
    # Must be relieved within the next 30 days from today.
    # -----------------------------------------------------------------------
    be_rows = ris_df[ris_df["Task Type"] == "BE"].copy()
    if "Resource End Date" in be_rows.columns:
        be_rows["_end_date_parsed"] = pd.to_datetime(
            be_rows["Resource End Date"], errors="coerce", dayfirst=False
        ).dt.date
        p2_rows = be_rows[
            (be_rows["_end_date_parsed"] >= today) &
            (be_rows["_end_date_parsed"] <= cutoff_30d)
        ]
    else:
        p2_rows = pd.DataFrame()

    # -----------------------------------------------------------------------
    # Priority 3: Non-Billable Internal — Task Type == "NI"
    # Only include if employee has at least 1 matching required skill.
    # -----------------------------------------------------------------------
    ni_rows = ris_df[ris_df["Task Type"] == "NI"]

    # -----------------------------------------------------------------------
    # Score all candidates in each tier
    # -----------------------------------------------------------------------
    def score_tier(rows: pd.DataFrame) -> list[dict]:
        results = []
        for _, row in rows.iterrows():
            emp_id = str(row.get("Emplid", ""))
            scored = _score_candidate(
                row, emp_id, skills_df,
                required_skills, demand_grade_norm,
                so_loc_cat, so_country,
            )
            results.append(scored)
        # Sort: match_score desc, then skill_score desc
        results.sort(key=lambda x: (-x["match_score"], -x["skill_score"]))
        return results

    # Filter every tier: only include candidates with ≥1 skill match (exact OR close).
    # Candidates with no skill match at all are excluded from results entirely.
    def has_skill_match(c: dict) -> bool:
        return len(c["matched_skills"]) + len(c["close_matched_skills"]) >= 1

    p1_all = score_tier(p1_rows)
    p1_scored = [c for c in p1_all if has_skill_match(c)]

    p2_all = score_tier(p2_rows)
    p2_scored = [c for c in p2_all if has_skill_match(c)]

    p3_all = score_tier(ni_rows)
    p3_scored = [c for c in p3_all if has_skill_match(c)]

    # -----------------------------------------------------------------------
    # Grade tolerance: if no exact grade match in a tier, include +/-1 level
    # candidates as suggestions (grade_score >= 70 qualifies as within +/-1 level)
    # -----------------------------------------------------------------------
    def apply_grade_tolerance(candidates: list[dict]) -> list[dict]:
        exact = [c for c in candidates if c["grade_score"] >= 100]
        within_one = [c for c in candidates if 70 <= c["grade_score"] < 100]
        beyond = [c for c in candidates if c["grade_score"] < 70]
        if not exact:
            # No exact grade match — surface +/-1 level as suggestions
            return within_one + beyond
        return exact + within_one + beyond

    p1_scored = apply_grade_tolerance(p1_scored)
    p2_scored = apply_grade_tolerance(p2_scored)
    p3_scored = apply_grade_tolerance(p3_scored)

    total_evaluated = len(p1_rows) + len(p2_rows) + len(ni_rows)

    execution_code = (
        f"# run_smart_match — executed {datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S UTC')}\n"
        f"required_skills = {required_skills!r}\n"
        f"demand_grade     = {demand_grade_norm!r}\n"
        f"location_cat     = {so_loc_cat!r}\n"
        f"country          = {so_country!r}\n"
        f"cutoff_30d       = date({cutoff_30d})\n"
        f"\n"
        f"# P1 — Available Bench (Task Type == 'NE', allocation = 0%)\n"
        f"p1_rows = ris_df[ris_df['Task Type'] == 'NE']"
        f"  # {len(p1_rows)} candidates evaluated, {len(p1_scored)} matched\n"
        f"\n"
        f"# P2 — Future Bench (Task Type == 'BE', releasing within 30 days)\n"
        f"p2_rows = be_rows[\n"
        f"    (be_rows['_end_date_parsed'] >= today) &\n"
        f"    (be_rows['_end_date_parsed'] <= cutoff_30d)\n"
        f"]  # {len(p2_rows)} candidates evaluated, {len(p2_scored)} matched\n"
        f"\n"
        f"# P3 — Non-Billable Internal (Task Type == 'NI', ≥1 skill match required)\n"
        f"p3_rows = ris_df[ris_df['Task Type'] == 'NI']"
        f"  # {len(ni_rows)} candidates evaluated, {len(p3_scored)} matched\n"
        f"\n"
        f"# Scoring formula (applied per candidate across all tiers)\n"
        f"match_score = skill_score * 0.50 + grade_score * 0.30 + location_score * 0.20\n"
        f"\n"
        f"# Skill scoring\n"
        f"#   exact leaf-skill match      → weight 1.00  (green)\n"
        f"#   subgroup / substring match  → weight 0.60  (yellow)\n"
        f"#   no match                    → weight 0.00  (red)\n"
        f"score_numerator = len(exact_matched) * 1.0 + len(close_matched) * 0.6\n"
        f"skill_score     = (score_numerator / len(required_skills)) * 100\n"
        f"\n"
        f"# Grade scoring  (IS-normalised levels, ±1 tolerance surfaced as suggestion)\n"
        f"#   ±0 levels → 100  |  ±1 → 70  |  ±2 → 40  |  ±3+ → 10\n"
        f"\n"
        f"# Location scoring\n"
        f"#   category + country match → 100  |  category only → 60  |  no match → 0\n"
        f"\n"
        f"# Grade tolerance filter (applied after scoring)\n"
        f"exact   = [c for c in candidates if c['grade_score'] >= 100]\n"
        f"suggest = [c for c in candidates if 70 <= c['grade_score'] < 100]\n"
        f"# If no exact grade match, ±1 level candidates are surfaced as suggestions\n"
        f"\n"
        f"# ── Results ─────────────────────────────────────────────────────────\n"
        f"# P1 NE (bench):  {len(p1_scored):>3} matched\n"
        f"# P2 BE (soon):   {len(p2_scored):>3} matched\n"
        f"# P3 NI (intern): {len(p3_scored):>3} matched\n"
        f"# Total evaluated: {total_evaluated}\n"
    )

    # Log execution script to server logs (not sent to frontend)
    logger.info("SMART MATCH EXECUTION SCRIPT:\n%s", execution_code)

    return {
        "priority_1_available_bench": p1_scored,
        "priority_2_future_bench": p2_scored,
        "priority_3_non_billable_internal": p3_scored,
        "total_candidates_evaluated": int(total_evaluated),
        "execution_note": (
            f"Evaluated {len(p1_rows)} NE bench, {len(p2_rows)} BE (releasing <=30d), "
            f"{len(ni_rows)} NI internal. "
            f"Grade matching uses IS-normalised levels (+/-1 level tolerance applied)."
        ),
    }
