# 前端接口全量调用矩阵

> 生成时间：2026-12-28T19:43:10.527Z · 网关：http://127.0.0.1:18088 · 调用 91 次（通过 91 / 失败 0）
> 前端清单端点覆盖：72/72（未覆盖：无）

## 失败项

（无）

## 全部调用

| 名称 | 方法 | 路径 | 状态 | 耗时(ms) | 结果 |
|---|---|---|---:|---:|---|
| auth.register | POST | `/auth/api/register` | 201 | 107 | ✅ |
| auth.login | POST | `/auth/api/login` | 200 | 70 | ✅ |
| auth.me | GET | `/userinfo` | 200 | 9 | ✅ |
| platform.stats | GET | `/api/platform/stats` | 200 | 14 | ✅ |
| users.list | GET | `/auth/api/users` | 200 | 10 | ✅ |
| users.create | POST | `/auth/api/users` | 200 | 65 | ✅ |
| users.patch | PATCH | `/auth/api/users/e2e_user_my7oh83s` | 200 | 16 | ✅ |
| users.delete | DELETE | `/auth/api/users/e2e_user_my7oh83s` | 200 | 14 | ✅ |
| audit.logs | GET | `/api/audit/logs` | 200 | 13 | ✅ |
| audit.export | GET | `/api/audit/export` | 200 | 13 | ✅ |
| traces.list | GET | `/api/traces` | 200 | 13 | ✅ |
| traces.tree | GET | `/api/traces/tr_0addb4439b294484/tree` | 200 | 10 | ✅ |
| traces.detail | GET | `/api/traces/tr_0addb4439b294484` | 200 | 8 | ✅ |
| traces.export | GET | `/api/traces/export` | 200 | 8 | ✅ |
| storage.upload | POST | `/api/storage/objects` | 200 | 19 | ✅ |
| storage.list | GET | `/api/storage/objects` | 200 | 10 | ✅ |
| storage.download | GET | `/api/storage/objects/8b6b8334af3a4fdf87e07f9c88024e64-call-audit.txt` | 200 | 14 | ✅ |
| storage.presign | GET | `/api/storage/presign` | 200 | 22 | ✅ |
| storage.delete | DELETE | `/api/storage/objects/8b6b8334af3a4fdf87e07f9c88024e64-call-audit.txt` | 200 | 12 | ✅ |
| ops.status | GET | `/api/ops/status` | 200 | 121 | ✅ |
| ops.logs | GET | `/api/ops/logs/l4-app` | 200 | 16 | ✅ |
| ops.smoke | POST | `/api/ops/smoke` | 200 | 154045 | ✅ |
| l0.models | GET | `/api/l0/v1/models` | 200 | 9 | ✅ |
| l0.metrics | GET | `/api/l0/admin/metrics` | 200 | 6 | ✅ |
| l0.chat | POST | `/api/l0/v1/chat/completions` | 200 | 310 | ✅ |
| l1.keys.list | GET | `/api/l1/admin/keys` | 200 | 9 | ✅ |
| l1.keys.issue | POST | `/api/l1/admin/keys` | 201 | 10 | ✅ |
| l1.keys.patch | PATCH | `/api/l1/admin/keys/key_50797a35f98e` | 200 | 13 | ✅ |
| l1.keys.delete | DELETE | `/api/l1/admin/keys/key_50797a35f98e` | 200 | 13 | ✅ |
| l1.backends | GET | `/api/l1/admin/backends` | 200 | 8 | ✅ |
| l1.presets | GET | `/api/l1/admin/backend-presets` | 200 | 9 | ✅ |
| l1.routing.get | GET | `/api/l1/admin/routing` | 200 | 10 | ✅ |
| l1.routing.patch | PATCH | `/api/l1/admin/routing` | 200 | 8 | ✅ |
| l1.usage | GET | `/api/l1/admin/usage` | 200 | 11 | ✅ |
| l1.costs | GET | `/api/l1/admin/costs` | 200 | 11 | ✅ |
| l1.chat | POST | `/api/l1/v1/chat/completions` | 200 | 337 | ✅ |
| l2.mcp.list | GET | `/api/l2/admin/mcp/tools` | 200 | 18 | ✅ |
| l2.runs.list | GET | `/api/l2/v1/runs` | 200 | 19 | ✅ |
| l2.runs.start | POST | `/api/l2/v1/runs` | 200 | 497 | ✅ |
| l2.runs.get | GET | `/api/l2/v1/runs/run_d0458c3282ce4a94` | 200 | 12 | ✅ |
| l2.runs.cancel | POST | `/api/l2/v1/runs/run_d0458c3282ce4a94/cancel` | 200 | 12 | ✅ |
| l3.workflows.list | GET | `/api/l3/v1/workflows` | 200 | 17 | ✅ |
| l3.workflows.create | POST | `/api/l3/v1/workflows` | 200 | 15 | ✅ |
| l3.workflows.get | GET | `/api/l3/v1/workflows/wf_e2e_call_my7okkai` | 200 | 10 | ✅ |
| l3.workflows.start | POST | `/api/l3/v1/workflows/wf_e2e_call_my7okkai/runs` | 200 | 139 | ✅ |
| l3.runs.get | GET | `/api/l3/v1/runs/run_1a4f218ae3473389` | 200 | 16 | ✅ |
| l3.runs.timeline | GET | `/api/l3/v1/runs/run_1a4f218ae3473389/timeline` | 200 | 12 | ✅ |
| l3.runs.resume | POST | `/api/l3/v1/runs/run_1a4f218ae3473389/resume` | 200 | 10 | ✅ |
| l3.workflows.create.approval | POST | `/api/l3/v1/workflows` | 200 | 14 | ✅ |
| l3.approvalRun.start | POST | `/api/l3/v1/workflows/wf_e2e_ap_my7okkg4/runs` | 200 | 83 | ✅ |
| l3.approvals | POST | `/api/l3/v1/runs/run_5efb52007ac38a9c/approvals/gate` | 200 | 94 | ✅ |
| l3.approvalRun2.start | POST | `/api/l3/v1/workflows/wf_e2e_ap_my7okkg4/runs` | 200 | 73 | ✅ |
| l3.runs.cancel | POST | `/api/l3/v1/runs/run_8098dc998807a9c3/cancel` | 200 | 15 | ✅ |
| l3.runs.list | GET | `/api/l3/v1/runs` | 200 | 126 | ✅ |
| l3.schedules.create | POST | `/api/l3/v1/schedules` | 200 | 14 | ✅ |
| l3.schedules.activate | POST | `/api/l3/v1/schedules/sch_2897a58a52541041/activate` | 200 | 11 | ✅ |
| l3.schedules.pause | POST | `/api/l3/v1/schedules/sch_2897a58a52541041/pause` | 200 | 10 | ✅ |
| l3.schedules.fire | POST | `/api/l3/v1/schedules/sch_2897a58a52541041/fire` | 200 | 14 | ✅ |
| l3.schedules.list | GET | `/api/l3/v1/schedules` | 200 | 8 | ✅ |
| l4.system.info | GET | `/api/l4/v1/system/info` | 200 | 8 | ✅ |
| l4.spaces.list | GET | `/api/l4/v1/spaces` | 200 | 141 | ✅ |
| l4.spaces.create | POST | `/api/l4/v1/spaces` | 200 | 13 | ✅ |
| l4.documents.upload | POST | `/api/l4/v1/spaces/sp_63517c8e25b7/documents` | 200 | 156 | ✅ |
| l4.spaces.mount | POST | `/api/l4/v1/spaces/sp_63517c8e25b7/mount-directory` | 200 | 11640 | ✅ |
| l4.spaces.reindex | POST | `/api/l4/v1/spaces/sp_63517c8e25b7/reindex` | 200 | 11404 | ✅ |
| l4.spaces.search | POST | `/api/l4/v1/spaces/search` | 200 | 4231 | ✅ |
| l4.rag.query | POST | `/api/l4/v1/apps/rag/query` | 200 | 5246 | ✅ |
| l4.rag.threads.create | POST | `/api/l4/v1/apps/rag/threads` | 200 | 19 | ✅ |
| l4.rag.threads.list | GET | `/api/l4/v1/apps/rag/threads` | 200 | 15 | ✅ |
| l4.rag.threads.messages | GET | `/api/l4/v1/apps/rag/threads/th_96a3b31f853d/messages` | 200 | 14 | ✅ |
| l4.tasks.list | GET | `/api/l4/v1/tasks` | 200 | 21 | ✅ |
| l4.tasks.get | GET | `/api/l4/v1/tasks/task_dde8c9f38a8e` | 200 | 14 | ✅ |
| l4.tasks.steps | GET | `/api/l4/v1/tasks/task_dde8c9f38a8e/steps` | 200 | 20 | ✅ |
| l4.tasks.events | GET | `/api/l4/v1/tasks/task_dde8c9f38a8e/events/history` | 200 | 8 | ✅ |
| l4.tasks.cancel | POST | `/api/l4/v1/tasks/task_dde8c9f38a8e/cancel` | 400 | 15 | ✅ |
| l4.research.task | POST | `/api/l4/v1/apps/research/tasks` | 200 | 19390 | ✅ |
| l4.coding.task | POST | `/api/l4/v1/apps/coding/tasks` | 200 | 185418 | ✅ |
| l4.coding.patches | GET | `/api/l4/v1/apps/coding/tasks/task_2099e9bbf3eb/patches` | 200 | 33 | ✅ |
| l4.coding.file | GET | `/api/l4/v1/apps/coding/tasks/task_2099e9bbf3eb/files/main.py` | 404 | 11 | ✅ |
| l4.coding.review | POST | `/api/l4/v1/apps/coding/task_2099e9bbf3eb/review` | 409 | 20 | ✅ |
| l4.tasks.create | POST | `/api/l4/v1/tasks` | 200 | 8956 | ✅ |
| l4.spaces.delete | DELETE | `/api/l4/v1/spaces/sp_63517c8e25b7` | 200 | 18 | ✅ |
| l5.reports | GET | `/api/l5/reports` | 200 | 8 | ✅ |
| l5.reports.latest | GET | `/api/l5/reports/latest` | 200 | 9 | ✅ |
| l5.baseline | GET | `/api/l5/baseline` | 200 | 9 | ✅ |
| l5.baseline.diff | GET | `/api/l5/baseline/diff` | 200 | 9 | ✅ |
| l5.baseline.promote | POST | `/api/l5/baseline/promote` | 200 | 7 | ✅ |
| gateway.models | GET | `/v1/models` | 200 | 8 | ✅ |
| oidc.discovery | GET | `/.well-known/openid-configuration` | 200 | 9 | ✅ |
| oidc.userinfo | GET | `/userinfo` | 200 | 8 | ✅ |
| auth.logout | POST | `/auth/api/logout` | 200 | 9 | ✅ |
