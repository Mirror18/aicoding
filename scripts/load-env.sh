#!/usr/bin/env bash
# 由其它脚本 source：加载仓库根 .env（仅填充尚未显式设置的环境变量；shell/env 覆盖 .env）
# 用法：ROOT=...; source "$ROOT/scripts/load-env.sh"
if [ -f "${ROOT:?}/.env" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|\#*) continue ;; esac
    line="${line#export }"
    case "$line" in *=*) ;; *) continue ;; esac
    key="${line%%=*}"
    val="${line#*=}"
    key="$(printf '%s' "$key" | tr -d '[:space:]')"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    # 去成对引号（简单 dotenv 语法）
    if [[ "$val" =~ ^".*"$ ]]; then val="${val:1:${#val}-2}"; fi
    if [[ "$val" =~ ^'.*'$ ]]; then val="${val:1:${#val}-2}"; fi
    if [ -z "${!key+x}" ]; then
      export "$key=$val"
    fi
  done < "${ROOT}/.env"
fi
