<script setup lang="ts">
const props = withDefaults(defineProps<{ name?: string; size?: number }>(), { name: "dot", size: 14 });
const paths: Record<string, string> = {
  dot: "M8 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z",
  zap: "M9.5 1.5 3.25 9h3.5L6 14.5 12.75 7h-3.5l.25-5.5Z",
  server: "M2 3h12v3H2V3Zm0 7h12v3H2v-3Zm2 1h1v1H4v-1Zm0-7h1v1H4V4Z",
  activity: "M1 8h3l2-5 3 10 2-5h4",
  database: "M8 2c3 0 5 .7 5 1.5S11 5 8 5 3 4.3 3 3.5 5 2 8 2Zm5 3.2C12 6 10 6.6 8 6.6S4 6 3 5.2v2.3C3 8.3 5 9 8 9s5-.7 5-1.5V5.2Zm0 3.8c0 .8-2 1.5-5 1.5s-5-.7-5-1.5V11c0 .8 2 1.5 5 1.5s5-.7 5-1.5V9Z",
  gear: "M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM6.5.5h3l.4 2 1.6.9 1.8-.9 1.5 2.6-1.5 1.2v1.9l1.5 1.2-1.5 2.6-1.8-.9-1.6.9-.4 2h-3l-.4-2-1.6-.9-1.8.9L2.2 10l1.5-1.2V6.9L2.2 5.7l1.5-2.6 1.8.9 1.6-.9.4-2Z",
  play: "M5 3.5v9l7-4.5-7-4.5Z",
  alert: "M8 1.5 15 14H1L8 1.5Zm-.75 4.5h1.5v4h-1.5V6Zm0 5h1.5v1.5h-1.5V11Z",
  check: "M13.5 4.5 6.5 11.5 2.5 7.5",
  x: "M4 4l8 8M12 4l-8 8",
  clock: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM8 4v4l2.5 1.5",
  layers: "M8 1.5 15 5 8 8.5 1 5l7-3.5ZM1 8l7 3.5L15 8M1 11l7 3.5L15 11",
  terminal: "M2 3h12v10H2V3Zm2 2 2.5 2.5L4 10m4 0h4",
  repo: "M3 2h9a1 1 0 0 1 1 1v11H4a1 1 0 0 1-1-1V2Zm3 2v3h5V4H6Zm-1 7h7",
  search: "M7 2a5 5 0 1 0 0 10A5 5 0 0 0 7 2Zm4 8 3 3",
  plus: "M8 2v12M2 8h12",
  refresh: "M13 8a5 5 0 1 1-1.5-3.6M13 2v3h-3",
  trash: "M3 4h10M6 4V2h4v2m-6 0 1 10h6l1-10",
  edit: "M11.5 2 14 4.5 6 12.5 3 13l.5-3 8-8Z",
  cpu: "M4 4h8v8H4V4Zm-2 2h2m8 0h2M2 10h2m8 0h2M6 2v2m4-2v2M6 12v2m4-2v2",
  shield: "M8 1.5 14 4v4c0 3.5-2.5 5.7-6 6.5C4.5 13.7 2 11.5 2 8V4l6-2.5Z",
  branch: "M4 2v9a3 3 0 0 0 3 3h2M4 6h5a3 3 0 0 0 3-3V2",
  tools: "M11 1a2 2 0 0 0-2 2v.5L6.5 6 4 3.5 2.5 5 5 7.5 2 10.5V13h2.5L7.5 10 10 12.5 11.5 11 9 8.5 11.5 6h.5a2 2 0 0 0 2-2V1h-3Z",
  apps: "M2 2h3v3H2V2Zm7 0h3v3H9V2Zm-7 7h3v3H2V9Zm7 0h3v3H9V9Z",
  "sign-out": "M2 2h6v2H2v8h6v2H2a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm7.5 3.5 3 2.5-3 2.5V9H5V7h4.5V5.5Z",
  "chevron-down": "M4 6l4 4 4-4",
  "chevron-up": "M4 10l4-4 4 4",
  "chevron-left": "M10 12l-4-4 4-4",
  "chevron-right": "M6 4l4 4-4 4",
  "comment-discussion": "M1.5 2.5A1 1 0 0 1 2.5 1.5h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7l-3 2.5V9.5H2.5a1 1 0 0 1-1-1v-6Z",
  code: "M5.5 3.5 1.5 7.5l4 4m5-8 4 4-4 4",
  "git-merge": "M5 3.5v9M5 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm0 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm6-6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm0 0c-1.5 0-3 1-4 2.5",
  graph: "M1.5 14.5h13M3 11l3-4 3 2 4-6",
  "sidebar-collapse": "M2 2h12v12H2V2Zm4 0v12",
  sparkles: "M8 1.5l1.5 3.5L13 6.5l-3.5 1.5L8 11.5l-1.5-3.5L3 6.5l3.5-1.5L8 1.5ZM12.5 11l.75 1.75L15 13.5l-1.75.75L12.5 16l-.75-1.75L10 13.5l1.75-.75L12.5 11Z",
  sun: "M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3ZM8 1v1m0 12v1M1 8h1m12 0h1M3 3l.8.8m8.4 8.4.8.8M13 3l-.8.8M3.8 12.2l-.8.8",
  moon: "M13.5 10.5A6 6 0 1 1 5.5 2.5a5 5 0 0 0 8 8Z",
  user: "M8 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM3 14c0-2.5 2.2-4 5-4s5 1.5 5 4",
  people: "M6 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM1 14c0-2.5 2.2-4 5-4s5 1.5 5 4H1Zm10.5-7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM12 10c2 .2 3.5 1.6 3.5 4h-3.2",
  "file-directory": "M1.5 3.5h4l1.5 2h7.5v8h-13v-10Z",
  download: "M8 2v8m0 0 3-3m-3 3-3-3M2 13h12",
  link: "M6 10 10 6m-5.5.5 2-2a2.5 2.5 0 0 1 3.5 3.5l-2 2a2.5 2.5 0 0 1-3.5-3.5Zm8-4 2-2",
};
</script>

<template>
  <svg
    :width="props.size"
    :height="props.size"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.4"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="inline-block shrink-0"
  >
    <path :d="paths[props.name] || paths.dot" />
  </svg>
</template>
