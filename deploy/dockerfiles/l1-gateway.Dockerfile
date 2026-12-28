# syntax=docker/dockerfile:1
# l1-gateway · 从仓库根作为 build context 构建（共用 platform_bridge/）
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    AICODING_SERVICE=l1-gateway

WORKDIR /workspace
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir psycopg[binary]

COPY platform_bridge ./platform_bridge
COPY L1-model-gateway/requirements.txt ./L1-model-gateway/requirements.txt
RUN pip install --no-cache-dir -r L1-model-gateway/requirements.txt
COPY L1-model-gateway ./L1-model-gateway
WORKDIR /workspace/L1-model-gateway
EXPOSE 8100

CMD ["python", "-m", "gateway", "serve", "--host", "0.0.0.0", "--port", "8100"]
