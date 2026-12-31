<template>
  <section class="assembly-day" v-loading="loading">
    <div v-if="inherited" class="scope">
      <b>{{ tt('报工记录') }}</b> · {{ inherited }}
    </div>
    <div class="daily-filters">
      <div class="date-controls">
        <div class="modes">
          <button type="button" :aria-pressed="single" @click="setMode(true)">{{ tt('单日') }}</button>
          <button type="button" :aria-pressed="!single" @click="setMode(false)">{{ tt('日期范围') }}</button>
        </div>
        <el-select v-if="single" v-model="selectedDate" :aria-label="tt('单据日期')" size="small" filterable
                   :placeholder="tt('单据日期')">
          <el-option v-for="date in options.dates" :key="date" :value="date" :label="date" />
        </el-select>
        <DateRangeQuery v-else v-model="criteria.range" clearable width="100%" />
      </div>
      <div v-for="key in ['生产线', '工序']" :key="key" :data-field="key">
        <span>{{ tt(key) }}</span>
        <el-select v-model="criteria[key]" multiple filterable clearable collapse-tags collapse-tags-tooltip
          size="small" :aria-label="tt(key)" :placeholder="tt('全部')">
          <el-option v-for="value in options[key]" :key="value" :value="value" :label="value || tt('未填写')" />
        </el-select>
      </div>
      <div v-for="key in textFilters" :key="key" :data-field="key">
        <span>{{ tt(key) }}</span>
        <el-input v-model="criteria[key]" size="small" clearable :aria-label="tt(key)"
          :placeholder="tt('输入搜索')" @keyup.enter="refresh" />
      </div>
      <div class="actions">
        <el-button size="small" :disabled="loading" @click="reset">{{ tt('清空条件') }}</el-button>
        <el-button size="small" :disabled="loading" @click="refresh">{{ tt('刷新') }}</el-button>
        <el-button size="small" type="primary" :disabled="!view.count || failed || loading"
          :loading="exporting" @click="download">{{ tt('导出 Excel') }}</el-button>
      </div>
    </div>
    <div class="daily-layout">
      <div>
        <span>{{ tt('排列方式') }}</span>
        <el-radio-group v-model="layout.order" size="small" :aria-label="tt('排列方式')">
          <el-radio-button v-for="(label, key) in orders" :key="key" :value="key">{{ label }}</el-radio-button>
        </el-radio-group>
      </div>
      <div>
        <span>{{ tt('汇总方式') }}</span>
        <el-radio-group v-model="layout.byProduct" size="small" :aria-label="tt('汇总方式')">
          <el-radio-button :value="false">{{ tt('逐笔明细') }}</el-radio-button>
          <el-radio-button :value="true">{{ tt('按产品编码汇总') }}</el-radio-button>
        </el-radio-group>
      </div>
      <span v-if="view.byProduct" class="scope-text">{{ view.scopeText }}
        <template v-if="!loading && !failed"> · {{ tt('汇总行数') }} <b>{{ view.summaryCount }}</b></template>
      </span>
    </div>
    <div v-if="failed" role="alert">
      {{ tt('报工汇总查询失败，请重试') }}
      <el-button link type="primary" @click="refresh">{{ tt('重试') }}</el-button>
    </div>
    <template v-else-if="!loading">
      <div class="daily-bar">
        <span>{{ tt('统计日期') }} <b>{{ view.dateText }}</b></span>
        <span>{{ tt('当前工厂') }} <b>{{ view.factory }}</b></span>
        <span>{{ tt('导出时间') }} <b>{{ exportedAt || tt('尚未导出') }}</b></span>
        <span class="count">{{ tt('记录数') }} <b>{{ view.count }}</b></span>
        <span class="grand">{{ tt('报工数量') }} <b>{{ format(view.total) }}</b></span>
      </div>
      <div v-if="view.count" class="scroll" ref="scroll">
        <table :aria-label="view.title" :class="{ 'product-table': view.byProduct }">
          <thead><tr>
            <th v-for="(field, i) in view.fields" :key="i" scope="col">{{ field }}</th>
          </tr></thead>
          <tbody v-for="(entry, index) in view.entries" :key="entry.kind + (entry.id ?? index)">
            <tr :class="entry.kind" @click="entry.kind === 'product' && toggle(entry)">
              <template v-if="entry.values">
                <td v-for="(value, i) in entry.values" :key="i">
                  <button v-if="entry.kind === 'product' && i === view.fields.length - 2"
                          type="button" class="workers" :aria-expanded="expanded === entry" @click.stop="toggle(entry)">
                    {{ expanded === entry ? tt('收起明细') : tt('员工报工') }} ({{ value }}) {{ expanded === entry ? '▴' : '▾' }}
                  </button>
                  <template v-else>{{ i === view.fields.length - 1 ? format(value) : value }}</template>
                </td>
              </template>
              <template v-else>
                <th :colspan="view.fields.length - 3" scope="row">{{ entry.label }}</th>
                <td>{{ tt('记录数') }}</td>
                <td>{{ entry.count }}</td>
                <td>{{ format(entry.total) }}</td>
              </template>
            </tr>
            <tr v-if="expanded === entry">
              <td class="breakdown" :colspan="view.fields.length">
                <table :aria-label="tt('员工报工')">
                  <thead><tr><th v-for="field in workerFields" :key="field" scope="col">{{ tt(field) }}</th></tr></thead>
                  <tbody>
                    <tr v-for="row in entry.rows" :key="row.id">
                      <td v-for="field in workerFields" :key="field">
                        {{ field === '报工数量' ? format(row[field]) : row[field] || tt('未填写') }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <el-empty v-else :image-size="75" :description="tt('当前筛选范围内没有已完工的报工')" />
      <p>{{ view.note }}</p>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import { useAppContext, usePanelRuntime } from '@core/panel-runtime'
import DateRangeQuery from '@core/ui/DateRangeQuery.vue'
import {
  assemblyOptions, assemblyReport, clearDailyScope, dailyView, emptyCriteria, inheritedConditions,
  loadAssemblyRows, textFilters,
} from './assemblyDaily.js'
import { dailyExcel } from './assemblyDailyExcel.js'
import { orderChoices } from './assemblyDailyLayout.js'

const props = defineProps({ query: { type: Object, required: true }, filters: { type: Object, required: true } })
const engine = usePanelRuntime()
const { user } = useAppContext()
const scope = shallowRef(JSON.parse(JSON.stringify({ params: props.query, filters: props.filters })))
const inherited = computed(() => inheritedConditions(scope.value.params, scope.value.filters, tt))
const rows = shallowRef([])
const loading = ref(false)
const failed = ref(false)
const exporting = ref(false)
const exportedAt = ref('')
const scroll = ref(null)
const single = ref(true)
const criteria = reactive(emptyCriteria())
const layout = reactive({ order: 'date', byProduct: true })
const orders = computed(() => orderChoices(tt))
const options = computed(() => assemblyOptions(rows.value))
const selectedDate = computed({
  get: () => criteria.range[0],
  set: day => { criteria.range = day ? [day, day] : [] },
})
const report = computed(() => assemblyReport(rows.value, criteria))
const view = computed(() => dailyView(report.value, criteria, inherited.value,
  user.factoryName || user.userInfo?.factory || tt('未填写'), tt, layout))
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format
const workerFields = ['报工人', '单据日期', '工序', '工单号', '报工数量']
const expanded = shallowRef(null)
function toggle(entry) {
  expanded.value = expanded.value === entry ? null : entry
}
watch(view, () => {
  expanded.value = null
  exportedAt.value = ''
  if (scroll.value) scroll.value.scrollTop = scroll.value.scrollLeft = 0
})
function setMode(day) {
  if (single.value === day) return
  single.value = day
  if (day) selectedDate.value = report.value.days[0]?.date || options.value.dates[0]
}

let request = 0
async function refresh() {
  const id = ++request
  loading.value = true
  failed.value = false
  try {
    const { params, filters } = scope.value
    const result = await loadAssemblyRows(p => engine.queryFormDataList(p), params, filters, () => request !== id)
    if (id !== request) return
    rows.value = result
    if (single.value && !selectedDate.value) selectedDate.value = options.value.dates[0]
  } catch (error) {
    if (id === request) {
      failed.value = true
      console.warn('[WO_REPORT_LIST] assembly', error)
    }
  } finally {
    if (id === request) loading.value = false
  }
}
function reset() {
  scope.value = { params: clearDailyScope(scope.value.params), filters: {} }
  Object.assign(criteria, emptyCriteria())
  single.value = false
  refresh()
}
onMounted(refresh)
onBeforeUnmount(() => { request++ })

async function download() {
  const snapshot = view.value
  const now = new Date()
  const timestamp = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ')
  exporting.value = true
  try {
    const { bytes, filename } = await dailyExcel(snapshot, timestamp, tt)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    link.download = filename
    try { link.click() } finally { setTimeout(() => URL.revokeObjectURL(link.href), 30000) }
    if (snapshot === view.value) exportedAt.value = timestamp
  } catch (error) {
    console.warn('[WO_REPORT_LIST] export', error)
    ElMessage.error(tt('报工汇总导出失败，请重试或缩小日期范围'))
  } finally {
    exporting.value = false
  }
}
</script>

<style scoped>
.assembly-day { min-height: 140px; font-variant-numeric: tabular-nums; color: var(--t-text-1); font-size: 13px; }
.scope, p { color: var(--t-text-2); font-size: 12px; overflow-wrap: anywhere; }
.scope { margin-bottom: 10px; }
.daily-filters { display: grid; grid-template-columns: 1.25fr 1fr 1fr 1.1fr; gap: 12px 20px; align-items: end; }
.daily-filters span { display: block; margin-bottom: 5px; }
.modes { display: flex; gap: 12px; margin-bottom: 4px; }
.modes button { background: none; border: none; padding: 0; color: var(--t-text-2); cursor: pointer; font: inherit; }
.modes button[aria-pressed="true"] { color: var(--t-primary); font-weight: 600; border-bottom: 2px solid currentColor; }
.actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 6px; }
.actions .el-button { margin: 0; }
.daily-layout, .daily-layout > div { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.daily-layout { margin-top: 13px; column-gap: 24px; }
.scope-text { font-size: 12px; color: var(--t-text-2); }
.daily-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 22px; border-top: 1px solid var(--t-border); padding-top: 10px; margin: 14px 0 10px; }
.daily-bar b { margin-left: 4px; }
.count { margin-left: auto; }
.grand b { color: var(--t-primary); font-size: 20px; }
p { margin: 10px 0 0; }
[role=alert] { text-align: center; margin: 28px 0; }
.scroll { max-height: 49vh; overflow: auto; border: 1px solid var(--t-border); border-radius: 5px; }
table { width: 100%; min-width: 910px; border-spacing: 0; }
th, td { padding: 9px; text-align: left; border-bottom: 1px solid var(--t-border-light); }
thead th { position: sticky; top: 0; background: var(--t-content-bg); }
td:not(:nth-child(5), :nth-child(6)), th:last-child { white-space: nowrap; }
.detail td:nth-child(5), .detail td:nth-child(6) { min-width: 125px; overflow-wrap: anywhere; }
td:last-child, th:last-child { text-align: right; }
.product-table { min-width: 800px; }
.product-table .product td { white-space: normal; overflow-wrap: anywhere; }
.product-table .product td:nth-last-child(-n+2) { white-space: nowrap; }
.product { cursor: pointer; }
.workers { border: 0; background: transparent; color: var(--t-primary); font: inherit; font-weight: 600; cursor: pointer; }
.product-table .breakdown { padding: 0 12px 10px; background: var(--el-fill-color-light); }
.breakdown table { min-width: 0; font-size: 12px; background: var(--t-content-bg); }
.breakdown th { position: static; color: var(--t-text-2); }
.breakdown td { white-space: normal; overflow-wrap: anywhere; }
.breakdown td:first-child { font-weight: 600; }
.breakdown td:last-child { white-space: nowrap; }
.product-table > thead th:nth-last-child(2), .product td:nth-last-child(2) { text-align: right; }
.detail:hover, .product:hover { background: var(--t-hover-bg); }
.line, .code, .day, .range { font-weight: 600; }
.line, .code { background: var(--el-color-primary-light-9); color: var(--t-primary); }
.day { background: var(--el-fill-color); }
.range { background: var(--t-primary); color: white; }
@media (max-width: 1080px) { .daily-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 620px) { .daily-filters { grid-template-columns: 100%; } .count { margin-left: 0; } }
</style>
