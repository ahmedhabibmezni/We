"""
feature_store.py — Persist and retrieve computed feature vectors.

Supports two backends:
  - 'parquet'  : Local filesystem (default, fast, zero-dependency)
  - 'postgres' : Write to a feature_store table for cross-service access

The backend is chosen via the FEATURE_STORE_BACKEND environment variable.
"""

from __future__ import annotations

import os
import logging
from pathlib import Path
from datetime import datetime, timezone

import pandas as pd

logger = logging.getLogger(__name__)

_DEFAULT_PARQUET_DIR = Path(os.environ.get("FEATURE_STORE_DIR", "/tmp/tontine_features"))
_SNAPSHOT_FILENAME = "feature_snapshot_{ts}.parquet"
_LATEST_FILENAME = "feature_latest.parquet"


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def save_features(features: pd.DataFrame, tag: str = "") -> Path:
    """
    Persist the feature DataFrame.

    Args:
        features: Wide DataFrame produced by transform.transform().
        tag:      Optional label appended to snapshot filename.

    Returns:
        Path to the written file.
    """
    backend = _get_backend()
    if backend == "postgres":
        return _save_postgres(features)
    return _save_parquet(features, tag)


def load_features(snapshot: str | None = None) -> pd.DataFrame:
    """
    Load a feature DataFrame.

    Args:
        snapshot: If None, loads the latest snapshot.
                  Otherwise interprets as a file path or snapshot tag.

    Returns:
        Feature DataFrame.
    """
    backend = _get_backend()
    if backend == "postgres":
        return _load_postgres()
    return _load_parquet(snapshot)


def list_snapshots() -> list[Path]:
    """Return all available parquet snapshots sorted newest-first."""
    _DEFAULT_PARQUET_DIR.mkdir(parents=True, exist_ok=True)
    return sorted(
        _DEFAULT_PARQUET_DIR.glob("feature_snapshot_*.parquet"),
        reverse=True,
    )


# ---------------------------------------------------------------------------
# Parquet backend
# ---------------------------------------------------------------------------

def _save_parquet(features: pd.DataFrame, tag: str) -> Path:
    _DEFAULT_PARQUET_DIR.mkdir(parents=True, exist_ok=True)

    #convert UUIDs + objects to string
    features = features.copy()

    for col in features.columns:
        if features[col].dtype == "object":
            features[col] = features[col].astype(str)

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S")
    label = f"{ts}_{tag}" if tag else ts
    snapshot_path = _DEFAULT_PARQUET_DIR / _SNAPSHOT_FILENAME.format(ts=label)
    latest_path = _DEFAULT_PARQUET_DIR / _LATEST_FILENAME

    features.to_parquet(snapshot_path, index=False)
    features.to_parquet(latest_path, index=False)

    logger.info("Features saved → %s", snapshot_path)
    return snapshot_path


def _load_parquet(snapshot: str | None) -> pd.DataFrame:
    if snapshot is None:
        path = _DEFAULT_PARQUET_DIR / _LATEST_FILENAME
    else:
        path = Path(snapshot)

    if not path.exists():
        raise FileNotFoundError(f"Feature snapshot not found: {path}")

    df = pd.read_parquet(path)
    logger.info("Features loaded from %s (%d rows).", path, len(df))
    return df


# ---------------------------------------------------------------------------
# Postgres backend
# ---------------------------------------------------------------------------

def _save_postgres(features: pd.DataFrame) -> Path:
    """Write features to a dedicated DB table (replace strategy)."""
    from sqlalchemy import create_engine

    url = os.environ["DATABASE_URL"]
    engine = create_engine(url)

    features.to_sql(
        "feature_store",
        engine,
        if_exists="replace",
        index=False,
        method="multi",
        chunksize=500,
    )
    logger.info("Features saved to postgres table 'feature_store' (%d rows).", len(features))
    # Return sentinel path to satisfy the return type contract
    return Path("postgres://feature_store")


def _load_postgres() -> pd.DataFrame:
    from sqlalchemy import create_engine

    url = os.environ["DATABASE_URL"]
    engine = create_engine(url)
    df = pd.read_sql_table("feature_store", engine)
    logger.info("Features loaded from postgres 'feature_store' (%d rows).", len(df))
    return df


def _get_backend() -> str:
    return os.environ.get("FEATURE_STORE_BACKEND", "parquet").lower()