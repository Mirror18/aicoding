<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{
    values: number[];
    color?: string;
    height?: number;
    min?: number | null;
    max?: number | null;
    unit?: string;
  }>(),
  { color: "var(--accent)", height: 64, min: null, max: null, unit: "" },
);

const W = 320;
const H = computed(() => props.height);
const points = computed(() => {
  const vals = props.values.length ? props.values : [0];
  const lo = props.min ?? Math.min(...vals, 0);
  const hi = props.max ?? Math.max(...vals, 1);
  const span = hi - lo || 1;
  if (vals.length === 1) {
    const y = H.value - ((vals[0] - lo) / span) * (H.value - 8) - 4;
    return `0,${y} ${W},${y}`;
  }
  return vals
    .map((v, i) => {
      const x = (i / (vals.length - 1)) * W;
      const y = H.value - ((v - lo) / span) * (H.value - 8) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
});
const last = computed(() => (props.values.length ? props.values[props.values.length - 1] : null));
</script>

<template>
  <div>
    <div class="mb-1 flex items-baseline justify-between text-xs">
      <span class="gh-muted"><slot name="label" /></span>
      <span class="gh-mono" style="color: var(--text)">
        {{ last === null ? "—" : `${last.toFixed(2)}${unit}` }}
      </span>
    </div>
    <svg
      :viewBox="`0 0 ${W} ${H}`"
      preserveAspectRatio="none"
      class="h-16 w-full overflow-visible"
      role="img"
      :aria-label="`趋势图，最新值 ${last === null ? '无数据' : last.toFixed(2) + unit}`"
    >
      <title>趋势图</title>
      <polyline
        :points="points"
        fill="none"
        :stroke="color"
        stroke-width="1.8"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
    </svg>
  </div>
</template>
