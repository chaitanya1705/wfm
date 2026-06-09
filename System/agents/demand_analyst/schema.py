"""
schema.py — Pydantic schemas for the Demand Analyst agent.
"""

from pydantic import BaseModel, Field
from typing import Optional


class DemandInput(BaseModel):
    """Input to the demand analyst agent."""
    so_id: Optional[str] = Field(None, description="Sales Order ID to analyze")
    raw_signal: Optional[str] = Field(None, description="Free-text demand description")
    department_id: Optional[str] = Field("", description="Department filter")
    domain_id: Optional[str] = Field("", description="Industry domain filter")


class RequirementDetail(BaseModel):
    """A single parsed workforce requirement."""
    role: str = ""
    qty: int = 1
    skills: list[str] = Field(default_factory=list)
    primary_skill: str = ""
    secondary_skill: str = ""
    technology: str = ""
    seniority: str = "Mid"
    grade: str = ""
    experience_range: str = ""
    allocation_required: int = 100
    start_date: str = ""
    end_date: str = ""
    duration_months: int = 12
    confidence_score: float = 0.5


class DemandAnalysisState(BaseModel):
    """State passed through demand analyst graph nodes."""
    # Input
    so_id: str = ""
    raw_signal: str = ""
    department_id: str = ""
    domain_id: str = ""

    # Parsed demand (from decode_so_demand / decode_raw_demand)
    parsed_demand: dict = Field(default_factory=dict)

    # LLM-enriched context
    enrichment: str = ""

    # Validation notes
    validation_notes: str = ""
    is_valid: bool = True

    # Final output
    final_demand: dict = Field(default_factory=dict)
    error: str = ""


class DemandAnalysisOutput(BaseModel):
    """Output from the demand analyst agent."""
    demand: dict = Field(default_factory=dict)
    enrichment: str = ""
    validation_notes: str = ""
    is_valid: bool = True
    error: str = ""
