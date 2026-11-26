from __future__ import annotations

from subsmarket.ops.production_smoke import (
    HIDDEN_PRODUCTION_PATHS,
    REQUIRED_PATHS,
    validate_hidden_paths,
    validate_openapi_paths,
    validate_readiness,
)


def test_production_smoke_accepts_required_routes() -> None:
    assert validate_openapi_paths(set(REQUIRED_PATHS)) == []


def test_production_smoke_rejects_dev_route() -> None:
    problems = validate_openapi_paths(
        set(REQUIRED_PATHS) | {"/api/dev/reset-demo-data"}
    )

    assert problems == ["development route exposed: /api/dev/reset-demo-data"]


def test_production_smoke_reports_redis_fallback() -> None:
    problems = validate_readiness(
        {"status": "ok"},
        {"database": "ok", "rate_limit": "fallback"},
    )

    assert problems == ["Redis rate limiter is using local fallback"]


def test_production_smoke_accepts_all_hidden_paths_404() -> None:
    statuses = {path: 404 for path in HIDDEN_PRODUCTION_PATHS}
    assert validate_hidden_paths(statuses) == []


def test_production_smoke_rejects_exposed_openapi_or_dev_route() -> None:
    statuses = {path: 404 for path in HIDDEN_PRODUCTION_PATHS}
    statuses["/openapi.json"] = 200
    statuses["/api/dev/reset-demo-data"] = 200
    problems = validate_hidden_paths(statuses)

    assert problems == [
        "path should be hidden (404) but returned 200: /api/dev/reset-demo-data",
        "path should be hidden (404) but returned 200: /openapi.json",
    ]
