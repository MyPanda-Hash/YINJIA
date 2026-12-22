<template>
  <el-dialog v-model="visible" :title="tt('报工汇总')" width="min(900px, 94vw)"
    top="8vh" append-to-body destroy-on-close @close="cancel">
    <div class="work-summary" v-loading="loading">
      <div v-if="failed" role="alert">
        {{ tt('汇总未完成，请重试') }}
        <el-button link type="primary" @click="open">{{ tt('重试') }}</el-button>
      </div>
      <template v-else-if="summary">
        <div class="overview">
          <span>{{ tt('按单据日期和产品编号汇总全部查询结果') }}</span>
          <span>{{ tt('共') }} {{ summary.count }} {{ tt('条') }}</span>
          <strong>{{ tt('合计') }} {{ format(summary.total) }}</strong>
        </div>
        <div class="scroll" ref="scroll">
          <table>
            <thead>
              <tr>
                <th>{{ tt('日期') }}</th>
                <th>{{ tt('产品编号') }}</th>
                <th>{{ tt('报工人') }}</th>
                <th class="number">{{ tt('报工数量') }}</th>
                <th class="number">{{ tt('总数量') }}</th>
              </tr>
            </thead>
            <tbody v-for="group in pageRows" :key="group.key">
              <tr v-for="(person, i) in group.people" :key="person.name">
                <td v-if="!i" :rowspan="group.people.length">{{ group.date || tt('未填写') }}</td>
                <td v-if="!i" :rowspan="group.people.length">{{ group.product || tt('未填写') }}</td>
                <td>{{ person.name || tt('未填写') }}</td>
                <td class="number">{{ format(person.qty) }}</td>
                <td v-if="!i" :rowspan="group.people.length" class="number total">{{ format(group.total) }}</td>
              </tr>
            </tbody>
          </table>
          <el-empty v-if="!summary.count" :description="tt('暂无数据')" />
        </div>
        <el-pagination v-model:current-page="page" :total="summary.rows.length" :page-size="size"
          hide-on-single-page layout="prev, pager, next" @current-change="scroll?.scrollTo(0, 0)" />
      </template>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed, onDeactivated, onUnmounted, ref, shallowRef } from 'vue'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
import { loadWorkSummary } from './workReportSummary.js'

const props = defineProps({ query: Object, filters: Object })
const engine = usePanelRuntime()
const visible = ref(false)
const loading = ref(false)
const failed = ref(false)
const summary = shallowRef(null)
const scroll = ref(null)
const page = ref(1)
const size = 20
const pageRows = computed(() => summary.value.rows.slice((page.value - 1) * size, page.value * size))
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format
let request = 0
function cancel() {
  request++
  visible.value = false
}
onDeactivated(cancel)
onUnmounted(cancel)

async function open() {
  const id = ++request
  visible.value = loading.value = true
  failed.value = false
  summary.value = null
  page.value = 1
  try {
    const result = await loadWorkSummary(p => engine.queryFormDataList(p), props.query,
      JSON.parse(JSON.stringify(props.filters)), () => id !== request)
    if (id === request) summary.value = result
  } catch (error) {
    if (id === request) {
      failed.value = true
      console.warn('[WO_REPORT_LIST]', error)
    }
  } finally {
    if (id === request) loading.value = false
  }
}
defineExpose({ open })
</script>

<style scoped>
.work-summary { min-height: 120px; font-size: 14px; }
.overview { display: flex; flex-wrap: wrap; gap: 8px 20px; align-items: baseline; margin-bottom: 14px; }
.overview span:first-child { margin-right: auto; color: var(--el-text-color-secondary); }
.overview strong, .total { color: var(--el-color-primary); font-weight: 600; }
.scroll { max-height: 58vh; overflow: auto; border: 1px solid var(--el-border-color-lighter); }
table { width: 100%; border-spacing: 0; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 9px 14px; border-bottom: 1px solid var(--el-border-color-lighter); }
th { position: sticky; top: 0; background: var(--el-fill-color); }
tbody:nth-child(odd) { background: var(--el-fill-color-lighter); }
.number { text-align: right; }
.el-pagination { margin-top: 12px; justify-content: flex-end; }
</style>
