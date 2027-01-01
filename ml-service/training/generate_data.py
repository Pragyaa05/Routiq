"""
Routiq synthetic data generator.

Creates realistic logistics data WITH hidden patterns so ML models have signal:
  - longer distance -> more delay
  - delay-prone routes
  - festival season (Oct-Dec) -> more delay
  - old / unreliable vehicles (more breakdowns) -> more delay
  - inexperienced drivers, late-evening dispatch, overloaded trucks -> more delay
Shipment volume also follows a realistic demand pattern (weekday, festival season, slow growth),
so the demand-forecasting model has something to learn.
Also injects ~2.5% cost anomalies (labels saved separately, for evaluation only).

All synthetic rows are tagged with a 'SYN' prefix (lr_no, reg_no, license_no,
gstin) so they can be removed with --reset without touching your real data.

Usage (from ml-service/training):
    python generate_data.py               # generate + insert into MySQL + save CSVs
    python generate_data.py --no-db       # only save CSVs (dry run)
    python generate_data.py --reset       # delete previous synthetic rows, then regenerate
    python generate_data.py --shipments 8000
"""
import argparse
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from faker import Faker

ROOT = Path(__file__).resolve().parents[2]          # routiq/
DATA_DIR = Path(__file__).resolve().parents[1] / "data"
ENV_PATH = ROOT / "server" / ".env"

# (city_a, city_b, distance_km, route_risk 0..1)  -> some routes are naturally delay-prone
ROUTES = [
    ("Bengaluru", "Hyderabad", 570, 0.35), ("Bengaluru", "Chennai", 345, 0.20),
    ("Bengaluru", "Mumbai", 980, 0.55), ("Mumbai", "Delhi", 1400, 0.65),
    ("Delhi", "Jaipur", 280, 0.25), ("Delhi", "Kolkata", 1470, 0.85),
    ("Chennai", "Hyderabad", 630, 0.40), ("Pune", "Mumbai", 150, 0.30),
    ("Mumbai", "Ahmedabad", 530, 0.30), ("Hyderabad", "Nagpur", 500, 0.45),
    ("Kolkata", "Bhubaneswar", 440, 0.60), ("Jaipur", "Ahmedabad", 660, 0.35),
    ("Delhi", "Lucknow", 555, 0.50), ("Bengaluru", "Kochi", 550, 0.45),
    ("Pune", "Bengaluru", 840, 0.40),
]
VEHICLE_TYPES = [("Tata Ace", 1000), ("Pickup", 1700), ("14ft Truck", 4000),
                 ("17ft Truck", 7000), ("10-wheeler", 16000), ("Trailer", 25000)]
GOODS = ["Electronics", "Textiles", "FMCG", "Auto parts", "Machinery", "Furniture", "Pharma", "Grains"]
PEAK_MONTH = {10: 0.9, 11: 0.9, 12: 0.4}            # festival / year-end rush
HOURS = np.arange(24)
HOUR_P = np.array([2, 1, 1, 1, 2, 4, 7, 9, 9, 8, 7, 5, 4, 4, 4, 5, 6, 7, 8, 8, 7, 5, 4, 3], dtype=float)
HOUR_P /= HOUR_P.sum()
FMT = "%Y-%m-%d %H:%M:%S"

# demand pattern: how many shipments are booked on a given day (used by demand forecasting)
DOW_WEIGHT = [1.15, 1.15, 1.10, 1.10, 1.05, 0.80, 0.35]            # Mon..Sun (Sunday is quiet)
MONTH_WEIGHT = {1: 0.90, 2: 0.85, 3: 1.10, 4: 0.90, 5: 0.90, 6: 0.85,
                7: 0.85, 8: 0.95, 9: 1.05, 10: 1.35, 11: 1.40, 12: 1.15}  # festival season + year-end rush


def build(n_ship, rng, fake, now):
    n_c, n_d, n_v = 40, 40, 30

    customers = pd.DataFrame({
        "name": [fake.company() for _ in range(n_c)],
        "phone": [fake.phone_number()[:20] for _ in range(n_c)],
        "email": [fake.company_email() for _ in range(n_c)],
        "gstin": [f"SYN{rng.integers(10**11, 10**12)}" for _ in range(n_c)],
        "address": [fake.street_address() for _ in range(n_c)],
        "city": [fake.city() for _ in range(n_c)],
        "state": [fake.state() for _ in range(n_c)],
    })

    drivers = pd.DataFrame({
        "name": [fake.name() for _ in range(n_d)],
        "phone": [fake.phone_number()[:20] for _ in range(n_d)],
        "license_no": [f"SYN-DL{i:08d}" for i in range(n_d)],
        "license_expiry": [(now + timedelta(days=int(rng.integers(100, 1500)))).strftime("%Y-%m-%d") for _ in range(n_d)],
        "experience_yrs": np.round(rng.uniform(1, 25, n_d), 1),
        "status": "available",
    })

    ages = rng.integers(1, 15, n_v)
    vtypes = [VEHICLE_TYPES[i] for i in rng.integers(0, len(VEHICLE_TYPES), n_v)]
    # hidden reliability factor: older vehicles tend to be less reliable (NOT saved to DB)
    unrel = np.clip(0.5 + ages / 10 + rng.normal(0, 0.35, n_v), 0.3, 3.0)
    vehicles = pd.DataFrame({
        "reg_no": [f"SYN-{i:03d}-{rng.integers(1000, 9999)}" for i in range(n_v)],
        "type": [t[0] for t in vtypes],
        "capacity_kg": [t[1] for t in vtypes],
        "manufacture_year": now.year - ages,
        "current_mileage": (ages * 60000 * rng.uniform(0.6, 1.2, n_v)).astype(int),
        "status": "available",
    })

    # maintenance history (breakdown count is driven by the hidden factor)
    rows = []
    for v in range(n_v):
        mileage = int(vehicles.current_mileage[v])
        kinds = (["routine"] * int(rng.integers(3, 7))
                 + ["breakdown"] * int(rng.poisson(1.3 * unrel[v]))
                 + ["repair"] * int(rng.poisson(0.25 * ages[v]))
                 + ["tyre"] * int(rng.integers(0, 3)))
        cost_range = {"routine": (2500, 6000), "repair": (5000, 40000),
                      "breakdown": (8000, 60000), "tyre": (15000, 50000)}
        for k in kinds:
            lo, hi = cost_range[k]
            rows.append({
                "v": v, "type": k,
                "service_date": (now - timedelta(days=int(rng.integers(5, 730)))).strftime("%Y-%m-%d"),
                "mileage_at_service": int(mileage * rng.uniform(0.5, 1.0)),
                "description": f"{k.capitalize()} service",
                "cost": round(float(rng.uniform(lo, hi)), 2),
            })
    maintenance = pd.DataFrame(rows)

    # probability of each past day being a dispatch day: weekday x season x slow growth x daily noise
    day_offsets = np.arange(3, 731)
    day_dates = [now - timedelta(days=int(d)) for d in day_offsets]
    day_w = np.array([DOW_WEIGHT[dt.weekday()] * MONTH_WEIGHT[dt.month] * (0.8 + 0.4 * (1 - d / 730))
                      for dt, d in zip(day_dates, day_offsets)]) * rng.lognormal(0, 0.15, len(day_offsets))
    day_w /= day_w.sum()

    ship_rows, exp_rows = [], []
    n_recent = 25
    for i in range(n_ship + n_recent):
        recent = i >= n_ship
        a, b, dist, risk = ROUTES[rng.integers(len(ROUTES))]
        if rng.random() < 0.5:
            a, b = b, a
        dist = round(dist * rng.uniform(0.97, 1.04), 1)
        v, d, c = int(rng.integers(n_v)), int(rng.integers(n_d)), int(rng.integers(n_c))
        cap = int(vehicles.capacity_kg[v])
        w = round(cap * rng.uniform(0.35, 1.0), 1)

        days_ago = rng.uniform(0.2, 2.5) if recent else float(rng.choice(day_offsets, p=day_w))
        hour = int(rng.choice(HOURS, p=HOUR_P))
        dispatch = (now - timedelta(days=float(days_ago))).replace(hour=hour, minute=int(rng.integers(0, 60)), second=0, microsecond=0)
        expected = dispatch + timedelta(hours=dist / 42 + 8)

        exp_yrs = float(drivers.experience_yrs[d])
        z = (-2.35 + 0.9 * (dist - 600) / 400 + 1.5 * (risk - 0.4)
             + PEAK_MONTH.get(dispatch.month, 0.0) + 0.45 * (unrel[v] - 1)
             - 0.05 * (exp_yrs - 10) + (0.5 if (hour >= 17 or hour < 5) else 0.0)
             + (0.4 if w / cap > 0.9 else 0.0) + rng.normal(0, 0.4))
        delayed = bool(rng.random() < 1 / (1 + np.exp(-z)))

        status, actual, is_delayed = "delivered", None, None
        if recent:
            status = str(rng.choice(["booked", "dispatched", "in_transit"]))
        else:
            if delayed:
                actual = expected + timedelta(hours=float(rng.exponential(6) + 2 + dist / 250))
            else:
                actual = expected - timedelta(hours=float(rng.uniform(0.5, 7)))
            is_delayed = int(actual > expected)

        freight = round(dist * (18 + cap / 1000 * 1.2) * rng.uniform(0.9, 1.15), 2)
        lr_no = f"SYN-{i + 1:06d}"
        ship_rows.append({
            "lr_no": lr_no, "c": c, "v": v, "d": d, "origin": a, "destination": b,
            "distance_km": dist, "weight_kg": w, "goods_description": str(rng.choice(GOODS)),
            "dispatch_time": dispatch.strftime(FMT), "expected_delivery": expected.strftime(FMT),
            "actual_delivery": actual.strftime(FMT) if actual else None,
            "status": status, "freight_amount": freight, "is_delayed": is_delayed,
        })

        if not recent:
            fuel = dist * rng.uniform(20, 28) * (1 + cap / 40000) * rng.lognormal(0, 0.08)
            toll = dist * rng.uniform(2.8, 3.6) * rng.lognormal(0, 0.08)
            allowance = 500 + (dist / 400) * 400 * rng.uniform(0.9, 1.1)
            other = float(rng.choice([0, 0, 0, 300, 500, 800, 1200]))
            kind = "normal"
            if rng.random() < 0.025:                      # inject anomaly
                kind = str(rng.choice(["fuel", "toll", "other"]))
                if kind == "fuel":
                    fuel *= rng.uniform(2.5, 4.0)
                elif kind == "toll":
                    toll *= rng.uniform(3.0, 5.0)
                else:
                    other += rng.uniform(8000, 25000)
            exp_rows.append({"lr_no": lr_no, "fuel": round(fuel, 2), "toll": round(toll, 2),
                             "driver_allowance": round(allowance, 2), "other": round(other, 2),
                             "is_anomaly": int(kind != "normal"), "anomaly_kind": kind})

    return customers, drivers, vehicles, maintenance, pd.DataFrame(ship_rows), pd.DataFrame(exp_rows), unrel


def none_if_nan(df):
    return df.astype(object).where(pd.notna(df), None)


def write_db(customers, drivers, vehicles, maintenance, shipments, expenses, reset):
    import os
    import pymysql
    from dotenv import load_dotenv

    load_dotenv(ENV_PATH)
    conn = pymysql.connect(host=os.getenv("DB_HOST", "localhost"), user=os.getenv("DB_USER"),
                           password=os.getenv("DB_PASSWORD"), database=os.getenv("DB_NAME", "routiq"),
                           port=int(os.getenv("DB_PORT", 3306)), charset="utf8mb4")
    cur = conn.cursor()

    if reset:   # shipments first (FKs), expenses/predictions cascade
        cur.execute("DELETE FROM shipments WHERE lr_no LIKE 'SYN-%'")
        cur.execute("DELETE FROM vehicles WHERE reg_no LIKE 'SYN-%'")
        cur.execute("DELETE FROM drivers WHERE license_no LIKE 'SYN-%'")
        cur.execute("DELETE FROM customers WHERE gstin LIKE 'SYN%'")
        conn.commit()
        print("Old synthetic rows removed.")

    def insert_ids(table, df, cols):
        ids = []
        sql = f"INSERT INTO {table} ({','.join(cols)}) VALUES ({','.join(['%s'] * len(cols))})"
        for row in none_if_nan(df[cols]).itertuples(index=False):
            cur.execute(sql, tuple(row))
            ids.append(cur.lastrowid)
        return ids

    c_ids = insert_ids("customers", customers, ["name", "phone", "email", "gstin", "address", "city", "state"])
    d_ids = insert_ids("drivers", drivers, ["name", "phone", "license_no", "license_expiry", "experience_yrs", "status"])
    v_ids = insert_ids("vehicles", vehicles, ["reg_no", "type", "capacity_kg", "manufacture_year", "current_mileage", "status"])

    m = maintenance.copy()
    m["vehicle_id"] = m["v"].map(lambda i: v_ids[i])
    cur.executemany(
        "INSERT INTO maintenance_records (vehicle_id, service_date, mileage_at_service, type, description, cost) VALUES (%s,%s,%s,%s,%s,%s)",
        [tuple(r) for r in none_if_nan(m[["vehicle_id", "service_date", "mileage_at_service", "type", "description", "cost"]]).itertuples(index=False)])

    s = shipments.copy()
    s["customer_id"] = s["c"].map(lambda i: c_ids[i])
    s["vehicle_id"] = s["v"].map(lambda i: v_ids[i])
    s["driver_id"] = s["d"].map(lambda i: d_ids[i])
    cols = ["lr_no", "customer_id", "vehicle_id", "driver_id", "origin", "destination", "distance_km", "weight_kg",
            "goods_description", "dispatch_time", "expected_delivery", "actual_delivery", "status", "freight_amount", "is_delayed"]
    cur.executemany(f"INSERT INTO shipments ({','.join(cols)}) VALUES ({','.join(['%s'] * len(cols))})",
                    [tuple(r) for r in none_if_nan(s[cols]).itertuples(index=False)])

    cur.execute("SELECT id, lr_no FROM shipments WHERE lr_no LIKE 'SYN-%'")
    sid = {lr: i for i, lr in cur.fetchall()}
    cur.executemany(
        "INSERT INTO expenses (shipment_id, fuel, toll, driver_allowance, other) VALUES (%s,%s,%s,%s,%s)",
        [(sid[r.lr_no], r.fuel, r.toll, r.driver_allowance, r.other) for r in expenses.itertuples()])

    conn.commit()
    conn.close()
    print("Inserted into MySQL.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shipments", type=int, default=6000)
    ap.add_argument("--no-db", action="store_true", help="only write CSV files")
    ap.add_argument("--reset", action="store_true", help="delete previous synthetic rows first")
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    rng = np.random.default_rng(args.seed)
    fake = Faker("en_IN")
    Faker.seed(args.seed)
    now = datetime.now()

    customers, drivers, vehicles, maintenance, shipments, expenses, unrel = build(args.shipments, rng, fake, now)

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    # flat CSV for notebooks / EDA (hidden reliability factor is deliberately NOT included)
    flat = shipments.copy()
    flat["vehicle_type"] = flat["v"].map(lambda i: vehicles.type[i])
    flat["vehicle_age"] = flat["v"].map(lambda i: now.year - int(vehicles.manufacture_year[i]))
    flat["capacity_kg"] = flat["v"].map(lambda i: vehicles.capacity_kg[i])
    flat["driver_experience"] = flat["d"].map(lambda i: drivers.experience_yrs[i])
    bd = maintenance[maintenance.type == "breakdown"].groupby("v").size()
    flat["vehicle_breakdowns"] = flat["v"].map(lambda i: int(bd.get(i, 0)))
    flat.drop(columns=["c", "v", "d"]).to_csv(DATA_DIR / "shipments_synthetic.csv", index=False)
    expenses.to_csv(DATA_DIR / "expenses_synthetic.csv", index=False)   # includes is_anomaly labels (evaluation only)

    done = flat[flat.status == "delivered"]
    print(f"Shipments: {len(flat)} ({len(done)} delivered) | delay rate: {done.is_delayed.mean():.1%}")
    print(f"Anomalies injected: {int(expenses.is_anomaly.sum())} of {len(expenses)} ({expenses.is_anomaly.mean():.1%})")
    print(f"CSV files saved in: {DATA_DIR}")

    if not args.no_db:
        write_db(customers, drivers, vehicles, maintenance, shipments, expenses, args.reset)


if __name__ == "__main__":
    main()
