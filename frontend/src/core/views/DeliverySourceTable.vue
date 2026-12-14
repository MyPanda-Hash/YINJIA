<template>
  <!-- 「送货单」内嵌分页(2026-12-15):筛选 + 明细列表 + 单选一张单;「加入合单」由外层统一按钮触发 -->
  <div class="dst-wrap">
    <div class="dst-filter">
      <span class="dst-chip">{{ tt('来源单据') }}: {{ tt('送货单（无金额）') }}</span>
      <el-input v-model="keyword" size="small" style="width: 200px" clearable
        :placeholder="tt('关键字：送货单号/采购订单号')" @keyup.enter="reload" @clear="reload" />
      <el-input v-model="supplier" size="small" style="width: 150px" clearable
        :placeholder="tt('供应商')" @keyup.enter="reload" @clear="reload" />
      <el-date-picker v-model="dateFrom" size="small" type="date" value-format="YYYY-MM-DD"
        :placeholder="tt('开始日期')" style="width: 126px" />
      <el-date-picker v-model="dateTo" size="small" type="date" value-format="YYYY-MM-DD"
        :placeholder="tt('结束日期')" style="width: 126px" />
      <el-checkbox v-model="hideOrdered" size="small">{{ tt('过滤已生单') }}</el-checkbox>
      <el-checkbox v-model="hideUnlabeled" size="small">{{ tt('只看已打材料码') }}</el-checkbox>
      <el-button type="primary" size="small" :loading="loading" @click="reload">{{ tt('查询') }}</el-button>
      <span class="dst-total">{{ tt('共') }} {{ total }} {{ tt('张送货单') }}</span>
    </div>

    <el-table :data="flatRows" border size="small" height="400" table-layout="fixed" @row-click="pick">
      <el-table-column width="40" align="center">
        <template #default="{ row }">
          <el-checkbox v-if="row.__first" :model-value="pickedDocNo === row.docNo" @change="pickDoc(row)" />
        </template>
      </el-table-column>
      <el-table-column prop="docNo" :label="tt('送货单号')" min-width="116" />
      <el-table-column prop="orderNo" :label="tt('采购订单号')" min-width="116" show-overflow-tooltip />
      <el-table-column prop="supplier" :label="tt('供应商')" min-width="108" show-overflow-tooltip />
      <el-table-column prop="docDate" :label="tt('单据日期')" width="90" />
      <el-table-column prop="lineCount" :label="tt('行数')" width="48" align="center" />
      <el-table-column :label="tt('数量合计')" width="82" align="right">
        <template #default="{ row }">{{ num(row.totalQty) }}</template>
      </el-table-column>
      <el-table-column :label="tt('材料码')" width="66" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.labelDocs > 0" size="small" type="success">{{ tt('已打') }}</el-tag>
          <el-tag v-else size="small" type="info">{{ tt('未打') }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="行号" :label="tt('行号')" width="44" align="center" />
      <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="94" show-overflow-tooltip />
      <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="100" show-overflow-tooltip />
      <el-table-column prop="计量单位" :label="tt('单位')" width="44" align="center" />
      <el-table-column :label="tt('本次送货数量')" width="92" align="right">
        <template #default="{ row }">{{ num(row['送货数量']) }}</template>
      </el-table-column>
      <el-table-column :label="tt('赠品数量')" width="74" align="right">
        <template #default="{ row }">{{ num(row['赠品数量']) }}</template>
      </el-table-column>
      <el-table-column :label="tt('批次号')" width="102">
        <template #default="{ row }">{{ row['批次号'] || '—' }}</template>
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
 * DeliverySourceTable —— 「选择单据」弹窗里的「送货单」分页(2026-12-15 用户口径:
 * 「选送货单不要弹窗,和合单生单选择单据页面一样的一个分页;统一用加入合单这个入口到生单界面」)
 */
import { computed, ref } from 'vue'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'

const emit = defineEmits(['picked'])
const rows = ref([])
const total = ref(0)
const size = ref(20)
const pageNo = ref(1)
const keyword = ref('')
const supplier = ref('')
const dateFrom = ref('')
const dateTo = ref('')
const hideOrdered = ref(true)
const hideUnlabeled = ref(false)
const loading = ref(false)
const pickedDocNo = ref('')
const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? String(Math.round(n * 10000) / 10000) : ''
}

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
function pick(row) {
  if (row && row.docNo) pickedDocNo.value = row.docNo
}
function pickDoc(row) {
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
        keyword: keyword.value, supplier: supplier.value,
        dateFrom: dateFrom.value, dateTo: dateTo.value,
        hideOrdered: hideOrdered.value, hideUnlabeled: hideUnlabeled.value,
        pageNo: pageNo.value, pageSize: size.value,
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
.dst-filter { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dst-chip { font-size: 12px; color: #606266; background: #f5f7fa; border: 1px solid #ebeef5; border-radius: 4px; padding: 3px 8px; }
.dst-total { margin-left: auto; font-size: 12px; color: #606266; }
.dst-pager { display: flex; align-items: center; justify-content: space-between; }
.dst-hint { font-size: 12px; color: #909399; }
</style>