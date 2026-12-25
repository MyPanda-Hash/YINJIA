<!-- ============================================================================
     MergedDeliveryNoteDialog.vue — 采购订单「合单送货单」打印弹窗(2026-12-07)
     ----------------------------------------------------------------------------
     用户口径:
       「采购订单的无金额打印(送货单)也需要有和合单生单一样的功能,也需要考虑赠品数量。
        (并且可选择单据要考虑上一条的时间过滤、已完成过滤、供应商过滤【供应商过滤是必须的,
        不能够打开,每个供应商只能看自己的】)」
     + 2026-12-07 追加:
       「赠品单独占一行」「打印不需要已完成这个状态,都是可以加入的」「打印也和合单生单一样,
        需要可以再加入订单」「单据分离也一样,和图三一样。也要可以叉掉单据」

     口径:
       · 选单与合单生单共用 MergePickDocsDialog(mode=delivery):不过滤已完成,可继续「选择单据」补单;
       · 页面按**订单分组**(图三同款):每张单一段表头 + 明细,单头/行首都有「叉」可删;
       · 赠品数量在弹窗里按行手填(**2026-12-22 保留**);**纸上把赠品拆成独立一行**(不再占「赠品数量」列);
       · 只管无金额版式(送货单);默认数量 = 每行「订单数量」,可改;**不允许超送,上限=订单数量**(已送/已退回/已打印滚动扣减,赠品不占上限);
       · 先落库再出纸(服务端逐单落无金额快照),出纸失败逐张作废。
      ============================================================================ -->
<template>
  <el-dialog
    :model-value="modelValue"
    :title="tt('合单送货单')"
    width="min(1460px, 96vw)"
    top="3vh"
    append-to-body
    destroy-on-close
    @update:model-value="(v) => emit('update:modelValue', v)"
    @open="onOpen"
  >
    <div v-loading="loading" class="mdn">
      <div class="mdn-bar">
        <span class="mdn-chip">{{ tt('供应商') }}：{{ supplier || '—' }}</span>
        <span class="mdn-chip">{{ tt('合单张数') }}：{{ docs.length }}</span>
        <span class="mdn-chip">{{ tt('明细行数') }}：{{ rowCount }}</span>
        <PrintPaperSelect v-model="paper" class="mdn-chip" />
        <el-button type="primary" size="small" :disabled="!supplier" @click="pickVisible = true">
          {{ tt('选择单据') }}
        </el-button>
        <span class="mdn-hint">{{ tt('选单加入：已加入的明细只补还没进来的行，不会重复') }}</span>
      </div>
      <DeliveryHeaderFields v-model="delivery" />
      <div class="mdn-tip">
        {{ tt('勾选要打印的明细行，填写本次送货数量与赠品数量；只影响这张送货单，不改动订单数据') }}
        · {{ tt('赠品不计价，只并入数量') }} · {{ tt('赠品在纸上单独占一行') }}
        · {{ tt('双击行添加备注（不使用订单行备注）') }}
        <template v-if="printLimited"> · {{ limitTip }}</template>
        <template v-else> · {{ tt('打印数量不设上限（已打印仅作参考）') }}</template>
      </div>

      <div v-for="doc in docs" :key="doc.sourceNo" class="mdn-doc">
        <div class="mdn-doc-head">
          <span class="mdn-doc-no">{{ doc.sourceNo }}</span>
          <el-tag v-if="doc.status" size="small" :type="doc.status === '已审核' ? 'success' : 'info'">{{ tt(doc.status) }}</el-tag>
          <span class="mdn-doc-sum">{{ docSummary(doc) }}</span>
          <span class="mdn-picked">{{ tt('已选') }} {{ pickedCount(doc) }} {{ tt('行') }}</span>
          <el-button link type="danger" size="small" @click="removeDoc(doc)">✕ {{ tt('删除本单') }}</el-button>
        </div>
        <el-table :data="doc.lines" row-key="__key" border size="small"
          :empty-text="tt('该单据没有可打印的明细行')" @row-dblclick="onRowDblclick">
          <el-table-column width="34" align="center">
            <template #header>
              <el-checkbox :model-value="docAll(doc)" :indeterminate="docSome(doc)"
                :disabled="!selectableLines(doc).length" :title="tt('全选本单的全部明细行')"
                @change="(v) => (v ? selectAllDoc(doc) : selectNoneDoc(doc))" />
            </template>
            <template #default="{ row }">
              <el-checkbox :model-value="isPicked(doc, row)" :disabled="!rowPickable(row)"
                @change="(v) => togglePick(doc, row, v)" />
            </template>
          </el-table-column>
          <el-table-column width="26" align="center">
            <template #default="{ row }">
              <span class="mdn-x" :title="tt('删除这一行')" @click.stop="removeLine(doc, row)">✕</span>
            </template>
          </el-table-column>
          <el-table-column prop="行号" :label="tt('行号')" width="54" align="center" />
          <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="110" show-overflow-tooltip />
          <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="130" show-overflow-tooltip />
          <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="100" show-overflow-tooltip />
          <el-table-column prop="单位" :label="tt('单位')" width="56" align="center" />
          <el-table-column :label="tt('订单数量')" width="88" align="right">
            <template #default="{ row }">{{ qtyText(row['订单数量']) }}</template>
          </el-table-column>
          <el-table-column :label="tt('已打印')" width="78" align="right">
            <template #default="{ row }">{{ qtyText(row['已打印']) }}</template>
          </el-table-column>
          <!-- 2026-12-22:合单送货单也显示占用数量/已完成,已完成/占用满的行不可勾选打印(可查看) -->
          <el-table-column :label="tt('占用数量')" width="82" align="right">
            <template #default="{ row }">
              <span :class="{ 'mdn-occ': occupiedQtyOf(row) > 0 }" :title="occupiedTip(row, tt)">
                {{ occupiedQtyText(row) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column :label="tt('状态')" width="88" align="center">
            <template #default="{ row }">
              <el-tag v-if="pendingOf(row).occupied" size="small" type="warning" :title="occupiedTip(row, tt)">
                {{ tt('全部占用') }}
              </el-tag>
              <el-tag v-else-if="pendingOf(row).done" size="small" type="info">{{ tt('已完成') }}</el-tag>
              <span v-else class="mdn-state">{{ tt('可加入') }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="tt('本次送货数量')" width="128">
            <template #default="{ row }">
              <el-input-number v-model="row['本次数量']" :min="0"
                :precision="row['小数位数']" :controls="false" :disabled="!isPicked(doc, row)"
                style="width: 108px" @change="() => onQtyChange(row)" />
            </template>
          </el-table-column>
          <el-table-column :label="tt('赠品数量')" width="110">
            <template #default="{ row }">
              <el-input-number v-model="row['赠品数量']" :min="0" :precision="row['小数位数']"
                :controls="false" :disabled="!isPicked(doc, row)" style="width: 92px" />
            </template>
          </el-table-column>
          <el-table-column :label="tt('备注')" min-width="160">
            <template #default="{ row }">
              <span class="mdn-remark" :class="{ 'mdn-remark-empty': !row['备注'] }"
                :title="tt('双击行添加备注')">{{ row['备注'] || tt('双击添加备注') }}</span>
            </template>
          </el-table-column>
          <!-- 交期要求列已删(2026-12-16 用户口径「供应商打印无金额送货单的时候不要交期要求那一行,
               有金额那一行保持不变」):本弹窗只出**无金额送货单**,纸面已无这一列,弹窗跟着收起。 -->
        </el-table>
      </div>

      <el-empty v-if="!docs.length && !loading" :description="tt('没有可打印的明细行')" />

      <div class="mdn-foot">
        <span>
          {{ tt('已选') }} <b>{{ pickedRows.length }}</b> / {{ rowCount }} {{ tt('行') }} ·
          {{ tt('数量合计') }}：<b>{{ qtyText(totalQty) }}</b> ·
          {{ tt('赠品合计') }}：<b>{{ qtyText(totalGift) }}</b>
        </span>
      </div>
    </div>
    <template #footer>
      <el-button @click="selectAll">{{ tt('全选') }}</el-button>
      <el-button @click="clearAll">{{ tt('清空') }}</el-button>
      <el-button type="primary" :loading="busy" @click="confirm">{{ tt('确定并打印') }}</el-button>
    </template>

    <!-- 继续加订单(2026-12-07 用户口径「打印也和合单生单一样,需要可以再加入订单」):
         与合单生单同一个选单窗;供应商锁死为本单供应商,已完成不过滤。 -->
    <MergePickDocsDialog
      v-model="pickVisible"
      mode="delivery"
      :source-panel="sourcePanel"
      :supplier="supplier"
      :supplier-locked="true"
      :supplier-label="supplier"
      :default-date-from="defaultDateFrom"
      :default-date-to="defaultDateTo"
      :added-nos="docs.map((d) => d.sourceNo)"
      :added-line-keys="allLineKeys"
      @confirm="onDocsPicked"
    />
  </el-dialog>
</template>

<script setup>
/**
 * 合单送货单弹窗(2026-12-07)。
 *
 * <p>与单张 PurchaseOrderPrintDialog 的差别:输入是**多张采购订单**(选单弹窗传进来的单据快照),
 * 输出是**一张纸**;2026-12-22 起不允许超送:打印数量按「订单数量 − 已送 + 已退回 − 已打印」封顶,
 * 赠品数量照旧手填、不占该上限。
 *
 * <p>赠品数量是**手填**(用户 2026-12-07 拍板:打印前按行填,随纸打印),不填 = 0;
 * 赠品不计价,只并入数量合计;纸上由 printPuDeliveryNoteMerged 拆成独立行。
 */
import { computed, nextTick, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
import { sumKeepScale } from '@core/panel/sumTotals'
import { loadPaperPref } from '@core/panel/printProfile'
import PrintPaperSelect from './PrintPaperSelect.vue'
import DeliveryHeaderFields from './DeliveryHeaderFields.vue'
import { newDeliveryHeader, printDocument } from '../panel/deliveryHeader.js'
import MergePickDocsDialog from './MergePickDocsDialog.vue'
// 2026-12-22:占用数量 / 已完成(与生单/材料码/单张送货单同一口径)
import { pendingOf, occupiedQtyOf, occupiedQtyText, occupiedTip } from '@core/selection/orderPending'

const engine = usePanelRuntime()

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 选单弹窗返回的单据快照([{ 编号, 供应商, 供应商编码, 单据状态, detail: { items: [...] } }]) */
  docs: { type: Array, default: () => [] },
  supplier: { type: String, default: '' },
  supplierCode: { type: String, default: '' },
  /** 来源面板(续选单据时仍按它取候选;通常 = 当前采购订单面板) */
  sourcePanel: { type: String, default: 'SUPPLIER_PU_ORDER' },
  /** 续选单据的默认日期范围(与左栏同一个值) */
  defaultDateFrom: { type: String, default: '' },
  defaultDateTo: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'printed'])

const loading = ref(false)
const busy = ref(false)
const pickVisible = ref(false)
const paper = ref('auto')
const delivery = ref(newDeliveryHeader())
/** 按订单分组:[{ sourceNo, status, header, lines: [...] }] */
const docs = ref([])
/** 勾选:{ 订单号: [行键] }(与合单生单同款存法,赋值即触发) */
const pickedByDoc = reactive({})

const qtyText = (v) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return ''
  return String(Math.round(n * 10000) / 10000)
}
/** 小数点补零会很难看:按行精度截断后去尾零(与单张弹窗同款) */
function floorTo(v, nd) {
  const p = Math.pow(10, Math.max(0, Math.min(4, nd || 0)))
  return Math.floor(Number(v || 0) * p + 1e-9) / p
}
function docNoOf(doc) {
  return String(doc?.['编号'] || doc?.['单据编号'] || doc?.['单号'] || '').trim()
}
function itemsOf(doc) {
  const detail = doc?.detail
  if (!detail || typeof detail !== 'object') return []
  const key = Object.keys(detail).find((k) => Array.isArray(detail[k]))
  return key ? detail[key] : []
}
function docSummary(doc) {
  const h = doc?.header || {}
  return [h['供应商'], h['单据日期'], h['交货日期']].filter(Boolean).join(' · ')
}
function pickedKeysOf(doc) {
  return pickedByDoc[doc.sourceNo] || []
}
function pickedCount(doc) { return pickedKeysOf(doc).length }
function isPicked(doc, row) { return pickedKeysOf(doc).includes(row.__key) }
/** 已完成(金蝶收满 或 被生单在途占用吃光)的行只能查看,不能勾选打印 */
function rowBlocked(row) { return pendingOf(row).done }
/** 该行能不能勾:未完成,且限额时还有剩余可打 */
function rowPickable(row) {
  if (!row || rowBlocked(row)) return false
  if (row['限额']) return Number(row['剩余可打'] || 0) > 0.000001
  return true
}
function selectableLines(doc) {
  return (doc?.lines || []).filter(rowPickable)
}
function docAll(doc) {
  const list = selectableLines(doc)
  return list.length > 0 && list.every((r) => isPicked(doc, r))
}
function docSome(doc) {
  const list = selectableLines(doc)
  const n = list.filter((r) => isPicked(doc, r)).length
  return n > 0 && n < list.length
}

const rowCount = computed(() => docs.value.reduce((n, d) => n + d.lines.length, 0))
const pickedRows = computed(() => docs.value.flatMap((d) => d.lines.filter((r) => isPicked(d, r))))
const allLineKeys = computed(() => docs.value.flatMap((d) => d.lines.map((r) => r.__key)))

const totalQty = computed(() => sumKeepScale(pickedRows.value.map((r) => r['本次数量'])) ?? 0)
const totalGift = computed(() => sumKeepScale(pickedRows.value.map((r) => r['赠品数量'])) ?? 0)

function syncPicks(doc, keys) {
  const allowed = new Set(selectableLines(doc).map((r) => r.__key))
  pickedByDoc[doc.sourceNo] = [...new Set(keys)].filter((k) => allowed.has(k))
}
function togglePick(doc, row, on) {
  if (!rowPickable(row)) return
  const cur = pickedKeysOf(doc).filter((k) => k !== row.__key)
  if (on) {
    cur.push(row.__key)
    if (!(Number(row['本次数量'] || 0) > 0)) row['本次数量'] = defaultQtyOf(row)
  }
  syncPicks(doc, cur)
}
function selectAllDoc(doc) {
  for (const r of selectableLines(doc)) {
    if (!(Number(r['本次数量'] || 0) > 0)) r['本次数量'] = defaultQtyOf(r)
  }
  syncPicks(doc, selectableLines(doc).map((r) => r.__key))
}
function selectNoneDoc(doc) { syncPicks(doc, []) }
function selectAll() { for (const d of docs.value) selectAllDoc(d) }
function clearAll() {
  for (const d of docs.value) syncPicks(d, [])
  for (const d of docs.value) for (const r of d.lines) r['本次数量'] = 0
}
/** 该行默认数量:不限额版式 = 订单数量;送货单限额 = min(订单数量, 剩余可打) */
function defaultQtyOf(row) {
  if (rowBlocked(row)) return 0
  const orderQty = Number(row?.['订单数量'] || 0)
  if (!row?.['限额']) return orderQty
  const cap = Number(row?.['剩余可打'] || 0)
  return Math.min(orderQty, Number.isFinite(cap) ? cap : 0)
}
/** 打印限额状态(2026-12-15):后端 /puPrint/quotas 的 限额;送货单(无金额)对所有账号限额(2026-12-22 起不允许超送,上限=订单数量) */
const printLimited = computed(() => docs.value.some((d) => d.limit === true))
const limitTip = computed(() => `${tt('送货单打印数量不能超过订单数量（不超送，赠品数量照常填写）')}；${tt('已完成或被占用的明细不能打印（可查看）')}`)
/** 数量改完:按行精度向下取整;限额时再夹到剩余可打 */
function onQtyChange(row) {
  const v = Number(row['本次数量'])
  if (!Number.isFinite(v)) return
  if (rowBlocked(row)) { row['本次数量'] = 0; return }
  let f = floorTo(v, row['小数位数'])
  if (row['限额']) {
    const cap = Number(row['剩余可打'] || 0)
    if (Number.isFinite(cap) && f > cap) f = cap
  }
  if (f !== v) row['本次数量'] = f
}

/** 双击行添加备注(2026-12-07 用户口径「可以双击行添加备注，不要引用行备注」) */
async function onRowDblclick(row, column, event) {
  const t = event?.target
  if (t && typeof t.closest === 'function' && t.closest('input,button,textarea,.el-input,.el-checkbox,.el-select')) return
  try {
    const { value } = await ElMessageBox.prompt(tt('备注会印在送货单该行'), tt('添加备注'), {
      inputValue: row['备注'] || '',
      confirmButtonText: tt('确定'),
      cancelButtonText: tt('取消'),
      inputPlaceholder: tt('可选，最多 200 字'),
      inputValidator: (v) => String(v || '').length <= 200 || tt('最多 200 字'),
    })
    row['备注'] = String(value || '').trim()
  } catch { /* 取消 */ }
}

async function onOpen() {
  delivery.value = newDeliveryHeader()
  paper.value = loadPaperPref() // 沿用普通打印已保存的本机纸型，未设置时跟随打印机
  await load()
}

/** 取某张订单的打印额度(行 id → 额度行 + 是否限额);取不到就退化成空表,不挡打印 */
async function quotaInfoOf(orderNo) {
  try {
    const quota = await engine.puPrintQuotas(orderNo, '无金额')
    const byId = new Map()
    for (const q of quota?.['lines'] || []) byId.set(String(q['采购订单行id']), q)
    return {
      byId,
      limit: !!quota?.['限额'],
      ratio: Number(quota?.['超送比例'] ?? 0),
    }
  } catch (e) {
    console.warn('[merged-delivery] 打印额度加载失败:', orderNo, e?.message || e)
    return { byId: new Map(), limit: false, ratio: 0 }
  }
}

/**
 * 一张订单的打印行。
 * 【2026-12-07 用户口径「整单完成才需要过滤；行明细的已完成不需要显示，也不做行过滤」】
 * 行全部列出;默认数量 = 订单数量。`剩余可打` 只作参考,不再卡打印数量。
 * 2026-12-22:送货单(限额=true,所有账号)不允许超送,默认数量 = min(订单数量, 剩余可打),并按剩余可打封顶。
 */
function linesOf(raw, info) {
  const orderNo = docNoOf(raw)
  const quotaById = info.byId
  const out = []
  for (const it of itemsOf(raw)) {
    if (!it) continue
    const lineId = Number(it.id)
    if (!Number.isFinite(lineId) || lineId <= 0) continue
    const q = quotaById.get(String(lineId))
    const cap = q
      ? Number(q['剩余可打'])
      : Number(it['可送上限'] ?? it['剩余数量'] ?? 0)
    const nd = Number(q?.['小数位数'] ?? it['小数位数'] ?? 2)
    const row = {
      __key: `${orderNo}#${lineId}`,
      来源订单号: orderNo,
      采购订单行id: lineId,
      行号: (() => {
        const v = it['行号']
        const n = Number(v)
        return Number.isFinite(n) ? String(Math.round(n)) : String(v ?? '')
      })(),
      物料编码: String(it['物料编码'] || ''),
      物料名称: String(it['物料名称'] || ''),
      规格型号: String(it['规格型号'] || ''),
      单位: String(it['单位'] || it['计量单位'] || ''),
      订单数量: Number(it['数量'] ?? 0),
      已送: q ? Number(q['已送数量'] ?? 0) : Number(it['已生单数量'] ?? 0),
      已打印: q ? Number(q['已打印数量'] ?? 0) : 0,
      剩余可打: Math.max(0, cap),
      限额: !!info.limit,
      小数位数: Number.isFinite(nd) ? Math.max(0, Math.min(4, nd)) : 2,
      // 2026-12-22:与单张送货单/材料码同口径的占用与已完成标记
      金蝶未入库数量: q ? q['金蝶未入库数量'] : it['金蝶未入库数量'],
      在途占用数量: q ? q['在途占用数量'] : it['在途占用数量'],
      占用单据: q ? q['占用单据'] : it['占用单据'],
      占用单数: q ? q['占用单数'] : it['占用单数'],
      可用数量: q ? q['可用数量'] : it['可用数量'],
      占用满: q ? Boolean(q['占用满']) : Boolean(it['占用满']),
      已完成: q ? Boolean(q['已完成']) : Boolean(it['已完成']),
      本次数量: Number(it['数量'] ?? 0),
      赠品数量: 0,
      备注: '',
    }
    if (info.limit || rowBlocked(row)) row['本次数量'] = defaultQtyOf(row)
    out.push(row)
  }
  return out
}

async function buildDoc(raw) {
  const orderNo = docNoOf(raw)
  const info = await quotaInfoOf(orderNo)
  return {
    sourceNo: orderNo,
    status: String(raw['单据状态'] || raw['状态'] || '已审核'),
    header: raw,
    limit: info.limit,
    ratio: info.ratio,
    lines: linesOf(raw, info),
  }
}

/** 加入一张单:新单整段纳入;已有单只补"页面上还没有"的行(删掉的行可再补回来) */
async function appendRaw(raw) {
  const orderNo = docNoOf(raw)
  if (!orderNo) return 0
  const exist = docs.value.find((d) => d.sourceNo === orderNo)
  if (!exist) {
    const doc = await buildDoc(raw)
    docs.value.push(doc)
    syncPicks(doc, selectableLines(doc).map((r) => r.__key))
    return doc.lines.length
  }
  const info = await quotaInfoOf(orderNo)
  // 续选同一张单时以最新额度为准(可能上次取完额度后又打印过)
  exist.limit = info.limit
  exist.ratio = info.ratio
  const have = new Set(exist.lines.map((r) => r.__key))
  const add = linesOf(raw, info).filter((r) => !have.has(r.__key))
  for (const r of add) {
    exist.lines.push(r)
    if (rowPickable(r)) pickedByDoc[orderNo] = [...(pickedByDoc[orderNo] || []), r.__key]
  }
  return add.length
}

async function load() {
  loading.value = true
  docs.value = []
  for (const k of Object.keys(pickedByDoc)) delete pickedByDoc[k]
  try {
    for (const raw of props.docs || []) await appendRaw(raw)
    await nextTick()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('加载可打印明细失败'))
  } finally {
    loading.value = false
  }
}

/** 续选单据:把新勾的订单补进来(已加入的只补没有的行,不重置已填的数量/赠品) */
async function onDocsPicked({ rows } = {}) {
  const list = Array.isArray(rows) ? rows : []
  if (!list.length) return
  loading.value = true
  try {
    let added = 0
    let docsAdded = 0
    for (const raw of list) {
      const before = docs.value.length
      added += await appendRaw(raw)
      if (docs.value.length > before) docsAdded++
    }
    if (!added) ElMessage.info(tt('所选单据没有可打印的明细行（或已全部在页面中）'))
    else ElMessage.success(`${tt('已加入')} ${docsAdded} ${tt('张单据')} · ${tt('新增明细')} ${added} ${tt('行')}`)
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('选单明细加载失败'))
  } finally {
    loading.value = false
  }
}

function removeDoc(doc) {
  const i = docs.value.findIndex((d) => d.sourceNo === doc.sourceNo)
  if (i < 0) return
  delete pickedByDoc[doc.sourceNo]
  docs.value.splice(i, 1)
}
function removeLine(doc, row) {
  const i = doc.lines.findIndex((r) => r.__key === row.__key)
  if (i < 0) return
  doc.lines.splice(i, 1)
  syncPicks(doc, pickedKeysOf(doc).filter((k) => k !== row.__key))
  if (!doc.lines.length) removeDoc(doc)
}

/**
 * 确定并打印 = **先落库、再出纸**(与单张送货单同一条链路):
 *   ① 服务端逐单校验额度、落「无金额」快照,返回合并后的落纸行;
 *   ② 用返回行出一张纸(纸面与记录同源;赠品由纸面拆成独立行);
 *   ③ 打印层没挂上 ⇒ 把刚落的各单记录作废,避免"有记录没纸"。
 */
async function confirm() {
  if (!pickedRows.value.length) return ElMessage.warning(tt('请至少勾选一行明细'))
  // 2026-12-22:已完成/被占用满的明细不可打印(可查看;前端已禁选,这里兜一层)
  const blocked = pickedRows.value.find(rowBlocked)
  if (blocked) {
    return ElMessage.warning(`${tt('已完成或被占用的明细不能打印（可查看）')} · ${tt('行号')} ${blocked['行号']}`)
  }
  const bad = pickedRows.value.filter((r) => !(Number(r['本次数量']) > 0))
  if (bad.length) return ElMessage.warning(tt('本次送货数量必须大于 0（不打印的行请取消勾选）'))
  // 2026-12-22:送货单不允许超送,上限 = 订单数量(按 剩余可打 滚动扣减)
  const over = pickedRows.value.filter(
    (r) => r['限额'] && Number(r['本次数量']) > Number(r['剩余可打']) + 1e-6)
  if (over.length) return ElMessage.warning(`${tt('本次数量超出该行可打印余量')} · ${tt('行号')} ${over[0]['行号']}`)
  const byOrder = new Map()
  for (const r of pickedRows.value) {
    const no = r['来源订单号']
    if (!byOrder.has(no)) byOrder.set(no, [])
    byOrder.get(no).push({
      采购订单行id: r['采购订单行id'],
      打印数量: Number(r['本次数量']),
      赠品数量: Number(r['赠品数量'] || 0),
      备注: r['备注'] || '',
    })
  }
  const orders = [...byOrder.entries()].map(([orderNo, lines]) => ({ orderNo, lines }))
  busy.value = true
  try {
    const res = await engine.puPrintMerge({ orders, ...delivery.value })
    // 纸面备注用本次双击填的，**不引用订单行备注**；按 来源订单号#采购订单行id 对齐
    const remarkByKey = new Map(pickedRows.value.map((r) => [`${r['来源订单号']}#${r['采购订单行id']}`, r['备注'] || '']))
    const printRows = (res?.['lines'] || []).map((l) => {
      const k = `${l['来源订单号']}#${l['采购订单行id']}`
      return { ...l, 备注: remarkByKey.has(k) ? remarkByKey.get(k) : '' }
    })
    if (!printRows.length) throw new Error(tt('打印记录未返回落纸行'))
    const heads = res?.['单据编号s'] || []
    const doc = {
      单据编号: orders.map((o) => o.orderNo).join('、'),
      供应商: props.supplier || res?.['供应商'] || '',
      供应商编码: props.supplierCode || res?.['供应商编码'] || '',
    }
    let afterPrint = null
    let printDone = false
    const ok = await engine.printPuDeliveryNoteMerged(printDocument(doc, res), printRows, {
      paper: paper.value,
      onDone: () => { printDone = true; if (afterPrint) afterPrint() },
    })
    if (!ok) {
      for (const no of heads) {
        try { await engine.puPrintVoid(no) } catch { /* 撤销失败不改主流程提示 */ }
      }
      ElMessage.error(tt('打印失败'))
      return
    }
    ElMessage.success(`${tt('已登记合单送货单打印')} ${heads.join(' / ')}`)
    emit('printed', { heads, count: orders.length })
    afterPrint = () => { emit('update:modelValue', false) }
    if (printDone || !document.getElementById('yj-print-host')) afterPrint()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('打印登记失败'))
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.mdn { display: flex; flex-direction: column; gap: 8px; }
.mdn :deep(.el-table) { flex: none; }
.mdn-bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; font-size: 12.5px; color: #46586e; }
.mdn-chip { background: #f2f6fa; border: 1px solid #e1e8f0; border-radius: 4px; padding: 2px 8px; }
.mdn-hint { color: #8b9893; }
.mdn-tip { font-size: 12.5px; color: #8a6d3b; background: #fdf6e3; border: 1px solid #f5e3b3; border-radius: 4px; padding: 3px 8px; }
.mdn-warn { font-size: 12.5px; color: #b43a3a; background: #fdf0f0; border: 1px solid #f2c9c9; border-radius: 4px; padding: 3px 8px; }
/* 2026-12-22:占用数量 >0 描红 */
.mdn-occ { color: #c45656; font-weight: 600; }
.mdn-state { color: #6b7c8f; }
.mdn-remark { display: block; min-height: 18px; color: #46586e; cursor: text; }
.mdn-remark-empty { color: #a8b3bf; font-style: italic; }
.mdn-doc { border: 1px solid #dfe7ef; border-radius: 4px; overflow: hidden; }
.mdn-doc-head { display: flex; align-items: center; gap: 10px; padding: 5px 8px; background: #f4f8fb; border-bottom: 1px solid #dfe7ef; font-size: 12.5px; color: #46586e; }
.mdn-doc-no { font-weight: 600; color: #1f2d3d; }
.mdn-doc-sum { color: #6b7c8f; }
.mdn-picked { margin-left: auto; color: #46586e; }
.mdn-x { cursor: pointer; color: #c45656; font-weight: 600; }
.mdn-x:hover { color: #e34d4d; }
.mdn-foot { display: flex; justify-content: flex-end; align-items: center; font-size: 12.5px; color: #46586e; }
.mdn-foot b { color: #1f6f4a; }
</style>
