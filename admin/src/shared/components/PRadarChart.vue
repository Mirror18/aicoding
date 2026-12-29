<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  axes: { label: string; value: number }[];
  color?: string;
}>();

const size = 260;
const cx = size / 2;
const cy = size / 2;
const radius = 88;
const color = computed(() => props.color || "var(--accent)");

function point(index: number, ratio: number) {
  const n = Math.max(props.axes.length, 1);
  const angle = (Math.PI * 2 * index) / n - Math.PI / 2;
  return [cx + Math.cos(angle) * radius * ratio, cy + Math.sin(angle) * radius * ratio];
}
const polygon = computed(() =>
  props.axes
    .map((a, i) => point(i, Math.max(0, Math.min(1, a.value || 0))).map((v) => v.toFixed(1)).join(","))
    .join(" "),
);
const gridRings = [0.25, 0.5, 0.75, 1];
const ringPolygons = computed(() =>
  gridRings.map((ratio) =>
    props.axes
      .map((_, i) => point(i, ratio).map((v) => v.toFixed(1)).join(","))
      .join(" "),
  ),
);
const labels = computed(() =>
  props.axes.map((a, i) => {
    const [x, y] = point(i, 1.18);
    return { x, y, label: a.label, value: a.value };
  }),
);
</script>

<template>
  <svg
    :viewBox="`0 0 ${size} ${size}`"
    class="mx-auto h-64 w-64"
    role="img"
    :aria-label="`雷达图：${axes.map((a) => `${a.label} ${Math.round(a.value * 100)}%`).join('，')}`"
  >
    <title>能力雷达图</title>
    <polygon
      v-for="(ring, i) in ringPolygons"
      :key="i"
      :points="ring"
      fill="none"
      stroke="var(--border)"
      stroke-width="1"
    />
    <line
      v-for="(a, i) in axes"
      :key="`axis-${i}`"
      :x1="cx"
      :y1="cy"
      :x2="point(i, 1)[0]"
      :y2="point(i, 1)[1]"
      stroke="var(--border-soft)"
      stroke-width="1"
    />
    <polygon :points="polygon" :fill="color" fill-opacity="0.22" :stroke="color" stroke-width="2" />
    <template v-for="(l, i) in labels" :key="`l-${i}`">
      <text
        :x="l.x"
        :y="l.y"
        text-anchor="middle"
        dominant-baseline="middle"
        font-size="9"
        fill="var(--muted)"
      >
        {{ l.label }} {{ Math.round(l.value * 100) }}%
      </text>
    </template>
  </svg>
</template>
