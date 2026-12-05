FROM python:3.12-slim AS builder

COPY --from=ghcr.io/astral-sh/uv:0.13.13 /uv /bin/uv

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app

COPY pyproject.toml uv.lock requirements-media.txt ./
RUN uv sync --frozen --no-dev --no-install-project \
    && uv pip install -r requirements-media.txt

FROM builder AS test

COPY requirements-test-media.txt ./
RUN uv sync --frozen --inexact --no-install-project \
    && uv pip install -r requirements-test-media.txt
COPY app ./app
COPY tests ./tests
CMD ["/app/.venv/bin/pytest", "-q", "--require-postgres"]

FROM python:3.12-slim AS runtime

RUN useradd --system --uid 10001 --no-create-home app
WORKDIR /app

COPY --from=builder /app/.venv /app/.venv
COPY app ./app

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

USER app
EXPOSE 8000

CMD ["sh", "-c", "python -m app.manage migrate && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
