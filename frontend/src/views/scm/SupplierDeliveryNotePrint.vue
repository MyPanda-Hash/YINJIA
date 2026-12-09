<!-- ============================================================================
     SupplierDeliveryNotePrint.vue — 历史送货单打印(2026-12-15)
     ----------------------------------------------------------------------------
     用户口径:
       第一轮「供应商打印的时候,对应有个历史送货单打印。进入这个页面可以根据对应的送货单查找历史的
              送货单,然后选择对应送货单,进去可以打印对应的材料码,然后也有记录。并且这个历史送货单
              页面可以加一个勾选已打印材料码的过滤。」
       第二轮「做成一个按钮跳转的形式,并且合单后的一批单要可以一起打印材料码」
     ⇒ 入口 = 「供应商采购打印」工具栏那颗「历史送货单打印」按钮跳进来(不再是菜单一条);
        页面支持**多选送货单**(合单送货单一次落 N 张 MP、共用「合并批次」),右栏合并显示所选
        单据的明细,一次给整批填每箱数量、一次出全部材料码;每张单仍各自只许打一次。

     数据:送货单 = 「打印订单无金额 / 合单送货单」落下的报表打印记录(MP-…);
     打码落 bd_pu_label(来源打印单号 = 送货单号)⇒ 在「打印材料码」弹窗的占位记录里也看得见、
     照样占订单行余量;作废后可重来。
     ============================================================================ -->
<template>
  <div class="sdn-page">
    <div class="sdn-head">
      <div class="sdn-head-main">
        <el-button size="small" class="sdn-back" @click="goSupplierPrint">{{ tt('返回供应商采购打印') }}</el-button>
        <span class="sdn-title">{{ tt('历史送货单打印') }}</span>
        <span class="sdn-sub">{{ tt('按送货单查历史、选中一批一起打材料码（每张送货单只打一次，可作废后重打）') }}</span>
      </div>
      <div class="sdn-head-tools">
        <el-button size="small" :loading="loading" @click="load">{{ tt('刷新') }}</el-button>
      </div>
    </div>

    <div class="sdn-filter">
      <el-input v-model="filter.keyword" clearable class="sdn-kw" :placeholder="tt('搜索送货单号 / 采购订单号')"
        @keyup.enter="search" @clear="search">
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <el-date-picker v-model="filter.start" type="date" size="small" value-format="YYYY-MM-DD"
        :placeholder="tt('开始日期')" clearable style="width: 140px" @change="search" />
      <span class="sdn-sep">~</span>
      <el-date-picker v-model="filter.end" type="date" size="small" value-format="YYYY-MM-DD"
        :placeholder="tt('至今')" clearable style="width: 140px" @change="search" />
      <!-- 用户口径:勾上 = 只看**还没打过材料码**的送货单 -->
      <el-checkbox v-model="filter.onlyUnlabeled" @change="search">{{ tt('只看未打材料码') }}</el-checkbox>
      <el-button type="primary" size="small" @click="search">{{ tt('查询') }}</el-button>
      <span class="sdn-total">{{ tt('共') }} {{ total }} {{ tt('张') }}</span>
    </div>

    <div class="sdn-body">
      <!-- 左:送货单清单(可多选;合单落下的 N 张共用「合并批次」) -->
      <div class="sdn-list">
        <el-table ref="tableRef" :data="rows" border size="small" height="calc(100vh - 300px)"
          row-key="docNo" @row-click="pick" @selection-change="onSelectChange">
          <el-table-column type="selection" width="40" :selectable="(r) => !printed(r)" />
          <el-table-column prop="docNo" :label="tt('送货单号')" min-width="126">
            <template #default="{ row }"><span class="sdn-no">{{ row.docNo }}</span></template>
          </el-table-column>
          <el-table-column prop="orderNo" :label="tt('采购订单号')" min-width="120" show-overflow-tooltip />
          <el-table-column prop="supplier" :label="tt('供应商')" min-width="110" show-overflow-tooltip />
          <el-table-column prop="docDate" :label="tt('单据日期')" width="96" />
          <el-table-column prop="totalQty" :label="tt('数量合计')" width="80" align="right" />
          <!-- 合并批次:合单送货单一次落 N 张记录共用;点一下把同批全部选上 -->
          <el-table-column :label="tt('合并批次')" min-width="118">
            <template #default="{ row }">
              <el-button v-if="row.mergeBatch" link type="primary" class="sdn-batch"
                :title="tt('选中这一批的全部送货单')" @click.stop="pickBatch(row.mergeBatch)">
                {{ tt('本批') }} {{ batchCount(row.mergeBatch) }} {{ tt('张') }}
              </el-button>
              <span v-else class="sdn-dash">—</span>
            </template>
          </el-table-column>
          <el-table-column :label="tt('材料码')" width="82" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.labelDocs > 0" size="small" type="success">{{ tt('已打') }}</el-tag>
              <el-tag v-else size="small" type="info">{{ tt('未打') }}</el-tag>
            </template>
          </el-table-column>
          <template #empty>{{ tt('没有符合条件的送货单') }}</template>
        </el-table>
        <el-pagination class="sdn-pager" layout="prev, pager, next, total" :total="total"
          :page-size="filter.pageSize" :current-page="filter.pageNo" small @current-change="onPage" />
      </div>

      <!-- 右:所选送货单(可多张)→ 一起填每箱数量 → 一次打材料码 + 记录 -->
      <div class="sdn-detail">
        <el-empty v-if="!pickedNotes.length" :description="tt('左侧勾选一张或一批送货单')" />
        <template v-else>
          <div class="sdn-docbar">
            <span class="sdn-chip">{{ tt('已选送货单') }}：<b>{{ pickedNotes.length }}</b> {{ tt('张') }}</span>
            <span v-if="mergeBatchOfPicked" class="sdn-chip">{{ tt('合并批次') }}：{{ mergeBatchOfPicked }}</span>
            <span class="sdn-chip">{{ tt('数量合计') }}：<b>{{ fmtQty(pickedQtyTotal) }}</b></span>
          </div>

          <div class="sdn-tip">{{ tt('数量 = 送货单上的送货数量；每箱数量必填，标签张数 = 数量 ÷ 每箱数量（零头单独一张）。多张送货单一次提交，整批一起出纸。') }}</div>

          <el-table :data="pickedLines" border size="small" max-height="270" :row-class-name="lineRowClass">
            <el-table-column prop="来源送货单号" :label="tt('送货单号')" min-width="112" show-overflow-tooltip />
            <el-table-column prop="行号" :label="tt('行号')" width="52" align="center" />
            <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="104" show-overflow-tooltip />
            <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="120" show-overflow-tooltip />
            <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="90" show-overflow-tooltip />
            <el-table-column prop="单位" :label="tt('单位')" width="52" align="center" />
            <el-table-column :label="tt('送货数量')" width="84" align="right">
              <template #default="{ row }">{{ fmtQty(row['送货数量']) }}</template>
            </el-table-column>
            <el-table-column :label="tt('每箱数量')" width="112">
              <template #default="{ row }">
                <el-input-number v-model="boxOf[row.__key]" :min="0" :max="Number(row['送货数量'] || 0)"
                  :controls="false" :disabled="linePrinted(row)" style="width: 96px" />
              </template>
            </el-table-column>
            <el-table-column :label="tt('张数')" width="60" align="center">
              <template #default="{ row }">{{ cardsOfRow(row) }}</template>
            </el-table-column>
            <template #empty>{{ tt('所选的送货单没有明细行') }}</template>
          </el-table>

          <div class="sdn-printbar">
            <span class="sdn-chip">{{ tt('生产日期') }}：</span>
            <el-date-picker v-model="prodDate" type="date" size="small" value-format="YYYY-MM-DD"
              :placeholder="tt('可不填')" clearable style="width: 150px" />
            <span class="sdn-chip">{{ tt('合计张数') }}：<b>{{ totalCards }}</b></span>
            <el-button type="primary" size="small" :loading="busy" :disabled="!printableNotes.length"
              @click="printLabels">{{ printableNotes.length ? tt('打印材料码') : tt('已打过材料码') }}</el-button>
            <span class="sdn-hint">{{ tt('每张送货单只打一次；打错了在下面作废后可重来') }}</span>
          </div>

          <div class="sdn-rec-title">{{ tt('所选送货单已打印材料码') }}</div>
          <el-table :data="pickedLabels" border size="small" max-height="200">
            <el-table-column prop="送货单号" :label="tt('送货单号')" min-width="118" />
            <el-table-column prop="单据编号" :label="tt('打印单号')" min-width="126" />
            <el-table-column prop="批次号" :label="tt('批次号')" min-width="112" />
            <el-table-column prop="行数" :label="tt('行数')" width="60" align="center" />
            <el-table-column prop="数量合计" :label="tt('数量合计')" width="84" align="right" />
            <el-table-column prop="打印时间" :label="tt('打印时间')" width="146" />
            <el-table-column :label="tt('操作')" width="128" align="center">
              <template #default="{ row }">
                <el-button link type="primary" :disabled="busy" @click="reprint(row)">{{ tt('重打') }}</el-button>
                <el-button link type="danger" :disabled="busy" @click="voidLabel(row)">{{ tt('作废') }}</el-button>
              </template>
            </el-table-column>
            <template #empty>{{ tt('所选的送货单还没打过材料码') }}</template>
          </el-table>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * SupplierDeliveryNotePrint — 历史送货单打印(2026-12-15)
 *
 * <p>入口(第二轮用户口径「做成一个按钮跳转的形式」):「供应商采购打印」工具栏的
 * 「历史送货单打印」按钮 router.push 进来;页面左上角「返回供应商采购打印」回**同一个面板**
 * (供应商与内部账号走同一个地址),不再占一条菜单。
 *
 * <p>整批打码(第二轮「合单后的一批单要可以一起打印材料码」):左栏可勾多张送货单 ——
 * 「合单送货单」一次落 N 张 MP 记录、共用同一个「合并批次」,点「本批 N 张」一键全选;
 * 右栏把所选单据的行合并成一张表(带送货单号列),一次填每箱数量、一次出整批标签。
 *
 * <p>口径(用户原话见文件头):
 *   · **每张送货单各自只许打一次**(服务端按 来源打印单号 判重,作废后可重来;整批一个事务);
 *   · 数量 = 送货单行上的送货数量(不让改),只填每箱数量;张数 = ⌊数量/每箱⌋ + 零头一张;
 *   · 批次号由服务端按物料现取(yyyyMMdd-NN,与生单/打码共用一个号池);
 *   · 供应商会话只能看到自己供应商的送货单(服务端按登录态编码收口)。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { listDeliveryNotes, getDeliveryNote, printDeliveryLabels } from '@/business/supplierDeliveryNoteApi'
import { cardsOfQty, deliveryLabelCards } from '@/business/materialCardSplit'
import { printProductCards } from '@/business/print-formats'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'

const router = useRouter()
const loading = ref(false)
const busy = ref(false)
const rows = ref([])
const total = ref(0)
const selection = ref([])
const notes = ref([])          // 所选送货单的详情(并行取):[{ docNo, head, lines, labels, canPrint }]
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

async function load() {
  loading.value = true
  try {
    const res = await listDeliveryNotes(filter)
    rows.value = res?.rows || []
    total.value = Number(res?.total || 0)
  } catch (e) {
    ElMessage.error(errMsg(e) || tt('送货单加载失败'))
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}
function search() {
  filter.pageNo = 1
  load()
}
function onPage(p) {
  filter.pageNo = p
  load()
}

/** 这张送货单是否已打过材料码(列表行上就有 labelDocs) */
function printed(row) {
  return Number(row?.labelDocs || 0) > 0
}
/** 同一合并批次在**本页**上的张数(只用于提示;真实全选按批次号逐行勾) */
function batchCount(batch) {
  if (!batch) return 0
  return rows.value.filter((r) => r.mergeBatch === batch).length
}
/** 一键选中某合并批次的全部送货单(已打过料码的置灰,选不上) */
function pickBatch(batch) {
  const table = tableRef.value
  if (!table) return
  for (const r of rows.value) {
    if (r.mergeBatch === batch && !printed(r)) table.toggleRowSelection(r, true)
  }
}

function onSelectChange(list) {
  selection.value = list || []
  refreshNotes()
}

/** 点行 = 只选这一行(方便"先看一张"),再按需补勾别的 */
function pick(row) {
  if (!row?.docNo || printed(row) || !tableRef.value) return
  for (const r of rows.value) tableRef.value.toggleRowSelection(r, r.docNo === row.docNo)
}

/** 选中变化 → 并行取每张单的明细(合单一般几张,并发请求足够) */
async function refreshNotes() {
  const picked = selection.value.slice()
  prodDate.value = ''
  Object.keys(boxOf).forEach((k) => delete boxOf[k])
  if (!picked.length) { notes.value = []; return }
  try {
    const list = await Promise.all(picked.map((r) => getDeliveryNote(r.docNo)))
    notes.value = list.map((d, i) => ({
      docNo: picked[i].docNo,
      head: d?.head || {},
      lines: d?.lines || [],
      labels: d?.labels || [],
      canPrint: !!d?.canPrint,
    }))
  } catch (e) {
    ElMessage.error(errMsg(e) || tt('送货单明细加载失败'))
    notes.value = []
  }
}

const pickedNotes = computed(() => notes.value)
const printableNotes = computed(() => notes.value.filter((n) => n.canPrint))
const pickedLines = computed(() => {
  const out = []
  for (const n of notes.value) {
    for (const l of n.lines) out.push({ ...l, 来源送货单号: n.docNo, __key: n.docNo + '|' + l.lineId })
  }
  return out
})
const pickedLabels = computed(() => {
  const out = []
  for (const n of notes.value) for (const l of n.labels || []) out.push({ ...l, 送货单号: n.docNo })
  return out
})
const pickedQtyTotal = computed(() => pickedLines.value.reduce((s, l) => s + Number(l['送货数量'] || 0), 0))
const mergeBatchOfPicked = computed(() => {
  const set = new Set(selection.value.map((r) => r.mergeBatch).filter(Boolean))
  return set.size === 1 ? [...set][0] : ''
})
function noteOf(docNo) {
  return notes.value.find((x) => x.docNo === docNo)
}
function linePrinted(row) {
  const n = noteOf(row['来源送货单号'])
  return !!(n && !n.canPrint)
}
function lineRowClass({ row }) {
  return linePrinted(row) ? 'sdn-line-printed' : ''
}
function cardsOfRow(row) {
  if (linePrinted(row)) return '—'
  const qty = Number(row['送货数量'] || 0)
  const box = Number(boxOf[row.__key] || 0)
  if (!(box > 0)) return '—'
  return cardsOfQty(qty, box).cards
}
const totalCards = computed(() => {
  let n = 0
  for (const l of pickedLines.value) {
    if (linePrinted(l)) continue
    const box = Number(boxOf[l.__key] || 0)
    if (!(box > 0)) continue
    n += cardsOfQty(Number(l['送货数量'] || 0), box).cards
  }
  return n
})

/** 打印材料码:所选单据里"还没打过"的整批一次提交(服务端整批一个事务、每张单各自只许一次) */
async function printLabels() {
  const todo = printableNotes.value
  if (!todo.length) return ElMessage.warning(tt('所选送货单都已打过材料码'))
  const todoDocs = new Set(todo.map((n) => n.docNo))
  const lines = []
  const missing = []
  for (const l of pickedLines.value) {
    if (!todoDocs.has(l['来源送货单号'])) continue
    const box = Number(boxOf[l.__key] || 0)
    if (!(box > 0)) { missing.push(`${l['来源送货单号']} ${tt('行号')} ${l['行号']}`); continue }
    lines.push({ 送货单号: l['来源送货单号'], 采购订单行id: l.lineId, 每箱数量: box })
  }
  if (missing.length) return ElMessage.warning(`${tt('请填写每箱数量（必填）')} —— ${missing.join('；')}`)
  const cards = totalCards.value
  if (!cards) return ElMessage.warning(tt('算出来的标签张数为 0，请核对每箱数量'))
  if (cards > 1000) return ElMessage.warning(tt('按每箱数量算出的标签张数过多，请核对每箱数量'))
  busy.value = true
  try {
    const res = await printDeliveryLabels({
      docNos: todo.map((n) => n.docNo),
      prodDate: prodDate.value || '',
      lines,
    })
    // 卡面:一张送货单时可带供应商名;多张时只印物料/批次/订单号(供应商由纸面表头体现)
    const single = todo.length === 1 ? todo[0] : null
    const head = {
      采购订单号: res?.['采购订单号'] || (single ? single.head.orderNo : ''),
      供应商: single ? (single.head.supplier || '') : '',
      生产日期: res?.['生产日期'] || '',
    }
    await printProductCards(deliveryLabelCards(res?.lines || [], head))
    const nos = [...new Set((res?.['批次号列表'] || []).filter(Boolean))]
    ElMessage.success(`${tt('已登记并打印')} ${(res?.['单据编号列表'] || []).join('、')}`
      + `（${tt('批次号')} ${nos.join('、')}${res?.['生产日期'] ? ` · ${tt('生产日期')} ${res['生产日期']}` : ''}）`)
    // 打完刷新:重新取所选单据(按钮置灰/记录出现)+ 列表(已打标记)
    await refreshNotes()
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
    const note = noteOf(row['送货单号'])
    const head = {
      采购订单号: res['采购订单号'] || (note ? note.head.orderNo : ''),
      供应商: note ? (note.head.supplier || '') : '',
      生产日期: res['生产日期'] || '',
    }
    await printProductCards(deliveryLabelCards(res.lines || [], head))
    ElMessage.success(`${tt('已重打（第 {n} 次）').replace('{n}', res['打印次数'] ?? '')} ${res['单据编号']}`)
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
    await refreshNotes()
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
.sdn-back { margin-right: 2px; }
.sdn-title { font-size: 16px; font-weight: 600; color: #1f2d3d; }
.sdn-sub { font-size: 12.5px; color: #8b9893; }
.sdn-filter { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: #46586e; }
.sdn-kw { width: 220px; }
.sdn-sep { color: #8b9893; }
.sdn-total { margin-left: auto; color: #6b7c8f; }
.sdn-body { display: grid; grid-template-columns: minmax(430px, 1fr) minmax(560px, 1.3fr); gap: 10px; align-items: start; }
.sdn-list { display: flex; flex-direction: column; gap: 6px; }
.sdn-no { font-weight: 600; color: #1e6fb8; }
.sdn-dash { color: #c0c4cc; }
.sdn-batch { padding: 0; }
.sdn-pager { align-self: flex-end; }
.sdn-detail { display: flex; flex-direction: column; gap: 8px; border-left: 1px solid #e3e9f0; padding-left: 10px; }
.sdn-docbar, .sdn-printbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: #46586e; }
.sdn-chip { background: #f2f6fa; border: 1px solid #e1e8f0; border-radius: 4px; padding: 2px 8px; }
.sdn-tip { font-size: 12.5px; color: #8a6d3b; background: #fdf6e3; border: 1px solid #f5e3b3; border-radius: 4px; padding: 3px 8px; }
.sdn-hint { color: #8b9893; }
.sdn-rec-title { font-size: 13px; font-weight: 600; color: #1f2d3d; margin-top: 2px; }
.sdn-page :deep(.el-table) { flex: none; }
.sdn-page :deep(.el-table__row) { cursor: pointer; }
.sdn-page :deep(.sdn-line-printed > td) { background: var(--el-fill-color-lighter, #f5f7fa); color: #a8abb2; }
</style>
