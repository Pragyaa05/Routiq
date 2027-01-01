"""
Shared helpers for demand forecasting (used by the notebook now and the API later).
The model predicts how many shipments will be dispatched on a given calendar day,
using only the calendar: how far we are along the timeline (trend), the weekday and the month.
"""
import pandas as pd


def calendar_frame(dates, start_date):
    d = pd.to_datetime(pd.Series(list(dates)))
    return pd.DataFrame({
        "t": (d - pd.Timestamp(start_date)).dt.days.values,   # days since the first day of training data
        "dow": d.dt.dayofweek.values,                          # 0 = Monday ... 6 = Sunday
        "month": d.dt.month.values,
    })
