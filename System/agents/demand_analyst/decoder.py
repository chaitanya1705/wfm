"""
demand_engine.py — Demand Signal Decoder.
Converts SOAgeing rows into structured workforce requirement JSON.
Also supports raw text demand parsing via keyword extraction.
"""

from core.data_loader import (
    get_store, S_SO_ID, S_DEPT, S_SL, S_PROJ_ID, S_ROLE, S_TECH,
    S_PRI_SKILL, S_SEC_SKILL, S_QUANTITY, S_ALLOC, S_START, S_END,
    S_EXP, S_PRIORITY, S_GRADE, S_DOMAIN, S_STATUS,
    S_PROJ_SSL, S_PROJ_SL, S_RES_SL, S_RES_SSL, S_CUSTOMER,
    seniority_from_range, _parse_experience_range
)
import pandas as pd
import re


# ---------------------------------------------------------------------------
# Priority → Urgency mapping
# ---------------------------------------------------------------------------
URGENCY_MAP = {
    "High": "HIGH",
    "Medium": "MEDIUM",
    "Low": "LOW",
}


def _compute_confidence(row: dict) -> float:
    """Compute a confidence score based on data completeness (0-1)."""
    fields = [
        S_PRI_SKILL, S_ROLE, S_EXP, S_START, S_END,
        S_DEPT, S_QUANTITY, S_ALLOC, S_PRIORITY
    ]
    filled = sum(1 for f in fields if pd.notna(row.get(f, None)) and str(row.get(f, "")).strip())
    return round(filled / len(fields), 2)


def _safe_str(val) -> str:
    """Convert to string safely, return empty string for NaN."""
    if pd.isna(val):
        return ""
    return str(val).strip()


def _parse_duration_months(start_str: str, end_str: str) -> int:
    """Estimate duration in months from start/end date strings."""
    try:
        start = pd.to_datetime(start_str)
        end = pd.to_datetime(end_str)
        delta = (end - start).days
        return max(1, round(delta / 30))
    except Exception:
        return 12  # default 12 months


def _extract_skills(primary: str, secondary: str) -> list:
    """Extract skill list from primary and secondary descriptions."""
    skills = []
    for s in [primary, secondary]:
        s = _safe_str(s)
        if s:
            # Split on comma, strip whitespace
            parts = [p.strip() for p in s.split(",") if p.strip()]
            skills.extend(parts)
    # Deduplicate while preserving order
    seen = set()
    unique = []
    for sk in skills:
        key = sk.lower()
        if key not in seen:
            seen.add(key)
            unique.append(sk)
    return unique


# ---------------------------------------------------------------------------
# Core decoder
# ---------------------------------------------------------------------------
def decode_so_demand(so_id: str) -> dict:
    """
    Decode a specific SO demand row into a structured requirement.
    Returns the full orchestration-ready JSON format.
    """
    store = get_store()
    row = store.get_demand(str(so_id))
    if row is None:
        return {"error": f"SO ID {so_id} not found", "so_id": so_id}

    skills = _extract_skills(
        row.get(S_PRI_SKILL, ""),
        row.get(S_SEC_SKILL, "")
    )

    seniority = seniority_from_range(_safe_str(row.get(S_EXP, "")))
    exp_lo, exp_hi = _parse_experience_range(_safe_str(row.get(S_EXP, "")))
    duration = _parse_duration_months(
        _safe_str(row.get(S_START, "")),
        _safe_str(row.get(S_END, ""))
    )
    confidence = _compute_confidence(row)

    # Determine department: prefer Project Based SSL, fallback to Department
    department = _safe_str(row.get(S_PROJ_SSL, "")) or _safe_str(row.get(S_DEPT, ""))
    sl = _safe_str(row.get(S_PROJ_SL, "")) or _safe_str(row.get(S_SL, ""))
    domain = _safe_str(row.get(S_DOMAIN, ""))

    return {
        "so_id": str(so_id),
        "project_id": _safe_str(row.get(S_PROJ_ID, "")),
        "department_id": department,
        "sl": sl,
        "domain_id": domain,
        "customer": _safe_str(row.get(S_CUSTOMER, "")),
        "status": _safe_str(row.get(S_STATUS, "")),
        "urgency": URGENCY_MAP.get(_safe_str(row.get(S_PRIORITY, "")), "MEDIUM"),
        "requirements": [
            {
                "role": _safe_str(row.get(S_ROLE, "")),
                "qty": int(row.get(S_QUANTITY, 1)),
                "skills": skills,
                "primary_skill": _safe_str(row.get(S_PRI_SKILL, "")),
                "secondary_skill": _safe_str(row.get(S_SEC_SKILL, "")),
                "technology": _safe_str(row.get(S_TECH, "")),
                "seniority": seniority,
                "experience_range": f"{exp_lo} to {exp_hi}",
                "grade": _safe_str(row.get(S_GRADE, "")),
                "allocation_required": int(row.get(S_ALLOC, 100)),
                "start_date": _safe_str(row.get(S_START, "")),
                "end_date": _safe_str(row.get(S_END, "")),
                "duration_months": duration,
                "confidence_score": confidence,
            }
        ],
    }


def decode_raw_demand(text: str, department_id: str = "", domain_id: str = "") -> dict:
    """
    Parse a raw text demand signal using keyword extraction.
    This is a lightweight parser — LLM reasoning layer can enhance this.
    """
    text_lower = text.lower()

    # Extract role keywords
    role_keywords = {
        "architect": "ARCHITECT",
        "developer": "GDC_DEVELOPER",
        "senior developer": "GDC_SR_DEV",
        "tester": "TESTER",
        "consultant": "CONSULTANT",
        "project manager": "PROJECT MANAGER",
        "team lead": "TEAM LEAD",
        "business analyst": "BUSINESS ANALYS",
        "data engineer": "DATA MODELER",
        "devops": "GDC_DEVELOPER",
        "support": "GDC_SUPPORT",
    }
    role = "TEAMMEMBER"
    for kw, mapped in role_keywords.items():
        if kw in text_lower:
            role = mapped
            break

    # Extract skills (look for known technology keywords)
    store = get_store()
    known_skills = set(store.skills["Leaf_Skill_Lower"].unique())
    words = re.split(r"[,;/\s]+", text_lower)
    bigrams = [f"{words[i]} {words[i+1]}" for i in range(len(words)-1)]
    matched_skills = []
    for token in words + bigrams:
        if token in known_skills:
            matched_skills.append(token.title())
    if not matched_skills:
        # Fallback: extract capitalized words as potential skills
        caps = re.findall(r"\b[A-Z][A-Za-z0-9+#.]+\b", text)
        matched_skills = caps[:5] if caps else ["General"]

    # Experience / seniority
    seniority = "Mid"
    exp_match = re.search(r"(\d+)\s*(?:to|-)\s*(\d+)\s*(?:years?|yrs?)", text_lower)
    if exp_match:
        lo, hi = float(exp_match.group(1)), float(exp_match.group(2))
        mid = (lo + hi) / 2
        from core.data_loader import derive_seniority
        seniority = derive_seniority(mid)
    elif "senior" in text_lower or "principal" in text_lower:
        seniority = "Senior"
    elif "junior" in text_lower:
        seniority = "Junior"

    # Quantity
    qty_match = re.search(r"(\d+)\s*(?:resources?|people|engineers?|developers?|members?)", text_lower)
    qty = int(qty_match.group(1)) if qty_match else 1

    # Priority
    urgency = "MEDIUM"
    if any(w in text_lower for w in ["urgent", "critical", "asap", "high priority"]):
        urgency = "HIGH"
    elif any(w in text_lower for w in ["low priority", "nice to have"]):
        urgency = "LOW"

    return {
        "so_id": "RAW_SIGNAL",
        "project_id": "",
        "department_id": department_id,
        "sl": "",
        "domain_id": domain_id,
        "customer": "",
        "status": "Active",
        "urgency": urgency,
        "requirements": [
            {
                "role": role,
                "qty": qty,
                "skills": matched_skills,
                "primary_skill": matched_skills[0] if matched_skills else "",
                "secondary_skill": matched_skills[1] if len(matched_skills) > 1 else "",
                "technology": "",
                "seniority": seniority,
                "experience_range": "",
                "grade": "",
                "allocation_required": 100,
                "start_date": "",
                "end_date": "",
                "duration_months": 6,
                "confidence_score": 0.5,
            }
        ],
    }


def list_demands(
    department: str = None,
    priority: str = None,
    status: str = None,
    limit: int = 100,
    offset: int = 0,
) -> dict:
    """List SO demands with optional filters, returns paginated results."""
    store = get_store()
    df = store.soageing.copy()

    if department:
        df = df[
            (df[S_DEPT].str.upper() == department.upper()) |
            (df[S_PROJ_SSL].fillna("").str.upper() == department.upper())
        ]
    if priority:
        df = df[df[S_PRIORITY].str.upper() == priority.upper()]
    if status:
        df = df[df[S_STATUS].str.upper() == status.upper()]

    total = len(df)
    df = df.iloc[offset:offset + limit]

    demands = []
    for _, row in df.iterrows():
        skills = _extract_skills(
            row.get(S_PRI_SKILL, ""),
            row.get(S_SEC_SKILL, "")
        )
        demands.append({
            "so_id": str(row[S_SO_ID]),
            "status": _safe_str(row.get(S_STATUS, "")),
            "department": _safe_str(row.get(S_DEPT, "")),
            "sl": _safe_str(row.get(S_SL, "")),
            "project_id": _safe_str(row.get(S_PROJ_ID, "")),
            "role": _safe_str(row.get(S_ROLE, "")),
            "primary_skill": _safe_str(row.get(S_PRI_SKILL, "")),
            "skills": skills,
            "quantity": int(row.get(S_QUANTITY, 1)),
            "priority": _safe_str(row.get(S_PRIORITY, "")),
            "experience": _safe_str(row.get(S_EXP, "")),
            "seniority": row.get("Seniority", "Mid"),
            "start_date": _safe_str(row.get(S_START, "")),
            "customer": _safe_str(row.get(S_CUSTOMER, "")),
            "domain": _safe_str(row.get(S_DOMAIN, "")),
            "pm_psid": _safe_str(row.get("PSID of Hiring Manager", "")),
            "pm_name": _safe_str(row.get("PSID of Hiring Manager Name", "")),
        })

    return {"total": total, "offset": offset, "limit": limit, "demands": demands}
