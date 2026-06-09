"""
schema.py — Pydantic schemas for the Talent Matcher agent.
"""

from pydantic import BaseModel, Field


class MatchInput(BaseModel):
    """Input to the talent matcher agent."""
    demand: dict = Field(default_factory=dict, description="Parsed demand from Demand Analyst")
    enrichment: str = Field("", description="LLM enrichment context")
    priority_filter: str = "bench"


class CandidateResult(BaseModel):
    """A single candidate match."""
    employee_id: str = ""
    employee_name: str = ""
    grade: str = ""
    department: str = ""
    match_score: float = 0.0
    grade_score: float = 0.0
    bench_status: bool = False
    allocation_percent: int = 0
    total_experience: float = 0.0
    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)
    explanation: str = ""


class TalentMatcherState(BaseModel):
    """State for the talent matcher graph."""
    # Input
    demand: dict = Field(default_factory=dict)
    enrichment: str = ""
    priority_filter: str = "bench"

    # After search
    raw_match_result: dict = Field(default_factory=dict)

    # After grade-aware re-ranking
    ranked_candidates: list[dict] = Field(default_factory=list)

    # After LLM explanation
    candidate_explanations: list[dict] = Field(default_factory=list)

    # Meta
    total_evaluated: int = 0
    viable_count: int = 0
    strategy: str = ""
    is_cross_department: bool = False
    error: str = ""


class TalentMatcherOutput(BaseModel):
    """Output from the talent matcher agent."""
    candidates: list[dict] = Field(default_factory=list)
    total_evaluated: int = 0
    viable_count: int = 0
    required_quantity: int = 1
    strategy: str = ""
    is_cross_department: bool = False
    gap_analysis: dict = Field(default_factory=dict)
    match_metadata: dict = Field(default_factory=dict)
    error: str = ""
