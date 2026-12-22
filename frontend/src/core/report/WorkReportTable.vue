<template>
  <section class="report-table">
    <div class="totals">
      <span>{{ tt('报工记录数') }} <b>{{ format(summary.count) }}</b></span>
      <span>{{ tt('日期和产品分组数') }} <b>{{ format(summary.rows.length) }}</b></span>
      <span class="grand">{{ tt('当前筛选总数量') }} <b>{{ format(summary.total) }}</b></span>
    </div>
    <div class="scroll">
      <table :aria-label="tt('报工汇总')">
        <thead>
          <tr>
            <th scope="col">{{ tt('日期') }}</th>
            <th scope="col">{{ tt('产品编号') }}</th>
            <th scope="col">{{ tt('报工人') }}</th>
            <th scope="col" class="qty">{{ tt('报工数量') }}</th>
            <th scope="col" class="qty">{{ tt('总数量') }}</th>
          </tr>
        </thead>
        <tbody v-for="group in groups" :key="group.key">
          <tr v-for="(person, index) in group.people" :key="person.name">
            <td v-if="!index" class="date" :rowspan="group.people.length">{{ group.date || tt('未填写') }}</td>
            <th v-if="!index" scope="rowgroup" :rowspan="group.people.length">{{ group.product || tt('未填写') }}</th>
            <td>{{ person.name || tt('未填写') }}</td>
            <td class="qty">{{ format(person.qty) }}</td>
            <td v-if="!index" class="qty subtotal" :rowspan="group.people.length">{{ format(group.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'

const props = defineProps({
  summary: { type: Object, required: true },
  page: { type: Number, required: true },
  pageSize: { type: Number, required: true },
})
const groups = computed(() => {
  const start = (props.page - 1) * props.pageSize
  return props.summary.rows.slice(start, start + props.pageSize)
})
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format
</script>

<style scoped>
.report-table { color: var(--t-text-1); font-variant-numeric: tabular-nums; }
.totals {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px 24px;
  margin-bottom: 12px;
  color: var(--t-text-2);
  font-size: 13px;
}
.totals b { margin-left: 5px; color: var(--t-text-1); font-size: 15px; }
.grand { margin-left: auto; }
.grand b { color: var(--t-primary); font-size: 21px; }
.scroll { max-height: 60vh; overflow: auto; border: 1px solid var(--t-border); border-radius: 6px; }
table { width: 100%; min-width: 650px; border-spacing: 0; }
th, td {
  padding: 10px 15px;
  text-align: left;
  vertical-align: middle;
  overflow-wrap: anywhere;
  border-bottom: 1px solid var(--t-border-light);
}
thead th {
  position: sticky;
  top: 0;
  background: var(--t-content-bg);
  border-bottom-color: var(--t-border);
  font-weight: 600;
}
thead th:nth-child(2) { width: 25%; }
tbody:nth-of-type(even) { background: var(--el-fill-color-lighter, var(--t-content-bg)); }
tbody:hover { background: var(--t-hover-bg); }
tbody th { font-weight: 500; }
tbody tr + tr td { border-top: 1px dashed var(--t-border); }
tbody tr:not(:last-child) td:not([rowspan]) { border-bottom: 0; }
.date, td.qty { white-space: nowrap; }
.qty { text-align: right; }
.subtotal { color: var(--t-primary); font-weight: 600; border-left: 1px solid var(--t-border-light); }
@media (max-width: 700px) {
  .totals { gap: 6px 16px; }
  .grand { margin-left: 0; }
  th, td { padding: 9px; }
  table { min-width: 540px; }
}
</style>
