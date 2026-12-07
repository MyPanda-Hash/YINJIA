<!--
  MobileSemiPrint.vue — 手机扫码 · **半成品打印(列表页)**(2026-12-05 新增)

  【用户口径(原话)】
  「半成品打印:就是在混料提交后,要根据混料单据号保存,就跳转到半成品打印对应单据的界面。
   也可以后面进入到半成品打未印单据进行,进入对应单据,进行称重后打印。」

  ⇒ 本页就是「后面进入到半成品打未印单据」的那个入口:
    ① 两组清单:**未打印**(还没称过一件 / 有件没打标签)与 **已打印**(每件都打过,可补打印);
    ② 扫码/输入**混料单号**直接进那一单的称重页(混料提交后自动跳到同一个页面);
    ③ 关键字查:混料单号 / 工单号 / 产品编码 / 产品名称。

  【为什么不在这里建单】
  半成品打印的单据身份 = **混料单号**,没有"新建"这一说:混料提交才算这批半成品存在。
  没混料就没得打 —— 所以本页只有"找单"和"进单",没有新增按钮。
-->
<template>
  <div class="ms">
    <div class="ms-top">
      <div class="ms-head">
        <span class="ms-title">{{ tt('半成品称重 · 打标') }}</span>
        <span class="ms-sub">{{ tt('按混料单找单 → 成品过秤 → 打标识卡（混料提交后会自动到这里）') }}</span>
      </div>
      <el-button class="ms-refresh" size="small" :loading="loading" @click="refreshAll">{{ tt('刷新') }}</el-button>
    </div>

    <div v-if="errText" class="ms-err">{{ errText }}</div>
    <div v-if="okText" class="ms-ok">{{ okText }}</div>

    <section class="ms-card">
      <div class="ms-sec">{{ tt('查找单据') }}</div>
      <div class="ms-row">
        <el-input
          v-model="keyword"
          :placeholder="tt('混料单号 / 工单号 / 产品名称')"
          size="large"
          clearable
          @keyup.enter="loadList"
        />
        <el-button type="primary" size="large" :loading="loading" @click="loadList">{{ tt('查询') }}</el-button>
      </div>
      <div class="ms-row ms-row-gap">
        <el-input
          ref="scanInput"
          v-model="docText"
          :placeholder="tt('扫混料单二维码 / 输入混料单号(PL…)')"
          size="large"
          clearable
          @keyup.enter="openDoc(docText)"
        />
        <el-button size="large" @click="openDoc(docText)">{{ tt('打开') }}</el-button>
        <el-button v-if="nativeScan" size="large" @click="scanInto">{{ tt('扫码') }}</el-button>
      </div>
      <div class="ms-hint">
        {{ tt('混料提交后手机会自动跳到这一单的称重页;事后要补打,就在这里扫/输混料单号打开') }}
      </div>
    </section>

    <section class="ms-card">
      <div class="ms-grp-head" @click="openOpen = !openOpen">
        <span class="ms-grp-title">{{ tt('未打印') }}</span>
        <span class="ms-grp-num">{{ list.open.length }}</span>
        <span class="ms-grp-arrow" :class="{ open: openOpen }">›</span>
      </div>
      <template v-if="openOpen">
        <div v-if="!list.open.length" class="ms-empty">{{ tt('没有待打印的半成品单') }}</div>
        <div v-for="d in list.open" :key="d.混料单号" class="ms-doc" @click="openDoc(d.混料单号)">
          <div class="ms-doc-l1">
            <span class="ms-doc-no mono">{{ d.混料单号 }}</span>
            <span class="ms-doc-state" :class="{ warn: d.件数 > 0 }">{{ tt(d.状态) }}</span>
          </div>
          <div class="ms-doc-l2">
            <span class="ms-doc-wo">{{ d.工单号 }}<i v-if="d.工单行号"> #{{ d.工单行号 }}</i></span>
            <span class="ms-doc-prog">{{ tt('件数') }} {{ d.件数 }}{{ d.未打印件数 ? ` · ${tt('待打')} ${d.未打印件数}` : '' }}</span>
          </div>
          <div class="ms-doc-l3">
            <span class="ms-doc-p">{{ d.产品名称 || d.产品编码 || '—' }}</span>
            <span class="ms-doc-t">{{ d.保存时间 }}</span>
          </div>
          <div class="ms-doc-l4">
            <span><i>{{ tt('批次号') }}</i>{{ d.批次号 || '—' }}</span>
            <span><i>{{ tt('件重合计') }}</i>{{ fmtQty(d.件重合计) }}</span>
            <span><i>{{ tt('投料合计') }}</i>{{ fmtQty(d.投料合计) }}</span>
          </div>
        </div>
      </template>
    </section>

    <section class="ms-card">
      <div class="ms-grp-head" @click="openDone = !openDone">
        <span class="ms-grp-title">{{ tt('已打印') }}</span>
        <span class="ms-grp-num">{{ list.done.length }}</span>
        <span class="ms-grp-arrow" :class="{ open: openDone }">›</span>
      </div>
      <template v-if="openDone">
        <div v-if="!list.done.length" class="ms-empty">{{ tt('还没有已打完标签的单') }}</div>
        <div v-for="d in list.done" :key="d.混料单号" class="ms-doc is-done" @click="openDoc(d.混料单号)">
          <div class="ms-doc-l1">
            <span class="ms-doc-no mono">{{ d.混料单号 }}</span>
            <span class="ms-doc-state is-done">{{ tt('已打印') }}</span>
          </div>
          <div class="ms-doc-l2">
            <span class="ms-doc-wo">{{ d.工单号 }}<i v-if="d.工单行号"> #{{ d.工单行号 }}</i></span>
            <span class="ms-doc-prog">{{ tt('件数') }} {{ d.件数 }}{{ d.已领件数 ? ` · ${tt('已领')} ${d.已领件数}` : '' }}</span>
          </div>
          <div class="ms-doc-l3">
            <span class="ms-doc-p">{{ d.产品名称 || d.产品编码 || '—' }}</span>
            <span class="ms-doc-t">{{ d.保存时间 }}</span>
          </div>
          <div class="ms-doc-l4">
            <span><i>{{ tt('批次号') }}</i>{{ d.批次号 || '—' }}</span>
            <span><i>{{ tt('件重合计') }}</i>{{ fmtQty(d.件重合计) }}</span>
          </div>
        </div>
      </template>
    </section>
  </div>
</template>

<script setup>
/**
 * 半成品打印 · 列表页(2026-12-05)。
 *
 * 版面与「扫码混料」列表页(MobileMixScan.vue)刻意同构:同一套顶部条、同一块查询/扫码定位、
 * 同样两组可展开收起、同样的四行卡片。改版面时请对齐那一页。
 *
 * 本页不发任何写请求:称重/打印都在明细页(MobileSemiPrintDoc.vue)。
 */
import { onActivated, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import request from '@core/request'
import { tt } from '@/i18n'
import { errMsg } from '@/business/engine'
import { scanOnce, hasNativeScan } from '@/business/nativeScan'
import { focusScanNow } from '@/business/scanFocus'

const router = useRouter()

const keyword = ref('')
const docText = ref('')
const scanInput = ref(null)
const loading = ref(false)
const errText = ref('')
const okText = ref('')
const openOpen = ref(true)
const openDone = ref(false)
const list = reactive({ open: [], done: [] })
const nativeScan = hasNativeScan()

function fmtQty(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000)
}

function errTextOf(e) {
  return errMsg(e) || e?.response?.data?.message || e?.message || ''
}

onMounted(loadList)
let activatedOnce = false
onActivated(() => {
  if (!activatedOnce) { activatedOnce = true; return }
  loadList()
})

async function loadList() {
  loading.value = true
  errText.value = ''
  try {
    const params = { keyword: keyword.value, days: 90 }
    // ⚠ 响应解包口径:core/request 的拦截器 `return res.data` ⇒ 这两个接口直接返回
    //    `{list, 条数}`(不是 ApiResult),所以要读 `res.list`(与 MobileMixScan.vue 同一写法,
    //    同时保留 `res.data?.list` 兜底,兼容将来改成 ApiResult 的情形)
    const [open, done] = await Promise.all([
      request.get('/px/semi/print/open', { params }),
      request.get('/px/semi/print/docs', { params }),
    ])
    list.open = (open && (open.list || open.data?.list)) || []
    list.done = (done && (done.list || done.data?.list)) || []
  } catch (e) {
    errText.value = errTextOf(e) || tt('加载半成品打印单失败')
  } finally {
    loading.value = false
  }
}

async function refreshAll() {
  okText.value = ''
  await loadList()
  if (!errText.value) {
    okText.value = tt('已刷新')
    setTimeout(() => { if (okText.value === tt('已刷新')) okText.value = '' }, 1500)
  }
}

/** 扫到/输入混料单号 → 进那一单的称重页(混料提交后自动跳的也是这个地址) */
function openDoc(no) {
  const docNo = String(no || '').trim()
  if (!docNo) { errText.value = tt('请先扫或输入混料单号'); return }
  errText.value = ''
  router.push({ path: '/panelx/list/MOBILE_SEMI_PRINT/doc', query: { docNo } })
}

async function scanInto() {
  const r = await scanOnce({ formats: ['CODE_128', 'CODE_39', 'EAN_13', 'QR_CODE'] })
  if (!r.ok) {
    if (r.reason !== 'cancelled') errText.value = tt('没有识别到二维码,请重试;也可以直接用扫码枪扫进输入框')
    return
  }
  docText.value = r.text
  openDoc(r.text)
  focusScanNow(() => scanInput.value, { delay: 120 })
}
</script>

<style scoped>
.ms {
  box-sizing: border-box; display: flex; flex-direction: column;
  width: 100%; max-width: 1180px; margin: 0 auto; padding: 0 0 16px;
  background: var(--el-bg-color-page); min-height: calc(100vh - 130px);
}
.ms * { box-sizing: border-box; }

.ms-top {
  position: sticky; top: 0; z-index: 10; display: flex; align-items: center; gap: 8px;
  height: 48px; padding: 0 12px;
  background: var(--el-bg-color); border-bottom: 1px solid var(--el-border-color-lighter);
}
.ms-head { display: flex; flex-direction: column; min-width: 0; }
.ms-title { font-size: 16px; font-weight: 600; }
.ms-sub { font-size: 11px; color: var(--el-text-color-secondary); }
.ms-refresh { flex: none; margin-left: auto; }

.ms-card {
  margin: 10px 12px 0; padding: 12px;
  background: var(--el-bg-color); border-radius: 8px; border: 1px solid var(--el-border-color-lighter);
}
.ms-sec { font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.ms-row { display: flex; align-items: center; gap: 8px; }
.ms-row-gap { margin-top: 8px; }
.ms-row :deep(.el-input) { flex: 1; min-width: 0; }
.ms-row :deep(.el-button) { height: 44px; min-width: 64px; margin-left: 0; }
.ms-row :deep(.el-input__wrapper) { min-height: 44px; }
.ms-row :deep(.el-input__inner) { font-size: 16px; }
.ms-hint { margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.6; }

.ms-grp-head { display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none; }
.ms-grp-title { font-size: 14px; font-weight: 600; }
.ms-grp-num {
  min-width: 20px; padding: 0 6px; border-radius: 10px; text-align: center;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 12px;
}
.ms-grp-arrow { margin-left: auto; font-size: 18px; color: var(--el-text-color-secondary); transform: rotate(90deg); transition: transform .15s; }
.ms-grp-arrow.open { transform: rotate(-90deg); }

.ms-doc {
  margin-top: 8px; padding: 10px; border-radius: 6px;
  background: var(--el-fill-color-lighter); border-left: 3px solid var(--el-color-warning);
  cursor: pointer;
}
.ms-doc.is-done { border-left-color: var(--el-color-success); }
.ms-doc-l1 { display: flex; align-items: center; gap: 8px; }
.ms-doc-no { font-size: 14px; font-weight: 600; }
.ms-doc-state {
  margin-left: auto; padding: 0 6px; border-radius: 4px; font-size: 11px;
  background: var(--el-color-info-light-9); color: var(--el-color-info-dark-2);
}
.ms-doc-state.warn { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.ms-doc-state.is-done { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.ms-doc-l2 { margin-top: 4px; display: flex; align-items: baseline; gap: 8px; font-size: 12px; }
.ms-doc-wo { color: var(--el-text-color-regular); }
.ms-doc-wo i { font-style: normal; color: var(--el-text-color-secondary); }
.ms-doc-prog { margin-left: auto; color: var(--el-text-color-secondary); }
.ms-doc-l3 { margin-top: 2px; display: flex; align-items: baseline; gap: 8px; font-size: 12px; }
.ms-doc-p { color: var(--el-text-color-regular); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ms-doc-t { margin-left: auto; flex: none; color: var(--el-text-color-secondary); font-size: 11px; }
.ms-doc-l4 { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 10px; font-size: 11px; color: var(--el-text-color-regular); }
.ms-doc-l4 i { font-style: normal; color: var(--el-text-color-secondary); margin-right: 3px; }

.ms-empty { padding: 14px 0; text-align: center; font-size: 13px; color: var(--el-text-color-secondary); }
.ms-err, .ms-ok { margin: 10px 12px 0; padding: 10px 12px; border-radius: 6px; font-size: 13px; line-height: 1.5; }
.ms-err { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.ms-ok { background: var(--el-color-success-light-9); color: var(--el-color-success-dark-2); }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace; }
</style>
