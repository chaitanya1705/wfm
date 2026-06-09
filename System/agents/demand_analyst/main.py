"""
main.py -- Demand Analyst LangGraph agent.

Nodes:
  1. parse_demand   -- Calls existing decode_so_demand / decode_raw_demand
  2. enrich_context -- LLM enriches with industry context + skill adjacencies
  3. validate       -- LLM validates completeness and flags issues
"""

import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from langgraph.graph import StateGraph, END
from langchain_core.messages import SystemMessage, HumanMessage

from agents.config import get_llm
from agents.logger import get_agent_logger
from agents.demand_analyst.schema import DemandAnalysisState, DemandInput, DemandAnalysisOutput
from agents.demand_analyst.prompt import (
    PARSE_DEMAND_SYSTEM,
    ENRICH_CONTEXT_SYSTEM,
    VALIDATE_REQUIREMENT_SYSTEM,
)
from agents.demand_analyst.decoder import decode_so_demand, decode_raw_demand

log = get_agent_logger("demand_analyst")


# ---------------------------------------------------------------------------
# Node 1: Parse Demand
# ---------------------------------------------------------------------------
def parse_demand(state: DemandAnalysisState) -> dict:
    """Parse the SO or raw demand into structured format."""
    log.info("NODE [parse_demand] -- ENTERING")

    if state.so_id:
        log.info("  Input type: SO ID = %s", state.so_id)
        parsed = decode_so_demand(state.so_id)
    elif state.raw_signal:
        log.info("  Input type: Raw signal (%d chars)", len(state.raw_signal))
        parsed = decode_raw_demand(
            state.raw_signal,
            department_id=state.department_id,
            domain_id=state.domain_id,
        )
    else:
        log.warning("  No SO ID or raw signal provided")
        return {"error": "No SO ID or raw signal provided", "is_valid": False}

    if "error" in parsed:
        log.error("  Parse failed: %s", parsed["error"])
        return {"error": parsed["error"], "is_valid": False}

    reqs = parsed.get("requirements", [{}])
    req = reqs[0] if reqs else {}
    log.info("  Parsed demand:")
    log.info("    SO ID:        %s", parsed.get("so_id", "N/A"))
    log.info("    Department:   %s", parsed.get("department_id", "N/A"))
    log.info("    Role:         %s", req.get("role", "N/A"))
    log.info("    Primary Skill:%s", req.get("primary_skill", "N/A"))
    log.info("    Grade:        %s", req.get("grade", "N/A"))
    log.info("    Quantity:     %s", req.get("qty", 1))
    log.info("    Experience:   %s", req.get("experience_range", "N/A"))
    log.info("    Urgency:      %s", parsed.get("urgency", "N/A"))
    log.info("  NODE [parse_demand] -- COMPLETED")

    return {"parsed_demand": parsed}


# ---------------------------------------------------------------------------
# Node 2: Enrich Context (LLM)
# ---------------------------------------------------------------------------
def enrich_context(state: DemandAnalysisState) -> dict:
    """Use LLM to enrich demand with business context."""
    log.info("NODE [enrich_context] -- ENTERING")

    if state.error:
        log.warning("  Skipping enrichment due to prior error: %s", state.error)
        return {}

    demand = state.parsed_demand
    req = demand.get("requirements", [{}])[0]

    demand_summary = (
        f"SO ID: {demand.get('so_id', 'N/A')}\n"
        f"Department: {demand.get('department_id', 'N/A')}\n"
        f"Domain: {demand.get('domain_id', 'N/A')}\n"
        f"Role: {req.get('role', 'N/A')}\n"
        f"Primary Skill: {req.get('primary_skill', 'N/A')}\n"
        f"Secondary Skill: {req.get('secondary_skill', 'N/A')}\n"
        f"Grade: {req.get('grade', 'N/A')}\n"
        f"Experience: {req.get('experience_range', 'N/A')}\n"
        f"Quantity: {req.get('qty', 1)}\n"
        f"Urgency: {demand.get('urgency', 'MEDIUM')}\n"
    )

    try:
        log.info("  Calling LLM for demand enrichment...")
        llm = get_llm()
        log.info("  LLM model: %s", getattr(llm, 'model_name', 'unknown'))
        response = llm.invoke([
            SystemMessage(content=ENRICH_CONTEXT_SYSTEM),
            HumanMessage(content=f"Enrich this demand:\n\n{demand_summary}"),
        ])
        enrichment = response.content
        log.info("  LLM enrichment received (%d chars)", len(enrichment))
        log.info("  Preview: %s", enrichment[:120].replace("\n", " "))
        log.info("  NODE [enrich_context] -- COMPLETED")
        return {"enrichment": enrichment}
    except Exception as e:
        log.error("  LLM enrichment failed: %s", str(e))
        return {"enrichment": f"[Enrichment skipped: {str(e)}]"}


# ---------------------------------------------------------------------------
# Node 3: Validate Requirement (LLM)
# ---------------------------------------------------------------------------
def validate_requirement(state: DemandAnalysisState) -> dict:
    """Use LLM to validate the parsed requirement."""
    log.info("NODE [validate_requirement] -- ENTERING")

    if state.error:
        log.warning("  Skipping validation due to prior error")
        return {"final_demand": state.parsed_demand}

    demand = state.parsed_demand
    req = demand.get("requirements", [{}])[0]

    validation_input = (
        f"Role: {req.get('role', 'N/A')}\n"
        f"Skills: {', '.join(req.get('skills', []))}\n"
        f"Grade: {req.get('grade', 'N/A')}\n"
        f"Experience: {req.get('experience_range', 'N/A')}\n"
        f"Quantity: {req.get('qty', 1)}\n"
        f"Allocation: {req.get('allocation_required', 100)}%\n"
    )

    try:
        log.info("  Calling LLM for demand validation...")
        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=VALIDATE_REQUIREMENT_SYSTEM),
            HumanMessage(content=f"Validate:\n\n{validation_input}"),
        ])
        content = response.content
        is_valid = "VALID" in content.upper() and "NEEDS_REVIEW" not in content.upper()
        log.info("  Validation result: %s", "VALID" if is_valid else "NEEDS REVIEW")
        log.info("  Validation notes: %s", content[:120].replace("\n", " "))
        log.info("  NODE [validate_requirement] -- COMPLETED")
        return {
            "validation_notes": content,
            "is_valid": is_valid,
            "final_demand": demand,
        }
    except Exception as e:
        log.error("  LLM validation failed: %s", str(e))
        return {
            "validation_notes": f"[Validation skipped: {str(e)}]",
            "is_valid": True,
            "final_demand": demand,
        }


# ---------------------------------------------------------------------------
# Build Graph
# ---------------------------------------------------------------------------
def build_demand_analyst_graph():
    """Build the LangGraph StateGraph for demand analysis."""
    graph = StateGraph(DemandAnalysisState)

    graph.add_node("parse_demand", parse_demand)
    graph.add_node("enrich_context", enrich_context)
    graph.add_node("validate", validate_requirement)

    graph.set_entry_point("parse_demand")
    graph.add_edge("parse_demand", "enrich_context")
    graph.add_edge("enrich_context", "validate")
    graph.add_edge("validate", END)

    return graph.compile()


# ---------------------------------------------------------------------------
# Public Runner
# ---------------------------------------------------------------------------
def run_demand_analyst(input_data: DemandInput) -> DemandAnalysisOutput:
    """Run the demand analyst agent pipeline."""
    log.info("=" * 60)
    log.info("DEMAND ANALYST AGENT -- STARTING")
    log.info("  SO ID: %s | Raw signal: %s chars",
             input_data.so_id or "N/A",
             len(input_data.raw_signal) if input_data.raw_signal else 0)
    log.info("=" * 60)

    graph = build_demand_analyst_graph()

    initial_state = DemandAnalysisState(
        so_id=input_data.so_id or "",
        raw_signal=input_data.raw_signal or "",
        department_id=input_data.department_id or "",
        domain_id=input_data.domain_id or "",
    )

    result = graph.invoke(initial_state)

    output = DemandAnalysisOutput(
        demand=result.get("final_demand", result.get("parsed_demand", {})),
        enrichment=result.get("enrichment", ""),
        validation_notes=result.get("validation_notes", ""),
        is_valid=result.get("is_valid", True),
        error=result.get("error", ""),
    )

    log.info("DEMAND ANALYST AGENT -- FINISHED (valid=%s, error=%s)",
             output.is_valid, output.error or "none")
    return output
