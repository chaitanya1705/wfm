"""
data_loader.py — Authoritative data loading and normalization layer.
Loads RIS, SOAgeing, and Synthetic Skill Data CSVs into normalized Pandas
DataFrames. Builds join indices and provides filtered query helpers.
"""

import os
import logging
import pandas as pd
import numpy as np
from functools import lru_cache

log = logging.getLogger("nexus.data_loader")

# ---------------------------------------------------------------------------
# Column name constants (after stripping whitespace)
# ---------------------------------------------------------------------------
# RIS
C_EMPLID = "Emplid"
C_EMP_NAME = "Employee Name"
C_EMP_EMAIL = "Employee Email ID"
C_GRADE = "Grade"
C_EMP_STATUS = "Employee Status"
C_DEPT_ID = "Department ID"
C_SL = "SL/IND_CLUSTER"
C_SSL = "SSL/POD"
C_PSSL = "PSSL"
C_ALLOC_PCT = "% Allocation"
C_TOTAL_ALLOC = "Total Allocation %"
C_TASK_TYPE = "Task Type"
C_BENCH_AGING = "Bench aging"
C_PAST_EXP = "Past Experience"
C_CURR_EXP = "Current Experience"
C_TOTAL_EXP = "Total Experience"
C_PROJ_ID = "Project Id"
C_PROJ_NAME = "Project Name"
C_PROJ_ROLE = "Project Role"
C_HIRE_DATE = "Hire Date"
C_RES_START_DATE = "Resource Start Date"
C_RES_END_DATE = "Resource End Date"
C_LOCATION = "Location Category"
C_COUNTRY = "Country"
C_CITY = "City"
C_TALENTX_CORE = "TalentX  - Core Skill"
C_TALENTX_SKILLS = "TalentX  Primary & Seconday Skills"

# SOAgeing
S_SO_ID = "SO ID"
S_STATUS = "Status"
S_DEPT = "Department"
S_SL = "SL/IND_CLUSTER"
S_PROJ_ID = "Project ID"
S_ROLE = "Project Role"
S_TECH = "Technology"
S_PRI_SKILL = "Primary Skill Description"
S_SEC_SKILL = "Secondary Skill Description"
S_QUANTITY = "Total Quantity"
S_ALLOC = "% Allocation"
S_START = "Start Date"
S_END = "End Date"
S_EXP = "Experience"
S_PRIORITY = "Priority"
S_GRADE = "Grade"
S_DOMAIN = "Industry Domain"
S_PROJ_SSL = "Project Based SSL"
S_PROJ_SL = "Project Based SL"
S_RES_SL = "Resource Base SL"
S_RES_SSL = "Resource Base SSL"
S_CUSTOMER = "Customer Name/Prospect Name"

# Skill Data
K_EMP_ID = "Employee ID"
K_LEAF_SKILL = "Leaf Skill"
K_SKILL_CAT = "Skill Category"
K_SKILL_GROUP = "Skill Group"
K_SKILL_SUBGROUP = "Skill Sub-Group"
K_SKILL_RATING = "Skill Rating"
K_EXPERIENCE = "Experience"
K_ENDORSEMENT = "Endorsement Status"
K_SKILL_TYPE = "Skill Type"
K_IS_STAFFING = "Is Staffing Skill"
K_BENCH_FLAG = "Bench/Non Bench"


# ---------------------------------------------------------------------------
# Seniority mapping
# ---------------------------------------------------------------------------
def _parse_experience_range(exp_str: str) -> tuple:
    """Parse experience range string like '4 to 6' -> (4.0, 6.0)."""
    if not exp_str or pd.isna(exp_str):
        return (0.0, 0.0)
    exp_str = str(exp_str).strip()
    parts = exp_str.split(" to ")
    if len(parts) == 2:
        try:
            return (float(parts[0]), float(parts[1]))
        except ValueError:
            return (0.0, 0.0)
    try:
        v = float(exp_str)
        return (v, v)
    except ValueError:
        return (0.0, 0.0)


def derive_seniority(total_exp: float) -> str:
    """Derive seniority tier from total experience in years."""
    if total_exp < 2:
        return "Junior"
    elif total_exp < 5:
        return "Mid"
    elif total_exp < 10:
        return "Senior"
    else:
        return "Principal"


def seniority_from_range(exp_str: str) -> str:
    """Derive seniority from an experience range string (midpoint)."""
    lo, hi = _parse_experience_range(exp_str)
    mid = (lo + hi) / 2.0
    return derive_seniority(mid)


SENIORITY_ORDER = {"Junior": 0, "Mid": 1, "Senior": 2, "Principal": 3}


# ---------------------------------------------------------------------------
# Loaders
# ---------------------------------------------------------------------------
class DataStore:
    """Singleton-style data store for all datasets."""

    _instance = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._loaded = False
        return cls._instance

    def load(self, force=False):
        if self._loaded and not force:
            return
        self._load_ris()
        self._load_soageing()
        self._load_skills()
        self._build_indices()
        self._loaded = True

    def _safe_numeric(self, df: pd.DataFrame, col: str, default=0, as_int=False):
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(default)
        else:
            df[col] = default
        if as_int:
            df[col] = df[col].astype(int)

    def _safe_str(self, df: pd.DataFrame, col: str, default=""):
        if col in df.columns:
            df[col] = df[col].astype(str).str.strip()
        else:
            df[col] = default

    # --- RIS ---
    def _load_ris(self):
        # Load from PostgreSQL — DB is the single source of truth
        try:
            from core.persistence import load_table_to_df, RIS_COLUMN_MAP
            db_df = load_table_to_df("ris_employees", RIS_COLUMN_MAP)
            df = db_df if (db_df is not None and len(db_df) > 0) else None
        except Exception as e:
            log.warning("RIS load from DB failed: %s", e)
            df = None

        if df is None or len(df) == 0:
            self.ris = pd.DataFrame()
            return

        df.columns = [c.strip() for c in df.columns]
        self._safe_str(df, C_EMPLID)
        self._safe_numeric(df, C_TOTAL_EXP, 0)
        self._safe_numeric(df, C_PAST_EXP, 0)
        self._safe_numeric(df, C_CURR_EXP, 0)
        self._safe_numeric(df, C_ALLOC_PCT, 0)
        self._safe_numeric(df, C_TOTAL_ALLOC, 0)
        self._safe_numeric(df, C_BENCH_AGING, 0)
        df["Seniority"] = df[C_TOTAL_EXP].apply(derive_seniority)
        
        self._safe_str(df, C_TASK_TYPE)
        mask_ne = df[C_TASK_TYPE] == "NE"
        df.loc[mask_ne, C_TOTAL_ALLOC] = 0
        df.loc[mask_ne, C_ALLOC_PCT] = 0
        
        self.ris = df

    # --- SOAgeing ---
    def _load_soageing(self):
        try:
            from core.persistence import load_table_to_df, SO_COLUMN_MAP
            db_df = load_table_to_df("so_demands", SO_COLUMN_MAP)
            df = db_df if (db_df is not None and len(db_df) > 0) else None
        except Exception as e:
            log.warning("SOAgeing load from DB failed: %s", e)
            df = None

        if df is None or len(df) == 0:
            self.soageing = pd.DataFrame()
            return

        df.columns = [c.strip() for c in df.columns]
        self._safe_str(df, S_SO_ID)
        self._safe_numeric(df, S_QUANTITY, 1, as_int=True)
        self._safe_numeric(df, S_ALLOC, 100, as_int=True)
        self._safe_str(df, S_EXP)
        if S_EXP in df.columns:
            df["Seniority"] = df[S_EXP].apply(seniority_from_range)
            df["Exp_Low"] = df[S_EXP].apply(lambda x: _parse_experience_range(x)[0])
            df["Exp_High"] = df[S_EXP].apply(lambda x: _parse_experience_range(x)[1])
            df["Exp_Mid"] = (df["Exp_Low"] + df["Exp_High"]) / 2.0
        else:
            df["Seniority"] = "Mid"
            df["Exp_Low"] = 0.0
            df["Exp_High"] = 0.0
            df["Exp_Mid"] = 0.0
        self.soageing = df

    # --- Skills ---
    def _load_skills(self):
        try:
            from core.persistence import load_table_to_df, SKILLS_COLUMN_MAP
            db_df = load_table_to_df("employee_skills", SKILLS_COLUMN_MAP)
            df = db_df if (db_df is not None and len(db_df) > 0) else None
        except Exception as e:
            log.warning("Skills load from DB failed: %s", e)
            df = None

        if df is None or len(df) == 0:
            self.skills = pd.DataFrame({K_EMP_ID: [], "Leaf_Skill_Lower": []})
            return

        df.columns = [c.strip() for c in df.columns]
        self._safe_str(df, K_EMP_ID)
        self._safe_numeric(df, K_SKILL_RATING, 1, as_int=True)
        self._safe_numeric(df, K_EXPERIENCE, 0)
        self._safe_str(df, K_LEAF_SKILL)
        df["Leaf_Skill_Lower"] = df[K_LEAF_SKILL].str.lower()
        self.skills = df

    # --- Indices ---
    def _build_indices(self):
        # Employee-to-skills lookup: {emplid: DataFrame of skills}
        self.emp_skills = {
            # Use 'str' explicitly so .get matches on str keys
            str(eid): grp for eid, grp in self.skills.groupby(K_EMP_ID)
        }
        # SO lookup
        self.so_index = {
            str(row[S_SO_ID]): row for _, row in self.soageing.iterrows()
        }

    # ----- Query Helpers -----

    def get_employees_by_department(self, dept_ssl: str) -> pd.DataFrame:
        """Filter RIS employees matching department SSL."""
        mask = (
            (self.ris[C_SSL].str.upper() == dept_ssl.upper()) |
            (self.ris[C_PSSL].str.upper() == dept_ssl.upper()) |
            (self.ris[C_DEPT_ID].str.upper() == dept_ssl.upper())
        )
        return self.ris[mask].copy()

    def get_employees_by_sl(self, sl: str) -> pd.DataFrame:
        """Filter RIS employees within a Service Line."""
        mask = self.ris[C_SL].str.upper() == sl.upper()
        return self.ris[mask].copy()

    def get_bench_employees(self, df: pd.DataFrame = None) -> pd.DataFrame:
        """Filter to bench employees (Task Type == NE)."""
        if df is None:
            df = self.ris
        mask = df[C_TASK_TYPE] == "NE"
        return df[mask].copy()

    def get_available_employees(self, df: pd.DataFrame = None) -> pd.DataFrame:
        """Filter to employees with total allocation < 100."""
        if df is None:
            df = self.ris
        return df[df[C_TOTAL_ALLOC] < 100].copy()

    def get_employee_skills(self, emplid: str) -> pd.DataFrame:
        """Get skill records for an employee."""
        return self.emp_skills.get(str(emplid), pd.DataFrame())

    def get_demand(self, so_id: str) -> dict:
        """Get a specific SO demand record."""
        return self.so_index.get(str(so_id), None)

    def get_all_departments(self) -> list:
        """List unique department SSLs with employee counts."""
        dept_counts = self.ris.groupby(C_SSL).size().reset_index(name="employee_count")
        dept_counts = dept_counts.sort_values("employee_count", ascending=False)
        return dept_counts.to_dict("records")

    def get_stats(self) -> dict:
        """Dashboard-level statistics."""
        total_emp = len(self.ris)
        bench_emp = len(self.get_bench_employees())
        future_bench = int((self.ris[C_TASK_TYPE] == "BE").sum()) if C_TASK_TYPE in self.ris.columns else 0
        ni_emp = int((self.ris[C_TASK_TYPE] == "NI").sum()) if C_TASK_TYPE in self.ris.columns else 0
        active_demands = len(self.soageing[self.soageing[S_STATUS] == "Active"]) if S_STATUS in self.soageing.columns else len(self.soageing)
        high_priority = len(self.soageing[self.soageing[S_PRIORITY] == "High"]) if S_PRIORITY in self.soageing.columns else 0
        avg_alloc = self.ris[C_TOTAL_ALLOC].mean() if len(self.ris) > 0 else 0
        unique_skills = self.skills[K_LEAF_SKILL].nunique() if len(self.skills) > 0 else 0
        return {
            "total_employees": int(total_emp),
            "bench_employees": int(bench_emp),
            "future_bench_employees": future_bench,
            "ni_employees": ni_emp,
            "active_demands": int(active_demands),
            "high_priority_demands": int(high_priority),
            "total_demands": len(self.soageing),
            "avg_allocation_pct": round(float(avg_alloc), 1),
            "unique_skills": int(unique_skills),
            "departments": int(self.ris[C_SSL].nunique()) if len(self.ris) > 0 else 0,
        }


# Module-level accessor
def get_store() -> DataStore:
    store = DataStore()
    store.load()
    return store
