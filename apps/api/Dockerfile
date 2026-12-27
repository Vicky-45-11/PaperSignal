# PaperSignal API and worker image. The same image runs both:
#   API:    uvicorn papersignal.main:app --host 0.0.0.0 --port 8000
#   Worker: python -m papersignal.jobs.worker
FROM python:3.13-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY alembic.ini ./
COPY alembic ./alembic
COPY papersignal ./papersignal
COPY scripts ./scripts
RUN useradd --system --uid 10001 papersignal && mkdir -p /data/storage && chown -R papersignal /data
USER papersignal
ENV PAPERSIGNAL_STORAGE_DIR=/data/storage
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health').status==200 else 1)"
CMD ["sh", "-c", "alembic upgrade head && uvicorn papersignal.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips=${PAPERSIGNAL_FORWARDED_ALLOW_IPS:-127.0.0.1}"]
