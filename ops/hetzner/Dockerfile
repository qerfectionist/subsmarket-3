FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000

RUN useradd --uid 10001 --create-home --shell /usr/sbin/nologin appuser

WORKDIR /app

COPY backend/pyproject.toml backend/constraints.txt backend/alembic.ini /app/backend/
COPY backend/alembic /app/backend/alembic
COPY backend/src /app/backend/src
COPY data/family-services.json /app/data/family-services.json
COPY ops/hetzner/entrypoint.sh /app/entrypoint.sh

WORKDIR /app/backend

RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -c constraints.txt -e . \
    && sed -i 's/\r$//' /app/entrypoint.sh \
    && chmod +x /app/entrypoint.sh \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/ready', timeout=4)"

ENTRYPOINT ["/app/entrypoint.sh"]
