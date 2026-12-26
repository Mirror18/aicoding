# L0 推理引擎 · 最小 MVP 边界

> 定位：从零实现的最小 LLM 推理引擎（不依赖 vLLM / llama.cpp / Ollama 做推理）。
> 基线对照：HuggingFace 原生实现（正确性 + 性能参考）。

## 一句话目标

在 RTX 4060 8G 上，用自己的引擎加载 Qwen3-0.6B，对外提供 OpenAI 兼容的
`/v1/chat/completions`（支持流式），并给出吞吐 / TTFT / 显存对比报告。

## 最小 MVP（必须做）

1. **模型加载**：加载 Qwen3-0.6B safetensors 权重 + config + tokenizer + chat template，单卡 GPU
2. **KV Cache 分页管理**：block manager + block table，支持按 block 分配与回收
3. **调度器**：continuous batching + chunked prefill，支持多请求并发
4. **Attention**：PyTorch SDPA 实现（正确性基线）+ 1 个自写 Triton KV cache 写入 kernel
5. **采样**：temperature / top-p / top-k
6. **OpenAI 兼容 API**：`/v1/chat/completions`（流式 + 非流式）、`/v1/models`
7. **Benchmark**：吞吐（tok/s）、首 token 延迟（TTFT）、显存占用，对比 HuggingFace 基线
8. **Pi 接入**：`~/.pi/agent/models.json` 增加 `local-engine` provider，能在 Pi 里选中并对话

## 不在最小 MVP 内（后续迭代）

- prefix caching、抢占与重算（W4 再评估是否纳入 MVP）
- 自写 Triton attention kernel（先用 SDPA，kernel 只做 KV cache 写入）
- 重复惩罚、多模型架构、1.7B 模型
- 多卡 Tensor Parallel、量化、投机解码
- 生产级 HA / 多租户 / 计费

## 验收标准（可测）

| 项 | 标准 |
|---|---|
| 正确性 | greedy 解码下与 HuggingFace 基线输出一致（或差异可解释） |
| 并发 | 并发 4 请求的吞吐 > 串行基线的 1.5 倍 |
| 接口 | `curl` 调 `/v1/chat/completions` 流式返回正常；Pi 中选中 `local-engine` 对话成功 |
| 性能 | benchmark 报告含吞吐 / TTFT / 显存，与 HF 基线同表对比 |
| 环境 | 不依赖 flash_attn（无 nvcc，SDPA + Triton 替代） |

## 前置依赖

无（本层是起点）。

## 为上层按需补齐的能力（后续迭代，不改变最小 MVP 验收）

- **P7（L2 需要）OpenAI 原生工具调用**：请求 `tools` / `tool_choice`；消息支持 assistant `tool_calls` 与
  `role="tool"`（`tool_call_id` / `name`）；响应返回 `tool_calls`（流式 `delta.tool_calls`）且
  `finish_reason="tool_calls"`。`tool_choice`：`none` 不渲染工具、对象形式过滤为指定 function、
  `auto`/`required` 渲染全部工具（`required` 仅透传不做解码期强制）。
  说明：按「每层最小 MVP，下层需要时补齐」原则追加；L0 只返回 `tool_calls`，不执行工具。

## 层间契约（串联要求）

- 端口 `8000`；提供 `GET /healthz`、`GET /v1/models`、`POST /v1/chat/completions`
  （流式/非流式，支持 OpenAI `tools` / `tool_choice` / `tool_calls` 工具调用）
- 启动：`python cli.py serve --host 127.0.0.1 --port 8000 --model <path>`
- 被 L1 作为 OpenAI 兼容后端接入：`base_url=http://127.0.0.1:8000/v1`
- 事件写入 `$AICODING_TRACE_DIR`（JSONL），遵守统一 Trace 格式
- 完整契约见 `docs/integration.md`

## 交付物

- `L0-inference-engine/` 可运行代码 + 启动说明
- `L0-inference-engine/docs/` 设计文档（中文，讲清 KV cache 分页、调度、kernel）
- `L0-inference-engine/benchmark/` 对比报告
- Pi `models.json` 接入配置示例
