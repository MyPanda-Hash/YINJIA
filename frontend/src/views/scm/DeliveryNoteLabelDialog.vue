<template>
  <!--
    一张送货单的「打材料码」弹窗 —— 版式照合单生单的「送料暂收单」明细弹窗(2026-12-15 第四轮用户口径:
    「进入图一这个界面才可以填写每箱数量和打印批次号……默认给必填,生产日期也可以选填」;
    「下面可以单独列一行给已打印的做记录,或者补打(可以部分补打)」)。
    列表页只负责选单,真正填数、取值、出纸都在这里。
  -->
  <el-dialog v-model="open" :title="tt('打印材料码')" width="1180px" top="6vh" destroy-on-close
    class="sdl-dialog" @open="reset">
    <template v-if="note">
      <LabelPaperSelect v-model="paper" :disabled="busy" :on-test-print="printSample" />
      <!-- 单据头(一张送货单一组) -->
      <div class="sdl-head">
        <span class="sdl-doc">{{ note.docNo }}</span>
        <el-tag v-if="note.isMerged" size="small" type="warning">
          {{ tt('合并 N 张').replace('N', note.paperNos.length) }}
        </el-tag>
        <span class="sdl-meta">{{ note.supplier }}</span>
        <span class="sdl-meta">{{ tt('单据日期') }} {{ note.docDate }}</span>
        <span class="sdl-meta">{{ tt('行数') }} {{ note.lineCount }}</span>
        <span class="sdl-meta">{{ tt('数量合计') }} {{ fmt(note.totalQty) }}</span>
        <span class="sdl-meta">{{ tt('采购订单号') }} {{ note.orderNo || '—' }}</span>
      </div>
      <div class="sdl-tip">
        {{ tt('勾选要打码的明细行并填写每箱数量(必填);批次号与生产日期在上面统一填,改一处全部行都跟着变') }}
        <span class="sdl-tip-2">{{ tt('已打印的行需要先作废那张打印单才能再打(支持只补打其中几行)') }}</span>
      </div>
      <!-- 批次号 / 生产日期:整张单统一一个,不按行(2026-12-15 用户口径「可以统一修改的」) -->
      <div class="sdl-unify">
        <span class="sdl-unify-item">
          <label>{{ tt('批次号') }}<i>*</i></label>
          <el-input v-model="batchNo" size="small" style="width: 168px" placeholder="yyyyMMdd-NN" />
        </span>
        <span class="sdl-unify-item">
          <label>{{ tt('生产日期') }}</label>
          <el-date-picker v-model="prodDate" type="date" value-format="YYYY-MM-DD"
            :placeholder="tt('选择日期')" size="small" style="width: 160px" />
        </span>
        <span class="sdl-unify-hint">{{ tt('批次号按物料自动取号,整张单统一一个;改了所有行都按这个号打') }}</span>
      </div>

      <el-table :data="rows" border size="small" max-height="330" class="sdl-table"
        @selection-change="onPick">
        <el-table-column type="selection" width="40" :selectable="selectable" />
        <el-table-column prop="行号" :label="tt('行号')" width="52" align="center" />
        <el-table-column :label="tt('批次号')" width="126">
          <template #default="{ row }">{{ row.已打印 ? (row['已打印批次号'] || batchNo || '—') : (batchNo || '—') }}</template>
        </el-table-column>
        <el-table-column prop="物料编码" :label="tt('物料编码')" min-width="104" show-overflow-tooltip />
        <el-table-column prop="物料名称" :label="tt('物料名称')" min-width="112" show-overflow-tooltip />
        <el-table-column prop="规格型号" :label="tt('规格型号')" min-width="96" show-overflow-tooltip />
        <el-table-column prop="单位" :label="tt('单位')" width="46" align="center" />
        <el-table-column :label="tt('送货数量')" width="84" align="right">
          <template #default="{ row }">{{ fmt(row['送货数量']) }}</template>
        </el-table-column>
        <el-table-column :label="tt('已打印')" width="80" align="right">
          <template #default="{ row }">{{ row.已打印 ? fmt(row.已打印数量) : '—' }}</template>
        </el-table-column>
        <!-- 2026-12-22:占用数量 / 已完成状态(与送货单/材料码弹窗对齐;已完成明细只可查看不可打印) -->
        <el-table-column :label="tt('占用数量')" width="84" align="right">
          <template #default="{ row }">
            <span :class="{ 'sdl-occ': occupiedQtyOf(row) > 0 }" :title="occupiedTip(row, tt)">
              {{ occupiedQtyText(row) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column :label="tt('状态')" width="86" align="center">
          <template #default="{ row }">
            <el-tag v-if="row.已打印" size="small" type="success">{{ tt('已打印') }}</el-tag>
            <el-tag v-else-if="pendingOf(row).occupied" size="small" type="warning" :title="occupiedTip(row, tt)">
              {{ tt('全部占用') }}
            </el-tag>
            <el-tag v-else-if="pendingOf(row).done" size="small" type="info">{{ tt('已完成') }}</el-tag>
            <el-tag v-else size="small" type="info">{{ tt('可加入') }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="tt('每箱数量')" width="110">
          <template #default="{ row }">
            <el-input-number v-model="row.__box" :min="0" :max="Number(row['送货数量'] || 0)"
              :controls="false" :disabled="row.已打印" size="small" style="width: 96px" />
          </template>
        </el-table-column>
        <el-table-column :label="tt('张数')" width="56" align="center">
          <template #default="{ row }">{{ cardsOf(row) }}</template>
        </el-table-column>

      </el-table>

      <div class="sdl-foot">
        <span class="sdl-sum">
          {{ tt('已选') }} {{ picked.length }} {{ tt('行') }} ·
          {{ tt('合计张数') }} <b>{{ totalCards }}</b>
        </span>
        <el-button :disabled="busy" @click="open = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="busy" :disabled="!picked.length" @click="doPrint">
          {{ tt('打印材料码') }}
        </el-button>
      </div>

      <!-- 已打印的记录:单独一行块,带重打/作废(作废后可只补打其中几行) -->
      <div class="sdl-rec">
        <div class="sdl-rec-title">
          {{ tt('这张送货单的材料码打印记录') }}
          <span class="sdl-rec-sub">{{ note.docNo }} · {{ tt('共 N 张打印单').replace('N', note.labelDocs || 0) }}</span>
        </div>
        <el-table :data="note.labels || []" border size="small" max-height="170" empty-text="">
          <el-table-column prop="单据编号" :label="tt('打印单号')" min-width="128" />
          <el-table-column prop="批次号" :label="tt('批次号')" width="128" />
          <el-table-column prop="行数" :label="tt('行数')" width="52" align="center" />
          <el-table-column :label="tt('数量合计')" width="84" align="right">
            <template #default="{ row }">{{ fmt(row['数量合计']) }}</template>
          </el-table-column>
          <el-table-column prop="打印时间" :label="tt('打印时间')" width="146" />
          <el-table-column prop="打印人" :label="tt('打印人')" width="86" />
          <el-table-column prop="打印次数" :label="tt('打印次数')" width="76" align="center" />
          <el-table-column :label="tt('操作')" width="104" align="center">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="busy" @click="reprint(row)">{{ tt('重打') }}</el-button>
              <el-button link type="danger" :disabled="busy" @click="voidLabel(row)">{{ tt('作废') }}</el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
/**
 * DeliveryNoteLabelDialog —— 一张送货单打材料码(2026-12-15 第四轮)
 *
 * <p>用户口径:「进入图一这个界面才可以填写每箱数量和打印批次号(已经修改取号方式了)默认给必填,
 * 生产日期也可以选填」;「下面可以单独列一行给已打印的做记录,或者补打(可以部分补打)」。
 *
 * <p>批次号由后端按 **(物料编码, 日期)** 预取(与生单共用号池),这里默认填好且必填、可改;
 * 每箱数量必填;生产日期可选。已打印的行默认不勾(勾不动),要补打先作废那张打印单。
 */
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { printDeliveryLabels } from '@/business/supplierDeliveryNoteApi'
import LabelPaperSelect from '@core/views/LabelPaperSelect.vue'
import { useMaterialLabelPrint } from '@core/ui/useMaterialLabelPrint'
import { cardsOfQty, deliveryLabelCards } from '@/business/materialCardSplit'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import { pendingOf, occupiedQtyOf, occupiedQtyText, occupiedTip } from '@core/selection/orderPending'

const props = defineProps({ modelValue: Boolean, note: { type: Object, default: null } })
const emit = defineEmits(['update:modelValue', 'printed'])
const open = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
})
const rows = ref([])
const picked = ref([])
const { paper, busy, printProductCards, printSample } = useMaterialLabelPrint('material:delivery-history')
const prodDate = ref('')
/** 整张单统一的批次号(默认取后端按物料预取的那个号,可改) */
const batchNo = ref('')
const fmt = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? String(Math.round(n * 10000) / 10000) : ''
}
/** 2026-12-22:已完成/被生单占用满的行只可查看,不能勾选打印;已打印的行也要先作废才能再打 */
const rowBlocked = (row) => pendingOf(row).done || !!row.占用满
const selectable = (row) => !row.已打印 && !rowBlocked(row)
function reset() {
  prodDate.value = ''
  batchNo.value = String(props.note?.lines?.[0]?.['批次号'] || '')
  picked.value = []
  rows.value = (props.note?.lines || []).map((l) => ({
    ...l,
    __box: 0,
  }))
}
function onPick(list) {
  picked.value = list
}
function cardsOf(row) {
  const box = Number(row.__box || 0)
  if (!(box > 0)) return '—'
  return cardsOfQty(Number(row['送货数量'] || 0), box).cards
}
const totalCards = computed(() =>
  picked.value.reduce((n, r) => n + (Number(cardsOf(r)) || 0), 0))

// 必须以登记返回的批号、实际数量出纸。合并送货单按来源匹配订单，补打沿用原记录。
// 补打份数(2026-12-22):每份都按原每箱数量摊卡，尾箱(不足每箱)仍单独一张。
async function printResult(result, copies = 1) {
  const lines = result.lines.map(line => {
    const source = rows.value.find(r => r.送货单号 === line.来源送货单号 && r.lineId === line.采购订单行id)
    return { ...line, 采购订单号: source?.采购订单号 || result.采购订单号 }
  })
  const base = deliveryLabelCards(lines, { ...result, 供应商: props.note.supplier })
  if (base.length * copies > 1000) {
    ElMessage.warning(tt('按每箱数量算出的标签张数过多（{n} 张），请核对每箱数量').replace('{n}', String(base.length * copies)))
    return false
  }
  const cards = Array.from({ length: copies }, () => base).flat()
  return printProductCards(cards)
}

async function doPrint() {
  if (!picked.value.length) return
  if (picked.value.some(rowBlocked)) {
    ElMessage.warning(tt('已完成或被占用的明细不能打印（可查看）'))
    return
  }
  if (totalCards.value > 1000) {
    ElMessage.warning(tt('按每箱数量算出的标签张数过多（{n} 张），请核对每箱数量').replace('{n}', String(totalCards.value)))
    return
  }
  if (!String(batchNo.value || '').trim()) {
    ElMessage.warning(tt('请填写批次号(必填)'))
    return
  }
  for (const r of picked.value) {
    if (!(Number(r.__box) > 0)) {
      ElMessage.warning(tt('请填写每箱数量(必填)') + `:${r['物料编码']}`)
      return
    }
  }
  busy.value = true
  try {
    const res = await printDeliveryLabels({
      docNos: props.note.paperNos,
      prodDate: prodDate.value || '',
      lines: picked.value.map((r) => ({
        送货单号: r['送货单号'] || props.note.docNo,
        采购订单行id: r.lineId,
        每箱数量: Number(r.__box),
        批次号: String(batchNo.value).trim(),
      })),
    })
    await printResult(res)
    const no = res?.['单据编号'] || ''
    ElMessage.success(tt('已生成材料码打印单') + (no ? ` ${no}` : ''))
    emit('printed')
    open.value = false
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    busy.value = false
  }
}

async function reprint(row) {
  const no = row['单据编号']
  let copies = 1
  try {
    const { value } = await ElMessageBox.prompt(
      tt('请输入要补打的份数（1~50）'),
      `${tt('重打/补打')} · ${no || ''}`,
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
    const result = await unwrapStrict(await request.post('/px/puLabel/reprint', { docNo: no, copies }))
    if (await printResult(result, copies)) ElMessage.success(tt('已安排重打') + ' ' + no)
    emit('printed')
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    busy.value = false
  }
}

async function voidLabel(row) {
  const no = row['单据编号']
  try {
    await ElMessageBox.confirm(
      tt('作废后这张打印单的标签全部失效,可以重新打(支持只补打其中几行)') + `\n${no}`,
      tt('作废材料码打印单'), { type: 'warning' })
  } catch { return }
  busy.value = true
  try {
    await unwrapStrict(await request.post('/px/puLabel/void', { docNo: no }))
    ElMessage.success(tt('已作废') + ' ' + no)
    emit('printed')
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.sdl-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 6px; }
.sdl-doc { font-weight: 700; font-size: 14px; }
.sdl-meta { color: #606266; font-size: 12px; }
.sdl-tip { font-size: 12px; color: #606266; margin-bottom: 8px; }
.sdl-tip-2 { color: #e6a23c; margin-left: 6px; }
.sdl-table { width: 100%; }
.sdl-unify { display: flex; align-items: center; gap: 18px; margin: 0 0 10px; padding: 8px 10px; background: #f6f8fa; border: 1px solid #ebeef5; border-radius: 4px; }
.sdl-unify-item { display: flex; align-items: center; gap: 6px; font-size: 13px; color: #303133; }
.sdl-unify-item i { color: #f56c6c; font-style: normal; margin-left: 2px; }
.sdl-unify-hint { font-size: 12px; color: #909399; }
.sdl-foot { display: flex; align-items: center; gap: 14px; margin-top: 10px; }
.sdl-sum { font-size: 13px; color: #303133; }
/* 2026-12-22:占用数量 >0 描红 */
.sdl-occ { color: #c45656; font-weight: 600; }
.sdl-prod { display: flex; align-items: center; gap: 6px; font-size: 13px; color: #606266; margin-left: auto; }
.sdl-rec { margin-top: 14px; }
.sdl-rec-title { font-size: 13px; font-weight: 600; color: #303133; margin-bottom: 6px; }
.sdl-rec-sub { font-weight: 400; color: #909399; margin-left: 8px; font-size: 12px; }
</style>
