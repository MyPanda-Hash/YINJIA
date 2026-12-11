<!--
  MobileWoBomSheet.vue — 手机扫码 · 工单物料表(2026-12-11)

  【方案】docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md §1 手机端那一行:
  「扫描工单二维码,确认产品行,选择「混料物料表」或「组装物料表」,预览后点「打印」;
   由启用了对应打印类型的车间打印电脑出纸。」
  另有两条硬口径(方案 §1 / §5):
    · 「带行号的二维码直达对应行」;「带行号的码指向无效或作废行时提示核对二维码」;
    · 「手机支持手输工单号,只有一条有效行时直接打开,有多条时列出「行号、产品、规格、排产数量」供选择」。

  【与电脑端的关系】
  同一个页面级虚拟面板 WO_BOM_SHEET、同一份纸面数据(服务端 WoBomSheetService 拼),
  差别只在出纸通道:手机**发到车间打印电脑**(POST 目标=station,按类型派单);电脑本机出纸。
  因此两端选同一工单行、同一清单类型时,纸上的物料/列值/顺序逐字一致。

  【打印失败的口径(方案 §4)】
  · 已入队(=queued,含"打印电脑离线已进缓存")⇒ 显示「已发送」/「已排队,恢复后补打」;
  · 一台都没订阅该类型 ⇒ 显示原因并提示**可到电脑端「工单物料表」出纸**(手机不自行出纸:
    手机连的是聊天打印机,打一张 A4 表格现场没人认领)。
-->
<template>
  <div class="mws">
    <div class="mws-top">
      <span class="mws-title">{{ tt('工单物料表') }}</span>
      <el-button class="mws-refresh" size="small" :loading="loading" @click="refresh">{{ tt('刷新') }}</el-button>
    </div>
    <div class="mws-sub">{{ tt('扫工单码 → 选产品行 → 选「组装物料表」「混料物料表」→ 预览 → 打印') }}</div>

    <div v-if="errText" class="mws-msg mws-err">{{ errText }}</div>
    <div v-if="okText" class="mws-msg mws-ok">{{ okText }}</div>

    <!-- ① 扫工单码 / 手输工单号 -->
    <section class="mws-card">
      <div class="mws-sec">{{ tt('扫工单码或输工单号') }}</div>
      <div class="mws-row">
        <el-input
          ref="scanInput"
          v-model="scanText"
          class="mws-scan"
          size="large"
          clearable
          :placeholder="tt('工单码或工单号')"
          @keyup.enter="openByCode(scanText)"
        />
        <el-button type="primary" size="large" :loading="locating" @click="openByCode(scanText)">
          {{ tt('打开') }}
        </el-button>
        <el-button v-if="nativeScan" size="large" @click="scanInto">{{ tt('扫码') }}</el-button>
      </div>
      <div class="mws-hint">
        {{ tt('带行号的工单码直接定位到那一行;只有一行时直接打开,多行会列出来让你选') }}
      </div>
    </section>

    <!-- ② 多行候选:行号 / 产品 / 规格 / 排产数量 -->
    <section v-if="candidates.length" class="mws-card">
      <div class="mws-sec">
        <span>{{ tt('选择工单行') }}</span>
        <span class="mws-sec-num">{{ candidates.length }}</span>
      </div>
      <div
        v-for="(c, i) in candidates"
        :key="`${c.rowKey}-${i}`"
        class="mws-cand"
        @click="pickCandidate(c)"
      >
        <div class="mws-cand-l1">
          <span class="mws-cand-no mono">{{ c.工单号 }}<i>#{{ c.工单行号 }}</i></span>
          <span class="mws-cand-q">{{ c.排产数量 > 0 ? fmtQty(c.排产数量) : tt('未排产') }}</span>
        </div>
        <div class="mws-cand-l2">{{ c.产品编码 }} · {{ c.产品名称 }}</div>
        <div v-if="c.产品规格" class="mws-cand-l3">{{ tt('规格') }}:{{ c.产品规格 }}</div>
      </div>
    </section>

    <!-- ③ 已选工单行:身份 + 两种清单 + 半成品 + 打印 -->
    <template v-if="selected">
      <section class="mws-card mws-ident">
        <div class="mws-ident-l1">
          <span class="mono">{{ selected.工单号 }}<i> #{{ selected.工单行号 }}</i></span>
          <span class="mws-ident-q">{{ tt('排产') }} {{ fmtQty(selected.排产数量) }}</span>
        </div>
        <div class="mws-ident-l2">{{ selected.产品编码 }} · {{ selected.产品名称 }}</div>
        <div v-if="selected.产品规格" class="mws-ident-l3">{{ tt('规格') }}:{{ selected.产品规格 }}</div>
      </section>

      <section class="mws-card">
        <div class="mws-sec">{{ tt('选清单类型') }}</div>
        <div class="mws-kinds">
          <button
            type="button"
            class="mws-kind"
            :class="{ on: kind === KIND_ASM }"
            @click="switchKind(KIND_ASM)"
          >{{ tt('组装物料表') }}</button>
          <button
            type="button"
            class="mws-kind"
            :class="{ on: kind === KIND_MIX }"
            @click="switchKind(KIND_MIX)"
          >{{ tt('混料物料表') }}</button>
        </div>

        <div v-if="kind === KIND_MIX" class="mws-row mws-row-gap">
          <el-select
            v-model="semiCode"
            size="large"
            class="mws-semi"
            :placeholder="tt('选择混料半成品')"
            :disabled="!semiList.length"
            @change="loadPreview"
          >
            <el-option
              v-for="s in semiList"
              :key="s.编码"
              :label="`${s.编码} ${s.名称}`"
              :value="s.编码"
            />
          </el-select>
        </div>

        <div class="mws-print-row">
          <el-button
            type="primary"
            size="large"
            class="mws-print"
            :loading="printing"
            :disabled="!canPrint"
            @click="doPrint"
          >{{ tt('打印') }}</el-button>
          <span v-if="hint" class="mws-print-hint" :class="{ warn: !canPrint }">{{ hint }}</span>
        </div>
      </section>

      <!-- ④ 预览(与出纸同一份纸面 HTML) -->
      <section v-if="preview && preview.纸面" class="mws-card">
        <div class="mws-sec">
          <span>{{ tt('预览') }}</span>
          <span class="mws-sec-num">{{ (preview.明细 || []).length }}</span>
        </div>
        <div class="mws-paper" v-html="previewHtml" />
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onActivated, onMounted, ref } from 'vue'
import request from '@core/request'
import { tt } from '@/i18n'
import { errMsg } from '@/business/engine'
import { scanOnce, hasNativeScan } from '@/business/nativeScan'
import { focusScanNow } from '@/business/scanFocus'
import { parseWorkOrderCode } from '@/business/scanCode'
import { KIND_ASM, KIND_MIX, semiChoices, sheetHtml, stationMessage } from '@/business/woBomSheet'

const nativeScan = hasNativeScan()
const scanInput = ref(null)
const scanText = ref('')
const locating = ref(false)
const loading = ref(false)

const candidates = ref([])
const selected = ref(null)
const kind = ref(KIND_ASM)
const semiCode = ref('')
const preview = ref(null)
const printing = ref(false)
const errText = ref('')
const okText = ref('')

const semiList = computed(() => semiChoices(preview.value))
const canPrint = computed(() => !!preview.value && preview.value['可打印'] === true)

/** 打印按钮旁的说明:不能打先说原因;能打就说这张纸的关键口径(混料报需求基数) */
const hint = computed(() => {
  const p = preview.value
  if (!p) return ''
  if (p['可打印'] !== true) return String(p['提示'] || '')
  if (kind.value === KIND_MIX && p['半成品']) {
    return `${tt('半成品需求基数')} ${fmtQty(p['需求基数'])}`
  }
  const bom = p['BOM'] || {}
  return bom['单据编号'] ? `${tt('清单')} ${bom['单据编号']}` : ''
})

const previewHtml = computed(() => {
  const p = preview.value
  if (!p || !p['纸面']) return ''
  return sheetHtml(p['纸面'], p['明细'], { preview: true, t: tt })
})

function fmtQty(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000)
}

function errMsgOf(e) { return errMsg(e) || e?.response?.data?.message || e?.message || '' }
function clearMsg() { errText.value = ''; okText.value = '' }
/** 红字提示并把视野拉回顶部(手机屏小,提示在视野外看起来就像"点了没反应") */
function showErr(m) {
  errText.value = m || ''
  okText.value = ''
  try { window.scrollTo({ top: 0, behavior: 'smooth' }) } catch { /* 老 WebView 没有 options */ }
}

function refresh() {
  clearMsg()
  candidates.value = []
  selected.value = null
  preview.value = null
  scanText.value = ''
  loading.value = false
  focusScanNow(() => scanInput.value, { delay: 200 })
}

const activatedOnce = ref(false)
onMounted(() => { focusScanNow(() => scanInput.value, { delay: 350 }) })
onActivated(() => {
  if (!activatedOnce.value) { activatedOnce.value = true; return }
  // keep-alive 回来:保留已选工单行与页签(方案要求"关掉打印对话框/返回后留在当前行与页签"),
  // 只把扫码框聚焦,不重置状态。
  focusScanNow(() => scanInput.value, { delay: 250 })
})

async function scanInto() {
  const r = await scanOnce({ formats: ['QR_CODE', 'CODE_128', 'CODE_39'] })
  if (!r.ok) {
    if (r.reason !== 'cancelled') showErr(tt('没有识别到二维码,请重试;也可以直接用扫码枪扫进输入框'))
    return
  }
  scanText.value = r.text
  await openByCode(r.text)
}

/**
 * 扫码/输入 → 取工单行。
 *
 * ① 带 `@` 的工单码:`公司代码@工单号@(1000+行号)` → 直接用行号定位(直达那一行);
 * ② 纯工单号:按工单号取全部有效行 —— 一行直接打开,多行列候选(**不替现场猜行**);
 * ③ 带行号的码指向**无效/作废**行:服务端返回空列表,这里提示「核对二维码」(方案 §1)。
 */
async function openByCode(raw) {
  const text = String(raw || '').trim()
  clearMsg()
  candidates.value = []
  if (!text) { showErr(tt('请先扫码或输入工单号')); return }

  let orderNo = text
  let lineNo = 0
  if (text.includes('@')) {
    const q = parseWorkOrderCode(text)
    if (!q.ok) { showErr(tt('这个不是工单码(工单码格式:公司代码@工单号@行号)')); return }
    orderNo = q.wo
    lineNo = q.line
  }
  locating.value = true
  try {
    const params = { orderNo }
    if (lineNo > 0) params.lineNo = lineNo
    const res = await request.get('/px/woBomSheet/lines', { params })
    const body = res?.data?.data || res?.data || {}
    const rows = (Array.isArray(body.list) ? body.list : []).map((r) => ({
      ...r,
      rowKey: `${r['工单号']}#${r['工单行号']}`,
    }))
    if (!rows.length) {
      showErr(lineNo > 0
        ? `${tt('这个二维码指向的工单行无效或已作废,请核对二维码')}(#${lineNo})`
        : (String(body.说明 || '') || tt('没有找到这张工单的有效行')))
      return
    }
    if (lineNo > 0 || rows.length === 1) {
      await selectLine(rows[0])
      return
    }
    candidates.value = rows
    okText.value = tt('这张工单有多行,请点下面任意一行')
  } catch (e) {
    showErr(errMsgOf(e) || tt('查询失败'))
  } finally {
    locating.value = false
    focusScanNow(() => scanInput.value, { delay: 150 })
  }
}

function pickCandidate(c) {
  candidates.value = []
  selectLine(c)
}

/** 选中一行:默认「组装物料表」页签并取预览(与电脑端同一默认) */
async function selectLine(row) {
  clearMsg()
  selected.value = row
  kind.value = KIND_ASM
  semiCode.value = ''
  preview.value = null
  await loadPreview()
  try { window.scrollTo({ top: 0, behavior: 'smooth' }) } catch { /* ignore */ }
}

async function switchKind(k) {
  if (kind.value === k && preview.value) return
  kind.value = k
  semiCode.value = ''
  preview.value = null
  await loadPreview()
}

async function loadPreview() {
  const row = selected.value
  if (!row) return
  const params = { orderNo: row.工单号, lineNo: row.工单行号, kind: kind.value }
  if (kind.value === KIND_MIX && semiCode.value) params.semiCode = semiCode.value
  try {
    const res = await request.get('/px/woBomSheet/preview', { params })
    preview.value = res?.data?.data || res?.data || {}
    if (kind.value === KIND_MIX) {
      const picked = preview.value?.['半成品']
      if (picked && picked['编码']) semiCode.value = String(picked['编码'])
    }
  } catch (e) {
    preview.value = null
    showErr(errMsgOf(e) || tt('取预览失败'))
  }
}

/**
 * 打印:发到**车间打印电脑**(按清单类型派单:组装表 → 订阅了「组装物料表」的电脑)。
 * 没有可用站点时按方案 §4 提示到电脑端出纸,手机不自己出 A4 表格。
 */
async function doPrint() {
  const row = selected.value
  if (!row || !preview.value || printing.value || !canPrint.value) return
  printing.value = true
  clearMsg()
  try {
    const res = await request.post('/px/woBomSheet/print', {
      工单号: row.工单号,
      工单行号: row.工单行号,
      清单类型: kind.value,
      半成品编码: kind.value === KIND_MIX ? semiCode.value : '',
      预览标识: preview.value['预览标识'] || '',
      目标: 'station',
    })
    const body = res?.data?.data || res?.data || {}
    const m = stationMessage(body, tt)
    if (m.ok) {
      okText.value = body['重复请求'] ? tt('这张物料表刚刚已经发送过,未重复出纸') : m.text
      setTimeout(() => { if (okText.value) okText.value = '' }, 4000)
    } else {
      showErr(m.text)
    }
  } catch (e) {
    const msg = errMsgOf(e) || tt('打印失败')
    showErr(msg)
    // 409 = 清单在预览之后被改了:重新取预览,让人看见的与将要打的一致(方案 §3)
    if (e?.response?.status === 409) await loadPreview()
  } finally {
    printing.value = false
  }
}
</script>

<style scoped>
.mws { padding: 10px 12px 24px; background: #f5f7fa; min-height: 100%; }
.mws-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.mws-title { font-size: 17px; font-weight: 700; color: #303133; }
.mws-sub { font-size: 12px; color: #909399; margin: 2px 0 8px; line-height: 1.5; }
.mws-msg { padding: 8px 10px; border-radius: 4px; font-size: 13px; margin-bottom: 8px; }
.mws-err { background: #fef0f0; color: #f56c6c; border: 1px solid #fbc4c4; }
.mws-ok { background: #f0f9eb; color: #529b2e; border: 1px solid #c2e7b0; }
.mws-card { background: #fff; border: 1px solid #ebeef5; border-radius: 6px; padding: 10px 12px; margin-bottom: 10px; }
.mws-sec { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700; color: #303133; margin-bottom: 8px; }
.mws-sec-num { font-size: 12px; font-weight: 400; color: #fff; background: #909399; border-radius: 9px; padding: 0 7px; }
.mws-row { display: flex; gap: 8px; align-items: center; }
.mws-row-gap { margin-top: 10px; }
.mws-hint { font-size: 12px; color: #909399; margin-top: 6px; line-height: 1.5; }
.mws-cand { border: 1px solid #ebeef5; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; }
.mws-cand:active { background: #f5f7fa; }
.mws-cand-l1 { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.mws-cand-no { font-size: 14px; font-weight: 700; color: #303133; }
.mws-cand-no i { font-style: normal; color: #409eff; margin-left: 2px; }
.mws-cand-q { font-size: 13px; color: #303133; font-weight: 700; }
.mws-cand-l2 { font-size: 13px; color: #606266; margin-top: 3px; line-height: 1.4; }
.mws-cand-l3 { font-size: 12px; color: #909399; margin-top: 2px; }
.mws-ident-l1 { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 14px; font-weight: 700; color: #303133; }
.mws-ident-l1 i { font-style: normal; color: #409eff; }
.mws-ident-q { font-size: 13px; font-weight: 400; color: #909399; }
.mws-ident-l2 { font-size: 13px; color: #606266; margin-top: 4px; line-height: 1.4; }
.mws-ident-l3 { font-size: 12px; color: #909399; margin-top: 2px; }
.mws-kinds { display: flex; gap: 10px; }
.mws-kind { flex: 1; padding: 12px 6px; font-size: 15px; color: #606266; background: #f5f7fa; border: 1px solid #dcdfe6; border-radius: 6px; }
.mws-kind.on { color: #fff; background: #409eff; border-color: #409eff; font-weight: 700; }
.mws-semi { width: 100%; }
.mws-print-row { display: flex; align-items: center; gap: 10px; margin-top: 12px; flex-wrap: wrap; }
.mws-print { min-width: 120px; }
.mws-print-hint { font-size: 12px; color: #909399; line-height: 1.4; }
.mws-print-hint.warn { color: #e6a23c; }
.mws-paper { max-height: 62vh; overflow: auto; background: #f5f7fa; padding: 6px; border-radius: 4px; }
.mono { font-family: Consolas, Menlo, monospace; }
</style>
