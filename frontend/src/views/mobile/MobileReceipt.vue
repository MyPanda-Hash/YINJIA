<template>
  <section ref="root" class="receipt" v-loading="busy">
    <header>
      <button v-if="doc" class="link" :disabled="busy" @click="back">
        <el-icon><ArrowLeft /></el-icon>{{ tt('返回列表') }}
      </button>
      <h2>{{ tt(doc ? types[panel] : '仓库收货确认') }}</h2>
      <button class="link" :disabled="busy || !canQuery" @click="refresh">{{ tt('刷新') }}</button>
    </header>
    <template v-if="!canQuery">
      <p class="notice">{{ tt('无查询权限') }}</p>
    </template>
    <template v-else-if="!doc">
      <nav>
        <button v-for="(title,key) in types" :key="key" :aria-pressed="key === panel"
          :disabled="busy" @click="select(key)">{{ tt(title) }}</button>
      </nav>
      <form @submit.prevent="search">
        <el-input v-model="keyword" clearable size="large" :placeholder="tt('单据编号或工单号')"
          :disabled="busy" @clear="search" />
        <el-button type="primary" size="large" native-type="submit" :disabled="busy">{{ tt('查询') }}</el-button>
      </form>
      <p v-if="success" class="success" role="status">{{ success }} · {{ tt('已提交审批') }}</p>
      <p v-if="error" class="notice" role="alert">{{ error }}</p>
      <template v-else>
        <div class="summary">{{ tt('待确认') }} <b>{{ total }}</b></div>
        <p v-if="!rows.length && !busy" class="empty">{{ tt('暂无待确认单据') }}</p>
        <button v-for="head in rows" :key="head.no" class="row" :disabled="busy" @click="open(head.no)">
          <span><b>{{ head.no }}</b><small>{{ work(head) }}</small></span>
          <time>{{ head.date.slice(0,10) }}</time><el-icon><ArrowRight /></el-icon>
        </button>
        <el-pagination v-if="total > 20" :current-page="page" :page-size="20" :total="total"
          :pager-count="5" layout="prev, pager, next" :disabled="busy" @current-change="list" />
      </template>
    </template>
    <template v-else>
      <div class="identity">
        <b>{{ doc.head.no }}</b><time>{{ doc.head.date.slice(0,10) }}</time>
        <small>{{ work(doc.head) }}</small>
      </div>
      <div v-if="needsWarehouse && canSubmit" class="warehouse">
        <label for="receipt-warehouse">{{ tt('收货仓库') }}</label>
        <select id="receipt-warehouse" v-model="warehouseCode" :disabled="busy || !warehouses.length" required>
          <option disabled value="">{{ tt('请选择仓库') }}</option>
          <option v-for="wh in warehouses" :key="wh.code" :value="wh.code">{{ wh.name }} · {{ wh.code }}</option>
        </select>
        <small>{{ tt('仅补填未指定仓库的明细，已有仓库保持不变') }}</small>
      </div>
      <div class="summary">{{ tt('明细') }} <b>{{ doc.lines.length }}</b></div>
      <article v-for="(line,i) in doc.lines" :key="line.id">
        <h3><span>{{ i + 1 }}</span>{{ line.name || line.code }}</h3>
        <small>{{ [line.code, line.spec].filter(Boolean).join(' · ') }}</small>
        <div class="meta">{{ tt('仓库') }}　{{ line.warehouse || selectedWarehouse?.name || '—' }}</div>
        <div class="meta">{{ tt('批次号') }}　{{ line.batch || '—' }}</div>
        <div class="qty">
          {{ tt(panel === 'FINISH_IN' ? '实收数量' : '退料数量') }}
          <strong>{{ line.qty || '—' }} <span>{{ line.unit }}</span></strong>
        </div>
      </article>
      <footer>
        <p v-if="error" class="notice" role="alert">{{ error }}</p>
        <p v-else-if="incomplete" class="notice">{{ tt('请先在原单补全明细、仓库和数量') }}</p>
        <p v-else-if="!canSubmit">{{ tt('当前账号仅可查看') }}</p>
        <button v-if="canSubmit" class="submit" :disabled="busy || incomplete || !!error || (needsWarehouse && !selectedWarehouse)" @click="submit">
          {{ tt('确认数量并提交审批') }}
        </button>
      </footer>
    </template>
  </section>
</template>

<script setup>
import { computed, onActivated, onMounted, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { ArrowLeft, ArrowRight } from '@element-plus/icons-vue'
import { tt } from '@/i18n'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import { canDo } from '@core/auth/panelAccess'
import { useUserStore } from '@/stores/user'

const types = { MATERIAL_RET: '生产退料单', FINISH_IN: '产成品入库单' }
const user = useUserStore()
const canQuery = computed(() => canDo(user, 'MOBILE_RECEIPT', 'query'))
const canSubmit = computed(() => canDo(user, 'MOBILE_RECEIPT', 'submit'))
const panel = ref('MATERIAL_RET')
const root = ref(null)
const keyword = ref(''), applied = ref('')
const rows = ref([]), page = ref(1), total = ref(0)
const busy = ref(false), doc = ref(null)
const error = ref(''), success = ref('')
const warehouses = ref([]), warehouseCode = ref('')
const selectedWarehouse = computed(() => warehouses.value.find(w => w.code === warehouseCode.value))
const needsWarehouse = computed(() => doc.value?.panel === 'FINISH_IN' && doc.value.lines.some(l => !l.warehouse))
const incomplete = computed(() => !doc.value?.lines.length ||
  doc.value.lines.some(l => l.qty === '' || (!l.warehouse && !needsWarehouse.value)))

function work(head) {
  return tt('工单号') + ' ' + head.workOrder + (head.workLine ? ' #' + head.workLine : '')
}
async function run(fn) {
  if (busy.value || !canQuery.value) return
  busy.value = true
  error.value = success.value = ''
  try {
    await fn()
  } catch (e) {
    error.value = tt(errMsg(e) || '操作失败')
  } finally {
    busy.value = false
  }
}
async function load(n) {
  const params = { panel: panel.value, q: applied.value, page: n }
  const data = unwrapStrict(await request.get('/px/mobileReceipt/list', { params }))
  if (!data.list.length && n > 1) return load(Math.max(1, Math.ceil(data.total / 20)))
  rows.value = data.list
  total.value = data.total
  page.value = n
  root.value.scrollTop = 0
}
function list(n) { return run(() => load(n)) }
function search() {
  applied.value = keyword.value.trim()
  list(1)
}
function select(key) {
  if (key === panel.value) return
  panel.value = key
  keyword.value = ''
  rows.value = []
  total.value = 0
  search()
}
function open(no) {
  return run(async () => {
    warehouseCode.value = ''
    warehouses.value = []
    const params = { panel: panel.value, no }
    doc.value = unwrapStrict(await request.get('/px/mobileReceipt/detail', { params }))
    root.value.scrollTop = 0
    if (needsWarehouse.value && canSubmit.value) {
      const options = unwrapStrict(await request.get('/base/warehouse/list'))
      warehouses.value = options.filter(w => w.code && w.name)
      if (!warehouses.value.length) error.value = tt('暂无可用仓库')
    }
  })
}
function refresh() { return doc.value ? open(doc.value.head.no) : list(page.value) }
function back() {
  doc.value = null
  list(page.value)
}
function submit() {
  if (!canSubmit.value || incomplete.value || error.value || (needsWarehouse.value && !selectedWarehouse.value)) return
  run(async () => {
    const current = doc.value
    const choice = needsWarehouse.value ? selectedWarehouse.value : null
    const destination = choice ? tt('收货仓库') + ' ' + choice.name + ' · ' : ''
    try {
      await ElMessageBox.confirm(current.head.no + ' · ' + destination + tt('已逐行核对数量，确认提交审批？'),
        tt(types[current.panel]), { confirmButtonText: tt('提交审批'), cancelButtonText: tt('取消'),
          closeOnClickModal: false })
    } catch { return }
    const params = choice ? { warehouseCode: choice.code } : {}
    const result = unwrapStrict(await request.post('/px/mobileReceipt/submit', current, { params }))
    if (result?.单据状态 !== '审批中' || result.编号 !== current.head.no) {
      throw new Error('请刷新并核实提交结果')
    }
    success.value = current.head.no
    doc.value = null
    await load(page.value)
  })
}
onMounted(refresh)
onActivated(refresh)
</script>

<style scoped>
.receipt {
  box-sizing: border-box; width: 100%; max-width: 720px; height: 100%; overflow-y: auto;
  margin: auto; padding: 0 14px 16px; background: #f3f6fa; color: #20344d;
  font-size: 15px; overflow-wrap: anywhere;
}
header, form, .row, .qty, .summary, h3, .link { display: flex; align-items: center; gap: 8px; }
header { justify-content: space-between; padding: 7px 0; }
h2, h3 { margin: 0; font-size: 18px; line-height: 1.4; }
h3 { font-size: 16px; }
h3 span, .summary b { border-radius: 6px; padding: 2px 7px; background: #e5efff; color: #1959a8; font-size: 14px; }
button { cursor: pointer; min-height: 44px; border: 0; font: inherit; color: inherit; background: transparent; }
button:disabled { opacity: .55; cursor: default; }
.link { flex-shrink: 0; color: #1562bf; padding: 2px; gap: 2px; }
nav { display: grid; grid-template-columns: 1fr 1fr; background: #e0e8f3; border-radius: 11px; padding: 4px; }
nav button { border-radius: 8px; font-weight: 600; }
nav button[aria-pressed=true] { background: #fff; color: #125cbb; box-shadow: 0 1px 4px #23456b22; }
form { margin: 14px 0; }
form :deep(.el-button), form :deep(.el-input__wrapper) { min-height: 44px; box-sizing: border-box; }
.summary { font-weight: 600; margin: 14px 0 10px; }
article, .row, .identity, .warehouse {
  display: block; background: white; border-radius: 12px; padding: 14px; margin-bottom: 10px;
  box-shadow: 0 1px 4px #23456b0d; border: 1px solid #e1e8f1;
}
.row { display: flex; width: 100%; text-align: left; }
.warehouse label { font-weight: 600; }
.warehouse select { width: 100%; min-height: 46px; margin: 9px 0 2px; padding: 0 10px; font: inherit; font-size: 16px;
  background: white; border: 1px solid #a9bdd7; border-radius: 8px; color: #20344d; }
.warehouse select:invalid { color: #52667e; }
.warehouse select:focus { outline: 2px solid #1765c3; outline-offset: 1px; }
.row:active { background: #e5efff; }
.row b, .identity b { font-size: 17px; font-variant-numeric: tabular-nums; }
time, small, .meta { font-size: 14px; color: #52667e; }
time { margin-left: auto; white-space: nowrap; font-size: 13px; }
.identity time { float: right; }
small { display: block; margin-top: 5px; }
.meta { margin-top: 10px; }
.qty { border-top: 1px solid #e8edf3; justify-content: space-between; margin-top: 12px; padding-top: 10px; }
strong { color: #125cbb; font-size: 24px; text-align: right; font-variant-numeric: tabular-nums; }
strong span { font-size: 15px; }
.empty { color: #60758e; text-align: center; padding: 48px 0; }
.notice, .success { color: #974610; background: #fff2df; padding: 12px; border-radius: 8px; }
.success { background: #e1f6ee; color: #076144; }
footer { padding-bottom: env(safe-area-inset-bottom); }
.submit { color: white; background: #1765c3; font-size: 17px; font-weight: 600; width: 100%; min-height: 50px; border-radius: 10px; }
.el-pagination { justify-content: center; }
</style>
