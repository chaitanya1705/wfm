"""
persistence.py -- PostgreSQL persistence layer for match results, demands, and gaps.
Also handles CSV data ingestion into DB tables.
Zero SQLite dependency. Uses psycopg2 to connect to local PostgreSQL.
"""

import os
import json
import logging
import hashlib
import secrets
import io
import time
from datetime import datetime, timezone

import psycopg2
import psycopg2.extras
from dotenv import load_dotenv

# Load .env for DB config
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env"))

log = logging.getLogger("nexus.persistence")

# ---------------------------------------------------------------------------
# Connection config from .env
# ---------------------------------------------------------------------------
DB_CONFIG = {
    "host": os.environ.get("POSTGRES_HOST", "localhost"),
    "port": int(os.environ.get("POSTGRES_PORT", "5432")),
    "dbname": os.environ.get("POSTGRES_DB", "itci_nexus"),
    "user": os.environ.get("POSTGRES_USER", "postgres"),
    "password": os.environ.get("POSTGRES_PASSWORD", "chaitanya1705"),
}


def _get_conn():
    """Get a PostgreSQL connection with RealDictCursor."""
    conn = psycopg2.connect(**DB_CONFIG)
    conn.autocommit = False
    return conn


def _dict_cursor(conn):
    """Return a cursor that returns dicts."""
    return conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)


# ---------------------------------------------------------------------------
# Password hashing (hashlib.sha256 — no external deps)
# ---------------------------------------------------------------------------
def _hash_password(password: str) -> str:
    """Hash a password using SHA-256."""
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def _generate_token() -> str:
    """Generate a random session token."""
    return secrets.token_hex(32)


# ---------------------------------------------------------------------------
# Schema bootstrap (runs on import)
# ---------------------------------------------------------------------------
def init_db():
    """Create tables if they don't exist. Safe to call multiple times."""
    try:
        conn = _get_conn()
        cur = conn.cursor()

        cur.execute("""
            CREATE TABLE IF NOT EXISTS match_results (
                id              SERIAL PRIMARY KEY,
                so_id           VARCHAR(64) NOT NULL,
                project_id      VARCHAR(128) DEFAULT '',
                department_id   VARCHAR(128) DEFAULT '',
                urgency         VARCHAR(16) DEFAULT 'MEDIUM',
                strategy        VARCHAR(64) DEFAULT '',
                is_cross_dept   BOOLEAN DEFAULT FALSE,
                total_evaluated INTEGER DEFAULT 0,
                viable_count    INTEGER DEFAULT 0,
                required_qty    INTEGER DEFAULT 1,
                has_gap         BOOLEAN DEFAULT FALSE,
                recommendation  VARCHAR(256) DEFAULT '',
                gap_details     TEXT DEFAULT '',
                match_data      JSONB NOT NULL DEFAULT '[]'::jsonb,
                gap_data        JSONB NOT NULL DEFAULT '{}'::jsonb,
                enrichment      TEXT DEFAULT '',
                executive_summary TEXT DEFAULT '',
                created_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS agent_run_logs (
                id              SERIAL PRIMARY KEY,
                run_id          VARCHAR(64) NOT NULL,
                agent_name      VARCHAR(64) NOT NULL,
                node_name       VARCHAR(64) NOT NULL,
                status          VARCHAR(16) DEFAULT 'started',
                duration_ms     INTEGER DEFAULT 0,
                input_summary   TEXT DEFAULT '',
                output_summary  TEXT DEFAULT '',
                error_message   TEXT DEFAULT '',
                created_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS demand_cache (
                id              SERIAL PRIMARY KEY,
                so_id           VARCHAR(64) UNIQUE NOT NULL,
                parsed_demand   JSONB NOT NULL DEFAULT '{}'::jsonb,
                enrichment      TEXT DEFAULT '',
                validation      TEXT DEFAULT '',
                is_valid        BOOLEAN DEFAULT TRUE,
                created_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                updated_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)

        # --- CSV Data Tables ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS ris_employees (
                id              SERIAL PRIMARY KEY,
                emplid          VARCHAR(32),
                employee_name   TEXT DEFAULT '',
                employee_email  TEXT DEFAULT '',
                grade           VARCHAR(16) DEFAULT '',
                employee_status VARCHAR(32) DEFAULT '',
                department_id   VARCHAR(64) DEFAULT '',
                sl_ind_cluster  VARCHAR(128) DEFAULT '',
                ssl_pod         VARCHAR(128) DEFAULT '',
                pssl            VARCHAR(128) DEFAULT '',
                alloc_pct       NUMERIC(5,2) DEFAULT 0,
                total_alloc_pct NUMERIC(5,2) DEFAULT 0,
                task_type       VARCHAR(16) DEFAULT '',
                bench_aging     NUMERIC(8,2) DEFAULT 0,
                past_experience NUMERIC(5,1) DEFAULT 0,
                curr_experience NUMERIC(5,1) DEFAULT 0,
                total_experience NUMERIC(5,1) DEFAULT 0,
                project_id      VARCHAR(64) DEFAULT '',
                project_name    TEXT DEFAULT '',
                project_role    TEXT DEFAULT '',
                hire_date       VARCHAR(32) DEFAULT '',
                location_cat    VARCHAR(64) DEFAULT '',
                country         VARCHAR(64) DEFAULT '',
                city            VARCHAR(64) DEFAULT '',
                talentx_core    TEXT DEFAULT '',
                talentx_skills  TEXT DEFAULT '',
                extra_data      JSONB DEFAULT '{}'::jsonb,
                uploaded_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS so_demands (
                id              SERIAL PRIMARY KEY,
                so_id           VARCHAR(64),
                status          VARCHAR(32) DEFAULT '',
                department      VARCHAR(128) DEFAULT '',
                sl_ind_cluster  VARCHAR(128) DEFAULT '',
                project_id      VARCHAR(64) DEFAULT '',
                project_role    TEXT DEFAULT '',
                technology      TEXT DEFAULT '',
                primary_skill   TEXT DEFAULT '',
                secondary_skill TEXT DEFAULT '',
                total_quantity  INTEGER DEFAULT 1,
                alloc_pct       INTEGER DEFAULT 100,
                start_date      VARCHAR(32) DEFAULT '',
                end_date        VARCHAR(32) DEFAULT '',
                experience      VARCHAR(32) DEFAULT '',
                priority        VARCHAR(16) DEFAULT '',
                grade           VARCHAR(16) DEFAULT '',
                industry_domain TEXT DEFAULT '',
                proj_ssl        VARCHAR(128) DEFAULT '',
                proj_sl         VARCHAR(128) DEFAULT '',
                res_sl          VARCHAR(128) DEFAULT '',
                res_ssl         VARCHAR(128) DEFAULT '',
                customer_name   TEXT DEFAULT '',
                extra_data      JSONB DEFAULT '{}'::jsonb,
                uploaded_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)

        cur.execute("""
            CREATE TABLE IF NOT EXISTS employee_skills (
                id              SERIAL PRIMARY KEY,
                employee_id     VARCHAR(32),
                leaf_skill      TEXT DEFAULT '',
                skill_category  TEXT DEFAULT '',
                skill_group     TEXT DEFAULT '',
                skill_subgroup  TEXT DEFAULT '',
                skill_rating    INTEGER DEFAULT 1,
                experience      NUMERIC(5,1) DEFAULT 0,
                endorsement_status VARCHAR(32) DEFAULT '',
                skill_type      VARCHAR(32) DEFAULT '',
                is_staffing     VARCHAR(16) DEFAULT '',
                bench_flag      VARCHAR(32) DEFAULT '',
                extra_data      JSONB DEFAULT '{}'::jsonb,
                uploaded_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)

        # --- Users table ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id              SERIAL PRIMARY KEY,
                username        VARCHAR(64) UNIQUE NOT NULL,
                password_hash   VARCHAR(256) NOT NULL,
                display_name    TEXT NOT NULL DEFAULT '',
                role            VARCHAR(32) NOT NULL DEFAULT 'MANAGER',
                email           TEXT DEFAULT '',
                department      VARCHAR(128) DEFAULT '',
                is_active       BOOLEAN DEFAULT TRUE,
                created_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                created_by      VARCHAR(64) DEFAULT 'system'
            );
        """)

        # --- Data Upload Log table ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS data_upload_log (
                id              SERIAL PRIMARY KEY,
                table_name      VARCHAR(64) NOT NULL,
                file_name       TEXT DEFAULT '',
                row_count       INTEGER DEFAULT 0,
                uploaded_by     VARCHAR(64) DEFAULT 'admin',
                uploaded_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("""
            CREATE INDEX IF NOT EXISTS idx_upload_log_table ON data_upload_log (table_name);
        """)
        cur.execute("""
            CREATE INDEX IF NOT EXISTS idx_upload_log_at ON data_upload_log (uploaded_at DESC);
        """)

        # --- Audit Log table ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS audit_log (
                id              SERIAL PRIMARY KEY,
                user_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
                username        VARCHAR(64) DEFAULT '',
                action          VARCHAR(64) NOT NULL,
                details         TEXT DEFAULT '',
                ip_address      VARCHAR(64) DEFAULT '',
                created_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)

        # --- User Sessions table ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS user_sessions (
                token       VARCHAR(64) PRIMARY KEY,
                user_id     INTEGER NOT NULL,
                username    VARCHAR(64) NOT NULL,
                display_name TEXT NOT NULL DEFAULT '',
                role        VARCHAR(32) NOT NULL DEFAULT 'MANAGER',
                email       TEXT DEFAULT '',
                department  VARCHAR(128) DEFAULT '',
                created_at  TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                expires_at  TIMESTAMP WITH TIME ZONE DEFAULT (CURRENT_TIMESTAMP + INTERVAL '7 days')
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_sessions_token ON user_sessions (token);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_sessions_expires ON user_sessions (expires_at);")

        # --- Signup Requests table ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS signup_requests (
                id          SERIAL PRIMARY KEY,
                full_name   TEXT NOT NULL,
                email       TEXT NOT NULL,
                department  TEXT DEFAULT '',
                message     TEXT DEFAULT '',
                status      VARCHAR(16) DEFAULT 'pending',
                reviewed_by VARCHAR(64) DEFAULT '',
                reviewed_at TIMESTAMP WITH TIME ZONE,
                created_at  TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_signup_requests_status ON signup_requests (status);")

        # --- SO Run History table (append-only, one row per run) ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS so_run_history (
                id                  SERIAL PRIMARY KEY,
                so_id               VARCHAR(64) NOT NULL,
                user_id             INTEGER DEFAULT 1,
                run_by_name         TEXT DEFAULT '',
                match_count         INTEGER DEFAULT 0,
                viable_count        INTEGER DEFAULT 0,
                has_gap             BOOLEAN DEFAULT FALSE,
                recommendation      TEXT DEFAULT '',
                urgency             VARCHAR(16) DEFAULT '',
                department_id       VARCHAR(128) DEFAULT '',
                data_sources        JSONB DEFAULT '{}',
                candidates_snapshot JSONB DEFAULT '[]',
                execution_code      TEXT DEFAULT '',
                created_at          TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_run_history_so ON so_run_history (so_id);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_run_history_user ON so_run_history (user_id);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_run_history_created ON so_run_history (created_at DESC);")

        # --- Signal Assignments table (persistent SO assignment state) ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS signal_assignments (
                so_id           VARCHAR(64) PRIMARY KEY,
                assigned_to     TEXT DEFAULT '',
                assigned_by     VARCHAR(64) DEFAULT '',
                signal_status   VARCHAR(32) DEFAULT 'OPEN',
                assigned_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                updated_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_sig_assign_status ON signal_assignments (signal_status);")

        # --- Async Jobs table ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS jobs (
                id              VARCHAR(64) PRIMARY KEY,
                user_id         INTEGER DEFAULT 1,
                so_id           VARCHAR(64) DEFAULT '',
                raw_signal      TEXT DEFAULT '',
                status          VARCHAR(16) DEFAULT 'pending',
                result          JSONB,
                error_message   TEXT DEFAULT '',
                created_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                updated_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_jobs_user ON jobs (user_id);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs (status);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_jobs_created ON jobs (created_at DESC);")

        # --- User Credits table ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS user_credits (
                user_id         INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                monthly_limit   INTEGER NOT NULL DEFAULT 50,
                current_credits INTEGER NOT NULL DEFAULT 50,
                last_reset_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
        """)

        # --- Credit Requests table ---
        cur.execute("""
            CREATE TABLE IF NOT EXISTS credit_requests (
                id              SERIAL PRIMARY KEY,
                user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                amount          INTEGER NOT NULL DEFAULT 5,
                reason          TEXT DEFAULT '',
                status          VARCHAR(16) NOT NULL DEFAULT 'pending',
                reviewed_by     INTEGER REFERENCES users(id),
                reviewed_at     TIMESTAMPTZ,
                created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_credit_requests_user ON credit_requests (user_id);")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_credit_requests_status ON credit_requests (status);")

        # Commit all CREATE TABLE statements before any migration that might rollback
        conn.commit()

        # Create indexes
        for idx_sql in [
            "CREATE INDEX IF NOT EXISTS idx_match_results_so_id ON match_results (so_id);",
            "CREATE INDEX IF NOT EXISTS idx_match_results_dept ON match_results (department_id);",
            "CREATE INDEX IF NOT EXISTS idx_match_results_created ON match_results (created_at DESC);",
            "CREATE INDEX IF NOT EXISTS idx_agent_logs_run_id ON agent_run_logs (run_id);",
            "CREATE INDEX IF NOT EXISTS idx_agent_logs_agent ON agent_run_logs (agent_name);",
            "CREATE INDEX IF NOT EXISTS idx_demand_cache_so_id ON demand_cache (so_id);",
            "CREATE INDEX IF NOT EXISTS idx_ris_emplid ON ris_employees (emplid);",
            "CREATE INDEX IF NOT EXISTS idx_ris_ssl ON ris_employees (ssl_pod);",
            "CREATE INDEX IF NOT EXISTS idx_ris_task ON ris_employees (task_type);",
            "CREATE INDEX IF NOT EXISTS idx_so_demands_so_id ON so_demands (so_id);",
            "CREATE INDEX IF NOT EXISTS idx_so_demands_dept ON so_demands (department);",
            "CREATE INDEX IF NOT EXISTS idx_so_demands_priority ON so_demands (priority);",
            "CREATE INDEX IF NOT EXISTS idx_skills_emp_id ON employee_skills (employee_id);",
            "CREATE INDEX IF NOT EXISTS idx_skills_leaf ON employee_skills (leaf_skill);",
            "CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);",
            "CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);",
            "CREATE INDEX IF NOT EXISTS idx_audit_log_user ON audit_log (user_id);",
            "CREATE INDEX IF NOT EXISTS idx_audit_log_action ON audit_log (action);",
            "CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log (created_at DESC);",
        ]:
            cur.execute(idx_sql)

        # --- Migrate bench_aging from INTEGER → NUMERIC(8,2) if needed ---
        # NOTE: uses plain cursor (row is a tuple), so access by index not .get()
        try:
            cur.execute("""
                SELECT data_type FROM information_schema.columns
                WHERE table_name='ris_employees' AND column_name='bench_aging'
            """)
            row = cur.fetchone()
            if row and row[0] == 'integer':
                cur.execute("""
                    ALTER TABLE ris_employees
                    ALTER COLUMN bench_aging TYPE NUMERIC(8,2)
                    USING bench_aging::NUMERIC(8,2)
                """)
                log.info("Migrated ris_employees.bench_aging INTEGER -> NUMERIC(8,2)")
                conn.commit()
        except Exception as e:
            log.warning("bench_aging migration skipped: %s", e)
            conn.rollback()

        # --- Migrate so_run_history: add new columns if missing ---
        for col_name, col_def, col_log in [
            ("data_sources",        "JSONB DEFAULT '{}'",   "data_sources"),
            ("candidates_snapshot", "JSONB DEFAULT '[]'",   "candidates_snapshot"),
            ("execution_code",      "TEXT  DEFAULT ''",     "execution_code"),
        ]:
            try:
                cur.execute("""
                    SELECT column_name FROM information_schema.columns
                    WHERE table_name='so_run_history' AND column_name=%s
                """, (col_name,))
                if not cur.fetchone():
                    cur.execute(f"ALTER TABLE so_run_history ADD COLUMN {col_name} {col_def}")
                    log.info("Added %s column to so_run_history", col_log)
                    conn.commit()
            except Exception as e:
                log.warning("so_run_history %s migration skipped: %s", col_log, e)
                conn.rollback()

        # --- Seed hardcoded admin user ---
        admin_hash = _hash_password("admin")
        cur.execute("""
            INSERT INTO users (username, password_hash, display_name, role, email, created_by)
            VALUES (%s, %s, %s, %s, %s, %s)
            ON CONFLICT (username) DO NOTHING;
        """, ("admin", admin_hash, "System Administrator", "ADMIN", "admin@itcinfotech.com", "system"))

        conn.commit()
        cur.close()
        conn.close()
        log.info("PostgreSQL schema initialized (host=%s, db=%s)",
                 DB_CONFIG["host"], DB_CONFIG["dbname"])
    except Exception as e:
        log.error("PostgreSQL init failed: %s", str(e))
        log.error("Make sure PostgreSQL is running and database '%s' exists.", DB_CONFIG["dbname"])
        log.error("Run: psql -U postgres -f init_db.sql")
        raise


# ---------------------------------------------------------------------------
# User Management (CRUD)
# ---------------------------------------------------------------------------
# In-memory session cache (backed by PostgreSQL for persistence across restarts)
# Each entry: {user fields..., "_expires": float (unix timestamp)}
_sessions: dict[str, dict] = {}

SESSION_TTL_SECONDS = 3 * 60 * 60  # 3-hour sliding window


def authenticate_user(username: str, password: str) -> dict | None:
    """Authenticate a user by username and password. Returns user dict + token or None."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("SELECT * FROM users WHERE username = %s AND is_active = TRUE;", (username,))
    user = cur.fetchone()
    cur.close()
    conn.close()

    if not user:
        return None

    if user["password_hash"] != _hash_password(password):
        return None

    # Create session
    token = _generate_token()
    user_data = {
        "id": user["id"],
        "username": user["username"],
        "display_name": user["display_name"],
        "role": user["role"],
        "email": user["email"],
        "department": user["department"],
    }
    # Store in memory with expiry timestamp
    _sessions[token] = {**user_data, "_expires": time.time() + SESSION_TTL_SECONDS}

    # Persist session to DB with explicit 3-hour TTL
    try:
        conn2 = _get_conn()
        cur2 = conn2.cursor()
        cur2.execute("""
            INSERT INTO user_sessions (token, user_id, username, display_name, role, email, department, expires_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, NOW() + INTERVAL '3 hours')
            ON CONFLICT (token) DO NOTHING
        """, (token, user_data["id"], user_data["username"], user_data["display_name"],
              user_data["role"], user_data["email"], user_data["department"]))
        conn2.commit()
        cur2.close()
        conn2.close()
    except Exception as e:
        log.error("Failed to persist session to DB: %s", e)

    # Audit
    log_audit(user["id"], user["username"], "LOGIN", "User logged in")

    return {**user_data, "token": token}


def get_user_by_token(token: str) -> dict | None:
    """Retrieve user from session token — checks memory cache first, then DB."""
    if token in _sessions:
        entry = _sessions[token]
        if entry.get("_expires", 0) > time.time():
            # Return user dict without internal tracking fields
            return {k: v for k, v in entry.items() if not k.startswith("_")}
        # Expired in memory — evict and fall through to DB check
        del _sessions[token]

    # Try DB (e.g. after server restart or memory eviction)
    try:
        conn = _get_conn()
        cur = _dict_cursor(conn)
        cur.execute("""
            SELECT user_id as id, username, display_name, role, email, department
            FROM user_sessions
            WHERE token = %s AND expires_at > NOW()
        """, (token,))
        row = cur.fetchone()
        cur.close()
        conn.close()
        if row:
            user_data = dict(row)
            _sessions[token] = {**user_data, "_expires": time.time() + SESSION_TTL_SECONDS}
            return user_data
    except Exception as e:
        log.error("Session DB lookup failed: %s", e)
    return None


def extend_session(token: str) -> None:
    """Slide the session expiry window by SESSION_TTL_SECONDS from now."""
    new_ts = time.time() + SESSION_TTL_SECONDS
    if token in _sessions:
        _sessions[token]["_expires"] = new_ts
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute(
            "UPDATE user_sessions SET expires_at = NOW() + INTERVAL '3 hours' WHERE token = %s",
            (token,),
        )
        conn.commit()
        cur.close()
        conn.close()
    except Exception as e:
        log.warning("Failed to extend session in DB: %s", e)


def logout_user(token: str):
    """Remove session from memory and DB."""
    user = _sessions.pop(token, None)
    if user:
        log_audit(user["id"], user["username"], "LOGOUT", "User logged out")
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute("DELETE FROM user_sessions WHERE token = %s", (token,))
        conn.commit()
        cur.close()
        conn.close()
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Signal Assignments
# ---------------------------------------------------------------------------
def assign_signals(so_ids: list, assigned_to: str, assigned_by: str = "") -> int:
    """Upsert assignment for one or more SO IDs. Returns count of rows affected."""
    if not so_ids:
        return 0
    conn = _get_conn()
    cur = conn.cursor()
    count = 0
    for so_id in so_ids:
        status = "ASSIGNED" if assigned_to else "OPEN"
        cur.execute("""
            INSERT INTO signal_assignments (so_id, assigned_to, assigned_by, signal_status, updated_at)
            VALUES (%s, %s, %s, %s, NOW())
            ON CONFLICT (so_id) DO UPDATE
                SET assigned_to   = EXCLUDED.assigned_to,
                    assigned_by   = EXCLUDED.assigned_by,
                    signal_status = EXCLUDED.signal_status,
                    updated_at    = NOW()
        """, (so_id, assigned_to, assigned_by, status))
        count += 1
    conn.commit()
    cur.close()
    conn.close()
    return count


def get_signal_assignments(so_ids: list | None = None) -> dict:
    """
    Return assignment state keyed by so_id.
    If so_ids is None/empty, returns all rows.
    """
    conn = _get_conn()
    cur = _dict_cursor(conn)
    if so_ids:
        cur.execute(
            "SELECT so_id, assigned_to, assigned_by, signal_status, assigned_at, updated_at "
            "FROM signal_assignments WHERE so_id = ANY(%s)",
            (list(so_ids),)
        )
    else:
        cur.execute(
            "SELECT so_id, assigned_to, assigned_by, signal_status, assigned_at, updated_at "
            "FROM signal_assignments"
        )
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return {r["so_id"]: dict(r) for r in rows}


def create_signup_request(full_name: str, email: str, department: str = "", message: str = "") -> dict:
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("""
        INSERT INTO signup_requests (full_name, email, department, message)
        VALUES (%s, %s, %s, %s) RETURNING *
    """, (full_name, email, department, message))
    row = cur.fetchone()
    conn.commit(); cur.close(); conn.close()
    return dict(row)


def list_signup_requests(status: str = "pending") -> list:
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("SELECT * FROM signup_requests WHERE status = %s ORDER BY created_at DESC", (status,))
    rows = cur.fetchall()
    cur.close(); conn.close()
    return [dict(r) for r in rows]


def approve_signup_request(req_id: int, admin_username: str, role: str = "MANAGER") -> dict:
    """Approve a signup request: create the user account and mark request approved."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("SELECT * FROM signup_requests WHERE id = %s", (req_id,))
    req = cur.fetchone()
    if not req:
        cur.close(); conn.close()
        raise ValueError("Request not found")
    import secrets as _s
    tmp_password = _s.token_hex(8)   # temporary password sent to user
    username = req["email"].split("@")[0].lower().replace(".", "_")
    cur.execute("""
        INSERT INTO users (username, password_hash, display_name, role, email, department, created_by)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (username) DO UPDATE SET is_active=TRUE, role=EXCLUDED.role
        RETURNING *
    """, (username, _hash_password(tmp_password), req["full_name"], role,
          req["email"], req["department"], admin_username))
    new_user = cur.fetchone()
    cur.execute("""
        UPDATE signup_requests SET status='approved', reviewed_by=%s, reviewed_at=NOW()
        WHERE id=%s
    """, (admin_username, req_id))
    conn.commit(); cur.close(); conn.close()
    return {"user": dict(new_user), "temp_password": tmp_password}


def reject_signup_request(req_id: int, admin_username: str) -> bool:
    conn = _get_conn()
    cur = conn.cursor()
    cur.execute("""
        UPDATE signup_requests SET status='rejected', reviewed_by=%s, reviewed_at=NOW()
        WHERE id=%s
    """, (admin_username, req_id))
    conn.commit(); cur.close(); conn.close()
    return True


def create_user(username: str, password: str, display_name: str, role: str,
                email: str = "", department: str = "", created_by: str = "admin") -> dict:
    """Create a new user. Returns the new user dict."""
    conn = _get_conn()
    cur = _dict_cursor(conn)

    password_hash = _hash_password(password)

    try:
        cur.execute("""
            INSERT INTO users (username, password_hash, display_name, role, email, department, created_by)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            RETURNING id, username, display_name, role, email, department, is_active, created_at, created_by;
        """, (username, password_hash, display_name, role, email, department, created_by))

        new_user = cur.fetchone()
        conn.commit()
        cur.close()
        conn.close()

        result = dict(new_user)
        if result.get("created_at"):
            result["created_at"] = result["created_at"].isoformat()

        log_audit(None, created_by, "CREATE_USER", f"Created user '{username}' with role '{role}'")
        return result
    except psycopg2.errors.UniqueViolation:
        conn.rollback()
        cur.close()
        conn.close()
        raise ValueError(f"Username '{username}' already exists.")


def list_users() -> list[dict]:
    """List all users (excluding password_hash)."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("""
        SELECT id, username, display_name, role, email, department, is_active, created_at, created_by
        FROM users ORDER BY created_at ASC;
    """)
    rows = cur.fetchall()
    cur.close()
    conn.close()

    return [
        {**dict(r), "created_at": r["created_at"].isoformat() if r["created_at"] else ""}
        for r in rows
    ]


def update_user(user_id: int, display_name: str = None, role: str = None,
                email: str = None, department: str = None, password: str = None,
                is_active: bool = None, updated_by: str = "admin") -> dict | None:
    """Update a user's fields. Returns updated user or None."""
    conn = _get_conn()
    cur = _dict_cursor(conn)

    # Build dynamic SET clause
    updates = []
    params = []
    if display_name is not None:
        updates.append("display_name = %s")
        params.append(display_name)
    if role is not None:
        updates.append("role = %s")
        params.append(role)
    if email is not None:
        updates.append("email = %s")
        params.append(email)
    if department is not None:
        updates.append("department = %s")
        params.append(department)
    if password is not None:
        updates.append("password_hash = %s")
        params.append(_hash_password(password))
    if is_active is not None:
        updates.append("is_active = %s")
        params.append(is_active)

    if not updates:
        cur.close()
        conn.close()
        return None

    params.append(user_id)
    sql = f"UPDATE users SET {', '.join(updates)} WHERE id = %s RETURNING id, username, display_name, role, email, department, is_active, created_at, created_by;"
    cur.execute(sql, params)
    row = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()

    if row:
        result = dict(row)
        if result.get("created_at"):
            result["created_at"] = result["created_at"].isoformat()
        log_audit(None, updated_by, "UPDATE_USER", f"Updated user id={user_id}")
        return result
    return None


def delete_user(user_id: int, deleted_by: str = "admin") -> bool:
    """Deactivate a user (soft delete). Cannot deactivate the admin user."""
    conn = _get_conn()
    cur = _dict_cursor(conn)

    # Protect the admin user
    cur.execute("SELECT username FROM users WHERE id = %s;", (user_id,))
    row = cur.fetchone()
    if not row or row["username"] == "admin":
        cur.close()
        conn.close()
        return False

    cur.execute("UPDATE users SET is_active = FALSE WHERE id = %s;", (user_id,))
    conn.commit()
    cur.close()
    conn.close()

    log_audit(None, deleted_by, "DEACTIVATE_USER", f"Deactivated user id={user_id}")
    return True


def log_audit(user_id: int | None, username: str, action: str, details: str = "", ip: str = ""):
    """Write an entry to the audit_log table."""
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute("""
            INSERT INTO audit_log (user_id, username, action, details, ip_address)
            VALUES (%s, %s, %s, %s, %s);
        """, (user_id, username, action, details[:500], ip))
        conn.commit()
        cur.close()
        conn.close()
    except Exception as e:
        log.warning("Failed to write audit log: %s", str(e))


# ---------------------------------------------------------------------------
# Save match result
# ---------------------------------------------------------------------------
def save_match_result(result: dict, user_id: int = 1):
    """
    Persist the full output of an agent pipeline to the database,
    along with the user_id that ran it.
    """
    if "error" in result:
        log.warning("Skipping persistence of error result: %s", result["error"])
        return

    conn = _get_conn()
    cur = _dict_cursor(conn)
    
    # Auto-migration for user_id
    try:
        cur.execute("SELECT column_name FROM information_schema.columns WHERE table_name='match_results' AND column_name='user_id'")
        if not cur.fetchone():
            log.info("Migrating match_results to include user_id...")
            cur.execute("ALTER TABLE match_results ADD COLUMN user_id INTEGER DEFAULT 1")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_match_results_user ON match_results (user_id)")
    except Exception as e:
        log.warning("Failed to auto-migrate match_results user_id: %s", e)
        conn.rollback()

    so_id = result.get("so_id", "UNKNOWN")
    now = datetime.now(timezone.utc)

    # Delete previous results for this SO
    cur.execute("DELETE FROM match_results WHERE so_id = %s", (so_id,))

    # Build gap data
    gap = result.get("gap_analysis", {})
    gap_json = json.dumps(gap)
    match_json = json.dumps(result.get("matches", [])[:20])

    cur.execute("""
        INSERT INTO match_results (
            user_id, so_id, project_id, department_id, urgency, strategy,
            is_cross_dept, total_evaluated, viable_count, required_qty,
            has_gap, recommendation, gap_details, match_data, gap_data,
            enrichment, executive_summary, created_at
        ) VALUES (
            %s, %s, %s, %s, %s, %s,
            %s, %s, %s, %s,
            %s, %s, %s, %s, %s,
            %s, %s, %s
        )
    """, (
        user_id,
        so_id,
        result.get("project_id", ""),
        result.get("department_id", ""),
        result.get("urgency", "MEDIUM"),
        result.get("allocation_strategy", ""),
        result.get("is_cross_department", False),
        result.get("total_candidates_evaluated", 0),
        result.get("viable_candidates", 0),
        result.get("required_quantity", 1),
        gap.get("has_critical_gap", False),
        gap.get("recommendation", ""),
        gap.get("description", ""),
        match_json,
        gap_json,
        result.get("enrichment", ""),
        result.get("executive_summary", ""),
        now,
    ))

    conn.commit()
    cur.close()
    conn.close()
    log.info("Saved match result for SO %s (%d candidates)", so_id, len(result.get("matches", [])))


# ---------------------------------------------------------------------------
# Retrieve match result
# ---------------------------------------------------------------------------
def get_saved_match(so_id: str) -> dict:
    """Retrieve persisted match results for an SO ID."""
    conn = _get_conn()
    cur = _dict_cursor(conn)

    cur.execute("""
        SELECT * FROM match_results
        WHERE so_id = %s
        ORDER BY created_at DESC LIMIT 1
    """, (so_id,))

    row = cur.fetchone()
    cur.close()
    conn.close()

    if not row:
        return None

    matches = row["match_data"] if isinstance(row["match_data"], list) else json.loads(row["match_data"])
    gap_data = row["gap_data"] if isinstance(row["gap_data"], dict) else json.loads(row["gap_data"])

    return {
        "so_id": row["so_id"],
        "project_id": row["project_id"],
        "department_id": row["department_id"],
        "urgency": row["urgency"],
        "strategy": row["strategy"],
        "is_cross_department": row["is_cross_dept"],
        "total_evaluated": row["total_evaluated"],
        "viable_count": row["viable_count"],
        "required_quantity": row["required_qty"],
        "candidates": matches,
        "has_gap": row["has_gap"],
        "recommendation": row["recommendation"],
        "gap_details": row["gap_details"],
        "gap_analysis": gap_data,
        "enrichment": row["enrichment"],
        "executive_summary": row["executive_summary"],
        "persisted_at": row["created_at"].isoformat() if row["created_at"] else "",
    }


# ---------------------------------------------------------------------------
# SO Demand lookup
# ---------------------------------------------------------------------------
def get_so_demand(so_id: str) -> dict:
    """Look up an SO's demand data from the so_demands table."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("SELECT * FROM so_demands WHERE so_id = %s LIMIT 1", (so_id,))
    row = cur.fetchone()
    cur.close()
    conn.close()
    if not row:
        return {}
    return dict(row)


# ---------------------------------------------------------------------------
# Match history
# ---------------------------------------------------------------------------
def get_match_history(limit: int = 50, user_id: int = None) -> list:
    """Get recent match results summary, optionally filtered by user."""
    conn = _get_conn()
    cur = _dict_cursor(conn)

    query = """
        SELECT so_id, department_id, urgency, created_at,
               has_gap, recommendation, viable_count,
               jsonb_array_length(match_data) as match_count
        FROM match_results
    """
    params = []
    
    if user_id is not None:
        query += " WHERE user_id = %s"
        params.append(user_id)
        
    query += " ORDER BY created_at DESC LIMIT %s"
    params.append(limit)

    cur.execute(query, tuple(params))

    rows = cur.fetchall()
    cur.close()
    conn.close()

    return [
        {
            "so_id": r["so_id"],
            "department_id": r["department_id"],
            "urgency": r["urgency"],
            "created_at": r["created_at"].isoformat() if r["created_at"] else "",
            "has_critical_gap": r["has_gap"],
            "recommendation": r["recommendation"],
            "match_count": r["match_count"] or 0,
        }
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Agent run logging (to DB)
# ---------------------------------------------------------------------------
def log_agent_run(run_id: str, agent_name: str, node_name: str,
                  status: str = "started", duration_ms: int = 0,
                  input_summary: str = "", output_summary: str = "",
                  error_message: str = ""):
    """Log an agent node execution to the database."""
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute("""
            INSERT INTO agent_run_logs
                (run_id, agent_name, node_name, status, duration_ms,
                 input_summary, output_summary, error_message)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """, (run_id, agent_name, node_name, status, duration_ms,
              input_summary[:500], output_summary[:500], error_message[:500]))
        conn.commit()
        cur.close()
        conn.close()
    except Exception as e:
        log.warning("Failed to log agent run: %s", str(e))


# ---------------------------------------------------------------------------
# Async Job CRUD
# ---------------------------------------------------------------------------
import uuid as _uuid


def create_job(user_id: int, so_id: str = "", raw_signal: str = "") -> str:
    """Insert a new job row with status='pending'. Returns the job_id."""
    job_id = str(_uuid.uuid4())
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO jobs (id, user_id, so_id, raw_signal, status) VALUES (%s,%s,%s,%s,'pending')",
            (job_id, user_id, so_id, raw_signal),
        )
        conn.commit()
        cur.close()
        conn.close()
    except Exception as e:
        log.error("create_job failed: %s", e)
    return job_id


def update_job(job_id: str, status: str, result: dict = None, error: str = ""):
    """Update job status, result, and error_message."""
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute(
            "UPDATE jobs SET status=%s, result=%s, error_message=%s, updated_at=NOW() WHERE id=%s",
            (status, json.dumps(result) if result is not None else None, error, job_id),
        )
        conn.commit()
        cur.close()
        conn.close()
    except Exception as e:
        log.error("update_job failed: %s", e)


def get_job(job_id: str) -> dict:
    """Fetch a job row by id. Returns {} if not found."""
    try:
        conn = _get_conn()
        cur = _dict_cursor(conn)
        cur.execute("SELECT id, user_id, so_id, status, result, error_message, created_at, updated_at FROM jobs WHERE id=%s", (job_id,))
        row = cur.fetchone()
        cur.close()
        conn.close()
        if not row:
            return {}
        r = dict(row)
        r["created_at"] = r["created_at"].isoformat() if r["created_at"] else ""
        r["updated_at"] = r["updated_at"].isoformat() if r["updated_at"] else ""
        return r
    except Exception as e:
        log.error("get_job failed: %s", e)
        return {}


# ---------------------------------------------------------------------------
# SO Run History
# ---------------------------------------------------------------------------

def _snapshot_data_sources() -> dict:
    """
    Snapshot the latest upload metadata for each data table.
    Returns a dict keyed by table name with file_name, row_count, uploaded_at, uploaded_by.
    """
    tables = ["ris_employees", "so_demands", "employee_skills"]
    result = {}
    try:
        conn = _get_conn()
        cur = _dict_cursor(conn)
        cur.execute("""
            SELECT DISTINCT ON (table_name)
                table_name, file_name, row_count, uploaded_by,
                uploaded_at AT TIME ZONE 'UTC' AS uploaded_at
            FROM data_upload_log
            WHERE table_name = ANY(%s)
            ORDER BY table_name, uploaded_at DESC
        """, (tables,))
        for row in cur.fetchall():
            result[row["table_name"]] = {
                "file_name": row["file_name"] or "",
                "row_count": row["row_count"] or 0,
                "uploaded_by": row["uploaded_by"] or "",
                "uploaded_at": row["uploaded_at"].isoformat() if row["uploaded_at"] else None,
            }
        cur.close()
        conn.close()
    except Exception as e:
        log.warning("_snapshot_data_sources failed: %s", e)
    return result


def append_run_history(so_id: str, user_id: int, run_by_name: str = "",
                       match_count: int = 0, viable_count: int = 0,
                       has_gap: bool = False, recommendation: str = "",
                       urgency: str = "", department_id: str = "",
                       candidates: list = None, execution_code: str = ""):
    """Append one row to so_run_history. Called every time a match completes."""
    data_sources = _snapshot_data_sources()
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute("""
            INSERT INTO so_run_history
                (so_id, user_id, run_by_name, match_count, viable_count,
                 has_gap, recommendation, urgency, department_id,
                 data_sources, candidates_snapshot, execution_code)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """, (so_id, user_id, run_by_name, match_count, viable_count,
              has_gap, recommendation[:500], urgency, department_id,
              json.dumps(data_sources),
              json.dumps(candidates or []),
              execution_code))
        conn.commit()
        cur.close()
        conn.close()
    except Exception as e:
        log.error("append_run_history failed: %s", e)


def _format_run_row(r: dict) -> dict:
    candidates = r["candidates_snapshot"]
    if isinstance(candidates, str):
        try:
            candidates = json.loads(candidates)
        except Exception:
            candidates = []
    return {
        "id": r["id"],
        "so_id": r["so_id"],
        "run_by": r["display_name"] or f"User #{r['user_id']}",
        "match_count": r["match_count"] or 0,
        "viable_count": r["viable_count"] or 0,
        "has_gap": r["has_gap"],
        "recommendation": r["recommendation"],
        "urgency": r["urgency"],
        "department_id": r["department_id"],
        "created_at": r["created_at"].isoformat() if r["created_at"] else "",
        "data_sources": r["data_sources"] if r["data_sources"] else {},
        "candidates_snapshot": candidates or [],
        "execution_code": r["execution_code"] or "",
    }


def get_so_run_by_id(run_id: int) -> dict:
    """Return a single run record by its primary key (for history tile click)."""
    try:
        conn = _get_conn()
        cur = _dict_cursor(conn)
        cur.execute("""
            SELECT h.id, h.so_id, h.user_id, h.run_by_name, h.match_count,
                   h.viable_count, h.has_gap, h.recommendation, h.urgency,
                   h.department_id, h.created_at, h.data_sources,
                   h.candidates_snapshot, h.execution_code,
                   COALESCE(u.display_name, h.run_by_name) as display_name
            FROM so_run_history h
            LEFT JOIN users u ON h.user_id = u.id
            WHERE h.id = %s
        """, (run_id,))
        row = cur.fetchone()
        cur.close()
        conn.close()
        return _format_run_row(row) if row else None
    except Exception as e:
        log.error("get_so_run_by_id failed: %s", e)
        return None


def get_so_run_history(so_id: str, user_id: int = None) -> list:
    """
    Return all runs for an SO.
    If user_id is provided: only that user's runs (non-admin).
    If user_id is None: all runs (admin).
    """
    try:
        conn = _get_conn()
        cur = _dict_cursor(conn)
        _SO_RUN_COLS = """
            h.id, h.so_id, h.user_id, h.run_by_name, h.match_count,
            h.viable_count, h.has_gap, h.recommendation, h.urgency,
            h.department_id, h.created_at, h.data_sources,
            h.candidates_snapshot, h.execution_code,
            COALESCE(u.display_name, h.run_by_name) as display_name
        """
        if user_id is not None:
            cur.execute(f"""
                SELECT {_SO_RUN_COLS}
                FROM so_run_history h
                LEFT JOIN users u ON h.user_id = u.id
                WHERE h.so_id = %s AND h.user_id = %s
                ORDER BY h.created_at DESC
            """, (so_id, user_id))
        else:
            cur.execute(f"""
                SELECT {_SO_RUN_COLS}
                FROM so_run_history h
                LEFT JOIN users u ON h.user_id = u.id
                WHERE h.so_id = %s
                ORDER BY h.created_at DESC
            """, (so_id,))
        rows = cur.fetchall()
        cur.close()
        conn.close()
        return [_format_run_row(r) for r in rows]
    except Exception as e:
        log.error("get_so_run_history failed: %s", e)
        return []


def count_so_runs(so_id: str) -> int:
    """Return total run count for an SO (across all users)."""
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM so_run_history WHERE so_id = %s", (so_id,))
        count = cur.fetchone()[0]
        cur.close()
        conn.close()
        return count
    except Exception as e:
        log.error("count_so_runs failed: %s", e)
        return 0


# ---------------------------------------------------------------------------
# CSV → DB Ingestion Helpers
# ---------------------------------------------------------------------------

# Column mapping: CSV header → DB column name for each table
RIS_COLUMN_MAP = {
    "Emplid": "emplid",
    "Employee Name": "employee_name",
    "Employee Email ID": "employee_email",
    "Grade": "grade",
    "Employee Status": "employee_status",
    "Department ID": "department_id",
    "SL/IND_CLUSTER": "sl_ind_cluster",
    "SSL/POD": "ssl_pod",
    "PSSL": "pssl",
    "% Allocation": "alloc_pct",
    "Total Allocation %": "total_alloc_pct",
    "Task Type": "task_type",
    "Bench aging": "bench_aging",
    "Past Experience": "past_experience",
    "Current Experience": "curr_experience",
    "Total Experience": "total_experience",
    "Project Id": "project_id",
    "Project Name": "project_name",
    "Project Role": "project_role",
    "Hire Date": "hire_date",
    "Location Category": "location_cat",
    "Country": "country",
    "City": "city",
    "TalentX  - Core Skill": "talentx_core",
    "TalentX  Primary & Seconday Skills": "talentx_skills",
}

SO_COLUMN_MAP = {
    "SO ID": "so_id",
    "Status": "status",
    "Department": "department",
    "SL/IND_CLUSTER": "sl_ind_cluster",
    "Project ID": "project_id",
    "Project Role": "project_role",
    "Technology": "technology",
    "Primary Skill Description": "primary_skill",
    "Secondary Skill Description": "secondary_skill",
    "Total Quantity": "total_quantity",
    "% Allocation": "alloc_pct",
    "Start Date": "start_date",
    "End Date": "end_date",
    "Experience": "experience",
    "Priority": "priority",
    "Grade": "grade",
    "Industry Domain": "industry_domain",
    "Project Based SSL": "proj_ssl",
    "Project Based SL": "proj_sl",
    "Resource Base SL": "res_sl",
    "Resource Base SSL": "res_ssl",
    "Customer Name/Prospect Name": "customer_name",
}

SKILLS_COLUMN_MAP = {
    "Employee ID": "employee_id",
    "Leaf Skill": "leaf_skill",
    "Skill Category": "skill_category",
    "Skill Group": "skill_group",
    "Skill Sub-Group": "skill_subgroup",
    "Skill Rating": "skill_rating",
    "Experience": "experience",
    "Endorsement Status": "endorsement_status",
    "Skill Type": "skill_type",
    "Is Staffing Skill": "is_staffing",
    "Bench/Non Bench": "bench_flag",
}


def _ensure_numeric_columns(table_name: str):
    """
    Fix any INTEGER columns that should be NUMERIC before ingesting.
    Runs in its own connection+commit so it is never rolled back by ingest errors.
    """
    fixes = {
        "ris_employees": [("bench_aging", "NUMERIC(8,2)")]
    }
    if table_name not in fixes:
        return
    try:
        conn = _get_conn()
        cur = conn.cursor()
        for col_name, new_type in fixes[table_name]:
            cur.execute("""
                SELECT data_type FROM information_schema.columns
                WHERE table_name = %s AND column_name = %s
            """, (table_name, col_name))
            row = cur.fetchone()
            if row and row[0] in ("integer", "smallint", "bigint"):
                cur.execute(f"""
                    ALTER TABLE {table_name}
                    ALTER COLUMN {col_name} TYPE {new_type}
                    USING {col_name}::{new_type}
                """)
                log.info("Auto-fixed %s.%s → %s", table_name, col_name, new_type)
        conn.commit()
        cur.close()
        conn.close()
    except Exception as e:
        log.warning("_ensure_numeric_columns failed for %s: %s", table_name, e)


def ingest_csv_to_db(table_name: str, df, column_map: dict):
    """
    Truncate the table and bulk-insert DataFrame rows.
    Columns not in column_map are stored as JSON in extra_data.
    """
    import pandas as pd

    # Ensure column types are correct before inserting (e.g. bench_aging NUMERIC not INTEGER)
    _ensure_numeric_columns(table_name)

    conn = _get_conn()
    cur = conn.cursor()

    # Strip whitespace from CSV column names and deduplicate
    df.columns = [c.strip() for c in df.columns]
    if df.columns.duplicated().any():
        # Keep first occurrence of each duplicate column
        df = df.loc[:, ~df.columns.duplicated()]

    # Separate known vs extra columns
    known_csv_cols = set(column_map.keys())
    extra_csv_cols = [c for c in df.columns if c not in known_csv_cols]
    db_cols = list(column_map.values())

    # Truncate old data
    cur.execute(f"TRUNCATE TABLE {table_name} RESTART IDENTITY;")

    # Build insert columns
    insert_cols = db_cols + ["extra_data"]
    placeholders = ", ".join(["%s"] * len(insert_cols))
    col_names = ", ".join(insert_cols)
    insert_sql = f"INSERT INTO {table_name} ({col_names}) VALUES ({placeholders})"

    rows_inserted = 0
    for _, row in df.iterrows():
        # Map known columns
        values = []
        for csv_col, db_col in column_map.items():
            val = row.get(csv_col, "")
            # Force scalar — duplicate cols can return a Series
            if isinstance(val, pd.Series):
                val = val.iloc[0] if len(val) > 0 else ""
            if val is None or (not isinstance(val, str) and pd.isna(val)):
                val = None
            else:
                val = str(val).strip()
                # Convert float-like strings to int where possible (e.g. "4830.0" -> 4830)
                if val:
                    try:
                        fval = float(val)
                        if fval == int(fval):
                            val = str(int(fval))
                    except (ValueError, OverflowError):
                        pass
            values.append(val)

        # Build extra_data JSON for unknown columns
        extra = {}
        for col in extra_csv_cols:
            val = row.get(col, "")
            if not pd.isna(val):
                extra[col] = str(val).strip()
        values.append(json.dumps(extra))

        cur.execute(insert_sql, values)
        rows_inserted += 1

    conn.commit()
    cur.close()
    conn.close()
    log.info("Ingested %d rows into %s", rows_inserted, table_name)
    return rows_inserted


def record_upload(table_name: str, file_name: str, row_count: int, uploaded_by: str = "admin"):
    """Record a successful data upload in data_upload_log."""
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO data_upload_log (table_name, file_name, row_count, uploaded_by) VALUES (%s, %s, %s, %s);",
            (table_name, file_name, row_count, uploaded_by),
        )
        conn.commit()
        cur.close()
        conn.close()
    except Exception as e:
        log.warning("record_upload failed: %s", e)


def get_data_freshness() -> dict:
    """
    Return the latest upload timestamp and metadata for each data table.
    Returns a dict keyed by table name with: uploaded_at (ISO str), file_name,
    row_count, uploaded_by, age_hours (float), is_stale_ris (bool — >24h for RIS).
    """
    tables = ["ris_employees", "so_demands", "employee_skills"]
    result = {}
    try:
        conn = _get_conn()
        cur = _dict_cursor(conn)
        for tbl in tables:
            cur.execute(
                "SELECT file_name, row_count, uploaded_by, uploaded_at FROM data_upload_log WHERE table_name = %s ORDER BY uploaded_at DESC LIMIT 1;",
                (tbl,),
            )
            row = cur.fetchone()
            if row:
                uploaded_at = row["uploaded_at"]
                age_hours = (datetime.now(timezone.utc) - uploaded_at).total_seconds() / 3600
                result[tbl] = {
                    "uploaded_at": uploaded_at.isoformat(),
                    "file_name": row["file_name"],
                    "row_count": row["row_count"],
                    "uploaded_by": row["uploaded_by"],
                    "age_hours": round(age_hours, 2),
                    "is_stale": tbl == "ris_employees" and age_hours > 24,
                }
            else:
                result[tbl] = {
                    "uploaded_at": None,
                    "file_name": None,
                    "row_count": 0,
                    "uploaded_by": None,
                    "age_hours": None,
                    "is_stale": tbl == "ris_employees",  # never uploaded = always stale
                }
        cur.close()
        conn.close()
    except Exception as e:
        log.warning("get_data_freshness failed: %s", e)
        for tbl in tables:
            result.setdefault(tbl, {"uploaded_at": None, "age_hours": None, "is_stale": False})
    return result


def load_table_to_df(table_name: str, column_map: dict):
    """
    Load a DB table back into a pandas DataFrame with original CSV column names.
    Returns None if table is empty.
    """
    import pandas as pd

    conn = _get_conn()
    cur = _dict_cursor(conn)

    cur.execute(f"SELECT COUNT(*) as cnt FROM {table_name};")
    count = cur.fetchone()["cnt"]
    if count == 0:
        cur.close()
        conn.close()
        return None

    # Fetch all rows
    db_cols = list(column_map.values()) + ["extra_data"]
    col_str = ", ".join(db_cols)
    cur.execute(f"SELECT {col_str} FROM {table_name};")
    rows = cur.fetchall()
    cur.close()
    conn.close()

    # Reverse map: db_col -> csv_col
    reverse_map = {v: k for k, v in column_map.items()}

    records = []
    for row in rows:
        record = {}
        for db_col, csv_col in reverse_map.items():
            record[csv_col] = row.get(db_col, "")
        # Merge extra_data back as columns
        extra = row.get("extra_data", {})
        if isinstance(extra, str):
            extra = json.loads(extra)
        if extra:
            record.update(extra)
        records.append(record)

    return pd.DataFrame(records)


def get_table_row_count(table_name: str) -> int:
    """Get the row count for a table."""
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute(f"SELECT COUNT(*) FROM {table_name};")
        count = cur.fetchone()[0]
        cur.close()
        conn.close()
        return count
    except Exception:
        return 0


# ---------------------------------------------------------------------------
# User Credits (Usage Limits)
# ---------------------------------------------------------------------------

def _ensure_credit_row(cur, user_id: int) -> None:
    cur.execute("""
        INSERT INTO user_credits (user_id) VALUES (%s)
        ON CONFLICT (user_id) DO NOTHING
    """, (user_id,))


def _apply_weekly_reset(cur, user_id: int) -> None:
    """Reset credits to monthly_limit if 7 days have elapsed since last reset."""
    from datetime import datetime, timezone, timedelta
    cur.execute("SELECT last_reset_at, monthly_limit FROM user_credits WHERE user_id = %s", (user_id,))
    row = cur.fetchone()
    if not row:
        return
    last_reset = row["last_reset_at"]
    if last_reset:
        if hasattr(last_reset, "tzinfo") and last_reset.tzinfo is None:
            last_reset = last_reset.replace(tzinfo=timezone.utc)
        if (datetime.now(timezone.utc) - last_reset) >= timedelta(days=7):
            cur.execute("""
                UPDATE user_credits
                SET current_credits = monthly_limit, last_reset_at = NOW()
                WHERE user_id = %s
            """, (user_id,))


def get_user_credits(user_id: int) -> dict:
    """Return credit info for a user (lazy weekly reset applied)."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    _ensure_credit_row(cur, user_id)
    conn.commit()
    _apply_weekly_reset(cur, user_id)
    conn.commit()
    cur.execute("SELECT * FROM user_credits WHERE user_id = %s", (user_id,))
    row = cur.fetchone()
    cur.close()
    conn.close()
    return dict(row) if row else {"user_id": user_id, "monthly_limit": 50, "current_credits": 50, "last_reset_at": None}


def deduct_credit(user_id: int) -> int:
    """Deduct 1 credit atomically. Returns remaining count. Raises ValueError if none left."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    _ensure_credit_row(cur, user_id)
    conn.commit()
    _apply_weekly_reset(cur, user_id)
    conn.commit()
    cur.execute("""
        UPDATE user_credits
        SET current_credits = current_credits - 1
        WHERE user_id = %s AND current_credits > 0
        RETURNING current_credits
    """, (user_id,))
    row = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()
    if not row:
        raise ValueError("Insufficient credits")
    return row["current_credits"]


def get_all_user_credits() -> list:
    """Admin: return credit info joined with user names for every active user."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("""
        SELECT u.id, u.username, u.display_name, u.role, u.is_active,
               COALESCE(uc.monthly_limit, 50)   AS monthly_limit,
               COALESCE(uc.current_credits, 50) AS current_credits,
               uc.last_reset_at
        FROM users u
        LEFT JOIN user_credits uc ON uc.user_id = u.id
        WHERE u.is_active = TRUE
        ORDER BY u.display_name
    """)
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return [dict(r) for r in rows]


def adjust_user_credits(user_id: int, delta: int) -> dict:
    """Admin: add delta credits (must be a positive multiple of 5)."""
    if delta <= 0 or delta % 5 != 0:
        raise ValueError("delta must be a positive multiple of 5")
    conn = _get_conn()
    cur = _dict_cursor(conn)
    _ensure_credit_row(cur, user_id)
    conn.commit()
    cur.execute("""
        UPDATE user_credits
        SET current_credits = current_credits + %s
        WHERE user_id = %s
        RETURNING *
    """, (delta, user_id))
    row = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()
    return dict(row) if row else {}


def create_credit_request(user_id: int, reason: str = "") -> dict:
    """User: submit a request for 5 additional credits."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("""
        INSERT INTO credit_requests (user_id, amount, reason, status)
        VALUES (%s, 5, %s, 'pending')
        RETURNING *
    """, (user_id, reason[:500]))
    row = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()
    return dict(row) if row else {}


def list_credit_requests(status: str | None = None) -> list:
    """Admin: list credit requests with requester info."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    if status:
        cur.execute("""
            SELECT cr.*, u.display_name, u.username, u.role
            FROM credit_requests cr
            JOIN users u ON u.id = cr.user_id
            WHERE cr.status = %s
            ORDER BY cr.created_at DESC
        """, (status,))
    else:
        cur.execute("""
            SELECT cr.*, u.display_name, u.username, u.role
            FROM credit_requests cr
            JOIN users u ON u.id = cr.user_id
            ORDER BY cr.created_at DESC
        """)
    rows = cur.fetchall()
    cur.close()
    conn.close()
    return [dict(r) for r in rows]


def approve_credit_request(request_id: int, admin_id: int) -> dict:
    """Admin: approve a pending credit request and top up the user's balance."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("SELECT * FROM credit_requests WHERE id = %s AND status = 'pending'", (request_id,))
    req = cur.fetchone()
    if not req:
        cur.close()
        conn.close()
        raise ValueError(f"Pending credit request {request_id} not found")
    req = dict(req)
    cur.execute("""
        UPDATE credit_requests
        SET status = 'approved', reviewed_by = %s, reviewed_at = NOW()
        WHERE id = %s
    """, (admin_id, request_id))
    _ensure_credit_row(cur, req["user_id"])
    conn.commit()
    cur.execute("""
        UPDATE user_credits
        SET current_credits = current_credits + %s
        WHERE user_id = %s
    """, (req["amount"], req["user_id"]))
    conn.commit()
    cur.close()
    conn.close()
    return {"status": "approved", "user_id": req["user_id"], "amount_added": req["amount"]}


def reject_credit_request(request_id: int, admin_id: int) -> dict:
    """Admin: reject a pending credit request."""
    conn = _get_conn()
    cur = _dict_cursor(conn)
    cur.execute("""
        UPDATE credit_requests
        SET status = 'rejected', reviewed_by = %s, reviewed_at = NOW()
        WHERE id = %s AND status = 'pending'
        RETURNING *
    """, (admin_id, request_id))
    row = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()
    if not row:
        raise ValueError(f"Pending credit request {request_id} not found")
    return dict(row)


# ---------------------------------------------------------------------------
# Initialize on import
# ---------------------------------------------------------------------------
init_db()
