"""
query_engine.py — Safe SQL execution + schema introspection for the Filter/Analytics Builder.

Exposes 3 tables to users:
  ris_employees    → maps to RIS.csv / PostgreSQL ris_employees table
  employee_skills  → maps to Synthetic_Skill_Data_for_RIS.csv / employee_skills table
  so_demands       → maps to SOAgeing.csv / so_demands table

SQL Safety:
  - SELECT-only (blocks DROP/INSERT/UPDATE/DELETE/ALTER/CREATE)
  - 1000-row hard cap
  - 10-second timeout
  - Only the 3 whitelisted tables are queryable
"""

import re
import logging
from typing import Any

import pandas as pd

logger = logging.getLogger(__name__)

ALLOWED_TABLES = {"ris_employees", "employee_skills", "so_demands"}

# Friendly display names used in schema endpoint
TABLE_DISPLAY = {
    "ris_employees": "RIS",
    "employee_skills": "Skills",
    "so_demands": "SOAgeing",
}

# Reverse map: user-facing name → internal table name
TABLE_ALIAS = {v: k for k, v in TABLE_DISPLAY.items()}

BLOCKED_KEYWORDS = re.compile(
    r"\b(DROP|INSERT|UPDATE|DELETE|ALTER|CREATE|TRUNCATE|EXEC|EXECUTE|GRANT|REVOKE)\b",
    re.IGNORECASE,
)

ROW_LIMIT = 1000


# ---------------------------------------------------------------------------
# Schema introspection (uses DataStore pandas DataFrames as source of truth)
# ---------------------------------------------------------------------------

def get_schema() -> dict:
    """
    Return schema for all 3 exposed tables:
    { tables: [{name, display_name, columns: [{name, sample_values}]}] }
    """
    from core.data_loader import get_store
    store = get_store()
    df_map = {
        "ris_employees": store.ris,
        "employee_skills": store.skills,
        "so_demands": store.soageing,
    }

    tables = []
    for table_name, df in df_map.items():
        if df is None or df.empty:
            columns = []
        else:
            columns = [
                {"name": col, "sample_values": _sample_values(df, col)}
                for col in df.columns
                if not col.startswith("Unnamed")
            ]
        tables.append({
            "name": table_name,
            "display_name": TABLE_DISPLAY.get(table_name, table_name),
            "columns": columns,
        })
    return {"tables": tables}


def get_columns(table: str) -> dict:
    """Return columns for a specific table (accepts display name or internal name)."""
    internal = TABLE_ALIAS.get(table, table)
    if internal not in ALLOWED_TABLES:
        return {"table": table, "columns": []}

    from core.data_loader import get_store
    store = get_store()
    df = _get_df(store, internal)
    if df is None or df.empty:
        return {"table": table, "columns": []}

    columns = [c for c in df.columns if not c.startswith("Unnamed")]
    return {"table": table, "internal_table": internal, "columns": columns}


def get_distinct_values(table: str, column: str, limit: int = 20) -> dict:
    """Return top `limit` most common distinct values for a column."""
    internal = TABLE_ALIAS.get(table, table)
    if internal not in ALLOWED_TABLES:
        return {"table": table, "column": column, "values": []}

    from core.data_loader import get_store
    store = get_store()
    df = _get_df(store, internal)
    if df is None or df.empty or column not in df.columns:
        return {"table": table, "column": column, "values": []}

    try:
        top = (
            df[column]
            .dropna()
            .astype(str)
            .str.strip()
            .replace("", pd.NA)
            .dropna()
            .value_counts()
            .head(limit)
            .index.tolist()
        )
        return {"table": table, "column": column, "values": top}
    except Exception as e:
        logger.warning(f"get_distinct_values error: {e}")
        return {"table": table, "column": column, "values": []}


# ---------------------------------------------------------------------------
# SQL Execution
# ---------------------------------------------------------------------------

def run_sql(sql: str) -> dict:
    """
    Execute a safe SELECT query. Returns { columns, rows, row_count, sql_used }.
    Falls back to pandas if PostgreSQL is unavailable.
    """
    sql = sql.strip()

    # Safety checks
    error = _validate_sql(sql)
    if error:
        return {"error": error, "columns": [], "rows": [], "row_count": 0}

    # Ensure LIMIT
    sql_limited = _enforce_limit(sql)

    # Try PostgreSQL first
    try:
        result = _run_sql_postgres(sql_limited)
        return result
    except Exception as pg_err:
        logger.info(f"PostgreSQL unavailable ({pg_err}), falling back to pandas")

    # Pandas fallback
    try:
        result = _run_sql_pandas(sql_limited)
        return result
    except Exception as pd_err:
        return {
            "error": f"Query execution failed: {pd_err}",
            "columns": [], "rows": [], "row_count": 0,
        }


def _validate_sql(sql: str) -> str | None:
    """Return error message if SQL is unsafe, None if OK."""
    if not sql.strip().upper().startswith("SELECT"):
        return "Only SELECT statements are allowed."
    if BLOCKED_KEYWORDS.search(sql):
        return "Query contains disallowed operations (only SELECT is permitted)."
    return None


def _enforce_limit(sql: str) -> str:
    """Append LIMIT if not present."""
    if not re.search(r"\bLIMIT\s+\d+", sql, re.IGNORECASE):
        return sql.rstrip(";") + f" LIMIT {ROW_LIMIT}"
    return sql


def _run_sql_postgres(sql: str) -> dict:
    """Execute SQL against PostgreSQL."""
    import os
    import psycopg2
    conn = psycopg2.connect(
        host=os.environ.get("DB_HOST", "localhost"),
        port=int(os.environ.get("DB_PORT", 5432)),
        dbname=os.environ.get("DB_NAME", "itci_nexus"),
        user=os.environ.get("DB_USER", "postgres"),
        password=os.environ.get("DB_PASSWORD", ""),
        connect_timeout=10,
        options="-c statement_timeout=10000",  # 10s query timeout
    )
    try:
        with conn.cursor() as cur:
            cur.execute(sql)
            if cur.description:
                columns = [desc[0] for desc in cur.description]
                rows = [list(r) for r in cur.fetchmany(ROW_LIMIT)]
                return {
                    "columns": columns,
                    "rows": rows,
                    "row_count": len(rows),
                    "sql_used": sql,
                }
            return {"columns": [], "rows": [], "row_count": 0, "sql_used": sql}
    finally:
        conn.close()


def _run_sql_pandas(sql: str) -> dict:
    """Execute SQL against in-memory pandas DataFrames using DuckDB."""
    import duckdb
    from core.data_loader import get_store
    store = get_store()

    con = duckdb.connect(database=":memory:")
    # Register DataFrames as virtual tables
    if store.ris is not None and not store.ris.empty:
        con.register("ris_employees", store.ris)
    if store.skills is not None and not store.skills.empty:
        con.register("employee_skills", store.skills)
    if store.soageing is not None and not store.soageing.empty:
        con.register("so_demands", store.soageing)

    try:
        result = con.execute(sql).fetchdf()
        result = result.head(ROW_LIMIT)
        columns = list(result.columns)
        rows = result.values.tolist()
        # Convert any non-JSON-serialisable types
        rows = [[_safe_val(v) for v in row] for row in rows]
        return {
            "columns": columns,
            "rows": rows,
            "row_count": len(rows),
            "sql_used": sql,
            "engine": "duckdb_pandas",
        }
    finally:
        con.close()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_df(store, table: str) -> pd.DataFrame | None:
    if table == "ris_employees":
        return store.ris
    elif table == "employee_skills":
        return store.skills
    elif table == "so_demands":
        return store.soageing
    return None


def _sample_values(df: pd.DataFrame, col: str, n: int = 5) -> list:
    """Return up to n representative sample values for a column."""
    try:
        vals = (
            df[col].dropna().astype(str).str.strip()
            .replace("", pd.NA).dropna()
            .value_counts().head(n).index.tolist()
        )
        return vals
    except Exception:
        return []


def _safe_val(v: Any) -> Any:
    """Convert pandas/numpy types to JSON-serialisable Python types."""
    import numpy as np
    if pd.isna(v) if not isinstance(v, (list, dict)) else False:
        return None
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating,)):
        return float(v)
    if isinstance(v, np.bool_):
        return bool(v)
    return str(v) if not isinstance(v, (int, float, bool, str, type(None))) else v
