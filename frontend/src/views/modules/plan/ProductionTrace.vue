<template>
  <div class="pt">
    <form class="tools" @submit.prevent="search()">
      <b>{{ tt('生产全流程追溯') }}</b>
      <el-input v-model="text" maxlength="1200" clearable :prefix-icon="Search"
        :placeholder="tt('扫标签或输入工单号、产品编码、物料批次、混料单号、入库单号或箱码')" @clear="search()" />
      <el-button type="primary" native-type="submit" :loading="loading">{{ tt('查询') }}</el-button>
      <el-button @click="reset">{{ tt('重置') }}</el-button>
    </form>
    <el-alert v-if="error" type="error" :closable="false" :title="error" />
    <div class="workspace">
      <aside v-loading="loading">
        <div class="side-head">{{ tt(submitted.key ? '匹配工单行' : '最近工单行') }} <b>{{ total }}</b></div>
        <div class="items">
          <button v-for="r in rows" :key="r.行id" class="order" :class="{ selected: current?.行id === r.行id }"
            @click="select(r)">
            <strong>{{ r.工单号 }} <span>#{{ r.工单行号 }}</span></strong>
            <div>{{ r.产品编码 }} · {{ r.产品名称 }}</div>
            <small>{{ r.工单日期 }} <em>{{ tt(r.当前工序 || r.完工状态 || '') }}</em></small>
          </button>
          <p v-if="!loading && !rows.length">{{ tt('无匹配工单行') }}</p>
        </div>
        <el-pagination v-if="total > 30" small layout="prev, pager, next" :pager-count="5"
          :page-size="30" :total="total" :current-page="page" @current-change="changePage" />
      </aside>
      <main v-loading="pending" ref="pane">
        <template v-if="detail">
          <header>
            <div class="headline">
              <strong>{{ current.工单号 }} #{{ current.工单行号 }}</strong>
              <el-tag size="small" effect="plain">{{ tt(detail.工单行.完工状态 || head.单据状态) }}</el-tag>
              <el-button link type="primary" @click="more = true">{{ tt('工单详情 · 追溯') }} ↗</el-button>
            </div>
            <div class="info">
              <span>{{ head.产品编码 }} · {{ head.产品名称 }} {{ head.规格型号 }}</span>
              <span>{{ tt('工艺路线') }} <b>{{ detail.工单行.工艺路线 || '—' }}</b></span>
              <span>{{ tt('生产线') }} <b>{{ head.生产线 || '—' }}</b></span>
            </div>
            <div class="figures">
              <span v-for="[name, value] in figures" :key="name">{{ tt(name) }} <b>{{ value ?? '—' }}</b></span>
            </div>
            <div class="steps" v-if="detail.工序步骤?.length">
              <button v-for="step in detail.工序步骤" :key="step.序" @click="jump('报工记录')"
                :class="{ done: step.已完成, active: !step.已完成 && step.工序 === detail.工单行.当前工序 }">
                <span>{{ step.已完成 ? '✓' : step.序 }}</span>
                <b>{{ tt(step.工序) }}</b> {{ step.完工量 }} / {{ step.计划量 }}
              </button>
            </div>
            <p class="scope">{{ tt('按工单行汇总。同一行的批次仅供排查，无法据此确定每箱实际用料。') }}</p>
          </header>
          <div class="actions">
            <el-checkbox v-model="onlyData">{{ tt('只看有记录的环节') }}</el-checkbox>
            <el-button link type="primary" @click="opened = visible.filter(s => detail[s.key]?.length).map(s => s.key)">{{ tt('展开有记录的环节') }}</el-button>
            <el-button link @click="opened = []">{{ tt('全部收起') }}</el-button>
          </div>
          <el-collapse v-model="opened">
            <el-collapse-item v-for="s in visible" :key="s.key" :name="s.key" :id="'trace-' + s.key"
              :disabled="!detail[s.key]?.length">
              <template #title>
                <span class="seq">{{ String(s.index + 1).padStart(2, '0') }}</span>
                <b>{{ tt(s.title) }}</b>
                <span class="count">{{ detail[s.key]?.length ?? tt('无查看权限') }}</span>
                <span v-if="s.match" class="hit">{{ tt('查询命中') }}</span>
              </template>
              <div v-if="opened.includes(s.key)" class="grid">
                <table>
                  <thead><tr><th v-for="field in s.fields" :key="field">{{ tt(field) }}</th></tr></thead>
                  <tbody>
                    <tr v-for="(row, i) in s.rows" :key="i" :class="{ matched: matchesRecord(row, submitted) }">
                      <td v-for="(field, j) in s.fields" :key="field">
                        <el-button v-if="j === 0 && s.target && row[field]" type="primary" link
                          @click="openDoc(s, row)">{{ row[field] }}</el-button>
                        <template v-else>{{ display(row,field) }}</template>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </el-collapse-item>
          </el-collapse>
        </template>
        <el-empty v-else-if="!pending && !loading && !error" :description="tt(rows.length ? '请选择左侧工单行查看追溯记录' : '未找到有效工单行，请核对标识、工单行和查看权限')" />
      </main>
    </div>
    <WorkOrderTraceDialog v-model="more" :code="current?.工单号 || ''" :行id="current?.行id" />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import request from '@core/request'
import { useAppContext } from '@core/panel-runtime'
import { canViewPanel } from '@core/auth/panelAccess'
import { tt } from '@/i18n'
import { matchesRecord, traceLookup, traceSections } from '@/business/productionTrace'
import WorkOrderTraceDialog from './WorkOrderTraceDialog.vue'

const { user, tabs } = useAppContext()
const router = useRouter()
const text = ref('')
const submitted = ref({ key: '' })
const rows = shallowRef([])
const total = ref(0)
const page = ref(1)
const current = ref(null)
const detail = shallowRef(null)
const pane = ref()
const more = ref(false)
const opened = ref([])
const onlyData = ref(false)
const pending = ref(false)
const loading = ref(false)
const error = ref('')
let serial = 0
const head = computed(() => detail.value?.头 || {})
const figures = computed(() => [
  ['排产数量', head.value.排产数量], ['末道已报', detail.value?.工序步骤?.at(-1)?.完工量],
  ['入库数量', head.value.入库数量], ['已登记箱数', detail.value?.成品打码?.length],
])
const visible = computed(() => traceSections.map((s, index) => {
  const list = detail.value?.[s.key] || []
  const hits = list.filter(row => matchesRecord(row, submitted.value))
  return { ...s, index, match: !!hits.length, rows: hits.length
    ? [...hits, ...list.filter(row => !matchesRecord(row, submitted.value))] : list }
}).filter(s => !onlyData.value || s.rows.length))

const translated = new Set(['工序','单据状态','生产状态','范围','收敛口径','检验类型','总结论','步骤'])
function display(row, field) {
  const v = row[field]
  if (v == null || v === '') return '—'
  if (field === '检验类型' && v === '制程检验') return tt('出货检验（功能）')
  return translated.has(field) ? tt(v) : v
}

async function search(number = 1, lookup = traceLookup(text.value)) {
  const ticket = ++serial
  pending.value = false
  loading.value = true
  error.value = ''
  current.value = detail.value = null
  rows.value = []
  total.value = 0
  page.value = number
  submitted.value = lookup
  try {
    const { data, message } = await request.post('/px/productionTrace/search', { ...lookup, page: number })
    if (!data) throw new Error(message || tt('查询失败'))
    if (ticket !== serial) return
    const last = Math.max(1, Math.ceil(data.total / 30))
    if (!data.rows.length && number > last) return search(last, lookup)
    rows.value = data.rows
    total.value = data.total
    loading.value = false
    if (data.rows.length && (data.total === 1 || !lookup.key)) select(data.rows[0])
  } catch (e) {
    if (ticket === serial) error.value = e.response?.data?.message || e.message || tt('查询失败')
  } finally {
    if (ticket === serial) loading.value = false
  }
}

function reset() { text.value = ''; search() }
function changePage(n) { if (!loading.value && n !== page.value) search(n, submitted.value) }

async function select(row) {
  const ticket = ++serial
  current.value = row
  pending.value = true
  detail.value = null
  error.value = ''
  try {
    const { data, message } = await request.get('/px/productionTrace/detail', { params: { id: row.行id } })
    if (!data) throw new Error(message || tt('查询失败'))
    if (ticket !== serial) return
    detail.value = data
    const hits = visible.value.filter(s => s.match)
    opened.value = hits.length ? hits.map(s => s.key)
      : visible.value.filter(s => s.rows.length && s.key !== '时间线').slice(0, 2).map(s => s.key)
    await nextTick()
    if (ticket === serial) {
      pane.value.scrollTop = 0
      if (hits.length) await jump(hits[0].key)
    }
  } catch (e) {
    if (ticket === serial) error.value = e.response?.data?.message || e.message || tt('查询失败')
  } finally {
    if (ticket === serial) pending.value = false
  }
}

async function jump(key) {
  if (!detail.value[key]?.length) return
  if (!opened.value.includes(key)) opened.value.push(key)
  await nextTick()
  document.getElementById('trace-' + key)?.scrollIntoView({ block:'nearest' })
}

function openDoc(s, row) {
  const panel = typeof s.target === 'function' ? s.target(row) : s.target
  if (!panel || !canViewPanel({ isAdmin:user.isAdmin, visiblePanels:user.visiblePanels }, panel)) {
    ElMessage.warning(tt('无查看该面板的权限'))
    return
  }
  const path = '/panelx/list/' + panel
  const query = { docNo: row[s.fields[0]] }
  tabs.open({ path, title: panel === 'WO_MIXING_LIST' ? tt('混料记录') : panel, query })
  router.push({ path, query })
}

onMounted(() => search())
</script>

<style scoped>
.pt { height:100%; min-height:0; display:flex; flex-direction:column; gap:10px; font-size:14px; color:#233651; background:#f3f6fa; padding:12px; box-sizing:border-box }
.tools,aside,main { background:white; border:1px solid #dfe6ef; border-radius:8px }
.tools,.headline,.figures,.actions,.info,.steps,.side-head { display:flex; align-items:center; gap:12px; flex-wrap:wrap }
.tools { padding:12px 16px }
.tools b { font-size:16px; margin-right:12px }
.tools .el-input { flex:1; min-width:250px; max-width:720px }
.tools .el-button { margin:0 }
.workspace { display:grid; grid-template-columns:clamp(238px,22%,310px) minmax(0,1fr); gap:12px; min-height:0; flex:1 }
aside { display:flex; flex-direction:column; overflow:hidden }
.side-head { padding:13px 16px; font-weight:600; border-bottom:1px solid #e6ecf4 }
.items,main,.grid { overflow:auto }
.items { flex:1 }
.items p { padding:0 16px; color:#667a92 }
.order { display:block; cursor:pointer; width:100%; color:inherit; padding:12px 14px; text-align:left; border:none; background:white; border-bottom:1px solid #edf1f6; border-left:3px solid transparent; line-height:1.6; overflow-wrap:anywhere }
.order:hover { background:#f4f8ff }
.order.selected { background:#eaf3ff; color:#1553a5; border-left-color:#2175dd }
.order strong { font-size:14px }
.order small { display:flex; justify-content:space-between; margin-top:4px; font-size:12px; color:#627895 }
.order em { font-style:normal }
.el-pagination { justify-content:center; padding:8px 0 }
main { padding:0 18px 20px }
header { padding:18px 0 10px }
.headline strong { font-size:18px }
.headline .el-button { margin-left:auto }
.info,.figures { margin:12px 0; gap:10px 26px; color:#546783 }
.figures { padding:12px 16px; border-radius:6px; background:#f4f7fb }
.figures b { font-size:18px; margin-left:6px; color:#1b3a60; font-variant-numeric:tabular-nums }
.steps button { display:flex; align-items:center; gap:7px; border:none; background:none; color:#61748c; padding:3px 0; cursor:pointer }
.steps button:not(:last-child)::after { content:'→'; color:#9eafc4; margin-left:8px }
.steps span { background:#e7edf5; border-radius:50%; line-height:21px; width:21px }
.steps .done span { color:white; background:#16846e }
.steps .active span { color:white; background:#2373da }
.scope { margin:12px 0 0; font-size:13px; color:#687b91 }
.actions { justify-content:flex-end; padding:4px 0 }
.actions .el-checkbox { margin-right:auto }
.seq,.count,.hit { font-size:12px; font-weight:500; color:#58718f; margin:0 12px }
.count { background:#edf3fa; border-radius:5px; padding:2px 8px; line-height:18px }
.hit { color:#116957 }
:deep(.el-collapse-item__header) { font-size:14px; height:auto; min-height:44px; text-align:left; line-height:1.5 }
:deep(.is-disabled .el-collapse-item__header) { color:#748196 }
.grid { max-height:355px; border:1px solid #e4eaf1; border-radius:5px }
table { border-spacing:0; min-width:100%; text-align:left; white-space:nowrap; font-size:13px }
th,td { padding:8px 12px; border-bottom:1px solid #e9eef4 }
th { position:sticky; top:0; background:#f2f6fb; color:#536785; z-index:1 }
td { max-width:380px; white-space:normal; min-width:65px; overflow-wrap:break-word }
td:first-child { white-space:nowrap }
.matched { background:#e4f7f1 }
tr:hover { background:#f2f8ff }
@media(max-width:850px) { .workspace { grid-template-columns:195px minmax(0,1fr) } main { padding:0 10px 10px } }
</style>
