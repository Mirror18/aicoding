/** Workspace 领域层：纯 TS，聊天消息模型与 <think> 思考链解析。 */
export interface ChatMessageEntity {
  id: string;
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  showThinking?: boolean;
  ttftMs?: number;
  totalMs?: number;
  tokens?: number;
}

/** 纯算法：解析 SSE 正文Delta中内嵌的 <think> 标签，更新思考链与正文。 */
export function applyContentDelta(
  msg: ChatMessageEntity,
  rawStream: string,
  delta: string,
): void {
  void delta;
  if (rawStream.includes("<think>")) {
    const parts = rawStream.split("</think>");
    if (parts.length > 1) {
      msg.thinking = parts[0].replace("<think>", "").trim();
      msg.content = parts.slice(1).join("").trimStart();
    } else {
      msg.thinking = rawStream.replace("<think>", "").trim();
    }
  } else {
    msg.content = rawStream;
  }
}

/** 纯算法：构造 OpenAI 兼容的 messages 请求体。 */
export function buildChatMessages(
  history: ChatMessageEntity[],
  excludeId?: string,
  systemPrompt?: string,
): Array<{ role: string; content: string }> {
  const out: Array<{ role: string; content: string }> = [];
  if (systemPrompt?.trim()) out.push({ role: "system", content: systemPrompt.trim() });
  for (const item of history) {
    if (item.id === excludeId) continue;
    out.push({ role: item.role, content: item.content });
  }
  return out;
}
