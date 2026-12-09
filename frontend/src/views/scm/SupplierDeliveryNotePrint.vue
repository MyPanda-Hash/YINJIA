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
      @row-click="pick" @current-change="onCurrent">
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
      <el-table-column :label="tt('采购订单号')" min-width="126">
        <template #default="{ row }">
          <!-- 点单号进那张采购订单(2026-12-15 用户口径「点击后要进入对应界面的,能够查看对应的物料采购订单信息」) -->
          <el-link v-if="row.orderNo" type="primary" :underline="false" class="sdn-link"
            :title="tt('查看这张采购订单')" @click.stop="openOrder(row.orderNo)">{{ row.orderNo }}</el-link>
          <span v-else>—</span>
        </template>
      </el-table-column>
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
      <el-table-column :label="tt('物料编码')" min-width="110">
        <template #default="{ row }">
          <!-- 点物料编码(或下面的名称)进它所属的采购订单,看这个物料的订单信息 -->
          <el-link v-if="orderNoOf(row)" type="primary" :underline="false" class="sdn-link"
            :title="tt('查看这个物料的采购订单')" @click.stop="openOrder(orderNoOf(row))">{{ row['物料编码'] }}</el-link>
          <span v-else>{{ row['物料编码'] }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="tt('物料名称')" min-width="118" show-overflow-tooltip>
        <template #default="{ row }">
          <el-link v-if="orderNoOf(row)" type="primary" :underline="false" class="sdn-link"
            :title="tt('查看这个物料的采购订单')" @click.stop="openOrder(orderNoOf(row))">{{ row['物料名称'] }}</el-link>
          <span v-else>{{ row['物料名称'] }}</span>
        </template>
      </el-table-column>
      <el-table-column prop="单位" :label="tt('单位')" width="46" align="center" />
      <el-table-column :label="tt('送货数量')" width="76" align="right">
        <template #default="{ row }">{{ fmtQty(row['送货数量']) }}</template>
      </el-table-column>
      <el-table-column :label="tt('每箱数量')" width="104">
        <template #default="{ row }">
          <el-input-number v-model="boxOf[row.__key]" :min="0" :max="Number(row['送货数量'] || 0)"
            :controls="false" :disabled="!printable(row.gkey)" size="small" style="width: 94px" />
        </template>
      </el-table-column>
      <el-table-column :label="tt('张数')" width="52" align="center">
        <template #default="{ row }">{{ cardsOfRow(row) }}</template>
      </el-table-column>
      <template #empty>{{ tt('没有符合条件的送货单') }}</template>
    </el-table>

    <div class="sdn-pager">
      <el-pagination layout="prev, pager, next, total" :total="total" :page-size="filter.pageSize"
        :current-page="filter.pageNo" small @current-change="onPage" />
    </div>

    <!-- 选中这张单:打材料码(一张送货单一次) -->
    <div class="sdn-printbar">
      <template v-if="selected">
        <span class="sdn-chip">{{ tt('已选送货单') }}：<b>{{ selected.docNo }}</b>
          <template v-if="selected.isMerged">（{{ tt('合并') }} {{ selected.paperNos.length }} {{ tt('张单') }}）</template>
        </span>
        <span class="sdn-chip">{{ tt('数量合计') }}：<b>{{ fmtQty(selected.totalQty) }}</b></span>
        <span class="sdn-chip">{{ tt('生产日期') }}：</span>
        <el-date-picker v-model="prodDate" type="date" size="small" value-format="YYYY-MM-DD"
          :placeholder="tt('可不填')" clearable style="width: 148px" />
        <span class="sdn-chip">{{ tt('合计张数') }}：<b>{{ totalCards }}</b></span>
        <el-button type="primary" size="small" :loading="busy" :disabled="!selected.canPrint"
          @click="printLabels">{{ selected.canPrint ? tt('打印材料码') : tt('已打过材料码') }}</el-button>
        <span class="sdn-hint">{{ tt('每张送货单只打一次；打错了在下面记录里作废后可重来') }}</span>
      </template>
      <span v-else class="sdn-hint">{{ tt('请在上表选中一张送货单（只能选一张）') }}</span>
    </div>

    <!-- 这张送货单的材料码打印记录(已打印的才有) -->
    <div v-if="selected && selected.labelDocs > 0" class="sdn-rec">
      <div class="sdn-rec-title">
        {{ tt('这张送货单的材料码打印记录') }}
        <span class="sdn-rec-sub">{{ selected.docNo }} · {{ tt('共') }} {{ selected.labelDocs }} {{ tt('张打印单') }}</span>
      </div>
      <el-table :data="selected.labels || []" border size="small" max-height="210">
        <el-table-column prop="单据编号" :label="tt('打印单号')" min-width="126" />
        <el-table-column prop="批次号" :label="tt('批次号')" min-width="112" />
        <el-table-column prop="行数" :label="tt('行数')" width="60" align="center" />
        <el-table-column prop="数量合计" :label="tt('数量合计')" width="84" align="right" />
        <el-table-column prop="打印时间" :label="tt('打印时间')" width="146" />
        <el-table-column prop="打印人" :label="tt('打印人')" width="92" show-overflow-tooltip />
        <el-table-column prop="打印次数" :label="tt('打印次数')" width="78" align="center" />
        <el-table-column :label="tt('操作')" width="126" align="center">
          <template #default="{ row }">
            <el-button link type="primary" :disabled="busy" @click="reprint(row)">{{ tt('重打') }}</el-button>
            <el-button link type="danger" :disabled="busy" @click="voidLabel(row)">{{ tt('作废') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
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
import { listDeliveryNotes, printDeliveryLabels } from '@/business/supplierDeliveryNoteApi'
import { cardsOfQty, deliveryLabelCards } from '@/business/materialCardSplit'
import { printProductCards } from '@/business/print-formats'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'

const router = useRouter()
const loading = ref(false)
const busy = ref(false)
const notes = ref([])          // 后端返回的"一张送货单一组"
const total = ref(0)
const selected = ref(null)
const prodDate = ref('')
const tableRef = ref(null)
/** 行键(送货单号|行id)→ 每箱数量 */
const boxOf = reactive({})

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
  prodDate.value = ''
  Object.keys(boxOf).forEach((k) => delete boxOf[k])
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
function orderNoOf(row) {
  return String(row['采购订单号'] || row.orderNo || '').trim()
}
/**
 * 点单号 / 点物料编码 → 进那张采购订单,看这个物料的订单信息
 * (2026-12-15 用户口径「点击后要进入对应界面的,能够查看对应的物料采购订单信息」)。
 * 用 `?docNo=` 直接定位那张单(`?focus=` 只在本页已加载的行里找,跨面板定位不到,见 panelxDocNoJump.test.js)。
 */
function openOrder(docNo) {
  const no = String(docNo || '').trim()
  if (!no) {
    ElMessage.warning(tt('这一行没有关联采购订单'))
    return
  }
  router.push({ path: '/panelx/list/PU_ORDER', query: { docNo: no } })
}
function cardsOfRow(row) {  if (!row.gkey || !printable(row.gkey)) return '—'
  const qty = Number(row['送货数量'] || 0)
  const box = Number(boxOf[row.__key] || 0)
  if (!(box > 0)) return '—'
  return cardsOfQty(qty, box).cards
}
const totalCards = computed(() => {
  const g = selected.value
  if (!g || !g.canPrint) return 0
  let n = 0
  for (const l of g.lines || []) {
    const box = Number(boxOf[`${l['送货单号'] || g.docNo}|${l.lineId || 0}|${(g.lines || []).indexOf(l)}`] || 0)
    if (!(box > 0)) continue
    n += cardsOfQty(Number(l['送货数量'] || 0), box).cards
  }
  return n
})

/** 打印材料码:这一张送货单(合并的就是它那一组)一次提交;服务端整批一个事务、各自只许一次 */
async function printLabels() {
  const g = selected.value
  if (!g) return ElMessage.warning(tt('请先选中一张送货单'))
  if (!g.canPrint) return ElMessage.warning(tt('这张送货单已经打过材料码'))
  const lines = []
  const missing = []
  g.lines.forEach((l, i) => {
    const key = `${l['送货单号'] || g.docNo}|${l.lineId || 0}|${i}`
    const box = Number(boxOf[key] || 0)
    if (!(box > 0)) { missing.push(`${l['送货单号'] || g.docNo} ${tt('行号')} ${l['行号']}`); return }
    lines.push({ 送货单号: l['送货单号'] || g.docNo, 采购订单行id: l.lineId, 每箱数量: box })
  })
  if (missing.length) return ElMessage.warning(`${tt('请填写每箱数量（必填）')} —— ${missing.join('；')}`)
  const cards = totalCards.value
  if (!cards) return ElMessage.warning(tt('算出来的标签张数为 0，请核对每箱数量'))
  if (cards > 1000) return ElMessage.warning(tt('按每箱数量算出的标签张数过多，请核对每箱数量'))
  busy.value = true
  try {
    const res = await printDeliveryLabels({ docNos: g.paperNos, prodDate: prodDate.value || '', lines })
    const head = {
      采购订单号: res?.['采购订单号'] || g.orderNo,
      供应商: g.supplier || '',
      生产日期: res?.['生产日期'] || '',
    }
    await printProductCards(deliveryLabelCards(res?.lines || [], head))
    const nos = [...new Set((res?.['批次号列表'] || []).filter(Boolean))]
    ElMessage.success(`${tt('已登记并打印')} ${(res?.['单据编号列表'] || []).join('、')}`
      + `（${tt('批次号')} ${nos.join('、')}${res?.['生产日期'] ? ` · ${tt('生产日期')} ${res['生产日期']}` : ''}）`)
    await load()
  } catch (e) {
    ElMessage.error(errMsg(e) || tt('打印登记失败'))
  } finally {
    busy.value = false
  }
}

async function reprint(row) {
  busy.value = true
  try {
    const res = await unwrapStrict(await request.post('/px/puLabel/reprint', { docNo: row['单据编号'] }))
    if (!res || !res['单据编号']) throw new Error('重打未返回打印单数据')
    const g = selected.value
    const head = {
      采购订单号: res['采购订单号'] || (g ? g.orderNo : ''),
      供应商: g ? (g.supplier || '') : '',
      生产日期: res['生产日期'] || '',
    }
    await printProductCards(deliveryLabelCards(res.lines || [], head))
    ElMessage.success(`${tt('已重打（第 {n} 次）').replace('{n}', res['打印次数'] ?? '')} ${res['单据编号']}`)
    await load()
  } catch (e) {
    ElMessage.error(errMsg(e) || tt('重打失败'))
  } finally {
    busy.value = false
  }
}

async function voidLabel(row) {
  try {
    await ElMessageBox.confirm(
      `${tt('作废后这张材料码打印单选作废（标签作废、预约量释放），这张送货单可以重新打码。')}\n${tt('打印单号')} ${row['单据编号']}`,
      tt('作废打印记录'), { type: 'warning' })
  } catch { return }
  busy.value = true
  try {
    await unwrapStrict(await request.post('/px/puLabel/void', { docNo: row['单据编号'] }))
    ElMessage.success(tt('已作废，预约量已释放'))
    await load()
  } catch (e) {
    ElMessage.error(errMsg(e) || tt('作废失败'))
  } finally {
    busy.value = false
  }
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
.sdn-rec { display: flex; flex-direction: column; gap: 6px; }
.sdn-rec-title { font-size: 13px; font-weight: 600; color: #1f2d3d; }
.sdn-rec-sub { font-weight: 400; font-size: 12px; color: #8b9893; margin-left: 6px; }
.sdn-page :deep(.el-table__row) { cursor: pointer; }
.sdn-page :deep(.sdn-row-on > td) { background: var(--el-color-primary-light-9, #ecf5ff) !important; }
</style>
