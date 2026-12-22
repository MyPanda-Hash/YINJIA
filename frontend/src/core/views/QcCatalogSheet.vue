<template>
  <!-- ═══════════════════════════════════════════════════════════════════
       来料品质·**待检验目录**(QC_CATALOG)—— 纸张式控制列表(**不可手工编辑**,只读呈现)
       数据来源:检验单生单(暂收单→来料检验单)时按明细物料自动生成,检测物料类别取自商品档案「所属类别」;
       数量=检验单送检数量+单位;批次号靠回填;每行带 检验单号 与 检验数据记录单号(数据挂靠键)。
       行上动作:「完成」(校验挂靠单据已审批→已完成检验+是否合格)/「删除记录」(挂靠单据还在时拒绝)。
       2026-12-02 用户口径:「合不合格用标准库来维护。可以增加,并且是必填才能完成。」
       ⇒ 「是否合格」= 标准库字段(yj_field.data_type=标准库 + dict_sql=qc.catalog_result),
         候选在弹窗里的「⧉ 标准库维护」增删;未选不能完成(前端挡一次,服务端 QcCatalogService 再挡一次)。
       呈现方式与项目进度查询同族:纸张 + 右侧竖排操作栏(PanelxList approval-layout 提供)。

       2026-11-11 用户口径:「已经完成检验的就不用显示了,现在这个检验目录,改名成待检验目录,
       只需要待检验的数据。」⇒ 本纸面**只渲染 检验状态≠已完成检验 的行**(pendingRows);
       已完成的那些不再在这里(它们进「检验数据汇总表（外部来料）」QC_INSP_REC_DETAIL 查),
       对应的「取消完成」也一并搬到那张表的行内动作(见 PanelxList 的 qcCatalogReopen)。
       库与 qc_catalog_detail 仍保留全部行,不是删数据 —— 面板编码 QC_CATALOG 也一个字节没动。
       ═══════════════════════════════════════════════════════════════════ -->
  <div class="catalog-sheet">
    <!-- ① 标题 -->
    <div class="cs-titlerow">
      <div class="cs-title">{{ tt('待检验目录') }}</div>
    </div>

    <!-- ② 数据定位条(2026-11-12):本面板全部行都在同一张目录单里 ⇒ 查询=在行里定位 -->
    <div v-if="locateActive" class="cs-locate no-print">
      <span class="cs-locate-title">{{ tt('数据定位') }}</span>
      <span v-for="it in locateItems" :key="'lc' + it.k" class="cs-locate-chip">
        {{ tt(it.k) }}: <b>{{ it.v }}</b>
      </span>
      <span class="cs-locate-count">{{ tt('匹配') }} {{ displayRows.length }} {{ tt('行') }}</span>
      <span class="cs-locate-clear" :title="tt('清除定位，显示全部待检验行')" @click="clearLocate">{{ tt('清除定位') }} ✕</span>
    </div>

    <!-- ③ 控制表(两行表头:物料层四列各占两行,检验记录目录跨其后六列) -->
    <div class="cs-scroll">
      <table class="cs-table">
        <thead>
          <tr>
            <th class="c-cat" rowspan="2">{{ tt('检测物料类别') }}</th>
            <th class="c-mat" rowspan="2">{{ tt('物料名称') }}</th>
            <th class="c-code" rowspan="2">{{ tt('物料编码') }}</th>
            <!-- 规格型号(2026-12-08 用户口径「在物料编码后面加个规格型号」):物料层第 4 列,不挂分组 -->
            <th class="c-spec" rowspan="2">{{ tt('规格型号') }}</th>
            <th class="c-group" :colspan="catalogCols.length">{{ tt('检验记录目录') }}</th>
            <!-- 操作列表头:列内是行按钮,表头无内容 —— 去边框/底色(视觉上不出现空框),保留单元格以稳定列宽 -->
            <th class="c-op c-op-plain" :rowspan="2"></th>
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
            <!-- 检测物料类别(第1类):同类别合并;类别为空不归纳(单独成行) -->
            <td v-if="isGroupHead(i, K.CAT)" class="c-cat" :rowspan="groupSpan(i, K.CAT)">
              <span class="cs-cell-text cs-block">{{ row[K.CAT] || '—' }}</span>
            </td>
            <!-- 物料名称(第2类):同「名称+编码」合并 -->
            <td v-if="isMatHead(i)" class="c-mat" :rowspan="matSpan(i)">
              <span class="cs-cell-text cs-block">{{ row[K.MAT] || '' }}</span>
            </td>
            <td class="c-code">{{ row[K.CODE] || '' }}</td>
            <!-- 规格型号(2026-12-08):生单时按 检验单明细 → 商品档案 带下;两处都没维护就是空白格 -->
            <td class="c-spec">{{ row[K.SPEC] || '' }}</td>
            <td class="c-batch">{{ row[K.BATCH] || '' }}</td>
            <td class="c-qty">{{ row[K.QTY] || '' }}</td>
            <td class="c-status">
              <span class="cs-status-tag" :class="row[K.STATUS] === QC_STATUS_DONE ? 'done' : 'doing'">
                {{ row[K.STATUS] || '—' }}
              </span>
            </td>
            <td class="c-ok">{{ row[K.OK] || '' }}</td>
            <!-- 检验单号:查看详情 + 跳转;挂靠单据已作废(2026-12-11)⇒ 旁边挂红标,悬停/点「完成检验」给原因 -->
            <td class="c-no">
              <span v-if="row[K.INSP]" class="cs-no-cell">
                <span class="cs-no-text">{{ row[K.INSP] }}</span>
                <span v-if="isDeadInsp(row)" class="cs-dead-tag" :title="deadReason(row)">{{ tt('已作废') }}</span>
                <span class="cs-link no-print" :title="tt('查看该检验单详情')" @click.stop="openDoc(row[K.INSP], 'QC_INSP', row)">📄</span>
                <span class="cs-link no-print" :title="tt('跳转到该检验单')" @click.stop="gotoDoc(row[K.INSP], 'QC_INSP')">↗</span>
              </span>
              <span v-else class="cs-cell-text">—</span>
            </td>
            <!-- 检验数据记录单号(数据挂靠键):查看详情 + 跳转;记录本身不删,作废时同样给红标与原因 -->
            <td class="c-no">
              <span v-if="row[K.REC]" class="cs-no-cell">
                <span class="cs-no-text">{{ row[K.REC] }}</span>
                <span v-if="isDeadRec(row)" class="cs-dead-tag" :title="deadReason(row)">{{ tt('已作废') }}</span>
                <span class="cs-link no-print" :title="tt('查看该检验数据记录详情')" @click.stop="openDoc(row[K.REC], 'QC_INSP_REC', row)">📄</span>
                <span class="cs-link no-print" :title="tt('跳转到该检验数据记录')" @click.stop="gotoDoc(row[K.REC], 'QC_INSP_REC')">↗</span>
              </span>
              <span v-else class="cs-cell-text">—</span>
            </td>
            <!-- 行操作:完成检验 / 删除记录(「修改/取消完成」在检验数据汇总表（外部来料）的行内) -->
            <td class="c-op no-print">
              <span
                class="cs-act"
                :class="{ disabled: row[K.STATUS] === QC_STATUS_DONE || !row[K.INSP] || !row[K.REC] || !!deadOfRow(row) }"
                :title="row[K.STATUS] === QC_STATUS_DONE
                  ? tt('该行已完成检验')
                  : (deadOfRow(row) ? deadReason(row) : tt('完成检验（需关联的检验单与检验数据记录都已审批）'))"
                @click.stop="openComplete(row)"
              >{{ tt('完成检验') }}</span>
              <span class="cs-act danger" :title="tt('删除该目录记录（需先删除挂靠的检验单与检验数据记录）')" @click.stop="doDelete(row)">✕</span>
              <!-- 挂靠单据已作废:行上常驻一句原因(不只藏 tooltip),点它看完整说明 -->
              <div v-if="deadOfRow(row)" class="cs-dead-note" :title="deadReason(row)" @click.stop="showDeadReason(row)">
                ⚠ {{ tt('挂靠单据已作废，无法完成') }}
              </div>
            </td>
          </tr>
          <tr v-if="!displayRows.length">
            <td :colspan="catalogCols.length + 5" class="cs-empty">
              {{ locateActive
                ? tt('没有匹配的行，点上面的「清除定位」看全部待检验行')
                : tt('暂无待检验记录，暂收单生单生成检验单后自动带入') }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- ③ 页签脚注(原表第16行)+ 只读说明(「修改记录」入口已移至右侧竖排按钮栏) -->
    <div class="cs-note">
      <div>{{ tt('输入批次号后点击批次号可查阅详细或者新增检验') }}</div>
      <div class="cs-note-sub">{{ tt('目录记录由检验单自动生成，不可手工修改。本表只列出正在检验中的记录，已完成的记录请到「检验数据汇总表（外部来料）」查询。') }}</div>
    </div>

    <!-- 完成弹窗:确认 + 是否合格(必填,候选 = 标准库 qc.catalog_result) -->
    <el-dialog v-model="completeVisible" :title="tt('完成检验')" width="460px" append-to-body>
      <div class="csd-head">
        <span>{{ tt('物料') }}：<b>{{ completeRow && completeRow[K.MAT] }}</b></span>
        <span>{{ tt('批次号') }}：<b>{{ completeRow && completeRow[K.BATCH] }}</b></span>
      </div>
      <div class="cs-dlg-row">
        <span class="cs-dlg-label">{{ tt('是否合格') }}<i class="cs-req" :title="tt('必填')">*</i></span>
        <el-select
          v-model="completeQualified"
          filterable
          size="default"
          style="width: 190px"
          :placeholder="tt('请选择')"
        >
          <el-option v-for="o in qualifiedOptions" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
        <span
          class="cs-lib-btn no-print"
          :title="tt('维护「是否合格」的标准库候选：可新增 / 停用条目，改完即时生效')"
          @click.stop="openQualifiedLib"
        >⧉ {{ tt('标准库维护') }}</span>
      </div>
      <div class="csd-tip">
        <div class="csd-tip-req">{{ tt('「是否合格」为必填项，未选择不能完成检验。') }}</div>
        <div>{{ tt('完成前会校验：关联的检验单已审核、检验数据记录已审批（归档）。') }}</div>
      </div>
      <template #footer>
        <el-button @click="completeVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="acting" @click="doComplete">{{ tt('确定') }}</el-button>
      </template>
    </el-dialog>

    <!-- 是否合格 · 标准库维护(条目在 yj_std_lib 里增删;关闭后重新取候选) -->
    <el-dialog v-model="stdLibVisible" :title="tt('标准库维护') + ' · ' + tt('是否合格')" width="680px" append-to-body>
      <StdLibManager :lib="qualifiedLib" @changed="loadQualifiedOptions" />
      <template #footer>
        <el-button @click="stdLibVisible = false">{{ tt('关闭') }}</el-button>
      </template>
    </el-dialog>

    <!-- 查看关联单据详情(只读渲染) -->
    <el-dialog v-model="docVisible" :title="docTitle" width="920px" append-to-body>
      <!-- 挂靠单据已作废(2026-12-11):详情弹窗里同样给一句人话原因,不只藏在 tooltip -->
      <div v-if="!docLoading && docRow && deadOfRow(docRow)" class="csd-dead-warn">
        ⚠ {{ deadReason(docRow) }}
      </div>
      <div v-if="docLoading" class="csd-empty">{{ tt('查询中…') }}</div>
      <template v-else-if="docDetail">
        <el-table :data="docDetail.head" size="small" border max-height="320" class="csd-kv">
          <el-table-column prop="label" :label="tt('项目')" width="160" />
          <el-table-column prop="value" :label="tt('内容')" min-width="240" show-overflow-tooltip />
        </el-table>
        <template v-if="docDetail.detailFields.length">
          <div class="csd-sec">{{ tt('明细') }}</div>
          <el-table :data="docDetail.rows" size="small" border max-height="280">
            <el-table-column type="index" :label="tt('序号')" width="52" align="center" />
            <el-table-column v-for="f in docDetail.detailFields" :key="f" :prop="f" :label="tt(f)" min-width="110" show-overflow-tooltip />
          </el-table>
        </template>
      </template>
      <template #footer>
        <el-button @click="docVisible = false">{{ tt('关闭') }}</el-button>
        <el-button v-if="docNo" type="primary" @click="gotoDoc(docNo, docPanel)">{{ tt('跳转到该单据') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import request from '@/core/request'
import { usePanelRuntime } from '@core/panel-runtime'
import StdLibManager from './StdLibManager.vue'
import { fetchCatalogDeadLinks } from '@core/qc/qcCatalogApi'
import { deadOf, deadReasonOf, indexDeadLinks } from '@core/qc/qcCatalogDeadLinks'
import {
  QC_CATALOG_COLUMNS,
  QC_STATUS_DONE,
  exportHeaderRow,
  exportRow,
} from '@core/qc/qcCatalogColumns'

/** 数据键(与 qc_catalog_detail 物理列同名,见 qcCatalogColumns.js) */
const K = Object.freeze({
  CAT: '检测物料类别',
  MAT: '物料名称',
  CODE: '物料编码',
  SPEC: '规格型号',
  BATCH: '批次号',
  QTY: '数量',
  STATUS: '检验状态',
  OK: '是否合格',
  INSP: '检验单号',
  REC: '检验数据记录单号',
})

const props = defineProps({
  head: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  editable: { type: Boolean, default: false },
})
const emit = defineEmits(['dirty'])

const engine = usePanelRuntime()
const router = useRouter()

/** 表体列(第3类 检验记录目录 的叶子列) */
const catalogCols = computed(() => QC_CATALOG_COLUMNS.filter((c) => c.group === '检验记录目录'))

/** 目录行(来自当前目录单 detail.items) */
const items = computed(() => {
  const d = props.head?.detail
  return d && Array.isArray(d.items) ? d.items : []
})

/**
 * 待检验行(2026-11-11 用户口径「已经完成检验的就不用显示了…只需要待检验的数据」):
 * 只留 检验状态 ≠ 已完成检验 的行;状态为空的行也算待检验(老数据没填状态)。
 * ⚠ 只是**前端过滤**,qc_catalog_detail 一行不删 —— 已完成的记录在
 * 「检验数据汇总表（外部来料）」(QC_INSP_REC_DETAIL)里查,「取消完成」也在那张表的行内。
 */
const pendingRows = computed(() => (items.value || []).filter((r) => r?.[K.STATUS] !== QC_STATUS_DONE))

/* ══════════ 数据定位(2026-11-12 用户口径)══════════
 * 「待检目录查询有问题,应该做的是数据定位,因为他的所有数据都在一张单据里」
 * 本面板是 singleDoc:全部行都在同一张目录单(qc_catalog_detail)里 ⇒ 「查询」不该再去
 * 查另一张单据(那只会永远返回这一张),而应当**在这张单据的行里定位**:
 *   · 顶部/右侧的「查询」弹窗照旧填条件(检测物料类别/物料名称/批次号/检验状态…),
 *     提交后由 PanelxList 调本组件的 applyLocate(conds) —— **不动服务端、不重新取数**;
 *   · 命中行留下、其余行收起,并自动滚到第一行 + 闪一下;条件条上显示「匹配 N 行」与「清除定位」。
 * 匹配口径 = 各条件 **包含**(忽略大小写)且 AND;空值条件忽略(与查询弹窗"留空即不限"一致)。
 */
const locateConds = ref({})
const locateActive = computed(() => Object.keys(locateConds.value).length > 0)
/** 命中行(再交给原来的「同类别归块」排序) */
const matchedRows = computed(() => {
  const rows = pendingRows.value || []
  const conds = Object.entries(locateConds.value)
    .map(([k, v]) => [k, String(v ?? '').trim()])
    .filter(([, v]) => v !== '')
  if (!conds.length) return rows
  return rows.filter((r) => conds.every(([k, v]) =>
    String(r?.[k] ?? '').toLowerCase().includes(v.toLowerCase())))
})
/** 第一条命中行(定位后闪一下,让人一眼看到落点) */
const flashRowId = ref(null)

/**
 * 展示顺序(用户口径:类别相同的归为一整个大类):
 * 按「检测物料类别」整块聚合 —— 同类别行不论原来分散在哪都收拢成连续一块(块内保持原顺序),
 * 大类的先后 = 该类别首次出现的位置;类别为空的行不归纳,各自单独成行(在原位置附近输出)。
 * 定位生效时只对**命中行**做同样的归块。
 */
const displayRows = computed(() => {
  const rows = matchedRows.value || []
  const out = []
  const done = new Set()
  for (const r of rows) {
    const cat = r?.[K.CAT]
    if (!cat) { out.push(r); continue }              // 空类别:各自成行
    if (done.has(cat)) continue                      // 该类别的整块已在首次出现处输出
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
/** 条件条上的展示文案(键是中文数据键,显示前过 tt) */
const locateItems = computed(() => Object.entries(locateConds.value).map(([k, v]) => ({ k, v })))


const fieldMap = computed(() => new Map(props.fields.map((f) => [f.dataName || f.code, f])))
function optionsOf(key) {
  const f = fieldMap.value.get(key)
  return (f?.options || []).map((o) => (typeof o === 'object'
    ? { value: o.value ?? o.label, label: o.label ?? o.value }
    : { value: o, label: o }))
}

/* ══════════ 是否合格 = 标准库(2026-12-02)══════════
 * 用户口径:「合不合格用标准库来维护。可以增加,并且是必填才能完成。」
 *   · 候选词表 = yj_std_lib(库编码由 yj_field.dict_sql 下发,即 field.stdLib);
 *     元数据没跟上的老账套/旧缓存 ⇒ 退回 yj_field 的 options,再到内置兜底,下拉不会空;
 *   · 「⧉ 标准库维护」直接改这个库(增/停用条目),改完立刻重取候选;
 *   · 未选不能完成(doComplete 挡第一道,QcCatalogService.completeRow 挡第二道)。
 */
const QUALIFIED_LIB_FALLBACK = 'qc.catalog_result'
const BUILTIN_QUALIFIED = ['合格', '不合格']
/** 该库的启用条目(空 = 未取到/库为空,交给下面的回退) */
const qualifiedLibEntries = ref([])
const qualifiedLib = computed(() => {
  const lib = String(fieldMap.value.get(K.OK)?.stdLib || '').trim()
  return lib || QUALIFIED_LIB_FALLBACK
})
/** 是否合格候选(字典值=中文数据键;顺序按标准库 seq) */
const qualifiedOptions = computed(() => {
  const fromLib = qualifiedLibEntries.value.map((v) => ({ value: v, label: v }))
  if (fromLib.length) return fromLib
  const fromField = optionsOf(K.OK)
  if (fromField.length) return fromField
  return BUILTIN_QUALIFIED.map((v) => ({ value: v, label: v }))
})

/** 取标准库候选(只取 enabled=1,停用条目不进业务下拉) */
async function loadQualifiedOptions() {
  try {
    const res = await request.get('/stdlib/list', { params: { lib: qualifiedLib.value } })
    const rows = Array.isArray(res?.data) ? res.data : []
    qualifiedLibEntries.value = rows.map((r) => String(r?.content ?? '').trim()).filter(Boolean)
  } catch {
    qualifiedLibEntries.value = []   // 取不到就走 optionsOf 回退,不把下拉弄空
  }
}

const stdLibVisible = ref(false)
function openQualifiedLib() {
  stdLibVisible.value = true
}

/** 分组合并:检测物料类别(空值不归纳 —— 每行各自渲染单元格,避免与 groupSpan 不自洽导致整行错列) */
function isGroupHead(i, key) {
  const v = displayRows.value[i]?.[key]
  if (!v) return true                 // 空类别:本行自成一行(必须渲染单元格)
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
/** 物料层:按「物料名称 + 物料编码」合并;两者皆空时每行自成一行(同空值不自洽会错列) */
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
    规格型号: 'c-spec',
    批次号: 'c-batch',
    数量: 'c-qty',
    检验状态: 'c-status',
    是否合格: 'c-ok',
    检验单号: 'c-no',
    检验数据记录单号: 'c-no',
  }[key] || 'c-no'
}

// ---------- 行动作:完成 / 修改 / 删除记录 ----------
const acting = ref(false)
const completeVisible = ref(false)
const completeRow = ref(null)
const completeQualified = ref('')

/* ══════════ 挂靠单据已作废(2026-12-11)══════════
 * 用户口径:「检验数据记录需要存在提示,说明是什么原因」。
 *   · 单据一张都不连坐作废(检验单 / 检验数据记录仍可分别删除);
 *   · 本目录行**保留**,由后端 deadLinks 接口取回"哪张单、何时、被谁作废的";
 *   · 行上挂红标 + 常驻一句原因,「完成检验」点下去弹完整说明而不是"尚未审批";
 *   · 「删除记录」放行(后端守卫同步放宽)。
 * 取不到(接口失败/没权限)⇒ 一切按原样,不阻塞纸面。 */
const deadMap = ref(new Map())
function deadOfRow(row) { return deadOf(deadMap.value, row) }
function isDeadInsp(row) { return !!deadOfRow(row)?.['检验单作废'] }
function isDeadRec(row) { return !!deadOfRow(row)?.['记录作废'] }
function deadReason(row) {
  return deadReasonOf(deadOfRow(row)) || tt('挂靠的检验单或检验数据记录已作废，本行无法完成检验')
}
async function loadDeadLinks() {
  try {
    deadMap.value = indexDeadLinks(await fetchCatalogDeadLinks(props.head?.['单据编号']))
  } catch {
    deadMap.value = new Map()
  }
}
function showDeadReason(row) {
  ElMessageBox.alert(deadReason(row), tt('该行无法完成检验'),
    { type: 'warning', confirmButtonText: tt('知道了') }).catch(() => {})
}
onMounted(loadDeadLinks)
watch(() => props.head?.['单据编号'], (v, old) => { if (v && v !== old) loadDeadLinks() })

function openComplete(row) {
  // 挂靠单据已作废 ⇒ 先给原因(别再走"操作已完成"的老弹窗:它只会报"尚未审批")
  if (deadOfRow(row)) return showDeadReason(row)
  if (!row?.[K.INSP] || !row?.[K.REC]) {
    return ElMessage.warning(tt('该目录行缺少关联的检验单或检验数据记录，无法完成'))
  }
  completeRow.value = row
  completeQualified.value = row[K.OK] || ''
  completeVisible.value = true
  // 弹窗打开即取最新候选(标准库刚维护过也能立刻看到;取不到用元数据 options 回退)
  loadQualifiedOptions()
}

async function callCatalog(buttonName, payload) {
  acting.value = true
  try {
    const res = await engine.callButton({
      panelCode: 'QC_CATALOG',
      buttonName,
      formData: { 编号: props.head['单据编号'], ...payload },
      buttonParam: {},
    })
    await reloadDoc()
    return res
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('操作失败'))
    return null
  } finally {
    acting.value = false
  }
}

async function doComplete() {
  const row = completeRow.value
  if (!row) return
  // 必填:未选「是否合格」不许提交(服务端 QcCatalogService.completeRow 同样硬拦)
  const qualified = String(completeQualified.value ?? '').trim()
  if (!qualified) {
    return ElMessage.warning(tt('请先选择「是否合格」再完成检验（必填）'))
  }
  const res = await callCatalog('完成', { id: row.id, 是否合格: qualified })
  if (!res) return
  completeVisible.value = false
  ElMessage.success(tt('已标记为已完成检验'))
}

async function doDelete(row) {
  const dead = deadOfRow(row)
  try {
    await ElMessageBox.confirm(
      dead
        ? tt('该行挂靠的单据已作废，删除本目录记录不会影响已保留的检验单/检验数据记录。确定删除吗？')
        : tt('删除该目录记录前，需先删除挂靠的检验单与检验数据记录。确定删除吗？'),
      tt('删除目录记录'),
      { confirmButtonText: tt('确定'), cancelButtonText: tt('取消'), type: 'warning' },
    )
  } catch { return }
  const res = await callCatalog('删除记录', { id: row.id })
  if (!res) return
  ElMessage.success(tt('已删除该目录记录'))
}

// ---------- 查看/跳转关联单据 ----------
const docVisible = ref(false)
const docLoading = ref(false)
const docDetail = ref(null)
const docTitle = ref('')
const docNo = ref('')
const docPanel = ref('')
/** 被点开的那一行(用于在详情弹窗里带出"挂靠单据已作废"的原因) */
const docRow = ref(null)

async function openDoc(no, panel, row) {
  if (!no) return
  docNo.value = no
  docPanel.value = panel
  docRow.value = row || null
  docTitle.value = (panel === 'QC_INSP_REC' ? tt('检验数据记录') : tt('来料检验单')) + ' ' + no
  docDetail.value = null
  docVisible.value = true
  docLoading.value = true
  try {
    const fd = await engine.getFormDescriptor({ panelCode: panel, code: no })
    const head = fd?.data || {}
    const tabs = fd?.detail?.tabs || []
    const tab = tabs[0] || { fields: [] }
    docDetail.value = {
      head: Object.entries(head)
        .filter(([k, v]) => !['saved', '编号'].includes(k) && v !== null && v !== '' && v !== undefined)
        .map(([k, v]) => ({ label: k, value: String(v) })),
      detailFields: (tab.fields || []).map((f) => f.dataName || f.code),
      rows: fd?.detailData?.[tab.key || 'items'] || [],
    }
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('查询失败'))
  } finally {
    docLoading.value = false
  }
}

/** 跳转到目标面板并定位该单据(PanelxList 支持 ?docNo= 定位) */
function gotoDoc(no, panel) {
  if (!no) return
  docVisible.value = false
  router.push({ path: `/panelx/list/${panel}`, query: { docNo: no } })
}

/** 动作后重取当前目录单(状态/是否合格/挂靠单号都已变化) */
async function reloadDoc() {
  const no = props.head['单据编号']
  if (!no) return
  try {
    const fd = await engine.getFormDescriptor({ panelCode: 'QC_CATALOG', code: no })
    const d = fd?.data || {}
    for (const [k, v] of Object.entries(d)) {
      if (k === 'detail') continue
      props.head[k] = v
    }
    const rows = fd?.detailData?.items || []
    if (props.head.detail && Array.isArray(props.head.detail.items)) props.head.detail.items = rows
    else props.head.detail = { items: rows }
  } catch { /* 重取失败保持现状 */ }
  await loadDeadLinks()   // 挂靠单据状态可能刚变(删了检验单/记录)⇒ 提示跟着刷新
}

/** 导出 Excel:标题 + 列头 + 全部待检验行(与 qcCatalogColumns 同源) */
async function exportCatalogExcel() {
  const XLSX = await import('xlsx')
  const rows = displayRows.value || []   // 导出与纸面同序(类别整块聚合后的顺序),且只含待检验行
  const title = '待检验目录'
  const header = exportHeaderRow()
  const aoa = [[title], [], header, ...rows.map((r) => exportRow(r))]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = QC_CATALOG_COLUMNS.map((c) => ({ wch: c.width }))
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: QC_CATALOG_COLUMNS.length - 1 } }]
  const c0 = ws[{ r: 0, c: 0 }]
  if (c0) c0.s = { font: { bold: true, sz: 16 }, alignment: { horizontal: 'center' } }
  for (let c = 0; c < header.length; c++) {
    const cell = ws[{ r: 2, c }]
    if (cell) cell.s = { font: { bold: true, sz: 11 }, alignment: { horizontal: 'center', wrapText: true }, fill: { fgColor: { rgb: 'D9ECFB' } } }
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, title)
  XLSX.writeFile(wb, `${title}-${props.head['单据编号'] || '导出'}.xlsx`)
}

defineExpose({ exportCatalogExcel, applyLocate, clearLocate })
</script>

<style scoped>
/* ═══ 纸张主体 ═══ */
.catalog-sheet {
  width: calc(100vw - 300px);
  min-width: 900px;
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
/* ═══ 控制表 ═══ */
.cs-scroll {
  overflow: auto;
  max-height: calc(100vh - 300px);
  min-height: 220px;
}
.cs-table {
  width: 100%;
  min-width: 1110px;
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
.c-mat { width: 130px; }
.c-code { width: 110px; }
.c-spec { width: 110px; }
.c-batch { width: 100px; }
.c-qty { width: 80px; }
.c-status { width: 104px; text-align: center; }
.c-ok { width: 76px; text-align: center; }
.c-no { width: 150px; }
.c-op { width: 132px; text-align: center; }
/* 操作列表头:无内容 → 无框无底色(用户口径:把没数据的空框去掉),仍占列以稳住固定布局 */
.cs-table th.c-op-plain {
  border: none;
  background: transparent;
}
.cs-status-tag {
  display: inline-block; padding: 1px 7px; border-radius: 9px; font-size: 12px; line-height: 18px; white-space: nowrap;
}
.cs-status-tag.doing { background: #eaf4fe; color: #1677ff; border: 1px solid #b9dcff; }
.cs-status-tag.done { background: #e8f7ee; color: #1a7f37; border: 1px solid #b7e3c6; }
.cs-no-cell { display: flex; align-items: center; gap: 2px; }
.cs-no-text { flex: 1; word-break: break-all; }
.cs-link { flex: none; cursor: pointer; font-size: 12px; opacity: 0.45; }
.cs-link:hover { opacity: 1; }
.cs-act {
  display: inline-block; margin: 0 2px; padding: 0 6px; border-radius: 3px; font-size: 12px;
  line-height: 20px; cursor: pointer; color: #1c4f8a; background: #f4f9ff; border: 1px solid #8fb4e0;
}
.cs-act:hover { background: #e8f2ff; }
.cs-act.danger { color: #c0392b; background: #fff5f5; border-color: #f0b4ae; }
.cs-act.disabled { opacity: 0.45; cursor: not-allowed; }
/* 挂靠单据已作废(2026-12-11):行上红标 + 常驻一句原因(见用户口径「需要存在提示,说明是什么原因」) */
.cs-dead-tag {
  flex: none; padding: 0 4px; border-radius: 3px; font-size: 11px; line-height: 16px; white-space: nowrap;
  color: #c0392b; background: #fdecea; border: 1px solid #f0b4ae;
}
.cs-dead-note {
  margin-top: 2px; font-size: 11px; line-height: 14px; color: #c0392b; cursor: help; word-break: break-all;
}
.cs-dead-note:hover { text-decoration: underline; }
.csd-dead-warn {
  margin: 0 0 10px; padding: 6px 10px; font-size: 12.5px; line-height: 1.6;
  color: #c0392b; background: #fdf3f2; border: 1px solid #f0b4ae; border-radius: 4px;
}
.c-op .cs-act { margin: 1px 1px; padding: 0 4px; font-size: 11.5px; }
/* ═══ 脚注(原表第16行 + 只读说明) ═══ */
.cs-note {
  border-top: 1px solid #8a8a8a; padding: 6px 12px; background: #f7fbff; color: #5a6b7d; font-size: 12.5px;
}
.cs-note-sub { margin-top: 2px; font-size: 11.5px; color: #8a97a6; }
.cs-empty { text-align: center; color: #98a4b3; padding: 18px 0 !important; }
/* ═══ 数据定位条(2026-11-12):查询=在这张单据的行里定位,条件与命中数挂在纸头上 ═══ */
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
/* 定位落点闪一下(1.6s 后自动消失) */
.cs-table tbody tr.is-hit td { background: #fff6d6 !important; transition: background 0.4s ease; }
/* ═══ 弹窗 ═══ */
.cs-dlg-row { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.cs-dlg-label { width: 100px; text-align: right; color: #333; font-weight: 600; }
/* 必填红星(与 QcInspRecSheet 的 .qr-req 同口径:必填项要看得出来) */
.cs-req { margin-left: 2px; color: #f56c6c; font-style: normal; font-weight: 600; }
/* 「⧉ 标准库维护」入口:与检验报告的 .qr-lib-btn 同款文字链接,不抢弹窗主按钮的注意力 */
.cs-lib-btn {
  font-size: 12px; color: #1c4f8a; cursor: pointer; white-space: nowrap;
  border-bottom: 1px dashed #8fb4e0;
}
.cs-lib-btn:hover { color: #1677ff; border-bottom-color: #1677ff; }
.csd-tip-req { color: #d9822b; font-weight: 600; }
.csd-head { display: flex; gap: 18px; align-items: baseline; margin-bottom: 8px; font-size: 13px; color: #303133; }
.csd-tip { font-size: 12px; color: #8a97a6; line-height: 1.6; }
.csd-empty { padding: 16px 4px; color: #909399; font-size: 13px; }
.csd-sec { margin: 10px 0 6px; font-weight: 600; color: #1f5fa8; font-size: 13px; border-left: 3px solid #b9dbf8; padding-left: 8px; }
.csd-kv :deep(.el-table__cell) { font-size: 12px; }
</style>

<!-- 打印整张:只保留纸张(与项目进度查询/检验数据记录同口径) -->
<style>
@media print {
  body.approval-printing .portal { visibility: hidden; }
  body.approval-printing .topbar,
  body.approval-printing .func-zone,
  body.approval-printing .tabsbar,
  body.approval-printing .help-panel,
  body.approval-printing .nav-mask,
  body.approval-printing .approval-side,
  body.approval-printing .tools { display: none !important; }
  body.approval-printing .portal-body,
  body.approval-printing .portal-main,
  body.approval-printing .portal-content,
  body.approval-printing .panelx-list,
  body.approval-printing .approval-layout {
    display: block !important; height: auto !important; overflow: visible !important;
    padding-right: 0 !important; margin: 0 !important;
  }
  body.approval-printing .catalog-sheet {
    visibility: visible !important; position: absolute !important; top: 0 !important; left: 0 !important;
    width: 100% !important; max-width: none !important; margin: 0 !important;
    border: 1px solid #8a8a8a !important; box-shadow: none !important;
    -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;
  }
  body.approval-printing .catalog-sheet * {
    -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;
  }
  body.approval-printing .cs-scroll { overflow: visible !important; max-height: none !important; }
  body.approval-printing .cs-table { min-width: 100% !important; }
  body.approval-printing .cs-table th, body.approval-printing .cs-table td {
    font-size: 10px !important; padding: 1px 2px !important; height: auto !important;
  }
  @page { margin: 8mm; }
}
</style>
