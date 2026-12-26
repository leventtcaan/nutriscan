# Analysis service image. Build context is the repository root (infra/docker-compose.yml sets it).
FROM python:3.12.16-slim

# The image has no .git; the commit reaches versions.kb through this build argument.
ARG GIT_REVISION=nogit
ENV NUTRISCAN_GIT_REVISION=${GIT_REVISION} \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    NUTRISCAN_DATA_DIR=/app/data

WORKDIR /app
COPY service/ /app/service/
RUN pip install --no-cache-dir "/app/service[products]"
COPY data/ /app/data/

RUN useradd --create-home --uid 10001 nutriscan
USER nutriscan

EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
  CMD ["python", "-c", "import sys, urllib.request; sys.exit(urllib.request.urlopen('http://127.0.0.1:8000/healthz').status != 200)"]
CMD ["uvicorn", "nutriscan.api.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
