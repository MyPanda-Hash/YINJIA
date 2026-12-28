<!-- 每锅可分次复称。最终确认累计净重只生成一件成品。 -->
<template>
  <div class="sd">
    <div class="sd-top">
      <span class="sd-back" @click="goBack">‹</span>
      <div class="sd-head">
        <span class="sd-title">{{ tt('半成品称重 · 打标') }}</span>
        <span class="sd-sub2">{{ head.混料单号 || docNo }}</span>
      </div>
      <span class="sd-state" :class="{ done: allPrinted }">{{ pieces.length ? (allPrinted ? tt('已打印') : tt('待打印')) : tt('待称重') }}</span>
      <el-button class="sd-refresh" size="small" :loading="loading" :disabled="busy" @click="refresh">{{ tt('刷新') }}</el-button>
    </div>

    <div v-if="errText" class="sd-err">{{ errText }}</div>
    <div v-if="okText" class="sd-ok">{{ okText }}</div>
    <!-- 从扫码混料提交后自动跳过来:说一句"混料单已提交",并把回看/补打混料单的入口放在这里 -->
    <div v-if="fromMix" class="sd-ro">
      {{ tt('混料单已提交。可分次复称，全部称完后按累计净重打标。') }}
      <el-button size="small" class="sd-ro-btn" @click="openMixDoc">{{ tt('混料单') }}</el-button>
    </div>

    <LabelPaperSelect v-model="labelPaper" :disabled="busy" />
    <section class="sd-card">
      <div class="sd-kv"><span>{{ tt('混料记录号') }}</span><b class="mono">{{ head.混料单号 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('工单号') }}</span><b>{{ head.工单号 || '—' }}<i v-if="head.工单行号"> #{{ head.工单行号 }}</i></b></div>
      <div class="sd-kv"><span>{{ tt('产品') }}</span><b>{{ head.产品名称 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ head.产品编码 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('规格型号') }}</span><b>{{ head.规格型号 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('批次号') }}</span><b class="mono">{{ head.批次号 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('计量单位') }}</span><b>{{ head.计量单位 || '—' }}</b></div>
      <div class="sd-kv"><span>{{ tt('投料合计') }}</span><b class="num">{{ fmtQty(head.投料合计) }} kg</b></div>
      <div class="sd-kv"><span>{{ tt('件数') }}</span><b class="num">{{ sum.件数 }}</b></div>
      <div class="sd-kv"><span>{{ tt('件重合计') }}</span><b class="num">{{ fmtQty(sum.件重合计) }} kg</b></div>
    </section>

    <section class="sd-card">
      <div class="sd-sec">
        <span>{{ tt('本锅复称') }}</span>
        <span v-if="weigh.rows.length" class="sd-sec-num">{{ weigh.rows.length }} {{ tt('秤次') }}</span>
      </div>
      <div class="sd-totals">
        <div><span>{{ tt('累计净重') }}</span><b>{{ fmtQty(weigh.total || sum.件重合计) }} kg</b></div>
        <div v-if="!piece || weigh.rows.length">
          <span>{{ tt('投料合计减复称合计') }}</span><b>{{ fmtQty(weigh.difference) }} kg</b>
        </div>
      </div>
      <details v-if="weigh.rows.length" class="sd-history">
        <summary>{{ tt('称量明细') }} · {{ tt('上一秤') }} {{ fmtQty(weigh.last.重量) }} kg</summary>
        <div v-for="(r, i) in weigh.rows" :key="r.行id">
          <strong>#{{ i + 1 }} · {{ fmtQty(r.重量) }} kg</strong>
          <span>{{ r.称量人 }} {{ r.称量时间 }}</span>
        </div>
      </details>
      <template v-if="!piece">
        <div class="sd-scale" :class="{ live: scaleOk }">
          <div class="sd-scale-main">
            <ScalePicker :disabled="busy" @select="selectScale" />
            <span class="sd-scale-num">{{ scaleText }}</span>
            <span class="sd-scale-hint">{{ scaleHint }}</span>
          </div>
        </div>
        <el-button class="sd-submit" type="primary" plain size="large" :loading="appending"
                   :disabled="!canAppend" @click="appendWeight">
          {{ tt('记入本秤') }} {{ liveQty > 0 ? fmtQty(liveQty) + ' kg' : '' }}
        </el-button>
        <el-button v-if="weigh.last" class="sd-remove" type="danger" link :disabled="busy || loading" @click="removeLast">
          {{ tt('撤回上一秤') }} {{ fmtQty(weigh.last.重量) }} kg
        </el-button>
        <div v-if="scaleVal == null" class="sd-qty-tip is-warn">
          {{ tt('本页不接受手工填写重量，请等待读秤恢复。') }}
        </div>
        <div v-else class="sd-qty-tip">
          {{ tt('每份只称净重，重量不能手填。每次点「记入本秤」，全部称完再确认。') }}
        </div>
      </template>
      <div class="sd-moist">
        <span class="sd-moist-lab"><i>*</i>{{ tt('物料水分') }}</span>
        <el-input v-model="moisture" size="large" clearable maxlength="30" :disabled="!!piece || busy"
                  :placeholder="tt('如 8.5%（必填）')" />
      </div>
      <div v-if="!piece && !moistureOk" class="sd-qty-tip is-warn">
        {{ tt('物料水分必填：混完料才能测，测完填在这里（不填不能称重提交）') }}
      </div>
      <el-button v-if="!piece" class="sd-submit" type="primary" size="large" :loading="submitting"
                 :disabled="!weigh.ready || !moistureOk || busy || loading" @click="submitWeight">
        {{ tt('确认整锅并打标') }} {{ weigh.ready ? fmtQty(weigh.total) + ' kg' : '' }}
      </el-button>
      <div v-else class="sd-qty-tip">
        {{ tt('这一件成品已称重提交;要重新过秤,点下面「重新过秤」撤回后重称(标签作废)。') }}
      </div>
    </section>

    <!-- 本单成品(只有一件) -->
    <section class="sd-card">
      <div class="sd-sec">
        <span>{{ tt('本单成品') }}</span>
        <span class="sd-sec-num">{{ pieces.length }}</span>
      </div>
      <div v-if="!pieces.length" class="sd-empty">
        {{ tt('整锅确认后生成一件成品，可选择打印张数。') }}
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
          <el-button size="small" type="primary" plain :disabled="busy || loading" :loading="printingId === p.行id" @click="printOne(p)">
            {{ p.打印次数 > 0 ? tt('补打') : tt('打印') }}
          </el-button>
          <el-button
            v-if="!p.领料单号"
            size="small"
            :disabled="busy || loading" :loading="undoingId === p.行id"
            @click="undoOne(p)"
          >{{ tt('重新过秤') }}</el-button>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
/**
 * 称量草稿与成品都按当前混料记录号读取。确认后打印仍复用标签模块。
 */
import { computed, onActivated, onMounted, ref, watch } from 'vue'
import ScalePicker from './ScalePicker.vue'
import { useMixScale } from './useMixScale'
import { reweighState, weighError } from '@/business/mixWeighing'
import { finishRequestId } from '@/business/finishLabel'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import request from '@core/request'
import { tt } from '@/i18n'
import { fmtWeight as fmtQty } from '@/business/mobileWeight'
import { errMsg, unwrapStrict } from '@/business/engine'
import { pieceSummary } from '@/business/semiLabel'
// 出纸逻辑与「扫码混料 → 已完成单据 → 补打标识卡」共用一份(见 business/semiLabelPrint.js)
import { askLabelCopies, printPieceLabels } from '@/business/semiLabelPrint'
import LabelPaperSelect from '@core/views/LabelPaperSelect.vue'
import { useLabelPaper } from '@core/ui/useLabelPaper'
const labelPaper = useLabelPaper()
import { checkMoisture, round4 } from '@/business/mixScan'

const route = useRoute()
const router = useRouter()

const docNo = computed(() => String(route.query.docNo || '').trim())
/** 是否从「扫码混料」提交后自动跳来的(?from=mix):只影响顶部那句提示 */
const fromMix = computed(() => String(route.query.from || '') === 'mix')

const loading = ref(false)
const submitting = ref(false)
const appending = ref(false)
const removing = ref(false)
const printingId = ref(0)
const undoingId = ref(0)
const errText = ref('')
const okText = ref('')
const head = ref({})
const pieces = computed(() => Array.isArray(head.value.明细) ? head.value.明细 : [])
const weigh = computed(() => reweighState(head.value))
const busy = computed(() => !!(appending.value || removing.value || submitting.value || printingId.value || undoingId.value))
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
const { selectScale, scaleVal, scaleOk, scaleHint, sample, markUsed } = useMixScale(computed(() => !!docNo.value && !piece.value))
const liveQty = computed(() => scaleOk.value ? round4(scaleVal.value) : 0)
const scaleText = computed(() => scaleVal.value != null ? fmtQty(scaleVal.value) + ' kg' : '—')
const canAppend = computed(() => !!head.value.混料单号 && !piece.value && !loading.value && !busy.value && liveQty.value > 0)

function errTextOf(e) { return weighError(errMsg(e), tt) }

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

let version = 0
let retry = null
onMounted(load)
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  load()
})
watch(docNo, () => {
  head.value = {}
  moisture.value = ''
  errText.value = ''
  okText.value = ''
  retry = null
  load()
})

async function load() {
  const current = ++version
  if (!docNo.value) {
    loading.value = false
    errText.value = tt('没有指定单据:请从「扫码混料 → 半成品称重 · 打标」列表点进来')
    return false
  }
  loading.value = true
  errText.value = ''
  try {
    const res = await request.get('/px/semi/print/doc', { params: { docNo: docNo.value } })
    if (current !== version) return false
    const d = unwrapStrict(res)
    head.value = d
    const m = String(d.物料水分 || '').trim()
    if (m && (piece.value || !moisture.value)) moisture.value = m
    return true
  } catch (e) {
    if (current === version) {
      head.value = {}
      errText.value = errTextOf(e) || tt('加载单据失败')
    }
    return false
  } finally {
    if (current === version) loading.value = false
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
 * 网络重试沿用同一请求号，后端还会校验前一次称量的行号，防止不同设备在同一锅重复记秤。
 */
async function appendWeight() {
  const snapshot = sample()
  if (!snapshot || !canAppend.value) return
  const w = Number(liveQty.value)
  const last = weigh.value.last?.行id || 0
  const current = version
  if (!retry || retry.电子秤编码 !== snapshot.deviceCode || retry.最后行id !== last || retry.重量 !== w) {
    retry = { 混料单号: docNo.value, 重量: w, 最后行id: last, 请求号: finishRequestId(), 来源: 'MIX' }
  }
  Object.assign(retry, { 电子秤编码: snapshot.deviceCode, 采样编号: snapshot.sampleId, 归零标识: snapshot.unloadedId })
  appending.value = true
  errText.value = ''
  okText.value = ''
  try {
    const result = unwrapStrict(await request.post('/px/semi/print/append', retry))
    if (current !== version) return
    markUsed(snapshot)
    retry = null
    head.value = { ...head.value, ...result }
    okText.value = [tt('本秤已记入'), fmtQty(w), 'kg'].join(' ')
  } catch (e) {
    if (current === version) errText.value = errTextOf(e) || tt('确认失败')
  } finally {
    appending.value = false
  }
}

async function removeLast() {
  const last = weigh.value.last
  if (!last || busy.value || loading.value || piece.value) return
  const current = version
  try {
    await ElMessageBox.confirm([docNo.value, fmtQty(last.重量), 'kg'].join(' '), tt('撤回上一秤'), {
      type: 'warning', confirmButtonText: tt('撤回'), cancelButtonText: tt('取消'),
    })
  } catch { return }
  if (current !== version || busy.value || weigh.value.last?.行id !== last.行id) return
  removing.value = true
  errText.value = ''
  okText.value = ''
  try {
    const result = unwrapStrict(await request.post('/px/semi/print/undoLast', { 混料单号: docNo.value, 行id: last.行id }))
    if (current !== version) return
    head.value = { ...head.value, ...result }
    retry = null
    okText.value = tt('已撤回,可以重新过秤')
  } catch (e) {
    if (current === version) errText.value = errTextOf(e) || tt('撤回失败')
  } finally {
    removing.value = false
  }
}

// 只确认已保存的累计净重，不再读秤或追加当前读数。未记录的秤值不会混入标识卡。
async function submitWeight() {
  if (busy.value || loading.value || !weigh.value.ready) return
  const m = checkMoisture(moisture.value)
  if (!m.ok) {
    errText.value = m.reason === 'too-long'
      ? tt('物料水分最多 30 个字符')
      : tt('物料水分必填：混完料才能测，测完填在这里（不填不能称重提交）')
    return
  }
  const current = version
  const no = docNo.value
  const { rows, last, total, difference } = weigh.value
  const copies = await askLabelCopies(tt('确认整锅并打标'), [
    no, '·', rows.length, tt('秤次'), '·', tt('累计净重'), fmtQty(total), 'kg',
    '·', tt('投料合计减复称合计'), fmtQty(difference), 'kg', '·', tt('仅提交已记入的重量，确认整锅都已称完吗？'),
  ].join(' '), tt('确定提交'))
  if (!copies) return
  if (current !== version || busy.value || weigh.value.last?.行id !== last.行id) return
  submitting.value = true
  errText.value = ''
  okText.value = ''
  try {
    const saved = unwrapStrict(await request.post('/px/semi/print/weigh', {
      混料单号: no, 最后行id: last.行id, 物料水分: m.value, 来源: 'MIX',
    }))
    if (current !== version || !await load() || no !== docNo.value) return
    okText.value = [tt('已称重提交'), fmtQty(saved.重量), 'kg', '·', tt('物料水分'), saved.物料水分 || m.value].join(' ')
    const one = pieces.value.find(p => Number(p.行id) === Number(saved.行id))
    if (!one) return
    try {
      const r = await printPieceLabels({ paper: labelPaper.value, docNo: no, head: head.value, pieces: [one], copies })
      if (no !== docNo.value) return
      if (r.ok) await load()
      else errText.value = tt('已记录称重,但标识卡没打出来:请点这一件的「补打」')
    } catch {
      if (no === docNo.value) errText.value = tt('已记录称重,但标识卡没打出来:请点这一件的「补打」')
    }
  } catch (e) {
    if (current === version) errText.value = errTextOf(e) || tt('称重提交失败')
  } finally {
    submitting.value = false
  }
}

/** 重新过秤(称错重量):撤回这一件再称;已被半成品领料领走的不给删(服务端也挡) */
async function undoOne(p) {
  if (busy.value || loading.value) return
  const current = version
  try {
    await ElMessageBox.confirm(
      `${tt('撤回这件成品')}(${fmtQty(p.重量)} ${head.value.计量单位 || 'kg'})${tt('吗?标签作废,可重新过秤。')}`,
      tt('重新过秤'),
      { type: 'warning', confirmButtonText: tt('撤回'), cancelButtonText: tt('取消') },
    )
  } catch { return }
  if (current !== version || busy.value) return
  undoingId.value = p.行id
  try {
    unwrapStrict(await request.post('/px/semi/print/undo', { 行id: p.行id }))
    if (current !== version || !await load()) return
    retry = null
    okText.value = tt('已撤回,可以重新过秤')
  } catch (e) {
    if (current === version) errText.value = errTextOf(e) || tt('撤回失败')
  } finally {
    undoingId.value = 0
  }
}

async function printOne(p) {
  if (busy.value || loading.value) return
  printingId.value = p.行id
  try {
    const current = version
    const copies = await askLabelCopies(p.打印次数 > 0 ? tt('补打') : tt('打印'), docNo.value)
    if (copies && current === version) await printPieces([p], copies)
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
async function printPieces(list, copies) {
  const items = (Array.isArray(list) ? list : []).filter(Boolean)
  if (!items.length) return
  const r = await printPieceLabels({ paper: labelPaper.value, docNo: docNo.value, head: head.value, pieces: items, copies })
  if (!r.ok) {
    errText.value = tt('打印没能调起:请检查本机打印通道')
    return
  }
  okText.value = `${tt('已打印')} ${r.count} ${tt('张标签')}`
  setTimeout(() => load(), 800)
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
.sd-scale-num { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.sd-scale-hint { font-size: 11px; color: var(--el-text-color-secondary); overflow-wrap: anywhere; }
.sd-totals { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 12px; }
.sd-totals > div { flex: 1 1 120px; background: var(--el-fill-color-light); padding: 8px; border-radius: 6px; }
.sd-totals span, .sd-history { font-size: 12px; color: var(--el-text-color-secondary); }
.sd-totals b { display: block; font-size: 18px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.sd-totals > div:first-child { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.sd-history { margin-bottom: 12px; }
.sd-history summary { color: var(--el-color-primary); cursor: pointer; line-height: 2; }
.sd-history > div { display: flex; gap: 4px; flex-wrap: wrap; justify-content: space-between; padding: 4px 0; }
.sd-history strong { color: var(--el-text-color-primary); }
.sd-remove.el-button { margin: 8px 0 0; min-height: 36px; }

/* 物料水分(2026-12-11 从「提交本锅」搬来,必填):与工艺参数行的写法一致 —— 左标签右控件 */
.sd-moist { display: flex; align-items: center; gap: 8px; margin: 14px 0 10px; }
.sd-moist-lab { flex: none; width: 76px; font-size: 13px; color: var(--el-text-color-secondary); }
.sd-moist-lab i { font-style: normal; color: var(--el-color-danger); margin-right: 2px; }
.sd-moist :deep(.el-input) { flex: 1; min-width: 0; }

/* 称重提交:整宽大按钮 —— 现场戴手套点,别靠小按钮 */
.sd-submit { width: 100%; margin: 6px 0 0; height: auto; min-height: 52px; white-space: normal; overflow-wrap: anywhere; line-height: 1.3; font-size: 17px; font-weight: 600; }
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
