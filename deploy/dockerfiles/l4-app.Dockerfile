# syntax=docker/dockerfile:1
# l4-app · 从仓库根作为 build context 构建（共用 platform_bridge/）
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    AICODING_SERVICE=l4-app \
    AICODING_TRACE_BACKEND=db \
    AICODING_TRACE_DB_URL=postgresql://aicoding:aicoding@aicoding-postgres:5432/aicoding \
    AICODING_STORAGE_BACKEND=service \
    AICODING_STORAGE_URL=http://aicoding-storage-service:8650/api/storage \
    AICODING_AUDIT_ENABLED=true \
    AICODING_AUDIT_URL=http://aicoding-audit-service:8660/api/audit

WORKDIR /workspace
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir psycopg[binary]

COPY platform_bridge ./platform_bridge
COPY L4-application-knowledge/requirements.txt ./L4-application-knowledge/requirements.txt
RUN pip install --no-cache-dir -r L4-application-knowledge/requirements.txt
COPY L4-application-knowledge ./L4-application-knowledge
WORKDIR /workspace/L4-application-knowledge
EXPOSE 8400

CMD ["python", "-m", "app_server"]
