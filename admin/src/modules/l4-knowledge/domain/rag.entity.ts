/** L4 RAG 调试域纯函数：关键词高亮切分、得分色调、答案规范化。 */
export function highlightTerms(content: string, q: string): Array<{ text: string; hit: boolean }> {
  const terms = Array.from(
    new Set(
      q
        .split(/[\s,，。；;!?！？、/|()（）[\]{}"']+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0),
    ),
  ).sort((a, b) => b.length - a.length);
  if (!terms.length) return [{ text: content, hit: false }];
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "gi");
  const out: Array<{ text: string; hit: boolean }> = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    if (m.index > last) out.push({ text: content.slice(last, m.index), hit: false });
    out.push({ text: m[0], hit: true });
    last = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex += 1;
  }
  if (last < content.length) out.push({ text: content.slice(last), hit: false });
  return out;
}

export function scoreTone(score: number): "success" | "info" | "neutral" {
  if (score >= 0.7) return "success";
  if (score >= 0.4) return "info";
  return "neutral";
}

export function renderAnswer(result: any): string {
  const ans = result?.answer;
  if (ans === null || ans === undefined) return "";
  if (typeof ans === "string") return ans;
  try {
    return JSON.stringify(ans, null, 2);
  } catch {
    return String(ans);
  }
}
