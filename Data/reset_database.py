"""
reset_database.py
-----------------
Wipes all application data and history from the PostgreSQL database
and resets it to a clean initial state.

What gets cleared:
  - ris_employees, so_demands, employee_skills    (uploaded CSV data)
  - match_results, demand_cache                   (agent run outputs)
  - so_run_history, agent_run_logs, jobs          (run history)
  - data_upload_log, audit_log                    (system logs)
  - user_sessions, signup_requests               (auth / requests)
  - users                                         (re-seeded with admin only)

What is preserved:
  - Table structure / schema (no tables are dropped)

Usage:
  cd "d:\\ITCI Nexus\\System"
  python ../Data/reset_database.py

  Or from any directory:
  python "d:\\ITCI Nexus\\Data\\reset_database.py"
"""

import os
import sys
import hashlib
import urllib.request
import urllib.error
import json

# Allow running from the Data folder or any directory
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
SYSTEM_DIR = os.path.join(SCRIPT_DIR, "..", "System")
sys.path.insert(0, SYSTEM_DIR)

from dotenv import load_dotenv
load_dotenv(os.path.join(SYSTEM_DIR, ".env"))

import psycopg2

DB_CONFIG = {
    "host":     os.environ.get("POSTGRES_HOST", "localhost"),
    "port":     int(os.environ.get("POSTGRES_PORT", "5432")),
    "dbname":   os.environ.get("POSTGRES_DB",    "itci_nexus"),
    "user":     os.environ.get("POSTGRES_USER",  "postgres"),
    "password": os.environ.get("POSTGRES_PASSWORD", "chaitanya1705"),
}

TABLES_TO_TRUNCATE = [
    # Application / uploaded data
    "ris_employees",
    "so_demands",
    "employee_skills",
    # Agent outputs & caches
    "match_results",
    "demand_cache",
    # Signal assignment state
    "signal_assignments",
    # Run history & logs
    "so_run_history",
    "agent_run_logs",
    "jobs",
    "data_upload_log",
    "audit_log",
    # Auth
    "user_sessions",
    "signup_requests",
    # Users last (foreign keys point here)
    "users",
]

ADMIN_PASSWORD_HASH = hashlib.sha256(b"admin").hexdigest()

RESEED_ADMIN = """
INSERT INTO users (username, password_hash, display_name, role, email, created_by)
VALUES ('admin', %s, 'System Administrator', 'ADMIN', 'admin@itcinfotech.com', 'system')
ON CONFLICT (username) DO UPDATE
    SET password_hash = EXCLUDED.password_hash,
        display_name  = EXCLUDED.display_name,
        role          = EXCLUDED.role,
        is_active     = TRUE;
"""

def confirm():
    print("=" * 60)
    print("  ITCI Nexus — Database Reset")
    print("=" * 60)
    print(f"\n  Target DB : {DB_CONFIG['dbname']}@{DB_CONFIG['host']}:{DB_CONFIG['port']}")
    print("\n  This will permanently delete ALL data, history, uploaded")
    print("  files, agent runs, user accounts (except admin), and logs.")
    print()
    answer = input("  Type  YES  to confirm: ").strip()
    if answer != "YES":
        print("\n  Aborted — no changes made.")
        sys.exit(0)
    print()

def reset():
    conn = psycopg2.connect(**DB_CONFIG)
    conn.autocommit = False
    cur = conn.cursor()

    try:
        for table in TABLES_TO_TRUNCATE:
            print(f"  Truncating  {table} ...", end=" ")
            cur.execute(f"TRUNCATE TABLE {table} RESTART IDENTITY CASCADE;")
            print("done")

        print("\n  Re-seeding admin user ...", end=" ")
        cur.execute(RESEED_ADMIN, (ADMIN_PASSWORD_HASH,))
        print("done")

        conn.commit()
        print("\n  All sequences reset, admin account restored.")
        print("\n" + "=" * 60)
        print("  Reset complete. Log in with:  admin / admin")
        print("=" * 60 + "\n")

    except Exception as e:
        conn.rollback()
        print(f"\n  ERROR: {e}")
        print("  All changes rolled back — database unchanged.")
        sys.exit(1)
    finally:
        cur.close()
        conn.close()

def reload_server(api_base: str = "http://localhost:8000"):
    """
    Tell the running server to drop its in-memory DataStore cache
    so the next request loads from the (now-empty) database.
    Requires the server to be running. Skips gracefully if it is not.
    """
    # First, log in as admin to get a token
    try:
        login_data = json.dumps({"username": "admin", "password": "admin"}).encode()
        req = urllib.request.Request(
            f"{api_base}/api/auth/login",
            data=login_data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            token = json.loads(resp.read()).get("token", "")
    except Exception as e:
        print(f"\n  Server reload skipped — could not reach {api_base} ({e})")
        print("  Restart the server manually to clear in-memory data cache.")
        return

    # Call the reload endpoint
    try:
        req = urllib.request.Request(
            f"{api_base}/api/admin/reload",
            data=b"",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {token}",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            result = json.loads(resp.read())
        print(f"\n  Server in-memory cache cleared: {result}")
    except Exception as e:
        print(f"\n  Reload endpoint failed: {e}")
        print("  Restart the server manually to clear in-memory data cache.")


if __name__ == "__main__":
    confirm()
    reset()
    reload_server()
