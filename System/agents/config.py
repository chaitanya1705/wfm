"""
config.py — LLM and agent configuration.
"""

import os
from pathlib import Path
from dotenv import load_dotenv
from langchain_openai import ChatOpenAI
from tenacity import (
    retry,
    stop_after_attempt,
    wait_exponential,
    retry_if_exception_type,
    before_sleep_log,
)
import openai
import logging

_log = logging.getLogger("nexus.llm")

# Load .env from System directory
_env_path = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(_env_path)

# ---------------------------------------------------------------------------
# Model Configuration
# ---------------------------------------------------------------------------
MODEL_NAME = os.environ.get("OPENAI_MODEL", "gpt-4o-mini-2024-07-18")
TEMPERATURE = 0.3
MAX_TOKENS = 2048

# ---------------------------------------------------------------------------
# Grade → Seniority Mapping (from SOAgeing Grade field)
# ---------------------------------------------------------------------------
GRADE_SENIORITY_MAP = {
    # SO demand grades
    "IS1": {"level": 1, "label": "Junior"},
    "IS2": {"level": 2, "label": "Mid-Junior"},
    "IS3": {"level": 3, "label": "Mid"},
    "IS4": {"level": 4, "label": "Mid-Senior"},
    "IS5": {"level": 5, "label": "Senior"},
    "ISA": {"level": 2, "label": "Associate-A"},
    "ISB": {"level": 2, "label": "Associate-B"},
    "ISC": {"level": 3, "label": "Associate-C"},
    "DT1": {"level": 1, "label": "Delivery-1"},
    "DT2": {"level": 2, "label": "Delivery-2"},
    "DT4": {"level": 4, "label": "Delivery-4"},
    "3PT": {"level": 1, "label": "Third-Party"},
    # Common RIS employee grades
    "LN4": {"level": 2, "label": "LN-4"},
    "LN5": {"level": 3, "label": "LN-5"},
    "LN6": {"level": 4, "label": "LN-6"},
    "P2C": {"level": 2, "label": "P2C"},
    "P3A": {"level": 3, "label": "P3A"},
    "BC3": {"level": 3, "label": "BC-3"},
    "BC5": {"level": 3, "label": "BC-5"},
    "BC6": {"level": 4, "label": "BC-6"},
    "DM6": {"level": 5, "label": "DM-6"},
    "DP4": {"level": 4, "label": "DP-4"},
    "GAP": {"level": 1, "label": "GAP"},
    "I5+": {"level": 5, "label": "I5+"},
    "L5+": {"level": 5, "label": "L5+"},
    "3PS": {"level": 1, "label": "Third-Party-S"},
}

# ---------------------------------------------------------------------------
# Full Grade → IS Grade Normalisation
# All employee/demand grades are mapped to a canonical IS grade string
# before any grade comparison or scoring.
# ---------------------------------------------------------------------------
GRADE_TO_IS: dict[str, str] = {
    # BC grades
    "BC1": "IS3",  "BC2": "IS4",  "BC3": "IS5",  "BC4": "IS5+",
    "BC5": "IS6+", "BC6": "IS7+", "BC7": "IS8",
    # IS grades — identity
    "IS1": "IS1",  "IS2": "IS2",  "IS3": "IS3",  "IS4": "IS4",
    "IS5": "IS5",  "IS5+": "IS5+", "IS6": "IS6", "IS6+": "IS6+",
    "IS7": "IS7",  "IS7+": "IS7+", "IS8": "IS8", "IS9": "IS9",
    "IS9+": "IS9+",
    # ISA-ISE → ISA & Below
    "ISA": "ISA & Below", "ISB": "ISA & Below", "ISC": "ISA & Below",
    "ISD": "ISA & Below", "ISE": "ISA & Below",
    # SP grades
    "SPA": "IS7",  "SPB": "IS8",
    # MD
    "MD": "MD",
    # I+/L+ grades
    "I5+": "IS5+", "I6+": "IS6+", "I7+": "IS7+",
    "I8+": "IS8+", "I9+": "IS9+",
    "L5+": "IS5+", "L6+": "IS6+", "L7+": "IS7+",
    "L9+": "IS9+",
    # LN grades
    "LN4": "IS4",  "LN5": "IS5",  "LN6": "IS6",  "LN7": "IS7",
    "LN8": "IS8",  "LN9": "IS9",
    # Contract grades
    "3PT": "Contract", "FTE": "Contract", "GAP": "Contract",
    "LN": "Contract",  "RTN": "Contract", "INT": "Contract",
    "3PS": "Contract", "BZ1": "Contract", "BZ2": "Contract",
    "BZ3": "Contract", "BZ4": "Contract", "BZ5": "Contract",
    "BZ6": "Contract",
    # DP grades
    "DP1": "IS2",  "DP2": "IS3",  "DP3": "IS4",  "DP4": "IS5",
    "DP5": "IS6",
    # DM grades
    "DM1": "IS3",  "DM2": "IS5",  "DM3": "IS5+", "DM4": "IS6",
    "DM5": "IS6+", "DM6": "IS7",  "DM7": "IS8",  "DM8": "IS9",
    # DS grades
    "DS1": "ISA & Below", "DS2": "IS1", "DS4": "IS3",
    # DT grades
    "DT1": "IS1",  "DT2": "IS2",  "DT3": "IS3",  "DT4": "IS4",
    "DT5": "IS5",  "DT6": "IS5+", "DT7": "IS6",
    # P grades
    "P1": "IS5",   "P2": "IS5+",  "P3": "IS6",   "P4": "IS6+",
    "P5": "IS7",
    "P2A": "IS3",  "P2B": "IS3",  "P2C": "IS3",
    "P3A": "IS4",  "P3B": "IS4",
    # C grades
    "C1": "IS3",   "C2": "IS4",
    # DE grades
    "DE1": "IS1",  "DE2": "IS2",
    # CF
    "CF": "ISA & Below",
}

# IS grade numeric levels (used for grade scoring comparisons)
IS_GRADE_LEVEL: dict[str, float] = {
    "ISA & Below": 0.0,
    "IS1": 1.0,  "IS2": 2.0,  "IS3": 3.0,  "IS4": 4.0,
    "IS5": 5.0,  "IS5+": 5.5,
    "IS6": 6.0,  "IS6+": 6.5,
    "IS7": 7.0,  "IS7+": 7.5,
    "IS8": 8.0,  "IS8+": 8.5,
    "IS9": 9.0,  "IS9+": 9.5,
    "MD": 10.0,
    "Contract": -1.0,
}


def normalize_to_is_grade(grade: str) -> str:
    """Map any grade code to its canonical IS grade string."""
    g = str(grade).strip().upper()
    return GRADE_TO_IS.get(g, grade)  # return original if not in map


def is_grade_level(grade: str) -> float:
    """
    Return the numeric level for a grade (after IS normalisation).
    Used for grade-match scoring.
    """
    is_grade = normalize_to_is_grade(grade)
    if is_grade in IS_GRADE_LEVEL:
        return IS_GRADE_LEVEL[is_grade]
    # Fallback: try to find the IS grade directly in the level map
    g_upper = str(grade).strip().upper()
    if g_upper in IS_GRADE_LEVEL:
        return IS_GRADE_LEVEL[g_upper]
    return 3.0  # default to IS3 mid-level


def grade_score_normalised(demand_grade: str, employee_grade: str) -> float:
    """
    Compute grade alignment score (0–100) using IS-normalised grades.
    Diff 0 → 100, diff 1 → 70, diff 2 → 40, diff 3+ → 10.
    Contract grades are always scored 0 (non-comparable).
    """
    d_norm = normalize_to_is_grade(demand_grade)
    e_norm = normalize_to_is_grade(employee_grade)
    if "Contract" in (d_norm, e_norm):
        return 0.0
    d_level = IS_GRADE_LEVEL.get(d_norm, 3.0)
    e_level = IS_GRADE_LEVEL.get(e_norm, 3.0)
    diff = abs(d_level - e_level)
    if diff == 0:
        return 100.0
    elif diff <= 1:
        return 70.0
    elif diff <= 2:
        return 40.0
    else:
        return 10.0


def get_grade_level(grade: str) -> int:
    """Get numeric seniority level from grade code. Higher = more senior."""
    grade = str(grade).strip().upper()
    info = GRADE_SENIORITY_MAP.get(grade)
    if info:
        return info["level"]
    # Fallback: try to extract numeric part
    import re
    nums = re.findall(r"\d+", grade)
    if nums:
        return min(int(nums[0]), 5)
    return 2  # default mid


def grade_match_score(demand_grade: str, employee_grade: str) -> float:
    """
    Compute grade alignment score (0-100).
    Perfect match = 100, 1 level diff = 60, 2+ levels = 20.
    """
    d_level = get_grade_level(demand_grade)
    e_level = get_grade_level(employee_grade)
    diff = abs(d_level - e_level)
    if diff == 0:
        return 100.0
    elif diff == 1:
        return 60.0
    elif diff == 2:
        return 30.0
    else:
        return 10.0


def get_llm() -> ChatOpenAI:
    """Get configured LLM instance with model fallback and 60s timeout."""
    api_key = os.environ.get("OPENAI_API_KEY", "")
    models_to_try = [MODEL_NAME, "gpt-4o-mini-2024-07-18"]
    for model in models_to_try:
        try:
            llm = ChatOpenAI(
                model=model,
                temperature=TEMPERATURE,
                max_tokens=MAX_TOKENS,
                api_key=api_key,
                request_timeout=60,
            )
            return llm
        except Exception:
            continue
    return ChatOpenAI(
        model="gpt-4o-mini-2024-07-18",
        temperature=TEMPERATURE,
        max_tokens=MAX_TOKENS,
        api_key=api_key,
        request_timeout=60,
    )


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=2, max=10),
    retry=retry_if_exception_type((
        openai.RateLimitError,
        openai.APIConnectionError,
        openai.APITimeoutError,
    )),
    before_sleep=before_sleep_log(_log, logging.WARNING),
    reraise=True,
)
def invoke_llm(llm: ChatOpenAI, messages: list):
    """
    Invoke LLM with automatic retry on transient errors.
    Retries up to 3 times with exponential backoff (2s → 4s → 8s).
    Only retries on rate limits, connection errors, and timeouts.
    """
    return llm.invoke(messages)
