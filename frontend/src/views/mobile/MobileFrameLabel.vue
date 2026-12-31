<template>
  <main class="frame-page">
    <header>
      <h2>{{ tt('灌料打标') }}</h2>
      <el-button text type="primary" :disabled="!canQuery || busy" @click="reset">{{ tt('重新扫码') }}</el-button>
    </header>
    <section>
      <h3><span>1</span>{{ tt('工单号') }}</h3>
      <div class="row">
        <el-input ref="woInput" v-model="woText" size="large" clearable :disabled="!canQuery || busy"
          :placeholder="tt('扫描或输入工单号')" @input="clearOrder" @keyup.enter="lookupOrder" />
        <el-button v-if="native" size="large" :disabled="!canQuery || busy" @click="camera(true)">{{ tt('扫码') }}</el-button>
        <el-button v-if="!native || (woText && !orders.length)" size="large" :disabled="!canQuery || busy || !woText" @click="lookupOrder">{{ tt('查询') }}</el-button>
      </div>
      <el-select v-if="orders.length > 1" v-model="line" :disabled="!canQuery || busy" :placeholder="tt('选择工单行')" @change="changeLine">
        <el-option v-for="o in orders" :key="o.工单行号" :value="o.工单行号"
          :label="'#' + o.工单行号 + ' · ' + o.产品编码 + ' ' + o.产品名称" />
      </el-select>
      <p v-if="order" class="summary">{{ order.工单号 }} #{{ line }} · {{ order.产品编码 }}<br>{{ order.产品名称 }} {{ order.生产线 }}</p>
    </section>
    <section>
      <h3><span>2</span>{{ tt('混料称重标识卡') }}</h3>
      <div class="row">
        <el-input ref="mixInput" v-model="qr" size="large" clearable :disabled="!canQuery || busy || !order"
          :placeholder="tt('扫描混好料的二维码')" @input="clearMix" @keyup.enter="lookupMix" />
        <el-button v-if="native" size="large" :disabled="!canQuery || busy || !order" @click="camera(false)">{{ tt('扫码') }}</el-button>
        <el-button v-if="!native || (qr && !pieces.length)" size="large" :disabled="!canQuery || busy || !order || !qr" @click="lookupMix">{{ tt('查询') }}</el-button>
      </div>
      <el-select v-if="pieces.length > 1" :model-value="pieceId" :disabled="!canQuery || busy"
        :placeholder="tt('同码多锅，请选卡上的混料编号')" @change="id => run(() => selectPiece(id))">
        <el-option v-for="p in pieces" :key="p.半成品件id" :value="p.半成品件id" :label="p.混料单号 + ' · ' + p.配料批次号" />
      </el-select>
      <dl v-if="piece">
        <dt>{{ tt('混料单号') }}</dt><dd>{{ piece.混料单号 }}</dd>
        <dt>{{ tt('配料批次号') }}</dt><dd>{{ piece.配料批次号 }}</dd>
        <template v-if="piece.袋号">
          <dt>{{ tt('袋号') }}</dt><dd>#{{ piece.袋号 }}</dd>
        </template>
        <dt>{{ tt('重量') }}</dt><dd>{{ piece.重量 }}</dd>
        <dt v-if="piece.领料单号">{{ tt('领料单号') }}</dt><dd v-if="piece.领料单号">{{ piece.领料单号 }}</dd>
      </dl>
    </section>
    <section>
      <h3><span>3</span>{{ tt('打印张数') }}<small>{{ tt('每框一张') }}</small></h3>
      <LabelPaperSelect v-model="labelPaper" :disabled="busy" />
      <div class="row quantity">
        <el-input-number v-model="count" :min="1" :max="100" :step="1" step-strictly size="large" :disabled="!canQuery || busy" />
        <small>{{ tt('生产日期') }}<br>{{ day || '—' }}</small>
      </div>
      <p>{{ tt('生产日期以确认打印当天为准') }}</p>
      <el-button v-if="canPrint" class="submit" type="primary" size="large" :loading="busy" :disabled="!piece || !validFrameCount(count)"
        @click="submit()">{{ tt('确认打印') }} · {{ copies(count) }}</el-button>
      <p v-if="message" role="status" :class="failed ? 'error' : 'success'">{{ message }}</p>
    </section>
    <section v-if="recent.length">
      <h3>{{ tt('最近打印') }}</h3>
      <article v-for="doc in recent" :key="doc.单据编号">
        <div>
          <strong>{{ tt('碳棒批次') }} {{ doc.批次号 }}</strong>
          <p>{{ doc.工单号 }} #{{ doc.工单行号 }} · {{ doc.混料单号 }}</p>
          <p>{{ doc.打印时间 }} · {{ copies(doc.张数) }}</p>
          <small>{{ doc.单据编号 }} · {{ doc.打印次数 ? tt('已提交打印') : tt('请核对出纸情况') }}</small>
        </div>
        <el-button v-if="canPrint" :disabled="!canQuery || busy" @click="submit(doc)">{{ tt('补打框标') }}</el-button>
      </article>
    </section>
  </main>
</template>

<script setup>
import { useUserStore } from '@/stores/user'
import { canDo } from '@core/auth/panelAccess'
import { computed, h, nextTick, onMounted, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import request from '@core/request'
import { parseWorkOrderCode } from '@/business/scanCode'
import { scanOnce, hasNativeScan } from '@/business/nativeScan'
import { frameLabels, validFrameCount } from '@/business/frameLabel'
import { qrDataUrl, sendLabels } from '@/business/semiLabelPrint'
import LabelPaperSelect from '@core/views/LabelPaperSelect.vue'
import { useLabelPaper } from '@core/ui/useLabelPaper'
const labelPaper = useLabelPaper('MOBILE_FRAME_LABEL')

const native = hasNativeScan()
const woInput = ref(), mixInput = ref()
const woText = ref(''), qr = ref(''), day = ref('')
const orders = ref([]), pieces = ref([]), recent = ref([])
const line = ref(), pieceId = ref(), count = ref(1)
const busy = ref(false), failed = ref(false), message = ref('')
const order = computed(() => orders.value.find(o => o.工单行号 === line.value))
const piece = computed(() => pieces.value.find(p => p.半成品件id === pieceId.value))
const user = useUserStore()
const canQuery = computed(() => canDo(user, 'MOBILE_FRAME_LABEL', 'query'))
const canPrint = computed(() => canDo(user, 'MOBILE_FRAME_LABEL', 'print'))
const base = '/px/semi/frame/'
let requestId = ''
let previousMix = ''
let confirmedChange = null

function copies(n) {
  return tt('{n} 张框标').replace('{n}', n || 0)
}

async function data(promise) {
  const res = await promise
  if (res.code !== 200) throw new Error(res.message)
  return res.data
}
function clearMix() {
  pieces.value = []
  pieceId.value = undefined
  previousMix = ''
  confirmedChange = null
  message.value = day.value = ''
  requestId = ''
}
function changeLine() {
  clearMix()
  qr.value = ''
  if (order.value && !native) nextTick(() => mixInput.value?.focus())
}
function clearOrder() {
  orders.value = []
  line.value = undefined
  changeLine()
}
function reset() {
  woText.value = ''
  count.value = 1
  clearOrder()
  if (!native) nextTick(() => woInput.value?.focus())
}
async function run(action) {
  if (busy.value) return
  busy.value = true
  message.value = ''
  failed.value = false
  try { await action() }
  catch (e) {
    failed.value = true
    message.value = tt(e.response?.data?.message || e.message || '操作失败')
  } finally { busy.value = false }
}
async function camera(first) {
  const r = await scanOnce()
  if (!r.ok) {
    if (r.reason !== 'cancelled') {
      failed.value = true
      message.value = tt('扫码失败，请重试')
    }
    return
  }
  if (first) { woText.value = r.text.trim(); lookupOrder() }
  else { qr.value = r.text.trim(); lookupMix() }
}
async function lookupOrder() {
  await run(async () => {
    clearOrder()
    const { ok, wo, line: n } = parseWorkOrderCode(woText.value)
    if (!ok) throw new Error('扫描或输入工单号')
    orders.value = await data(request.get(base + 'orders', { params: { wo, line: n } }))
    if (orders.value.length === 1) line.value = orders.value[0].工单行号
  })
  if (order.value && !native) mixInput.value?.focus()
}
function source() {
  return { 工单号: order.value.工单号, 工单行号: line.value, 二维码内容: qr.value.trim() }
}
function lookupMix() {
  if (!order.value) return
  return run(async () => {
    clearMix()
    const res = await data(request.post(base + 'scan', source()))
    if (typeof res.上次混料单号 !== 'string') throw new Error('请更新服务器后再核对混料编号')
    previousMix = res.上次混料单号
    pieces.value = res.候选
    day.value = res.生产日期
    requestId = Date.now() + '-' + Math.random().toString(36).slice(2)
    if (pieces.value.length === 1) await selectPiece(pieces.value[0].半成品件id)
  })
}
async function selectPiece(id, printing = false) {
  // 先撤销旧选择。只有核对通过的袋码才可进入打印步骤。
  pieceId.value = undefined
  confirmedChange = null
  const current = pieces.value.find(p => p.半成品件id === id)?.混料单号?.trim()
  if (!current) throw new Error('请重新扫描混料标识卡')
  if (previousMix && previousMix !== current) {
    const row = (label, value) => h('div', [h('span', label), h('strong', value)])
    try {
      await ElMessageBox.confirm(h('div', { class: 'frame-mix-check' }, [
        row(tt('上次打印'), previousMix), row(tt('本次扫码'), current),
      ]), tt('混料编号已更换'), {
        type: 'warning', closeOnClickModal: false,
        confirmButtonText: printing ? tt('确认打印') : tt('确认继续'), cancelButtonText: tt('取消'),
      })
    } catch (e) {
      if (e !== 'cancel' && e !== 'close') throw e
      if (pieces.value.length === 1) changeLine()
      return false
    }
    confirmedChange = { 已确认上次混料单号: previousMix, 已确认本次混料单号: current }
  }
  pieceId.value = id
  return true
}
async function registerPrint() {
  const body = { ...source(), 半成品件id: pieceId.value, 张数: count.value, 请求号: requestId }
  const send = () => request.post(base + 'print', { ...body, ...confirmedChange })
  let res = await send()
  // 另一个工位可能在扫码后打印了新锅。沿用原请求号，只对最新的一对编号重新确认。
  while (res.code === 409 && res.data?.上次混料单号 && res.data.本次混料单号 === piece.value.混料单号.trim()) {
    previousMix = res.data.上次混料单号
    if (!await selectPiece(body.半成品件id, true)) return null
    res = await send()
  }
  return data(res)
}
async function history() {
  recent.value = await data(request.get(base + 'docs'))
}
function submit(old) {
  if (!canPrint.value) return
  if (!old && (!piece.value || !validFrameCount(count.value))) return
  return run(async () => {
    try {
      const doc = old
        ? await data(request.post(base + 'reprint', null, { params: { no: old.单据编号 } }))
        : await registerPrint()
      if (!doc) return
      if (!old) { changeLine(); count.value = 1 }
      const labels = frameLabels(doc, await qrDataUrl(doc.二维码内容))
      const result = labels.length && await sendLabels(doc, doc.单据编号, labels, true, labelPaper.value)
      if (!result?.ok) throw new Error('请核对出纸情况，未出纸可从最近打印补打')
      const summary = tt('碳棒批次') + ' ' + doc.批次号 + ' · ' + copies(doc.张数)
      message.value = summary + ' · ' + (result.mode === 'station' ? tt('已提交打印') : tt('已调用本机打印'))
      try {
        await data(request.post(base + 'printed', null, { params: { no: doc.单据编号 } }))
      } catch {
        message.value += ' · ' + tt('打印次数未更新，请核对出纸情况')
      }
    } finally {
      await history().catch(() => { recent.value = [] })
    }
  })
}
onMounted(async () => {
  if (canQuery.value) await run(history)
  if (!native) woInput.value?.focus()
})
</script>

<style scoped>
:global(.frame-mix-check) { display: grid; gap: 12px; overflow-wrap: anywhere; }
:global(.frame-mix-check strong) { display: block; color: var(--el-text-color-primary); font-size: 17px; }
:global(.frame-mix-check div:last-child strong) { color: var(--el-color-primary); }
.frame-page { box-sizing: border-box; width: 100%; max-width: 560px; padding: 8px 12px 24px; margin: auto; color: var(--el-text-color-primary); overflow-wrap: anywhere; }
header, article, h3, .row { display: flex; align-items: center; gap: 8px; }
header, article, .quantity { justify-content: space-between; }
h2 { font-size: 19px; margin: 0; }
h3 { margin: 0 0 10px; font-size: 15px; }
h3 span { border-radius: 50%; width: 22px; line-height: 22px; text-align: center; background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
section { background: var(--el-bg-color); border: 1px solid var(--el-border-color-lighter); border-radius: 10px; margin-top: 10px; padding: 14px; }
article { padding: 10px 0; border-top: 1px solid var(--el-border-color-lighter); font-size: 14px; }
.row :deep(.el-button + .el-button) { margin-left: 0; }
.row :deep(.el-input) { min-width: 0; }
.el-select { margin-top: 10px; }
p, small, dt { color: var(--el-text-color-regular); font-weight: 400; font-size: 13px; line-height: 1.55; }
p { margin: 8px 0 0; }
article p { margin: 2px 0; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin: 12px 0 0; font-size: 14px; }
dd { margin: 0; text-align: right; font-weight: 600; }
.quantity { flex-wrap: wrap; }
.quantity small { text-align: right; }
.submit { width: 100%; margin-top: 10px; }
.summary, .success { color: var(--el-color-primary); }
.error { color: var(--el-color-danger); }
</style>
