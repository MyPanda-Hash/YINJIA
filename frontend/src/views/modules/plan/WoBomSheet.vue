<template>
  <div class="wbs-page">
    <section class="wbs-card">
      <form class="wbs-row" @submit.prevent="reload()">
        <strong>{{ tt('工单物料表') }}</strong>
        <el-input v-model="keyword" class="wbs-kw" autofocus clearable
                  :placeholder="canBrowse ? tt('工单号、批次或产品') : tt('工单号(如 GD-2026-10-0229)')" @input="reset" />
        <el-button type="primary" native-type="submit" :loading="loading">{{ tt(canBrowse ? '按完整工单号查询' : '查询') }}</el-button>
        <el-button v-if="canBrowse" @click="loadOrders">{{ tt('刷新') }}</el-button>
        <el-button v-if="canExportScheduled(user)" type="success" plain :disabled="!checked.length"
                   :loading="exporting" @click="exportOrders">{{ tt('导出所选工单') }} Excel ({{ checked.length }})</el-button>
        <span v-if="browsing" class="wbs-count">{{ tt('已排产工单行') }} {{ visible.length }} · {{ tt('展开工单查看物料及现存量') }}</span>
        <el-tag v-if="browsing && selectedLines.length" class="wbs-lines" closable @close="setLineFilter([])">
          {{ tt('生产线') }} · {{ selectedLines.map(lineLabel).join(' / ') }}
        </el-tag>
      </form>
      <div v-if="browsing && isFiltering(route.query)" class="wbs-row wbs-filters">
        <el-tag v-if="filters.关键字">{{ tt('关键词') }} · {{ filters.关键字 }}</el-tag>
        <el-tag v-if="filters.生产线">{{ tt('生产线') }} · {{ filters.生产线 }}</el-tag>
        <el-tag v-if="filters.生产状态">{{ tt('生产状态') }} · {{ tt(filters.生产状态) }}</el-tag>
        <el-button link type="primary" @click="$router.replace({ path: route.path })">{{ tt('清空筛选') }}</el-button>
      </div>
      <div v-if="error" class="wbs-msg wbs-msg-err">{{ error }}</div>
      <p v-else-if="!browsing && lines.length > 1 && !expanded.length">{{ tt('点击工单行查看物料表') }}</p>
      <el-table
        v-if="browsing || lines.length"
        v-loading="browsing && pending"
        :data="visible"
        ref="table"
        max-height="70vh"
        border
        :key="browsing"
        size="small"
        class="wbs-table"
        :expand-row-keys="expanded"
        @expand-change="(_, rows) => expanded = rows.map(r => r.行id)"
        @selection-change="rows => checked = rows"
        @filter-change="setLineFilter($event.生产线)"
        row-key="行id"
        @row-click="pickLine"
      >
        <el-table-column v-if="canExportScheduled(user)" type="selection" :selectable="row => !!row.明细" width="40" />
        <el-table-column type="expand" width="40">
          <template #default="{ row }">
            <OrderBomDetails v-if="row.明细" :row="row" />
            <WoBomPreview v-else :row="row" />
          </template>
        </el-table-column>
        <el-table-column prop="工单号" :label="tt('工单号')" min-width="130" />
        <el-table-column prop="工单行号" :label="tt('行号')" width="52" align="center" />
        <el-table-column prop="产品编码" :label="tt('产品编码')" min-width="96" />
        <el-table-column prop="产品名称" :label="tt('产品名称')" min-width="140" show-overflow-tooltip />
        <el-table-column v-if="!browsing" prop="产品规格" :label="tt('产品规格')" min-width="120" show-overflow-tooltip />
        <template v-if="browsing">
          <el-table-column prop="批次号" :label="tt('批次号')" min-width="94" show-overflow-tooltip />
          <el-table-column prop="生产车间" :label="tt('生产车间')" min-width="94" show-overflow-tooltip />
          <el-table-column prop="生产线" column-key="生产线" :label="tt('生产线')" min-width="132" show-overflow-tooltip
                           :filters="lineOptions" :filtered-value="selectedLines">
            <template #filter-icon><Filter /></template>
          </el-table-column>
          <el-table-column prop="预开工日" :label="tt('预开工日')" min-width="94" show-overflow-tooltip />
        </template>
        <el-table-column :label="tt('排产数量')" width="100" align="right">
          <template #default="{ row }">{{ row.排产数量 }}</template>
        </el-table-column>
      </el-table>
    </section>
  </div>
</template>

<script setup>
import { computed, ref, shallowRef } from 'vue'
import { watchTabTarget } from '@core/panel/watchTabTarget'
import { useRoute } from 'vue-router'
import { Filter } from '@element-plus/icons-vue'
import { useUserStore } from '@/stores/user'
import {
  canQueryScheduled, canExportScheduled, scheduledOrders, scheduledFilters, filterBomOrders, scheduledWorkbook,
} from '@/business/scheduledBom'
import { isFiltering } from '@/business/scheduleFilter'
import OrderBomDetails from './OrderBomDetails.vue'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@/business/engine'
import { tt } from '@/i18n'
import WoBomPreview from './WoBomPreview.vue'

const user = useUserStore()
const route = useRoute()
const canBrowse = computed(() => canQueryScheduled(user))
const filters = computed(() => scheduledFilters(route.query))

const keyword = ref('')
const table = ref(null)
const checked = shallowRef([])
const expanded = ref([])
const exporting = ref(false)
const lines = ref([])
const loading = ref(false)
const error = ref('')
let generation = 0
const orders = shallowRef([])
const selectedLines = ref([])
const lineLabel = value => value === '' ? tt('（空）') : value
const lineOptions = computed(() => [...new Set(orders.value.map(row => row.生产线 ?? ''))]
  .sort((a, b) => String(a).localeCompare(String(b), 'zh-CN', { numeric: true }))
  .map(value => ({ value, text: lineLabel(value) })))
const pending = ref(false)
const browsing = computed(() => canBrowse.value && !lines.value.length && !loading.value)
const visible = computed(() => {
  if (!browsing.value) {
    const byId = new Map(orders.value.map(row => [String(row.行id), row]))
    return lines.value.map(row => ({ ...byId.get(String(row.行id)), ...row }))
  }
  return filterBomOrders(orders.value, keyword.value, selectedLines.value)
})

function setLineFilter(values) {
  selectedLines.value = values
  reset()
}

let listId = 0
watchTabTarget(route, () => [canBrowse.value, filters.value], () => {
  if (canBrowse.value) loadOrders()
  else { listId++; reset(); orders.value = []; pending.value = false }
})

async function loadOrders() {
  const id = ++listId
  keyword.value = ''
  setLineFilter([])
  orders.value = []
  pending.value = true
  try {
    const payload = unwrapStrict(await request.post('/px/woBomSheet/scheduled', filters.value))
    if (id === listId) orders.value = scheduledOrders(payload)
  } catch (e) {
    if (id === listId && browsing.value) error.value = tt(errMsg(e))
  } finally {
    if (id === listId) pending.value = false
  }
}

function pickLine(row, column) {
  if (!['expand', 'selection'].includes(column?.type)) table.value?.toggleRowExpansion(row)
}

async function exportOrders() {
  const selection = [...checked.value]
  if (!selection.length || exporting.value) return
  exporting.value = true
  error.value = ''
  try {
    const payload = unwrapStrict(await request.post('/px/woBomSheet/scheduled/export', filters.value))
    const xlsx = await import('xlsx')
    xlsx.writeFile(scheduledWorkbook(payload, xlsx, tt, selection), tt('导出所选工单') + '.xlsx')
  } catch (e) {
    error.value = tt(errMsg(e))
  } finally {
    exporting.value = false
  }
}

function reset() {
  generation++
  expanded.value = []
  checked.value = []
  table.value?.clearSelection()
  lines.value = []
  loading.value = false
  error.value = ''
}

async function reload() {
  reset()
  const orderNo = keyword.value.trim()
  if (!orderNo) {
    if (canBrowse.value) return loadOrders()
    error.value = tt('请输入工单号')
    return
  }
  const id = generation
  loading.value = true
  try {
    const data = unwrapStrict(await request.get('/px/woBomSheet/lines', { params: { orderNo } }))
    if (id !== generation) return
    lines.value = data.list
    if (!lines.value.length) error.value = tt('没有找到这张工单的有效行')
    if (lines.value.length === 1) expanded.value = [lines.value[0].行id]
  } catch (e) {
    if (id === generation) error.value = tt(errMsg(e))
  } finally {
    if (id === generation) loading.value = false
  }
}
</script>

<style scoped>
.wbs-page { padding: 14px; }
.wbs-filters { margin-top: 12px; }
.wbs-card { padding: 16px; background: white; border: 1px solid #e4e7ed; border-radius: 6px; margin-bottom: 12px; }
.wbs-row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.wbs-count { font-size: 13px; color: var(--el-text-color-secondary); }
.wbs-lines { max-width: 100%; height: auto; min-height: 24px; white-space: normal; overflow-wrap: anywhere; }
.wbs-table :deep(.el-table__column-filter-trigger) { margin-left: 3px; padding: 4px; }
.wbs-table :deep(.el-table__column-filter-trigger i) { color: var(--el-color-primary); font-size: 16px; }
.wbs-table :deep(.el-table__column-filter-trigger:hover),
.wbs-table :deep(.highlight .el-table__column-filter-trigger) { background: var(--el-color-primary-light-9); }
.wbs-table :deep(.el-table__row) { cursor: pointer; }
.wbs-table :deep(.el-table__expanded-cell) { padding: 0; }
.wbs-kw { max-width: 360px; }
.wbs-table { margin-top: 12px; }
.wbs-msg { margin-top: 12px; color: var(--el-color-danger); }
</style>
