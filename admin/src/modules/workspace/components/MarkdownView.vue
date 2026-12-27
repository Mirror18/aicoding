<script setup lang="ts">
import { computed, ref } from "vue";
import { openCitation } from "../store";

const props = defineProps<{ text: string }>();

interface Block {
  type: "heading" | "code" | "list-item" | "quote" | "paragraph";
  value: string;
  level?: number;
}

interface Inline {
  type: "text" | "strong" | "code" | "citation";
  value: string;
  index?: number;
}

const copiedIdx = ref<number | null>(null);

function copyCode(text: string, idx: number) {
  navigator.clipboard.writeText(text).then(() => {
    copiedIdx.value = idx;
    setTimeout(() => {
      if (copiedIdx.value === idx) copiedIdx.value = null;
    }, 2000);
  });
}

const blocks = computed<Block[]>(() => {
  const source = props.text || "";
  const chunks = source.split(/```/);
  const result: Block[] = [];
  chunks.forEach((chunk, idx) => {
    if (idx % 2 === 1) {
      result.push({ type: "code", value: chunk.replace(/^\w+\n/, "").replace(/\n$/, "") });
      return;
    }
    for (const line of chunk.split("\n")) {
      const heading = /^(#{1,3})\s+(.*)$/.exec(line);
      if (heading) {
        result.push({
          type: "heading",
          level: heading[1].length,
          value: heading[2],
        });
      } else if (/^\s*[-*]\s+/.test(line)) {
        result.push({ type: "list-item", value: line.replace(/^\s*[-*]\s+/, "") });
      } else if (/^>\s?/.test(line)) {
        result.push({ type: "quote", value: line.replace(/^>\s?/, "") });
      } else if (line.trim()) {
        result.push({ type: "paragraph", value: line });
      }
    }
  });
  return result;
});

const inlinePattern = /(\*\*[^*]+\*\*|`[^`]+`|\[\d{1,3}\])/g;

function parseInline(line: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  const pattern = new RegExp(inlinePattern.source, "g");
  while ((match = pattern.exec(line)) !== null) {
    if (match.index > last) out.push({ type: "text", value: line.slice(last, match.index) });
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      out.push({ type: "strong", value: token.slice(2, -2) });
    } else if (token.startsWith("`") && token.endsWith("`")) {
      out.push({ type: "code", value: token.slice(1, -1) });
    } else {
      out.push({ type: "citation", value: token, index: Number(token.slice(1, -1)) });
    }
    last = match.index + token.length;
  }
  if (last < line.length) out.push({ type: "text", value: line.slice(last) });
  return out;
}
</script>

<template>
  <div class="space-y-3 text-sm leading-relaxed" :style="{ color: 'var(--text)' }">
    <template v-for="(block, bIdx) in blocks" :key="bIdx">
      <h3
        v-if="block.type === 'heading'"
        class="font-semibold tracking-tight"
        :class="[
          block.level === 1 ? 'text-lg mt-4 mb-2 text-blue-400' : 'text-base mt-3 mb-1 font-semibold'
        ]"
      >
        {{ block.value }}
      </h3>

      <div
        v-else-if="block.type === 'code'"
        class="relative my-2.5 overflow-hidden rounded-md border"
        :style="{ background: 'var(--bg)', borderColor: 'var(--border)' }"
      >
        <div class="flex items-center justify-between border-b px-3 py-1 text-xs" :style="{ borderColor: 'var(--border)', color: 'var(--muted)' }">
          <span class="font-mono">code</span>
          <button
            type="button"
            class="gh-btn gh-btn-ghost !py-0.5 !px-1.5 !text-[11px]"
            @click="copyCode(block.value, bIdx)"
          >
            {{ copiedIdx === bIdx ? "✓ 已复制" : "复制" }}
          </button>
        </div>
        <pre class="overflow-x-auto p-3 font-mono text-xs leading-normal" :style="{ color: 'var(--text)' }">{{ block.value }}</pre>
      </div>

      <p v-else-if="block.type === 'list-item'" class="my-1 flex items-start gap-2">
        <span class="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
        <span class="flex-1">
          <template v-for="(seg, idx) in parseInline(block.value)" :key="idx">
            <strong v-if="seg.type === 'strong'" class="font-semibold">{{ seg.value }}</strong>
            <code
              v-else-if="seg.type === 'code'"
              class="rounded px-1.5 py-0.5 font-mono text-xs"
              :style="{ background: 'var(--panel2)', color: 'var(--text)' }"
            >{{ seg.value }}</code>
            <button
              v-else-if="seg.type === 'citation'"
              type="button"
              class="mx-0.5 inline-flex items-center rounded px-1.5 py-0.2 text-[11px] font-semibold text-blue-400 border border-blue-500/30 hover:bg-blue-500/20 transition cursor-pointer"
              :title="`查看关联证据 ${seg.value}`"
              @click="openCitation(seg.index!)"
            >{{ seg.value }}</button>
            <span v-else>{{ seg.value }}</span>
          </template>
        </span>
      </p>

      <blockquote
        v-else-if="block.type === 'quote'"
        class="my-2 border-l-2 pl-3 italic"
        :style="{ borderColor: 'var(--accent)', color: 'var(--muted)' }"
      >
        <template v-for="(seg, idx) in parseInline(block.value)" :key="idx">
          <button
            v-if="seg.type === 'citation'"
            type="button"
            class="mx-0.5 inline-flex items-center rounded px-1.5 py-0.2 text-[11px] font-semibold text-blue-400 border border-blue-500/30 hover:bg-blue-500/20 transition cursor-pointer"
            @click="openCitation(seg.index!)"
          >{{ seg.value }}</button>
          <span v-else>{{ seg.value }}</span>
        </template>
      </blockquote>

      <p v-else class="my-1.5 whitespace-pre-wrap">
        <template v-for="(seg, idx) in parseInline(block.value)" :key="idx">
          <strong v-if="seg.type === 'strong'" class="font-semibold">{{ seg.value }}</strong>
          <code
            v-else-if="seg.type === 'code'"
            class="rounded px-1.5 py-0.5 font-mono text-xs"
            :style="{ background: 'var(--panel2)', color: 'var(--text)' }"
          >{{ seg.value }}</code>
          <button
            v-else-if="seg.type === 'citation'"
            type="button"
            class="mx-0.5 inline-flex items-center rounded px-1.5 py-0.2 text-[11px] font-semibold text-blue-400 border border-blue-500/30 hover:bg-blue-500/20 transition cursor-pointer"
            :title="`查看关联证据 ${seg.value}`"
            @click="openCitation(seg.index!)"
          >{{ seg.value }}</button>
          <span v-else>{{ seg.value }}</span>
        </template>
      </p>
    </template>
  </div>
</template>
