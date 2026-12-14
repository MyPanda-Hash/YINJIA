<template>
  <!--
    送货单分页(2026-12-15 用户口径):
      · 和「采购订单」分页一个形式:**明细行铺开**,单据级列纵向合并;
      · 不自带关键字/供应商/日期输入框,统一用顶部那 3 个检索;
      · 送货单自己的两个过滤:过滤已生单 / 只看已打材料码;
      · 勾选按**单据**(组首行一个勾),一次只能勾一张单。
  -->
  <div class="dst-wrap">
    <div class="dst-bar">
      <span class="dst-chip">{{ tt('来源单据') }}: {{ tt('送货单（无金额）') }}</span>
      <el-checkbox v-model="hideOrdered" size="small" @change="reload">{{ tt('过滤已生单') }}</el-checkbox>
      <el-checkbox v-model="hideUnlabeled" size="small" @change="reload">{{ tt('只看已打材料码') }}</el-checkbox>
      <span class="dst-total">{{ tt('共') }} {{ total }} {{ tt('张送货单') }}</span>
    </div>

    <el-table :data="flatRows" border size="small" height="420" table-layout="fixed"
      :span-method="spanOf" @row-click="pickRow">
      <el-table-column width="44" align="center">
        <template #default="{ row }">
          <el-checkbox v-if="row.__first" :model-value="pickedDocNo === row.docNo" @change="pickRow(row)" />
        </template>
      </el-table-column>
      <el-table-column prop="docNo" :label="tt('送货单号')" min-width="128" />
      <el-table-column prop="orderNo" :label="tt('采购订单号')" min-width="128" show-overflow-tooltip />
      <el-table-column prop="supplier" :label="tt('供应商')" min-width="150" show-overflow-tooltip />
      <el-table-column prop="docDate" :label="tt('单据日期')" width="100" />
      <el-table-column prop="lineCount" :label="tt('行数')" width="52" align="center" />
      <el-table-column :label="tt('数量合计')" width="92" align="right">
        <template #default="{ row }">{{ num(row.totalQty) }}</template>
      </el-table-column>
      <el-table-column :label="tt('材料码')" width="70" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.labelDocs > 0" size="small" type="success">{{ tt('已打') }}</el-tag>
          <el-tag v-else size="small" type="info">{{ tt('未打') }}</el-tag>
        </template>
      </el-table-column>
      <!-- 以下是明细级列:一行一个物料(和采购订单分页一样) -->
      <el-table-column prop="行号" :label="tt('行号')" width="48" align="center" />
      <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="100" show-overflow-tooltip />
      <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="112" show-overflow-tooltip />
      <el-table-column prop="计量单位" :label="tt('单位')" width="48" align="center" />
      <el-table-column :label="tt('本次送货数量')" width="104" align="right">
        <template #default="{ row }">{{ num(row['送货数量']) }}</template>
      </el-table-column>
      <el-table-column :label="tt('赠品数量')" width="82" align="right">
        <template #default="{ row }">{{ num(row['赠品数量']) }}</template>
      </el-table-column>
      <el-table-column :label="tt('批次号')" width="112">
        <template #default="{ row }">{{ row['批次号'] || '—' }}</template>
      </el-table-column>
      <el-table-column :label="tt('状态')" width="76" align="center">
        <template #default="{ row }">
          <span class="dst-st">{{ row.__first ? tt('可加入') : '' }}</span>
        </template>
      </el-table-column>
      <template #empty>{{ tt('没有符合条件的送货单') }}</template>
    </el-table>

    <div class="dst-pager">
      <el-pagination layout="prev, pager, next, total" :total="total" :page-size="size"
        :current-page="pageNo" small @current-change="onPage" />
      <span class="dst-hint">{{ tt('一张单占一组行，组内一行一个物料；一次只能勾选一张单') }}</span>
    </div>
  </div>
</template>

<script setup>
/**
 * DeliverySourceTable —— 「选择单据」弹窗的「送货单」分页(明细铺开 + 单据级列合并,
 * 与「采购订单」分页同一形式)。检索条件由父级通过 props 传;`querySeq` 变化即重查。
 */
import { computed, ref, watch } from 'vue'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'

const props = defineProps({
  keyword: { type: String, default: '' },
  supplier: { type: String, default: '' },
  dateFrom: { type: String, default: '' },
  dateTo: { type: String, default: '' },
  querySeq: { type: Number, default: 0 },
})

const rows = ref([])
const total = ref(0)
const size = ref(20)
const pageNo = ref(1)
const hideOrdered = ref(true)
const hideUnlabeled = ref(false)
const loading = ref(false)
const pickedDocNo = ref('')
const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? String(Math.round(n * 10000) / 10000) : ''
}

/** 拍平成「一行 = 一个物料」,组首行 __first(供合并 + 勾选) */
const flatRows = computed(() => {
  const out = []
  for (const g of rows.value) {
    const ls = (g.lines && g.lines.length) ? g.lines : [{}]
    ls.forEach((l, i) => {
      out.push({
        ...g, ...l,
        docNo: g.docNo,
        orderNo: l['采购订单号'] || g.orderNo,
        supplier: g.supplier,
        docDate: g.docDate,
        lineCount: g.lineCount,
        totalQty: g.totalQty,
        labelDocs: g.labelDocs,
        __first: i === 0,
      })
    })
  }
  return out
})
/** 前 8 列(勾选 + 送货单号..材料码)单据级纵向合并 */
function spanOf({ row, columnIndex }) {
  if (columnIndex <= 7) {
    if (!row.__first) return [0, 0]
    const g = rows.value.find((x) => x.docNo === row.docNo)
    return [(g && g.lines ? g.lines.length : 1) || 1, 1]
  }
  return [1, 1]
}
function pickRow(row) {
  if (row && row.docNo) pickedDocNo.value = row.docNo
}
async function reload() {
  pageNo.value = 1
  await load()
}
async function onPage(p) {
  pageNo.value = p
  await load()
}
async function load() {
  loading.value = true
  try {
    const res = await unwrapStrict(await request.get('/px/puPrint/deliverySources', {
      params: {
        keyword: props.keyword || '',
        supplier: props.supplier || '',
        dateFrom: props.dateFrom || '',
        dateTo: props.dateTo || '',
        hideOrdered: hideOrdered.value,
        hideUnlabeled: hideUnlabeled.value,
        pageNo: pageNo.value,
        pageSize: size.value,
      },
    }))
    rows.value = (res && res.rows) || []
    total.value = Number((res && res.total) || 0)
  } catch (e) {
    console.error('[送货单分页] 加载失败', errMsg(e))
  } finally {
    loading.value = false
  }
}
watch(() => props.querySeq, () => { reload() })
load()

/** 外层「加入合单」调用:返回勾选的那张单(连同明细),没勾选返回 null */
function take() {
  const g = rows.value.find((x) => x.docNo === pickedDocNo.value)
  if (!g) return null
  const lines = g.lines || []
  const orderNos = []
  const docOrder = String(g.orderNo || '').trim()
  for (const l of lines) {
    const no = String(l['采购订单号'] || docOrder || '').trim()
    if (no && orderNos.indexOf(no) < 0) orderNos.push(no)
  }
  return { doc: g, lines, orderNos, blankLabel: lines.some((l) => l['未打料码']) }
}
defineExpose({ take, reload, hasPicked: () => !!pickedDocNo.value })
</script>

<style scoped>
.dst-wrap { display: flex; flex-direction: column; gap: 6px; }
.dst-bar { display: flex; align-items: center; gap: 10px; }
.dst-chip { font-size: 12px; color: #606266; background: #f5f7fa; border: 1px solid #ebeef5; border-radius: 4px; padding: 3px 8px; }
.dst-total { margin-left: auto; font-size: 12px; color: #606266; }
.dst-pager { display: flex; align-items: center; justify-content: space-between; }
.dst-hint { font-size: 12px; color: #909399; }
.dst-st { color: #67c23a; font-size: 12px; }
</style>
