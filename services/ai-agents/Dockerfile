FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
COPY services/ai-agents/requirements.txt services/ai-agents/constraints.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY services/ai-agents/app ./app

FROM base AS test
COPY services/ai-agents/requirements-dev.txt .
RUN pip install --no-cache-dir -r requirements-dev.txt
COPY services/ai-agents/tests ./tests
COPY services/ai-agents/pyproject.toml .
CMD ["python", "-m", "pytest", "-q"]

FROM base AS runtime
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=6 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)" || exit 1
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--log-level", "critical"]
