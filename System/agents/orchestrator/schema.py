"""
schema.py — Pydantic schemas for the Orchestrator agent.
"""

from pydantic import BaseModel, Field
from typing import Optional


class OrchestrateRequest(BaseModel):
    """API request to the orchestrator."""
    so_id: Optional[str] = Field(None, description="Sales Order ID")
    raw_signal: Optional[str] = Field(None, description="Free-text demand signal")
    department_id: Optional[str] = Field("", description="Department filter")
    domain_id: Optional[str] = Field("", description="Industry domain filter")
    user_id: Optional[int] = Field(None, description="Initiating User ID")


class OrchestratorState(BaseModel):
    """State passed through the orchestrator graph."""
    # Input
    user_id: Optional[int] = None
    so_id: str = ""
    raw_signal: str = ""
    department_id: str = ""
    domain_id: str = ""
    priority_filter: str = "bench"
    request_type: str = ""  # "so_id" | "raw_signal"

    # After demand analysis
    demand: dict = Field(default_factory=dict)
    demand_enrichment: str = ""
    demand_validation: str = ""
    demand_valid: bool = True

    # After talent matching
    candidates: list[dict] = Field(default_factory=list)
    match_metadata: dict = Field(default_factory=dict)
    viable_count: int = 0
    required_quantity: int = 1
    strategy: str = ""
    is_cross_department: bool = False
    gap_analysis_raw: dict = Field(default_factory=dict)

    # After gap advisory
    has_gap: bool = False
    gap_details: str = ""
    recommendations: list[dict] = Field(default_factory=list)
    primary_recommendation: str = ""
    executive_summary: str = ""

    # Final
    error: str = ""


class OrchestrateResponse(BaseModel):
    """Full response from the orchestrator pipeline."""
    # Demand
    so_id: str = ""
    demand: dict = Field(default_factory=dict)
    demand_enrichment: str = ""
    demand_validation: str = ""

    # Matches
    candidates: list[dict] = Field(default_factory=list)
    total_evaluated: int = 0
    viable_count: int = 0
    required_quantity: int = 1
    strategy: str = ""
    is_cross_department: bool = False

    # Gap & Recommendations
    has_gap: bool = False
    gap_details: str = ""
    recommendations: list[dict] = Field(default_factory=list)
    primary_recommendation: str = ""
    executive_summary: str = ""

    # Meta
    error: str = ""
