"""
converter.py — Schema-aware Natural Language to SQL converter.

The LLM receives the full schema of all 3 tables (ris_employees, employee_skills,
so_demands) with column names and sample values, enabling it to generate accurate
SELECT queries. Handles both:
  - Natural language: "show bench employees by grade"
  - Token prompts:    "people from $RIS whose @Grade is #IS5 and @Location Category is #Offshore"
"""

import json
import logging
import re

from agents.config import get_llm

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Schema context — injected per request from live data
# ---------------------------------------------------------------------------

def _build_schema_prompt(schema: dict) -> str:
    """Build a concise schema description string from the schema dict."""
    lines = ["Available tables and their columns:\n"]
    for table in schema.get("tables", []):
        tname = table["name"]
        dname = table["display_name"]
        cols = table.get("columns", [])
        lines.append(f"Table: {tname}  (user-friendly name: ${dname})")
        for col in cols[:40]:  # cap to avoid token overflow
            samples = ", ".join(str(v) for v in col.get("sample_values", [])[:3])
            sample_str = f"  [e.g. {samples}]" if samples else ""
            lines.append(f"  - {col['name']}{sample_str}")
        lines.append("")
    return "\n".join(lines)


NL_TO_SQL_SYSTEM = """You are an expert SQL assistant for a workforce management system.
You convert user questions and token-annotated prompts into valid SQL SELECT statements.

{schema_context}

Token syntax used by users (map to real column/table names):
- $RIS or $ris_employees → table: ris_employees
- $Skills or $employee_skills → table: employee_skills
- $SOAgeing or $so_demands → table: so_demands
- @ColumnName → a column name in the previously mentioned table
- #Value → a filter value for the previously mentioned column

Rules:
1. Generate ONLY a SELECT statement. Never INSERT, UPDATE, DELETE, DROP.
2. Use exact column names from the schema above (case-sensitive).
3. Use JOINs when the query spans multiple tables (join on Emplid = "Employee ID").
4. If a column name has spaces, quote it with double-quotes: "Column Name"
5. Always include sensible columns in SELECT (not SELECT *).
6. Keep it readable and correct.
7. Return ONLY a JSON object with keys: sql (string) and explanation (string, 1 sentence).

Example response:
{{"sql": "SELECT \\"Employee Name\\", \\"Grade\\", \\"Task Type\\" FROM ris_employees WHERE \\"Task Type\\" = 'NE' LIMIT 100", "explanation": "Lists all bench employees with their name and grade."}}
"""

CHART_HINT_SYSTEM = """Given this SQL query and its result columns, suggest the best chart type.
Reply with ONLY a JSON object:
{{"chart_type": "bar"|"line"|"pie"|"area"|"table", "x_key": "<column>", "y_key": "<column>", "title": "<short title>"}}
If results are unsuitable for a chart (e.g., raw employee list), use "table"."""


def nl_to_sql(prompt: str, schema: dict | None = None) -> dict:
    """
    Convert a natural language or token-annotated prompt to a SQL SELECT.

    Args:
        prompt: User prompt (may contain $Table @Column #Value tokens)
        schema: Schema dict from query_engine.get_schema() — fetched if not provided

    Returns:
        dict with: sql, explanation, error (if any)
    """
    if schema is None:
        from core.query_engine import get_schema
        schema = get_schema()

    schema_context = _build_schema_prompt(schema)
    system_prompt = NL_TO_SQL_SYSTEM.format(schema_context=schema_context)

    # Normalise token syntax in prompt for LLM clarity
    clean_prompt = _normalise_tokens(prompt)

    try:
        from langchain_core.messages import SystemMessage, HumanMessage
        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=system_prompt),
            HumanMessage(content=f"Convert this to SQL:\n{clean_prompt}"),
        ])
        raw = response.content.strip()
        raw = _strip_markdown(raw)
        result = json.loads(raw)
        return {
            "sql": result.get("sql", ""),
            "explanation": result.get("explanation", ""),
            "error": None,
        }
    except Exception as e:
        logger.warning(f"NL→SQL LLM failed: {e}")
        # Fallback: try simple rule-based approach
        return _rule_based_fallback(prompt, schema)


def suggest_chart_hint(sql: str, columns: list[str]) -> dict:
    """
    Ask the LLM to suggest the best chart type for the query results.
    Returns: {chart_type, x_key, y_key, title}
    """
    prompt = f"SQL: {sql}\nResult columns: {columns}"
    try:
        from langchain_core.messages import SystemMessage, HumanMessage
        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=CHART_HINT_SYSTEM),
            HumanMessage(content=prompt),
        ])
        raw = _strip_markdown(response.content.strip())
        return json.loads(raw)
    except Exception:
        # Safe default
        if len(columns) >= 2:
            return {"chart_type": "bar", "x_key": columns[0], "y_key": columns[1], "title": "Query Results"}
        return {"chart_type": "table", "x_key": "", "y_key": "", "title": "Query Results"}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _normalise_tokens(prompt: str) -> str:
    """
    Make token syntax clearer for the LLM:
      $RIS → table ris_employees
      @Grade → column "Grade"
      #IS5 → value 'IS5'
    """
    p = re.sub(r'\$(\w+)', lambda m: f"table {m.group(1)}", prompt)
    p = re.sub(r'@([\w\s]+?)(?=\s+(?:is|=|#|\@|\$)|$)', lambda m: f'column "{m.group(1).strip()}"', p)
    p = re.sub(r'#(\S+)', lambda m: f"value '{m.group(1)}'", p)
    return p


def _strip_markdown(text: str) -> str:
    if text.startswith("```"):
        parts = text.split("```")
        for part in parts:
            stripped = part.strip()
            if stripped.startswith("json"):
                stripped = stripped[4:].strip()
            if stripped.startswith("{"):
                return stripped
    return text


def _rule_based_fallback(prompt: str, schema: dict) -> dict:
    """Very basic fallback: return a safe default query."""
    # Extract table hint from $ tokens
    table_match = re.search(r'\$(RIS|Skills|SOAgeing|ris_employees|employee_skills|so_demands)', prompt, re.I)
    if table_match:
        raw = table_match.group(1).lower()
        table = {"ris": "ris_employees", "skills": "employee_skills", "soageing": "so_demands"}.get(raw, raw)
    else:
        table = "ris_employees"

    sql = f'SELECT * FROM {table} LIMIT 100'
    return {
        "sql": sql,
        "explanation": f"Showing first 100 rows from {table} (fallback query).",
        "error": "LLM conversion failed; using fallback query.",
    }
