<!--
  MobileSemiPick.vue — 手机扫码 · **半成品领料**(2026-12-05 新增)

  【用户口径(原话)】
  「半成品领料:只要做一个记录就行,和其他领料一样,但是不用打印。只要扫码对应的二维码,
   就可以提交领走(是半成品仓实际不入库)。但是要有一个和混料记录一样的记录表在电脑端。」

  ⇒ 一页三块:
    ① 扫码框:扫**半成品标签**(内容是 `存货编码|批次号`)→ 自动带出重量/混料单号;
    ② 清单:扫到的每一件(重复扫同一件会被挡下,见 business/semiPick.addSemiPiece);
    ③ 底栏:**提交领走** → 生成一张领料记录(BLL…),不打纸、不动库存。

  【和「其他领料」的区别(用户口径的两条)】
  · **不打印**:提交成功后没有打印动作,也不进打印队列;
  · **不做库存**:不生成出库单、不过账 —— 半成品仓实际不入库,这里只留痕(记录表在电脑端
    「生产过程 → 半成品领料记录」)。
-->
<template>
  <div class="sp">
    <div class="sp-top">
      <div class="sp-head">
        <span class="sp-title">{{ tt('半成品领料') }}</span>
        <span class="sp-sub">{{ tt('扫半成品标签 → 提交领走(只做记录,不入半成品仓)') }}</span>
      </div>
      <el-button class="sp-refresh" size="small" :loading="loading" @click="loadToday">{{ tt('今日记录') }}</el-button>
    </div>

    <div v-if="errText" class="sp-err">{{ errText }}</div>
    <div v-if="okText" class="sp-ok">{{ okText }}</div>

    <section class="sp-card">
      <div class="sp-sec">
        <span>{{ tt('扫半成品标签') }}</span>
        <span v-if="totals.件数" class="sp-sec-num">{{ totals.件数 }}</span>
      </div>
      <div class="sp-row">
        <el-input
          ref="scanInput"
          v-model="scanText"
          :placeholder="tt('扫标签二维码 / 输入存货编码|批次')"
          size="large"
          clearable
          @keyup.enter="doScan"
        />
        <el-button type="primary" size="large" :loading="scanning" @click="doScan">{{ tt('确定') }}</el-button>
        <el-button v-if="nativeScan" size="large" @click="scanInto">{{ tt('扫码') }}</el-button>
      </div>
      <div class="sp-hint">
        {{ tt('三种标签码都认:物料编码 / 物料编码|批次号|数量 / 物料编码|批次号|重量(半成品打印出的就是这个);同一条码扫两次只记一件') }}
      </div>
    </section>

    <!-- 清单 -->
    <section class="sp-card">
      <div class="sp-sec">
        <span>{{ tt('本次领料清单') }}</span>
        <span class="sp-sec-num">{{ list.length }}</span>
        <el-button v-if="list.length" size="small" text class="sp-clear" @click="clearList">{{ tt('清空') }}</el-button>
      </div>
      <div v-if="!list.length" class="sp-empty">
        {{ tt('还没有扫到半成品:扫一张标签就进来一件') }}
      </div>
      <div v-for="(p, i) in list" :key="keyOfPiece(p)" class="sp-line" :class="{ unmatched: !p.匹配 }">
        <span class="sp-line-no">{{ i + 1 }}</span>
        <div class="sp-line-main">
          <div class="sp-line-name">{{ p.半成品名称 || p.半成品编码 }}</div>
          <div class="sp-line-meta mono">{{ p.半成品编码 }} · {{ p.批次号 || tt('无批次') }}</div>
          <div class="sp-line-meta">
            <span v-if="p.混料单号">{{ tt('混料单') }} {{ p.混料单号 }}</span>
            <span v-else class="warn">{{ tt('未匹配半成品打印记录') }}</span>
          </div>
        </div>
        <div class="sp-line-w">
          <b class="num">{{ fmtQty(p.重量) }}</b><i>{{ p.计量单位 || 'kg' }}</i>
        </div>
        <el-button size="small" text class="sp-line-del" @click="removeAt(i)">✕</el-button>
      </div>
    </section>

    <!-- 底栏 -->
    <div class="sp-foot">
      <div class="sp-foot-note">
        {{ tt('件数') }} {{ totals.件数 }} · {{ tt('件重合计') }} {{ fmtQty(totals.件重合计) }}
        <span v-if="totals.未匹配件数" class="warn">({{ totals.未匹配件数 }} {{ tt('件没匹配到打印记录') }})</span>
      </div>
      <el-button type="primary" size="large" class="sp-foot-btn" :loading="submitting" :disabled="!list.length" @click="submit">
        {{ tt('提交领走') }}
      </el-button>
    </div>

    <!-- 今天的记录(提交后核对"刚才领了什么") -->
    <section v-if="today.length" class="sp-card">
      <div class="sp-sec"><span>{{ tt('今日领料记录') }}</span><span class="sp-sec-num">{{ today.length }}</span></div>
      <div v-for="d in today" :key="d.单据编号" class="sp-today">
        <div class="sp-today-l1">
          <span class="mono">{{ d.单据编号 }}</span>
          <span class="sp-today-meta">{{ d.时间 }} · {{ d.领料人 }}</span>
        </div>
        <div class="sp-today-l2">
          {{ tt('件数') }} {{ d.行数 }} · {{ tt('件重合计') }} {{ fmtQty(d.件重合计) }}
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
/**
 * 半成品领料页(2026-12-05)。
 *
 * 纯逻辑在 business/semiPick.js(码解析 / 去重 / 汇总 / 提交载荷),本页只做交互与请求。
 * 记录表在电脑端「生产过程 → 半成品领料记录」(yj_panel: SEMI_PICK_LIST)。
 */
import { computed, onActivated, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@core/request'
import { tt } from '@/i18n'
import { errMsg } from '@/business/engine'
import { parseSemiCode, addSemiPiece, pickTotals, buildPickBody, keyOfPiece } from '@/business/semiPick'
import { scanOnce, hasNativeScan } from '@/business/nativeScan'
import { focusScanNow } from '@/business/scanFocus'

const scanInput = ref(null)
const scanText = ref('')
const scanning = ref(false)
const submitting = ref(false)
const loading = ref(false)
const errText = ref('')
const okText = ref('')
const list = ref([])
const today = ref([])
const nativeScan = hasNativeScan()

const totals = computed(() => pickTotals(list.value))

function fmtQty(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000)
}
function errTextOf(e) { return errMsg(e) || e?.response?.data?.message || e?.message || '' }

onMounted(() => { loadToday(); nextTickFocus() })
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  loadToday()
  nextTickFocus()
})

function nextTickFocus() {
  focusScanNow(() => scanInput.value, { delay: 150 })
}

/**
 * 扫一张标签:先本地解析(挡住乱码/不带编码的码),再问服务端"这一件是哪一件"。
 *
 * <p>三种码都要能扫(2026-12-05 用户口径):① 只有物料编码 ② 编码+批次+数量 ③ 编码+批次+重量。
 * 第 3 段的数值**原样带给服务端**当"码内重量"—— 同一批次打了多件时,靠它精确挑那一件;
 * 没有第 3 段就退回"同批次最早未领一件"。
 *
 * <p>服务端匹配不到打印记录**也不拦**(用户口径只要"扫码就能领走"),回来的是 `匹配:false` 的一行,
 * 页面上标黄提示,提交时备注写「未匹配半成品打印记录」。
 */
async function doScan() {
  const raw = String(scanText.value || '').trim()
  errText.value = ''
  okText.value = ''
  if (!raw) { errText.value = tt('请先扫或输入半成品标签码'); return }
  const parsed = parseSemiCode(raw)
  if (!parsed.ok) {
    errText.value = parsed.reason === 'too-many'
      ? tt('这个码扫不出来:标签码应为「物料编码」/「物料编码|批次号|数量」/「物料编码|批次号|重量」')
      : tt('这个码里没有存货编码')
    return
  }
  scanning.value = true
  try {
    const res = await request.post('/px/semi/pick/scan', {
      编码: parsed.code,
      批次号: parsed.batch,
      重量: parsed.qty || undefined,
      二维码内容: raw,
    })
    const piece = res.data?.data || res.data || {}
    const merged = addSemiPiece(list.value, piece)
    if (!merged.added) {
      errText.value = merged.reason === 'dup'
        ? tt('这一件已经在清单里了(同一件不能领两次)')
        : tt('这一行没有存货编码,不能领')
    } else {
      list.value = merged.list
      okText.value = `${tt('已加入')} ${piece.半成品名称 || piece.半成品编码} ${piece.重量 ? '· ' + fmtQty(piece.重量) : ''}`
      if (piece.匹配 === false) errText.value = tt('没找到这张标签的半成品打印记录(仍可提交,重量取码里的值)')
      else if (piece.提示) errText.value = tt(piece.提示)
    }
    scanText.value = ''
  } catch (e) {
    errText.value = errTextOf(e) || tt('扫码失败')
  } finally {
    scanning.value = false
    nextTickFocus()
  }
}

async function scanInto() {
  const r = await scanOnce({ formats: ['CODE_128', 'CODE_39', 'EAN_13', 'QR_CODE'] })
  if (!r.ok) {
    if (r.reason !== 'cancelled') errText.value = tt('没有识别到二维码,请重试;也可以直接用扫码枪扫进输入框')
    return
  }
  scanText.value = r.text
  await doScan()
}

function removeAt(i) {
  const next = list.value.slice()
  next.splice(i, 1)
  list.value = next
}

async function clearList() {
  if (!list.value.length) return
  try {
    await ElMessageBox.confirm(tt('清空本次清单?已提交的记录不受影响。'), tt('清空'), {
      type: 'warning', confirmButtonText: tt('清空'), cancelButtonText: tt('取消'),
    })
  } catch { return }
  list.value = []
}

/**
 * 提交领走:生成一张半成品领料记录(单号 BLL…)。
 *
 * **不打纸、不入库** —— 用户口径「只要做一个记录就行」「不用打印」「半成品仓实际不入库」。
 */
async function submit() {
  if (!list.value.length) return
  try {
    await ElMessageBox.confirm(
      `${tt('提交这')} ${totals.value.件数} ${tt('件半成品?提交后生成一张领料记录(不打印、不入库)。')}`,
      tt('提交确认'),
      { type: 'warning', confirmButtonText: tt('提交领走'), cancelButtonText: tt('取消') },
    )
  } catch { return }
  submitting.value = true
  errText.value = ''
  okText.value = ''
  try {
    const res = await request.post('/px/semi/pick/submit', buildPickBody(list.value))
    const saved = res.data?.data || res.data || {}
    list.value = []
    okText.value = `${tt('已领走')}: ${saved.单据编号 || ''} · ${saved.行数 || 0} ${tt('件')}`
    ElMessage.success(tt('已领走') + ':' + (saved.单据编号 || ''))
    await loadToday()
  } catch (e) {
    errText.value = errTextOf(e) || tt('提交失败')
  } finally {
    submitting.value = false
    nextTickFocus()
  }
}

async function loadToday() {
  loading.value = true
  try {
    const res = await request.get('/px/semi/pick/today')
    // 拦截器 `return res.data` ⇒ 这个接口直接返回 {list, 条数}
    today.value = (res && (res.list || res.data?.list)) || []
  } catch (e) {
    errText.value = errTextOf(e) || tt('加载今日记录失败')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.sp {
  box-sizing: border-box; display: flex; flex-direction: column;
  width: 100%; max-width: 1180px; margin: 0 auto; padding: 0 0 16px;
  background: var(--el-bg-color-page); min-height: calc(100vh - 130px);
}
.sp * { box-sizing: border-box; }
.sp-top { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 12px; background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter); }
.sp-head { display: flex; flex-direction: column; min-width: 0; }
.sp-title { font-size: 16px; font-weight: 600; }
.sp-sub { font-size: 11px; color: var(--el-text-color-secondary); }
.sp-refresh { flex: none; margin-left: auto; }

.sp-card { margin: 10px 12px 0; padding: 12px; background: var(--el-bg-color); border-radius: 8px; border: 1px solid var(--el-border-color-lighter); }
.sp-sec { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.sp-sec-num { min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center; background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px; font-weight: 400; }
.sp-clear { margin-left: auto; }

.sp-row { display: flex; align-items: center; gap: 8px; }
.sp-row :deep(.el-input) { flex: 1; min-width: 0; }
.sp-row :deep(.el-button) { height: 44px; min-width: 60px; margin-left: 0; }
.sp-row :deep(.el-input__wrapper) { min-height: 44px; }
.sp-row :deep(.el-input__inner) { font-size: 16px; }
.sp-hint { margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.6; }

.sp-line { display: flex; align-items: center; gap: 8px; min-height: 52px; padding: 6px 0; border-bottom: 1px dashed var(--el-border-color-lighter); }
.sp-line:last-child { border-bottom: 0; }
.sp-line.unmatched { background: var(--el-color-warning-light-9); border-radius: 6px; }
.sp-line-no { flex: none; width: 20px; text-align: center; font-size: 12px; color: var(--el-text-color-secondary); }
.sp-line-main { flex: 1; min-width: 0; }
.sp-line-name { font-size: 14px; }
.sp-line-meta { margin-top: 2px; font-size: 11px; color: var(--el-text-color-secondary); word-break: break-all; }
.sp-line-meta .warn { color: var(--el-color-warning); }
.sp-line-w { flex: none; text-align: right; min-width: 76px; }
.sp-line-w b { font-size: 18px; font-variant-numeric: tabular-nums; }
.sp-line-w i { font-style: normal; font-size: 11px; color: var(--el-text-color-secondary); margin-left: 3px; }
.sp-line-del { flex: none; }

.sp-foot { position: sticky; bottom: 0; display: flex; flex-direction: column; gap: 8px; margin: 12px 12px 0; padding: 10px 12px; background: var(--el-bg-color); border: 1px solid var(--el-border-color-lighter); border-radius: 8px; }
.sp-foot-note { font-size: 12px; color: var(--el-text-color-secondary); }
.sp-foot-note .warn { color: var(--el-color-warning); }
.sp-foot :deep(.el-button) { height: 46px; margin: 0; }
.sp-foot-btn { width: 100%; }

.sp-today { padding: 6px 0; border-bottom: 1px dashed var(--el-border-color-lighter); }
.sp-today:last-child { border-bottom: 0; }
.sp-today-l1 { display: flex; align-items: baseline; gap: 8px; font-size: 13px; }
.sp-today-meta { margin-left: auto; font-size: 11px; color: var(--el-text-color-secondary); }
.sp-today-l2 { margin-top: 2px; font-size: 12px; color: var(--el-text-color-secondary); }

.sp-empty { padding: 16px 0; text-align: center; font-size: 13px; color: var(--el-text-color-secondary); line-height: 1.6; }
.sp-err, .sp-ok { margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5; }
.sp-err { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.sp-ok { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace; }
.num { font-variant-numeric: tabular-nums; }
</style>
