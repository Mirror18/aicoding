<script setup lang="ts">
import PFormField from "@/shared/primer/PFormField.vue";
import { useAuditLogs } from "../composables/useAuditLogs";

const { filters, loading, search, reset, exportLogs } = useAuditLogs();
</script>

<template>
  <PCard title="过滤条件">
    <div class="grid gap-3 md:grid-cols-4 md:items-end">
      <PFormField label="操作者">
        <input v-model="filters.actor" class="gh-input gh-mono" placeholder="actor_id" @keydown.enter="search()" />
      </PFormField>
      <PFormField label="动作">
        <input v-model="filters.action" class="gh-input gh-mono" placeholder="如 login / user.create" @keydown.enter="search()" />
      </PFormField>
      <PFormField label="结果">
        <select v-model="filters.result" class="gh-select" @change="search()">
          <option value="">全部</option>
          <option value="success">success</option>
          <option value="failure">failure</option>
        </select>
      </PFormField>
      <PFormField label="租户">
        <input v-model="filters.tenant" class="gh-input gh-mono" placeholder="default" @keydown.enter="search()" />
      </PFormField>
      <PFormField label="开始时间">
        <input v-model="filters.from" type="datetime-local" class="gh-input" @change="search()" />
      </PFormField>
      <PFormField label="结束时间">
        <input v-model="filters.to" type="datetime-local" class="gh-input" @change="search()" />
      </PFormField>
      <PFormField label="每页条数">
        <select v-model.number="filters.limit" class="gh-select" @change="search()">
          <option :value="50">50</option>
          <option :value="100">100</option>
          <option :value="500">500</option>
        </select>
      </PFormField>
      <div class="flex flex-wrap gap-2">
        <PButton size="sm" variant="primary" :disabled="loading" @click="search()">查询</PButton>
        <PButton size="sm" @click="reset">重置</PButton>
        <PButton size="sm" variant="ghost" @click="exportLogs">导出 JSONL</PButton>
      </div>
    </div>
  </PCard>
</template>
