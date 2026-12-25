<template>
  <!-- 独立于当前明细的逐列合计。选中单条生产线时，工序统计已在表头展示。 -->
  <div v-if="showWorkshops || shortInfo.count" class="wb-notes">
    <template v-if="showWorkshops">
      <strong>{{ pickedLines.length ? tt('所选车间合计') : tt('全部车间') }}</strong>
      <span>{{ tt('本线排产数量') }} <b>{{ num(totals.plan) }}</b></span>
      <span>{{ tt('已报完工量') }} <b>{{ num(totals.done) }}</b></span>
      <span :title="tt('未完成数量按当前工序逐行计算，超报不抵扣其他行')">
        {{ tt('未完成数量') }} <b class="wb-remaining">{{ num(totals.remaining) }}</b>
      </span>
      <template v-if="pickedLines.length">
        <span class="wb-breakdown">{{ breakdown }}</span>
        <el-button size="small" link type="primary" @click="emit('clear')">{{ tt('清空选择') }}</el-button>
      </template>
    </template>
    <span v-if="shortInfo.count" class="wb-total-short" :title="shortTitle">
      {{ tt('历史未完成') }} {{ shortInfo.count }} {{ tt('处') }} ·
      {{ tt('原计划') }} {{ num(shortInfo.plan) }} − {{ tt('报工数') }} {{ num(shortInfo.actual) }}
      = {{ tt('欠产') }} {{ num(shortInfo.qty) }}
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { qtyText, historyShortfalls, shortfallTotals, historyNet } from '@/business/dayPlan'
import { workshopSummary, lineUndone } from '@/business/woBoardSummary'

const props = defineProps({ lines: Array, pickedLines: Array, currentLine: String, rows: Array, today: String })
const emit = defineEmits(['clear'])
const num = value => qtyText(value) || '0'
const showWorkshops = computed(() => props.pickedLines.length > 0 || !props.currentLine)
const totals = computed(() => workshopSummary(props.lines, props.pickedLines))
const breakdown = computed(() => totals.value.selected
  .map(line => `${line.生产线} ${num(lineUndone(line))}`).join(' · '))

// 历史欠产按净额展示，悬停时列出未达计划的日期和超报抵扣。
const activeRows = computed(() => props.rows.filter(r => r.结案 !== 'Y'))
const shortItems = computed(() => historyShortfalls(activeRows.value, props.today))
const shortInfo = computed(() => historyNet(activeRows.value, props.today))
/** 逐格欠产合计(只算没达计划的格子);与净欠产的差 = 某天超报的抵扣量 */
const shortCellSum = computed(() => shortfallTotals(shortItems.value))
const historyCredit = computed(() => Math.max(0, shortCellSum.value.qty - shortInfo.value.qty))
/** 汇总条悬停明细:先说清净欠产口径,再逐格列「工单号#行号 · 日期 · 原计划 X / 报工数 Y · 欠产 Z」,最多 15 行 */
const shortTitle = computed(() => {
  const MAX = 15
  const lines = [tt('历史欠产 = 今天以前全部日计划 − 报工（超报按抵扣，不虚增欠产）')]
  if (historyCredit.value > 0) lines.push(`${tt('超报抵扣')} ${qtyText(historyCredit.value)}`)
  lines.push(tt('明细（只列未达计划的格子）：'))
  for (const x of shortItems.value.slice(0, MAX)) {
    const no = x.row['加工单号'] ?? x.row['工单号'] ?? ''
    const ln = x.row['工单行号']
    lines.push(`${no}${ln != null && ln !== '' ? '#' + ln : ''} · ${x.date} · `
      + `${tt('原计划')} ${qtyText(x.plan)} / ${tt('报工数')} ${qtyText(x.actual) || '0'} · ${tt('欠产')} ${qtyText(x.short)}`)
  }
  const rest = shortItems.value.length - MAX
  if (rest > 0) lines.push(`… ${tt('共')} ${shortItems.value.length} ${tt('处')}`)
  return lines.join('\n')
})
</script>

<style scoped>
.wb-notes {
  flex: none;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 14px;
  padding: 5px 10px;
  font-size: 12px;
  color: #606266;
  font-variant-numeric: tabular-nums;
}
.wb-remaining { color: #1e6fb8; font-size: 15px; }
.wb-breakdown { overflow-wrap: anywhere; }
.wb-total-short { margin-left: auto; color: #c74242; font-weight: 600; cursor: help; }
</style>
