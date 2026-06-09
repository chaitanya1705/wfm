"""
match_engine.py — Deterministic Talent Matchmaker + Gap Detection.
All scoring, filtering, and ranking is done in pure Python/Pandas.
No LLM involvement in scoring decisions.
"""

import pandas as pd
import numpy as np
from core.data_loader import (
    get_store, DataStore,
    C_EMPLID, C_EMP_NAME, C_EMP_EMAIL, C_GRADE, C_EMP_STATUS, C_TASK_TYPE,
    C_DEPT_ID, C_SL, C_SSL, C_PSSL, C_ALLOC_PCT, C_TOTAL_ALLOC,
    C_BENCH_AGING, C_TOTAL_EXP, C_PROJ_ROLE,
    K_EMP_ID, K_LEAF_SKILL, K_SKILL_RATING, K_EXPERIENCE,
    K_ENDORSEMENT, K_SKILL_TYPE,
    SENIORITY_ORDER, derive_seniority,
)

# ---------------------------------------------------------------------------
# Match Score Constants
# ---------------------------------------------------------------------------
W_SKILL_OVERLAP = 0.40
W_SKILL_RATING = 0.20
W_EXPERIENCE = 0.20
W_SENIORITY = 0.20
BENCH_BONUS = 10
HIGH_ALLOC_PENALTY = -15  # applied when total alloc > 50
MATCH_THRESHOLD = 70  # minimum score to be considered viable


# ---------------------------------------------------------------------------
# Core Matching Logic
# ---------------------------------------------------------------------------
def _compute_skill_overlap(employee_skills: pd.DataFrame, required_skills: list) -> tuple:
    """
    Compute skill overlap % and average skill rating for matched skills.
    Returns (overlap_pct, avg_rating, matched_skills, missing_skills).
    """
    if not required_skills:
        return (100.0, 4.0, [], [])

    emp_skills_lower = set(employee_skills["Leaf_Skill_Lower"].tolist()) if len(employee_skills) > 0 else set()
    # Also check skill sub-group and skill group for broader matching
    emp_subgroups = set()
    emp_groups = set()
    if len(employee_skills) > 0:
        emp_subgroups = set(employee_skills["Skill Sub-Group"].str.lower().str.strip().dropna().tolist())
        emp_groups = set(employee_skills["Skill Group"].str.lower().str.strip().dropna().tolist())

    required_lower = [s.lower().strip() for s in required_skills]

    matched = []
    missing = []
    matched_ratings = []

    for req_skill in required_lower:
        # Direct match on leaf skill
        if req_skill in emp_skills_lower:
            matched.append(req_skill)
            # Get the rating for this skill
            skill_row = employee_skills[employee_skills["Leaf_Skill_Lower"] == req_skill]
            if len(skill_row) > 0:
                matched_ratings.append(int(skill_row.iloc[0][K_SKILL_RATING]))
            else:
                matched_ratings.append(1)
        # Broader match: check sub-group or group
        elif req_skill in emp_subgroups or req_skill in emp_groups:
            matched.append(req_skill)
            matched_ratings.append(2)  # partial match gets lower rating
        # Substring match (e.g., "java" matches "java 8+")
        elif any(req_skill in s for s in emp_skills_lower) or any(s in req_skill for s in emp_skills_lower if len(s) > 3):
            matched.append(req_skill)
            matched_ratings.append(2)
        else:
            missing.append(req_skill)

    overlap_pct = (len(matched) / len(required_lower)) * 100 if required_lower else 100
    avg_rating = np.mean(matched_ratings) if matched_ratings else 0

    return (overlap_pct, avg_rating, matched, missing)


def _compute_experience_alignment(emp_exp: float, req_exp_mid: float) -> float:
    """Compute experience alignment score (0-100)."""
    if req_exp_mid <= 0:
        return 100.0  # no requirement
    ratio = min(emp_exp / req_exp_mid, 1.5)  # cap at 1.5x
    if ratio >= 1.0:
        return 100.0
    return ratio * 100.0


def _compute_seniority_match(emp_seniority: str, req_seniority: str) -> float:
    """Compute seniority alignment score (0-100)."""
    emp_ord = SENIORITY_ORDER.get(emp_seniority, 1)
    req_ord = SENIORITY_ORDER.get(req_seniority, 1)
    diff = abs(emp_ord - req_ord)
    if diff == 0:
        return 100.0
    elif diff == 1:
        return 50.0
    else:
        return 0.0


def compute_match_score(
    employee_skills: pd.DataFrame,
    required_skills: list,
    emp_total_exp: float,
    req_exp_mid: float,
    emp_seniority: str,
    req_seniority: str,
    is_bench: bool,
    total_alloc: float,
) -> dict:
    """
    Compute the deterministic match score for one employee against one requirement.
    Returns dict with score breakdown.
    """
    # Skill overlap
    overlap_pct, avg_rating, matched_skills, missing_skills = _compute_skill_overlap(
        employee_skills, required_skills
    )

    # Skill rating weight (normalized to 0-100)
    skill_rating_weight = (avg_rating / 4.0) * 100 if avg_rating > 0 else 0

    # Experience alignment
    exp_alignment = _compute_experience_alignment(emp_total_exp, req_exp_mid)

    # Seniority match
    seniority_score = _compute_seniority_match(emp_seniority, req_seniority)

    # Weighted score
    raw_score = (
        W_SKILL_OVERLAP * overlap_pct +
        W_SKILL_RATING * skill_rating_weight +
        W_EXPERIENCE * exp_alignment +
        W_SENIORITY * seniority_score
    )

    # Adjustments
    if is_bench:
        raw_score += BENCH_BONUS
    if total_alloc > 50:
        raw_score += HIGH_ALLOC_PENALTY

    # Cap at 100
    final_score = max(0, min(100, round(raw_score, 1)))

    return {
        "match_score": final_score,
        "skill_overlap_pct": round(overlap_pct, 1),
        "skill_rating_weight": round(skill_rating_weight, 1),
        "experience_alignment": round(exp_alignment, 1),
        "seniority_match": round(seniority_score, 1),
        "bench_bonus": BENCH_BONUS if is_bench else 0,
        "alloc_penalty": HIGH_ALLOC_PENALTY if total_alloc > 50 else 0,
        "matched_skills": [s.title() for s in matched_skills],
        "missing_skills": [s.title() for s in missing_skills],
    }


# ---------------------------------------------------------------------------
# Candidate Search & Ranking
# ---------------------------------------------------------------------------
def _get_candidates(
    store: DataStore,
    department_id: str,
    sl: str = "",
    domain: str = "",
    expand_search: bool = False,
) -> tuple:
    """
    Get candidate employees with tiered search.
    Returns (candidates_df, is_cross_department).
    """
    # Step 1: Same department
    candidates = store.get_employees_by_department(department_id)

    if len(candidates) == 0 and sl:
        # Same SL cluster
        candidates = store.get_employees_by_sl(sl)
        if len(candidates) > 0:
            return candidates, True

    if len(candidates) == 0 or (expand_search and len(candidates) < 5):
        # Org-wide fallback
        return store.ris.copy(), True

    return candidates, False


def run_matching(demand: dict, priority_filter: str = "bench") -> dict:
    """
    Run the 3-tier matching pipeline for a decoded demand.

    Priority tiers:
      P1 — Available Bench (Task Type == NE): immediately available, 0% allocation
      P2 — Future Bench (Task Type == BE, Resource End Date <= today+30d)
      P3 — Non-Billable Internal (Task Type == NI) with >=1 matching skill

    Match Score = Skills×50% + Grade×30% + Location×20%
    Viable = P1 + P2 count (genuinely available for deployment).
    """
    from agents.config import normalize_to_is_grade
    from agents.smart_matcher.script_executor import run_smart_match

    store = get_store()

    if "error" in demand:
        return demand

    reqs = demand.get("requirements", [{}])
    req = reqs[0] if reqs else {}
    department_id = demand.get("department_id", "")
    sl = demand.get("sl", "")
    domain = demand.get("domain_id", "")
    required_skills = req.get("skills", [])
    req_seniority = req.get("seniority", "Mid")
    req_qty = req.get("qty", 1)
    demand_grade_raw = req.get("grade", "")
    demand_grade_norm = normalize_to_is_grade(demand_grade_raw)

    # Run 3-tier smart match (org-wide, NE/BE/NI tiered)
    smart_result = run_smart_match({
        "required_skills": required_skills,
        "normalized_grade": demand_grade_norm,
        "location_category": demand.get("location_category", ""),
        "country": demand.get("country", ""),
        "grade": demand_grade_raw,
    })

    # Build RIS row lookup for enrichment (email, dept, sl, exp, project)
    ris_lookup: dict = {}
    for _, row in store.ris.iterrows():
        eid = str(row.get(C_EMPLID, ""))
        if eid:
            ris_lookup[eid] = row

    def _enrich(candidate: dict, priority: int) -> dict:
        eid = candidate["employee_id"]
        row = ris_lookup.get(eid)
        total_exp = 0.0
        if row is not None:
            total_exp = round(float(row.get(C_TOTAL_EXP, 0) or 0), 1)
        return {
            "employee_id": eid,
            "employee_name": candidate["employee_name"],
            "email": str(row.get(C_EMP_EMAIL, "")) if row is not None else "",
            "grade": candidate["grade"],
            "normalized_grade": candidate.get("normalized_grade", ""),
            "department": str(row.get(C_SSL, "")) if row is not None else "",
            "sl": str(row.get(C_SL, "")) if row is not None else "",
            "seniority": derive_seniority(total_exp),
            "city": candidate.get("city", ""),
            "location_category": candidate.get("location_category", ""),
            "country": candidate.get("country", ""),
            "total_experience": total_exp,
            "bench_status": candidate["task_type"] == "NE",
            "bench_aging_days": candidate["bench_aging_days"],
            "allocation_percent": candidate["total_allocation_pct"],
            "current_project": str(row.get(C_PROJ_ROLE, "")) if row is not None else "",
            "priority_tier": priority,
            # Score components (use smart_matcher values)
            "match_score": candidate["match_score"],
            "skill_overlap_pct": candidate["skill_score"],
            "skill_rating_weight": candidate["skill_score"],
            "experience_alignment": 100.0,
            "seniority_match": 100.0,
            "bench_bonus": 0,
            "alloc_penalty": 0,
            "matched_skills": candidate["matched_skills"],           # exact → green
            "close_matched_skills": candidate.get("close_matched_skills", []),  # related → yellow
            "missing_skills": candidate["missing_skills"],          # none → red
            "grade_score": candidate["grade_score"],
            "location_score": candidate["location_score"],
        }

    p1 = [_enrich(c, 1) for c in smart_result.get("priority_1_available_bench", [])]
    p2 = [_enrich(c, 2) for c in smart_result.get("priority_2_future_bench", [])]
    p3 = [_enrich(c, 3) for c in smart_result.get("priority_3_non_billable_internal", [])]

    all_candidates = p1 + p2 + p3
    viable_count = len(p1) + len(p2)  # P1 + P2 are genuinely deployable

    # Determine strategy
    if p1:
        strategy = "BENCH_FIRST"
    elif p2:
        strategy = "FUTURE_BENCH"
    elif p3:
        strategy = "INTERNAL_DEPLOY"
    else:
        strategy = "EXTERNAL_HIRE"

    gap_analysis = _generate_gap_analysis(
        viable_count=viable_count,
        req_qty=req_qty,
        results=all_candidates,
        required_skills=required_skills,
        req_seniority=req_seniority,
        department_id=department_id,
        is_cross_dept=True,  # 3-tier always searches org-wide
    )

    return {
        "so_id": demand.get("so_id", ""),
        "project_id": demand.get("project_id", ""),
        "department_id": department_id,
        "domain_id": domain,
        "urgency": demand.get("urgency", "MEDIUM"),
        "allocation_strategy": strategy,
        "is_cross_department": True,
        "total_candidates_evaluated": smart_result.get("total_candidates_evaluated", 0),
        "viable_candidates": viable_count,
        "required_quantity": req_qty,
        "matches": all_candidates[:20],
        "gap_analysis": gap_analysis,
    }


# ---------------------------------------------------------------------------
# Gap Detection
# ---------------------------------------------------------------------------
def _generate_gap_analysis(
    viable_count: int,
    req_qty: int,
    results: list,
    required_skills: list,
    req_seniority: str,
    department_id: str,
    is_cross_dept: bool,
) -> dict:
    """Generate gap analysis based on match results."""

    has_critical_gap = viable_count < req_qty
    gap_types = []
    recommendation = "INTERNAL_DEPLOY"
    description = "Strong internal bench match available."

    if not has_critical_gap:
        return {
            "has_critical_gap": False,
            "gap_types": [],
            "recommendation": recommendation,
            "description": description,
            "shortfall": 0,
        }

    shortfall = req_qty - viable_count

    # Analyze why gap exists
    # Check for near-matches (60-70 score)
    near_matches = [r for r in results if 60 <= r["match_score"] < MATCH_THRESHOLD]

    # Check seniority gap
    if results:
        seniority_matches = [r for r in results if r["seniority"] == req_seniority]
        if not seniority_matches:
            gap_types.append(f"No {req_seniority}-level resources in department")

    # Check skill gaps
    if results:
        all_missing = set()
        for r in results[:10]:
            all_missing.update(r.get("missing_skills", []))
        if all_missing:
            gap_types.append(f"Skills not available: {', '.join(list(all_missing)[:5])}")

    # Check allocation blocking
    alloc_blocked = [r for r in results if r["match_score"] >= 60 and r["allocation_percent"] >= 100]
    if alloc_blocked:
        gap_types.append("Allocation constraints blocking staffing")

    # Determine recommendation
    if near_matches and len(near_matches) >= shortfall:
        recommendation = "UPSKILL_TRAINING"
        description = f"{len(near_matches)} near-match candidates (score 60-70) available for upskilling."
    elif is_cross_dept and viable_count > 0:
        recommendation = "CROSS_DEPLOY"
        description = f"Partial internal match available. Cross-department deployment needed for {shortfall} remaining positions."
    elif viable_count == 0 and not near_matches:
        recommendation = "EXTERNAL_HIRE"
        description = f"No viable internal candidates. External hiring recommended for {req_qty} positions."
    else:
        recommendation = "CROSS_DEPLOY"
        description = f"Internal shortfall of {shortfall}. Consider cross-department search or external hire."

    if not gap_types:
        gap_types.append("Insufficient quantity of matching candidates")

    return {
        "has_critical_gap": True,
        "gap_types": gap_types,
        "recommendation": recommendation,
        "description": description,
        "shortfall": shortfall,
        "near_match_count": len(near_matches),
    }
