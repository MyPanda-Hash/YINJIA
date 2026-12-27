<template>
  <el-dialog v-model="visible" :title="daily ? tt('组装日报表') : tt('报工汇总')"
    :width="daily ? 'min(1540px, 96vw)' : 'min(960px, 94vw)'"
    :top="daily ? '3vh' : '6vh'" append-to-body destroy-on-close @close="cancel">
    <div class="work-summary" v-loading="loading">
      <AssemblyDailyTable v-if="daily && visible" :query="query" :filters="filters" />
      <div v-else-if="failed" role="alert">
        {{ tt('汇总未完成，请重试') }}
        <el-button link type="primary" @click="open(daily)">{{ tt('重试') }}</el-button>
      </div>
      <template v-else-if="summary?.count">
        <WorkReportTable :key="page" :summary="summary" :page="page" :page-size="pageSize" />
        <el-pagination v-model:current-page="page" :total="summary.rows.length" :page-size="pageSize"
          :pager-count="5" hide-on-single-page layout="prev, pager, next" />
      </template>
      <el-empty v-else-if="summary" :description="tt('暂无数据')" />
    </div>
  </el-dialog>
</template>

<script setup>
import { onDeactivated, onUnmounted, ref, shallowRef } from 'vue'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
import { loadWorkSummary } from './workReportSummary.js'
import WorkReportTable from './WorkReportTable.vue'
import AssemblyDailyTable from './AssemblyDailyTable.vue'

const props = defineProps({ query: Object, filters: Object })
const engine = usePanelRuntime()
const visible = ref(false)
const daily = ref(false)
const loading = ref(false)
const failed = ref(false)
const summary = shallowRef(null)
const page = ref(1)
const pageSize = 20 // 按日期和产品分组分页，同组人员始终在同一页。
let request = 0
function cancel() {
  request++
  visible.value = false
}
onDeactivated(cancel)
onUnmounted(cancel)

async function open(assembly = false) {
  const id = ++request
  daily.value = assembly
  visible.value = true
  loading.value = !assembly
  failed.value = false
  summary.value = null
  page.value = 1
  if (assembly) return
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
.el-pagination { margin-top: 12px; justify-content: flex-end; overflow-x: auto; }
</style>
