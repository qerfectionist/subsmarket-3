from __future__ import annotations

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

SECURITY_HEADERS: tuple[tuple[bytes, bytes], ...] = (
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"referrer-policy", b"strict-origin-when-cross-origin"),
    (b"permissions-policy", b"camera=(), microphone=(), geolocation=()"),
    (b"strict-transport-security", b"max-age=31536000; includeSubDomains"),
    (b"x-robots-tag", b"noindex, nofollow, noarchive"),
)

BODY_METHODS = frozenset({"POST", "PUT", "PATCH"})


class SecurityHeadersMiddleware:
    """Add hardening headers to every HTTP response."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                raw_headers = list(message.get("headers", []))
                existing = {name.lower() for name, _ in raw_headers}
                for name, value in SECURITY_HEADERS:
                    if name not in existing:
                        raw_headers.append((name, value))
                message = {**message, "headers": raw_headers}
            await send(message)

        await self.app(scope, receive, send_with_headers)


class RequestSizeLimitMiddleware:
    """Reject HTTP requests whose body exceeds the configured byte limit."""

    MAX_BODY_BYTES = 1_048_576  # 1 MB
    WEBHOOK_MAX_BODY_BYTES = 262_144  # 256 KB
    PAYMENT_PROOF_MAX_BODY_BYTES = 8_388_608  # 8 MB (base64 of <=5 MB image + JSON)
    WEBHOOK_PATH = "/api/telegram/webhook"
    PAYMENT_PROOF_PATH = "/api/families/payment-proofs"

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    def _limit_for_path(self, path: str) -> int:
        if path == self.WEBHOOK_PATH:
            return self.WEBHOOK_MAX_BODY_BYTES
        if path == self.PAYMENT_PROOF_PATH:
            return self.PAYMENT_PROOF_MAX_BODY_BYTES
        return self.MAX_BODY_BYTES

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        max_bytes = self._limit_for_path(scope.get("path", ""))
        content_length_raw = _get_header(scope, b"content-length")
        if content_length_raw is not None:
            try:
                content_length = int(content_length_raw)
            except ValueError:
                await _send_json_error(
                    scope, receive, send, 400, "INVALID_CONTENT_LENGTH"
                )
                return
            if content_length < 0:
                await _send_json_error(
                    scope, receive, send, 400, "INVALID_CONTENT_LENGTH"
                )
                return
            if content_length > max_bytes:
                await _send_json_error(
                    scope, receive, send, 413, "REQUEST_TOO_LARGE"
                )
                return
            await self.app(scope, receive, send)
            return

        if scope.get("method") not in BODY_METHODS:
            await self.app(scope, receive, send)
            return

        # Chunked or streamed requests without Content-Length must be bounded
        # before FastAPI/ServerErrorMiddleware starts reading the body.
        buffered: list[Message] = []
        total_bytes = 0
        while True:
            message = await receive()
            buffered.append(message)
            if message["type"] == "http.disconnect":
                break
            if message["type"] == "http.request":
                total_bytes += len(message.get("body", b""))
                if total_bytes > max_bytes:
                    await _send_json_error(
                        scope, receive, send, 413, "REQUEST_TOO_LARGE"
                    )
                    return
                if not message.get("more_body", False):
                    break

        async def replay_receive() -> Message:
            if buffered:
                return buffered.pop(0)
            return await receive()

        await self.app(scope, replay_receive, send)


async def _send_json_error(
    scope: Scope,
    receive: Receive,
    send: Send,
    status_code: int,
    detail: str,
) -> None:
    response = JSONResponse({"detail": detail}, status_code=status_code)
    await response(scope, receive, send)


def _get_header(scope: Scope, target_name: bytes) -> str | None:
    for name, value in scope.get("headers", []):
        if name.lower() == target_name:
            return value.decode("latin-1")
    return None
