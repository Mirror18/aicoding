> **历史归档（不作为现行口径）**：本文件为已完成阶段的过程记录，仅作演进追溯；现行口径见 [`docs/README.md`](../README.md) 与 [`docs/api-conventions.md`](../api-conventions.md)。

# 任务 4 报告：全链路 Trace 归集与树状调用查询接口

> 日期：2026-12-27
> 对应计划：[`docs/archive/2026-12-27-全层级管理后台前端设计与后端改造任务规划.md`](../archive/2026-12-27-全层级管理后台前端设计与后端改造任务规划.md) §3.4

## 1. 做了什么

### 1.1 新增模块 `gateway/trace_query.py`（L1）

- `resolve_trace_files(trace_dir)`：支持目录（`*.jsonl`）或单文件；按 `(mtime_ns, name)` 倒序排列，最新文件优先。
- `_reverse_lines(path)`：按 64KB 块从文件尾部倒序产出行，**不把整文件读入内存**。
- `query_trace_events(...)`：
  - 逐行解析 JSON（跳过非法行 / 非事件行）；
  - 支持 `trace_id`、`layer`（大小写不敏感）、`status`、`kind` 过滤；
  - `limit`（1–1000）、`offset` 分页；只扫描到 `offset + limit + 1` 即停止，返回 `has_more`；
  - 输出 `{items, limit, offset, returned, has_more, files}`。
- `collect_trace_events(trace_dir, trace_id)`：按写入顺序收集某链路跨文件全部事件。
- `build_span_tree(trace_dir, trace_id)`：
  - 以 `span_id` 为键、`parent_id` 为父指针重组调用树；
  - 同一文件/跨文件事件保持顺序，重复 `span_id` 自动加 `#idx` 后缀避免覆盖；
  - 计算 `start_offset_ms / end_offset_ms`（相对链路最早 `ts` 的毫秒偏移，`latency_ms` 为持续时间）；
  - 根节点排序 + 递归 `depth`；
  - 孤儿节点（父 span 缺失）提升为根；**互相引用的环**会被断开并提升为根，保证遍历终止；
  - `summary`：`span_count / root_count / layers / status(ok|error) / error_count / started_at / finished_at /
    total_latency_ms / total_cost_usd / total_input_tokens / total_output_tokens / errors[]`。

### 1.2 新增管理 API `gateway/api/traces.py`（挂载到 L1）

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/admin/traces?limit=50&offset=0&trace_id=&layer=&status=&kind=` | 流式倒序查询 + 过滤 + 分页 |
| `GET` | `/admin/traces/{trace_id}/tree` | 返回 `{trace_id, summary, tree}` 供前端渲染甘特瀑布流；不存在返回 404 `trace_not_found` |

- 路由注册在 `gateway/api/app.py`（`app.include_router(traces.router)`），鉴权复用 `require_admin`
  （`admin_token` 或 loopback），因此根目录总控台可在配置 L1 凭据后直接调用（L1 已开启 CORS）。

### 1.3 测试

新增 `tests/integration/test_traces.py`（3 个用例）：

- 倒序读取多文件 + `trace_id`/`layer`/`status`/`kind` 过滤 + `limit/offset` 分页与 `has_more`；
- Span Tree 父子层级、`depth`、offset、孤儿节点提升为根、错误 Span 汇总、token 汇总、轨迹缺失 404；
- 互相引用环不死循环、节点不丢失。

## 2. 遇到的问题与解决

| # | 问题 | 解决 |
|---|---|---|
| 1 | 多文件 mtime 相同（同一秒内写入）时倒序顺序不稳定 | 排序键改为 `(st_mtime_ns, name)`；测试用 `os.utime` 固定 mtime 保证确定性 |
| 2 | 两个 span 互认父子会形成环，递归遍历会无限循环 / 全部节点无根 | 统一以「从根可达」判定：不可达节点断开与父的引用并提升为新根；环中节点只挂一次 |
| 3 | Trace `ts` 仅秒级精度，同秒内多个 Span 的偏移可能相同 | 偏移以 `ts - 最早ts` 计算并保留原始 `ts` 与 `latency_ms`，前端瀑布流以 `latency_ms/offset` 同屏展示（精度限制记录在文档） |
| 4 | 同一 `span_id` 在多文件/重复写入时会被 dict 覆盖 | 构建节点时检测重复并追加 `#idx` 后缀，原 `parent_id` 仍能匹配首个节点 |
| 5 | 大文件全量读取既慢又占内存 | 查询路径使用块级倒序读取 + 提前停止；仅 tree 接口按 `trace_id` 过滤后收集该链路事件 |

## 3. 验证

```bash
cd L1-model-gateway
.venv/bin/python -m pytest tests/integration/test_traces.py -q   # 3 passed
.venv/bin/python -m pytest tests -q                              # 82 passed
```

联调环境（`./traces/` 已有真实链路事件）重启 L1 后可直接访问：

```bash
curl -s 'http://127.0.0.1:8100/admin/traces?limit=5' | python3 -m json.tool
curl -s 'http://127.0.0.1:8100/admin/traces/<trace_id>/tree' | python3 -m json.tool
```

## 4. 已知边界

- `ts` 为秒级 ISO 时间戳，瀑布流同一秒内偏移相同，如需微秒级排序需上游各层修改 Trace schema（本次不改层间契约）。
- 查询接口不提供全量总数（流式倒序提前停止），前端用 `has_more` 做“加载更多”。
