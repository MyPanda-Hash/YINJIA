<template>
  <details v-if="items?.length" class="weigh-history" @click.stop>
    <summary>{{ tt('称量明细') }} ({{ items.length }})</summary>
    <div v-for="item in items" :key="item.称量id">
      <strong>{{ format ? format(item.称量重量) : Number(item.称量重量) }} {{ unit }}</strong>
      <small v-if="item.原有汇总">{{ tt('历史汇总') }}</small>
      <span>{{ item.物料批次 }} {{ item.称量人 }} {{ item.称量时间 }}</span>
    </div>
  </details>
</template>

<script setup>
import { tt } from '@/i18n'
defineProps({ items: Array, unit: String, format: Function })
</script>

<style scoped>
.weigh-history { margin-top: 6px; font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
summary { color: var(--el-color-primary); cursor: pointer; }
.weigh-history div { padding: 4px 0; border-bottom: 1px solid var(--el-border-color-lighter); }
.weigh-history span { display: block; color: var(--el-text-color-secondary); font-size: 12px; }
small { margin-left: 6px; }
</style>
