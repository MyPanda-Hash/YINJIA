<!-- 工单请领和其他领料独立发放。原生扫码回调由本页统一分发。 -->
<template>
  <div class="mp">
    <div class="mp-top">
      <div class="mp-head">
        <span class="mp-title">{{ tt('仓库发料') }}</span>
        <span v-if="baseUrl" class="mp-base" :title="baseUrl">{{ baseUrl }}</span>
      </div>
      <span class="mp-sub">{{ tt(otherMode ? '选择申请单后扫码发料' : '扫码定位 → 扫物料 → 分次发料') }}</span>
      <!-- 刷新(2026-11-01):keep-alive 会保留旧实例,别处改了状态后本页要靠它拉最新 -->
      <el-button class="mp-refresh" size="small" :loading="otherMode ? otherPage?.loading : listLoading"
        :disabled="pageLocked" @click="refreshAll">
        {{ tt('刷新') }}
      </el-button>
    </div>

    <div class="mp-modes" role="group" :aria-label="tt('仓库发料')">
      <button type="button" :aria-pressed="!otherMode" :disabled="pageLocked" @click="otherMode = false">
        {{ tt('按工单发料') }}
      </button>
      <button type="button" :aria-pressed="otherMode" :disabled="pageLocked" @click="otherMode = true">
        {{ tt('其他领料申请') }}
      </button>
    </div>
    <OtherPickIssue v-show="otherMode" ref="otherPage" :active="otherMode" :camera="nativeScan"
      :key="JSON.stringify([user.factory?.code, user.account])" @scan="scanInto" />

    <template v-if="!otherMode">
    <div v-if="errText" class="mp-err mp-err-top">{{ errText }}</div>
    <div v-if="okText" class="mp-ok mp-err-top">{{ okText }}</div>

    <section class="mp-card">
      <div class="mp-sec">{{ tt('查询单据') }}</div>
      <div class="mp-row">
        <el-input
          v-model="keyword"
          :placeholder="tt('工单号 / 领料单号 / 产品名称')"
          size="large"
          clearable
          @keyup.enter="loadList"
        />
        <el-button type="primary" size="large" :loading="listLoading" @click="loadList">{{ tt('查询') }}</el-button>
      </div>
      <div class="mp-row mp-row-gap">
        <el-input
          ref="scanInput"
          v-model="locateText"
          :placeholder="tt('扫工单号/领料单号,或直接输入后点打开')"
          size="large"
          clearable
          @keyup.enter="openByCode(locateText)"
        />
        <el-button size="large" :loading="locateLoading" @click="openByCode(locateText)">{{ tt('打开单据') }}</el-button>
        <el-button v-if="nativeScan" size="large" @click="scanInto">{{ tt('扫码') }}</el-button>
      </div>
      <div class="mp-hint">
        {{ tt('扫领料单纸面二维码 → 直接打开对应那张(混料/组装);扫工单码 → 弹窗选混料还是组装。') }}
        {{ tt('已完成和未完成的单据都能打开;括号里带上工单行号(如 0@GD-…@1001)可精确定位') }}
      </div>
      <!-- 类型筛选(2026-12-11 方案 §4.1):混料没结单前会长期停在「未完成」,
           和组装的分批单混在一起会越堆越多 —— 只加筛选、不拆页,扫工单码的动线不断。 -->
      <div class="mp-row mp-row-gap mp-filter">
        <span class="mp-filter-lab">{{ tt('类型') }}</span>
        <el-radio-group v-model="kindFilter" size="small" @change="loadList">
          <el-radio-button label="">{{ tt('全部') }}</el-radio-button>
          <el-radio-button label="组装">{{ tt('组装') }}</el-radio-button>
          <el-radio-button label="混料">{{ tt('混料') }}</el-radio-button>
        </el-radio-group>
      </div>
    </section>

    <!-- ③ 未完成 -->
    <section class="mp-card">
      <div class="mp-grp-head" @click="openOpen = !openOpen">
        <span class="mp-grp-title">{{ tt('未完成') }}</span>
        <span class="mp-grp-num">{{ list.open.length }}<i v-if="list.openTotal > list.open.length"> / {{ list.openTotal }}</i></span>
        <span class="mp-grp-arrow" :class="{ open: openOpen }">›</span>
      </div>
      <template v-if="openOpen">
        <div v-if="!list.open.length" class="mp-empty">{{ tt('没有未完成的单据') }}</div>
        <div
          v-for="d in list.open"
          :key="d.id"
          class="mp-doc"
          @click="openDoc(d.id)"
        >
          <div class="mp-doc-l1">
            <span class="mp-doc-no mono">{{ d.领料单号 || tt('未生成') }}</span>
            <span class="mp-doc-kind">{{ tt(d.领料类型 || '组装') }}</span>
            <!-- 2026-12-11(方案 §4.1 第 1 条):组装分批后同类型会出现多行,必须标「第 N 批」 -->
            <span v-if="Number(d.批次号) > 1" class="mp-doc-batch">{{ tt('第{n}批').replace('{n}', String(d.批次号 || 1)) }}</span>
            <span class="mp-doc-state">{{ tt(issueState(d)) }}</span>
          </div>
          <div class="mp-doc-l2">
            <span class="mp-doc-wo">{{ d.工单号 }}<i v-if="d.工单行号"> #{{ d.工单行号 }}</i></span>
            <span class="mp-doc-prog">{{ progText(d) }}</span>
          </div>
          <div class="mp-doc-l3">
            <span class="mp-doc-p">{{ d.产品名称 || d.产品编号 || '—' }}</span>
            <span class="mp-doc-t">{{ d.创建人 || '' }} {{ d.创建时间 || '' }}</span>
          </div>
          <!-- 🔴 2026-11-04 用户口径:「生产领料也要更新」——
               与开单工作台同一口径:卡片上直接给出 物料编码 / 规格型号 / 计量单位,
               不必点进单据才知道。缺值显示 —。 -->
          <div class="mp-doc-l4">
            <span><i>{{ tt('物料编码') }}</i>{{ d.产品编号 || '—' }}</span>
            <span><i>{{ tt('规格型号') }}</i>{{ d.产品规格 || '—' }}</span>
            <span><i>{{ tt('计量单位') }}</i>{{ d.产品单位 || '—' }}</span>
          </div>
        </div>
      </template>
    </section>

    <!-- ④ 已完成 -->
    <section class="mp-card">
      <div class="mp-grp-head" @click="openDone = !openDone">
        <span class="mp-grp-title">{{ tt('已完成') }}</span>
        <span class="mp-grp-num">{{ list.done.length }}<i v-if="list.doneTotal > list.done.length"> / {{ list.doneTotal }}</i></span>
        <span class="mp-grp-arrow" :class="{ open: openDone }">›</span>
      </div>
      <template v-if="openDone">
        <div v-if="!list.done.length" class="mp-empty">{{ tt('还没有已完成的单据') }}</div>
        <div
          v-for="d in list.done"
          :key="d.id"
          class="mp-doc is-done"
          @click="openDoc(d.id)"
        >
          <div class="mp-doc-l1">
            <span class="mp-doc-no mono">{{ d.领料单号 || '—' }}</span>
            <span class="mp-doc-kind">{{ tt(d.领料类型 || '组装') }}</span>
            <span v-if="Number(d.批次号) > 1" class="mp-doc-batch">{{ tt('第{n}批').replace('{n}', String(d.批次号 || 1)) }}</span>
            <!-- 退料标志(2026-10-30 第三轮):退过料的单在列表里就能认出来 -->
            <span v-if="hasReturn(d)" class="mp-flag" :title="d.退料单号">{{ tt('含退料') }}</span>
            <span class="mp-doc-state is-done">{{ tt(issueState(d)) }}</span>
          </div>
          <div class="mp-doc-l2">
            <span class="mp-doc-wo">{{ d.工单号 }}<i v-if="d.工单行号"> #{{ d.工单行号 }}</i></span>
            <span class="mp-doc-prog">{{ progText(d) }}</span>
          </div>
          <div class="mp-doc-l3">
            <span class="mp-doc-p">{{ d.产品名称 || d.产品编号 || '—' }}</span>
            <span class="mp-doc-t">{{ d.提交人 || '' }} {{ d.提交时间 || '' }}</span>
          </div>
          <!-- 已完成同样列出 物料编码/规格型号/计量单位(2026-11-04) -->
          <div class="mp-doc-l4">
            <span><i>{{ tt('物料编码') }}</i>{{ d.产品编号 || '—' }}</span>
            <span><i>{{ tt('规格型号') }}</i>{{ d.产品规格 || '—' }}</span>
            <span><i>{{ tt('计量单位') }}</i>{{ d.产品单位 || '—' }}</span>
          </div>
        </div>
      </template>
    </section>

    <!-- 扫工单码(分不出组装/混料)时的选择框;扫领料单纸面二维码不会走到这里 -->
    <PickKindDialog v-model="kindVisible" :docs="kindDocs" @pick="(d) => openDoc(d.id)" />
    <PickRecallNotice :busy="listLoading || locateLoading || kindVisible || scanPending"
      @open="openDoc" @reload="loadList" @visible="recallOpen = $event" />
    </template>
  </div>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import request from '@core/request'
import { tt } from '@/i18n'
import { fmtQty, locateQueryOf, issueState } from '@/business/mobilePick'
import { focusScanNow } from '@/business/scanFocus'
import PickKindDialog from './PickKindDialog.vue'
import PickRecallNotice from './PickRecallNotice.vue'
import OtherPickIssue from './OtherPickIssue.vue'

const router = useRouter()
const user = useUserStore()
const otherMode = ref(false)
const otherPage = ref(null)
const pageLocked = computed(() => scanPending.value || locateLoading.value || kindVisible.value
  || recallOpen.value || (otherMode.value && otherPage.value?.locked))
watch(otherMode, other => {
  if (other) return
  loadList()
  focusScanNow(() => scanInput.value)
})

const keyword = ref('')
/**
 * 类型筛选(2026-12-11,方案 §4.1):'' = 全部 / '组装' / '混料'。
 * 混料没结单前会长期停在「未完成」,只加筛选、不拆页。
 */
const kindFilter = ref('')
const listLoading = ref(false)
const locateText = ref('')
const locateLoading = ref(false)
/** 扫码/定位框:PDA 连扫用(2026-11-16 用户口径,见 business/scanFocus.js) */
const scanInput = ref(null)
const errText = ref('')
const okText = ref('')
/** 点了「扫码」后是否还在等壳回调 —— 用来兜底提示"没收到扫码结果"(2026-11-01) */
const recallOpen = ref(false)
const scanPending = ref(false)
let scanTimer = null
const openOpen = ref(true)
const openDone = ref(false)
/** 扫工单码时同一工单行有组装 + 混料两张 ⇒ 弹窗选(2026-11-18 用户口径) */
const kindVisible = ref(false)
const kindDocs = ref([])

const list = reactive({ open: [], done: [], openTotal: 0, doneTotal: 0 })

/** 扫码桥:两个安卓壳都注入 window.YjNative(自研 ZXing),网页版没有 */
const nativeScan = typeof window !== 'undefined' && !!(window.YjNative && window.YjNative.scan)
const baseUrl = (() => {
  try { return (window.YjNative && window.YjNative.getBaseUrl && window.YjNative.getBaseUrl()) || '' } catch { return '' }
})()

/** 工单页扫单据，其他领料申请在明细里扫物料。 */
function scanInto() {
  if (!(window.YjNative && typeof window.YjNative.scan === 'function')) {
    showErr(tt('调不起相机,请改用输入框扫码枪或手工输入'))
    return
  }
  try {
    window.YjNative.scan()
  } catch {
    showErr(tt('调不起相机,请改用输入框扫码枪或手工输入'))
    return
  }
  // ── 兜底:壳里回调可能根本不来(相机权限被拒、原生扫码页崩了、WebView 被回收…)
  //    那时页面就是"点了扫码,什么也没发生"。等 10 秒还没回调,主动告诉人一声。
  scanPending.value = true
  if (scanTimer) clearTimeout(scanTimer)
  scanTimer = setTimeout(() => {
    if (!scanPending.value) return
    scanPending.value = false
    showErr(tt('没有收到扫码结果:请确认相机权限已允许;也可以直接用扫码枪扫进输入框'))
  }, 10000)
}

/**
 * 扫到工单码 `0@GD-2026-10-0221@1001` → 工单号 + 行号(1000+行号)→ **定位并打开那张单**。
 *
 * <p>本页**不生成**任何东西:用户口径「中间还可以扫描工单号(直接查看对应的领料单据)」;
 * 生单在独立面板「生成工单领料/退料单」里做。
 */
function applyScan(code) {
  const text = String(code || '').trim()
  if (!text) return
  // 2026-11-18:扫领料单纸面码(带 @A/@M)⇒ 直接开对应那张;扫工单码 ⇒ openByCode 里弹窗选组装/混料
  openByCode(text)
}

/**
 * 顶部的红字提示 —— 同时**把页面滚到顶部**。
 *
 * 用户 2026-11-01 报障「扫码后没反应」:提示本来写在页面顶部的 `mp-err` 里,
 * 但现场人是在**中间那条扫码框**上操作,手机屏小、提示常常在视野之外,
 * 于是"其实提示了、他看不见" ⇒ 看起来就是没反应。
 * 所以这里除了写提示,还要把人拽回顶部;手机壳里再补一声 toast(更显眼)。
 */
function showErr(msg) {
  if (otherMode.value) return otherPage.value?.scanError(msg)
  errText.value = msg
  clearOk()
  try { window.scrollTo({ top: 0, behavior: 'smooth' }) } catch { /* 老 WebView 没有 options */ }
  try {
    if (window.YjNative && typeof window.YjNative.toast === 'function') window.YjNative.toast(msg)
  } catch { /* 壳里没有 toast 也不影响 */ }
}

function clearOk() { okText.value = '' }

/**
 * 刷新按钮:重拉列表 + 清掉旧提示。
 *
 * <p>为什么要一个按钮而不只靠 onActivated:现场常遇到"人不在页面上、状态被别处改了"
 * (另一台手机提交了、仓管刚审批了),回到页面时数据是旧的。给一个明确的手动刷新,
 * 比让人怀疑"系统是不是没保存"要好。
 */
async function refreshAll() {
  if (otherMode.value) return otherPage.value?.refresh()
  clearMsg()
  await loadList()
  if (!errText.value) okText.value = tt('已刷新')
}

onMounted(() => {
  bindScan()
  loadList()
  // PDA 连扫(2026-11-16):进页面光标就落在扫码/定位框
  focusScanNow(() => recallOpen.value ? null : scanInput.value, { delay: 350 })
})

/**
 * 本页的扫码回调(具名,便于 onDeactivated 按引用撤销)。
 *
 * ⚠ `ok=false` 分支**不能静默 return**(2026-11-01):相机取消、码没识别出来、
 * 权限被拒,many 种情况都会走到这里,静默就是"点了扫码啥也没发生"。
 */
function onScanResult(code, ok) {
  scanPending.value = false
  if (scanTimer) { clearTimeout(scanTimer); scanTimer = null }
  if (recallOpen.value) return
  if (!ok || !String(code || '').trim()) {
    showErr(tt('没有识别到二维码,请重试;也可以直接用扫码枪扫进下面的输入框'))
    return
  }
  if (otherMode.value) otherPage.value?.locate(code)
  else applyScan(code)
}

/** 把本页的回调挂到壳上 */
function bindScan() {
  if (typeof window !== 'undefined') window.__yjScanResult = onScanResult
}

/**
 * 🔴 keep-alive 下**必须**自己判断"是不是又被激活"。
 *
 * <p>PortalLayout 用 `<component :is>` + keep-alive 缓存页面实例(按 route.path 做 key),
 * 所以从单据明细点「返回」回到本页时,**实例是旧的、onMounted 不会重跑** ——
 * 列表还停着你离开那一刻的数据(刚提交完的单还显示在"未完成"里)。
 * 用户 2026-11-01 口径:「手机端应该有一个刷新按钮,不然会出现旧缓存没跟新状态问题」。
 *
 * <p>首次挂载时 mounted 已经加载过一次,这里跳过,避免开页面就发两次请求。
 *
 * <p>🔴 2026-11-02 用户报障「扫一次之后再扫就显示找不到那个编码的单据,关掉 App 重进又好了」:
 * 根因就是**这个全局回调只有一个槽,三个手机页都在 onMounted 里无条件覆盖它**。
 * 列表 → 明细(明细页把回调换成"按物料找") → 返回列表(keep-alive,列表的 mounted 不重跑)
 * ⇒ 回调还停在明细页的,拿着工单码去按物料找,自然"找不到";重启 App 列表页重新 mounted 才对。
 * 故:**每次被激活都重新绑定自己的回调**,离开时按引用撤销(撤销要判引用,别把别人的删掉)。
 */
let activatedOnce = false
onActivated(() => {
  bindScan()
  if (!activatedOnce) { activatedOnce = true; return }
  if (otherMode.value) return otherPage.value?.resume()
  loadList()
  // keep-alive 回来时也要把光标放回扫码框(2026-11-18:扫码页统一口径)
  focusScanNow(() => recallOpen.value ? null : scanInput.value, { delay: 250 })
})

function unbindScan() {
  clearTimeout(scanTimer)
  scanPending.value = false
  try { if (window.__yjScanResult === onScanResult) delete window.__yjScanResult } catch { /* ignore */ }
}

onDeactivated(unbindScan)
onBeforeUnmount(unbindScan)

function clearMsg() {
  errText.value = ''
  okText.value = ''
}

function errMsgOf(e) {
  return e?.response?.data?.message || e?.message || ''
}

/**
 * 这张单是否含退料(2026-10-30 第三轮;同日修正)。
 *
 * <p>判据两道:① 台账上的「退料单号」非空(退过料才会被 appendReturnNo 写上);
 * ② **必须已完成** —— 退料只能在已提交过账之后做,未完成的单不可能退过料。
 * 只看①会把第一版遗留的空退料单(如 OI-2026-10-0005)误当成"含退料",
 * 用户 2026-10-30 截图报障「未完成为什么又含退料」即此。
 */
function hasReturn(d) {
  return !!(d && String(d.状态 || '') === '已完成'
    && d.退料单号 && String(d.退料单号).trim())
}

let listVersion = 0
async function loadList() {
  const version = ++listVersion
  listLoading.value = true
  clearMsg()
  try {
    const res = await request.get('/px/mobilePick/list', {
      params: {
        keyword: String(keyword.value || '').trim() || undefined,
        // 2026-12-11:类型筛选(空 = 全部)
        kind: String(kindFilter.value || '').trim() || undefined,
      },
    })
    const d = res.data?.data || res.data || {}
    if (version !== listVersion) return
    list.open = Array.isArray(d.open) ? d.open : []
    list.done = Array.isArray(d.done) ? d.done : []
    list.openTotal = Number(d.openTotal) || list.open.length
    list.doneTotal = Number(d.doneTotal) || list.done.length
  } catch (e) {
    if (version === listVersion) errText.value = errMsgOf(e) || tt('查询失败')
  } finally {
    if (version === listVersion) listLoading.value = false
  }
}

/** 按行换算后的重量才能汇总。组装、单位未识别、旧服务端按发齐项数显示。 */
function progText(d) {
  const times = tt('已提交{n}次').replace('{n}', String(d.已提交次数 || 0))
  if (d.领料类型 === '混料' && Number(d.需求千克) > 0) {
    return `${tt('已发')} ${fmtQty(d.已发千克)}/${fmtQty(d.需求千克)} kg · ${times}`
  }
  const done = d.领满项数 ?? d.已领项数 ?? 0
  return `${tt('发齐项数')} ${done}/${d.需求项数 || d.物料项数 || 0} · ${times}`
}

/**
 * 扫工单号/领料单码 → 直接打开对应的领料单据。
 *
 * <p>本页**只定位不生成**(生单已独立成面板「生成工单领料/退料单」,2026-10-30 第二轮)。
 *
 * <p>🔴 2026-11-18 用户口径:
 *   「生产领料扫混料和扫组装的二维码,都是跳到组装的单据界面,这个不对」+
 *   「如果领料退料扫的是工单码,就要弹窗选择是混料还是组装。如果是领料单上的二维码就直接跳转」
 * ⇒ 领料单纸面二维码第 4 段是领料标记(A=组装 / M=混料),解析出来当 kind 传给后端,
 *   后端只回那一张 ⇒ **直接跳转**;工单码没有标记、同一工单行又开了两张 ⇒ **弹窗选**。
 */
async function openByCode(raw) {
  if (locateLoading.value || recallOpen.value) return
  const q = locateQueryOf(raw)
  clearMsg()
  if (!q.wo && !q.docNo) { showErr(tt('请先扫描或输入工单号')); return }
  locateLoading.value = true
  try {
    const params = { woNo: q.wo }
    if (q.line > 0) params.line = q.line
    if (q.kind) params.kind = q.kind
    // 2026-12-11(方案 §4.1 第 4 条):混料每轮一张单,纸面二维码第 5 段是本轮单号 ——
    //   带上它后端才能定位到**那一轮**所在的台账。
    if (q.docNo) params.docNo = q.docNo
    const res = await request.get('/px/mobilePick/locate', { params })
    const d = res.data?.data || res.data || {}
    locateText.value = String(raw || '').trim()
    // ⚠ 先看「单据[]」再判 found:后端命中整组时 found=true 且带多张单(组装各批 + 混料),
    //   以前在这里直接 openDoc(d.id) ⇒ 扫工单码永远跳组装、弹窗永远出不来(2026-11-18 实测);
    //   2026-12-11 起同类型还可能有第 2/3 批 ⇒ 一张以上就弹窗让人选。
    const docs = Array.isArray(d.单据) ? d.单据 : []
    if (docs.length > 1) {
      kindDocs.value = docs
      kindVisible.value = true
      return
    }
    if (d.found) {
      openDoc(d.id)
      return
    }
    if (d.hint === 'no-doc-kind') {
      showErr(`${tt('没有找到这个工单/单据')} · ${tt(q.kind)} (${q.wo})`)
      return
    }
    if (d.hint === 'multi-line' && Array.isArray(d.candidates) && d.candidates.length) {
      // 工单号下有多行,且都开过单 ⇒ 让用户选一行(不替他猜)
      showErr(`${tt('该工单有多个工单行已开单,请点下面任意一行打开')}`)
      list.open = d.candidates.map((c) => ({
        id: c.id, 工单号: q.wo, 工单行号: c.工单行号, 领料单号: '', 状态: '未完成',
        已领项数: 0, 物料项数: 0, 产品名称: '', 创建人: '', 创建时间: '',
      }))
      openOpen.value = true
      return
    }
    // 分情况说清楚(2026-11-01):现场最容易混淆的是"单据不存在"和"单据已作废"
    if (d.hint === 'voided') {
      showErr(tt('这张单据已作废,不能再打开') + ' (' + q.wo + ')')
      return
    }
    showErr(tt('没有找到这个工单/单据') + ' (' + q.wo + '):' +
      tt('工单要先生成领料单;已完成、未完成的单据都可以直接打开'))
  } catch (e) {
    showErr(errMsgOf(e) || tt('查询失败'))
  } finally {
    locateLoading.value = false
    // PDA 连扫(2026-11-16):定位/扫码结束光标回到扫码框(打开单据时页面会跳走,聚焦无副作用)
    focusScanNow(() => recallOpen.value ? null : scanInput.value, { delay: 150 })
  }
}

function openDoc(id) {
  if (!id) return
  router.push({ path: '/panelx/list/MOBILE_PICK/doc', query: { id: String(id) } })
}
</script>

<style scoped>
@import './otherPickModes.css';
/* 手机 375 宽为基准:不横向滚动;命中区 ≥44px;数量右对齐(等宽数字);无装饰动画。
   与 MobilePick.vue 的视觉语言保持一致(同一组卡片/标题/提示条样式)。 */
.mp {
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
.mp * { box-sizing: border-box; }

.mp-top {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 48px;
  padding: 0 12px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.mp-title { font-size: 16px; font-weight: 600; }
.mp-head { display: flex; flex-direction: column; min-width: 0; }
.mp-base {
  max-width: 42vw; font-size: 11px; color: var(--el-text-color-secondary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mp-sub { flex: 1; min-width: 0; margin-left: 4px; font-size: 12px; color: var(--el-text-color-secondary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 刷新按钮:右上角固定,不参与挤压 */
.mp-refresh { flex: none; }

.mp-card {
  margin: 10px 12px 0;
  padding: 12px;
  background: var(--el-bg-color);
  border-radius: 8px;
  border: 1px solid var(--el-border-color-lighter);
}
.mp-sec { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.mp-sec-note { font-size: 11px; font-weight: 400; color: var(--el-text-color-secondary); }

.mp-row { display: flex; align-items: center; gap: 8px; }
.mp-row-gap { margin-top: 8px; }
.mp-row :deep(.el-input) { flex: 1; min-width: 0; }
.mp-row :deep(.el-button) { height: 44px; min-width: 64px; margin-left: 0; }
.mp-row :deep(.el-input__wrapper) { min-height: 44px; }
.mp-row :deep(.el-input__inner) { font-size: 16px; }   /* 16px 以下 iOS 会自动放大 */

/* 开单入口样式已删除(2026-10-30 第三轮:本面板只看单据,不再有"去生成"跳转) */
.mp-hint { margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.6; }

/* 分组头 = 展开/收起开关(用户口径「已完成和未完成都可以展开和收缩」) */
.mp-grp-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  cursor: pointer;
  user-select: none;
}
.mp-grp-title { font-size: 14px; font-weight: 600; }
.mp-grp-num {
  min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px;
}
.mp-grp-num i { font-style: normal; color: var(--el-text-color-placeholder); }
.mp-grp-arrow {
  margin-left: auto;
  font-size: 18px;
  line-height: 1;
  color: var(--el-text-color-secondary);
  transform: rotate(90deg);
  transition: transform .15s ease;
}
.mp-grp-arrow.open { transform: rotate(-90deg); }

.mp-doc {
  padding: 8px 0;
  border-top: 1px solid var(--el-border-color-lighter);
  cursor: pointer;
}
.mp-doc:active { background: var(--el-fill-color-lighter); }
.mp-doc.is-done { opacity: .82; }
.mp-doc-l1 { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.mp-doc-no { font-size: 14px; font-weight: 600; }
/* 领料类型标(2026-11-18 / 2026-12-02):卡片上区分组装 / 混料 */
.mp-doc-kind { padding: 0 6px; border-radius: 8px; font-size: 11px; background: var(--el-color-warning-light-9); color: var(--el-color-warning); }
/* 退料标志(2026-10-30 第三轮):含退料的单在列表里一眼可辨 */
.mp-flag {
  padding: 0 6px; border-radius: 4px; font-size: 11px; white-space: nowrap;
  background: var(--el-color-warning-light-8); color: var(--el-color-warning-dark-2);
}
.mp-doc-state {
  margin-left: auto; padding: 0 6px; border-radius: 4px; font-size: 11px;
  background: var(--el-color-warning-light-8); color: var(--el-color-warning-dark-2);
}
/* 批次标(2026-12-11 方案 §4.1 第 1 条):组装分批后同类型多行,必须标「第 N 批」 */
.mp-doc-batch {
  padding: 0 6px; border-radius: 4px; font-size: 11px; white-space: nowrap;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary);
}
/* 类型筛选(2026-12-11 方案 §4.1):只加筛选、不拆页 */
.mp-filter { flex-wrap: wrap; }
.mp-filter-lab { flex: none; font-size: 12px; color: var(--el-text-color-secondary); }
.mp-filter :deep(.el-radio-group) { flex: 1; min-width: 0; }
.mp-doc-state.is-done { background: var(--el-color-success-light-8); color: var(--el-color-success-dark-2); }
.mp-doc-l2 { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 8px; margin-top: 2px; font-size: 12px; }
.mp-doc-wo { overflow-wrap: anywhere; color: var(--el-text-color-regular); }
.mp-doc-wo i { font-style: normal; color: var(--el-text-color-secondary); }
.mp-doc-prog { margin-left: auto; color: var(--el-text-color-secondary); font-variant-numeric: tabular-nums; }
.mp-doc-l3 { display: flex; align-items: baseline; gap: 8px; margin-top: 2px; font-size: 12px; }
/* 产品编码/规格型号/单位(2026-11-04):窄屏 flex-wrap 自动换行 */
.mp-doc-l4 { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 3px; font-size: 11px; color: var(--el-text-color-secondary); }
.mp-doc-l4 > span { display: inline-flex; align-items: baseline; gap: 3px; min-width: 0; max-width: 100%; }
.mp-doc-l4 > span > i { font-style: normal; flex: none; color: var(--el-text-color-placeholder); }
.mp-doc-p { flex: 1; min-width: 0; color: var(--el-text-color-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mp-doc-t { flex: none; color: var(--el-text-color-placeholder); font-size: 11px; }

.mp-empty { padding: 18px 0; text-align: center; font-size: 13px; color: var(--el-text-color-secondary); }

.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace; }

.mp-err,
.mp-ok {
  margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5;
}
.mp-err { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.mp-ok { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }

.mp-foot {
  display: flex; gap: 10px; margin: 12px 12px 0; padding: 10px 12px;
  margin-top: auto;
  background: var(--el-bg-color); border: 1px solid var(--el-border-color-lighter); border-radius: 8px;
}
.mp-foot :deep(.el-button) { flex: 1; height: 46px; margin: 0; }

/* 桌面左侧查询，右侧依次显示未完成和已完成。 */
@media (min-width: 900px) {
  .mp { display: grid; grid-template-columns: minmax(0, 420px) minmax(0, 1fr); gap: 12px; align-items: start; }
  .mp-top, .mp-modes, .mp-err, .mp-ok, .mp-foot { grid-column: 1 / -1; }
  .mp-modes { margin: 0; }
  .mp-card { margin: 0 0 12px; grid-column: 2; }
  .mp-card:first-of-type { grid-column: 1; grid-row: span 2; }
  .mp-top { margin-bottom: 0; }
}
</style>


