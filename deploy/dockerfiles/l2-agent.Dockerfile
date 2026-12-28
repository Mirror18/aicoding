# syntax=docker/dockerfile:1
# l2-agent · 从仓库根作为 build context 构建（共用 platform_bridge/）
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    AICODING_SERVICE=l2-agent

WORKDIR /workspace
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir psycopg[binary]

COPY platform_bridge ./platform_bridge
COPY L2-agent-runtime/requirements.txt ./L2-agent-runtime/requirements.txt
RUN pip install --no-cache-dir -r L2-agent-runtime/requirements.txt
COPY L2-agent-runtime ./L2-agent-runtime
WORKDIR /workspace/L2-agent-runtime
EXPOSE 8200

CMD ["python", "-m", "agent_runtime", "serve", "--host", "0.0.0.0", "--port", "8200"]
