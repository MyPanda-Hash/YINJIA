<!--
  WoBomSheet.vue — 电脑端「生产计划 → 工单物料表」(2026-12-11)

  【方案】docs/plans/2026-12-11-工单物料表扫码与打印-实施方案.md
  【契约】docs/development/工单物料表扫码与打印-20261211.md

  【用户口径(方案 §1 电脑端那一行)】
  「查找工单并选中一条工单行,切换「组装」或「混料」页签,预览后点「打印」;在浏览器打印窗口选本机
   或网络打印机,也可保存 PDF。」「电脑页面顶部按工单号查询,单选结果中的一条有效工单行,并显示
   工单号、行号和产品。下方设「组装」「混料」两个页签,默认打开「组装」。切换页签沿用已选工单行,
   「打印」只输出当前页签。」

  【页面职责只有三件】
    ① 按工单号查行并**单选**一行(多行时绝不替人猜一行 —— 猜错就把别的产品的料打成这张单);
    ② 切「组装 / 混料」页签(混料一个工单行可能有多个半成品 ⇒ 再选一个半成品);
    ③ 预览 + 打印。打印走**服务端校验过的同一份纸面**:
       POST /px/woBomSheet/print {目标:'local'} → 服务端重算并校验预览标识 →
       回纸面 → core/panel/printChannel.printInPage 在本机出纸(不打进车间队列)。
       方案 §4「关闭打印对话框时留在当前工单行与页签」⇒ 打印层是覆盖层,本页状态一个字段都不动。

  【为什么预览区直接 v-html 纸面 HTML】
    纸面 HTML 由 business/woBomSheet.js 的 sheetHtml() 生成,**与真正打印出去的是同一份**
    (同一行代码、同一份服务端数据)⇒ 屏幕上看到什么,纸上就是什么,不会出现"预览好看、打出来缺列"。
    非管理员/无 print 权时「打印」按钮置灰,但预览照常可看(方案 §5「查看权限可预览,打印动作按独立权限校验」)。

  数据接口(全部只读,除了打印入队):
    GET  /api/px/woBomSheet/lines?orderNo=        工单行列表
    GET  /api/px/woBomSheet/preview?orderNo=&lineNo=&kind=&semiCode=
    POST /api/px/woBomSheet/print                 {目标:'local'}
-->
<template>
  <div class="wbs-page">
    <div class="wbs-bar">
      <div class="wbs-title-wrap">
        <span class="wbs-title">{{ tt('工单物料表') }}</span>
        <span class="wbs-sub">{{ tt('按工单号查行 → 选一行 → 切「组装」「混料」→ 预览 → 打印') }}</span>
      </div>
      <el-button size="small" :loading="loading" @click="reload">
        <el-icon><Refresh /></el-icon>{{ tt('刷新') }}
      </el-button>
    </div>

    <div v-if="errText" class="wbs-msg wbs-msg-err">{{ errText }}</div>
    <div v-if="okText" class="wbs-msg wbs-msg-ok">{{ okText }}</div>

    <!-- ① 查工单行 -->
    <section class="wbs-card">
      <div class="wbs-sec">
        <span class="wbs-sec-t">{{ tt('查工单') }}</span>
        <span class="wbs-sec-h">{{ tt('扫工单码或用扫码枪扫进输入框,回车即查') }}</span>
      </div>
      <div class="wbs-row">
        <el-input
          ref="kwInput"
          v-model="keyword"
          class="wbs-kw"
          clearable
          size="large"
          :placeholder="tt('工单号(如 GD-2026-10-0229)')"
          @keyup.enter="reload"
        />
        <el-button type="primary" size="large" :loading="loading" @click="reload">{{ tt('查询') }}</el-button>
      </div>

      <el-table
        v-if="lines.length"
        :data="lines"
        size="small"
        class="wbs-table"
        highlight-current-row
        :current-row-key="currentRowKey"
        row-key="rowKey"
        @row-click="pickLine"
      >
        <el-table-column :label="tt('选择')" width="60" align="center">
          <template #default="{ row }">
            <el-icon v-if="row.rowKey === currentRowKey" class="wbs-picked"><Select /></el-icon>
            <span v-else class="wbs-unpicked">○</span>
          </template>
        </el-table-column>
        <el-table-column prop="工单号" :label="tt('工单号')" min-width="130" />
        <el-table-column prop="工单行号" :label="tt('行号')" width="70" align="center" />
        <el-table-column prop="产品编码" :label="tt('产品编码')" min-width="110" />
        <el-table-column prop="产品名称" :label="tt('产品名称')" min-width="170" show-overflow-tooltip />
        <el-table-column prop="产品规格" :label="tt('产品规格')" min-width="120" show-overflow-tooltip />
        <el-table-column :label="tt('排产数量')" width="100" align="right">
          <template #default="{ row }">{{ fmtQty(row.排产数量) }}</template>
        </el-table-column>
      </el-table>
      <div v-else-if="queried" class="wbs-empty">{{ tt('没有找到这张工单的有效行(可能已作废,请核对二维码)') }}</div>
    </section>

    <!-- ② 页签 + 半成品 + 打印 -->
    <section v-if="selected" class="wbs-card">
      <div class="wbs-ident">
        <span class="wbs-ident-wo mono">{{ selected.工单号 }}<i>#{{ selected.工单行号 }}</i></span>
        <span class="wbs-ident-p">{{ selected.产品编码 }} · {{ selected.产品名称 }}</span>
        <span class="wbs-ident-q">{{ tt('排产数量') }} <b>{{ fmtQty(selected.排产数量) }}</b></span>
      </div>

      <el-tabs v-model="kind" class="wbs-tabs" @tab-change="onKindChange">
        <el-tab-pane :label="tt('组装')" name="组装" />
        <el-tab-pane :label="tt('混料')" name="混料" />
      </el-tabs>

      <div class="wbs-ops">
        <template v-if="kind === '混料'">
          <span class="wbs-op-label">{{ tt('混料半成品') }}</span>
          <el-select
            v-model="semiCode"
            class="wbs-semi"
            size="default"
            :placeholder="tt('选择要打印的混料半成品')"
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
        </template>
        <el-button
          type="primary"
          :loading="printing"
          :disabled="!canPrint"
          class="wbs-print"
          @click="doPrint"
        >
          <el-icon><Printer /></el-icon>{{ tt('打印') }}
        </el-button>
        <span class="wbs-hint">{{ printHint }}</span>
      </div>
    </section>

    <!-- ③ 预览(与出纸同一份 HTML) -->
    <section v-if="preview" class="wbs-preview">
      <div class="wbs-sec">
        <span class="wbs-sec-t">{{ tt('预览') }}</span>
        <span class="wbs-sec-h">{{ tt('A4 纵向;续页重复工单身份与明细表头') }}</span>
      </div>
      <div class="wbs-paper" v-html="previewHtml" />
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Printer, Refresh, Select } from '@element-plus/icons-vue'
import request from '@core/request'
import { errMsg } from '@/business/engine'
import { tt } from '@/i18n'
import { printInPage } from '@core/panel/printChannel'
import { KIND_ASM, KIND_MIX, semiChoices, sheetHtml } from '@/business/woBomSheet'

/** 工单行列表(带 rowKey,给 el-table 的 current-row-key / 单选列用) */
const lines = ref([])
const keyword = ref('')
const queried = ref(false)
const loading = ref(false)

/** 当前选中的工单行(整行对象;页签切换时**沿用**) */
const selected = ref(null)
const kind = ref(KIND_ASM)
const semiCode = ref('')
const preview = ref(null)
const printing = ref(false)
const errText = ref('')
const okText = ref('')

const kwInput = ref(null)

const currentRowKey = computed(() => (selected.value ? selected.value.rowKey : ''))

/** 半成品候选(只有混料页签才有;只有一个时后端会自动选中它,这里只用于"多选一") */
const semiList = computed(() => semiChoices(preview.value))

/** 能否打印:预览可打印 + 不是正在打 */
const canPrint = computed(() => !!preview.value && preview.value['可打印'] === true)

/** 打印按钮旁边那句提示:先说为什么不能打,其次说打去哪 */
const printHint = computed(() => {
  if (!preview.value) return ''
  if (preview.value['可打印'] !== true) return String(preview.value['提示'] || '')
  if (kind.value === KIND_MIX) {
    const semi = preview.value['半成品']
    return semi ? `${tt('需求基数')} ${fmtQty(preview.value['需求基数'])}` : ''
  }
  return ''
})

/** 预览 HTML(与 printInPage 出去的是同一份) */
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
function showErr(m) { errText.value = m || ''; okText.value = '' }

/**
 * 查工单行。只有一行时**自动选中**(现场扫一张单行工单的码,不该还要点一下);
 * 多行时列出来让人点 —— 绝不默认第一行。
 */
async function reload() {
  const kw = String(keyword.value || '').trim()
  clearMsg()
  if (!kw) { showErr(tt('请先输入或扫描工单号')); kwInput.value?.focus?.(); return }
  loading.value = true
  queried.value = false
  try {
    const res = await request.get('/px/woBomSheet/lines', { params: { orderNo: kw } })
    const body = res?.data?.data || res?.data || {}
    const rows = Array.isArray(body.list) ? body.list : []
    lines.value = rows.map((r) => ({
      ...r,
      rowKey: `${r['工单号']}#${r['工单行号']}`,
    }))
    queried.value = true
    if (!rows.length) {
      selected.value = null
      preview.value = null
      showErr(String(body.说明 || '') || tt('没有找到这张工单的有效行(可能已作废,请核对二维码)'))
      return
    }
    if (lines.value.length === 1) {
      await pickLine(lines.value[0])
    } else {
      // 多行:先清掉上一次的选择,等现场点(绝不默认第一行,猜错就把料打到别的产品上)
      selected.value = null
      preview.value = null
      okText.value = tt('这张工单有多行,请点上面任意一行')
    }
  } catch (e) {
    showErr(errMsgOf(e) || tt('查询失败'))
  } finally {
    loading.value = false
  }
}

/** 选中一行 → 回到默认页签(组装)并取预览 */
async function pickLine(row) {
  if (!row) return
  clearMsg()
  selected.value = row
  kind.value = KIND_ASM
  semiCode.value = ''
  preview.value = null
  await loadPreview()
}

/** 切页签:沿用已选工单行;混料先取一次预览拿半成品候选(后端只有一个时自动选中) */
async function onKindChange() {
  semiCode.value = ''
  preview.value = null
  await loadPreview()
}

/**
 * 取预览。混料的 `semiCode` 由用户选(多个半成品时);服务端会校验它属于本工单行的组装 BOM,
 * 不属于就报错(方案 §3)。
 */
async function loadPreview() {
  const row = selected.value
  if (!row) return
  clearMsg()
  const params = { orderNo: row.工单号, lineNo: row.工单行号, kind: kind.value }
  if (kind.value === KIND_MIX && semiCode.value) params.semiCode = semiCode.value
  try {
    const res = await request.get('/px/woBomSheet/preview', { params })
    preview.value = res?.data?.data || res?.data || {}
    // 服务端在"只有一个半成品"时自动选中,把它的编码回填到下拉(否则下拉显示空、看不出打的是哪个)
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
 * 打印(电脑本机)。
 *
 * <p>走服务端**校验过的**同一份纸面:POST 目标=local ⇒ 服务端重算并比对预览标识
 * (清单被人改过就 409,提示重新预览)⇒ 回纸面 ⇒ printInPage 出纸。
 * 关闭打印对话框后本页状态不动(方案 §4),所以 `onDone` 里什么都不做,只是把按钮 loading 收回。
 */
async function doPrint() {
  const row = selected.value
  if (!row || !preview.value || printing.value) return
  printing.value = true
  clearMsg()
  try {
    const res = await request.post('/px/woBomSheet/print', {
      工单号: row.工单号,
      工单行号: row.工单行号,
      清单类型: kind.value,
      半成品编码: kind.value === KIND_MIX ? semiCode.value : '',
      预览标识: preview.value['预览标识'] || '',
      目标: 'local',
    })
    const body = res?.data?.data || res?.data || {}
    const html = sheetHtml(body['纸面'], body['明细'], { t: tt })
    const title = String(body['标题'] || '') || tt('物料表')
    const ok = printInPage(title, html, { onDone: () => { printing.value = false } })
    if (!ok) {
      printing.value = false
      showErr(tt('浏览器没有启动打印:请检查弹窗拦截或换一个浏览器'))
      return
    }
    okText.value = `${tt('已提交本机打印')}:${title}`
    // 极端情况:浏览器不触发 afterprint 时按钮要能自己回来(printChannel 有 3 分钟兜底,这里不等)
    setTimeout(() => { printing.value = false }, 1500)
  } catch (e) {
    printing.value = false
    const msg = errMsgOf(e) || tt('打印失败')
    showErr(msg)
    // 409 = 清单在预览之后变了:顺手重新取一份预览,让人看见的与将要打的一致
    if (e?.response?.status === 409) await loadPreview()
  }
}

onMounted(() => { kwInput.value?.focus?.() })
</script>

<style scoped>
.wbs-page { padding: 12px 16px 28px; }
.wbs-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.wbs-title-wrap { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.wbs-title { font-size: 18px; font-weight: 700; color: #303133; }
.wbs-sub { font-size: 12px; color: #909399; }
.wbs-card { background: #fff; border: 1px solid #ebeef5; border-radius: 6px; padding: 12px 14px; margin-bottom: 12px; }
.wbs-sec { display: flex; align-items: baseline; gap: 10px; margin-bottom: 8px; }
.wbs-sec-t { font-size: 14px; font-weight: 700; color: #303133; }
.wbs-sec-h { font-size: 12px; color: #909399; }
.wbs-row { display: flex; gap: 8px; align-items: center; }
.wbs-kw { max-width: 380px; }
.wbs-table { margin-top: 10px; }
.wbs-picked { color: #409eff; font-size: 16px; vertical-align: middle; }
.wbs-unpicked { color: #c0c4cc; font-size: 15px; }
.wbs-empty { margin-top: 10px; font-size: 13px; color: #909399; }
.wbs-ident { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; font-size: 13px; color: #303133; }
.wbs-ident-wo { font-weight: 700; font-size: 15px; }
.wbs-ident-wo i { font-style: normal; color: #409eff; margin-left: 2px; }
.wbs-ident-p { color: #606266; }
.wbs-ident-q { color: #909399; }
.wbs-ident-q b { color: #303133; }
.mono { font-family: Consolas, Menlo, monospace; }
.wbs-tabs { margin-top: 4px; }
.wbs-ops { display: flex; align-items: center; gap: 10px; margin-top: 4px; flex-wrap: wrap; }
.wbs-op-label { font-size: 13px; color: #606266; }
.wbs-semi { width: 320px; }
.wbs-hint { font-size: 12px; color: #909399; }
.wbs-msg { margin: 0 0 10px; padding: 7px 10px; border-radius: 4px; font-size: 13px; }
.wbs-msg-err { background: #fef0f0; color: #f56c6c; border: 1px solid #fbc4c4; }
.wbs-msg-ok { background: #f0f9eb; color: #67c23a; border: 1px solid #c2e7b0; }
.wbs-preview { background: #fff; border: 1px solid #ebeef5; border-radius: 6px; padding: 12px 14px; }
.wbs-paper { max-height: 70vh; overflow: auto; background: #f5f7fa; padding: 8px; border-radius: 4px; }
</style>
