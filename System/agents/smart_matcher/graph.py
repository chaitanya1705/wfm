"""
graph.py — 3-node LangGraph agent for schema-aware demand matching.

Node 1: analyze_demand
    LLM reads the SO record + schema description → extracts structured requirements.
    Never sees raw employee rows.

Node 2: map_skills
    Pulls all unique Leaf Skill names from the skills table.
    LLM maps each required skill to the closest skill names that actually exist in the DB.

Node 3: generate_and_run
    LLM writes a Python filter/score snippet using the skill mapping + grade + location.
    The snippet runs against live ris_df / skills_df in a restricted exec context.
    Returns 3-tier priority lists.
"""

import json
import logging
import textwrap
from datetime import datetime, timedelta
from typing import TypedDict, Optional

import pandas as pd
import numpy as np
from langgraph.graph import StateGraph, END

from agents.config import (
    get_llm, invoke_llm, normalize_to_is_grade,
    GRADE_TO_IS, IS_GRADE_LEVEL,
)
from core.data_loader import get_store
from langchain_core.messages import SystemMessage, HumanMessage

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Schema context injected into every LLM prompt (no raw data ever sent)
# ---------------------------------------------------------------------------
RIS_SCHEMA = """
RIS Employee table columns (use these exact names in generated code as ris_df columns):
  Emplid, Employee Name, Grade, Task Type, Resource End Date, Location Category,
  Country, City, Total Allocation %, Bench aging, TalentX - Core Skill,
  TalentX Primary & Secondary Skills, Department ID, SL/IND_CLUSTER, SSL/POD

Key values for Task Type:
  NE = Available Bench (0% alloc, immediately available)
  BE = Future Bench    (releasing from project, check Resource End Date)
  NI = Non-Billable Internal

Skills table columns (use as skills_df):
  Employee ID, Leaf Skill, Skill Category, Skill Group, Skill Sub-Group,
  Skill Rating, Experience, Endorsement Status
"""

GRADE_CONTEXT = f"""
Grade normalisation dict (GRADE_TO_IS) maps raw grade → IS grade string.
IS grade numeric levels (IS_GRADE_LEVEL): {json.dumps(IS_GRADE_LEVEL, indent=0)}

Scoring weights: Skills 50% + Grade 30% + Location 20% = match_score (0-100).
Grade score: diff 0 → 100, diff 1 → 70, diff 2 → 40, diff 3+ → 10.
Location score: category+country match → 100, category only → 60, no match → 0, no pref → 60.
"""

# ---------------------------------------------------------------------------
# State
# ---------------------------------------------------------------------------
class SmartMatchState(TypedDict):
    so_details: dict

    # Node 1 outputs
    required_skills: list
    normalized_grade: str
    raw_grade: str
    location_category: str
    country: str
    city: str
    quantity: int

    # Node 2 outputs
    unique_db_skills: list          # all unique Leaf Skills in DB
    skill_mapping: dict             # {required_skill: [db_leaf_skills]}

    # Node 3 outputs
    generated_code: str
    priority_1: list
    priority_2: list
    priority_3: list
    total_evaluated: int
    execution_note: str
    error: str


# ---------------------------------------------------------------------------
# Node 1: Analyze demand
# ---------------------------------------------------------------------------
ANALYZE_SYSTEM = f"""You are a workforce demand analyst. You receive a Sales Order (SO) record
and must extract structured matching parameters.

Database schema knowledge:
{RIS_SCHEMA}

Extract and return a JSON object with these keys ONLY:
  required_skills    — list[str]: skills from Primary Skill, Secondary Skill, Technology fields
  grade              — str: raw grade code from the SO (e.g. "IS5", "BC3")
  location_category  — str: "Onsite" | "Offshore" | "Nearshore" | "" if unknown
  country            — str: country requirement or ""
  city               — str: city requirement or ""
  quantity           — int: number of candidates required (default 1)

Respond ONLY with valid JSON. No prose, no markdown fences.
"""


def analyze_demand(state: SmartMatchState) -> SmartMatchState:
    so_text = json.dumps(state["so_details"], indent=2, default=str)
    llm = get_llm()
    try:
        resp = invoke_llm(llm, [
            SystemMessage(content=ANALYZE_SYSTEM),
            HumanMessage(content=f"Extract requirements from:\n\n{so_text}"),
        ])
        raw = resp.content.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        params = json.loads(raw)
    except Exception as e:
        logger.warning("Node 1 LLM failed, using fallback: %s", e)
        params = _fallback_extract(state["so_details"])

    raw_grade = str(params.get("grade", "")).strip()
    return {
        **state,
        "required_skills": params.get("required_skills", []),
        "raw_grade": raw_grade,
        "normalized_grade": normalize_to_is_grade(raw_grade) if raw_grade else "",
        "location_category": params.get("location_category", ""),
        "country": params.get("country", ""),
        "city": params.get("city", ""),
        "quantity": int(params.get("quantity", 1)),
        "error": "",
    }


def _fallback_extract(so: dict) -> dict:
    req = so.get("requirements", [{}])[0] if so.get("requirements") else {}
    return {
        "required_skills": req.get("skills", []),
        "grade": req.get("grade", ""),
        "location_category": "",
        "country": "",
        "city": "",
        "quantity": 1,
    }


# ---------------------------------------------------------------------------
# Skill family expansion dictionary — deterministic pre-filter for map_skills
# Each key is a lowercase "family anchor"; values are keyword fragments that
# indicate membership in that family. Used to narrow the DB skill list sent to
# the LLM so it only sees *genuinely related* skills, not random noise.
# ---------------------------------------------------------------------------
SKILL_FAMILY_EXPANSIONS: dict[str, list[str]] = {
    # Container / orchestration
    "kubernetes": ["kube", "k8s", "helm", "kubectl", "openshift", "rancher", "argo", "container orchestr"],
    "docker":     ["docker", "podman", "container", "dockerfile"],
    # Cloud platforms
    "aws":        ["amazon", "aws", "ec2", "s3", "lambda", "cloudformation", "cloudwatch", "rds", "iam", "eks", "ecs", "sagemaker"],
    "azure":      ["azure", "aks", "arm template", "microsoft cloud", "azure devops"],
    "gcp":        ["google cloud", "gcp", "gke", "bigquery", "dataflow", "cloud run"],
    # Programming languages / frameworks
    "java":       ["java", "spring", "jvm", "hibernate", "maven", "gradle", "jakarta", "jee", "j2ee"],
    "python":     ["python", "django", "flask", "fastapi", "pandas", "numpy", "scipy", "jupyter"],
    "javascript": ["javascript", "js", "node", "typescript", "react", "angular", "vue", "next", "express"],
    "react":      ["react", "redux", "jsx", "nextjs", "gatsby", "react native"],
    "golang":     ["golang", "go lang"],
    "scala":      ["scala", "akka", "spark scala"],
    # Data / AI
    "machine learning": ["ml", "machine learning", "sklearn", "tensorflow", "pytorch", "keras", "xgboost", "model training"],
    "artificial intelligence": ["ai", "artificial intelligence", "nlp", "llm", "deep learning", "neural"],
    "data science": ["data science", "analytics", "statistics", "r lang", "rstudio"],
    "apache spark": ["spark", "pyspark", "databricks", "hadoop", "hive", "kafka"],
    "sql":        ["sql", "postgresql", "mysql", "oracle db", "mssql", "db2", "rdbms", "postgres"],
    # DevOps / IaC
    "devops":     ["devops", "ci/cd", "jenkins", "gitlab", "github actions", "pipeline", "terraform", "ansible", "chef", "puppet"],
    "terraform":  ["terraform", "iac", "infrastructure as code", "pulumi"],
    "ansible":    ["ansible", "configuration management"],
    # ERP / Enterprise
    "sap":        ["sap", "abap", "s4hana", "s/4", "fiori", "bw/4", "hana", "basis", "sap mm", "sap sd", "sap fi", "sap co", "sap pp", "sap integration", "sap btp"],
    "salesforce": ["salesforce", "sfdc", "apex", "lwc", "visualforce", "soql"],
    "servicenow": ["servicenow", "snow", "itsm"],
    "oracle":     ["oracle", "pl/sql", "oracle cloud", "fusion"],
    "microsoft":  ["microsoft", "sharepoint", "power apps", "power bi", "dynamics", "office 365", ".net", "c#", "azure"],
    # Security
    "cybersecurity": ["security", "pentest", "siem", "soc", "iam", "identity", "zero trust", "firewall"],
    # Networking
    "networking": ["network", "ccna", "cisco", "sdwan", "vpn", "routing", "switching"],
}


def _get_family_keywords(skill: str) -> list[str]:
    """Return expansion keywords for a required skill based on family membership."""
    sl = skill.lower().strip()
    # Direct family key match
    if sl in SKILL_FAMILY_EXPANSIONS:
        return SKILL_FAMILY_EXPANSIONS[sl]
    # Partial anchor match: required skill contains a family anchor or vice-versa
    for anchor, kws in SKILL_FAMILY_EXPANSIONS.items():
        if anchor in sl or sl in anchor or any(kw in sl for kw in kws[:3]):
            return kws
    # Fallback: just the skill's own prefix fragments
    tokens = sl.split()
    return [t[:5] for t in tokens if len(t) >= 4]


# ---------------------------------------------------------------------------
# Node 2: Map skills
# ---------------------------------------------------------------------------
MAP_SYSTEM = """You are a strict skills taxonomy expert for an enterprise workforce system.

Your task: given a list of required skills and a list of skills that ACTUALLY EXIST in the employee database, map each required skill to genuinely related database skills.

STRICT rules for "closely related":
  1. EXACT ALIAS — same technology, different name  (e.g. "Kubernetes" ↔ "K8s")
  2. PARENT/CHILD — direct sub-skill or super-skill  (e.g. "Kubernetes" → "Helm", "kubectl")
  3. SAME PRODUCT FAMILY — variants of the same platform  (e.g. "AWS" → "AWS Lambda", "Amazon S3")

NEVER map across unrelated domains:
  - JavaScript is NOT related to Kubernetes
  - Machine Learning is NOT related to Kubernetes
  - Power Apps is NOT related to Kubernetes
  - Apache Spark is NOT related to Kubernetes
  - AWS is NOT related to SAP ABAP

If no DB skill is genuinely related to a required skill → return an empty list [] for that skill.
It is CORRECT and expected to return [] when there are no true relatives in the DB.

Return ONLY a JSON object:
  { "<required_skill>": ["<db_skill_1>", ...], ... }

No prose. No markdown fences. Only JSON.
"""


def map_skills(state: SmartMatchState) -> SmartMatchState:
    store = get_store()
    if not store.skills.empty and "Leaf Skill" in store.skills.columns:
        unique_db_skills = (
            store.skills["Leaf Skill"]
            .dropna()
            .str.strip()
            .unique()
            .tolist()
        )
    else:
        unique_db_skills = []

    required_skills = state.get("required_skills", [])
    if not required_skills or not unique_db_skills:
        return {
            **state,
            "unique_db_skills": unique_db_skills,
            "skill_mapping": {s: [] for s in required_skills},
        }

    # Build a targeted candidate list for each required skill using family expansions.
    # This replaces the previous random-broad-sample approach which caused the LLM
    # to pick semantically unrelated skills as "close matches".
    candidate_set: set[str] = set()
    for req_skill in required_skills:
        keywords = _get_family_keywords(req_skill)
        for db_skill in unique_db_skills:
            db_lower = db_skill.lower()
            if any(kw in db_lower for kw in keywords):
                candidate_set.add(db_skill)

    # If the family expansion found nothing, include skills sharing any 4-char prefix
    # with the required skill itself (last-resort narrow match).
    if not candidate_set:
        for req_skill in required_skills:
            prefix = req_skill.lower()[:5]
            for db_skill in unique_db_skills:
                if prefix in db_skill.lower():
                    candidate_set.add(db_skill)

    skills_for_llm = sorted(candidate_set)
    logger.info(
        "map_skills: %d required skills → %d candidate DB skills for mapping (no random sample)",
        len(required_skills), len(skills_for_llm),
    )

    llm = get_llm()
    if not skills_for_llm:
        # No DB skills are related — skip LLM call entirely
        logger.info("map_skills: no candidate DB skills found; returning empty mapping")
        return {
            **state,
            "unique_db_skills": unique_db_skills,
            "skill_mapping": {s: [] for s in required_skills},
        }

    prompt = (
        f"Required skills from SO: {json.dumps(required_skills)}\n\n"
        f"Candidate database skills that may be related ({len(skills_for_llm)} total):\n"
        + "\n".join(f"  - {s}" for s in skills_for_llm)
        + "\n\nMap each required skill to only the genuinely related ones from the list above."
    )
    try:
        resp = invoke_llm(llm, [
            SystemMessage(content=MAP_SYSTEM),
            HumanMessage(content=prompt),
        ])
        raw = resp.content.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        skill_mapping = json.loads(raw)
        for s in required_skills:
            if s not in skill_mapping:
                skill_mapping[s] = []
    except Exception as e:
        logger.warning("Node 2 skill mapping failed, using empty map: %s", e)
        skill_mapping = {s: [] for s in required_skills}

    return {
        **state,
        "unique_db_skills": unique_db_skills,
        "skill_mapping": skill_mapping,
    }


# ---------------------------------------------------------------------------
# Node 3: Generate filter code + execute
# ---------------------------------------------------------------------------
CODE_GEN_SYSTEM = f"""You are a Python data engineer. You write pandas filtering code to match
employees from a workforce database against a job demand.

{RIS_SCHEMA}

{GRADE_CONTEXT}

Available variables in the execution context (do NOT import or redefine them):
  ris_df       — pd.DataFrame with RIS employee data
  skills_df    — pd.DataFrame with employee skill data
  GRADE_TO_IS  — dict mapping raw grade → IS grade string
  IS_GRADE_LEVEL — dict mapping IS grade string → numeric level (float)
  pd           — pandas
  np           — numpy
  datetime     — datetime class
  timedelta    — timedelta class

You MUST produce a variable called `results` that is a dict with these keys:
  priority_1_available_bench       — list[dict]
  priority_2_future_bench          — list[dict]
  priority_3_non_billable_internal — list[dict]
  total_candidates_evaluated       — int
  execution_note                   — str

Each candidate dict MUST have:
  employee_id, employee_name, grade, normalized_grade,
  location_category, country, city, task_type,
  resource_end_date (str or None), bench_aging_days (int),
  total_allocation_pct (int), match_score (float),
  skill_score (float), grade_score (float), location_score (float),
  matched_skills (list[str]), close_matched_skills (list[str]), missing_skills (list[str])

Rules:
  - Priority 1 (NE): Task Type == "NE"
  - Priority 2 (BE): Task Type == "BE" AND Resource End Date parsed date is within 30 days from today
  - Priority 3 (NI): Task Type == "NI"
  - In each tier: only include candidates with ≥ 1 matched OR close-matched skill
  - Sort each tier: match_score DESC then skill_score DESC
  - matched_skills: required skills that have an EXACT Leaf Skill match in skills_df for this employee
  - close_matched_skills: required skills where a mapped DB skill (from skill_mapping) is found in the employee's skills_df rows — ONLY use skill_mapping; never invent relationships yourself
  - missing_skills: required skills with no exact match AND no skill_mapping hit for this employee
  - IMPORTANT: a skill that appears in skill_mapping with an empty list [] can NEVER become a close_matched_skill
  - Apply grade tolerance: if no exact grade match exists in a tier, include ±1 level candidates
  - Do not use exec(), open(), import, os, subprocess, sys, or any IO operations
  - Write clean, readable code only

Respond ONLY with the Python code block. No prose, no markdown fences.
"""


def generate_and_run(state: SmartMatchState) -> SmartMatchState:
    required_skills = state.get("required_skills", [])
    skill_mapping = state.get("skill_mapping", {})
    normalized_grade = state.get("normalized_grade", "")
    location_category = state.get("location_category", "")
    country = state.get("country", "")

    llm = get_llm()
    prompt = (
        f"Write the matching code for this demand:\n\n"
        f"required_skills = {json.dumps(required_skills)}\n"
        f"skill_mapping = {json.dumps(skill_mapping)}\n"
        f"  (maps each required skill → list of DB Leaf Skill names that are related)\n"
        f"normalized_grade = {json.dumps(normalized_grade)}\n"
        f"location_category = {json.dumps(location_category)}\n"
        f"country = {json.dumps(country)}\n"
    )

    generated_code = ""
    try:
        resp = invoke_llm(llm, [
            SystemMessage(content=CODE_GEN_SYSTEM),
            HumanMessage(content=prompt),
        ])
        generated_code = resp.content.strip()
        # Strip any accidental markdown fences
        if generated_code.startswith("```"):
            lines = generated_code.split("\n")
            generated_code = "\n".join(
                line for line in lines
                if not line.strip().startswith("```")
            )
    except Exception as e:
        logger.error("Node 3 code generation failed: %s", e)
        return {
            **state,
            "generated_code": "",
            "priority_1": [], "priority_2": [], "priority_3": [],
            "total_evaluated": 0,
            "execution_note": f"Code generation failed: {e}",
            "error": str(e),
        }

    # Execute generated code in a restricted context
    store = get_store()
    safe_locals: dict = {
        "ris_df": store.ris.copy(),
        "skills_df": store.skills.copy(),
        "GRADE_TO_IS": GRADE_TO_IS,
        "IS_GRADE_LEVEL": IS_GRADE_LEVEL,
        "pd": pd,
        "np": np,
        "datetime": datetime,
        "timedelta": timedelta,
        "results": {},
    }
    safe_globals = {
        "__builtins__": {
            "len": len, "str": str, "int": int, "float": float,
            "list": list, "dict": dict, "set": set, "bool": bool,
            "range": range, "enumerate": enumerate, "zip": zip,
            "sorted": sorted, "min": min, "max": max, "sum": sum,
            "abs": abs, "round": round, "isinstance": isinstance,
            "print": print, "None": None, "True": True, "False": False,
            "any": any, "all": all, "map": map, "filter": filter,
        }
    }

    try:
        exec(generated_code, safe_globals, safe_locals)  # noqa: S102
        results = safe_locals.get("results", {})
        _validate_results(results)
    except Exception as e:
        logger.error("Node 3 code execution failed: %s", e)
        # Fallback to deterministic matching
        logger.info("Falling back to deterministic matcher")
        from agents.smart_matcher.script_executor import run_smart_match
        results = run_smart_match({
            "required_skills": required_skills,
            "normalized_grade": normalized_grade,
            "location_category": location_category,
            "country": country,
        })
        generated_code = f"# Execution failed ({e}), used deterministic fallback"

    return {
        **state,
        "generated_code": generated_code,
        "priority_1": results.get("priority_1_available_bench", []),
        "priority_2": results.get("priority_2_future_bench", []),
        "priority_3": results.get("priority_3_non_billable_internal", []),
        "total_evaluated": results.get("total_candidates_evaluated", 0),
        "execution_note": results.get("execution_note", ""),
        "error": "",
    }


def _validate_results(results: dict):
    required_keys = {
        "priority_1_available_bench",
        "priority_2_future_bench",
        "priority_3_non_billable_internal",
        "total_candidates_evaluated",
    }
    missing = required_keys - set(results.keys())
    if missing:
        raise ValueError(f"Generated code missing result keys: {missing}")
    for key in ["priority_1_available_bench", "priority_2_future_bench", "priority_3_non_billable_internal"]:
        if not isinstance(results[key], list):
            raise ValueError(f"{key} must be a list")


# ---------------------------------------------------------------------------
# Wire the graph
# ---------------------------------------------------------------------------
def build_smart_match_graph():
    graph = StateGraph(SmartMatchState)
    graph.add_node("analyze_demand", analyze_demand)
    graph.add_node("map_skills", map_skills)
    graph.add_node("generate_and_run", generate_and_run)

    graph.set_entry_point("analyze_demand")
    graph.add_edge("analyze_demand", "map_skills")
    graph.add_edge("map_skills", "generate_and_run")
    graph.add_edge("generate_and_run", END)

    return graph.compile()


_graph = None


def run_smart_match_graph(so_details: dict) -> dict:
    """Entry point: run the 3-node graph and return structured results."""
    global _graph
    if _graph is None:
        _graph = build_smart_match_graph()

    initial_state: SmartMatchState = {
        "so_details": so_details,
        "required_skills": [],
        "normalized_grade": "",
        "raw_grade": "",
        "location_category": "",
        "country": "",
        "city": "",
        "quantity": 1,
        "unique_db_skills": [],
        "skill_mapping": {},
        "generated_code": "",
        "priority_1": [],
        "priority_2": [],
        "priority_3": [],
        "total_evaluated": 0,
        "execution_note": "",
        "error": "",
    }

    final_state = _graph.invoke(initial_state)
    return final_state
