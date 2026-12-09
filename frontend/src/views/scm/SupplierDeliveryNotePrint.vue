<!-- ============================================================================
     SupplierDeliveryNotePrint.vue — 采购管理 · 供应商门户 · 历史送货单打印(2026-12-15)
     ----------------------------------------------------------------------------
     用户口径:
       「供应商打印的时候,对应有个历史送货单打印。进入这个页面可以根据对应的送货单查找历史的
        送货单,然后选择对应送货单,进去可以打印对应的材料码,然后也有记录。并且这个历史送货单
        页面可以加一个勾选已打印材料码的过滤。」
     + 追问口径:「只能打印一次,填写每箱数量后就能打印出来,并且可以正常作废。
        在打印材料码那里也有占位记录」/「勾上 = 只看还没打过材料码的」

     数据:送货单 = 「打印订单无金额 / 合单送货单」落下的报表打印记录(MP-…);
     左边查单、右边打码。打码落 bd_pu_label(来源打印单号 = 送货单号)⇒ 在「打印材料码」弹窗的
     占位记录里也看得见、照样占订单行余量;一张送货单只许打一次,作废后可重来。
     ============================================================================ -->
<template>
  <div class="sdn-page">
    <div class="sdn-head">
      <div class="sdn-head-main">
        <span class="sdn-title">{{ tt('历史送货单打印') }}</span>
        <span class="sdn-sub">{{ tt('按送货单查历史、进去给这张送货单打材料码（一张送货单只打一次，可作废后重打）') }}</span>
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
      <!-- 左:送货单清单 -->
      <div class="sdn-list">
        <el-table :data="rows" border size="small" height="calc(100vh - 300px)" @row-click="pick">
          <el-table-column prop="docNo" :label="tt('送货单号')" min-width="128">
            <template #default="{ row }">
              <span class="sdn-no">{{ row.docNo }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="orderNo" :label="tt('采购订单号')" min-width="124" show-overflow-tooltip />
          <el-table-column prop="supplier" :label="tt('供应商')" min-width="120" show-overflow-tooltip />
          <el-table-column prop="docDate" :label="tt('单据日期')" width="96" />
          <el-table-column prop="totalQty" :label="tt('数量合计')" width="80" align="right" />
          <el-table-column :label="tt('材料码')" width="88" align="center">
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

      <!-- 右:选中送货单 → 打材料码 + 记录 -->
      <div class="sdn-detail">
        <el-empty v-if="!doc" :description="tt('左侧选一张送货单')" />
        <template v-else>
          <div class="sdn-docbar">
            <span class="sdn-chip">{{ tt('送货单号') }}：<b>{{ doc.docNo }}</b></span>
            <span class="sdn-chip">{{ tt('采购订单号') }}：{{ doc.orderNo || '—' }}</span>
            <span class="sdn-chip">{{ tt('供应商') }}：{{ doc.supplier || doc.supplierCode || '—' }}</span>
            <span class="sdn-chip">{{ tt('单据日期') }}：{{ doc.docDate || '—' }}</span>
            <span class="sdn-chip">{{ tt('数量合计') }}：{{ fmtQty(doc.totalQty) }}</span>
          </div>

          <div class="sdn-tip">{{ tt('数量 = 这张送货单上的送货数量；每箱数量必填，标签张数 = 数量 ÷ 每箱数量（零头单独一张）。') }}</div>

          <el-table :data="lines" border size="small" max-height="260">
            <el-table-column prop="行号" :label="tt('行号')" width="56" align="center" />
            <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="110" show-overflow-tooltip />
            <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="130" show-overflow-tooltip />
            <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="100" show-overflow-tooltip />
            <el-table-column prop="单位" :label="tt('单位')" width="56" align="center" />
            <el-table-column :label="tt('送货数量')" width="88" align="right">
              <template #default="{ row }">{{ fmtQty(row['送货数量']) }}</template>
            </el-table-column>
            <el-table-column :label="tt('每箱数量')" width="120">
              <template #default="{ row }">
                <el-input-number v-model="boxOf[row.lineId]" :min="0" :max="Number(row['送货数量'] || 0)"
                  :controls="false" :disabled="!canPrint" style="width: 100px" />
              </template>
            </el-table-column>
            <el-table-column :label="tt('张数')" width="64" align="center">
              <template #default="{ row }">{{ canPrint ? cardsOfRow(row) : '—' }}</template>
            </el-table-column>
            <el-table-column prop="备注" :label="tt('备注')" min-width="100" show-overflow-tooltip />
            <template #empty>{{ tt('这张送货单没有明细行') }}</template>
          </el-table>

          <div class="sdn-printbar">
            <span class="sdn-chip">{{ tt('生产日期') }}：</span>
            <el-date-picker v-model="prodDate" type="date" size="small" value-format="YYYY-MM-DD"
              :placeholder="tt('可不填')" clearable style="width: 150px" :disabled="!canPrint" />
            <span class="sdn-chip">{{ tt('合计张数') }}：<b>{{ totalCards }}</b></span>
            <el-button type="primary" size="small" :loading="busy" :disabled="!canPrint || !lines.length"
              @click="printLabels">{{ canPrint ? tt('打印材料码') : tt('已打过材料码') }}</el-button>
            <span class="sdn-hint">{{ canPrint ? tt('打过就不能重复打；打错了在下面作废后可重来') : tt('本单材料码已打印，作废下面那张打印单后可重打') }}</span>
          </div>

          <div class="sdn-rec-title">{{ tt('本单已打印材料码') }}</div>
          <el-table :data="labels" border size="small" max-height="200">
            <el-table-column prop="单据编号" :label="tt('打印单号')" min-width="130" />
            <el-table-column prop="批次号" :label="tt('批次号')" min-width="120" />
            <el-table-column prop="行数" :label="tt('行数')" width="64" align="center" />
            <el-table-column prop="数量合计" :label="tt('数量合计')" width="88" align="right" />
            <el-table-column prop="打印人" :label="tt('打印人')" width="90" />
            <el-table-column prop="打印时间" :label="tt('打印时间')" width="150" />
            <el-table-column :label="tt('操作')" width="130" align="center">
              <template #default="{ row }">
                <el-button link type="primary" :disabled="busy" @click="reprint(row)">{{ tt('重打') }}</el-button>
                <el-button link type="danger" :disabled="busy" @click="voidLabel(row)">{{ tt('作废') }}</el-button>
              </template>
            </el-table-column>
            <template #empty>{{ tt('这张送货单还没打过材料码') }}</template>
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
 * <p>流程:左栏查历史送货单(= 打印订单无金额 / 合单送货单 的 MP 记录)→ 选中 → 右栏按送货单行
 * 填每箱数量 → 打印材料码(落 bd_pu_label,来源打印单号 = 送货单号)→ 下方列本单已打的材料码,可重打/作废。
 *
 * <p>口径(用户原话见文件头):
 *   · **一张送货单只许打一次**(服务端判重,作废后可重来);
 *   · 数量 = 送货单行上的送货数量(不让改),只填每箱数量;张数 = ⌊数量/每箱⌋ + 零头一张;
 *   · 批次号由服务端按物料现取(yyyyMMdd-NN,与生单/打码共用一个号池);
 *   · 材料码记录在「打印材料码」弹窗那边也看得见(来源打印单号 = 送货单号);
 *   · 供应商会话只能看到自己供应商的送货单(服务端按登录态编码收口,前端传什么都不采信)。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { listDeliveryNotes, getDeliveryNote, printDeliveryLabels } from '@/business/supplierDeliveryNoteApi'
import { cardsOfQty, deliveryLabelCards } from '@/business/materialCardSplit'
import { printProductCards } from '@/business/print-formats'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import request from '@core/request'

const loading = ref(false)
const busy = ref(false)
const rows = ref([])
const total = ref(0)
const doc = ref(null)
const lines = ref([])
const labels = ref([])
const canPrint = ref(false)
const prodDate = ref('')
/** 行键 → 每箱数量 */
const boxOf = reactive({})

const filter = reactive({ keyword: '', start: '', end: '', onlyUnlabeled: false, pageNo: 1, pageSize: 20 })

const fmtQty = (v) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return ''
  return String(Math.round(n * 10000) / 10000)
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

/** 选中一张送货单:取头 + 行 + 已打材料码记录 */
async function pick(row) {
  if (!row?.docNo) return
  try {
    const res = await getDeliveryNote(row.docNo)
    doc.value = res?.head || {}
    lines.value = res?.lines || []
    labels.value = res?.labels || []
    canPrint.value = !!res?.canPrint
    prodDate.value = ''
    Object.keys(boxOf).forEach((k) => delete boxOf[k])
    // 每箱数量默认带最近一次填过的值?历史送货单是一次性的,这里留空让人明确填
  } catch (e) {
    ElMessage.error(errMsg(e) || tt('送货单明细加载失败'))
    doc.value = null
    lines.value = []
    labels.value = []
    canPrint.value = false
  }
}
/** 这一行要出几张卡 */
function cardsOfRow(row) {
  const qty = Number(row['送货数量'] || 0)
  const box = Number(boxOf[row.lineId] || 0)
  if (!(box > 0)) return '—'
  return cardsOfQty(qty, box).cards
}
const totalCards = computed(() => {
  let n = 0
  for (const l of lines.value) {
    const box = Number(boxOf[l.lineId] || 0)
    if (!(box > 0)) continue
    n += cardsOfQty(Number(l['送货数量'] || 0), box).cards
  }
  return n
})

/** 打印材料码(先落库再出纸;张数按每箱数量算) */
async function printLabels() {
  if (!doc.value?.docNo) return
  const missing = lines.value.filter((l) => !(Number(boxOf[l.lineId] || 0) > 0))
  if (missing.length) {
    return ElMessage.warning(`${tt('请填写每箱数量（必填）')} —— ${missing.map((l) => `${tt('行号')} ${l['行号']}`).join('；')}`)
  }
  const cards = totalCards.value
  if (!cards) return ElMessage.warning(tt('算出来的标签张数为 0，请核对每箱数量'))
  if (cards > 1000) return ElMessage.warning(tt('按每箱数量算出的标签张数过多，请核对每箱数量'))
  busy.value = true
  try {
    const res = await printDeliveryLabels({
      docNo: doc.value.docNo,
      prodDate: prodDate.value || '',
      lines: lines.value.map((l) => ({ 采购订单行id: l.lineId, 每箱数量: Number(boxOf[l.lineId]) })),
    })
    const head = { 采购订单号: res?.['采购订单号'] || doc.value.orderNo, 供应商: doc.value.supplier, 生产日期: res?.['生产日期'] || '' }
    await printProductCards(deliveryLabelCards(res?.lines || [], head))
    const nos = [...new Set((res?.['批次号列表'] || []).filter(Boolean))]
    ElMessage.success(`${tt('已登记并打印')} ${(res?.['单据编号列表'] || []).join('、')}`
      + `（${tt('批次号')} ${nos.join('、')}${res?.['生产日期'] ? ` · ${tt('生产日期')} ${res['生产日期']}` : ''}）`)
    // 打完立刻刷新这一单(按钮置灰 + 记录出现)
    await pick({ docNo: doc.value.docNo })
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
    const head = { 采购订单号: doc.value?.orderNo || res['采购订单号'], 供应商: doc.value?.supplier || '', 生产日期: res['生产日期'] || '' }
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
    await pick({ docNo: doc.value.docNo })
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
.sdn-filter { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: #46586e; }
.sdn-kw { width: 220px; }
.sdn-sep { color: #8b9893; }
.sdn-total { margin-left: auto; color: #6b7c8f; }
.sdn-body { display: grid; grid-template-columns: minmax(420px, 1fr) minmax(560px, 1.35fr); gap: 10px; align-items: start; }
.sdn-list { display: flex; flex-direction: column; gap: 6px; }
.sdn-no { font-weight: 600; color: #1e6fb8; }
.sdn-pager { align-self: flex-end; }
.sdn-detail { display: flex; flex-direction: column; gap: 8px; border-left: 1px solid #e3e9f0; padding-left: 10px; }
.sdn-docbar, .sdn-printbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; color: #46586e; }
.sdn-chip { background: #f2f6fa; border: 1px solid #e1e8f0; border-radius: 4px; padding: 2px 8px; }
.sdn-tip { font-size: 12.5px; color: #8a6d3b; background: #fdf6e3; border: 1px solid #f5e3b3; border-radius: 4px; padding: 3px 8px; }
.sdn-hint { color: #8b9893; }
.sdn-rec-title { font-size: 13px; font-weight: 600; color: #1f2d3d; margin-top: 2px; }
.sdn-page :deep(.el-table) { flex: none; }
.sdn-page :deep(.el-table__row) { cursor: pointer; }
</style>
