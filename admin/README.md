# aicoding 管理后台（Vue 3 + Vite + TypeScript + TailwindCSS + Pinia）

全层级管理后台（对标 GitHub 暗色调控制台）：根目录宿主总控台 + L0–L5 自包含微模块。

## 启动

```bash
# 1) 先拉起后端 L0–L5 与 ops 代理（也可分别手动启动）
cd .. && ./scripts/up.sh

# 2) 全局宿主后台（Host Portal，:8080）
cd admin && npm install && ./scripts/dev.sh

# 3) 任一层独立后台（自包含，只挂载该层路由到 /）
./scripts/dev-standalone.sh l1 8081
./scripts/dev-standalone.sh l0 8082
```

`dev.sh` 会自动确保根目录 ops 代理（:8090，`ops/proxy.py`）在线。

## 目录结构

```
src/
├── host/                 # 宿主 Shell
│   ├── App.vue           # Primer 顶栏 + 侧边栏布局
│   ├── router/           # 动态懒加载路由（/:layer 命名空间）
│   ├── stores/env.ts     # Endpoints Store + Credentials Store（LocalStorage）
│   ├── stores/ui.ts      # UI State Store（主题/侧栏/表格密度/Playground 草稿）
│   └── views/            # 全景拓扑、全链路 Trace、全局运维、端点与凭据
├── modules/              # 各层自包含控制台（routes.ts + Console.vue + views/）
│   ├── l0-inference/     # 模型资产/性能监视/流式 Playground
│   ├── l1-gateway/       # 渠道管理/Key 资产/用量成本/路由策略
│   ├── l2-agent/         # Run 发起/Inspector/MCP 工具
│   ├── l3-workflow/      # DAG 画布/审批 Inbox/断点续跑/Cron 调度
│   ├── l4-knowledge/     # 知识空间/RAG Inspector/任务审计
│   └── l5-eval/          # 评测雷达/基线 Diff 与固化
└── shared/               # Primer 风格控件、图表、HTTP 客户端（SSE/流式）
```

## 构建与验证

```bash
npm run build    # vue-tsc --noEmit && vite build（按需代码拆分）
npm run preview  # 预览 dist
```

## 本地持久化（无统一登录中心）

- **Endpoints Store**：各微服务直连地址（默认 L0 `:8000`、L1 `:8100`、L2 `:8200`、L3 `:8300`、L4 `:8400`、L5 `:8500`、ops `:8090`），可在「端点与凭据」在线修改/一键恢复默认。
- **Credentials Store**：各层 Bearer Token（L1 `admin_token` 用于 `/admin/*`），请求自动装配 `Authorization: Bearer <token>`。
- **UI State Store**：深色/浅色主题、侧栏折叠、表格密度、Playground 调试 Prompt 草稿与 Trace→Playground 复现上下文。
