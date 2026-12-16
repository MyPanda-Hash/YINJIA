<!--
  MobileSemiPrintDoc.vue — 手机扫码 · **半成品称重 · 打标(单据页)**(2026-12-05 新增)

  【用户口径(原话)】
  「半成品打印:就是在混料提交后,要根据混料单据号保存,就跳转到半成品打印对应单据的界面。
   也可以后面进入到半成品打未印单据进行,进入对应单据,进行称重后打印。」

  【2026-12-07 口径修订(用户原话)】
  「混料完成后,需要重新过秤的,不能手动填数。不是重新加一件,而是得到混料后的成品,
   称重提交就可以了。直接确认就提交了。只有一件就是混料bom表头的成品。」
  ⇒ 这一页不再是"一件一件地加":
    ① **一张混料单 = 一件成品**(混料物料清单表头的成品),称一次就完事,第二件由服务端拒绝;
    ② **重量只能取自电子秤** —— 页面上没有重量输入框、也没有「取秤值」中转,
       点「称重提交」就是拿秤上当前稳定读数落库(手填的口子已按用户口径删掉);
    ③ 落库即打这一件的标识卡(一件一张,热敏 75×100mm);
    ④ 称错了点「重新过秤」撤回那一件再称(已被半成品领料领走的不许撤回,服务端也挡)。

  【入口】
  · 扫码混料提交成功后自动跳到 `?docNo=<混料单号>`(见 MobileMixDoc.submit);
  · 也可以从「扫码混料 → 已完成」这张单的「去称重 / 打半成品标」点进来。

  【2026-12-11 改口径:物料水分在「称重提交」时填(必填)】
  「这个水分是混完料才能填的,需要修改一下填写位置。」
  ⇒ ① 混完料才测得出水分 ⇒ 这一格从「扫码混料 → 提交本锅」的工艺参数卡搬到本页,
        摆在过秤区(称重提交按钮上方);
     ② **必填**:不填不能称重提交(纸面《成型配料记录》要印这一格,以前选填、空着也放行);
     ③ 落库仍写 `wo_mixing_list.物料水分`(电脑端混料记录 / 纸面读同一列);
     ④ 已落库的值会回填(重新过秤、补打时不用再敲),服务端见不到新值就沿用库里那个。
-->
<template>
  <div class="sd">
    <div class="sd-top">
      <span class="sd-back" @click="goBack">‹</span>
      <div class="sd-head">
        <span class="sd-title">{{ tt('半成品称重 · 打标') }}</span>
        <span class="sd-sub2">{{ head.混料单号 || docNo }}</span>
      </div>
      <span class="sd-state" :class="{ done: allPrinted }">{{ pieces.length ? (allPrinted ? tt('已打印') : tt('待打印')) : tt('待称重') }}</span>
      <el-button class="sd-refresh" size="small" :loading="loading" @click="refresh">{{ tt('刷新') }}</el-button>
    </div>

    <div v-if="errText" class="sd-err">{{ errText }}</div>
    <div v-if="okText" class="sd-ok">{{ okText }}</div>
    <!-- 从扫码混料提交后自动跳过来:说一句"混料单已提交",并把回看/补打混料单的入口放在这里 -->
    <div v-if="fromMix" class="sd-ro">
      {{ tt('混料单已提交:把这一锅混出来的成品放上电子秤称一次,提交即打标识卡;要回看或补打混料单,点右边「混料单」') }}
      <el-button size="small" class="sd-ro-btn" @click="openMixDoc">{{ tt('混料单') }}</el-button>
    </div>

    <LabelPaperSelect v-model="labelPaper" />
    <section class="sd-card">
      <div class="sd-kv"><span>{{ tt('混料记录号') }}</span><b class="mono">{{ head.混料单号 || '—' }}</b></div>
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

    <!-- 称重区:一张混料单只有一件成品(混料物料清单表头的成品),重量只认电子秤 -->
    <section class="sd-card">
      <div class="sd-sec">
        <span>{{ tt('成品称重') }}</span>
        <span class="sd-sec-num">{{ pieces.length }}/1</span>
      </div>

      <div class="sd-scale" :class="{ live: scaleOk }">
        <div class="sd-scale-main">
          <span class="sd-scale-label">{{ tt('台车电子秤') }}</span>
          <span class="sd-scale-num">{{ scaleText }}</span>
          <span class="sd-scale-hint">{{ scaleHint }}</span>
        </div>
      </div>

      <!-- 没有输入框:点一下 = 拿秤上当前稳定读数落库并打这一件的标识卡 -->
      <!-- 2026-12-11 用户口径「这个水分是混完料才能填的」⇒ 物料水分从前一页(提交本锅)搬到这里:
           混完料过秤这一刻才测;必填(纸面《成型配料记录》要印这一格) -->
      <div class="sd-moist">
        <span class="sd-moist-lab"><i>*</i>{{ tt('物料水分') }}</span>
        <el-input
          v-model="moisture"
          size="large"
          clearable
          :disabled="!!piece"
          :placeholder="tt('如 8.5%（必填）')"
        />
      </div>
      <div v-if="!piece && !moistureOk" class="sd-qty-tip is-warn">
        {{ tt('物料水分必填：混完料才能测，测完填在这里（不填不能称重提交）') }}
      </div>

      <el-button
        v-if="!piece"
        class="sd-submit"
        type="primary"
        size="large"
        :loading="submitting"
        :disabled="!(liveQty > 0) || !moistureOk"
        @click="submitWeight"
      >
        {{ liveQty > 0 ? `${tt('称重提交')} ${fmtQty(liveQty)} ${head.计量单位 || 'kg'}` : tt('称重提交') }}
      </el-button>
      <div class="sd-qty-tip">
        <template v-if="!piece">
          {{ tt('把混料后的成品放上电子秤,读数稳定后点「称重提交」。本单只有一件(混料物料清单表头的成品),重量只取电子秤读数,不能手填。') }}
        </template>
        <template v-else>
          {{ tt('这一件成品已称重提交;要重新过秤,点下面「重新过秤」撤回后重称(标签作废)。') }}
        </template>
      </div>
      <div v-if="!piece && !scaleOk" class="sd-qty-tip is-warn">
        {{ tt('电子秤没有稳定读数:请确认秤已接通;本页不接受手工填写重量。') }}
      </div>
    </section>

    <!-- 本单成品(只有一件) -->
    <section class="sd-card">
      <div class="sd-sec">
        <span>{{ tt('本单成品') }}</span>
        <span class="sd-sec-num">{{ pieces.length }}</span>
      </div>
      <div v-if="!pieces.length" class="sd-empty">
        {{ tt('还没有称重:把混料后的成品放上电子秤,点「称重提交」') }}
      </div>
      <div v-for="p in pieces" :key="p.行id" class="sd-line" :class="{ 'is-printed': p.打印次数 > 0, 'is-issued': !!p.领料单号 }">
        <div class="sd-line-main">
          <div class="sd-line-name">
            {{ tt('成品') }}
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
          >{{ tt('重新过秤') }}</el-button>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
/**
 * 半成品称重 · 打标 · 单据页(2026-12-05;2026-12-07 按用户口径改成「单件成品」)。
 *
 * 版面与「混料单明细」(MobileMixDoc.vue)同一套卡片/行结构;两处刻意的差别:
 *  · **重量只认秤**:页面上没有输入框,点「称重提交」= 拿秤上当前稳定读数直接落库
 *    (用户口径「需要重新过秤的,不能手动填数」);
 *  · **一张混料单只有一件成品**(混料物料清单表头的成品):称一次就完事,
 *    第二件由 SemiPrintService.weigh 拒绝,前端连按钮都不再给。
 *
 * 打印走共用的 `business/semiLabelPrint.js`(它与「扫码混料 → 已完成 → 补打标识卡」是同一份),
 * 标签版式在 `business/semiLabel.js`。
 */
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import request from '@core/request'
import { tt } from '@/i18n'
import { errMsg } from '@/business/engine'
import { pieceSummary } from '@/business/semiLabel'
// 出纸逻辑与「扫码混料 → 已完成单据 → 补打标识卡」共用一份(见 business/semiLabelPrint.js)
import { printPieceLabels } from '@/business/semiLabelPrint'
import LabelPaperSelect from '@core/views/LabelPaperSelect.vue'
const labelPaper = ref('75x100')
import { scaleReadingOf, checkScaleReading, scaleDeviceIdOf, checkMoisture } from '@/business/mixScan'

const route = useRoute()
const router = useRouter()

const docNo = computed(() => String(route.query.docNo || '').trim())
/** 是否从「扫码混料」提交后自动跳来的(?from=mix):只影响顶部那句提示 */
const fromMix = computed(() => String(route.query.from || '') === 'mix')

const loading = ref(false)
const submitting = ref(false)
const printingId = ref(0)
const undoingId = ref(0)
const errText = ref('')
const okText = ref('')
const head = ref({})
const pieces = ref([])
/**
 * **物料水分**(2026-12-11 用户口径「这个水分是混完料才能填的」⇒ 从「提交本锅」搬到这一页)。
 *
 * <p>混完料的成品就在秤上,这一刻才测得出来;**必填** —— 不填「称重提交」点不亮
 * (纸面《成型配料记录》要印这一格)。落库由服务端写回 `wo_mixing_list.物料水分`。
 */
const moisture = ref('')
const moistureOk = computed(() => checkMoisture(moisture.value).ok)

const sum = computed(() => pieceSummary(pieces.value))
/** 这一单的成品(只有一件;还没称就是 null) */
const piece = computed(() => pieces.value[0] || null)
const allPrinted = computed(() => pieces.value.length > 0 && sum.value.未打印件数 === 0)

function fmtQty(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000)
}
function errTextOf(e) { return errMsg(e) || e?.response?.data?.message || e?.message || '' }

/**
 * 返回:从哪来退哪去(2026-12-08 起称重不再有独立入口页,现场是从「扫码混料 → 已完成单据」
 * 或提交成功跳进来的 ⇒ 退回混料列表;直接开链接(没有内部历史)时也回混料列表)。
 */
function goBack() {
  try {
    if (window.history.state && window.history.state.back) { router.back(); return }
  } catch { /* 老 WebView 读不到 history.state:走下面的兜底 */ }
  router.push('/panelx/list/MOBILE_MIX_SCAN')
}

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
watch(docNo, () => { head.value = {}; pieces.value = []; moisture.value = ''; errText.value = ''; okText.value = ''; load() })

async function load() {
  if (!docNo.value) { errText.value = tt('没有指定单据:请从「扫码混料 → 半成品称重 · 打标」列表点进来'); return }
  loading.value = true
  try {
    const res = await request.get('/px/semi/print/doc', { params: { docNo: docNo.value } })
    const d = res.data?.data || res.data || {}
    head.value = d
    pieces.value = Array.isArray(d.明细) ? d.明细 : []
    // 已落库的物料水分带回来(重新过秤/补打时不用再敲一遍);还没填过就留空等人填
    const m = String(d.物料水分 || '').trim()
    if (m) moisture.value = m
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

/**
 * **称重提交**(2026-12-07 用户口径:「不是重新加一件,而是得到混料后的成品,称重提交就可以了。
 * 直接确认就提交了。只有一件就是混料bom表头的成品」)。
 *
 * <p>点一下 = 拿秤上**当前稳定读数**直接落库(不经过任何输入框,页面上也没有输入框)+ 打这一件的标识卡;
 * 一张混料单只有一件成品,第二次点由服务端拒绝(见 {@code SemiPrintService.weigh})。
 * 出纸失败**不回滚称重**(货已经在库里了),提示点「补打」即可 —— 与混料单打印同一条口径。
 */
async function submitWeight() {
  const w = Number(liveQty.value)
  if (!(w > 0)) { errText.value = tt('电子秤还没有稳定读数'); return }
  // 2026-12-11:物料水分**必填**(用户口径「混完料才能填」⇒ 混完料过秤这一刻才测得到)
  const m = checkMoisture(moisture.value)
  if (!m.ok) {
    errText.value = m.reason === 'too-long'
      ? tt('物料水分最多 30 个字符')
      : tt('物料水分必填：混完料才能测，测完填在这里（不填不能称重提交）')
    return
  }
  submitting.value = true
  errText.value = ''
  okText.value = ''
  try {
    const res = await request.post('/px/semi/print/weigh', {
      混料单号: docNo.value,
      重量: w,
      物料水分: m.value,
      来源: 'MIX',
    })
    const saved = res.data?.data || res.data || {}
    await load()
    okText.value = `${tt('已称重提交')} · ${fmtQty(saved.重量)} ${head.value.计量单位 || 'kg'}`
      + ` · ${tt('物料水分')} ${saved.物料水分 || m.value}`
    const one = pieces.value.find((p) => Number(p.行id) === Number(saved.行id)) || piece.value
    if (one) {
      const r = await printPieceLabels({ paper: labelPaper.value, docNo: docNo.value, head: head.value, pieces: [one] })
      if (!r.ok) errText.value = tt('已记录称重,但标识卡没打出来:请点这一件的「补打」')
      else await load()
    }
  } catch (e) {
    errText.value = errTextOf(e) || tt('称重提交失败')
  } finally {
    submitting.value = false
  }
}

/** 重新过秤(称错重量):撤回这一件再称;已被半成品领料领走的不给删(服务端也挡) */
async function undoOne(p) {
  try {
    await ElMessageBox.confirm(
      `${tt('撤回这件成品')}(${fmtQty(p.重量)} ${head.value.计量单位 || 'kg'})${tt('吗?标签作废,可重新过秤。')}`,
      tt('重新过秤'),
      { type: 'warning', confirmButtonText: tt('撤回'), cancelButtonText: tt('取消') },
    )
  } catch { return }
  undoingId.value = p.行id
  try {
    await request.post('/px/semi/print/undo', { 行id: p.行id })
    await load()
    okText.value = tt('已撤回,可以重新过秤')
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

/**
 * 打印标识卡(一件一页)—— 出纸逻辑在 `business/semiLabelPrint.js`,
 * 与「扫码混料 → 已完成单据 → 补打标识卡」共用同一份,保证两处纸张一模一样。
 *
 * <p>🔴 2026-12-06 用户口径:「后面补打印的都是第一次生成的重量」——
 * 标签上的**批次 / 生产日期 / 重量**全部取**这一件自己落库的值**,补打只重出纸、不改任何一个数。
 */
async function printPieces(list, { silent = false } = {}) {
  const items = (Array.isArray(list) ? list : []).filter(Boolean)
  if (!items.length) return
  const r = await printPieceLabels({ paper: labelPaper.value, docNo: docNo.value, head: head.value, pieces: items })
  if (!r.ok) {
    if (!silent) errText.value = tt('打印没能调起:请检查本机打印通道')
    return
  }
  if (!silent) {
    okText.value = `${tt('已打印')} ${r.count} ${tt('张标签')}`
    setTimeout(() => load(), 800)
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
  if (scaleOk.value) return tt('读数稳定,可以称重提交')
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

/* 物料水分(2026-12-11 从「提交本锅」搬来,必填):与工艺参数行的写法一致 —— 左标签右控件 */
.sd-moist { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.sd-moist-lab { flex: none; width: 76px; font-size: 13px; color: var(--el-text-color-secondary); }
.sd-moist-lab i { font-style: normal; color: var(--el-color-danger); margin-right: 2px; }
.sd-moist :deep(.el-input) { flex: 1; min-width: 0; }

/* 称重提交:整宽大按钮 —— 现场戴手套点,别靠小按钮 */
.sd-submit { width: 100%; height: 52px; font-size: 17px; font-weight: 600; }
.sd-qty-tip { margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.6; }
.sd-qty-tip.is-warn { color: var(--el-color-warning-dark-2); }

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
