<template>
  <div v-if="row.请领状态" class="pr-state">
    <div class="pr-info" aria-live="polite">
      <strong :class="tone">{{ tt(row.请领状态) }}</strong>
      <span v-if="row.整单总行数 > 0">
        {{ tt('整单领料完成 {n}/{total} 行').replace('{n}', row.整单已完成行数).replace('{total}', row.整单总行数) }}
      </span>
      <div v-if="row.请领待办" class="pr-todo">{{ tt(row.请领待办) }} {{ row.请领待办单号 }}</div>
      <div v-if="row.已停请 && row.请领确认人">
        {{ tt('结束请领') }} · {{ row.请领确认人 }} {{ row.请领确认时间 }}
      </div>
    </div>
    <el-button v-if="editable && requestChange(row)" plain :disabled="disabled"
      :type="requestStopped(row) ? 'primary' : 'default'" @click.stop="emit('change', row)">
      {{ requestStopped(row) ? tt('恢复请领') : tt('结束请领') }}
    </el-button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { requestChange, requestStopped } from './pickRequestState'

const props = defineProps({
  row: { type: Object, required: true },
  editable: Boolean,
  disabled: Boolean,
})
const emit = defineEmits(['change'])
const tone = computed(() => {
  if (props.row.请领状态 === '领料完成') return 'is-complete'
  if (props.row.请领状态 === '待仓库处理') return 'is-pending'
  return ''
})
</script>

<style scoped>
.pr-state {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px;
  margin-top: 8px; font-size: 12px; color: var(--el-text-color-secondary);
}
.pr-info { flex: 1 1 150px; line-height: 1.6; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.pr-info strong { margin-right: 8px; font-size: 13px; color: var(--el-text-color-primary); }
.pr-info .is-complete { color: var(--el-color-success-dark-2); }
.pr-info .is-pending, .pr-todo { color: var(--el-color-warning-dark-2); }
.pr-state :deep(.el-button) { min-height: 40px; margin-left: auto; }
</style>
