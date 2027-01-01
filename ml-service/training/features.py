"""
Shared feature engineering for the delay model.
Used by the training notebook now and by the FastAPI service later,
so training and prediction always build features the SAME way.

Input DataFrame columns (one row per shipment):
  origin, destination, distance_km, weight_kg, capacity_kg,
  dispatch_time, expected_delivery  (datetime)
  vehicle_type, manufacture_year, vehicle_breakdowns, driver_experience
Only information known BEFORE delivery is used (no actual_delivery = no leakage).
"""
import pandas as pd

NUM_FEATURES = [
    "distance_km", "weight_kg", "load_ratio", "planned_hours",
    "dispatch_hour", "dispatch_dow", "is_evening_night",
    "vehicle_age", "vehicle_breakdowns", "driver_experience",
]
CAT_FEATURES = ["route", "vehicle_type", "dispatch_month"]
ALL_FEATURES = NUM_FEATURES + CAT_FEATURES


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    d = pd.DataFrame(index=df.index)
    dispatch = pd.to_datetime(df["dispatch_time"])
    expected = pd.to_datetime(df["expected_delivery"])

    d["distance_km"] = df["distance_km"].astype(float)
    d["weight_kg"] = df["weight_kg"].astype(float)
    d["load_ratio"] = (df["weight_kg"].astype(float) / df["capacity_kg"].astype(float)).clip(0, 1.5)
    d["planned_hours"] = (expected - dispatch).dt.total_seconds() / 3600
    d["dispatch_hour"] = dispatch.dt.hour
    d["dispatch_dow"] = dispatch.dt.dayofweek
    d["is_evening_night"] = ((dispatch.dt.hour >= 17) | (dispatch.dt.hour < 5)).astype(int)
    d["vehicle_age"] = dispatch.dt.year - df["manufacture_year"].astype(float)
    d["vehicle_breakdowns"] = df["vehicle_breakdowns"].astype(float)
    d["driver_experience"] = df["driver_experience"].astype(float)

    d["route"] = df["origin"].astype(str) + " -> " + df["destination"].astype(str)
    d["vehicle_type"] = df["vehicle_type"].astype(str)
    d["dispatch_month"] = dispatch.dt.month.astype(str)
    return d[ALL_FEATURES]
