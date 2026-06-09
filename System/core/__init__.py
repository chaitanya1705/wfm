"""
core — Data infrastructure layer.
Re-exports all public names for backward compatibility.
"""

from core.data_loader import (
    get_store, DataStore,
    C_EMPLID, C_EMP_NAME, C_EMP_EMAIL, C_GRADE, C_EMP_STATUS,
    C_DEPT_ID, C_SL, C_SSL, C_PSSL, C_ALLOC_PCT, C_TOTAL_ALLOC,
    C_TASK_TYPE, C_BENCH_AGING, C_TOTAL_EXP, C_PROJ_ROLE, C_PROJ_ID,
    C_PROJ_NAME, C_HIRE_DATE, C_LOCATION, C_COUNTRY, C_CITY,
    C_PAST_EXP, C_CURR_EXP, C_TALENTX_CORE, C_TALENTX_SKILLS,
    S_SO_ID, S_STATUS, S_DEPT, S_SL, S_PROJ_ID, S_ROLE, S_TECH,
    S_PRI_SKILL, S_SEC_SKILL, S_QUANTITY, S_ALLOC, S_START, S_END,
    S_EXP, S_PRIORITY, S_GRADE, S_DOMAIN, S_PROJ_SSL, S_PROJ_SL,
    S_RES_SL, S_RES_SSL, S_CUSTOMER,
    K_EMP_ID, K_LEAF_SKILL, K_SKILL_CAT, K_SKILL_GROUP,
    K_SKILL_SUBGROUP, K_SKILL_RATING, K_EXPERIENCE, K_ENDORSEMENT,
    K_SKILL_TYPE, K_IS_STAFFING, K_BENCH_FLAG,
    SENIORITY_ORDER, derive_seniority, seniority_from_range,
    _parse_experience_range,
)

from core.persistence import (
    init_db, save_match_result, get_saved_match, get_match_history,
    log_agent_run,
)
