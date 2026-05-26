# Revibe API

FastAPI primary backend.

## Setup

```bash
uv sync
cp ../../.env.example .env  # or symlink — values are read from process env
uv run uvicorn app.main:app --reload --port 8000
```

Then visit:

- API: http://localhost:8000
- Swagger: http://localhost:8000/docs
- ReDoc:   http://localhost:8000/redoc

## Migrations

```bash
uv run alembic revision --autogenerate -m "describe change"
uv run alembic upgrade head
```

## Tests

```bash
uv run pytest
```
