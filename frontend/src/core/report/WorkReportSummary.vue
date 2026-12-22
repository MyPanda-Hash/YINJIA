<template>
  <el-dialog v-model="visible" :title="tt('报工汇总')" width="min(1080px, 94vw)"
    top="5vh" append-to-body destroy-on-close @close="cancel">
    <div class="work-summary" v-loading="loading">
      <div v-if="failed" role="alert">
        {{ tt('汇总未完成，请重试') }}
        <el-button link type="primary" @click="open">{{ tt('重试') }}</el-button>
      </div>
      <WorkReportChart v-else-if="summary?.count" :summary="summary" />
      <el-empty v-else-if="summary" :description="tt('暂无数据')" />
    </div>
  </el-dialog>
</template>

<script setup>
import { onDeactivated, onUnmounted, ref, shallowRef } from 'vue'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
import { loadWorkSummary } from './workReportSummary.js'
import WorkReportChart from './WorkReportChart.vue'

const props = defineProps({ query: Object, filters: Object })
const engine = usePanelRuntime()
const visible = ref(false)
const loading = ref(false)
const failed = ref(false)
const summary = shallowRef(null)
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
</style>
