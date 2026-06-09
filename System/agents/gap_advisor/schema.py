"""
schema.py — Pydantic schemas for the Gap Advisor agent.
"""

from pydantic import BaseModel, Field


class GapInput(BaseModel):
    """Input to the gap advisor agent."""
    demand: dict = Field(default_factory=dict)
    gap_analysis: dict = Field(default_factory=dict)
    candidates: list[dict] = Field(default_factory=list)
    viable_count: int = 0
    required_quantity: int = 1
    strategy: str = ""
    enrichment: str = ""
    tier_breakdown: dict = Field(default_factory=dict)


class GapAdvisorState(BaseModel):
    """State for the gap advisor graph."""
    # Input
    demand: dict = Field(default_factory=dict)
    gap_analysis: dict = Field(default_factory=dict)
    candidates: list[dict] = Field(default_factory=list)
    viable_count: int = 0
    required_quantity: int = 1
    strategy: str = ""
    enrichment: str = ""
    tier_breakdown: dict = Field(default_factory=dict)

    # After analyze
    gap_details: str = ""
    has_gap: bool = False

    # After recommend
    recommendations: list[dict] = Field(default_factory=list)
    primary_recommendation: str = ""
    trigger_external_hire: bool = False

    # After upskill plans
    upskill_plans: list[dict] = Field(default_factory=list)

    # After report
    executive_summary: str = ""
    error: str = ""


class GapAdvisorOutput(BaseModel):
    """Output from the gap advisor agent."""
    has_gap: bool = False
    gap_details: str = ""
    recommendations: list[dict] = Field(default_factory=list)
    primary_recommendation: str = ""
    trigger_external_hire: bool = False
    upskill_plans: list[dict] = Field(default_factory=list)
    executive_summary: str = ""
    error: str = ""
