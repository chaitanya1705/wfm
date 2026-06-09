-- ============================================================
-- ITCI Nexus -- PostgreSQL Database Initialization Script
-- Run: psql -U postgres -f init_db.sql
-- ============================================================

-- 1. Create the database
CREATE DATABASE itci_nexus;

-- Connect to the database
\c itci_nexus;

-- 2. Match Results table (stores agentic pipeline results)
CREATE TABLE IF NOT EXISTS match_results (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER DEFAULT 1,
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

-- 3. Indexes for fast lookups
CREATE INDEX idx_match_results_user ON match_results (user_id);
CREATE INDEX idx_match_results_so_id ON match_results (so_id);
CREATE INDEX idx_match_results_dept ON match_results (department_id);
CREATE INDEX idx_match_results_created ON match_results (created_at DESC);
CREATE INDEX idx_match_results_urgency ON match_results (urgency);

-- 4. Agent Run Logs table (tracks each agent execution)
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

CREATE INDEX idx_agent_logs_run_id ON agent_run_logs (run_id);
CREATE INDEX idx_agent_logs_agent ON agent_run_logs (agent_name);
CREATE INDEX idx_agent_logs_created ON agent_run_logs (created_at DESC);

-- 5. Demand Cache table (caches parsed demands)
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

CREATE INDEX idx_demand_cache_so_id ON demand_cache (so_id);

-- 6. RIS Employees table (CSV ingestion)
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
    bench_aging     INTEGER DEFAULT 0,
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

CREATE INDEX IF NOT EXISTS idx_ris_emplid ON ris_employees (emplid);
CREATE INDEX IF NOT EXISTS idx_ris_ssl ON ris_employees (ssl_pod);
CREATE INDEX IF NOT EXISTS idx_ris_task ON ris_employees (task_type);

-- 7. SO Demands table (CSV ingestion)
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

CREATE INDEX IF NOT EXISTS idx_so_demands_so_id ON so_demands (so_id);
CREATE INDEX IF NOT EXISTS idx_so_demands_dept ON so_demands (department);
CREATE INDEX IF NOT EXISTS idx_so_demands_priority ON so_demands (priority);

-- 8. Employee Skills table (CSV ingestion)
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

CREATE INDEX IF NOT EXISTS idx_skills_emp_id ON employee_skills (employee_id);
CREATE INDEX IF NOT EXISTS idx_skills_leaf ON employee_skills (leaf_skill);

-- 9. Users table (authentication & RBAC)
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

CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);

-- Seed hardcoded admin user (password = sha256 of 'admin')
INSERT INTO users (username, password_hash, display_name, role, email, created_by)
VALUES (
    'admin',
    '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918',
    'System Administrator',
    'ADMIN',
    'admin@itcinfotech.com',
    'system'
) ON CONFLICT (username) DO NOTHING;

-- 10. Audit Log table (tracks logins, user creation, role changes)
CREATE TABLE IF NOT EXISTS audit_log (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
    username        VARCHAR(64) DEFAULT '',
    action          VARCHAR(64) NOT NULL,
    details         TEXT DEFAULT '',
    ip_address      VARCHAR(64) DEFAULT '',
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_log_user ON audit_log (user_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_action ON audit_log (action);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log (created_at DESC);

-- 11. Grant privileges (for local development)
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO postgres;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO postgres;

-- Verify
SELECT 'Database itci_nexus initialized successfully' AS status;
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
