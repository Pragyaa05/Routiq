"""
Routiq ML service (FastAPI).
Run:  uvicorn main:app --reload --port 8000      then open  http://localhost:8000/docs
"""
import math
import sys
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE / "training"))          # reuse the exact feature code used in training
from features import build_features, ALL_FEATURES    # noqa: E402
from anomaly import add_cost_features, robust_z, explain, IF_FEATURES  # noqa: E402
from forecasting import calendar_frame  # noqa: E402
from schemas import (DelayRequest, DelayResponse, Factor,                # noqa: E402
                     AnomalyRequest, AnomalyResponse,
                     DemandDay, DemandWeek, DemandResponse,
                     IntentRequest, IntentResponse)

MODELS = {}

LABELS = {
    "distance_km": "Long distance", "weight_kg": "Heavy load", "load_ratio": "Truck loaded near capacity",
    "planned_hours": "Planned transit time", "dispatch_hour": "Dispatch time of day",
    "dispatch_dow": "Day of week", "is_evening_night": "Evening / night dispatch",
    "vehicle_age": "Older vehicle", "vehicle_breakdowns": "Vehicle breakdown history",
    "driver_experience": "Low driver experience", "route": "Delay-prone route",
    "vehicle_type": "Vehicle type", "dispatch_month": "Busy season (dispatch month)",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    for key, fname in [("delay", "delay_model.joblib"), ("anomaly", "anomaly_model.joblib"),
                       ("demand", "demand_model.joblib"), ("intent", "intent_model.joblib")]:
        path = BASE / "models" / fname
        MODELS[key] = joblib.load(path) if path.exists() else None
        print(f"[{key}] {'loaded' if MODELS[key] else 'MISSING: run the notebook in training/ first'}")
    yield


app = FastAPI(title="Routiq ML Service", version="1.0.0", lifespan=lifespan)


def need(key):
    if MODELS.get(key) is None:
        raise HTTPException(503, f"The {key} model is not trained yet. Run its notebook in ml-service/training.")
    return MODELS[key]


def risk_level(p, threshold):
    return "high" if p >= 0.5 else "medium" if p >= threshold else "low"


def explain_delay(art, X, p, top_n=3):
    """What-if explanation: swap one feature at a time for a typical value and see how much the risk drops."""
    base = art.get("baseline")
    if not base:
        return []
    variants = pd.concat([X] * len(ALL_FEATURES), ignore_index=True)
    for i, f in enumerate(ALL_FEATURES):
        variants.loc[i, f] = base[f]
    p_without = art["model"].predict_proba(variants)[:, 1]
    out = []
    for f, p_alt in zip(ALL_FEATURES, p_without):
        impact = (p - p_alt) * 100
        if impact >= 0.5:
            v = X.iloc[0][f]
            out.append(Factor(feature=f, label=LABELS.get(f, f),
                              value=f"{v:.1f}" if isinstance(v, float) else str(v), impact_pct=round(float(impact), 1)))
    return sorted(out, key=lambda x: -x.impact_pct)[:top_n]


@app.get("/health")
def health():
    return {
        "status": "ok",
        "delay_model": MODELS["delay"] and {"version": MODELS["delay"]["version"], "model": MODELS["delay"]["model_name"],
                                            "trained_at": MODELS["delay"]["trained_at"]},
        "anomaly_model": MODELS["anomaly"] and {"version": MODELS["anomaly"]["version"], "method": MODELS["anomaly"]["method"],
                                                "trained_at": MODELS["anomaly"]["trained_at"]},
        "demand_model": MODELS["demand"] and {"version": MODELS["demand"]["version"], "model": MODELS["demand"]["model_name"],
                                              "trained_at": MODELS["demand"]["trained_at"]},
        "intent_model": MODELS["intent"] and {"version": MODELS["intent"]["version"], "test_accuracy": MODELS["intent"]["test_accuracy"],
                                              "trained_at": MODELS["intent"]["trained_at"]},
    }


@app.post("/predict/delay", response_model=DelayResponse)
def predict_delay(req: DelayRequest):
    art = need("delay")
    try:
        X = build_features(pd.DataFrame([req.model_dump()]))
        p = float(art["model"].predict_proba(X)[0, 1])
    except Exception as e:
        raise HTTPException(422, f"Could not build features: {e}")
    return DelayResponse(
        delay_probability=round(p, 4), risk_level=risk_level(p, art["threshold"]),
        will_likely_delay=p >= art["threshold"], top_factors=explain_delay(art, X, p),
        model_version=art["version"],
    )


@app.post("/detect/anomaly", response_model=AnomalyResponse)
def detect_anomaly(req: AnomalyRequest):
    art = need("anomaly")
    d = add_cost_features(pd.DataFrame([req.model_dump()]))
    z, ratio = robust_z(d, art["route_stats"])
    z_score = float(z.max(axis=1).iloc[0])
    if art["method"] == "Route-wise z-score":
        flag, score = z_score > art["z_threshold"], z_score
    else:
        iso = art["isolation_forest"]
        flag, score = bool(iso.predict(d[IF_FEATURES])[0] == -1), float(-iso.score_samples(d[IF_FEATURES])[0])
    reason = explain(z.iloc[0], ratio.iloc[0], d.iloc[0]) if flag else ""
    return AnomalyResponse(is_anomaly=bool(flag), score=round(score, 3), reason=reason,
                           method=art["method"], model_version=art["version"])


@app.get("/forecast/demand", response_model=DemandResponse)
def forecast_demand(days: int = Query(14, ge=1, le=60, description="How many days ahead, starting today")):
    art = need("demand")
    dates = [date.today() + timedelta(days=i) for i in range(days)]
    lam = np.clip(art["model"].predict(calendar_frame(dates, art["start_date"])), 0, None)
    spread = 1.28 * np.sqrt(lam)                      # ~80% range for count data
    need_v = np.ceil(lam * art["avg_trip_days"] / art["utilization"]).astype(int)

    day_rows = [DemandDay(date=d.isoformat(), weekday=d.strftime("%a"), forecast=round(float(l), 1),
                          low=round(float(max(0, l - s)), 1), high=round(float(l + s), 1), vehicles_needed=int(v))
                for d, l, s, v in zip(dates, lam, spread, need_v)]
    week_rows = []
    for i in range(0, days, 7):
        block = slice(i, min(i + 7, days))
        week_rows.append(DemandWeek(week_start=dates[block][0].isoformat(), week_end=dates[block][-1].isoformat(),
                                    forecast=round(float(lam[block].sum()), 1), peak_vehicles_needed=int(need_v[block].max())))
    return DemandResponse(model=art["model_name"], model_version=art["version"], avg_trip_days=round(art["avg_trip_days"], 2),
                          total_forecast=round(float(lam.sum()), 1), days=day_rows, weeks=week_rows)


@app.post("/nlp/intent", response_model=IntentResponse)
def nlp_intent(req: IntentRequest):
    """Our own trained NLP model: which ERP tool should answer this question?"""
    art = need("intent")
    proba = art["model"].predict_proba([req.text])[0]
    i = int(proba.argmax())
    label, conf = art["labels"][i], float(proba[i])
    tool = label if (conf >= art["threshold"] and label != "out_of_scope") else None
    return IntentResponse(intent=label, confidence=round(conf, 3), tool=tool, model_version=art["version"])
