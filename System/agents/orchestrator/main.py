"""
main.py -- Orchestrator LangGraph agent (Master Controller).

Nodes:
  1. intake             -- Determines request type, validates input
  2. route_to_demand    -- Calls Demand Analyst sub-agent
  3. route_to_matcher   -- Calls Talent Matcher sub-agent
  4. route_to_gap       -- Calls Gap Advisor sub-agent
  5. synthesize         -- Combines all results into final response
"""

import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from langgraph.graph import StateGraph, END
from langchain_core.messages import SystemMessage, HumanMessage

from agents.config import get_llm
from agents.logger import get_agent_logger
from agents.orchestrator.schema import OrchestratorState, OrchestrateRequest, OrchestrateResponse
from agents.orchestrator.prompt import SYNTHESIZE_SYSTEM

# Sub-agent runners
from agents.demand_analyst.main import run_demand_analyst
from agents.demand_analyst.schema import DemandInput
from agents.talent_matcher.main import run_talent_matcher
from agents.talent_matcher.schema import MatchInput
from agents.gap_advisor.main import run_gap_advisor
from agents.gap_advisor.schema import GapInput

# Persistence
from core.persistence import save_match_result

log = get_agent_logger("orchestrator")


# ---------------------------------------------------------------------------
# Node 1: Intake
# ---------------------------------------------------------------------------
def intake(state: OrchestratorState) -> dict:
    """Classify request type and validate input."""
    log.info("NODE [intake] -- ENTERING")
    if state.so_id:
        log.info("  Request type: SO_ID = %s", state.so_id)
        log.info("  Department filter: %s", state.department_id or "none")
        log.info("  Domain filter: %s", state.domain_id or "none")
        log.info("  NODE [intake] -- COMPLETED")
        return {"request_type": "so_id"}
    elif state.raw_signal:
        log.info("  Request type: RAW_SIGNAL (%d chars)", len(state.raw_signal))
        log.info("  Signal preview: %s", state.raw_signal[:100])
        log.info("  NODE [intake] -- COMPLETED")
        return {"request_type": "raw_signal"}
    else:
        log.error("  No SO ID or raw signal provided")
        return {"error": "No SO ID or raw signal provided"}


# ---------------------------------------------------------------------------
# Node 2: Route to Demand Analyst
# ---------------------------------------------------------------------------
def route_to_demand(state: OrchestratorState) -> dict:
    """Run the Demand Analyst sub-agent."""
    log.info("NODE [route_to_demand] -- ENTERING")
    if state.error:
        log.warning("  Skipping demand analysis due to prior error: %s", state.error)
        return {}

    log.info("  Delegating to DEMAND ANALYST sub-agent...")
    t0 = time.perf_counter()

    result = run_demand_analyst(DemandInput(
        so_id=state.so_id if state.request_type == "so_id" else None,
        raw_signal=state.raw_signal if state.request_type == "raw_signal" else None,
        department_id=state.department_id,
        domain_id=state.domain_id,
    ))

    elapsed = time.perf_counter() - t0

    if result.error:
        log.error("  Demand Analyst returned error: %s (%.2fs)", result.error, elapsed)
        return {"error": result.error}

    log.info("  Demand Analyst completed in %.2fs", elapsed)
    log.info("    Valid: %s | Enrichment: %d chars | Validation: %d chars",
             result.is_valid, len(result.enrichment), len(result.validation_notes))
    log.info("  NODE [route_to_demand] -- COMPLETED")

    return {
        "demand": result.demand,
        "demand_enrichment": result.enrichment,
        "demand_validation": result.validation_notes,
        "demand_valid": result.is_valid,
    }


# ---------------------------------------------------------------------------
# Node 3: Route to Talent Matcher
# ---------------------------------------------------------------------------
def route_to_matcher(state: OrchestratorState) -> dict:
    """Run the Talent Matcher sub-agent."""
    log.info("NODE [route_to_matcher] -- ENTERING")
    if state.error:
        log.warning("  Skipping talent matching due to prior error: %s", state.error)
        return {}

    log.info("  Delegating to TALENT MATCHER sub-agent...")
    t0 = time.perf_counter()

    result = run_talent_matcher(MatchInput(
        demand=state.demand,
        enrichment=state.demand_enrichment,
    ))

    elapsed = time.perf_counter() - t0

    if result.error:
        log.error("  Talent Matcher returned error: %s (%.2fs)", result.error, elapsed)
        return {"error": result.error}

    log.info("  Talent Matcher completed in %.2fs", elapsed)
    log.info("    Candidates: %d | Viable: %d | Strategy: %s",
             len(result.candidates), result.viable_count, result.strategy)
    log.info("  NODE [route_to_matcher] -- COMPLETED")

    return {
        "candidates": result.candidates,
        "match_metadata": result.match_metadata,
        "viable_count": result.viable_count,
        "required_quantity": result.required_quantity,
        "strategy": result.strategy,
        "is_cross_department": result.is_cross_department,
        "gap_analysis_raw": result.gap_analysis,
    }


# ---------------------------------------------------------------------------
# Node 4: Route to Gap Advisor
# ---------------------------------------------------------------------------
def route_to_gap(state: OrchestratorState) -> dict:
    """Run the Gap Advisor sub-agent."""
    log.info("NODE [route_to_gap] -- ENTERING")
    if state.error:
        log.warning("  Skipping gap analysis due to prior error: %s", state.error)
        return {}

    log.info("  Delegating to GAP ADVISOR sub-agent...")
    t0 = time.perf_counter()

    result = run_gap_advisor(GapInput(
        demand=state.demand,
        gap_analysis=state.gap_analysis_raw,
        candidates=state.candidates,
        viable_count=state.viable_count,
        required_quantity=state.required_quantity,
        strategy=state.strategy,
        enrichment=state.demand_enrichment,
    ))

    elapsed = time.perf_counter() - t0
    log.info("  Gap Advisor completed in %.2fs", elapsed)
    log.info("    Has gap: %s | Recommendation: %s | Summary: %d chars",
             result.has_gap, result.primary_recommendation, len(result.executive_summary))
    log.info("  NODE [route_to_gap] -- COMPLETED")

    return {
        "has_gap": result.has_gap,
        "gap_details": result.gap_details,
        "recommendations": result.recommendations,
        "primary_recommendation": result.primary_recommendation,
        "executive_summary": result.executive_summary,
    }


# ---------------------------------------------------------------------------
# Node 5: Synthesize
# ---------------------------------------------------------------------------
def synthesize(state: OrchestratorState) -> dict:
    """Final synthesis -- persist results and generate summary if not already done."""
    log.info("NODE [synthesize] -- ENTERING")

    if state.error:
        log.warning("  Skipping synthesis due to prior error: %s", state.error)
        return {}

    # Persist match result to database
    try:
        persist_data = {
            "so_id": state.demand.get("so_id", state.so_id or "RAW_SIGNAL"),
            "project_id": state.demand.get("project_id", ""),
            "department_id": state.demand.get("department_id", state.department_id),
            "urgency": state.demand.get("urgency", "MEDIUM"),
            "allocation_strategy": state.strategy,
            "is_cross_department": state.is_cross_department,
            "total_candidates_evaluated": len(state.candidates),
            "viable_candidates": state.viable_count,
            "required_quantity": state.required_quantity,
            "matches": state.candidates[:20],
            "gap_analysis": {
                "has_critical_gap": state.has_gap,
                "gap_types": [],
                "recommendation": state.primary_recommendation,
                "description": state.gap_details[:500] if state.gap_details else "",
                "shortfall": max(0, state.required_quantity - state.viable_count),
            },
        }
        
        # Default to 1 (Admin) if no user_id is provided
        uid = state.user_id if state.user_id is not None else 1
        save_match_result(persist_data, user_id=uid)
        log.info("  Match result persisted to database (SO: %s) for User: %s", persist_data["so_id"], uid)
    except Exception as e:
        log.error("  Failed to persist match result: %s", str(e))

    # Generate executive summary via LLM if not already present
    if not state.executive_summary:
        try:
            log.info("  Calling LLM for executive summary...")
            llm = get_llm()
            req = state.demand.get("requirements", [{}])[0] if state.demand.get("requirements") else {}
            context = (
                f"Demand: {req.get('role', 'N/A')} (Grade: {req.get('grade', 'N/A')})\n"
                f"Required: {state.required_quantity} | Found: {state.viable_count}\n"
                f"Gap: {'Yes' if state.has_gap else 'No'}\n"
                f"Recommendation: {state.primary_recommendation}\n"
                f"Top candidate: {state.candidates[0].get('employee_name', 'N/A') if state.candidates else 'None'}\n"
            )
            response = llm.invoke([
                SystemMessage(content=SYNTHESIZE_SYSTEM),
                HumanMessage(content=context),
            ])
            log.info("  Executive summary generated (%d chars)", len(response.content))
            log.info("  NODE [synthesize] -- COMPLETED")
            return {"executive_summary": response.content}
        except Exception as e:
            log.error("  LLM summary generation failed: %s", str(e))
    else:
        log.info("  Executive summary already present from gap advisor (%d chars)",
                 len(state.executive_summary))

    log.info("  NODE [synthesize] -- COMPLETED")
    return {}


# ---------------------------------------------------------------------------
# Build Graph
# ---------------------------------------------------------------------------
def build_orchestrator_graph():
    """Build the master LangGraph StateGraph."""
    graph = StateGraph(OrchestratorState)

    graph.add_node("intake", intake)
    graph.add_node("route_to_demand", route_to_demand)
    graph.add_node("route_to_matcher", route_to_matcher)
    graph.add_node("route_to_gap", route_to_gap)
    graph.add_node("synthesize", synthesize)

    graph.set_entry_point("intake")
    graph.add_edge("intake", "route_to_demand")
    graph.add_edge("route_to_demand", "route_to_matcher")
    graph.add_edge("route_to_matcher", "route_to_gap")
    graph.add_edge("route_to_gap", "synthesize")
    graph.add_edge("synthesize", END)

    return graph.compile()


# ---------------------------------------------------------------------------
# Public Runner (FastAPI Endpoint)
# ---------------------------------------------------------------------------
def run_orchestrator(request: OrchestrateRequest) -> OrchestrateResponse:
    """Run the full orchestration pipeline."""
    log.info("#" * 70)
    log.info("ORCHESTRATOR PIPELINE -- STARTING")
    log.info("  SO ID: %s", request.so_id or "N/A")
    log.info("  Raw signal: %s chars", len(request.raw_signal) if request.raw_signal else 0)
    log.info("  Department: %s | Domain: %s",
             request.department_id or "any", request.domain_id or "any")
    log.info("#" * 70)

    pipeline_start = time.perf_counter()

    graph = build_orchestrator_graph()

    initial_state = OrchestratorState(
        user_id=request.user_id,
        so_id=request.so_id or "",
        raw_signal=request.raw_signal or "",
        department_id=request.department_id or "",
        domain_id=request.domain_id or "",
    )

    result = graph.invoke(initial_state)

    pipeline_elapsed = time.perf_counter() - pipeline_start

    response = OrchestrateResponse(
        so_id=result.get("demand", {}).get("so_id", request.so_id or ""),
        demand=result.get("demand", {}),
        demand_enrichment=result.get("demand_enrichment", ""),
        demand_validation=result.get("demand_validation", ""),
        candidates=result.get("candidates", []),
        total_evaluated=len(result.get("candidates", [])),
        viable_count=result.get("viable_count", 0),
        required_quantity=result.get("required_quantity", 1),
        strategy=result.get("strategy", ""),
        is_cross_department=result.get("is_cross_department", False),
        has_gap=result.get("has_gap", False),
        gap_details=result.get("gap_details", ""),
        recommendations=result.get("recommendations", []),
        primary_recommendation=result.get("primary_recommendation", ""),
        executive_summary=result.get("executive_summary", ""),
        error=result.get("error", ""),
    )

    log.info("#" * 70)
    log.info("ORCHESTRATOR PIPELINE -- FINISHED in %.2fs", pipeline_elapsed)
    log.info("  Candidates: %d | Viable: %d | Gap: %s | Recommendation: %s",
             len(response.candidates), response.viable_count,
             response.has_gap, response.primary_recommendation)
    if response.error:
        log.error("  Pipeline error: %s", response.error)
    log.info("#" * 70)

    return response
