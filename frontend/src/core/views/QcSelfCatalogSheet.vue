<template>
  <!-- ═══════════════════════════════════════════════════════════════════
       品质管理·**待检验目录（自制）**(QC_SELF_CATALOG)—— 纸张式控制列表(只读)
       2026-12-05 用户口径:「当前的目录实现需要参照当前来料的目录实现,不允许修改参考的来料检验的目录」
       ⇒ 版式/交互照来料 QcCatalogSheet:标题 + 两行表头(类别/名称/编码 + 检验记录目录跨 6 列) +
         类别整块聚合 + 物料名称/编码合并 + 单号可点 + 脚注 + 整张打印 + 查询=在行里定位。

       采购来源由真实目录行完成检验，历史制程行仍随原报告审批归档。
       ═══════════════════════════════════════════════════════════════════ -->
  <div class="catalog-sheet">
    <!-- ① 标题 -->
    <div class="cs-titlerow">
      <div class="cs-title">{{ tt('待检验目录（自制）') }}</div>
    </div>

    <!-- ② 数据定位条(与来料同款:查询=在本单的行里定位) -->
    <div v-if="locateActive" class="cs-locate no-print">
      <span class="cs-locate-title">{{ tt('数据定位') }}</span>
      <span v-for="it in locateItems" :key="'lc' + it.k" class="cs-locate-chip">
        {{ tt(it.k) }}: <b>{{ it.v }}</b>
      </span>
      <span class="cs-locate-count">{{ tt('匹配') }} {{ displayRows.length }} {{ tt('行') }}</span>
      <span class="cs-locate-clear" :title="tt('清除定位，显示全部待检验行')" @click="clearLocate">{{ tt('清除定位') }} ✕</span>
    </div>

    <!-- ③ 控制表(两行表头) -->
    <div class="cs-scroll">
      <table class="cs-table">
        <!-- 列宽必须用 colgroup 给死:table-layout:fixed 下第一行的 colspan 单元格会把后面 6 列均分
             (实测「检验数据记录单号/来源单号」被压成竖排,单据号断开)。 -->
        <colgroup>
          <col style="width: 100px" />
          <col style="width: 140px" />
          <col style="width: 115px" />
          <col style="width: 100px" />
          <col style="width: 80px" />
          <col style="width: 95px" />
          <col style="width: 75px" />
          <col style="width: 160px" />
          <col style="width: 160px" />
          <col class="no-print" style="width: 112px" />
        </colgroup>
        <thead>
          <tr>
            <th class="c-cat" rowspan="2">{{ tt('检测物料类别') }}</th>
            <th class="c-mat" rowspan="2">{{ tt('物料名称') }}</th>
            <th class="c-code" rowspan="2">{{ tt('物料编码') }}</th>
            <th class="c-group" :colspan="catalogCols.length">{{ tt('检验记录目录') }}</th>
            <th class="no-print" rowspan="2">{{ tt('操作') }}</th>
          </tr>
          <tr>
            <th v-for="c in catalogCols" :key="c.key" :class="colClass(c.key)">{{ tt(c.label) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, i) in displayRows"
            :key="row.id ?? ('r' + i)"
            :data-row-id="row.id ?? undefined"
            :class="{ 'is-hit': flashRowId != null && row.id === flashRowId }"
          >
            <!-- 检测物料类别:同类别合并;类别为空不归纳(单独成行) -->
            <td v-if="isGroupHead(i, K.CAT)" class="c-cat" :rowspan="groupSpan(i, K.CAT)">
              <span class="cs-cell-text cs-block">{{ row[K.CAT] || '—' }}</span>
            </td>
            <!-- 物料名称:同「名称+编码」合并 -->
            <td v-if="isMatHead(i)" class="c-mat" :rowspan="matSpan(i)">
              <span class="cs-cell-text cs-block">{{ row[K.MAT] || '' }}</span>
            </td>
            <td class="c-code">{{ row[K.CODE] || '' }}</td>
            <td class="c-batch">{{ row[K.BATCH] || '' }}</td>
            <td class="c-qty">{{ fmtQty(row[K.QTY]) }}</td>
            <td class="c-status">
              <span class="cs-status-tag doing">{{ row[K.STATUS] ? tt(row[K.STATUS]) : '—' }}</span>
            </td>
            <td class="c-ok">{{ row[K.OK] ? tt(row[K.OK]) : '' }}</td>
            <!-- 检验数据记录单号(数据挂靠键):查看详情 + 跳转 -->
            <td class="c-no">
              <span v-if="row[K.REC]" class="cs-no-cell">
                <span class="cs-no-text" :class="{ 'cs-no-audited': isAudited(row[K.REC_AUDITED]) }">{{ row[K.REC] }}</span>
                <span class="cs-link no-print" :title="tt('查看该检验数据记录详情')" @click.stop="openDoc(row[K.REC])">📄</span>
                <span class="cs-link no-print" :title="tt('跳转到该检验数据记录')" @click.stop="gotoRecord(row[K.REC])">↗</span>
              </span>
              <span v-else class="cs-cell-text">—</span>
            </td>
            <!-- 采购行可查看检验单，历史行仍跳转制程录入 -->
            <td class="c-no">
              <span v-if="row[K.SRC]" class="cs-no-cell">
                <span class="cs-no-text" :class="{ 'cs-no-audited': isAudited(row[K.SRC_AUDITED]) }">{{ row[K.SRC] }}</span>
                <span v-if="isSelfPurchaseSource(row[K.SRC])" class="cs-link no-print"
                      :title="tt('查看该检验单详情')" @click.stop="openDoc(row[K.SRC], true)">📄</span>
                <span class="cs-link no-print" :title="isSelfPurchaseSource(row[K.SRC]) ? tt('跳转到该检验单') : tt('跳转到该制程记录')" @click.stop="gotoSrc(row[K.SRC])">↗</span>
              </span>
              <span v-else class="cs-cell-text">—</span>
            </td>
            <td class="no-print c-action">
              <el-button v-if="selfCatalogActionRow(row)" type="primary" link size="small"
                         :title="tt('完成检验（需关联的检验单与检验数据记录都已审批）')"
                         @click.stop="openComplete(row)">{{ tt('完成检验') }}</el-button>
            </td>
          </tr>
          <tr v-if="!displayRows.length">
            <td :colspan="catalogCols.length + 4" class="cs-empty">
              {{ locateActive
                ? tt('没有匹配的行，点上面的「清除定位」看全部待检验行')
                : tt('暂无待检验的自制记录') }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- ④ 脚注 -->
    <div class="cs-note">
      <div class="cs-note-sub">{{ tt('目录记录由检验数据记录（自制）自动生成，不可手工修改。本表只列出正在检验中的记录，已完成的记录请到「检验数据汇总表（自制）」查询。') }}</div>
    </div>

    <QcCatalogCompleteDialog ref="completeDialog" batch-key="主批次" :fields="fields" :submit="callCatalog" />

    <!-- ⑤ 查看关联记录(只读) -->
    <el-dialog v-model="docVisible" :title="docTitle" width="920px" append-to-body>
      <div v-if="docLoading" class="csd-empty">{{ tt('查询中…') }}</div>
      <template v-else-if="docDetail">
        <el-table :data="docDetail.head" size="small" border max-height="320" class="csd-kv">
          <el-table-column prop="label" :label="tt('项目')" width="160" />
          <el-table-column prop="value" :label="tt('内容')" min-width="240" show-overflow-tooltip />
        </el-table>
        <template v-if="docDetail.detailFields.length">
          <div class="csd-sec">{{ docIsInsp ? tt('明细') : tt('检验项') }}</div>
          <el-table :data="docDetail.rows" size="small" border max-height="280">
            <el-table-column type="index" :label="tt('序号')" width="52" align="center" />
            <el-table-column v-for="f in docDetail.detailFields" :key="f" :prop="f" :label="tt(f)" min-width="110" show-overflow-tooltip />
          </el-table>
        </template>
      </template>
      <template #footer>
        <el-button @click="docVisible = false">{{ tt('关闭') }}</el-button>
        <el-button v-if="docNo" type="primary" @click="docIsInsp ? gotoSrc(docNo) : gotoRecord(docNo)">{{ tt('跳转到该单据') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import QcCatalogCompleteDialog from './QcCatalogCompleteDialog.vue'
import { isSelfPurchaseSource, SELF_PURCHASE_PATH, selfCatalogActionRow } from '@core/qc/qcSelfRecDetail'
import { QC_STATUS_DONE } from '@core/qc/qcCatalogColumns'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
import { useTabsStore } from '@/stores/tabs'
import {
  QC_SELF_CATALOG_COLUMNS,
  exportHeaderRow,
  exportRow,
} from '@core/qc/qcSelfCatalogColumns'

/** 数据键(与视图 v_qc_self_catalog 物理列同名) */
const K = Object.freeze({
  CAT: '检测物料类别',
  MAT: '物料名称',
  CODE: '物料编码',
  BATCH: '主批次',
  QTY: '送检数量',
  STATUS: '检验状态',
  OK: '是否合格',
  REC: '检验数据记录单号',
  SRC: '来源单号',
  REC_AUDITED: '检验数据记录已审核',
  SRC_AUDITED: '来源单已审核',
})

const props = defineProps({
  head: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  editable: { type: Boolean, default: false },
})

const engine = usePanelRuntime()
const router = useRouter()
const tabsStore = useTabsStore()

/** 表体列(第3类 检验记录目录 的叶子列) */
const catalogCols = computed(() => QC_SELF_CATALOG_COLUMNS.filter((c) => c.group === '检验记录目录'))

/** 目录行(来自当前目录单 detail.items;单据式面板只有一张单) */
const items = computed(() => {
  const d = props.head?.detail
  if (!Array.isArray(d?.items)) return []
  return d.items.filter(row => row[K.STATUS] !== QC_STATUS_DONE)
})

/* ══════════ 数据定位(与来料同款:查询=在这张单据的行里定位)══════════
 * 本面板是 singleDoc:全部行都在同一张目录单里 ⇒ 「查询」不该去服务端另找单据,
 * 而是把条件交给本组件在行里过滤:命中行留下、其余收起、滚到第一行并闪一下。
 * 匹配口径 = 各条件「包含」(忽略大小写) 且 AND;空值条件忽略。
 */
const locateConds = ref({})
const locateActive = computed(() => Object.keys(locateConds.value).length > 0)
const matchedRows = computed(() => {
  const rows = items.value || []
  const conds = Object.entries(locateConds.value)
    .map(([k, v]) => [k, String(v ?? '').trim()])
    .filter(([, v]) => v !== '')
  if (!conds.length) return rows
  return rows.filter((r) => conds.every(([k, v]) =>
    String(r?.[k] ?? '').toLowerCase().includes(v.toLowerCase())))
})
const flashRowId = ref(null)

/** 展示顺序:检测物料类别整块聚合(同类别收拢成连续一块;块内保持原顺序) */
const displayRows = computed(() => {
  const rows = matchedRows.value || []
  const out = []
  const done = new Set()
  for (const r of rows) {
    const cat = r?.[K.CAT]
    if (!cat) { out.push(r); continue }
    if (done.has(cat)) continue
    done.add(cat)
    for (const x of rows) if (x?.[K.CAT] === cat) out.push(x)
  }
  return out
})

/** 应用定位条件(PanelxList 的「查询」提交时调):空对象 = 清除定位 */
async function applyLocate(conds) {
  locateConds.value = Object.fromEntries(
    Object.entries(conds || {}).filter(([, v]) => String(v ?? '').trim() !== ''))
  flashRowId.value = null
  await nextTick()
  const first = displayRows.value.find((r) => r?.id != null)
  if (first) {
    flashRowId.value = first.id
    const el = document.querySelector(`.cs-table tbody tr[data-row-id="${first.id}"]`)
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' })
    setTimeout(() => { flashRowId.value = null }, 1600)
  }
  return displayRows.value.length
}
function clearLocate() {
  locateConds.value = {}
  flashRowId.value = null
}
const locateItems = computed(() => Object.entries(locateConds.value).map(([k, v]) => ({ k, v })))

/* ══════════ 归块合并 ══════════ */
function isGroupHead(i, key) {
  const v = displayRows.value[i]?.[key]
  if (!v) return true
  if (i <= 0) return true
  return v !== displayRows.value[i - 1]?.[key]
}
function groupSpan(i, key) {
  if (!isGroupHead(i, key)) return 0
  const v = displayRows.value[i]?.[key]
  if (!v) return 1
  let n = 1
  while (i + n < displayRows.value.length && displayRows.value[i + n]?.[key] === v) n++
  return n
}
function matKeyOf(row) {
  return [row?.[K.MAT] || '', row?.[K.CODE] || ''].join('|')
}
function isMatHead(i) {
  if (i <= 0) return true
  const k = matKeyOf(displayRows.value[i])
  if (k === '|') return true
  return k !== matKeyOf(displayRows.value[i - 1])
}
function matSpan(i) {
  if (!isMatHead(i)) return 0
  const k = matKeyOf(displayRows.value[i])
  if (k === '|') return 1
  let n = 1
  while (i + n < displayRows.value.length && matKeyOf(displayRows.value[i + n]) === k) n++
  return n
}
function colClass(key) {
  return {
    主批次: 'c-batch',
    送检数量: 'c-qty',
    检验状态: 'c-status',
    是否合格: 'c-ok',
    检验数据记录单号: 'c-no',
    来源单号: 'c-no',
  }[key] || 'c-no'
}
/** 数量展示:去尾零(100.0000 → 100) */
function fmtQty(v) {
  if (v == null || v === '') return ''
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v)
  return String(Math.round(n * 10000) / 10000)
}
/** 对应单据已审核(视图返回「是」/空;兼容布尔与 1):已审核单号显示蓝色,未审核保持正常 */
function isAudited(v) {
  if (v === true || v === 1) return true
  const s = String(v ?? '').trim()
  return s === '是' || s === '已审核' || s === '1' || s.toLowerCase() === 'true'
}

const completeDialog = ref(null)
function openComplete(row) {
  const action = selfCatalogActionRow(row)
  if (action) completeDialog.value.open(action)
}

async function callCatalog(buttonName, payload) {
  const no = props.head['单据编号']
  try {
    const res = await engine.callButton({
      panelCode: 'QC_SELF_CATALOG', buttonName,
      formData: { 编号: no, ...payload }, buttonParam: {},
    })
    if (res && props.head['单据编号'] === no && Array.isArray(props.head.detail?.items)) {
      props.head.detail.items = props.head.detail.items.filter(r => r.目录行id !== payload.id)
    }
    return res
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('操作失败'))
    return null
  }
}

/* ══════════ 查看 / 跳转 ══════════ */
const docVisible = ref(false)
const docLoading = ref(false)
const docDetail = ref(null)
const docTitle = ref('')
const docNo = ref('')

const docIsInsp = ref(false)
async function openDoc(no, isInsp = false) {
  if (!no) return
  docNo.value = no
  docIsInsp.value = isInsp
  docTitle.value = (isInsp ? tt('来料检验单（自制）') : tt('检验数据记录（自制）')) + ' ' + no
  docDetail.value = null
  docVisible.value = true
  docLoading.value = true
  try {
    const fd = await engine.getFormDescriptor({ panelCode: isInsp ? 'QC_INSP' : 'QC_SELF_INSP_REC', code: no })
    const head = fd?.data || {}
    const tabs = fd?.detail?.tabs || []
    const tab = tabs[0] || { fields: [] }
    docDetail.value = {
      head: Object.entries(head)
        .filter(([k, v]) => !['saved', '编号', '单据状态'].includes(k) && v !== null && v !== '' && v !== undefined)
        .map(([k, v]) => ({ label: tt(k), value: String(v) })),
      detailFields: (tab.fields || []).map((f) => f.dataName || f.code),
      rows: fd?.detailData?.[tab.key || 'items'] || [],
    }
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('查询失败'))
  } finally {
    docLoading.value = false
  }
}

function gotoRecord(no) {
  const v = String(no ?? '').trim()
  if (!v) return
  docVisible.value = false
  router.push({ path: '/panelx/list/QC_SELF_INSP_REC', query: { docNo: v } })
}

function gotoSrc(no) {
  const v = String(no ?? '').trim()
  if (!v) return
  docVisible.value = false
  if (isSelfPurchaseSource(v)) return router.push({ path: SELF_PURCHASE_PATH, query: { docNo: v } })
  // 目标页是**自定义页**(不是 /panelx/list/:panelCode):先把 docNo 登记到页签,
  // 否则「制程记录录入」页签已打开时,切走再回来会退回空白新单(2026-12-04 踩过)。
  tabsStore.open({ path: '/rd/selfmadeEntry', title: tt('制程记录录入'), query: { docNo: v } })
  router.push({ path: '/rd/selfmadeEntry', query: { docNo: v } })
}

/** 导出 Excel:标题 + 列头 + 全部待检验行(与 qcSelfCatalogColumns 同源) */
async function exportSelfCatalogExcel() {
  const XLSX = await import('xlsx')
  const rows = displayRows.value || []
  const title = '待检验目录（自制）'
  const header = exportHeaderRow()
  const aoa = [[title], [], header, ...rows.map((r) => exportRow(r))]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = QC_SELF_CATALOG_COLUMNS.map((c) => ({ wch: c.width }))
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: QC_SELF_CATALOG_COLUMNS.length - 1 } }]
  const c0 = ws[{ r: 0, c: 0 }]
  if (c0) c0.s = { font: { bold: true, sz: 16 }, alignment: { horizontal: 'center' } }
  for (let c = 0; c < header.length; c++) {
    const cell = ws[{ r: 2, c }]
    if (cell) cell.s = { font: { bold: true, sz: 11 }, alignment: { horizontal: 'center', wrapText: true }, fill: { fgColor: { rgb: 'D9ECFB' } } }
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, title)
  XLSX.writeFile(wb, `${title}-${new Date().toISOString().slice(0, 10)}.xlsx`)
}

defineExpose({ exportSelfCatalogExcel, applyLocate, clearLocate })
</script>

<style scoped>
/* ═══ 纸张主体(与来料目录同一套版式;打印样式复用 QcCatalogSheet 的全局 @media print) ═══ */
.catalog-sheet {
  width: calc(100vw - 300px);
  min-width: 860px;
  max-width: 1500px;
  margin: 16px auto 26px;
  background: #fff;
  border: 1px solid #8a8a8a;
  font-size: 13px;
  color: #222;
}
.cs-titlerow {
  border-bottom: 1px solid #8a8a8a;
  min-height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.cs-title {
  font-family: 'SimSun', 'Songti SC', serif;
  font-size: 28px;
  font-weight: 600;
  color: #1f5fa8;
  letter-spacing: 4px;
}
.cs-scroll {
  overflow: auto;
  max-height: calc(100vh - 300px);
  min-height: 220px;
}
.cs-table {
  width: 100%;
  min-width: 1140px;
  border-collapse: collapse;
  table-layout: fixed;
}
.cs-table th,
.cs-table td {
  border: 1px solid #9a9a9a;
  padding: 3px 5px;
  vertical-align: middle;
  font-size: 12.5px;
  word-break: break-all;
}
.cs-table th {
  position: sticky;
  z-index: 3;
  background: #b9dbf8;
  color: #1f5fa8;
  font-weight: 600;
  text-align: center;
  line-height: 1.4;
}
.cs-table thead tr:nth-child(1) th { top: 0; }
.cs-table thead tr:nth-child(2) th { top: 26px; }
.cs-table td { background: #fff; height: 24px; }
.cs-table tr:hover td { background: #f7fbff; }
.cs-table td.c-cat { background: #d9ecfb; color: #1f5fa8; text-align: center; }
.cs-table td.c-mat { background: #eaf4fe; color: #1f5fa8; text-align: center; }
.cs-block { display: inline-block; width: 100%; font-weight: 600; }
.cs-cell-text { display: inline-block; width: 100%; }
.c-cat { width: 110px; }
.c-mat { width: 150px; }
.c-code { width: 120px; }
.c-batch { width: 100px; }
.c-qty { width: 80px; }
.c-status { width: 104px; text-align: center; }
.c-action { text-align: center; }
.c-ok { width: 76px; text-align: center; }
.c-no { width: 165px; }
.cs-status-tag {
  display: inline-block; padding: 1px 7px; border-radius: 9px; font-size: 12px; line-height: 18px; white-space: nowrap;
}
.cs-status-tag.doing { background: #eaf4fe; color: #1677ff; border: 1px solid #b9dcff; }
.cs-no-cell { display: flex; align-items: center; gap: 2px; }
.cs-no-text { flex: 1; word-break: break-all; }
/* 2026-12-26:对应单据已审核后单号改蓝色;未审核保持默认色 */
.cs-no-text.cs-no-audited { color: #1f5fa8; font-weight: 600; }
.cs-link { flex: none; cursor: pointer; font-size: 12px; opacity: 0.45; }
.cs-link:hover { opacity: 1; }
.cs-note {
  border-top: 1px solid #8a8a8a; padding: 6px 12px; background: #f7fbff; color: #5a6b7d; font-size: 12.5px;
}
.cs-note-sub { margin-top: 2px; font-size: 11.5px; color: #8a97a6; }
.cs-empty { text-align: center; color: #98a4b3; padding: 18px 0 !important; }
.cs-locate {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
  border-bottom: 1px solid #cfe3f6; background: #f2f9ff; padding: 4px 10px; font-size: 12.5px; color: #1f5fa8;
}
.cs-locate-title { font-weight: 600; }
.cs-locate-chip {
  padding: 0 8px; border-radius: 10px; background: #e2f0ff; border: 1px solid #b9dbf8; color: #1f5fa8; line-height: 20px;
}
.cs-locate-count { margin-left: 4px; color: #1677ff; font-weight: 600; }
.cs-locate-clear { margin-left: auto; cursor: pointer; color: #b26a00; }
.cs-locate-clear:hover { text-decoration: underline; }
.cs-table tbody tr.is-hit td { background: #fff6d6 !important; transition: background 0.4s ease; }
.csd-empty { padding: 16px 4px; color: #909399; font-size: 13px; }
.csd-sec { margin: 10px 0 6px; font-weight: 600; color: #1f5fa8; font-size: 13px; border-left: 3px solid #b9dbf8; padding-left: 8px; }
.csd-kv :deep(.el-table__cell) { font-size: 12px; }
</style>
