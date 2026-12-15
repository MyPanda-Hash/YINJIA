<template>
  <div class="wbs-page">
    <el-radio-group v-if="allowSummary" v-model="tab" class="wbs-tabs">
      <el-radio-button value="summary">{{ tt('已排产汇总') }}</el-radio-button>
      <el-radio-button value="single">{{ tt('按工单查看') }}</el-radio-button>
    </el-radio-group>
    <ScheduledBom v-if="allowSummary && tab === 'summary'" />
    <section v-else class="wbs-card">
      <form class="wbs-row" @submit.prevent="reload">
        <strong>{{ tt('工单物料表') }}</strong>
        <el-input v-model="keyword" class="wbs-kw" autofocus clearable
                  :placeholder="tt('工单号(如 GD-2026-10-0229)')" @input="reset" />
        <el-button type="primary" native-type="submit" :loading="loading">{{ tt('查询') }}</el-button>
      </form>
      <div v-if="error" class="wbs-msg wbs-msg-err">{{ error }}</div>
      <p v-else-if="lines.length > 1 && !selected">{{ tt('这张工单有多行,请点上面任意一行') }}</p>
      <el-table
        v-if="lines.length"
        :data="lines"
        size="small"
        class="wbs-table"
        highlight-current-row
        :current-row-key="currentRowKey"
        row-key="行id"
        @row-click="pickLine"
      >
        <el-table-column :label="tt('选择')" width="60" align="center">
          <template #default="{ row }">
            <el-icon v-if="row.行id === currentRowKey" class="wbs-picked"><Select /></el-icon>
            <span v-else class="wbs-unpicked">○</span>
          </template>
        </el-table-column>
        <el-table-column prop="工单号" :label="tt('工单号')" min-width="130" />
        <el-table-column prop="工单行号" :label="tt('行号')" width="70" align="center" />
        <el-table-column prop="产品编码" :label="tt('产品编码')" min-width="110" />
        <el-table-column prop="产品名称" :label="tt('产品名称')" min-width="170" show-overflow-tooltip />
        <el-table-column prop="产品规格" :label="tt('产品规格')" min-width="120" show-overflow-tooltip />
        <el-table-column :label="tt('排产数量')" width="100" align="right">
          <template #default="{ row }">{{ row.排产数量 }}</template>
        </el-table-column>
      </el-table>
    </section>
    <WoBomPreview v-if="selected && (!allowSummary || tab === 'single')" :key="selected.行id" :row="selected" />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { canQueryScheduled } from '@/business/scheduledBom'
import ScheduledBom from './ScheduledBom.vue'
import { Select } from '@element-plus/icons-vue'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@/business/engine'
import { tt } from '@/i18n'
import WoBomPreview from './WoBomPreview.vue'

const user = useUserStore()
const route = useRoute()
const allowSummary = computed(() => canQueryScheduled(user))
const tab = ref('summary')
watch(() => route.fullPath, () => {
  if (route.meta.code === 'woBomSheet' && route.query.summary) tab.value = 'summary'
})

const keyword = ref('')
const selected = ref(null)
const lines = ref([])
const loading = ref(false)
const error = ref('')
const currentRowKey = computed(() => selected.value?.行id)
let generation = 0

function pickLine(row) {
  selected.value = row
}

function reset() {
  generation++
  selected.value = null
  lines.value = []
  loading.value = false
  error.value = ''
}

async function reload() {
  reset()
  const orderNo = keyword.value.trim()
  if (!orderNo) { error.value = tt('请输入工单号'); return }
  const id = generation
  loading.value = true
  try {
    const data = unwrapStrict(await request.get('/px/woBomSheet/lines', { params: { orderNo } }))
    if (id !== generation) return
    lines.value = data.list
    if (!lines.value.length) error.value = tt('没有找到这张工单的有效行')
    if (lines.value.length === 1) pickLine(lines.value[0])
  } catch (e) {
    if (id === generation) error.value = tt(errMsg(e))
  } finally {
    if (id === generation) loading.value = false
  }
}
</script>

<style scoped>
.wbs-page { padding: 14px; }
.wbs-tabs { margin-bottom: 12px; }
.wbs-card { padding: 16px; background: white; border: 1px solid #e4e7ed; border-radius: 6px; margin-bottom: 12px; }
.wbs-row { display: flex; gap: 12px; align-items: center; }
.wbs-kw { max-width: 360px; }
.wbs-table { margin-top: 12px; }
.wbs-picked { color: var(--el-color-primary); }
.wbs-unpicked { color: #909399; }
.wbs-msg { margin-top: 12px; color: var(--el-color-danger); }
</style>
