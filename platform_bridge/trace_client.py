"""共享 Trace 事件写入器：JSONL（离线/单测兜底）或直写 PG traces.spans（db 模式）。

- `AICODING_TRACE_BACKEND=file|db`，默认 `file` 兼容离线/单测；
- compose 总控设为 `db`：各层本来已连 PG，直接批量 INSERT，不再写 JSONL 双写；
- `AICODING_TRACE_DB_URL` 默认 `postgresql://aicoding:aicoding@postgres:5432/aicoding`；
- 写入失败只告警（包含 event=degrade 结构化日志），不中断业务请求。
"""
from __future__ import annotations

import json
import logging
from platform_bridge import nacos_config
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

VALID_KINDS = frozenset(
    {"llm", "tool", "agent_run", "workflow_step", "workflow_run", "approval", "eval", "app_task"}
)
_WRITE_LOCK = threading.Lock()


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def new_trace_id() -> str:
    return f"tr_{uuid.uuid4().hex[:16]}"


def new_span_id() -> str:
    return f"sp_{uuid.uuid4().hex[:16]}"


def backend() -> str:
    return nacos_config.get("aicoding.trace-backend", os.environ.get("AICODING_TRACE_BACKEND", "file")).lower()


def db_url() -> str:
    return nacos_config.get(
        "aicoding.trace-db-url",
        os.environ.get("AICODING_TRACE_DB_URL", "postgresql://aicoding:aicoding@postgres:5432/aicoding"),
    )


def _to_ts(value: Any) -> Any:
    if value is None:
        return datetime.now(timezone.utc)
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return datetime.now(timezone.utc)


def write_event(event: dict[str, Any], *, trace_dir: str | Path | None = None) -> dict[str, Any]:
    """写一条 Trace 事件：db 模式直写 PG；否则追加 JSONL。"""
    if backend() == "db":
        try:
            _write_db(event)
            return event
        except Exception as exc:  # noqa: BLE001 - 不中断业务
            logger.warning(
                "event=degrade component=trace_db reason=insert_failed fallback=none trace_id=%s error=%s",
                event.get("trace_id"), exc,
            )
            return event
    _write_file(event, trace_dir)
    return event


def _write_file(event: dict[str, Any], trace_dir: str | Path | None = None) -> None:
    raw = trace_dir or os.environ.get("AICODING_TRACE_DIR", "./traces")
    path = Path(raw)
    target = path if path.suffix == ".jsonl" else path / "trace.jsonl"
    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        with _WRITE_LOCK:
            with open(target, "a", encoding="utf-8") as fh:
                fh.write(json.dumps(event, ensure_ascii=False) + "\n")
    except Exception as exc:  # noqa: BLE001
        logger.warning("event=degrade component=trace_file reason=write_failed fallback=none error=%s", exc)


def _write_db(event: dict[str, Any]) -> None:
    """优先用各层 venv 的 psycopg；否则回退系统 python3 的 psycopg 或 docker exec psql。"""
    import json
    try:
        import psycopg
    except ImportError:
        # 系统 python3（启动脚本使用）未装 psycopg 时，调用宿主 psql 容器
        import subprocess
        attrs = event.get("attrs") or {}
        if not isinstance(attrs, dict):
            attrs = {"value": attrs}
        extra = {k: v for k, v in event.items()
                 if k not in {"ts", "trace_id", "span_id", "parent_id", "layer", "kind", "name", "status", "attrs"}
                 and v is not None}
        if extra:
            attrs = {**attrs, **extra}
        sql = ("INSERT INTO traces.spans(trace_id, span_id, parent_id, layer, kind, name, status, ts, duration_ms, attrs) "
               "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb) ON CONFLICT DO NOTHING;")
        args = [str(event.get("trace_id") or new_trace_id()), str(event.get("span_id") or new_span_id()),
                event.get("parent_id"), str(event.get("layer") or "L1"), str(event.get("kind") or "llm"),
                str(event.get("name") or "unknown"), str(event.get("status") or "ok"),
                _to_ts(event.get("ts")).isoformat(), event.get("latency_ms"), json.dumps(attrs, ensure_ascii=False)]
        quoted = ["'" + str(a).replace("'", "''") + "'" for a in args]
        statement = sql % tuple(quoted)
        subprocess.run(["docker", "exec", "-i", "aicoding-postgres", "psql", "-U", "aicoding", "-d", "aicoding"],
                       input=statement.encode(), check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        return

    attrs = event.get("attrs") or {}
    if not isinstance(attrs, dict):
        attrs = {"value": attrs}
    extra = {k: v for k, v in event.items()
             if k not in {"ts", "trace_id", "span_id", "parent_id", "layer", "kind", "name", "status", "attrs"}
             and v is not None}
    if extra:
        attrs = {**attrs, **extra}
    with psycopg.connect(db_url(), autocommit=True) as conn:
        conn.execute(
            "INSERT INTO traces.spans(trace_id, span_id, parent_id, layer, kind, name, status, ts, duration_ms, attrs) "
            "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb) "
            "ON CONFLICT (trace_id, span_id) DO NOTHING",
            (
                str(event.get("trace_id") or new_trace_id()),
                str(event.get("span_id") or new_span_id()),
                event.get("parent_id"),
                str(event.get("layer") or "L1"),
                str(event.get("kind") or "llm"),
                str(event.get("name") or "unknown"),
                str(event.get("status") or "ok"),
                _to_ts(event.get("ts")),
                event.get("latency_ms"),
                json.dumps(attrs, ensure_ascii=False),
            ),
        )
