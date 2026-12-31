<!-- ============================================================================
     SupplierDeliveryNotePrint.vue — 历史送货单打印(2026-12-15,第三轮定稿)
     ----------------------------------------------------------------------------
     【用户口径】
       第一轮「供应商打印的时候,对应有个历史送货单打印。进入这个页面可以根据对应的送货单查找历史的
              送货单,然后选择对应送货单,进去可以打印对应的材料码,然后也有记录。并且这个历史送货单
              页面可以加一个勾选已打印材料码的过滤。」
       第二轮「做成一个按钮跳转的形式,并且合单后的一批单要可以一起打印材料码」
       第三轮(本次定稿)「跳转后的界面也和合单生单的选单界面一样,并且只能选一张,因为我们是对着一张
              送货单打印的(之前就有合并送货单了)。并且点单据进入后,可以看到打印记录,这个送货单的
              打印记录(已打印的才有)。」
     【因此本页 = 合单生单「选单」那一套 UI(MergePickDocsDialog 的读法),但:】
       · **单选** —— 一张送货单一次;「合单送货单」在库里是 N 张 MP 记录共用「合并批次」、纸上就是一张,
         所以列表**按整张送货单成组**:一张单占一组行,组内**一行一个物料**,单据级列纵向合并;
         打印时这一组的所有 MP 一起出(整批一个事务,各自只许打一次)。
       · 选中后下面才出现**这张送货单的材料码打印记录**(只列已打印的;没打过就没有这一节)。
     【入口】「供应商采购打印」工具栏的「历史送货单打印」按钮 router.push 进来(不占菜单);
             左上角「返回供应商采购打印」回同一面板。
     ============================================================================ -->
<template>
  <div class="sdn-page">
    <div class="sdn-head">
      <div class="sdn-head-main">
        <el-button size="small" class="sdn-back" @click="goSupplierPrint">{{ tt('返回供应商采购打印') }}</el-button>
        <span class="sdn-title">{{ tt('历史送货单打印') }}</span>
        <span class="sdn-sub">{{ tt('一张送货单一次：选单据 → 填每箱数量 → 打材料码；打过就在下面看打印记录') }}</span>
      </div>
      <div class="sdn-head-tools">
        <el-button size="small" :loading="loading" @click="load">{{ tt('刷新') }}</el-button>
      </div>
    </div>

    <!-- 顶部:口径 + 过滤(与合单生单选单同一套读法) -->
    <div class="sdn-bar">
      <span class="sdn-chip">{{ tt('来源单据') }}: {{ tt('送货单（无金额）') }}</span>
      <span class="sdn-chip">{{ tt('只能选一张') }}</span>
      <el-input v-model="filter.keyword" size="small" style="width: 220px" clearable
        :placeholder="tt('关键字：送货单号/采购订单号')" @keyup.enter="search" @clear="search" />
      <el-date-picker v-model="filter.start" size="small" type="date" value-format="YYYY-MM-DD"
        :placeholder="tt('开始日期')" style="width: 130px" clearable @change="search" />
      <span class="sdn-between">-</span>
      <el-date-picker v-model="filter.end" size="small" type="date" value-format="YYYY-MM-DD"
        :placeholder="tt('结束日期')" style="width: 130px" clearable @change="search" />
      <!-- 用户口径:勾上 = 只看**还没打过材料码**的送货单 -->
      <el-checkbox v-model="filter.onlyUnlabeled" size="small"
        :title="tt('勾选时只列还没打过材料码的送货单')" @change="search">{{ tt('只看未打材料码') }}</el-checkbox>
      <el-button size="small" type="primary" :loading="loading" @click="search">{{ tt('查询') }}</el-button>
      <span class="sdn-total">{{ tt('共') }} {{ total }} {{ tt('张送货单') }}</span>
    </div>

    <!-- 表:一张送货单占一组行,组内一行一个物料(合单生单选单同一读法),单选 -->
    <el-table ref="tableRef" :data="flatRows" border size="small" height="calc(100vh - 430px)"
      :span-method="spanOf" :row-class-name="rowClass" highlight-current-row
      @row-click="pick" @row-dblclick="onRowDblClick" @current-change="onCurrent">
      <el-table-column width="40" align="center">
        <template #default="{ row }">
          <el-radio v-if="row.__first" v-model="selectedKey" :value="row.gkey" class="sdn-radio"
            @change="selectByKey(row.gkey)">&nbsp;</el-radio>
        </template>
      </el-table-column>
      <el-table-column :label="tt('送货单号')" min-width="126">
        <template #default="{ row }">
          <span class="sdn-no">{{ row.docNo }}</span>
          <el-tag v-if="row.__first && row.isMerged" size="small" type="warning" class="sdn-tag">
            {{ tt('合并 N 张') .replace('N', row.paperNos.length) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="orderNo" :label="tt('采购订单号')" min-width="116" show-overflow-tooltip />
      <el-table-column prop="supplier" :label="tt('供应商')" min-width="104" show-overflow-tooltip />
      <el-table-column prop="docDate" :label="tt('单据日期')" width="92" />
      <el-table-column prop="lineCount" :label="tt('行数')" width="52" align="center" />
      <el-table-column :label="tt('数量合计')" width="76" align="right">
        <template #default="{ row }">{{ fmtQty(row.totalQty) }}</template>
      </el-table-column>
      <el-table-column :label="tt('材料码')" width="66" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.labelDocs > 0" size="small" type="success">{{ tt('已打') }}</el-tag>
          <el-tag v-else size="small" type="info">{{ tt('未打') }}</el-tag>
        </template>
      </el-table-column>
      <!-- 以下为物料行(一行一个物料) -->
      <el-table-column prop="行号" :label="tt('行号')" width="46" align="center" />
      <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="110" show-overflow-tooltip />
      <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="118" show-overflow-tooltip />
      <el-table-column prop="单位" :label="tt('单位')" width="46" align="center" />
      <el-table-column :label="tt('送货数量')" width="76" align="right">
        <template #default="{ row }">{{ fmtQty(row['送货数量']) }}</template>
      </el-table-column>
      <!-- 每箱数量 / 批次号 / 张数都挪到弹窗里填(2026-12-15 第四轮),列表只负责选单 -->
      <el-table-column :label="tt('材料码')" width="80" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.已打印" size="small" type="success">{{ tt('已打') }}</el-tag>
          <span v-else class="sdn-hint">—</span>
        </template>
      </el-table-column>
      <!-- 2026-12-22:占用数量 / 已完成状态(已完成明细可打开查看,但不能打印材料码) -->
      <el-table-column :label="tt('占用数量')" width="80" align="right">
        <template #default="{ row }">
          <span :class="{ 'sdn-occ': occupiedQtyOf(row) > 0 }" :title="occupiedTip(row, tt)">
            {{ occupiedQtyText(row) }}
          </span>
        </template>
      </el-table-column>
      <el-table-column :label="tt('状态')" width="86" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.已打印" size="small" type="success">{{ tt('已打') }}</el-tag>
          <el-tag v-else-if="pendingOf(row).occupied" size="small" type="warning" :title="occupiedTip(row, tt)">
            {{ tt('全部占用') }}
          </el-tag>
          <el-tag v-else-if="pendingOf(row).done" size="small" type="info">{{ tt('已完成') }}</el-tag>
          <el-tag v-else size="small" type="info">{{ tt('可加入') }}</el-tag>
        </template>
      </el-table-column>
      <template #empty>{{ tt('没有符合条件的送货单') }}</template>
    </el-table>

    <div class="sdn-pager">
      <el-pagination layout="prev, pager, next, total" :total="total" :page-size="filter.pageSize"
        :current-page="filter.pageNo" size="small" @current-change="onPage" />
    </div>
    <!-- 选中这张单 → 打开「打材料码」弹窗(填每箱数量/批次号、看打印记录、补打) -->
    <div class="sdn-printbar">
      <template v-if="selected">
        <span class="sdn-chip">{{ tt('已选送货单') }}：<b>{{ selected.docNo }}</b>
          <template v-if="selected.isMerged">（{{ tt('合并') }} {{ selected.paperNos.length }} {{ tt('张单') }}）</template>
        </span>
        <span class="sdn-chip">{{ tt('数量合计') }}：<b>{{ fmtQty(selected.totalQty) }}</b></span>
        <span class="sdn-chip">{{ tt('行数') }}：<b>{{ selected.lineCount }}</b></span>
        <el-button size="small" :loading="busy" @click="reprintDeliveryNote">
          {{ tt('补打送货单') }}
        </el-button>
        <el-button v-if="canPrintLabels" type="primary" size="small" @click="openDialog">
          {{ dialogReadOnly ? tt('查看打印记录') : (selected.labelDocs > 0 ? tt('打印 / 补打') : tt('打印材料码')) }}
        </el-button>
        <span class="sdn-hint">{{ tt('点按钮进去填每箱数量与批次号；已打印的行需先作废那张打印单才能补打') }}
        </span>
      </template>
      <span v-else class="sdn-hint">{{ tt('请在上表选中一张送货单（只能选一张）') }}</span>
    </div>

    <DeliveryNoteLabelDialog v-model="dialogOpen" :note="selected" @printed="onPrinted" />
  </div>
</template>

<script setup>
/**
 * SupplierDeliveryNotePrint — 历史送货单打印(2026-12-15,第三轮定稿:选单式 + 单选 + 打印记录)
 *
 * <p>界面照「合单生单 · 选单」那一套(见 MergePickDocsDialog):一张送货单占一组行、组内一行一个物料,
 * 单据级列纵向合并;区别是**只能选一张**(用户口径「因为我们是对着一张送货单打印的」)。
 *
 * <p>「一张送货单」= 库里按 `bd_pu_print.[合并批次]` 成组的那几张 MP(合单送货单一纸多单共用批次);
 * 打印时把这一组的所有 MP 一起提交(整批一个事务、每张各自只许打一次),所以合并送货单也是一次出完。
 *
 * <p>选中已打印的送货单时,下面给出**这张单的材料码打印记录**(打印单号/批次号/行数/数量/时间 + 重打/作废)。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { listDeliveryNotes, reprintDeliveryNotes } from '@/business/supplierDeliveryNoteApi'
import DeliveryNoteLabelDialog from './DeliveryNoteLabelDialog.vue'
import { pendingOf, occupiedQtyOf, occupiedQtyText, occupiedTip } from '@core/selection/orderPending'
// 2026-12-26:历史送货单页面「补打送货单」按原快照重打(送货单版式,与合单送货单同一张纸)
import { printPuDeliveryNoteMerged } from '@/business/print-formats'
import { printDocument } from '@core/panel/deliveryHeader.js'
import { loadPaperPref } from '@core/panel/printProfile'
import { errMsg } from '@core/panel-engine'

const router = useRouter()
const loading = ref(false)
const busy = ref(false)
const notes = ref([])          // 后端返回的"一张送货单一组"
const total = ref(0)
const selected = ref(null)
const tableRef = ref(null)
/** 弹窗开关(每箱数量/批次号/打印记录都在弹窗里) */

const filter = reactive({ keyword: '', start: '', end: '', onlyUnlabeled: false, pageNo: 1, pageSize: 20 })

const fmtQty = (v) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return ''
  return String(Math.round(n * 10000) / 10000)
}

function goSupplierPrint() {
  router.push('/scm/supplierPrint')
}

/** 拍平成"一行 = 一个物料",首行打 __first 标记,供 spanMethod 合并单据级列 */
const flatRows = computed(() => {
  const out = []
  for (const g of notes.value) {
    const lines = g.lines && g.lines.length ? g.lines : [{}]
    lines.forEach((l, i) => {
      out.push({
        ...g,
        ...l,
        送货单号: l['送货单号'] || g.docNo,
        gkey: g.gkey,
        __first: i === 0,
        __key: `${l['送货单号'] || g.docNo}|${l.lineId || 0}|${i}`,
      })
    })
  }
  return out
})

const selectedKey = ref('')
function printable(gkey) {
  const g = notes.value.find((x) => x.gkey === gkey)
  return !!(g && g.canPrint)
}
function rowClass({ row }) {
  return row.gkey === selectedKey.value ? 'sdn-row-on' : ''
}
/** 单据级列(0..7)在组内纵向合并;物料级列各自一行 */
function spanOf({ row, columnIndex }) {
  if (columnIndex <= 7) {
    if (!row.__first) return [0, 0]
    const count = (notes.value.find((g) => g.gkey === row.gkey)?.lines || []).length || 1
    return [count, 1]
  }
  return [1, 1]
}
function selectByKey(gkey) {
  const g = notes.value.find((x) => x.gkey === gkey)
  if (!g) return
  selected.value = g
  selectedKey.value = gkey
  tableRef.value?.setCurrentRow(flatRows.value.find((r) => r.gkey === gkey && r.__first))
}
function pick(row) {
  if (row?.gkey) selectByKey(row.gkey)
}
function onCurrent(row) {
  if (row?.gkey && row.gkey !== selectedKey.value) selectByKey(row.gkey)
}

async function load() {
  loading.value = true
  try {
    const res = await listDeliveryNotes(filter)
    notes.value = res?.rows || []
    total.value = Number(res?.total || 0)
    // 重查后:选中的那张如果还在页上就保持,否则清空
    if (selected.value) {
      const still = notes.value.find((g) => g.gkey === selected.value.gkey)
      if (still) selected.value = still
      else { selected.value = null; selectedKey.value = '' }
    }
  } catch (e) {
    ElMessage.error(errMsg(e) || tt('送货单加载失败'))
    notes.value = []
    total.value = 0
    selected.value = null
    selectedKey.value = ''
  } finally {
    loading.value = false
  }
}
function search() {
  filter.pageNo = 1
  selected.value = null
  selectedKey.value = ''
  load()
}
function onPage(p) {
  filter.pageNo = p
  load()
}

/** 这一行所属的采购订单号:行上有(合单里不同订单)就用行上的,否则用单头的 */
/** 打开「打材料码」弹窗:填每箱数量/批次号、看打印记录、补打(2026-12-15 第四轮) */
const canPrintLabels = import.meta.env.MODE !== 'android'
const dialogOpen = ref(false)
const dialogReadOnly = ref(false)
/** 双击任意一行 = 选中这张单并进入「打材料码」界面(2026-12-15 用户口径「双击可以进入界面」) */
function onRowDblClick(row) {
  if (!canPrintLabels) return
  if (!row) return
  if (selectedKey.value !== row.gkey) selectByKey(row.gkey)
  dialogReadOnly.value = !selected.value?.anyLineLeft
  dialogOpen.value = true
}
function openDialog() {
  if (!selected.value) return ElMessage.warning(tt('请先选中一张送货单'))
  dialogReadOnly.value = !selected.value?.anyLineLeft
  dialogOpen.value = true
}
/**
 * 补打送货单(2026-12-26 用户口径「历史打印送货单界面打印给一个按钮，就是可以补打送货单」):
 * 选中一张送货单(合并送货单=同一合并批次的 N 张 MP)按落库快照原样重打,
 * 默认问份数 1~50;服务端只累加打印次数,不新增/不改数量。
 */
async function reprintDeliveryNote() {
  if (!selected.value) return ElMessage.warning(tt('请先选中一张送货单'))
  const paperNos = (selected.value.paperNos || []).map((x) => String(x || '').trim()).filter(Boolean)
  if (!paperNos.length) return ElMessage.warning(tt('缺少送货单号'))
  let copies = 1
  try {
    const { value } = await ElMessageBox.prompt(
      tt('请输入要补打的份数（1~50）'),
      `${tt('补打送货单')} · ${selected.value.docNo || ''}`,
      {
        inputValue: '1',
        confirmButtonText: tt('确定'),
        cancelButtonText: tt('取消'),
        inputPattern: /^\d+$/,
        inputErrorMessage: tt('请输入 1~50 的整数'),
      })
    copies = Number(value)
    if (!Number.isInteger(copies) || copies < 1 || copies > 50) {
      return ElMessage.warning(tt('补打份数应在 1~50 之间'))
    }
  } catch { return }
  busy.value = true
  try {
    const res = await reprintDeliveryNotes({ docNos: paperNos, copies })
    const printRows = res?.lines || []
    if (!printRows.length) throw new Error(tt('该记录没有明细行'))
    const doc = {
      单据编号: paperNos.join('、'),
      供应商: res?.['供应商'] || selected.value.supplier || '',
      供应商编码: res?.['供应商编码'] || selected.value.supplierCode || '',
    }
    const ok = await printPuDeliveryNoteMerged(printDocument(doc, res), printRows, {
      paper: loadPaperPref(),
      copies,
    })
    if (!ok) return ElMessage.error(tt('打印失败'))
    ElMessage.success(tt('已补打送货单 {n} 份').replace('{n}', String(copies)))
    await load()
  } catch (e) {
    ElMessage.error(errMsg(e) || tt('重打失败'))
  } finally {
    busy.value = false
  }
}
async function onPrinted() {
  await load()
}

onMounted(load)
</script>

<style scoped>
.sdn-page { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
.sdn-head { display: flex; align-items: center; justify-content: space-between; }
.sdn-head-main { display: flex; align-items: baseline; gap: 10px; }
.sdn-title { font-size: 16px; font-weight: 600; color: #1f2d3d; }
.sdn-sub { font-size: 12.5px; color: #8b9893; }
.sdn-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: #46586e; }
.sdn-between { color: #8b9893; }
.sdn-chip { background: #f2f6fa; border: 1px solid #e1e8f0; border-radius: 4px; padding: 2px 8px; }
.sdn-total { margin-left: auto; color: #6b7c8f; }
.sdn-no { font-weight: 600; color: #1e6fb8; }
.sdn-tag { margin-left: 6px; }
.sdn-radio { margin-right: 0; }
.sdn-pager { display: flex; justify-content: flex-end; }
.sdn-printbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: #46586e; }
.sdn-hint { color: #8b9893; }
/* 2026-12-22:占用数量 >0 描红 */
.sdn-occ { color: #c45656; font-weight: 600; }
.sdn-rec { display: flex; flex-direction: column; gap: 6px; }
.sdn-rec-title { font-size: 13px; font-weight: 600; color: #1f2d3d; }
.sdn-rec-sub { font-weight: 400; font-size: 12px; color: #8b9893; margin-left: 6px; }
.sdn-page :deep(.el-table__row) { cursor: pointer; }
.sdn-page :deep(.sdn-row-on > td) { background: var(--el-color-primary-light-9, #ecf5ff) !important; }
</style>
