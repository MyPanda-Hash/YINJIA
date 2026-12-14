<template>
  <!--
    合单生单 →「选择送货单」弹窗(2026-12-15 用户口径):
      「图一点击红框 → 进入送货单选择(默认勾选过滤已生单)→ 选中带入,和合单选单操作后一样;
        带入时要带批次号、本次送货、赠品数量;没打材料码的给提醒、批次号与生产日期留空可手动补」
  -->
  <el-dialog v-model="open" :title="tt('选择送货单')" width="1080px" top="6vh" destroy-on-close
    class="dsp-dialog" @open="reload">
    <div class="dsp-filter">
      <span class="dsp-chip">{{ tt('来源单据') }}: {{ tt('送货单（无金额）') }}</span>
      <el-input v-model="keyword" size="small" style="width: 230px" clearable
        :placeholder="tt('关键字：送货单号/采购订单号')" @keyup.enter="reload" @clear="reload" />
      <el-input v-model="supplier" size="small" style="width: 180px" clearable
        :placeholder="tt('供应商')" @keyup.enter="reload" @clear="reload" />
      <el-date-picker v-model="dateFrom" size="small" type="date" value-format="YYYY-MM-DD"
        :placeholder="tt('开始日期')" style="width: 132px" />
      <el-date-picker v-model="dateTo" size="small" type="date" value-format="YYYY-MM-DD"
        :placeholder="tt('结束日期')" style="width: 132px" />
      <el-checkbox v-model="hideOrdered" size="small">{{ tt('过滤已生单') }}</el-checkbox>
      <el-checkbox v-model="hideUnlabeled" size="small">{{ tt('只看已打材料码') }}</el-checkbox>
      <el-button type="primary" size="small" :loading="loading" @click="reload">{{ tt('查询') }}</el-button>
      <span class="dsp-total">{{ tt('共') }} {{ total }} {{ tt('张送货单') }}</span>
    </div>

    <el-table :data="flatRows" border size="small" height="430" highlight-current-row
      :span-method="spanOf" @row-click="pick" @current-change="onCurrent">
      <el-table-column width="44" align="center">
        <template #default="{ row }">
          <el-radio v-if="row.__first" v-model="pickedDocNo" :value="row.docNo" @change="pick(row)">&nbsp;</el-radio>
        </template>
      </el-table-column>
      <el-table-column prop="docNo" :label="tt('送货单号')" min-width="140" />
      <el-table-column prop="orderNo" :label="tt('采购订单号')" min-width="136" show-overflow-tooltip />
      <el-table-column prop="supplier" :label="tt('供应商')" min-width="150" show-overflow-tooltip />
      <el-table-column prop="docDate" :label="tt('单据日期')" width="100" />
      <el-table-column prop="lineCount" :label="tt('行数')" width="56" align="center" />
      <el-table-column :label="tt('数量合计')" width="90" align="right">
        <template #default="{ row }">{{ num(row.totalQty) }}</template>
      </el-table-column>
      <el-table-column :label="tt('材料码')" width="80" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.labelDocs > 0" size="small" type="success">{{ tt('已打') }}</el-tag>
          <el-tag v-else size="small" type="info">{{ tt('未打') }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="行号" :label="tt('行号')" width="52" align="center" />
      <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="104" show-overflow-tooltip />
      <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="118" show-overflow-tooltip />
      <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="104" show-overflow-tooltip />
      <el-table-column prop="计量单位" :label="tt('单位')" width="50" align="center" />
      <el-table-column :label="tt('本次送货数量')" width="106" align="right">
        <template #default="{ row }">{{ num(row['送货数量']) }}</template>
      </el-table-column>
      <el-table-column :label="tt('赠品数量')" width="86" align="right">
        <template #default="{ row }">{{ num(row['赠品数量']) }}</template>
      </el-table-column>
      <el-table-column :label="tt('批次号')" width="112">
        <template #default="{ row }">{{ row['批次号'] || '—' }}</template>
      </el-table-column>
      <el-table-column :label="tt('生产日期')" width="104">
        <template #default="{ row }">{{ row['生产日期'] || '—' }}</template>
      </el-table-column>
      <el-table-column :label="tt('操作')" width="86" align="center">
        <template #default="{ row }">
          <el-button v-if="row.__first" link type="primary" @click.stop="take(row)">{{ tt('带入') }}</el-button>
        </template>
      </el-table-column>
      <template #empty>{{ tt('没有符合条件的送货单') }}</template>
    </el-table>

    <div class="dsp-pager">
      <el-pagination layout="prev, pager, next, total" :total="total" :page-size="size"
        :current-page="pageNo" small @current-change="onPage" />
    </div>

    <div class="dsp-foot">
      <span class="dsp-hint">{{ tt('默认只列还没生成送料暂收单、且已打材料码的送货单；一张单占一组行，组内一行一个物料') }}</span>
      <el-button @click="open = false">{{ tt('取消') }}</el-button>
      <el-button type="primary" :disabled="!current" @click="take(current)">{{ tt('带入到合单生单') }}</el-button>
    </div>
  </el-dialog>
</template>

<script setup>
/**
 * DeliverySourcePickDialog —— 合单生单:从**送货单**带入明细(2026-12-15)
 *
 * <p>取数走后端 `GET /px/puPrint/deliverySources`(只读):默认 `hideOrdered=true`(已生成过送料暂收单的
 * 整张不出现,勾掉才出现)、`hideUnlabeled=true`(只列打过材料码的)。
 * 行上带 `本次送货数量`、`赠品数量`、`批次号`、`生产日期`;没打材料码的行 `未打料码=true` 且
 * 批次号/生产日期为空 ⇒ 选中时提醒一次(用户口径「要给出提醒,并且批次号、生产日期留空,可以手动补」)。
 */
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'

const props = defineProps({ modelValue: Boolean })
const emit = defineEmits(['update:modelValue', 'picked'])
const open = computed({ get: () => props.modelValue, set: (v) => emit('update:modelValue', v) })

const rows = ref([])
const total = ref(0)
const size = ref(20)
const pageNo = ref(1)
const keyword = ref('')
const supplier = ref('')
const dateFrom = ref('')
const dateTo = ref('')
const hideOrdered = ref(true)
const hideUnlabeled = ref(true)
const loading = ref(false)
const current = ref(null)
const pickedDocNo = ref('')
/** 拍平成「一行 = 一个物料」,首行打 __first 供 spanOf 合并单据级列 */
const flatRows = computed(() => {
  const out = []
  for (const g of rows.value) {
    const ls = (g.lines && g.lines.length) ? g.lines : [{}]
    ls.forEach((l, i) => {
      out.push({
        ...g, ...l, docNo: g.docNo, orderNo: g.orderNo, supplier: g.supplier,
        docDate: g.docDate, lineCount: g.lineCount, totalQty: g.totalQty,
        labelDocs: g.labelDocs, __first: i === 0,
      })
    })
  }
  return out
})
/** 前 8 列(0..7)单据级纵向合并,其余一行一份 */
function spanOf({ row, columnIndex }) {
  if (columnIndex <= 7) {
    if (!row.__first) return [0, 0]
    const g = rows.value.find((x) => x.docNo === row.docNo)
    return [(g?.lines || []).length || 1, 1]
  }
  return [1, 1]
}
const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? String(Math.round(n * 10000) / 10000) : ''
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
    rows.value = res?.rows || []
    total.value = Number(res?.total || 0)
  } catch (e) {
    ElMessage.error(errMsg(e) || tt('送货单加载失败'))
  } finally {
    loading.value = false
  }
}
function onCurrent(row) {
  if (row) current.value = row
}
function pick(row) {
  current.value = row
  pickedDocNo.value = row?.docNo || ''
}
function take(row) {
  if (!row) return
  const lines = row.lines || []
  if (!lines.length) {
    ElMessage.warning(tt('这张送货单没有明细行'))
    return
  }
  const blank = lines.filter((l) => l['未打料码'])
  if (blank.length) {
    ElMessage.warning(tt('这张送货单还没打材料码：批次号/生产日期已留空，带入后请手动补'))
  }
  const orderNos = []
  const docOrder = String(row.orderNo || '').trim()
  for (const l of lines) {
    const no = String(l['采购订单号'] || docOrder || '').trim()
    if (no && !orderNos.includes(no)) orderNos.push(no)
  }
  if (!orderNos.length) {
    ElMessage.warning(tt('这些明细行没有关联采购订单，无法带入合单生单'))
    return
  }
  emit('picked', { doc: row, lines, orderNos })
  open.value = false
}
</script>

<style scoped>
.dsp-filter { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
.dsp-chip { font-size: 12px; color: #606266; background: #f5f7fa; border: 1px solid #ebeef5; border-radius: 4px; padding: 3px 8px; }
.dsp-total { margin-left: auto; font-size: 12px; color: #606266; }
.dsp-pager { display: flex; justify-content: flex-end; margin-top: 8px; }
.dsp-foot { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
.dsp-hint { font-size: 12px; color: #909399; margin-right: auto; }
</style>
