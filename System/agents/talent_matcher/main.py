"""
main.py -- Talent Matcher LangGraph agent.

Nodes:
  1. search_candidates -- Calls existing run_matching() with grade-aware scoring
  2. rank_candidates   -- LLM re-ranks top candidates considering grade match
  3. explain_matches   -- LLM generates human-readable explanations per candidate
"""

import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from langgraph.graph import StateGraph, END
from langchain_core.messages import SystemMessage, HumanMessage

from agents.config import get_llm, grade_match_score
from agents.logger import get_agent_logger
from agents.talent_matcher.schema import TalentMatcherState, MatchInput, TalentMatcherOutput
from agents.talent_matcher.prompt import RANK_CANDIDATES_SYSTEM, EXPLAIN_MATCHES_SYSTEM
from agents.talent_matcher.scorer import run_matching

log = get_agent_logger("talent_matcher")


# ---------------------------------------------------------------------------
# Node 1: Search Candidates (Deterministic)
# ---------------------------------------------------------------------------
def search_candidates(state: TalentMatcherState) -> dict:
    """Run the deterministic match engine and augment with grade scores."""
    log.info("NODE [search_candidates] -- ENTERING")

    demand = state.demand
    if not demand or "error" in demand:
        log.error("  No valid demand provided")
        return {"error": demand.get("error", "No demand provided")}

    reqs = demand.get("requirements", [{}])
    req = reqs[0] if reqs else {}
    log.info("  Running deterministic match engine...")
    log.info("    Role: %s | Skills: %s | Grade: %s",
             req.get("role", "N/A"),
             req.get("primary_skill", "N/A"),
             req.get("grade", "N/A"))

    result = run_matching(
        demand=demand,
        priority_filter=state.priority_filter
    )

    if "error" in result:
        log.error("  Match engine error: %s", result["error"])
        return {"error": result["error"]}

    # Augment each match with grade-to-grade score
    demand_grade = ""
    if reqs:
        demand_grade = reqs[0].get("grade", "")

    matches = result.get("matches", [])
    for m in matches:
        emp_grade = m.get("grade", "")
        m["grade_score"] = grade_match_score(demand_grade, emp_grade) if demand_grade else 50.0

    log.info("  Match engine results (3-tier):")
    log.info("    Total evaluated:    %d", result.get("total_candidates_evaluated", 0))
    log.info("    P1 bench (NE):      %d", sum(1 for m in matches if m.get("priority_tier") == 1))
    log.info("    P2 future bench:    %d", sum(1 for m in matches if m.get("priority_tier") == 2))
    log.info("    P3 NI internal:     %d", sum(1 for m in matches if m.get("priority_tier") == 3))
    log.info("    Viable (P1+P2):     %d", result.get("viable_candidates", 0))
    log.info("    Strategy:           %s", result.get("allocation_strategy", "N/A"))
    log.info("    Top 3 candidates:")
    for i, m in enumerate(matches[:3]):
        log.info("      %d. %s (ID: %s) | Score: %s | Grade: %s | P%s",
                 i + 1, m.get("employee_name"), m.get("employee_id"),
                 m.get("match_score"), m.get("grade"), m.get("priority_tier", "?"))
    log.info("  NODE [search_candidates] -- COMPLETED")

    return {
        "raw_match_result": result,
        "total_evaluated": result.get("total_candidates_evaluated", 0),
        "viable_count": result.get("viable_candidates", 0),
        "strategy": result.get("allocation_strategy", ""),
        "is_cross_department": result.get("is_cross_department", False),
        "ranked_candidates": matches,
    }


# ---------------------------------------------------------------------------
# Node 2: Rank Candidates (LLM)
# ---------------------------------------------------------------------------
def rank_candidates(state: TalentMatcherState) -> dict:
    """Use LLM to re-rank candidates with grade-awareness."""
    log.info("NODE [rank_candidates] -- ENTERING")

    if state.error:
        log.warning("  Skipping ranking due to prior error")
        return {}

    candidates = state.ranked_candidates[:10]
    if not candidates:
        log.warning("  No candidates to rank")
        return {}

    demand = state.demand
    req = demand.get("requirements", [{}])[0]

    candidate_summary = []
    for c in candidates:
        candidate_summary.append({
            "employee_id": c.get("employee_id"),
            "name": c.get("employee_name"),
            "grade": c.get("grade"),
            "grade_score": c.get("grade_score"),
            "match_score": c.get("match_score"),
            "priority_tier": c.get("priority_tier"),  # P1=NE bench, P2=future bench, P3=NI
            "bench": c.get("bench_status"),
            "allocation": c.get("allocation_percent"),
            "experience": c.get("total_experience"),
            "matched_skills": c.get("matched_skills", [])[:5],
            "missing_skills": c.get("missing_skills", [])[:3],
        })

    prompt = (
        f"Demand: {req.get('role', 'N/A')} | Grade: {req.get('grade', 'N/A')} | "
        f"Skills: {', '.join(req.get('skills', [])[:5])}\n\n"
        f"Candidates:\n{json.dumps(candidate_summary, indent=2)}"
    )

    try:
        log.info("  Calling LLM to re-rank %d candidates...", len(candidates))
        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=RANK_CANDIDATES_SYSTEM),
            HumanMessage(content=prompt),
        ])

        content = response.content
        log.info("  LLM ranking response received (%d chars)", len(content))

        try:
            json_start = content.find("[")
            json_end = content.rfind("]") + 1
            if json_start >= 0 and json_end > json_start:
                rankings = json.loads(content[json_start:json_end])
                id_to_rank = {r["employee_id"]: r for r in rankings}
                for c in candidates:
                    rank_info = id_to_rank.get(c["employee_id"], {})
                    c["llm_rank"] = rank_info.get("rank", 99)
                    c["llm_reason"] = rank_info.get("reason", "")

                all_candidates = state.ranked_candidates.copy()
                top_reranked = sorted(candidates, key=lambda x: x.get("llm_rank", 99))
                rest = [c for c in all_candidates if c not in candidates]

                log.info("  LLM re-ranked top candidates:")
                for i, c in enumerate(top_reranked[:5]):
                    log.info("    %d. %s (Score: %s, LLM rank: %s) - %s",
                             i + 1, c.get("employee_name"),
                             c.get("match_score"), c.get("llm_rank"),
                             c.get("llm_reason", "")[:60])
                log.info("  NODE [rank_candidates] -- COMPLETED")
                return {"ranked_candidates": top_reranked + rest}
        except (json.JSONDecodeError, KeyError) as e:
            log.warning("  Could not parse LLM ranking JSON: %s", str(e))

        return {}
    except Exception as e:
        log.error("  LLM ranking failed: %s", str(e))
        return {}


# ---------------------------------------------------------------------------
# Node 3: Explain Matches (LLM)
# ---------------------------------------------------------------------------
def explain_matches(state: TalentMatcherState) -> dict:
    """Use LLM to generate explanations for top candidates."""
    log.info("NODE [explain_matches] -- ENTERING")

    if state.error:
        log.warning("  Skipping explanations due to prior error")
        return {}

    candidates = state.ranked_candidates[:5]
    if not candidates:
        log.warning("  No candidates to explain")
        return {}

    demand = state.demand
    req = demand.get("requirements", [{}])[0]

    candidates_text = ""
    for i, c in enumerate(candidates, 1):
        candidates_text += (
            f"\n{i}. {c.get('employee_name')} (ID: {c.get('employee_id')})\n"
            f"   Grade: {c.get('grade')} | Score: {c.get('match_score')} | "
            f"Grade Score: {c.get('grade_score', 'N/A')}\n"
            f"   Bench: {c.get('bench_status')} | Alloc: {c.get('allocation_percent')}%\n"
            f"   Matched Skills: {', '.join(c.get('matched_skills', []))}\n"
            f"   Missing Skills: {', '.join(c.get('missing_skills', []))}\n"
        )

    prompt = (
        f"Demand: {req.get('role', 'N/A')} | Grade: {req.get('grade', 'N/A')} | "
        f"Skills: {', '.join(req.get('skills', [])[:5])}\n"
        f"\nTop Candidates:{candidates_text}"
    )

    try:
        log.info("  Calling LLM to explain top %d candidates...", len(candidates))
        llm = get_llm()
        response = llm.invoke([
            SystemMessage(content=EXPLAIN_MATCHES_SYSTEM),
            HumanMessage(content=prompt),
        ])

        explanations = response.content.split("\n\n")
        for i, c in enumerate(candidates):
            if i < len(explanations):
                c["explanation"] = explanations[i].strip()

        log.info("  LLM explanations generated for %d candidates", min(len(explanations), len(candidates)))
        log.info("  NODE [explain_matches] -- COMPLETED")
        return {"candidate_explanations": candidates}
    except Exception as e:
        log.error("  LLM explanation failed: %s", str(e))
        return {}


# ---------------------------------------------------------------------------
# Build Graph
# ---------------------------------------------------------------------------
def build_talent_matcher_graph():
    """Build the LangGraph StateGraph for talent matching."""
    graph = StateGraph(TalentMatcherState)

    graph.add_node("search_candidates", search_candidates)
    graph.add_node("rank_candidates", rank_candidates)
    graph.add_node("explain_matches", explain_matches)

    graph.set_entry_point("search_candidates")
    graph.add_edge("search_candidates", "rank_candidates")
    graph.add_edge("rank_candidates", "explain_matches")
    graph.add_edge("explain_matches", END)

    return graph.compile()


# ---------------------------------------------------------------------------
# Public Runner
# ---------------------------------------------------------------------------
def run_talent_matcher(input_data: MatchInput) -> TalentMatcherOutput:
    """Run the talent matcher agent pipeline."""
    log.info("=" * 60)
    log.info("TALENT MATCHER AGENT -- STARTING")
    log.info("=" * 60)

    graph = build_talent_matcher_graph()

    initial_state = TalentMatcherState(
        demand=input_data.demand,
        enrichment=input_data.enrichment,
    )

    result = graph.invoke(initial_state)

    raw = result.get("raw_match_result", {})
    candidates = result.get("ranked_candidates", [])
    explained = {c.get("employee_id"): c for c in result.get("candidate_explanations", [])}
    for c in candidates:
        if c["employee_id"] in explained:
            c["explanation"] = explained[c["employee_id"]].get("explanation", "")

    output = TalentMatcherOutput(
        candidates=candidates,
        total_evaluated=result.get("total_evaluated", 0),
        viable_count=result.get("viable_count", 0),
        required_quantity=raw.get("required_quantity", 1),
        strategy=result.get("strategy", ""),
        is_cross_department=result.get("is_cross_department", False),
        gap_analysis=raw.get("gap_analysis", {}),
        match_metadata={
            "so_id": raw.get("so_id", ""),
            "project_id": raw.get("project_id", ""),
            "department_id": raw.get("department_id", ""),
            "urgency": raw.get("urgency", "MEDIUM"),
        },
        error=result.get("error", ""),
    )

    log.info("TALENT MATCHER AGENT -- FINISHED (candidates=%d, viable=%d, error=%s)",
             len(output.candidates), output.viable_count, output.error or "none")
    return output
