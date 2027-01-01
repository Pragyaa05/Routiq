from typing import List, Optional
from pydantic import BaseModel, Field


class DelayRequest(BaseModel):
    origin: str = Field(..., examples=["Delhi"])
    destination: str = Field(..., examples=["Kolkata"])
    distance_km: float = Field(..., gt=0, examples=[1470])
    weight_kg: float = Field(..., ge=0, examples=[15000])
    capacity_kg: float = Field(..., gt=0, examples=[16000])
    dispatch_time: str = Field(..., description="YYYY-MM-DD HH:MM:SS", examples=["2026-11-20 20:30:00"])
    expected_delivery: str = Field(..., description="YYYY-MM-DD HH:MM:SS", examples=["2026-11-22 04:00:00"])
    vehicle_type: str = Field(..., examples=["10-wheeler"])
    manufacture_year: int = Field(..., ge=1980, le=2100, examples=[2012])
    vehicle_breakdowns: int = Field(0, ge=0, description="Past breakdown records of this vehicle", examples=[4])
    driver_experience: float = Field(..., ge=0, description="Driver experience in years", examples=[3])


class Factor(BaseModel):
    feature: str
    label: str
    value: str
    impact_pct: float = Field(..., description="Percentage points this factor adds to the delay probability")


class DelayResponse(BaseModel):
    delay_probability: float
    risk_level: str
    will_likely_delay: bool
    top_factors: List[Factor]
    model_version: str


class AnomalyRequest(BaseModel):
    origin: str = Field(..., examples=["Pune"])
    destination: str = Field(..., examples=["Mumbai"])
    distance_km: float = Field(..., gt=0, examples=[150])
    weight_kg: float = Field(..., ge=0, examples=[3000])
    capacity_kg: float = Field(..., gt=0, examples=[4000])
    fuel: float = Field(..., ge=0, examples=[4500])
    toll: float = Field(0, ge=0, examples=[450])
    driver_allowance: float = Field(0, ge=0, examples=[550])
    other: float = Field(0, ge=0, examples=[0])


class AnomalyResponse(BaseModel):
    is_anomaly: bool
    score: float
    reason: str
    method: str
    model_version: str


class DemandDay(BaseModel):
    date: str
    weekday: str
    forecast: float = Field(..., description="Expected number of shipments dispatched that day")
    low: float = Field(..., description="Lower end of an approximate 80% range")
    high: float = Field(..., description="Upper end of an approximate 80% range")
    vehicles_needed: int = Field(..., description="Rough estimate of vehicles (and drivers) needed that day")


class DemandWeek(BaseModel):
    week_start: str
    week_end: str
    forecast: float
    peak_vehicles_needed: int


class DemandResponse(BaseModel):
    model: str
    model_version: str
    avg_trip_days: float
    total_forecast: float
    days: List[DemandDay]
    weeks: List[DemandWeek]


class IntentRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500, examples=["which shipments may be delayed"])


class IntentResponse(BaseModel):
    intent: str
    confidence: float
    tool: Optional[str] = Field(None, description="ERP tool that should answer. None when the question is off-topic or the model is unsure")
    model_version: str
