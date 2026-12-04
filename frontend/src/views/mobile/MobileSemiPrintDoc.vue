<!--
  MobileSemiPrintDoc.vue — 手机扫码 · **半成品打印(单据页)**(2026-12-05 新增)

  【用户口径(原话)】
  「半成品打印:就是在混料提交后,要根据混料单据号保存,就跳转到半成品打印对应单据的界面。
   也可以后面进入到半成品打未印单据进行,进入对应单据,进行称重后打印。」

  ⇒ 本页是"对应单据的界面":
    ① 抬头 = 混料单(混料单号 / 工单 / 产品 / 批次 / 投料合计);
    ② 称重区 = 电子秤实时读数(与扫码混料同一台秤)+ **一件一件地加**;
    ③ 每加一件 = 一张标签(一件一页,热敏 70×45mm),`称重后自动打印` 默认打开;
    ④ 件列表可**补打印**、可**撤回**(称错重量),已被半成品领料领走的件不许撤回。

  【入口】
  · 扫码混料提交成功后自动跳到 `?docNo=<混料单号>`(见 MobileMixDoc.submit);
  · 也可以从「半成品打印」列表的未打印/已打印组点进来(同一个地址)。

  【为什么不做"件数校验"】
  半成品件数是现场数出来的,不是按排产数量算的 —— 系统只记"称了几件、每件多重",
  不猜应该有几件;所以这一页永远可以继续加件,也没有"提交"这个动作(称一件就落库一件)。
-->
<template>
  <div class="sd">
    <div class="sd-top">
      <span class="sd-back" @click="goBack">‹</span>
      <div class="sd-head">
        <span class="sd-title">{{ tt('半成品称重 · 打标') }}</span>
        <span class="sd-sub2">{{ head.混料单号 || docNo }}</span>
      </div>
      <span class="sd-state" :class="{ done: allPrinted }">{{ allPrinted ? tt('已打印') : tt('待打印') }}</span>
      <el-button class="sd-refresh" size="small" :loading="loading" @click="refresh">{{ tt('刷新') }}</el-button>
    </div>

    <div v-if="errText" class="sd-err">{{ errText }}</div>
    <div v-if="okText" class="sd-ok">{{ okText }}</div>
    <!-- 从扫码混料提交后自动跳过来:说一句"混料单已提交",并把回看/补打混料单的入口放在这里 -->
    <div v-if="fromMix" class="sd-ro">
      {{ tt('混料单已提交:本页按这一锅逐件称重打标签;要回看或补打混料单,点右边「混料单」') }}
      <el-button size="small" class="sd-ro-btn" @click="openMixDoc">{{ tt('混料单') }}</el-button>
    </div>

    <section class="sd-card">
      <div class="sd-kv"><span>{{ tt('混料单号') }}</span><b class="mono">{{ head.混料单号 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('工单号') }}</span><b>{{ head.工单号 || '—' }}<i v-if="head.工单行号"> #{{ head.工单行号 }}</i></b></div>
      <div class="sd-kv"><span>{{ tt('产品') }}</span><b>{{ head.产品名称 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ head.产品编码 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('规格型号') }}</span><b>{{ head.规格型号 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('批次号') }}</span><b class="mono">{{ head.批次号 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('计量单位') }}</span><b>{{ head.计量单位 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('投料合计') }}</span><b class="num">{{ fmtQty(head.投料合计) }}</b></div>
      <div class="sd-kv"><span>{{ tt('件数') }}</span><b class="num">{{ sum.件数 }}</b></div>
      <div class="sd-kv"><span>{{ tt('件重合计') }}</span><b class="num">{{ fmtQty(sum.件重合计) }}</b></div>
    </section>

    <!-- 称重区 -->
    <section class="sd-card">
      <div class="sd-sec">
        <span>{{ tt('称重 · 加一件') }}</span>
        <span v-if="sum.未打印件数" class="sd-sec-num">{{ tt('待打') }} {{ sum.未打印件数 }}</span>
      </div>

      <div class="sd-scale" :class="{ live: scaleOk }">
        <div class="sd-scale-main">
          <span class="sd-scale-label">{{ tt('台车电子秤') }}</span>
          <span class="sd-scale-num">{{ scaleText }}</span>
          <span class="sd-scale-hint">{{ scaleHint }}</span>
        </div>
        <el-button size="small" :disabled="!(liveQty > 0)" @click="useScale">{{ tt('取秤值') }}</el-button>
      </div>

      <div class="sd-row">
        <el-input-number
          v-model="weight"
          :min="0"
          :step="0.01"
          :precision="3"
          :controls="false"
          :value-on-clear="null"
          size="large"
          class="sd-weight"
          :placeholder="tt('本件重量')"
        />
        <span class="sd-unit">{{ head.计量单位 || 'kg' }}</span>
        <el-button type="primary" size="large" :loading="adding" :disabled="!(Number(weight) > 0)" @click="addPiece">
          {{ tt('称重加一件') }}
        </el-button>
      </div>
      <div class="sd-qty-tip">
        {{ tt('优先用电子秤实时读数(点「取秤值」);秤没接通时可直接手填本件重量') }}
      </div>
      <el-checkbox v-model="autoPrint" class="sd-auto">{{ tt('称重后自动打印这一件的标签') }}</el-checkbox>
    </section>

    <!-- 件列表 -->
    <section class="sd-card">
      <div class="sd-sec">
        <span>{{ tt('已称的件') }}</span>
        <span class="sd-sec-num">{{ pieces.length }}</span>
      </div>
      <div v-if="!pieces.length" class="sd-empty">
        {{ tt('还没有称过任何一件:把半成品放上电子秤,点「称重加一件」') }}
      </div>
      <div v-for="p in pieces" :key="p.行id" class="sd-line" :class="{ 'is-printed': p.打印次数 > 0, 'is-issued': !!p.领料单号 }">
        <div class="sd-line-main">
          <div class="sd-line-name">
            {{ tt('第') }} {{ p.序号 }} {{ tt('件') }}
            <span v-if="p.领料单号" class="sd-tag">{{ tt('已领') }} {{ p.领料单号 }}</span>
            <span v-else-if="p.打印次数 > 0" class="sd-tag ok">{{ tt('已打印') }} ×{{ p.打印次数 }}</span>
            <span v-else class="sd-tag warn">{{ tt('未打印') }}</span>
          </div>
          <div class="sd-line-meta mono">{{ p.二维码内容 || head.批次号 || '—' }}</div>
        </div>
        <div class="sd-line-w">
          <b class="num">{{ fmtQty(p.重量) }}</b><i>{{ head.计量单位 || 'kg' }}</i>
        </div>
        <div class="sd-line-btns">
          <el-button size="small" type="primary" plain :loading="printingId === p.行id" @click="printOne(p)">
            {{ p.打印次数 > 0 ? tt('补打') : tt('打印') }}
          </el-button>
          <el-button
            v-if="!p.领料单号"
            size="small"
            :loading="undoingId === p.行id"
            @click="undoOne(p)"
          >{{ tt('撤回') }}</el-button>
        </div>
      </div>

      <div v-if="sum.未打印件数 > 1" class="sd-batch">
        <el-button size="large" class="sd-batch-btn" :loading="printingAll" @click="printAllPending">
          {{ tt('打印全部未打印件') }}({{ sum.未打印件数 }})
        </el-button>
      </div>
    </section>
  </div>
</template>

<script setup>
/**
 * 半成品打印 · 单据页(2026-12-05)。
 *
 * 版面与「混料单明细」(MobileMixDoc.vue)同一套卡片/行结构;两处刻意的差别:
 *  · 数量**允许手填**(秤不在旁边的兜底),混料页是只认秤 —— 理由是标签上的重量现场能肉眼核对;
 *  · 没有"提交"动作:称一件就落库一件(见 SemiPrintService.weigh 的注释)。
 *
 * 打印走**本机打印层**(core/panel/printChannel):标签版式在 business/semiLabel.js,
 * 不进「自动打印」站点的 PRINT_TYPES —— 那边代理还没有标签绘制分支。
 */
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as QRCodeMod from 'qrcode'
import request from '@core/request'
import { tt } from '@/i18n'
import { errMsg } from '@/business/engine'
import { printInPage } from '@core/panel/printChannel'
import { buildLabel, semiLabelHtml, pieceSummary, qrTextOf, LABEL_TITLE } from '@/business/semiLabel'
import { scaleReadingOf, checkScaleReading, scaleDeviceIdOf } from '@/business/mixScan'

const route = useRoute()
const router = useRouter()

const docNo = computed(() => String(route.query.docNo || '').trim())
/** 是否从「扫码混料」提交后自动跳来的(?from=mix):只影响顶部那句提示 */
const fromMix = computed(() => String(route.query.from || '') === 'mix')

const loading = ref(false)
const adding = ref(false)
const printingId = ref(0)
const printingAll = ref(false)
const undoingId = ref(0)
const errText = ref('')
const okText = ref('')
const head = ref({})
const pieces = ref([])
/** 本件重量:null = 还没填(显示占位符,不显示 0.000) */
const weight = ref(null)
const autoPrint = ref(true)

const sum = computed(() => pieceSummary(pieces.value))
const allPrinted = computed(() => pieces.value.length > 0 && sum.value.未打印件数 === 0)

function fmtQty(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000)
}
function errTextOf(e) { return errMsg(e) || e?.response?.data?.message || e?.message || '' }
function goBack() { router.push('/panelx/list/MOBILE_SEMI_PRINT') }

/** 回看/补打这张混料单(混料单明细页 ?docNo=) */
function openMixDoc() {
  router.push({ path: '/panelx/list/MOBILE_MIX_SCAN/doc', query: { docNo: docNo.value } })
}

onMounted(() => { load(); startScalePolling() })
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  load()
  if (!scaleTimer) startScalePolling()
})
onDeactivated(() => stopScalePolling())
onBeforeUnmount(() => stopScalePolling())
watch(docNo, () => { head.value = {}; pieces.value = []; errText.value = ''; okText.value = ''; load() })

async function load() {
  if (!docNo.value) { errText.value = tt('没有指定单据:请从「扫码混料 → 半成品称重 · 打标」列表点进来'); return }
  loading.value = true
  try {
    const res = await request.get('/px/semi/print/doc', { params: { docNo: docNo.value } })
    const d = res.data?.data || res.data || {}
    head.value = d
    pieces.value = Array.isArray(d.明细) ? d.明细 : []
  } catch (e) {
    errText.value = errTextOf(e) || tt('加载单据失败')
  } finally {
    loading.value = false
  }
}

async function refresh() {
  okText.value = ''
  await load()
  if (!errText.value) {
    okText.value = tt('已刷新')
    setTimeout(() => { if (okText.value === tt('已刷新')) okText.value = '' }, 1500)
  }
}

/** 把当前稳定的秤值填进重量框(只填不落库:人还要看一眼) */
function useScale() {
  if (liveQty.value > 0) weight.value = liveQty.value
}

/** 称重加一件 → 可选自动打印这一件的标签 */
async function addPiece() {
  const w = Number(weight.value)
  if (!(w > 0)) { errText.value = tt('重量要大于 0'); return }
  adding.value = true
  errText.value = ''
  okText.value = ''
  try {
    const res = await request.post('/px/semi/print/weigh', {
      混料单号: docNo.value,
      重量: w,
      来源: 'MIX',
    })
    const saved = res.data?.data || res.data || {}
    weight.value = null
    await load()
    okText.value = `${tt('已加一件')} · ${tt('第')} ${saved.序号 || ''} ${tt('件')} · ${fmtQty(saved.重量)} ${head.value.计量单位 || 'kg'}`
    if (autoPrint.value) {
      const piece = pieces.value.find((p) => Number(p.行id) === Number(saved.行id))
      if (piece) await printPieces([piece], { silent: true })
    }
  } catch (e) {
    errText.value = errTextOf(e) || tt('加件失败')
  } finally {
    adding.value = false
  }
}

/** 撤回一件(称错):已被领走的不给删(服务端也挡) */
async function undoOne(p) {
  try {
    await ElMessageBox.confirm(
      `${tt('确定撤回')} ${tt('第')} ${p.序号} ${tt('件')}(${fmtQty(p.重量)})${tt('吗?标签作废,可重新称。')}`,
      tt('撤回一件'),
      { type: 'warning', confirmButtonText: tt('撤回'), cancelButtonText: tt('取消') },
    )
  } catch { return }
  undoingId.value = p.行id
  try {
    await request.post('/px/semi/print/undo', { 行id: p.行id })
    await load()
    okText.value = tt('已撤回一件')
  } catch (e) {
    errText.value = errTextOf(e) || tt('撤回失败')
  } finally {
    undoingId.value = 0
  }
}

async function printOne(p) {
  printingId.value = p.行id
  try {
    await printPieces([p], {})
  } finally {
    printingId.value = 0
  }
}

async function printAllPending() {
  const pending = pieces.value.filter((p) => !(Number(p.打印次数) > 0))
  if (!pending.length) return
  printingAll.value = true
  try {
    await printPieces(pending, {})
  } finally {
    printingAll.value = false
  }
}

/**
 * 打印若干件的标签:**一件一页**(semiLabel.semiLabelHtml),打完逐件累加打印次数。
 *
 * <p>🔴 2026-12-06 用户口径:「后面补打印的都是第一次生成的重量」——
 * 标签上的**批次 / 生产日期 / 重量**全部取**这一件自己落库的值**(称重那次写进去的),
 * 补打印只重出纸、不改任何一个数。件上没有码的老件才按抬头 + 本件重量现算。
 *
 * <p>打印失败不回滚业务:件已经在库里了,提示一下重打即可(与混料单打印同一条口径)。
 */
async function printPieces(list, { silent = false } = {}) {
  const items = (Array.isArray(list) ? list : []).filter(Boolean)
  if (!items.length) return
  const at = nowText()
  const labels = []
  for (const p of items) {
    const batch = String(p.批次号 || head.value.批次号 || '').trim()
    const qrText = String(p.二维码内容 || '').trim()
      || qrTextOf(head.value.产品编码, batch, p.重量)
    const qrImage = await qrDataUrl(qrText)
    // 件上的 批次号/生产日期 优先(补打印保持第一次称重那天),老件才回落到抬头/当天
    labels.push(buildLabel({ ...p, 二维码内容: qrText }, head.value, { qrImage, at }))
  }
  const html = semiLabelHtml(labels)
  const ok = printInPage(`${LABEL_TITLE} ${docNo.value}`, html)
  if (!ok) {
    if (!silent) errText.value = tt('打印没能调起:请检查本机打印通道')
    return
  }
  // 出纸后累加每件的打印次数(失败不影响出纸,只影响"待打/已打"的判据)
  for (const p of items) {
    request.post('/px/semi/print/printed', { 行id: p.行id }).catch(() => {})
    p.打印次数 = (Number(p.打印次数) || 0) + 1
  }
  if (!silent) {
    okText.value = `${tt('已打印')} ${items.length} ${tt('张标签')}`
    setTimeout(() => load(), 800)
  }
}

function nowText() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 标签二维码图(dataURL):与打印站点同一个 qrcode 库,失败就退化成"只有文字" */
async function qrDataUrl(text) {
  const content = String(text || '').trim()
  if (!content) return ''
  try {
    const lib = typeof QRCodeMod?.toDataURL === 'function'
      ? QRCodeMod
      : (typeof QRCodeMod?.default?.toDataURL === 'function' ? QRCodeMod.default : null)
    if (!lib) return ''
    return await lib.toDataURL(content, { margin: 0, width: 220, errorCorrectionLevel: 'M' })
  } catch {
    return ''
  }
}

// ═══════════ 电子秤(与扫码混料同一台:数采 /dc/monitor) ═══════════

const scaleVal = ref(0)
const scaleOk = ref(false)
const prevScale = ref(null)
const scaleDeviceId = ref(null)
let scaleTimer = null

const liveQty = computed(() => (scaleOk.value && scaleVal.value > 0 ? scaleVal.value : 0))
const scaleText = computed(() => (scaleVal.value > 0 ? `${fmtQty(scaleVal.value)} kg` : '—'))
const scaleHint = computed(() => {
  if (scaleOk.value) return tt('读数稳定，可取秤值')
  if (scaleVal.value <= 0) return tt('等待称重')
  return tt('读数跳动中')
})

function applyReading(payload) {
  const reading = scaleReadingOf(payload)
  if (!reading) return 0
  const chk = checkScaleReading(reading, prevScale.value)
  prevScale.value = reading
  scaleVal.value = reading.value > 0 ? reading.value : 0
  scaleOk.value = chk.ok
  return chk.ok ? chk.value : 0
}

async function readScale() {
  try {
    if (scaleDeviceId.value == null) {
      const first = (await request.get('/dc/monitor')).data
      const body = first?.data || first
      const id = scaleDeviceIdOf(body)
      if (!id || Number(body?.deviceId) === id) {
        scaleDeviceId.value = id || 0
        return applyReading(body)
      }
      scaleDeviceId.value = id
    }
    if (!scaleDeviceId.value) return applyReading(null)
    const res = (await request.get('/dc/monitor', { params: { deviceId: scaleDeviceId.value } })).data
    return applyReading(res?.data || res)
  } catch {
    scaleOk.value = false
    return 0
  }
}

function startScalePolling() {
  stopScalePolling()
  readScale()
  scaleTimer = setInterval(readScale, 1000)
}
function stopScalePolling() {
  if (scaleTimer) clearInterval(scaleTimer)
  scaleTimer = null
}
</script>

<style scoped>
/* 版面与混料单明细(MobileMixDoc.vue)同一套卡片与行结构 */
.sd {
  box-sizing: border-box; display: flex; flex-direction: column;
  width: 100%; max-width: 1180px; margin: 0 auto; padding: 0 0 16px;
  background: var(--el-bg-color-page); min-height: calc(100vh - 130px);
}
.sd * { box-sizing: border-box; }
.sd-top {
  position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 8px;
  height: 48px; padding: 0 12px;
  background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter);
}
.sd-back { flex: none; width: 28px; font-size: 24px; line-height: 1; color: var(--el-text-color-regular); cursor: pointer; user-select: none; }
.sd-head { display: flex; flex-direction: column; min-width: 0; }
.sd-title { font-size: 16px; font-weight: 600; }
.sd-sub2 { font-size: 11px; color: var(--el-text-color-secondary); }
.sd-state { margin-left: auto; padding: 0 8px; border-radius: 4px; font-size: 12px; background: var(--el-color-warning-light-8); color: var(--el-color-warning-dark-2); }
.sd-state.done { background: var(--el-color-success-light-8); color: var(--el-color-success-dark-2); }
.sd-refresh { flex: none; margin-left: 6px; }

.sd-card { margin: 10px 12px 0; padding: 12px; background: var(--el-bg-color); border-radius: 8px; border: 1px solid var(--el-border-color-lighter); }
.sd-sec { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.sd-sec-num { min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center; background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px; font-weight: 400; }

.sd-kv { display: flex; align-items: baseline; gap: 8px; padding: 2px 0; font-size: 13px; }
.sd-kv > span { width: 76px; flex: none; color: var(--el-text-color-secondary); }
.sd-kv > b { font-weight: 500; min-width: 0; word-break: break-all; }
.sd-kv > b i { font-style: normal; color: var(--el-text-color-secondary); }

.sd-scale { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; padding: 8px 10px; border-radius: 6px; background: var(--el-fill-color-lighter); border-left: 3px solid var(--el-color-warning); }
.sd-scale.live { border-left-color: var(--el-color-success); }
.sd-scale-main { display: flex; align-items: baseline; gap: 8px; flex: 1; min-width: 0; flex-wrap: wrap; }
.sd-scale-label { font-size: 12px; color: var(--el-text-color-secondary); white-space: nowrap; }
.sd-scale-num { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.sd-scale-hint { font-size: 11px; color: var(--el-text-color-secondary); white-space: nowrap; }

.sd-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sd-weight { flex: 1 1 130px; min-width: 110px; }
.sd-row :deep(.el-button) { height: 44px; min-width: 72px; margin-left: 0; }
.sd-row :deep(.el-input__wrapper) { min-height: 44px; }
.sd-row :deep(.el-input__inner) { font-size: 16px; }
.sd-unit { flex: none; font-size: 13px; color: var(--el-text-color-secondary); }
.sd-qty-tip { margin-top: 6px; font-size: 11px; color: var(--el-text-color-secondary); line-height: 1.5; }
.sd-auto { margin-top: 6px; }

.sd-line { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 6px 0; border-bottom: 1px dashed var(--el-border-color-lighter); }
.sd-line:last-child { border-bottom: 0; }
.sd-line.is-issued { opacity: .72; }
.sd-line-main { flex: 1; min-width: 0; }
.sd-line-name { font-size: 14px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sd-line-meta { margin-top: 2px; font-size: 11px; color: var(--el-text-color-secondary); word-break: break-all; }
.sd-tag { padding: 0 6px; border-radius: 8px; font-size: 10px; line-height: 16px; background: var(--el-fill-color); color: var(--el-text-color-secondary); }
.sd-tag.ok { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.sd-tag.warn { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.sd-line-w { flex: none; min-width: 86px; text-align: right; }
.sd-line-w b { font-size: 18px; font-variant-numeric: tabular-nums; }
.sd-line-w i { font-style: normal; font-size: 11px; color: var(--el-text-color-secondary); margin-left: 3px; }
.sd-line-btns { flex: none; display: flex; flex-direction: column; gap: 4px; }

.sd-batch { margin-top: 10px; }
.sd-batch-btn { width: 100%; }

.sd-empty { padding: 16px 0; text-align: center; font-size: 13px; color: var(--el-text-color-secondary); line-height: 1.6; }
/* 提交后跳过来的提示条(带一个「混料单」回看入口) */
.sd-ro { display: flex; align-items: center; gap: 8px; margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5; background: var(--el-color-info-light-9); color: var(--el-color-info-dark-2); }
.sd-ro-btn { flex: none; margin-left: auto; }
.sd-err, .sd-ok { margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5; }
.sd-err { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.sd-ok { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace; }
.num { font-variant-numeric: tabular-nums; }

@media (max-width: 480px) {
  .sd-line-btns { flex-direction: row; }
}
</style>
