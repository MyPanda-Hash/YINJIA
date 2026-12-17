<!-- ============================================================================
     ShipNotePrintDialog.vue — 销售出库单「出货单」打印弹窗(2026-12-17)
     ----------------------------------------------------------------------------
     用户口径:
       「销售出库单打印有问题,是竖着打印的,设置打印机横向和纵向。也还是不行」

     根因:出货单模板会把 `@page{size:9.5in 5.5in;margin:8mm}` 写死在打印层里,
     浏览器据此强制一张 241×140 横向纸 —— 在打印机首选项里改「纵向/横向」
     根本不在同一层,所以怎么改都还是竖的/转了 90°。

     修法:与送货单/采购订单同一套「纸型 + 方向」控件(PrintPaperSelect),
     选择经 opts.paper 交给 printChannel,追加在模板 @page 之后(后写者胜):
       · 自动(跟随打印机) = size:auto ⇒ 打印机默认纸型与方向真正生效;
       · 241×140 联单 = 显式钉住横(241×140)/纵(140×241);
       · A4 = 显式钉住 A4 横/纵。
     选择按账号记在本机(localStorage: yj.print.paper.default),下次自动回填。

     注意:这里只打印「出货单」这一张对外联单;普通单的屏幕纸面「打印」仍走
     PanelxList 的面板打印通道。
     ============================================================================ -->
<template>
  <el-dialog
    :model-value="modelValue"
    :title="tt('出货单') + (docNo ? ' · ' + docNo : '')"
    width="560px"
    append-to-body
    destroy-on-close
    @update:model-value="(v) => emit('update:modelValue', v)"
    @open="onOpen"
  >
    <div class="snd">
      <div class="snd-meta">
        <span>{{ tt('客户') }}：{{ doc['客户'] || doc['客户名称'] || '—' }}</span>
        <span>{{ tt('出货日期') }}：{{ dateText }}</span>
        <span>{{ tt('明细行数') }}：{{ rowCount }}</span>
        <span>{{ tt('合计') }}：{{ total }}</span>
      </div>
      <div class="snd-paper">
        <PrintPaperSelect v-model="paper" />
      </div>
      <div class="snd-tip">
        {{ tt('选「自动」时按打印机的默认纸型与方向出纸；要固定联单纸请选「241×140 联单」，再选择横向或纵向（本机会记住）') }}
      </div>
    </div>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">{{ tt('取消') }}</el-button>
      <el-button type="primary" @click="doPrint">{{ tt('打印') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { tt } from '@/i18n'
import { loadPaperPref } from '@core/panel/printProfile'
import { shipNoteRows, shipNoteTotal, printShipNote } from '@/business/shipNote'
import PrintPaperSelect from './PrintPaperSelect.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 表头(中文键,getFormDescriptor 的 data) */
  doc: { type: Object, default: () => ({}) },
  /** 明细行(中文键) */
  lines: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue'])

const paper = ref('auto')
const docNo = computed(() => String(props.doc?.['单据编号'] || props.doc?.['编号'] || ''))
const rows = computed(() => shipNoteRows(props.lines || [], props.doc || {}))
const rowCount = computed(() => rows.value.length)
const total = computed(() => shipNoteTotal(rows.value))
const dateText = computed(() => {
  const v = props.doc?.['单据日期']
  return v === null || v === undefined || v === '' ? '—' : String(v).slice(0, 10).replace('T', ' ')
})

/** 每次开窗都回填本机上次选择的纸型/方向(可能刚在送货单/采购订单弹窗里改过) */
function onOpen() {
  paper.value = loadPaperPref()
}

function doPrint() {
  const ok = printShipNote(props.doc || {}, props.lines || [], { paper: paper.value })
  if (!ok) return
  emit('update:modelValue', false)
}
</script>

<style scoped>
.snd { display: flex; flex-direction: column; gap: 12px; }
.snd-meta { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 13px; color: #303133; }
.snd-paper { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.snd-tip { font-size: 12px; color: #909399; line-height: 1.5; }
</style>
