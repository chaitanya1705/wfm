"""
main.py -- Gap Advisor LangGraph agent.

Nodes:
  1. analyze_gaps          -- Reads gap data from match results
  2. generate_recommendations -- LLM produces actionable recommendations
  3. create_report         -- LLM creates executive summary
"""

import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from langgraph.graph import StateGraph, END
from langchain_core.messages import SystemMessage, HumanMessage

from agents.config import get_llm
from agents.logger import get_agent_logger
from agents.gap_advisor.schema import GapAdvisorState, GapInput, GapAdvisorOutput
from agents.gap_advisor.prompt import (
    ANALYZE_GAPS_SYSTEM,
    RECOMMEND_ACTIONS_SYSTEM,
    CREATE_REPORT_SYSTEM,
    UPSKILL_PLAN_SYSTEM,
)

log = get_agent_logger("gap_advisor")


# ---------------------------------------------------------------------------
# Node 1: Analyze Gaps
# ---------------------------------------------------------------------------
def analyze_gaps(state: GapAdvisorState) -> dict:
    """Analyze gap data and generate detailed breakdown via LLM."""
    log.info("NODE [analyze_gaps] -- ENTERING")

    gap = state.gap_analysis
    demand = state.demand
    req = demand.get("requirements", [{}])[0] if demand.get("requirements") else {}

    has_gap = gap.get("has_critical_gap", False)

    log.info("  Required: %d | Viable: %d | Has gap: %s",
             state.required_quantity, state.viable_count, has_gap)

    if not has_gap:
        log.info("  No critical gap detected. Supply meets demand.")
        log.info("  NODE [analyze_gaps] -- COMPLETED")
        return {
            "has_gap": False,
            "gap_details": "No critical gap detected. Internal talent supply meets demand.",
        }

    gap_context = (
        f"Demand: {req.get('role', 'N/A')} | Grade: {req.get('grade', 'N/A')}\n"
        f"Required: {state.required_quantity} | Found viable: {state.viable_count}\n"
        f"Shortfall: {gap.get('shortfall', 0)}\n"
        f"Gap types: {', '.join(gap.get('gap_types', []))}\n"
        f"Near matches: {gap.get('near_match_count', 0)}\n"
        f"Strategy: {state.strategy}\n"
        f"\nTop candidates summary:\n"
    )

    for c in state.candidates[:5]:
        gap_context += (
            f"  - {c.get('employee_name', 'N/A')} | Grade: {c.get('grade', 'N/A')} | "
            f"Score: {c.get('match_score', 0)} | "
            f"Missing: {', '.join(c.get('missing_skills', [])[:3])}\n"
        )

    try:
        log.info("  Calling LLM for gap analysis...")
        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=ANALYZE_GAPS_SYSTEM),
            HumanMessage(content=gap_context),
        ])
        log.info("  Gap analysis received (%d chars)", len(response.content))
        log.info("  Preview: %s", response.content[:120].replace("\n", " "))
        log.info("  NODE [analyze_gaps] -- COMPLETED")
        return {"has_gap": True, "gap_details": response.content}
    except Exception as e:
        log.error("  LLM gap analysis failed: %s", str(e))
        return {
            "has_gap": True,
            "gap_details": f"Gap detected: shortfall of {gap.get('shortfall', 0)}. {', '.join(gap.get('gap_types', []))}",
        }


# ---------------------------------------------------------------------------
# Node 2: Generate Recommendations (LLM)
# ---------------------------------------------------------------------------
def generate_recommendations(state: GapAdvisorState) -> dict:
    """Generate actionable recommendations via LLM."""
    log.info("NODE [generate_recommendations] -- ENTERING")

    if not state.has_gap:
        log.info("  No gap -- recommending BENCH_DEPLOY")
        log.info("  NODE [generate_recommendations] -- COMPLETED")
        return {
            "recommendations": [{"action": "BENCH_DEPLOY", "priority": "High",
                                  "target": "Internal bench candidates",
                                  "timeline": "Immediate",
                                  "justification": "Sufficient internal talent available"}],
            "primary_recommendation": "BENCH_DEPLOY",
        }

    demand = state.demand
    req = demand.get("requirements", [{}])[0] if demand.get("requirements") else {}

    context = (
        f"Gap Analysis:\n{state.gap_details}\n\n"
        f"Demand: {req.get('role', 'N/A')} | Grade: {req.get('grade', 'N/A')} | "
        f"Skills: {', '.join(req.get('skills', [])[:5])}\n"
        f"Required: {state.required_quantity} | Viable: {state.viable_count}\n"
        f"Strategy: {state.strategy}\n"
    )

    near_matches = [c for c in state.candidates if 60 <= c.get("match_score", 0) < 70]
    if near_matches:
        context += f"\nNear-match candidates ({len(near_matches)}):\n"
        for c in near_matches[:3]:
            context += (
                f"  - {c.get('employee_name')} (Grade: {c.get('grade')}, "
                f"Score: {c.get('match_score')}, "
                f"Missing: {', '.join(c.get('missing_skills', [])[:3])})\n"
            )

    try:
        log.info("  Calling LLM for recommendations...")
        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=RECOMMEND_ACTIONS_SYSTEM),
            HumanMessage(content=context),
        ])

        content = response.content
        recommendations = []
        try:
            json_start = content.find("[")
            json_end = content.rfind("]") + 1
            if json_start >= 0 and json_end > json_start:
                recommendations = json.loads(content[json_start:json_end])
        except json.JSONDecodeError:
            recommendations = [{"action": "REVIEW", "priority": "High",
                                 "target": content[:200],
                                 "timeline": "1-2 weeks",
                                 "justification": "See detailed analysis"}]

        primary = recommendations[0]["action"] if recommendations else "EXTERNAL_HIRE"
        trigger_ext = any(
            r.get("action") in ("EXTERNAL_HIRE",) for r in recommendations[:2]
        ) if recommendations else True
        log.info("  Generated %d recommendations. Primary: %s | Trigger external hire: %s",
                 len(recommendations), primary, trigger_ext)
        for i, r in enumerate(recommendations[:3]):
            log.info("    %d. [%s] %s -- %s",
                     i + 1, r.get("action"), r.get("target", "")[:40], r.get("timeline", ""))
        log.info("  NODE [generate_recommendations] -- COMPLETED")
        return {
            "recommendations": recommendations,
            "primary_recommendation": primary,
            "trigger_external_hire": trigger_ext,
        }
    except Exception as e:
        log.error("  LLM recommendations failed: %s", str(e))
        return {
            "recommendations": [{"action": "EXTERNAL_HIRE", "priority": "High",
                                  "target": f"{req.get('role', 'N/A')} with {req.get('grade', 'N/A')}",
                                  "timeline": "2-4 weeks",
                                  "justification": "LLM unavailable, default recommendation"}],
            "primary_recommendation": "EXTERNAL_HIRE",
        }


# ---------------------------------------------------------------------------
# Node 3: Generate Per-Candidate Upskill Plans (LLM)
# ---------------------------------------------------------------------------
def generate_upskill_plans(state: GapAdvisorState) -> dict:
    """
    Generate individual upskilling maps for pipeline candidates (BE + NI).

    For HYBRID_PIPELINE strategy: BE and NI candidates get a personal development
    plan so they become deployment-ready while external hire covers the immediate shortfall.
    """
    log.info("NODE [generate_upskill_plans] -- ENTERING")

    tier_bd = state.tier_breakdown
    strategy = tier_bd.get("strategy", state.strategy)

    # Upskill roadmaps are ONLY generated for candidates who have at least one
    # close-matched (≈) skill — meaning they have a related/bridge technology that
    # can be fast-tracked to the required skill.
    # Candidates with ONLY missing skills (no bridge at all) are in a different
    # domain and belong to the EXTERNAL_HIRE recommendation, not the upskill track.

    # Primary: pipeline tier (BE/NI) with at least one bridge skill
    pipeline_candidates = [
        c for c in state.candidates
        if (c.get("priority_tier") in (2, 3) or c.get("task_type") in ("BE", "NI"))
        and c.get("close_matched_skills")
    ]
    # Fallback: any tier (including NE bench) with at least one bridge skill —
    # these people have a related technology and can be upskilled even while on bench.
    if not pipeline_candidates:
        pipeline_candidates = [
            c for c in state.candidates
            if c.get("close_matched_skills")
        ]

    if not pipeline_candidates:
        log.info("  No candidates with bridge skills — no upskill roadmaps generated")
        return {"upskill_plans": []}

    demand = state.demand
    req = demand.get("requirements", [{}])[0] if demand.get("requirements") else {}

    candidate_summaries = ""
    for c in pipeline_candidates[:8]:
        task = c.get("task_type") or ("BE" if c.get("priority_tier") == 2 else "NI")
        tier_label = "Future Bench (releasing ≤30d)" if task == "BE" else "Non-Billable Internal"

        # Build close-match bridge info (what they have vs what's required)
        close_matched = c.get("close_matched_skills", [])
        bridge_info = []
        for cm in close_matched:
            if isinstance(cm, dict):
                bridge_info.append(f"{cm.get('actual', '')} (bridges to required: {cm.get('required', '')})")
            else:
                bridge_info.append(str(cm))

        candidate_summaries += (
            f"- {c.get('employee_name', 'N/A')} [{tier_label}]\n"
            f"  Score: {c.get('match_score', 0)} | Grade: {c.get('normalized_grade') or c.get('grade', 'N/A')} | "
            f"City: {c.get('city', 'N/A')} | Current Alloc: {c.get('allocation_percent', 0)}%\n"
            f"  Exact skills (has): {', '.join(c.get('matched_skills', [])[:5]) or 'none'}\n"
            f"  Bridge skills (close but not exact): {', '.join(bridge_info[:4]) or 'none'}\n"
            f"  Missing entirely: {', '.join(c.get('missing_skills', [])[:5]) or 'none'}\n"
        )

    external_needed = tier_bd.get("external_hire_needed", 0)
    ne_count        = tier_bd.get("ne_count", 0)

    context = (
        f"Role: {req.get('role', 'N/A')} | Grade: {req.get('grade', 'N/A')}\n"
        f"Required skills: {', '.join(req.get('skills', [])[:8])}\n"
        f"Qty required: {state.required_quantity} | "
        f"Bench ready (NE): {ne_count} | "
        f"External hire needed: {external_needed} positions | "
        f"Strategy: {strategy}\n\n"
        f"Pipeline candidates to upskill:\n{candidate_summaries}"
    )

    try:
        log.info("  Calling LLM for upskill plans (%d pipeline candidates, strategy=%s)...",
                 len(pipeline_candidates[:8]), strategy)
        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=UPSKILL_PLAN_SYSTEM),
            HumanMessage(content=context),
        ])
        plans = []
        try:
            json_start = response.content.find("[")
            json_end = response.content.rfind("]") + 1
            if json_start >= 0 and json_end > json_start:
                plans = json.loads(response.content[json_start:json_end])
        except json.JSONDecodeError:
            log.warning("  Could not parse upskill plans JSON")
        log.info("  Generated upskill plans for %d candidates", len(plans))
        log.info("  NODE [generate_upskill_plans] -- COMPLETED")
        return {"upskill_plans": plans}
    except Exception as e:
        log.error("  Upskill plan generation failed: %s", str(e))
        return {"upskill_plans": []}


# ---------------------------------------------------------------------------
# Node 4: Create Report (LLM)
# ---------------------------------------------------------------------------
def create_report(state: GapAdvisorState) -> dict:
    """Generate executive summary."""
    log.info("NODE [create_report] -- ENTERING")

    demand = state.demand
    req = demand.get("requirements", [{}])[0] if demand.get("requirements") else {}

    report_context = (
        f"Demand: {req.get('role', 'N/A')} (Grade: {req.get('grade', 'N/A')})\n"
        f"Quantity: {state.required_quantity} | Viable matches: {state.viable_count}\n"
        f"Gap: {'Yes' if state.has_gap else 'No'}\n"
        f"Strategy: {state.strategy}\n"
        f"Gap Details: {state.gap_details[:300]}\n"
        f"Primary Recommendation: {state.primary_recommendation}\n"
        f"All Recommendations: {json.dumps(state.recommendations[:3], indent=2)}\n"
    )

    try:
        log.info("  Calling LLM for executive summary...")
        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=CREATE_REPORT_SYSTEM),
            HumanMessage(content=report_context),
        ])
        log.info("  Executive summary generated (%d chars)", len(response.content))
        log.info("  Preview: %s", response.content[:120].replace("\n", " "))
        log.info("  NODE [create_report] -- COMPLETED")
        return {"executive_summary": response.content}
    except Exception as e:
        log.error("  LLM report generation failed: %s", str(e))
        return {
            "executive_summary": (
                f"Staffing request for {state.required_quantity}x {req.get('role', 'N/A')} "
                f"(Grade {req.get('grade', 'N/A')}). "
                f"{'Gap detected' if state.has_gap else 'Supply meets demand'}. "
                f"Recommendation: {state.primary_recommendation}."
            )
        }


# ---------------------------------------------------------------------------
# Build Graph
# ---------------------------------------------------------------------------
def build_gap_advisor_graph():
    """Build the LangGraph StateGraph for gap advisory."""
    graph = StateGraph(GapAdvisorState)

    graph.add_node("analyze_gaps", analyze_gaps)
    graph.add_node("generate_recommendations", generate_recommendations)
    graph.add_node("generate_upskill_plans", generate_upskill_plans)
    graph.add_node("create_report", create_report)

    graph.set_entry_point("analyze_gaps")
    graph.add_edge("analyze_gaps", "generate_recommendations")
    graph.add_edge("generate_recommendations", "generate_upskill_plans")
    graph.add_edge("generate_upskill_plans", "create_report")
    graph.add_edge("create_report", END)

    return graph.compile()


# ---------------------------------------------------------------------------
# Public Runner
# ---------------------------------------------------------------------------
def run_gap_advisor(input_data: GapInput) -> GapAdvisorOutput:
    """Run the gap advisor agent pipeline."""
    log.info("=" * 60)
    log.info("GAP ADVISOR AGENT -- STARTING")
    log.info("  Viable: %d | Required: %d | Strategy: %s",
             input_data.viable_count, input_data.required_quantity, input_data.strategy)
    log.info("=" * 60)

    graph = build_gap_advisor_graph()

    initial_state = GapAdvisorState(
        demand=input_data.demand,
        gap_analysis=input_data.gap_analysis,
        candidates=input_data.candidates,
        viable_count=input_data.viable_count,
        required_quantity=input_data.required_quantity,
        strategy=input_data.strategy,
        enrichment=input_data.enrichment,
        tier_breakdown=input_data.tier_breakdown,
    )

    result = graph.invoke(initial_state)

    output = GapAdvisorOutput(
        has_gap=result.get("has_gap", False),
        gap_details=result.get("gap_details", ""),
        recommendations=result.get("recommendations", []),
        primary_recommendation=result.get("primary_recommendation", ""),
        trigger_external_hire=result.get("trigger_external_hire", False),
        upskill_plans=result.get("upskill_plans", []),
        executive_summary=result.get("executive_summary", ""),
        error=result.get("error", ""),
    )

    log.info("GAP ADVISOR AGENT -- FINISHED (has_gap=%s, recommendation=%s)",
             output.has_gap, output.primary_recommendation)
    return output
