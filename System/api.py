"""
api.py — FastAPI REST endpoints for the Workforce Orchestration System.
All matching logic flows through the agentic LangGraph pipeline.
"""

from fastapi import FastAPI, Query, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from pydantic import BaseModel
from typing import Optional, Literal
import os
import shutil
import uuid
import threading
import logging
import json
import pandas as pd

# ---------------------------------------------------------------------------
# Structured JSON logging (must be configured before any logger is created)
# ---------------------------------------------------------------------------
class _JsonFormatter(logging.Formatter):
    def format(self, record):
        entry = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        if hasattr(record, "request_id"):
            entry["request_id"] = record.request_id
        if record.exc_info:
            entry["exc"] = self.formatException(record.exc_info)
        return json.dumps(entry)

_handler = logging.StreamHandler()
_handler.setFormatter(_JsonFormatter())
logging.basicConfig(handlers=[_handler], level=logging.INFO, force=True)
log = logging.getLogger("nexus.api")

# ---------------------------------------------------------------------------
# Rate limiter (slowapi)
# ---------------------------------------------------------------------------
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded


def _user_key(request) -> str:
    """Rate-limit key: use token prefix when authenticated, else IP."""
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        return f"token:{auth[7:][:20]}"
    return get_remote_address(request)


limiter = Limiter(key_func=_user_key)

# ---------------------------------------------------------------------------
# Global AI concurrency semaphore (max 4 simultaneous LLM pipeline calls)
# ---------------------------------------------------------------------------
_ai_semaphore = threading.Semaphore(4)

from core.data_loader import (
    get_store, C_SSL, C_EMPLID, C_EMP_NAME, C_GRADE,
    C_TOTAL_EXP, C_TOTAL_ALLOC, C_TASK_TYPE, C_SL,
)
from agents.smart_matcher.graph import run_smart_match_graph
from agents.smart_matcher.schema import SmartMatchResponse, SODetails, CandidateMatch
from agents.config import normalize_to_is_grade
from agents.demand_analyst.decoder import decode_so_demand, list_demands
from agents.demand_analyst.main import run_demand_analyst
from agents.demand_analyst.schema import DemandInput
from agents.gap_advisor.main import run_gap_advisor
from agents.gap_advisor.schema import GapInput
from core.persistence import (
    get_saved_match, get_match_history, get_so_demand,
    authenticate_user, get_user_by_token, logout_user, extend_session,
    create_user, list_users, update_user, delete_user,
    create_signup_request, list_signup_requests,
    approve_signup_request, reject_signup_request,
    create_job, update_job, get_job, _get_conn,
    append_run_history, get_so_run_history, get_so_run_by_id, count_so_runs,
    assign_signals, get_signal_assignments,
    deduct_credit, get_user_credits, get_all_user_credits, adjust_user_credits,
    create_credit_request, list_credit_requests,
    approve_credit_request, reject_credit_request,
)
import urllib.parse as _urlparse

# Agent orchestrator — the single agentic entry point
from agents.orchestrator.main import run_orchestrator
from agents.orchestrator.schema import OrchestrateRequest

app = FastAPI(
    title="ITCI Nexus — Workforce Orchestration",
    version="2.0.0",
    description="Enterprise-grade agentic workforce orchestration system powered by LangGraph + GPT-4o-mini",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Request ID middleware — injects X-Request-ID into every request and response
class _RequestIdMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        request_id = request.headers.get("X-Request-ID", str(uuid.uuid4()))
        request.state.request_id = request_id
        log.info(
            "→ %s %s",
            request.method,
            request.url.path,
            extra={"request_id": request_id},
        )
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        log.info(
            "← %s %s %s",
            request.method,
            request.url.path,
            response.status_code,
            extra={"request_id": request_id},
        )
        return response

app.add_middleware(_RequestIdMiddleware)

# CORS — allow the Vite dev server and any localhost origin
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SYSTEM_DIR = os.path.dirname(os.path.abspath(__file__))
UI_DIR = os.path.join(SYSTEM_DIR, "ui")


# ---------------------------------------------------------------------------
# Health check
# ---------------------------------------------------------------------------
@app.get("/health", tags=["ops"])
def health():
    """Liveness + DB readiness probe. Returns 200 or 503."""
    try:
        conn = _get_conn()
        cur = conn.cursor()
        cur.execute("SELECT 1")
        cur.close()
        conn.close()
        return {"status": "ok", "db": "ok"}
    except Exception as e:
        raise HTTPException(status_code=503, detail={"status": "degraded", "db": str(e)})


# ---------------------------------------------------------------------------
# Auth helpers
# ---------------------------------------------------------------------------
def _get_current_user(request) -> dict:
    """Extract user from Authorization header. Returns user dict or raises 401."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid token")
    token = auth[7:]
    user = get_user_by_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired session")
    # Slide the session window on every authenticated request
    extend_session(token)
    return user


def _require_admin(user: dict):
    """Raise 403 if user is not ADMIN."""
    if user.get("role") != "ADMIN":
        raise HTTPException(status_code=403, detail="Admin access required")


# ---------------------------------------------------------------------------
# Request Models
# ---------------------------------------------------------------------------
class MatchRequest(BaseModel):
    so_id: Optional[str] = None
    raw_signal: Optional[str] = None
    department_id: Optional[str] = ""
    domain_id: Optional[str] = ""
    priority_filter: Optional[str] = "bench"


class LoginRequest(BaseModel):
    username: str
    password: str


class CreateUserRequest(BaseModel):
    username: str
    password: str
    display_name: str
    role: str = "MANAGER"
    email: str = ""
    department: str = ""


class UpdateUserRequest(BaseModel):
    display_name: Optional[str] = None
    role: Optional[str] = None
    email: Optional[str] = None
    department: Optional[str] = None
    password: Optional[str] = None
    is_active: Optional[bool] = None


# ---------------------------------------------------------------------------
# Authentication Endpoints
# ---------------------------------------------------------------------------
from fastapi import Request


@app.post("/api/auth/login")
def login(req: LoginRequest):
    """Authenticate user and return session token."""
    result = authenticate_user(req.username, req.password)
    if not result:
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    return result


@app.get("/api/auth/me")
def get_me(request: Request):
    """Return current user from session token."""
    user = _get_current_user(request)
    return user


@app.post("/api/auth/logout")
def logout(request: Request):
    """Invalidate session token."""
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        logout_user(auth[7:])
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Microsoft / Entra ID SSO
# ---------------------------------------------------------------------------
AZURE_CLIENT_ID     = os.environ.get("AZURE_CLIENT_ID", "")
AZURE_CLIENT_SECRET = os.environ.get("AZURE_CLIENT_SECRET", "")
AZURE_TENANT_ID     = os.environ.get("AZURE_TENANT_ID", "common")
AZURE_REDIRECT_URI  = os.environ.get("AZURE_REDIRECT_URI", "http://localhost:8000/api/auth/microsoft/callback")
FRONTEND_URL        = os.environ.get("FRONTEND_URL", "http://localhost:5173")


@app.get("/api/auth/microsoft")
def microsoft_sso_start():
    """Redirect browser to Microsoft OAuth consent screen."""
    if not AZURE_CLIENT_ID:
        raise HTTPException(status_code=501, detail="Microsoft SSO not configured. Set AZURE_CLIENT_ID, AZURE_CLIENT_SECRET, AZURE_TENANT_ID in environment.")
    from fastapi.responses import RedirectResponse
    params = {
        "client_id":     AZURE_CLIENT_ID,
        "response_type": "code",
        "redirect_uri":  AZURE_REDIRECT_URI,
        "scope":         "openid profile email User.Read",
        "response_mode": "query",
    }
    url = f"https://login.microsoftonline.com/{AZURE_TENANT_ID}/oauth2/v2.0/authorize?" + _urlparse.urlencode(params)
    return RedirectResponse(url)


@app.get("/api/auth/microsoft/callback")
def microsoft_sso_callback(code: str = Query(None), error: str = Query(None)):
    """Handle Microsoft OAuth callback, create session, redirect to frontend."""
    from fastapi.responses import RedirectResponse
    import urllib.request, json as _json

    if error or not code:
        return RedirectResponse(f"{FRONTEND_URL}?sso_error={error or 'no_code'}")

    # Exchange code for tokens
    token_url = f"https://login.microsoftonline.com/{AZURE_TENANT_ID}/oauth2/v2.0/token"
    token_data = _urlparse.urlencode({
        "client_id":     AZURE_CLIENT_ID,
        "client_secret": AZURE_CLIENT_SECRET,
        "code":          code,
        "redirect_uri":  AZURE_REDIRECT_URI,
        "grant_type":    "authorization_code",
    }).encode()
    try:
        req = urllib.request.Request(token_url, data=token_data, method="POST",
                                     headers={"Content-Type": "application/x-www-form-urlencoded"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            tokens = _json.loads(resp.read())
    except Exception:
        return RedirectResponse(f"{FRONTEND_URL}?sso_error=token_exchange_failed")

    access_token = tokens.get("access_token", "")
    if not access_token:
        return RedirectResponse(f"{FRONTEND_URL}?sso_error=no_access_token")

    # Get user profile from Microsoft Graph
    try:
        graph_req = urllib.request.Request(
            "https://graph.microsoft.com/v1.0/me",
            headers={"Authorization": f"Bearer {access_token}"}
        )
        with urllib.request.urlopen(graph_req, timeout=10) as resp:
            profile = _json.loads(resp.read())
    except Exception:
        return RedirectResponse(f"{FRONTEND_URL}?sso_error=profile_fetch_failed")

    ms_email  = profile.get("mail") or profile.get("userPrincipalName", "")
    ms_name   = profile.get("displayName", ms_email.split("@")[0] if ms_email else "SSO User")
    ms_dept   = profile.get("department", "")
    # Use email prefix as username
    username  = ms_email.split("@")[0].lower().replace(".", "_") if ms_email else f"ms_{profile.get('id','')[:8]}"

    # Find or create user
    from core.persistence import _get_conn, _hash_password, _generate_token, _dict_cursor, _sessions
    import secrets as _sec
    conn = _get_conn()
    cur  = _dict_cursor(conn)
    cur.execute("SELECT * FROM users WHERE email = %s AND is_active = TRUE", (ms_email,))
    db_user = cur.fetchone()

    if not db_user:
        # Auto-create with EMPLOYEE role (admin can promote later)
        tmp_pw = _hash_password(_sec.token_hex(16))
        cur.execute("""
            INSERT INTO users (username, password_hash, display_name, role, email, department, created_by)
            VALUES (%s, %s, %s, 'EMPLOYEE', %s, %s, 'microsoft_sso')
            ON CONFLICT (username) DO UPDATE SET email=EXCLUDED.email
            RETURNING *
        """, (username, tmp_pw, ms_name, ms_email, ms_dept))
        db_user = cur.fetchone()
        conn.commit()

    cur.close()
    conn.close()

    if not db_user:
        return RedirectResponse(f"{FRONTEND_URL}?sso_error=user_creation_failed")

    # Create session
    token = _generate_token()
    user_data = {
        "id":           db_user["id"],
        "username":     db_user["username"],
        "display_name": db_user["display_name"],
        "role":         db_user["role"],
        "email":        db_user["email"],
        "department":   db_user["department"],
    }
    _sessions[token] = user_data

    # Persist session to DB
    from core.persistence import _get_conn as _gc2
    try:
        c2 = _gc2()
        cu2 = c2.cursor()
        cu2.execute("""
            INSERT INTO user_sessions (token, user_id, username, display_name, role, email, department)
            VALUES (%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (token) DO NOTHING
        """, (token, user_data["id"], user_data["username"], user_data["display_name"],
              user_data["role"], user_data["email"], user_data["department"]))
        c2.commit(); cu2.close(); c2.close()
    except Exception:
        pass

    return RedirectResponse(f"{FRONTEND_URL}?sso_token={token}&sso_user={_urlparse.quote(_json.dumps({k:v for k,v in user_data.items() if k != 'id'}))}")


# ---------------------------------------------------------------------------
# Signup Request Endpoints
# ---------------------------------------------------------------------------
class SignupRequestBody(BaseModel):
    full_name: str
    email: str
    department: str = ""
    message: str = ""


@app.post("/api/auth/signup-request")
def submit_signup_request(body: SignupRequestBody):
    """Submit an access request — stored in DB for admin review."""
    result = create_signup_request(body.full_name, body.email, body.department, body.message)
    return {"status": "submitted", "id": result["id"]}


@app.get("/api/auth/signup-requests")
def get_signup_requests(request: Request, status: str = Query("pending")):
    """List signup requests. Admin only."""
    user = _get_current_user(request)
    _require_admin(user)
    return {"requests": list_signup_requests(status)}


@app.post("/api/auth/signup-requests/{req_id}/approve")
def approve_request(req_id: int, request: Request, role: str = Query("MANAGER")):
    """Approve a signup request and create the user. Admin only."""
    user = _get_current_user(request)
    _require_admin(user)
    try:
        result = approve_signup_request(req_id, user["username"], role)
        return result
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@app.post("/api/auth/signup-requests/{req_id}/reject")
def reject_request(req_id: int, request: Request):
    """Reject a signup request. Admin only."""
    user = _get_current_user(request)
    _require_admin(user)
    reject_signup_request(req_id, user["username"])
    return {"status": "rejected"}


# ---------------------------------------------------------------------------
# User Management Endpoints (Admin only)
# ---------------------------------------------------------------------------
@app.get("/api/users")
def api_list_users(request: Request):
    """List all users. Admin only."""
    user = _get_current_user(request)
    _require_admin(user)
    return {"users": list_users()}


@app.post("/api/users")
def api_create_user(req: CreateUserRequest, request: Request):
    """Create a new user. Admin only."""
    user = _get_current_user(request)
    _require_admin(user)
    try:
        new_user = create_user(
            username=req.username,
            password=req.password,
            display_name=req.display_name,
            role=req.role,
            email=req.email,
            department=req.department,
            created_by=user["username"],
        )
        return new_user
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))


@app.put("/api/users/{user_id}")
def api_update_user(user_id: int, req: UpdateUserRequest, request: Request):
    """Update a user. Admin only."""
    user = _get_current_user(request)
    _require_admin(user)
    updated = update_user(
        user_id=user_id,
        display_name=req.display_name,
        role=req.role,
        email=req.email,
        department=req.department,
        password=req.password,
        is_active=req.is_active,
        updated_by=user["username"],
    )
    if not updated:
        raise HTTPException(status_code=404, detail="User not found or no changes.")
    return updated


@app.delete("/api/users/{user_id}")
def api_delete_user(user_id: int, request: Request):
    """Deactivate a user. Admin only. Cannot delete the admin user."""
    user = _get_current_user(request)
    _require_admin(user)
    success = delete_user(user_id, deleted_by=user["username"])
    if not success:
        raise HTTPException(status_code=400, detail="Cannot deactivate this user (admin is protected).")
    return {"status": "deactivated", "user_id": user_id}


# ---------------------------------------------------------------------------
# Dashboard & Data Endpoints
# ---------------------------------------------------------------------------

@app.get("/api/stats")
def get_stats():
    """Dashboard statistics."""
    store = get_store()
    stats = store.get_stats()
    stats["recent_matches"] = get_match_history(limit=10)
    # Task type breakdown for charts
    if len(store.ris) > 0 and "Task Type" in store.ris.columns:
        tt_counts = store.ris["Task Type"].value_counts().to_dict()
        stats["task_type_distribution"] = [
            {"name": k, "value": int(v)} for k, v in tt_counts.items()
        ]
    else:
        stats["task_type_distribution"] = []
    return stats


class InsightRequest(BaseModel):
    stats: dict


@app.post("/api/insights")
def generate_insight(body: InsightRequest):
    """Generate AI strategic insight from stats using OpenAI."""
    from agents.config import get_llm
    try:
        llm = get_llm()
        stats = body.stats
        prompt = (
            "You are the Central Orchestration Agent for a workforce management platform. "
            "Analyse the following real-time workforce metrics and provide a concise strategic "
            "executive summary (max 3 sentences). Focus on bench utilisation risks, demand-supply "
            "gaps, and one actionable recommendation.\n\n"
            f"Metrics: {stats}"
        )
        from langchain_core.messages import HumanMessage
        result = llm.invoke([HumanMessage(content=prompt)])
        return {"insight": result.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/stats/monthly-trend")
def get_monthly_trend():
    """
    Returns last 6 months of:
      - Active SO demand count (grouped by SO Start Date month)
      - Bench (NE) employee count (inferred from bench_aging days: today - bench_aging)
    """
    from datetime import date, timedelta
    import math

    store = get_store()

    today = date.today()

    # --- Build 6-month window labels ---
    months = []
    for i in range(5, -1, -1):
        d = today.replace(day=1) - timedelta(days=i * 30)
        months.append(d.strftime("%b %y"))   # e.g. "Jan 25"

    month_index = {m: idx for idx, m in enumerate(months)}
    demand_counts = [0] * 6
    bench_counts  = [0] * 6

    # --- Demand: group active SOs by Start Date month ---
    so_df = store.soageing.copy()
    if "Start Date" in so_df.columns:
        so_df["_start"] = pd.to_datetime(so_df["Start Date"], errors="coerce")
        so_df = so_df.dropna(subset=["_start"])
        # filter to last 6 months
        cutoff = today - timedelta(days=180)
        so_df = so_df[so_df["_start"].dt.date >= cutoff]
        for _, row in so_df.iterrows():
            label = row["_start"].strftime("%b %y")
            if label in month_index:
                demand_counts[month_index[label]] += 1

    # --- Bench: infer bench-start month from bench_aging (days) ---
    ris_df = store.ris.copy()
    if "Task Type" in ris_df.columns and "Bench aging" in ris_df.columns:
        bench_df = ris_df[ris_df["Task Type"] == "NE"].copy()
        bench_df["_aging"] = pd.to_numeric(bench_df["Bench aging"], errors="coerce").fillna(0)
        for _, row in bench_df.iterrows():
            aging_days = int(row["_aging"])
            bench_start = today - timedelta(days=aging_days)
            label = bench_start.strftime("%b %y")
            if label in month_index:
                bench_counts[month_index[label]] += 1

    return {
        "trend": [
            {"month": months[i], "Demand": demand_counts[i], "Bench (NE)": bench_counts[i]}
            for i in range(6)
        ]
    }


@app.get("/api/departments")
def get_departments():
    """List all departments with employee counts."""
    store = get_store()
    return {"departments": store.get_all_departments()}


import numpy as np

@app.get("/api/ris")
def get_ris(
    limit: int = Query(5000, ge=1, le=10000),
    offset: int = Query(0, ge=0),
):
    """List RIS employees (from db/dataframe)."""
    store = get_store()
    df = store.ris.copy()
    
    # Replace nan with None for JSON serialization
    df = df.replace({np.nan: None})
    
    # Optional pagination
    df = df.iloc[offset:offset + limit]

    records = df.to_dict("records")
    return {"employees": records}


@app.get("/api/demands")
def get_demands(
    department: Optional[str] = Query(None),
    priority: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    """List SO demands with optional filters. Enriches each demand with assignment state."""
    result = list_demands(
        department=department,
        priority=priority,
        status=status,
        limit=limit,
        offset=offset,
    )
    # Inject assignment state from DB into each demand row
    so_ids = [str(d["so_id"]) for d in result.get("demands", [])]
    assignments = get_signal_assignments(so_ids) if so_ids else {}
    for d in result.get("demands", []):
        asgn = assignments.get(str(d["so_id"]), {})
        d["assigned_to"] = asgn.get("assigned_to", "") or ""
        d["assigned_by"] = asgn.get("assigned_by", "") or ""
        d["signal_status"] = asgn.get("signal_status", "OPEN")
        d["assigned_at"] = asgn.get("assigned_at", "")
    return result


class SignalAssignRequest(BaseModel):
    so_ids: list
    assigned_to: str


@app.post("/api/signals/assign", tags=["signals"])
def assign_signals_endpoint(body: SignalAssignRequest, request: Request):
    """Assign (or reassign) one or more SOs to a manager. Admin or Manager only."""
    user = _get_current_user(request)
    if user.get("role") not in ("ADMIN", "MANAGER"):
        raise HTTPException(status_code=403, detail="Manager or Admin access required")
    count = assign_signals(body.so_ids, body.assigned_to, assigned_by=user.get("username", ""))
    log.info("Assigned %d signals to '%s' by user '%s'", count, body.assigned_to, user.get("username"))
    return {"ok": True, "assigned": count, "assigned_to": body.assigned_to}


@app.get("/api/demands/{so_id}")
def get_demand_detail(so_id: str):
    """Decode a specific SO demand into structured requirements."""
    result = decode_so_demand(so_id)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


# ---------------------------------------------------------------------------
# Smart Demand Analyser — 3-Node LangGraph Pipeline
# ---------------------------------------------------------------------------
@app.post("/api/demands/{so_id}/analyse", tags=["match"])
def smart_analyse_demand(so_id: str):
    """
    3-node LangGraph demand analysis pipeline:
      Node 1 — LLM reads SO + schema → extracts requirements (no raw data ingested)
      Node 2 — Fetches unique DB skill names → LLM maps related skills
      Node 3 — LLM generates Python filter code → executes against live data → returns ranked tiers

    3-tier priority:
      P1: Available Bench  (Task Type NE)
      P2: Future Bench     (Task Type BE, releasing ≤30 days)
      P3: Non-Billable Internal (Task Type NI, ≥1 skill match)
    Match score = Skills(50%) + Grade(30%) + Location(20%)
    """
    so_decoded = decode_so_demand(so_id)
    if "error" in so_decoded:
        raise HTTPException(status_code=404, detail=so_decoded["error"])

    try:
        final_state = run_smart_match_graph(so_decoded)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Smart match graph error: {e}")

    store = get_store()
    so_row = store.get_demand(so_id) or {}

    so_details = SODetails(
        so_id=so_id,
        skills=final_state.get("required_skills", []),
        grade=final_state.get("raw_grade", ""),
        normalized_grade=final_state.get("normalized_grade", ""),
        location_category=final_state.get("location_category", ""),
        country=final_state.get("country", ""),
        city=final_state.get("city", ""),
        quantity=int(so_row.get("Total Quantity", final_state.get("quantity", 1)) or 1),
        department=str(so_row.get("Department", so_decoded.get("department_id", ""))),
        sl=str(so_row.get("SL/IND_CLUSTER", so_decoded.get("sl", ""))),
        start_date=str(so_row.get("Start Date", "")),
        end_date=str(so_row.get("End Date", "")),
    )

    def to_candidate_list(raw: list) -> list[CandidateMatch]:
        out = []
        for c in raw:
            try:
                out.append(CandidateMatch(**c))
            except Exception:
                pass
        return out

    return SmartMatchResponse(
        so_id=so_id,
        so_details=so_details,
        priority_1_available_bench=to_candidate_list(final_state.get("priority_1", [])),
        priority_2_future_bench=to_candidate_list(final_state.get("priority_2", [])),
        priority_3_non_billable_internal=to_candidate_list(final_state.get("priority_3", [])),
        total_candidates_evaluated=final_state.get("total_evaluated", 0),
        execution_note=final_state.get("execution_note", ""),
    )


# ---------------------------------------------------------------------------
# Agentic Match Endpoint (async job-based — returns immediately with job_id)
# ---------------------------------------------------------------------------
def _run_match_task(job_id: str, user_id: int, req: MatchRequest):
    """Background worker: acquires semaphore, runs pipeline, writes result to DB."""
    with _ai_semaphore:
        try:
            update_job(job_id, "running")
            # Look up display name for history record
            from core.persistence import get_user_by_token as _gub, _get_conn as _gc, _dict_cursor as _dc
            run_by_name = ""
            try:
                c = _gc(); cu = _dc(c)
                cu.execute("SELECT display_name FROM users WHERE id=%s", (user_id,))
                row = cu.fetchone(); cu.close(); c.close()
                run_by_name = row["display_name"] if row else ""
            except Exception:
                pass

            result = run_orchestrator(OrchestrateRequest(
                user_id=user_id,
                so_id=req.so_id,
                raw_signal=req.raw_signal,
                department_id=req.department_id or "",
                domain_id=req.domain_id or "",
            ))
            rd = result.model_dump()
            update_job(job_id, "done", result=rd)

            # Append to run history (with candidates snapshot + execution code)
            append_run_history(
                so_id=req.so_id or req.raw_signal or "",
                user_id=user_id,
                run_by_name=run_by_name,
                match_count=len(rd.get("candidates", rd.get("matches", []))),
                viable_count=rd.get("viable_count", 0),
                has_gap=rd.get("has_gap", False),
                recommendation=rd.get("executive_summary") or rd.get("recommendation", ""),
                urgency=rd.get("urgency", rd.get("match_metadata", {}).get("urgency", "")),
                department_id=rd.get("department_id", rd.get("match_metadata", {}).get("department_id", "")),
                candidates=rd.get("candidates", rd.get("matches", []))[:20],
            )
        except Exception as e:
            log.error("Job %s failed: %s", job_id, str(e))
            update_job(job_id, "failed", error=str(e))


@app.post("/api/match", tags=["match"])
@limiter.limit("10/minute")
def run_match(req: MatchRequest, request: Request, background_tasks: BackgroundTasks):
    """
    Submit the agentic LangGraph pipeline as an async job.
    Returns a job_id immediately. Poll /api/jobs/{job_id} for status + result.

    Pipeline: Orchestrator → Demand Analyst → Talent Matcher → Gap Advisor → Synthesize
    """
    if not req.so_id and not req.raw_signal:
        raise HTTPException(status_code=400, detail="Either so_id or raw_signal must be provided")

    user = _get_current_user(request)
    user_id = user.get("id", 1)

    if user.get("role") != "ADMIN":
        try:
            deduct_credit(user_id)
        except ValueError:
            raise HTTPException(
                status_code=402,
                detail="Insufficient credits. Request more credits from your administrator."
            )

    job_id = create_job(user_id, so_id=req.so_id or "", raw_signal=req.raw_signal or "")
    background_tasks.add_task(_run_match_task, job_id, user_id, req)
    return {"job_id": job_id, "status": "pending"}


@app.get("/api/jobs/{job_id}", tags=["match"])
def get_job_status(job_id: str, request: Request):
    """
    Poll async job status.
    status: pending | running | done | failed
    result is populated when status == done.
    """
    _get_current_user(request)
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
    return job


@app.get("/api/match-history/so/{so_id}", tags=["match"])
def get_so_history(so_id: str, request: Request):
    """
    Return all runs for a specific SO.
    - Admin: sees every user's runs (run_by name, timestamp, match count).
    - Non-admin: sees only their own runs.
    """
    user = _get_current_user(request)
    is_admin = user.get("role") == "ADMIN"
    history = get_so_run_history(so_id, user_id=None if is_admin else user["id"])
    return {"so_id": so_id, "total_runs": len(history), "history": history}


@app.get("/api/match-history/run/{run_id}", tags=["match"])
def get_run_by_id(run_id: int, request: Request):
    """Return a single run record by ID (for history tile drill-down)."""
    _get_current_user(request)
    run = get_so_run_by_id(run_id)
    if not run:
        raise HTTPException(status_code=404, detail=f"Run {run_id} not found")
    return run


@app.get("/api/match-history/so/{so_id}/count", tags=["match"])
def get_so_run_count(so_id: str, request: Request):
    """Return total run count for an SO (used to show the badge on signal cards)."""
    _get_current_user(request)
    return {"so_id": so_id, "count": count_so_runs(so_id)}


@app.get("/api/match/{so_id}")
def get_match_result(so_id: str):
    """Retrieve persisted match results for an SO ID."""
    result = get_saved_match(so_id)
    if not result:
        raise HTTPException(status_code=404, detail=f"No match results found for SO {so_id}")
    return result


@app.get("/api/match-history")
def get_history(request: Request, limit: int = Query(50, ge=1, le=200)):
    """Get recent match history."""
    try:
        user = _get_current_user(request)
        user_id = user.get("id", 1) if user else 1
    except HTTPException:
        # Fallback if unauthenticated but endpoint is called
        user_id = 1
        
    return {"history": get_match_history(limit=limit, user_id=user_id)}


# ---------------------------------------------------------------------------
# ---------------------------------------------------------------------------
# Data Loading & Preview API
# ---------------------------------------------------------------------------
@app.get("/api/data/freshness")
def data_freshness():
    """
    Return upload timestamps and staleness status for all 3 data tables.
    RIS data older than 24 hours is flagged as stale (it is generated daily).
    """
    from core.persistence import get_data_freshness
    try:
        return {"freshness": get_data_freshness()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


def _read_upload(file_obj: UploadFile, nrows: int | None = None) -> "pd.DataFrame":
    """Read an uploaded file as a DataFrame. Supports CSV and Excel (.xlsx/.xls)."""
    fname = (file_obj.filename or "").lower()
    if fname.endswith((".xlsx", ".xls")):
        return pd.read_excel(file_obj.file, nrows=nrows)
    return pd.read_csv(file_obj.file, encoding="utf-8", nrows=nrows)


@app.post("/api/data/preview")
def preview_data(
    ris: Optional[UploadFile] = File(None),
    soageing: Optional[UploadFile] = File(None),
    skills: Optional[UploadFile] = File(None)
):
    """Temporary load uploaded files to extract and return column schemas. Accepts CSV and Excel."""
    try:
        results = {}
        for name, file_obj in [("ris", ris), ("soageing", soageing), ("skills", skills)]:
            if file_obj:
                df = _read_upload(file_obj, nrows=0)
                results[name] = [c.strip() for c in df.columns]
        return {"columns": results}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Preview failed: {str(e)}")


@app.post("/api/data/ingest")
def ingest_data(
    request: Request,
    ris: Optional[UploadFile] = File(None),
    soageing: Optional[UploadFile] = File(None),
    skills: Optional[UploadFile] = File(None)
):
    """
    Parse uploaded CSVs and ingest rows into PostgreSQL tables.
    Always REPLACES (truncates) existing data — no duplicates.
    Records upload timestamp in data_upload_log for staleness tracking.
    """
    from core.persistence import (
        ingest_csv_to_db, record_upload,
        RIS_COLUMN_MAP, SO_COLUMN_MAP, SKILLS_COLUMN_MAP,
    )
    from datetime import datetime, timezone

    user = _get_current_user(request)
    uploader = user.get("username", "admin") if user else "admin"

    ingestion_results = {}
    upload_timestamps = {}
    try:
        if ris:
            df = _read_upload(ris)
            count = ingest_csv_to_db("ris_employees", df, RIS_COLUMN_MAP)
            ingestion_results["ris"] = count
            record_upload("ris_employees", ris.filename or "RIS.csv", count, uploader)
            upload_timestamps["ris_employees"] = datetime.now(timezone.utc).isoformat()

        if soageing:
            df = _read_upload(soageing)
            count = ingest_csv_to_db("so_demands", df, SO_COLUMN_MAP)
            ingestion_results["soageing"] = count
            record_upload("so_demands", soageing.filename or "SOAgeing.csv", count, uploader)
            upload_timestamps["so_demands"] = datetime.now(timezone.utc).isoformat()

        if skills:
            df = _read_upload(skills)
            count = ingest_csv_to_db("employee_skills", df, SKILLS_COLUMN_MAP)
            ingestion_results["skills"] = count
            record_upload("employee_skills", skills.filename or "Skills.csv", count, uploader)
            upload_timestamps["employee_skills"] = datetime.now(timezone.utc).isoformat()

        # Reload DataStore from DB
        if ingestion_results:
            store = get_store()
            store.load(force=True)

        return {
            "status": "success",
            "ingested": ingestion_results,
            "total_rows": sum(ingestion_results.values()),
            "uploaded_at": upload_timestamps,
            "uploaded_by": uploader,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ingest failed: {str(e)}")


# ---------------------------------------------------------------------------
# Admin: force DataStore reload from DB (call after reset_database.py)
# ---------------------------------------------------------------------------
@app.post("/api/admin/reload", tags=["ops"])
def admin_reload_store(request: Request):
    """Force the in-memory DataStore to reload from the DB. Admin only."""
    user = _get_current_user(request)
    _require_admin(user)
    store = get_store()
    store.load(force=True)
    s = store.get_stats()
    log.info("DataStore reloaded by %s — ris=%d, soageing=%d, skills=%d",
             user.get("username"), s["total_employees"], s["total_demands"], s["unique_skills"])
    return {
        "status": "reloaded",
        "employees": s["total_employees"],
        "demands": s["total_demands"],
        "unique_skills": s["unique_skills"],
    }


# ---------------------------------------------------------------------------
# Employee API
# ---------------------------------------------------------------------------
@app.get("/api/employees")
def get_employees(
    department: Optional[str] = Query(None),
    bench_only: bool = Query(False),
    partial_only: bool = Query(False),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    """List employees with optional filters."""
    store = get_store()

    df = store.ris.copy()
    if department:
        df = store.get_employees_by_department(department)
    if bench_only:
        df = store.get_bench_employees(df)
    if partial_only:
        mask = (df[C_TASK_TYPE] != "NE") & (df[C_TOTAL_ALLOC] < 100)
        df = df[mask].copy()

    total = len(df)
    df = df.iloc[offset:offset + limit]

    employees = []
    for _, row in df.iterrows():
        emp_skills = store.get_employee_skills(str(row[C_EMPLID]))
        skill_list = emp_skills["Leaf Skill"].tolist() if len(emp_skills) > 0 else []
        employees.append({
            "employee_id": str(row[C_EMPLID]),
            "name": str(row[C_EMP_NAME]),
            "grade": str(row[C_GRADE]),
            "department": str(row[C_SSL]),
            "sl": str(row[C_SL]),
            "seniority": row.get("Seniority", "Mid"),
            "total_experience": round(float(row.get(C_TOTAL_EXP, 0)), 1),
            "allocation_percent": int(row.get(C_TOTAL_ALLOC, 0)),
            "bench_status": row[C_TASK_TYPE] == "BE",
            "top_skills": skill_list[:5],
        })

    return {"total": total, "offset": offset, "limit": limit, "employees": employees}


# ---------------------------------------------------------------------------
# Agent Status & Live Analysis Endpoints (for frontend showcase)
# ---------------------------------------------------------------------------
AGENT_REGISTRY = [
    {"id": "DEMAND_AGENT",            "name": "Demand Agent",           "desc": "Aggregates total resource needs",       "active": True},
    {"id": "SKILL_GAP_AGENT",         "name": "Skill Gap Agent",        "desc": "Identifies missing capabilities",       "active": True},
    {"id": "CENTRAL_ORCHESTRATOR",    "name": "Central Brain",          "desc": "Directs traffic & strategic intent",    "active": False},
    {"id": "BENCH_AGENT",             "name": "Bench Agent",            "desc": "Manages available talent pool",         "active": False},
    {"id": "ATTRITION_BACKFILL_AGENT","name": "Attrition & Backfill",   "desc": "Predicts flight risk & fills voids",    "active": False},
    {"id": "RAMP_DOWN_AGENT",         "name": "Ramp Down Agent",        "desc": "Manages roll-offs & extensions",        "active": False},
    {"id": "CRM_PIPELINE_AGENT",      "name": "CRM Pipeline Agent",    "desc": "Analyzes sales stages & win probability","active": False},
    {"id": "PROJECT_STAFFING_AGENT",  "name": "Project Staffing Agent", "desc": "Executes allocations & bookings",       "active": False},
    {"id": "WORKFORCE_INSIGHT_AGENT", "name": "Workforce Insight",      "desc": "Predictive analytics & market trends",  "active": False},
    {"id": "RM_SERVICE_AGENT",        "name": "RM Service Agent",       "desc": "Fulfillment & conflict resolution",     "active": False},
]


@app.get("/api/agents/status")
def get_agent_status():
    """Return the list of all agents with their active/live status."""
    active_count = sum(1 for a in AGENT_REGISTRY if a["active"])
    return {
        "agents": AGENT_REGISTRY,
        "active_count": active_count,
        "total_count": len(AGENT_REGISTRY),
    }


class AgentAnalyzeRequest(BaseModel):
    agent_type: Literal["DEMAND_AGENT", "SKILL_GAP_AGENT"]
    signal_title: str = ""
    signal_description: str = ""
    so_id: Optional[str] = None
    mode: Optional[str] = "so_analysis"  # "so_analysis" | "org_scan"
    # Extra context for gap advisor
    demand_context: Optional[dict] = None
    candidates_context: Optional[list] = None


@app.post("/api/agents/analyze")
def run_agent_analysis(req: AgentAnalyzeRequest, request: Request):
    """
    Run a single agent step (Demand or Skill Gap) against a signal.
    Returns structured analysis results from the real LangGraph pipeline.
    """
    user = _get_current_user(request)
    if user.get("role") != "ADMIN":
        try:
            deduct_credit(user["id"])
        except ValueError:
            raise HTTPException(
                status_code=402,
                detail="Insufficient credits. Request more credits from your administrator."
            )
    try:
        if req.agent_type == "DEMAND_AGENT":
            # Build a raw signal from the scenario title + description
            raw_signal = f"{req.signal_title}: {req.signal_description}"
            result = run_demand_analyst(DemandInput(
                so_id=req.so_id or "",
                raw_signal=raw_signal if not req.so_id else "",
                department_id="",
                domain_id="",
            ))
            return {
                "agent": "DEMAND_AGENT",
                "status": "success" if not result.error else "error",
                "message": result.enrichment or "Demand analysis completed.",
                "data": {
                    "demand": result.demand,
                    "validation": result.validation_notes,
                    "is_valid": result.is_valid,
                },
                "error": result.error,
            }

        elif req.agent_type == "SKILL_GAP_AGENT":
            candidates = req.candidates_context or []
            demand_ctx = req.demand_context or {}

            # Always resolve the SO key so we can query the database for authoritative data
            so_key = ""
            if req.so_id:
                so_key = req.so_id.replace("SIG-", "") if req.so_id.startswith("SIG-") else req.so_id

            # Step 1: Load candidates from saved match if not passed by frontend
            if so_key and not candidates:
                saved = get_saved_match(so_key)
                if saved:
                    candidates = saved.get("candidates", [])

            # Step 2: Always try to get authoritative demand from the so_demands table when
            # an SO ID is known. This overrides or supplements whatever the frontend sent
            # because the SO table holds the original structured record (role, skills, grade,
            # quantity, customer) which is more reliable than UI signal labels.
            so_enrichment = ""
            if so_key:
                so_row = get_so_demand(so_key)
                if so_row:
                    so_skills: list[str] = []
                    for field in ["primary_skill", "secondary_skill", "technology"]:
                        val = so_row.get(field) or ""
                        so_skills.extend([s.strip() for s in str(val).split(",") if s.strip()])
                    so_skills = list(dict.fromkeys(filter(None, so_skills)))[:8]  # dedup, cap

                    so_role = (so_row.get("project_role") or so_row.get("technology") or so_key).strip()
                    so_grade = (so_row.get("grade") or "").strip()
                    so_qty = int(so_row.get("total_quantity") or 1)
                    so_customer = (so_row.get("customer_name") or "").strip()
                    so_start = (so_row.get("start_date") or "").strip()
                    so_dept = (so_row.get("department") or "").strip()

                    # Build demand_ctx from SO table (always authoritative)
                    demand_ctx = {
                        "so_id": so_key,
                        "department_id": so_dept,
                        "requirements": [{
                            "role":     so_role,
                            "grade":    so_grade,
                            "skills":   so_skills,
                            "quantity": so_qty,
                        }]
                    }

                    # Rich enrichment string the gap advisor LLM will receive
                    so_enrichment = (
                        f"SO {so_key}: {so_role}"
                        + (f" | Customer: {so_customer}" if so_customer else "")
                        + (f" | Grade: {so_grade}" if so_grade else "")
                        + (f" | Dept: {so_dept}" if so_dept else "")
                        + (f" | Start: {so_start}" if so_start else "")
                        + (f" | Required skills: {', '.join(so_skills)}" if so_skills else "")
                    )

            # Final fallback: infer demand context from candidate skill overlap
            if not demand_ctx and candidates:
                from collections import Counter
                all_skills: list[str] = []
                for c in candidates[:10]:
                    all_skills.extend(c.get("missing_skills", []))
                    all_skills.extend(c.get("matched_skills", []))
                top_skills = [s for s, _ in Counter(all_skills).most_common(8)]
                demand_ctx = {
                    "requirements": [{"role": so_key or "Unknown", "grade": "", "skills": top_skills, "quantity": 1}]
                }

            req_qty = demand_ctx.get("requirements", [{}])[0].get("quantity", 1) if demand_ctx.get("requirements") else 1

            # Tier breakdown: NE = bench ready now, BE = releasing ≤30d, NI = non-billable internal
            ne_candidates = [c for c in candidates if c.get("priority_tier") == 1 or c.get("task_type") == "NE" or c.get("bench_status") is True]
            be_candidates = [c for c in candidates if c.get("priority_tier") == 2 or c.get("task_type") == "BE"]
            ni_candidates = [c for c in candidates if c.get("priority_tier") == 3 or c.get("task_type") == "NI"]
            ne_count      = len(ne_candidates)
            be_count      = len(be_candidates)
            ni_count      = len(ni_candidates)
            pipeline_count = be_count + ni_count
            # Only NE bench counts as immediately deployable
            viable_count  = ne_count
            shortfall     = max(0, req_qty - ne_count)
            has_gap       = ne_count < req_qty

            # Strategy: 3-tier decision
            # BENCH_DEPLOY     — enough NE bench to fill all positions
            # HYBRID_PIPELINE  — partial bench + BE/NI pipeline candidates to upskill in parallel + external hire for shortfall
            # EXTERNAL_HIRE    — no bench, no pipeline; pure external hire
            if ne_count >= req_qty:
                strategy = "BENCH_DEPLOY"
            elif pipeline_count > 0:
                strategy = "HYBRID_PIPELINE"
            else:
                strategy = "EXTERNAL_HIRE"

            tier_breakdown = {
                "ne_count":            ne_count,
                "be_count":            be_count,
                "ni_count":            ni_count,
                "pipeline_count":      pipeline_count,
                "external_hire_needed": shortfall,
                "strategy":            strategy,
            }

            gap_analysis = {
                "has_critical_gap": has_gap,
                "shortfall": shortfall,
                "gap_types": (
                    ["Insufficient skill match"] if has_gap and candidates else
                    ["No candidates found — external hire required"] if not candidates else []
                ),
                "near_match_count": sum(1 for c in candidates if 40 <= c.get("match_score", 0) < 70),
            }

            gap_input = GapInput(
                demand=demand_ctx,
                gap_analysis=gap_analysis,
                candidates=candidates,
                viable_count=viable_count,
                required_quantity=req_qty,
                strategy=strategy,
                enrichment=so_enrichment or f"Signal: {req.signal_title}. {req.signal_description}",
                tier_breakdown=tier_breakdown,
            )
            result = run_gap_advisor(gap_input)
            return {
                "agent": "SKILL_GAP_AGENT",
                "status": "warning" if result.has_gap else "success",
                "message": result.executive_summary or result.gap_details or "Gap analysis completed.",
                "data": {
                    "has_gap": result.has_gap,
                    "gap_details": result.gap_details,
                    "recommendations": result.recommendations,
                    "primary_recommendation": result.primary_recommendation,
                    "trigger_external_hire": strategy in ("EXTERNAL_HIRE", "HYBRID_PIPELINE"),
                    "upskill_plans": result.upskill_plans,
                    "candidates_analyzed": len(candidates),
                    "viable_count": viable_count,
                    "tier_breakdown": tier_breakdown,
                },
                "error": result.error,
            }

        else:
            raise HTTPException(status_code=400, detail=f"Agent {req.agent_type} is not active.")

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Agent analysis error: {str(e)}")


@app.post("/api/agents/skill-gap/org-scan")
def run_skill_gap_org_scan(request: Request):
    """
    Org-level skill gap scan: analyzes recent SO history to identify
    systemic skill gaps and whether an org-wide external hire drive is needed.
    """
    from agents.gap_advisor.prompt import ORG_SCAN_SYSTEM
    from langchain_core.messages import SystemMessage, HumanMessage
    from agents.config import get_llm
    try:
        history = get_match_history(limit=30)
        if not history:
            return {"status": "success", "message": "No recent SO history to analyze.", "data": {}}

        # Aggregate gap patterns from recent SOs
        so_summaries = []
        skill_gap_counter: dict = {}
        for h in history[:20]:
            gap_data = h.get("gap_data", {})
            if isinstance(gap_data, str):
                try: gap_data = json.loads(gap_data)
                except: gap_data = {}
            gap_types = gap_data.get("gap_types", [])
            missing = gap_data.get("missing_skills", [])
            for sk in missing:
                skill_gap_counter[sk] = skill_gap_counter.get(sk, 0) + 1
            so_summaries.append(
                f"SO {h.get('so_id','?')}: viable={h.get('viable_count',0)}/{h.get('required_qty',1)}, "
                f"gap={'YES' if h.get('has_gap') else 'NO'}, gap_types={gap_types}"
            )

        top_skills = sorted(skill_gap_counter.items(), key=lambda x: x[1], reverse=True)[:15]
        context = (
            f"Recent {len(so_summaries)} SO runs:\n" +
            "\n".join(so_summaries[:15]) +
            f"\n\nTop recurring missing skills: {top_skills}"
        )

        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=ORG_SCAN_SYSTEM),
            HumanMessage(content=context),
        ])

        scan_data = {}
        try:
            js = response.content.find("{")
            je = response.content.rfind("}") + 1
            if js >= 0 and je > js:
                scan_data = json.loads(response.content[js:je])
        except Exception:
            scan_data = {"executive_summary": response.content}

        return {
            "status": "success",
            "message": scan_data.get("executive_summary", "Org scan complete."),
            "data": scan_data,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Org scan error: {str(e)}")


# ---------------------------------------------------------------------------
# Filter Builder + Analytics Builder — Schema, Filter, SQL, NL Query Endpoints
# ---------------------------------------------------------------------------
from core.query_engine import (
    get_schema as qe_get_schema,
    get_columns as qe_get_columns,
    get_distinct_values as qe_get_values,
    run_sql as qe_run_sql,
    TABLE_ALIAS,
)
from agents.nl_to_sql.converter import nl_to_sql, suggest_chart_hint


class FilterQueryRequest(BaseModel):
    prompt: str
    tokens: Optional[list] = None  # ParsedToken[] from frontend


class AnalyticsQueryRequest(BaseModel):
    prompt: str


class SqlQueryRequest(BaseModel):
    sql: str


@app.get("/api/schema/tables")
def schema_tables():
    """Return schema for all exposed tables with columns and sample values."""
    try:
        return qe_get_schema()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/schema/columns")
def schema_columns(table: str = Query(..., description="Table display name or internal name")):
    """Return column list for a given table."""
    try:
        return qe_get_columns(table)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/schema/values")
def schema_values(
    table: str = Query(...),
    column: str = Query(...),
    limit: int = Query(20, ge=1, le=100),
):
    """Return top distinct values for a column (for the # token recommender)."""
    try:
        return qe_get_values(table, column, limit)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/filter/query")
def filter_query(req: FilterQueryRequest):
    """
    Natural language / token prompt → Python filtering → result rows.
    Uses NL→SQL conversion then executes against the live data.
    """
    try:
        schema = qe_get_schema()
        conversion = nl_to_sql(req.prompt, schema)
        if not conversion.get("sql"):
            raise HTTPException(status_code=422, detail="Could not generate query from prompt.")
        result = qe_run_sql(conversion["sql"])
        if "error" in result and result["error"]:
            raise HTTPException(status_code=422, detail=result["error"])
        return {
            "prompt": req.prompt,
            "sql_generated": conversion["sql"],
            "explanation": conversion.get("explanation", ""),
            "columns": result.get("columns", []),
            "rows": result.get("rows", []),
            "row_count": result.get("row_count", 0),
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Filter query error: {str(e)}")


@app.post("/api/analytics/query")
def analytics_query(req: AnalyticsQueryRequest):
    """
    Natural language prompt → LLM SQL → execute → rows + chart hint.
    Returns real data for chart rendering.
    """
    try:
        schema = qe_get_schema()
        conversion = nl_to_sql(req.prompt, schema)
        if not conversion.get("sql"):
            raise HTTPException(status_code=422, detail="Could not generate SQL from prompt.")
        result = qe_run_sql(conversion["sql"])
        if "error" in result and result["error"]:
            raise HTTPException(status_code=422, detail=result["error"])
        columns = result.get("columns", [])
        chart_hint = suggest_chart_hint(conversion["sql"], columns)
        return {
            "prompt": req.prompt,
            "sql_generated": conversion["sql"],
            "explanation": conversion.get("explanation", ""),
            "columns": columns,
            "rows": result.get("rows", []),
            "row_count": result.get("row_count", 0),
            "chart_hint": chart_hint,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Analytics query error: {str(e)}")


@app.post("/api/query/sql")
def raw_sql_query(req: SqlQueryRequest):
    """
    Execute a raw SQL SELECT against the live data.
    Returns columns, rows, and a chart hint.
    """
    try:
        result = qe_run_sql(req.sql)
        if "error" in result and result["error"]:
            raise HTTPException(status_code=422, detail=result["error"])
        columns = result.get("columns", [])
        chart_hint = suggest_chart_hint(req.sql, columns)
        return {
            "sql_used": result.get("sql_used", req.sql),
            "columns": columns,
            "rows": result.get("rows", []),
            "row_count": result.get("row_count", 0),
            "chart_hint": chart_hint,
            "engine": result.get("engine", "postgresql"),
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SQL query error: {str(e)}")


# ---------------------------------------------------------------------------
# Credits / Usage Limits
# ---------------------------------------------------------------------------

class CreditAdjustBody(BaseModel):
    user_id: int
    delta: int  # positive multiple of 5

class CreditRequestBody(BaseModel):
    reason: str = ""


@app.get("/api/credits/me", tags=["credits"])
def get_my_credits(request: Request):
    """Return the calling user's credit balance (with weekly-reset applied)."""
    user = _get_current_user(request)
    return get_user_credits(user["id"])


@app.get("/api/credits/all", tags=["credits"])
def get_credits_all(request: Request):
    """Admin: return credit balance for every active user."""
    user = _get_current_user(request)
    if user.get("role") != "ADMIN":
        raise HTTPException(status_code=403, detail="Admin only")
    return {"credits": get_all_user_credits()}


@app.post("/api/credits/adjust", tags=["credits"])
def admin_adjust_credits(body: CreditAdjustBody, request: Request):
    """Admin: add a positive multiple-of-5 credit delta to a user's balance."""
    user = _get_current_user(request)
    if user.get("role") != "ADMIN":
        raise HTTPException(status_code=403, detail="Admin only")
    try:
        result = adjust_user_credits(body.user_id, body.delta)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return result


@app.post("/api/credits/request", tags=["credits"])
def submit_credit_request(body: CreditRequestBody, request: Request):
    """User: submit a request for 5 additional credits."""
    user = _get_current_user(request)
    result = create_credit_request(user["id"], body.reason)
    return result


@app.get("/api/credits/requests", tags=["credits"])
def get_credit_requests_list(request: Request, status: Optional[str] = None):
    """Admin: list all credit requests, optionally filtered by status."""
    user = _get_current_user(request)
    if user.get("role") != "ADMIN":
        raise HTTPException(status_code=403, detail="Admin only")
    return {"requests": list_credit_requests(status)}


@app.post("/api/credits/requests/{request_id}/approve", tags=["credits"])
def approve_credit_request_ep(request_id: int, request: Request):
    """Admin: approve a pending credit request (+5 credits to user)."""
    user = _get_current_user(request)
    if user.get("role") != "ADMIN":
        raise HTTPException(status_code=403, detail="Admin only")
    try:
        return approve_credit_request(request_id, user["id"])
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@app.post("/api/credits/requests/{request_id}/reject", tags=["credits"])
def reject_credit_request_ep(request_id: int, request: Request):
    """Admin: reject a pending credit request."""
    user = _get_current_user(request)
    if user.get("role") != "ADMIN":
        raise HTTPException(status_code=403, detail="Admin only")
    try:
        return reject_credit_request(request_id, user["id"])
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


# ---------------------------------------------------------------------------
# Static file serving (UI from ui/ folder)
# ---------------------------------------------------------------------------
@app.get("/")
def serve_index():
    index_path = os.path.join(UI_DIR, "index.html")
    return FileResponse(index_path)


@app.get("/{filename}")
def serve_static(filename: str):
    filepath = os.path.join(UI_DIR, filename)
    if os.path.isfile(filepath) and filename in ["styles.css", "app.js", "favicon.ico"]:
        return FileResponse(filepath)
    raise HTTPException(status_code=404, detail="Not found")
