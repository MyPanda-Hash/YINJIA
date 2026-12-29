<!--
  MobileMixQuery.vue — 手机扫码 · **混料记录扫码**(2026-12-07)

  【用户口径(原话)】
  「手机端再加一个混料记录扫码面版,通过扫半成品的二维码查询物料编码和物料批次号,
   显示混料记录的详细信息。」
  ⇒ 扫一张**半成品标识卡**上的二维码 →
    页面摆出扫到的 **物料编码 / 物料批次号**,并把这两项对应的**混料记录详情**列出来:
    混料单号 / 工单号#行号 / 产品 / 车间 / 配料人 / 确认人 / 工艺参数(开始结束时间、转速、物料水分)/
    该批次称过几件 / 整锅的物料明细(应投、实投、物料批次)。

  新袋码按完整码找到所属锅，列全锅所有有效袋并标出当前袋。
  旧标签按物料编码和批次反查混料单号。
  一个批次可能对应多张混料单(补料/换锅),页面按单分组**全部列出来**,不替人挑一张。
  码里没有批次(老标签)时退回只按编码找,并在页面上写明"按编码匹配"。
-->
<template>
  <div class="mq">
    <div class="mq-top">
      <div class="mq-head">
        <span class="mq-title">{{ tt('混料记录扫码') }}</span>
        <span class="mq-sub">{{ tt('扫半成品标识卡二维码 → 看它属于哪一锅混料、投料多少') }}</span>
      </div>
      <el-button class="mq-refresh" size="small" :loading="loading" @click="rescan">{{ tt('重扫') }}</el-button>
    </div>

    <div v-if="errText" class="mq-err">{{ errText }}</div>

    <section class="mq-card">
      <div class="mq-sec">{{ tt('扫描 / 输入') }}</div>
      <div class="mq-row" v-if="canQuery">
        <el-input ref="scanInput" v-model="codeText" size="large" clearable
                  :placeholder="tt('扫半成品标识卡上的二维码（或输入物料编码|批次号）')"
                  @keyup.enter="lookup" />
        <el-button type="primary" size="large" :loading="loading" @click="lookup">{{ tt('查询') }}</el-button>
        <el-button v-if="nativeScan" size="large" @click="scanInto">{{ tt('扫码') }}</el-button>
      </div>
      <div class="mq-hint">{{ tt('新标签按完整袋码查找所属锅，旧标签按物料编码和批次查询') }}</div>
    </section>

    <!-- 扫到的东西 + 命中结果 -->
    <template v-if="hit">
      <section class="mq-card">
        <div class="mq-sec">
          <span>{{ tt('扫到的标签') }}</span>
          <span class="mq-sec-num">{{ hitTree.modeLabel }}</span>
        </div>
        <div class="mq-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ hit['物料编码'] || code }}</b></div>
        <div class="mq-kv"><span>{{ tt('物料批次号') }}</span><b class="mono">{{ hit['物料批次号'] || '—' }}</b></div>
        <div v-if="hit.袋号" class="mq-kv"><span>{{ tt('袋号') }}</span><b class="num">#{{ hit.袋号 }}</b></div>
        <div class="mq-kv"><span>{{ tt('称过的件') }}</span><b class="num">{{ pieceRows.length }}</b></div>
      </section>

      <section v-if="!docs.length" class="mq-card">
        <div class="mq-empty">
          {{ tt('这个码在混料记录里查不到:确认扫的是半成品标识卡（不是物料码/工单码），或这一件还没称重') }}
        </div>
      </section>

      <section v-for="d in docs" :key="d['单据编号']" class="mq-card">
        <div class="mq-sec">
          <span class="mono">{{ d['单据编号'] }}</span>
          <span class="mq-sec-num">{{ tt('这一锅') }}</span>
        </div>
        <div class="mq-kv"><span>{{ tt('工单号') }}</span>
          <b>{{ d['工单号'] }}<i v-if="d['工单行号']"> #{{ d['工单行号'] }}</i></b></div>
        <div class="mq-kv"><span>{{ tt('产品') }}</span><b>{{ d['产品名称'] || '—' }}</b></div>
        <div class="mq-kv"><span>{{ tt('物料编码') }}</span><b class="mono">{{ d['产品编号'] || '—' }}</b></div>
        <div class="mq-kv"><span>{{ tt('车间') }}</span><b>{{ d['车间'] || '—' }}</b></div>
        <div class="mq-kv"><span>{{ tt('配料人') }}</span><b>{{ d['配料人'] || '—' }}</b></div>
        <div class="mq-kv"><span>{{ tt('确认人') }}</span>
          <b :class="{ warn: !d['确认人'] }">{{ d['确认人'] || tt('未确认') }}</b></div>
        <div class="mq-kv"><span>{{ tt('开始 / 结束') }}</span>
          <b>{{ d['开始时间'] || '—' }} → {{ d['结束时间'] || '—' }}</b></div>
        <div class="mq-kv"><span>{{ tt('转速 / 水分') }}</span>
          <b>{{ d['转速'] || '—' }} / {{ d['物料水分'] || '—' }}</b></div>
        <div class="mq-kv"><span>{{ tt('配方版本号') }}</span><b class="mono">{{ d['配方版本号'] || '—' }}</b></div>
        <div class="mq-kv"><span>{{ tt('这锅称过的件') }}</span><b class="num">{{ d['件数'] || 0 }}</b></div>

        <div class="mq-sub2">{{ hit.袋号 ? tt('这锅称过的件') : tt('本码对应的件') }}</div>
        <div v-for="p in d['件']" :key="p['行id']" class="mq-piece" :class="{ current: p.当前袋 }">
          <span v-if="hit.袋号">{{ tt('袋号') }} #{{ p.序号 }}</span>
          <span v-else>{{ tt('第') }} {{ p['序号'] }} {{ tt('件') }}</span>
          <b v-if="p.当前袋">{{ tt('当前袋') }}</b>
          <b class="num">{{ fmtQty(p['重量']) }} kg</b>
          <span class="mono">{{ p['物料批次号'] || '—' }}</span>
          <span class="mq-piece-t">{{ p['生产日期'] || '' }}</span>
          <span class="mq-piece-t">{{ tt('已打') }} {{ p['打印次数'] || 0 }}</span>
        </div>

        <div class="mq-sub2">{{ tt('投料明细') }}</div>
        <!-- 2026-12-07:明细曾只印 5 项(缺「添加比例 / 规格型号 / 单位」),用户报「没有把混料记录的明细
             数据全部显示出来(如比例那些)」⇒ 按纸面《成型配料记录》的物料级列补齐,一格都不少。
             版面用「物料名一行 + 带标签的字段(会自动换行)」:390px 手机上不横向滚动也能看全,
             桌面端也就一行摆得下。⚠ 别改回固定列宽的表格 —— 窄屏会撑出横向滚动。 -->
        <div v-for="(l, i) in d['明细']" :key="`${l['物料编号']}-${i}`" class="mq-line">
          <div class="mq-l-title">
            <b class="mq-l-name">{{ l['物料名'] || l['物料编号'] || '—' }}</b>
            <span class="mq-l-code mono">{{ l['物料编号'] || '—' }}</span>
            <span v-if="l['规格型号']" class="mq-l-spec">{{ l['规格型号'] }}</span>
          </div>
          <SubstitutionInfo :row="l" closed />
          <div class="mq-l-fields">
            <span class="mq-f"><i>{{ tt('添加比例') }}</i><b class="num">{{ l['添加比例'] || '—' }}</b></span>
            <span v-if="l.配方比例" class="mq-f"><i>{{ tt('工艺比例') }}</i><b class="num">{{ mixLimits(l).工艺比例 }}</b></span>
            <span class="mq-f"><i>{{ tt('应投重量') }}</i><b class="num">{{ fmtWeight(l['应投重量'], l['单位']) }} {{ weightUnit(l['单位']) || '' }}</b></span>
            <span class="mq-f"><i>{{ tt('实投重量') }}</i><b class="num mq-line-real">{{ fmtWeight(l['实投重量'], l['单位']) }} {{ weightUnit(l['单位']) || '' }}</b></span>
            <span class="mq-f"><i>{{ tt('物料批次') }}</i><b class="mono">{{ l['物料批次'] || '—' }}</b></span>
          </div>
        </div>
        <div v-if="!(d['明细'] || []).length" class="mq-empty">{{ tt('这一锅没有投料明细') }}</div>
        <div v-if="(d['明细'] || []).length" class="mq-lsum">
          <span class="mq-f"><i>{{ tt('应投合计') }}</i><b class="num">{{ fmtQty(d['计划用量合计']) }} kg</b></span>
          <span class="mq-f"><i>{{ tt('实投合计') }}</i><b class="num">{{ fmtQty(d['实际用量合计']) }} kg</b></span>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
/**
 * 混料记录扫码(2026-12-07)。取数在 `business/mobileMixApi.js`。
 *
 * 扫码输入框同时接受「标识卡二维码整串」和「手输物料编码」;回车即查,查完自动全选下一枪。
 */
import { useUserStore } from '@/stores/user'
import { canDo } from '@core/auth/panelAccess'
import { computed, nextTick, onActivated, onMounted, ref } from 'vue'
import { tt } from '@/i18n'
import { fmtWeight, weightUnit } from '@/business/mobileWeight'
import { mixLimits } from '@/business/mixScan'
import { lookupBySemi, parseSemiQr } from '@/business/mobileMixApi'
import { scanOnce, hasNativeScan } from '@/business/nativeScan'
import { focusScanNow } from '@/business/scanFocus'
import SubstitutionInfo from './SubstitutionInfo.vue'

const nativeScan = hasNativeScan()
const fmtQty = fmtWeight
const scanInput = ref(null)
const codeText = ref('')
const loading = ref(false)
const errText = ref('')
const hit = ref(null)

const pieceRows = computed(() => (Array.isArray(hit.value?.['件']) ? hit.value['件'] : []))
const user = useUserStore()
const canQuery = computed(() => canDo(user, 'MOBILE_MIX_QUERY', 'query'))
const docs = computed(() => (Array.isArray(hit.value?.['单据']) ? hit.value['单据'] : []))
const hitTree = computed(() => ({
  modeLabel: hit.value?.匹配方式 === '完整袋码' ? tt('完整袋码') : (hit.value?.匹配方式 || tt('按物料编码')),
}))

const code = computed(() => parseSemiQr(codeText.value).code)
function errMsgOf(e) { return e?.response?.data?.message || e?.message || tt('查询失败') }

async function lookup() {
  if (!canQuery.value) return
  hit.value = null
  const p = parseSemiQr(codeText.value)
  if (!p.ok) { errText.value = tt('请扫半成品标识卡二维码，或输入物料编码'); return }
  loading.value = true
  errText.value = ''
  try {
    hit.value = await lookupBySemi(p.code, p.batch, p.qr)
  } catch (e) {
    errText.value = errMsgOf(e)
  } finally {
    loading.value = false
    focusScanNow(() => scanInput.value, { delay: 150 })
  }
}

async function scanInto() {
  const r = await scanOnce({ formats: ['QR_CODE', 'CODE_128', 'CODE_39', 'EAN_13'] })
  if (!r.ok) {
    if (r.reason !== 'cancelled') errText.value = tt('没有识别到二维码,请重试;也可以直接用扫码枪扫进输入框')
    return
  }
  codeText.value = String(r.text || '').trim()
  lookup()
}

function rescan() {
  codeText.value = ''
  hit.value = null
  errText.value = ''
  nextTick(() => scanInput.value?.focus?.())
}

onMounted(() => nextTick(() => scanInput.value?.focus?.()))
/** keep-alive:切回来继续扫码,不用再点输入框 */
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  focusScanNow(() => scanInput.value, { delay: 120 })
})
</script>

<style scoped>
.mq {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: 0 0 16px;
  background: var(--el-bg-color-page);
  min-height: calc(100vh - 130px);
}
.mq * { box-sizing: border-box; }
.mq-top {
  display: flex; align-items: center; gap: 10px;
  padding: 10px 14px; background: #fff; border-bottom: 1px solid var(--el-border-color-lighter);
}
.mq-head { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.mq-title { font-size: 16px; font-weight: 600; }
.mq-sub { font-size: 12px; color: var(--el-text-color-secondary); }
.mq-refresh { margin-left: auto; flex: none; }
.mq-err { margin: 8px 14px 0; padding: 8px 12px; border-radius: 6px; font-size: 13px; color: #c45656; background: #fef0f0; border: 1px solid #fbc4c4; }
.mq-card {
  margin: 10px 14px 0; background: #fff; border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px; padding: 10px 12px;
}
.mq-sec { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; margin-bottom: 8px; }
.mq-sec-num { font-size: 12px; font-weight: 400; color: var(--el-text-color-secondary); }
.mq-row { display: flex; gap: 8px; }
.mq-row :deep(.el-input) { flex: 1; min-width: 0; }
.mq-hint { margin-top: 6px; font-size: 12px; color: var(--el-text-color-placeholder); }
.mq-empty { font-size: 13px; color: var(--el-text-color-secondary); padding: 12px 2px; line-height: 1.7; }
.mq-kv { display: flex; align-items: baseline; gap: 8px; padding: 2px 0; font-size: 13px; }
.mq-kv > span { width: 108px; flex: none; color: var(--el-text-color-secondary); }
.mq-kv > b { font-weight: 500; min-width: 0; word-break: break-all; }
.mq-kv > b.warn { color: #b88230; }
.mq-kv > b i { font-style: normal; color: var(--el-text-color-secondary); }
.mq-sub2 { margin: 10px 0 4px; font-size: 12.5px; font-weight: 600; color: var(--el-text-color-regular); }
.mq-piece { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; font-size: 12px; padding: 4px 0; border-bottom: 1px dashed var(--el-border-color-lighter); }
.mq-piece-t { color: var(--el-text-color-secondary); }
.mq-piece.current { color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
/* 投料明细:物料名一行 + 带标签的字段(自动换行)。
   ⚠ 别改成固定列宽表格:390px 手机上会撑出横向滚动条(2026-12-07 已按手机宽度实测)。 */
.mq-line { padding: 6px 0; border-bottom: 1px dashed var(--el-border-color-lighter); font-size: 12px; }
.mq-line:last-of-type { border-bottom: 0; }
.mq-l-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; }
.mq-l-name { font-weight: 600; font-size: 13px; }
.mq-l-code { color: var(--el-text-color-secondary); font-size: 11.5px; }
.mq-l-spec { color: var(--el-text-color-placeholder); font-size: 11.5px; }
.mq-l-fields { display: flex; flex-wrap: wrap; gap: 3px 16px; margin-top: 3px; }
.mq-f { display: inline-flex; align-items: baseline; gap: 4px; }
.mq-f > i { font-style: normal; font-size: 11px; color: var(--el-text-color-secondary); }
.mq-f > b { font-weight: 600; font-variant-numeric: tabular-nums; }
.mq-line-real { color: var(--el-color-primary); }
.mq-lsum { display: flex; flex-wrap: wrap; gap: 6px 20px; margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--el-border-color-lighter); font-size: 12px; }
.mono { font-family: Consolas, 'Courier New', monospace; }
.num { font-variant-numeric: tabular-nums; }
</style>
