"""
Shared helpers for cost anomaly detection (used by the notebook now and the API later).

Input DataFrame columns: origin, destination, distance_km, weight_kg, capacity_kg,
                         fuel, toll, driver_allowance, other
"""
import numpy as np
import pandas as pd

# columns checked by the route-wise robust z-score (only unusually HIGH costs matter)
Z_COLS = ["fuel_per_km", "toll_per_km", "other"]
# features for Isolation Forest
IF_FEATURES = ["fuel_per_km", "toll_per_km", "other", "capacity_kg", "distance_km", "weight_kg"]
# minimum spread so a tiny MAD can't create huge z-scores (rupees for 'other', 5% of median for per-km columns)
MIN_SCALE = {"fuel_per_km": 0.05, "toll_per_km": 0.05, "other": 400.0}
LABELS = {"fuel_per_km": "fuel cost per km", "toll_per_km": "toll per km", "other": "other charges"}


def add_cost_features(df):
    d = df.copy()
    d["route"] = d["origin"].astype(str) + " -> " + d["destination"].astype(str)
    for c in ["distance_km", "weight_kg", "capacity_kg", "fuel", "toll", "driver_allowance", "other"]:
        d[c] = d[c].astype(float)
    # compare like with like: same route AND same vehicle size class (heavy trucks burn more fuel per km)
    d["size_class"] = pd.cut(d["capacity_kg"], [0, 2000, 7000, 1e9], labels=["small", "medium", "heavy"]).astype(str)
    d["group"] = d["route"] + " | " + d["size_class"]
    d["fuel_per_km"] = d["fuel"] / d["distance_km"]
    d["toll_per_km"] = d["toll"] / d["distance_km"]
    d["total_cost"] = d[["fuel", "toll", "driver_allowance", "other"]].sum(axis=1)
    return d


def fit_route_stats(d):
    """Median and robust spread (MAD) of each cost column, per route + vehicle-size group (+ a global fallback)."""
    def stats(g):
        out = {}
        for c in Z_COLS:
            med = g[c].median()
            mad = 1.4826 * (g[c] - med).abs().median()
            out[c + "_med"] = med
            out[c + "_scale"] = max(mad, MIN_SCALE[c] * abs(med) if c != "other" else MIN_SCALE[c])
        return pd.Series(out)
    per_route = d.groupby("group").apply(stats)
    per_route.loc["__global__"] = stats(d)
    return per_route


def robust_z(d, stats):
    """One-sided robust z-score of every cost column against its group's median."""
    rows = []
    for g in d["group"]:
        rows.append(stats.loc[g] if g in stats.index else stats.loc["__global__"])
    s = pd.DataFrame(rows, index=d.index)
    z = pd.DataFrame(index=d.index)
    for c in Z_COLS:
        z[c] = (d[c] - s[c + "_med"]) / s[c + "_scale"]
    ratio = pd.DataFrame({c: d[c] / s[c + "_med"].replace(0, np.nan) for c in Z_COLS})
    return z, ratio


def explain(z_row, ratio_row, d_row):
    """Human-readable reason for a flagged expense."""
    col = z_row.idxmax()
    if col == "other":
        return f"other charges Rs {d_row['other']:,.0f} (normal is ~Rs 0-1,200)"
    return f"{LABELS[col]} is {ratio_row[col]:.1f}x the usual level for this route and truck size"
