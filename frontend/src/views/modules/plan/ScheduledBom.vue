<template>
  <section class="scheduled-bom">
    <form class="filters" @submit.prevent="reload()">
      <el-input v-model="filters.关键字" clearable class="kw" :placeholder="tt('工单、批次、产品或型号，空格分词')" />
      <el-select v-for="field in selects" :key="field.key" v-model="filters[field.key]"
                 filterable clearable :placeholder="tt(field.key)">
        <el-option v-for="value in field.options" :key="value" :value="value"
                   :label="field.key === '生产状态' ? tt(value) : value" />
      </el-select>
      <label>{{ tt('预开工日') }}</label>
      <el-date-picker v-model="filters.开始日期" value-format="YYYY-MM-DD" :placeholder="tt('开始日期')" />
      <el-date-picker v-model="filters.结束日期" value-format="YYYY-MM-DD" :placeholder="tt('结束日期')" />
      <el-button type="primary" native-type="submit" :loading="loading">{{ tt('查询') }}</el-button>
      <el-button :disabled="loading" @click="reset()">{{ tt('清空筛选') }}</el-button>
      <el-button v-if="canExportScheduled(user)" :disabled="loading" type="success" plain @click="reload(true)">
        {{ tt('导出全部分组') }} Excel
      </el-button>
    </form>
    <div class="caption">
      <span>{{ tt('已排产工单行') }} <strong>{{ data.工单行数 }}</strong></span>
      <span>{{ tt('按排产量计算毛需求，损耗单列，重量统一为 kg。点击合计查看工单。') }}</span>
    </div>
    <el-alert v-if="error" type="error" :closable="false" :title="error" />
    <div class="groups">
      <el-radio-group v-model="kind" @change="page = 1">
        <el-radio-button v-for="(rows, key) in groups" :key="key" :value="key">
          {{ tt(key) }} ({{ rows.length }})
        </el-radio-button>
      </el-radio-group>
      <el-button v-if="data.异常.length" link type="warning" @click="kind = '异常明细'; page = 1">
        {{ tt('部分需求未计入，查看异常') }}
      </el-button>
    </div>
    <el-table v-if="kind === '异常明细'" v-loading="loading" :data="visible" border size="small"
              :empty-text="tt('暂无异常')">
      <el-table-column v-for="key in issueFields" :key="key" :label="tt(key)" :min-width="width(key)">
        <template #default="{row}">{{ displayField(row, key, tt) }}</template>
      </el-table-column>
    </el-table>
    <el-table v-else ref="summary" v-loading="loading" :key="kind" :data="visible" border
              :empty-text="tt('没有符合条件的物料')" @row-click="expand">
      <el-table-column type="expand">
        <template #default="scope">
          <el-table :data="scope.row.明细" size="small" stripe border max-height="360">
            <el-table-column v-for="key in columns" :key="key" :label="tt(key)" :min-width="width(key)">
              <template #default="{row}">{{ displayField(row, key, tt) }}</template>
            </el-table-column>
          </el-table>
        </template>
      </el-table-column>
      <el-table-column v-for="key in summaryFields" :key="key" :label="tt(key)" :prop="key"
                       :align="key === '总计划用量' ? 'right' : 'left'" :min-width="width(key)">
        <template #default="{row}">
          <el-link v-if="key === '总计划用量'" type="primary" @click.stop="expand(row)">{{ row[key] }}</el-link>
          <span v-else>{{ row[key] }}</span>
        </template>
      </el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" background layout="prev, pager, next"
                   :page-size="pageSize" :total="groups[kind].length" hide-on-single-page />
  </section>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@/business/engine'
import { tt } from '@/i18n'
import { useUserStore } from '@/stores/user'
import {
  canExportScheduled, scheduledFilters, scheduledWorkbook, summaryFields, detailFields, issueFields, displayField,
} from '@/business/scheduledBom'

const user = useUserStore()
const route = useRoute()
const filters = ref(scheduledFilters())
const empty = { 汇总: [], 异常: [], 工单行数: 0 }
const data = shallowRef(empty)
const loading = ref(false)
const error = ref('')
const summary = ref(null)
const kind = ref('组装子件')
const page = ref(1)
const pageSize = 30
const groups = computed(() => ({
  组装子件: data.value.汇总.filter(row => row.类别 === '组装子件'),
  混料原料: data.value.汇总.filter(row => row.类别 === '混料原料'),
  异常明细: data.value.异常,
}))
const selects = computed(() => [
  { key: '生产车间', options: data.value.车间列表 },
  { key: '生产线', options: data.value.产线列表 },
  { key: '生产状态', options: data.value.状态列表 },
])
const visible = computed(() => groups.value[kind.value].slice((page.value - 1) * pageSize, page.value * pageSize))
const columns = computed(() => detailFields.filter(key => kind.value === '组装子件'
  ? !['半成品编码', '半成品单耗', '混料清单号', '混料版本', '组装行序'].includes(key)
  : key !== '损耗量'))

function width(key) {
  if (['异常原因', '产品名称', '规格型号', '物料名称'].includes(key)) return 210
  if (['工单号', '物料编码', '产品编码', '半成品编码', '组装清单号', '混料清单号'].includes(key)) return 160
  return 110
}

function expand(row, column) {
  if (column?.type !== 'expand') summary.value?.toggleRowExpansion(row)
}

function reset(query) {
  filters.value = scheduledFilters(query)
  kind.value = '组装子件'
  reload()
}

let generation = 0
async function reload(exporting = false) {
  const id = ++generation
  loading.value = true
  error.value = ''
  const path = '/px/woBomSheet/scheduled' + (exporting ? '/export' : '')
  try {
    const payload = unwrapStrict(await request.post(path, { ...filters.value }))
    if (generation !== id) return
    data.value = payload
    page.value = 1
    if (exporting) {
      const xlsx = await import('xlsx')
      if (generation === id) xlsx.writeFile(scheduledWorkbook(payload, xlsx, tt), tt('已排产汇总') + '.xlsx')
    }
  } catch (e) {
    if (generation === id) {
      error.value = tt(errMsg(e))
      if (!exporting) data.value = empty
    }
  } finally {
    if (generation === id) loading.value = false
  }
}

watch(() => route.fullPath, () => {
  if (route.meta.code === 'woBomSheet') reset(route.query)
}, { immediate: true })
</script>

<style scoped>
.scheduled-bom { padding: 16px; background: white; border: 1px solid var(--el-border-color-light); border-radius: 6px; }
.filters, .groups, .caption { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 14px; }
.filters .el-select { width: 142px; }
.filters .kw { width: 270px; }
.filters .el-button { margin-left: 0; }
.filters :deep(.el-date-editor) { width: 144px; }
.caption, .filters label { color: var(--el-text-color-secondary); font-size: 13px; }
.caption strong { color: var(--el-text-color-primary); }
.groups { margin-top: 12px; }
.el-pagination { justify-content: flex-end; margin-top: 12px; }
</style>
