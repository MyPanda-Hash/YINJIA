<!-- ============================================================================
     MergedDeliveryNoteDialog.vue — 采购订单「合单送货单」打印弹窗(2026-12-07)
     ----------------------------------------------------------------------------
     用户口径:
       「采购订单的无金额打印(送货单)也需要有和合单生单一样的功能,也需要考虑赠品数量。
        (并且可选择单据要考虑上一条的时间过滤、已完成过滤、供应商过滤【供应商过滤是必须的,
        不能够打开,每个供应商只能看自己的】)」
     + 追问确认:
       · 合单形态 = 先在选单弹窗勾多张采购订单(MergePickDocsDialog, mode=delivery),
         确认后进本弹窗 → **一张合并送货单**(行上带来源订单号);
       · 赠品数量 = 打印前在弹窗里按行手工填,随纸打印(不填 = 0)。

     口径:
       · 只管「无金额」版式(送货单);有金额的采购订单仍走单张 PurchaseOrderPrintDialog;
       · 默认数量 = 每行「剩余可打」(订单数量×(1+超送比例)−已送+已退回−已打印,
         与单张送货单同一套额度),用户可改小;赠品数量与正常货共用同一行、单独一列;
       · **先落库再出纸**:服务端按单各落一份「无金额」打印记录(额度/重打/作废仍按单),
         返回合并后的落纸行;出纸失败 ⇒ 把刚落的记录逐张作废,避免"记录说打过、纸上什么都没有";
       · 只影响这张报表,不改动订单数据。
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
        <span class="mdn-chip">{{ tt('合单张数') }}：{{ (docs || []).length }}</span>
        <span class="mdn-chip">{{ tt('可打印行数') }}：{{ rows.length }}</span>
      </div>
      <div class="mdn-tip">
        {{ tt('勾选要打印的明细行，填写本次送货数量与赠品数量；只影响这张送货单，不改动订单数据') }}
        · {{ tt('赠品不计价，只并入数量') }}
      </div>
      <el-table ref="tableRef" :data="rows" row-key="__key" border size="small" height="470"
        :empty-text="tt('没有可打印的明细行')" @selection-change="onPicked">
        <el-table-column type="selection" width="42" />
        <el-table-column prop="来源订单号" :label="tt('订单编号')" min-width="120" show-overflow-tooltip />
        <el-table-column prop="行号" :label="tt('行号')" width="54" align="center" />
        <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="110" show-overflow-tooltip />
        <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="130" show-overflow-tooltip />
        <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="100" show-overflow-tooltip />
        <el-table-column prop="单位" :label="tt('单位')" width="56" align="center" />
        <el-table-column :label="tt('订单数量')" width="88" align="right">
          <template #default="{ row }">{{ qtyText(row['订单数量']) }}</template>
        </el-table-column>
        <el-table-column :label="tt('已送')" width="74" align="right">
          <template #default="{ row }">{{ qtyText(row['已送']) }}</template>
        </el-table-column>
        <el-table-column :label="tt('已打印')" width="78" align="right">
          <template #default="{ row }">{{ qtyText(row['已打印']) }}</template>
        </el-table-column>
        <el-table-column :label="tt('剩余可打')" width="92" align="right">
          <template #default="{ row }">{{ qtyText(row['剩余可打']) }}</template>
        </el-table-column>
        <el-table-column :label="tt('本次送货数量')" width="128">
          <template #default="{ row }">
            <el-input-number v-model="row['本次数量']" :min="0" :max="row['剩余可打'] ?? undefined"
              :precision="row['小数位数']" :controls="false" :disabled="!isPicked(row)"
              style="width: 108px" @change="() => onQtyChange(row)" />
          </template>
        </el-table-column>
        <el-table-column :label="tt('赠品数量')" width="110">
          <template #default="{ row }">
            <el-input-number v-model="row['赠品数量']" :min="0" :precision="row['小数位数']"
              :controls="false" :disabled="!isPicked(row)" style="width: 92px" />
          </template>
        </el-table-column>
        <el-table-column :label="tt('交期要求')" width="104">
          <template #default="{ row }">{{ row['预计到货日期'] || '' }}</template>
        </el-table-column>
      </el-table>
      <div class="mdn-foot">
        <span>
          {{ tt('已选') }} <b>{{ picked.length }}</b> / {{ rows.length }} {{ tt('行') }} ·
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
  </el-dialog>
</template>

<script setup>
/**
 * 合单送货单弹窗(2026-12-07)。
 *
 * <p>与单张 PurchaseOrderPrintDialog 的差别:输入是**多张采购订单**(选单弹窗传进来的单据快照),
 * 输出是**一张纸**;每个订单行仍按自己的「剩余可打」封顶(服务端 puPrintMerge 会再校验一遍)。
 *
 * <p>赠品数量是**手填**(用户 2026-12-07 拍板:打印前按行填,随纸打印),不填 = 0;
 * 赠品不计价,只并入数量合计。
 */
import { computed, nextTick, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
import { sumKeepScale } from '@core/panel/sumTotals'

const engine = usePanelRuntime()

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 选单弹窗返回的单据快照([{ 编号, 供应商, 供应商编码, detail: { items: [...] } }]) */
  docs: { type: Array, default: () => [] },
  supplier: { type: String, default: '' },
  supplierCode: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'printed'])

const loading = ref(false)
const busy = ref(false)
const tableRef = ref(null)
const rows = ref([])
const picked = ref([])
const pickedKeys = computed(() => new Set(picked.value.map((r) => r.__key)))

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
function today() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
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

async function onOpen() {
  await load()
}

async function load() {
  loading.value = true
  rows.value = []
  picked.value = []
  try {
    for (const doc of props.docs || []) {
      const orderNo = docNoOf(doc)
      if (!orderNo) continue
      // 额度:剩余可打(无金额版式);取不到就退回选单行上的「剩余数量」,不挡打印
      let quota = null
      try {
        quota = await engine.puPrintQuotas(orderNo, '无金额')
      } catch (e) {
        console.warn('[merged-delivery] 打印额度加载失败:', orderNo, e?.message || e)
      }
      const quotaById = new Map()
      for (const q of quota?.['lines'] || []) quotaById.set(String(q['采购订单行id']), q)
      for (const it of itemsOf(doc)) {
        if (!it || it['已完成']) continue
        const lineId = Number(it.id)
        if (!Number.isFinite(lineId) || lineId <= 0) continue
        const q = quotaById.get(String(lineId))
        const cap = q ? Number(q['剩余可打']) : Number(it['剩余数量'] ?? 0)
        if (!(cap > 0)) continue   // 无可打量(含本系统已送完且超送用尽)不上这张纸
        const nd = Number(q?.['小数位数'] ?? it['小数位数'] ?? 2)
        rows.value.push({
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
          剩余可打: cap,
          小数位数: Number.isFinite(nd) ? Math.max(0, Math.min(4, nd)) : 2,
          本次数量: cap,
          赠品数量: 0,
          预计到货日期: String(it['预计到货日期'] || it['交期要求'] || doc['交货日期'] || ''),
        })
      }
    }
    await nextTick()
    selectAll()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('加载可打印明细失败'))
  } finally {
    loading.value = false
  }
}

function syncPick(keys) {
  const set = new Set(keys)
  tableRef.value?.clearSelection()
  for (const r of rows.value) if (set.has(r.__key)) tableRef.value?.toggleRowSelection(r, true)
  picked.value = rows.value.filter((r) => set.has(r.__key))
}
function onPicked(list) {
  picked.value = list || []
}
function selectAll() {
  syncPick(rows.value.map((r) => r.__key))
}
function clearAll() {
  syncPick([])
}
function isPicked(row) {
  return pickedKeys.value.has(row.__key)
}
/** 数量改完:按行精度向下取整,再夹到「剩余可打」上限(与服务端同一方向) */
function onQtyChange(row) {
  const v = Number(row['本次数量'])
  if (!Number.isFinite(v)) return
  let f = floorTo(v, row['小数位数'])
  const cap = Number(row['剩余可打'])
  if (Number.isFinite(cap) && f > cap) f = cap
  if (f !== v) row['本次数量'] = f
}

const totalQty = computed(() => {
  const vals = []
  for (const r of rows.value) if (pickedKeys.value.has(r.__key)) vals.push(r['本次数量'])
  return sumKeepScale(vals) ?? 0
})
const totalGift = computed(() => {
  const vals = []
  for (const r of rows.value) if (pickedKeys.value.has(r.__key)) vals.push(r['赠品数量'])
  return sumKeepScale(vals) ?? 0
})

/**
 * 确定并打印 = **先落库、再出纸**(与单张送货单同一条链路):
 *   ① 服务端逐单校验额度、落「无金额」快照,返回合并后的落纸行;
 *   ② 用返回行出一张纸(纸面与记录同源);
 *   ③ 打印层没挂上 ⇒ 把刚落的各单记录作废,避免"有记录没纸"。
 */
async function confirm() {
  if (!picked.value.length) return ElMessage.warning(tt('请至少勾选一行明细'))
  const bad = picked.value.filter((r) => !(Number(r['本次数量']) > 0))
  if (bad.length) return ElMessage.warning(tt('本次送货数量必须大于 0（不打印的行请取消勾选）'))
  // 按订单分组(服务端要求同一供应商;这里只负责把勾选行按来源单归队)
  const byOrder = new Map()
  for (const r of picked.value) {
    const no = r['来源订单号']
    if (!byOrder.has(no)) byOrder.set(no, [])
    byOrder.get(no).push({
      采购订单行id: r['采购订单行id'],
      打印数量: Number(r['本次数量']),
      赠品数量: Number(r['赠品数量'] || 0),
    })
  }
  const orders = [...byOrder.entries()].map(([orderNo, lines]) => ({ orderNo, lines }))
  busy.value = true
  try {
    const res = await engine.puPrintMerge({ orders })
    const printRows = res?.['lines'] || []
    if (!printRows.length) throw new Error(tt('打印记录未返回落纸行'))
    const heads = res?.['单据编号s'] || []
    const doc = {
      单据编号: orders.map((o) => o.orderNo).join('、'),
      单据日期: today(),
      供应商: props.supplier || res?.['供应商'] || '',
      供应商编码: props.supplierCode || res?.['供应商编码'] || '',
    }
    let afterPrint = null
    let printDone = false
    const ok = await engine.printPuDeliveryNoteMerged(doc, printRows, {
      onDone: () => { printDone = true; if (afterPrint) afterPrint() },
    })
    if (!ok) {
      // 打印层没挂上:逐张作废刚落的记录(否则"记录说打过、纸上什么都没有")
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
.mdn-tip { font-size: 12.5px; color: #8a6d3b; background: #fdf6e3; border: 1px solid #f5e3b3; border-radius: 4px; padding: 3px 8px; }
.mdn-foot { display: flex; justify-content: flex-end; align-items: center; font-size: 12.5px; color: #46586e; }
.mdn-foot b { color: #1f6f4a; }
</style>
