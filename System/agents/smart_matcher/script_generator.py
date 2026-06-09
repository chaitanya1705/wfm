"""
script_generator.py — Schema-aware LLM parameter extractor for Smart Demand Analysis.

The LLM receives the full RIS and Skills schema (all columns + descriptions) so it
can make informed decisions about which fields are relevant. It extracts structured
SO parameters that are then safely injected into the filtering template.
"""

import json
import logging
from agents.config import get_llm, normalize_to_is_grade

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Full RIS schema context — injected into LLM prompt so it is schema-aware
# ---------------------------------------------------------------------------
RIS_SCHEMA_CONTEXT = """
RIS Employee Data columns (all available for analysis):
- Emplid: Unique employee ID
- Employee Name: Full name
- Employee Email ID: Work email
- Grade: Raw grade code (BC1-BC7, IS1-IS9+, LN4-LN9, DM1-DM8, DP1-DP5, DT1-DT7, 3PT, FTE, GAP, etc.)
- Employee Status: Employment status (Active, Non-Employee, etc.)
- Hire Date: Date employee joined
- Past Experience: Years of experience before joining (numeric)
- Current Experience: Years at current company (numeric)
- Total Experience: Total years of experience (numeric)
- Location Category: Onsite / Offshore / Nearshore
- Country: Country of location
- City: City of location
- Pool Description: Internal pool/bench categorisation
- Department ID: Department identifier
- Business Unit: Business unit
- Project Category: Type of project (e.g., T&M, FP)
- SL/IND_CLUSTER: Service Line / Industry Cluster
- Customer: Current customer name
- SSL/POD: Sub-Service Line / POD
- Project Id: Current project ID
- Project Name: Current project name
- Project Mgr PSID: Project manager ID
- Project Type: Internal/External project type
- Billing Type: T&M, Fixed Price, etc.
- Project Status: Active, Closed, etc.
- Project Role: Current role on project
- Task Type: NE=Available Bench, BE=Future Bench (to be relieved), NI=Non-Billable Internal, LL=Long Leave, IN=Internal, UN=Unconfirmed
- Action Reason: Reason for current task status
- Establishment Date: Date of current assignment
- Resource Start Date: Start date of current resource assignment
- Resource End Date: Projected end/relief date from current project
- Analysis Type: Type of analysis (BIL=Billable, etc.)
- Supervisor Id / Name / Email: Reporting manager details
- Assignment So Id: SO ID of current assignment
- Hire So Id: SO ID under which hired
- Master Account: Top-level account
- Marketing Geo: Marketing geography (AMERICAS, APAC, EMEA, etc.)
- Hiring Channel: LAT (Lateral), Campus, etc.
- Project Based SL / SSL: Project's SL and SSL
- Project Account: Project account name
- Customer Name: Full customer name
- Resource Based SL / SSL: Employee's home SL/SSL
- % Allocation: Allocation % on current project
- Total Allocation %: Total allocation across all projects (0 for NE bench)
- Forecast Date: Forecasted date
- Future Allocation: Future allocation info
- Skiil: Legacy skill field (typo preserved from source)
- Confirm release: Confirmed release status
- Project end date: End date of current project
- LWD: Last working day
- Exit: Exit indicator
- Bench aging: Days on bench (numeric)
- D rated: D-rating flag
- Status: Overall resource status
- PSSL: Primary SSL
- Campus/Lateral: Hire type
- Bench allocation category: Bench sub-category (25%-50%, etc.)
- NE under bench / Duration: Bench sub-classification
- Onsite status: Onsite/offshore status detail
- Final Status: Computed final resource status
- Bench Gird: Bench grid classification
- Current or Future Bench: Bench type indicator
- Releases in Next 30 days and beyond: Flag for near-term release
- Project Start Date: Current project start
- Tentative Billing Start date: Expected billing start
- Release Month: Month of expected release
- TalentX - Core Skill: Primary skill from TalentX system
- TalentX Primary & Secondary Skills: Additional skills from TalentX
- Total Allocation %: Confirmed 0 for NE (bench), max 100% per individual
"""

SKILLS_SCHEMA_CONTEXT = """
Employee Skill Data columns:
- Employee ID: Links to RIS Emplid
- Leaf Skill: Specific skill name (e.g., "Python", "AWS Lambda", "React")
- Skill Category: High-level category (e.g., Technology, Domain)
- Skill Group: Mid-level group (e.g., Cloud, Data Engineering)
- Skill Sub-Group: Sub-group (e.g., AWS, GCP)
- Skill Rating: Proficiency rating 1-5 (5=Expert)
- Experience: Years of experience with this skill
- Endorsement Status: Yes/No — whether skill is endorsed
- Skill Type: Technical / Soft / Domain
- Is Staffing Skill: Boolean — relevant for staffing decisions
- Bench/Non Bench: Whether skill is bench-relevant
"""

EXTRACTION_SYSTEM_PROMPT = f"""You are a workforce demand analyst. You receive a Sales Order (SO) demand record
and must extract structured parameters for candidate matching.

You have full knowledge of the RIS employee database schema:
{RIS_SCHEMA_CONTEXT}

You have full knowledge of the Skills database schema:
{SKILLS_SCHEMA_CONTEXT}

Using your schema knowledge, extract the following from the SO demand:
1. required_skills: List of required skills (from Primary Skill, Secondary Skill, Technology fields)
2. grade: The raw grade code from the SO
3. location_category: Expected location type — must be one of: "Onsite", "Offshore", "Nearshore", or "" if unknown
4. country: Country requirement (empty string if not specified)
5. city: City requirement (empty string if not specified)
6. additional_hints: Any other relevant context from the SO that could help filtering
   (e.g., billing type, project category, customer domain, experience range)

Respond ONLY with a valid JSON object. No prose, no markdown.
Example:
{{
  "required_skills": ["Python", "AWS", "Django"],
  "grade": "IS5",
  "location_category": "Offshore",
  "country": "India",
  "city": "",
  "additional_hints": "T&M billing, fintech domain, 4-6 years experience required"
}}
"""


def extract_so_parameters(so_details: dict) -> dict:
    """
    Use LLM to extract structured matching parameters from an SO demand dict.
    The LLM is schema-aware (knows all RIS + Skill columns) so it can make
    intelligent parameter decisions.

    Returns dict with: required_skills, grade, location_category, country, city,
    additional_hints, normalized_grade.
    """
    so_text = json.dumps(so_details, indent=2, default=str)
    user_message = f"Extract matching parameters from this SO demand:\n\n{so_text}"

    try:
        llm = get_llm()
        from langchain_core.messages import SystemMessage, HumanMessage
        response = llm.invoke([
            SystemMessage(content=EXTRACTION_SYSTEM_PROMPT),
            HumanMessage(content=user_message),
        ])
        raw = response.content.strip()
        # Strip markdown code fences if present
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        params = json.loads(raw)
    except Exception as e:
        logger.warning(f"LLM parameter extraction failed, using fallback: {e}")
        params = _fallback_extract(so_details)

    # Normalise grade to IS grade
    raw_grade = str(params.get("grade", "")).strip()
    params["normalized_grade"] = normalize_to_is_grade(raw_grade) if raw_grade else ""

    # Ensure required_skills is a list
    if not isinstance(params.get("required_skills"), list):
        params["required_skills"] = []

    return params


def _fallback_extract(so_details: dict) -> dict:
    """Simple rule-based fallback if LLM call fails."""
    req = so_details.get("requirements", [{}])[0] if so_details.get("requirements") else {}
    skills = req.get("skills", [])
    grade = req.get("grade", "")
    return {
        "required_skills": skills,
        "grade": grade,
        "location_category": "",
        "country": "",
        "city": "",
        "additional_hints": "",
    }
