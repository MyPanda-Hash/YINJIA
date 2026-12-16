<!-- 生产工单和工单排产共用。每张表只挂一个提示，悬停时才计算当前日期格。 -->
<template>
  <el-tooltip v-if="target" virtual-triggering :virtual-ref="target.cell" :visible="true"
              placement="top" :enterable="false" :popper-style="{ pointerEvents: 'none' }">
    <template #content>
      <div class="day-plan-tip">
        <div v-if="amounts.length" class="amounts">
          <div v-for="item in amounts" :key="item.label" class="amount">
            {{ tt(item.label) }}
            <strong>{{ item.value }}</strong>
          </div>
        </div>
        <div v-if="view.short > 0" class="shortfall">
          {{ tt('欠产') }} {{ qtyText(view.short) }} · {{ tt('未完成量已并入后续日期重排') }}
        </div>
        <div v-if="target.row.人工指定?.[target.date] != null">
          {{ tt('人工指定') }}
          <span v-if="target.row.超分配 > 0"> · {{ tt('超分配') }} {{ qtyText(target.row.超分配) }}</span>
        </div>
        <div v-if="locked">{{ tt('该日期已有报工完成量，不能再修改') }}</div>
        <div v-else-if="editable">{{ tt('点击修改计划量，清空恢复自动排产') }}</div>
      </div>
    </template>
  </el-tooltip>
</template>

<script setup>
import { computed, onBeforeUnmount, onDeactivated, shallowRef } from 'vue'
import { tt } from '@/i18n'
import { dayCellAmounts, dayCellView, isDayPlanLocked, isPast, qtyText } from '@/business/dayPlan'

const props = defineProps({ today: String, editable: Boolean })
const target = shallowRef(null)
const view = computed(() => {
  const { row, date } = target.value
  return dayCellView(row.日计划?.[date], row.日报工?.[date], row.原计划?.[date], isPast(date, props.today))
})
const amounts = computed(() => dayCellAmounts(view.value))
const locked = computed(() => {
  const { row, date } = target.value
  return isDayPlanLocked(date, props.today, row.日报工?.[date])
})

let timer
function hide() {
  clearTimeout(timer)
  target.value = null
}

function show(row, column, cell) {
  hide()
  const date = column.columnKey
  // 跳过普通列、区间外的斜杠和编辑中的输入框。日期用完整列键，避免筛选日期后错位。
  if (!date || !cell.querySelector('.dp-plan')) return
  timer = setTimeout(() => {
    if (!cell.isConnected) return
    target.value = { row, date, cell }
    if (!props.editable && !amounts.value.length) hide()
  }, 150)
}

onDeactivated(hide)
onBeforeUnmount(hide)
defineExpose({ show, hide })
</script>

<style scoped>
.day-plan-tip { max-width: 310px; text-align: center; line-height: 1.6; color: #e2e8f0; }
.amounts { display: flex; justify-content: center; margin: 3px 0 5px; color: #fff; }
.amount { padding: 0 12px; white-space: nowrap; }
.amount + .amount { border-left: 1px solid #ffffff45; }
.amount strong { display: block; font-size: 16px; font-variant-numeric: tabular-nums; }
.shortfall { color: #ffce9d; }
</style>
