<template>
  <section class="material-summary">
    <header>
      <strong>{{ self ? tt('检验数据汇总表（自制）') : tt('检验数据汇总表（外部来料）') }}</strong>
      <span>{{ tt('单据日期') }}</span>
      <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD" size="small"
                      style="width: 268px; flex: none" :range-separator="tt('至')"
                      :start-placeholder="tt('开始日期')" :end-placeholder="tt('结束日期')" @change="load" />
      <el-input v-model="keyword" size="small" clearable style="width: 215px" :placeholder="tt('物料编码 / 物料名称')" />
      <el-button type="primary" size="small" :loading="loading" @click="load">{{ tt('查询') }}</el-button>
      <el-button size="small" @click="router.push('/panelx/list/' + panel)">{{ tt('查看明细表') }}</el-button>
    </header>
    <div v-if="!error && !loading" class="totals">
      <span v-for="key in counts" :key="key">{{ tt(key) }} <b>{{ totals[key] }}</b></span>
      <small>{{ tt('按单据日期和物料汇总，仅统计已完成检验的合格与不合格记录。') }}</small>
    </div>
    <el-alert v-if="error" type="error" :title="error" show-icon :closable="false" />
    <el-table v-else v-loading="loading" :data="filtered" border stripe size="small" height="100%">
      <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="160" sortable />
      <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="220" sortable />
      <el-table-column v-for="key in counts" :key="key" :prop="key" :label="tt(key)"
                       min-width="125" sortable align="right" />
    </el-table>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/core/request'
import { panelViewError, unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'

const props = defineProps({ self: Boolean })
const router = useRouter()
const panel = computed(() => props.self ? 'QC_SELF_INSP_REC_DETAIL' : 'QC_INSP_REC_DETAIL')
const range = ref(null)
const keyword = ref('')
const rows = ref([])
const loading = ref(false)
const error = ref('')
const counts = ['记录数', '已完成检验', '合格', '不合格']
const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return kw ? rows.value.filter(r => [r.物料编码, r.物料名称].some(s => String(s || '').toLowerCase().includes(kw))) : rows.value
})
const totals = computed(() => Object.fromEntries(counts.map(k => [
  k, filtered.value.reduce((total, r) => total + Number(r[k] || 0), 0),
])))
let seq = 0
async function load() {
  const id = ++seq
  loading.value = true
  rows.value = []
  error.value = ''
  try {
    const data = unwrapStrict(await request.get('/qc/materialSummary', {
      params: { panelCode: panel.value, start: range.value?.[0], end: range.value?.[1] },
    }))
    if (id === seq) rows.value = Array.isArray(data) ? data : []
  } catch (e) {
    if (id === seq) error.value = panelViewError(e, tt, '加载失败')
  } finally {
    if (id === seq) loading.value = false
  }
}
watch(panel, () => {
  keyword.value = ''
  range.value = null
  load()
}, { immediate: true })
</script>

<style scoped>
.material-summary { display: flex; flex-direction: column; height: 100%; min-height: 0; background: white; padding: 14px; box-sizing: border-box; }
header, .totals { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; font-size: 13px; }
header strong { font-size: 16px; margin-right: 18px; }
.totals { margin: 12px 0; padding: 10px 12px; background: #f5f8fb; gap: 16px; }
.totals b { margin-left: 4px; color: #146a70; }
.totals small { color: #56667b; font-size: 12px; }
.el-table { flex: 1; min-height: 0; }
</style>
