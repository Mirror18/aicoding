# syntax=docker/dockerfile:1
# l5-eval · 从仓库根作为 build context 构建（共用 platform_bridge/）
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    AICODING_SERVICE=l5-eval

WORKDIR /workspace
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir psycopg[binary]

COPY platform_bridge ./platform_bridge
COPY L5-eval-flywheel/requirements.txt ./L5-eval-flywheel/requirements.txt
RUN pip install --no-cache-dir -r L5-eval-flywheel/requirements.txt
COPY L5-eval-flywheel ./L5-eval-flywheel
WORKDIR /workspace/L5-eval-flywheel
EXPOSE 8500

CMD ["python", "-m", "eval_flywheel", "serve", "--host", "0.0.0.0", "--port", "8500"]
