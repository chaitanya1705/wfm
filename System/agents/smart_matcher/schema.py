"""
schema.py — Pydantic models for the Smart Demand Analyser response.
"""

from typing import Optional
from pydantic import BaseModel


class CandidateMatch(BaseModel):
    employee_id: str
    employee_name: str
    grade: str
    normalized_grade: str
    location_category: str
    country: str
    city: str
    task_type: str
    resource_end_date: Optional[str] = None
    bench_aging_days: int = 0
    total_allocation_pct: int = 0
    matched_skills: list[str]
    close_matched_skills: list[str] = []
    missing_skills: list[str]
    match_score: float
    skill_score: float
    grade_score: float
    location_score: float


class SODetails(BaseModel):
    so_id: str
    skills: list[str]
    grade: str
    normalized_grade: str
    location_category: str
    country: str
    city: str
    quantity: int
    department: str
    sl: str
    start_date: str
    end_date: str


class SmartMatchResponse(BaseModel):
    so_id: str
    so_details: SODetails
    priority_1_available_bench: list[CandidateMatch]
    priority_2_future_bench: list[CandidateMatch]
    priority_3_non_billable_internal: list[CandidateMatch]
    total_candidates_evaluated: int
    execution_note: str = ""
