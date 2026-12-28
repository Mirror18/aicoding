# syntax=docker/dockerfile:1
# l3-workflow · 从仓库根作为 build context 构建（共用 platform_bridge/）
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    AICODING_SERVICE=l3-workflow

WORKDIR /workspace
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir psycopg[binary]

COPY platform_bridge ./platform_bridge
COPY L3-workflow-orchestration/requirements.txt ./L3-workflow-orchestration/requirements.txt
RUN pip install --no-cache-dir -r L3-workflow-orchestration/requirements.txt
COPY L3-workflow-orchestration ./L3-workflow-orchestration
WORKDIR /workspace/L3-workflow-orchestration
EXPOSE 8300

CMD ["python", "-m", "workflow_engine", "serve", "--host", "0.0.0.0", "--port", "8300"]
