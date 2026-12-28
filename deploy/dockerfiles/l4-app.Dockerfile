# syntax=docker/dockerfile:1
# l4-app · 从仓库根作为 build context 构建（共用 platform_bridge/）
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    AICODING_SERVICE=l4-app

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
