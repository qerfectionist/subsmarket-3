from __future__ import annotations

import json
import os
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request, urlopen

REQUIRED_PATHS = {
    "/health",
    "/ready",
    "/api/me",
    "/api/families",
    "/api/families/page",
    "/api/families/{family_id}/view",
    "/api/families/invites/{code}",
    "/api/marketplace/operators",
    "/api/marketplace/listings",
    "/api/marketplace/accounts/services",
    "/api/marketplace/accounts/listings",
    "/api/telegram/webhook",
}
FORBIDDEN_PATHS = {"/api/dev/reset-demo-data"}
HIDDEN_PRODUCTION_PATHS = (
    "/openapi.json",
    "/docs",
    "/redoc",
    "/api/dev/reset-demo-data",
)


def fetch_status(base_url: str, path: str) -> int:
    request = Request(
        f"{base_url.rstrip('/')}{path}",
        headers={
            "Accept": "application/json",
            "User-Agent": "SubsMarket production smoke",
        },
    )
    try:
        with urlopen(request, timeout=15) as response:
            return response.status
    except HTTPError as exc:
        return exc.code


def validate_hidden_paths(statuses: dict[str, int]) -> list[str]:
    return [
        f"path should be hidden (404) but returned {status}: {path}"
        for path, status in sorted(statuses.items())
        if status != 404
    ]


def fetch_json(base_url: str, path: str) -> dict[str, Any]:
    request = Request(
        f"{base_url.rstrip('/')}{path}",
        headers={
            "Accept": "application/json",
            "User-Agent": "SubsMarket production smoke",
        },
    )
    with urlopen(request, timeout=15) as response:
        if response.status != 200:
            raise RuntimeError(f"{path} returned HTTP {response.status}")
        return json.loads(response.read().decode("utf-8"))


def validate_openapi_paths(paths: set[str]) -> list[str]:
    problems = [f"missing route: {path}" for path in sorted(REQUIRED_PATHS - paths)]
    problems.extend(
        f"development route exposed: {path}" for path in sorted(FORBIDDEN_PATHS & paths)
    )
    return problems


def validate_readiness(
    health: dict[str, Any],
    ready: dict[str, Any],
) -> list[str]:
    problems: list[str] = []
    if health.get("status") != "ok":
        problems.append("health status is not ok")
    if ready.get("database") != "ok":
        problems.append("database readiness is not ok")
    if ready.get("rate_limit") == "fallback":
        problems.append("Redis rate limiter is using local fallback")
    return problems


def main() -> None:
    base_url = os.getenv("PRODUCTION_API_URL", "").rstrip("/")
    allow_http = os.getenv("PRODUCTION_SMOKE_ALLOW_HTTP") == "true"
    if not base_url:
        raise SystemExit("PRODUCTION_API_URL is required")
    if not allow_http and not base_url.startswith("https://"):
        raise SystemExit("PRODUCTION_API_URL must use HTTPS")

    health = fetch_json(base_url, "/health")
    ready = fetch_json(base_url, "/ready")
    hidden_statuses = {
        path: fetch_status(base_url, path) for path in HIDDEN_PRODUCTION_PATHS
    }
    problems = validate_readiness(health, ready)
    problems.extend(validate_hidden_paths(hidden_statuses))

    payload = {
        "ok": not problems,
        "base_url": base_url,
        "problems": problems,
    }
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    if problems:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
