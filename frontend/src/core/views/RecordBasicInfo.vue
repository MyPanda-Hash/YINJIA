<template>
  <div class="record-basics">
    <div v-if="editable" class="rs-sample-ctl no-print">
      <span class="rs-sample-label">{{ tt('样品列') }}</span>
      <button type="button" class="rs-sample-btn" :disabled="count <= MIN_SAMPLES" :title="tt('减少样品列(清空该列数据)')" @click="resize(-1)">－</button>
      <span class="rs-sample-num">{{ count }}</span>
      <button type="button" class="rs-sample-btn" :disabled="count >= MAX_SAMPLES" :title="tt('增加样品列')" @click="resize(1)">＋</button>
    </div>
    <table class="rs-t">
      <colgroup><col style="width:170px" /><col v-for="n in count" :key="n" /></colgroup>
      <tbody>
        <tr><td :colspan="count + 1" class="rs-sectionbar">{{ tt('1.基本信息') }}</td></tr>
        <tr v-for="row in rows" :key="row.key" :class="{ 'rs-row-mid': row.key === '样品配方' }">
          <td class="rs-td rs-label">{{ tt(row.label) }}</td>
          <td v-for="n in (row.sample ? count : 1)" :key="n" :colspan="row.sample ? 1 : count" class="rs-td">
            <el-input v-if="editable" v-model="head[row.sample ? row.key + n : row.key]" type="textarea"
              :autosize="{ minRows: row.sample ? 3 : 1 }" size="small" :maxlength="n <= 2 && row.firstTwo ? row.firstTwo : row.max" class="rs-t-in"
              :aria-label="tt(row.label) + (row.sample ? ' ' + n : '')" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head[row.sample ? row.key + n : row.key] ?? '' }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { MIN_SAMPLES, MAX_SAMPLES, sampleCountOf, recordBasicRows, resizeRecordSamples } from '@core/sheet/recordBasics.js'

const props = defineProps({
  panelCode: { type: String, required: true },
  head: { type: Object, required: true },
  editable: Boolean,
})
const emit = defineEmits(['dirty'])
const count = computed(() => sampleCountOf(props.head))
const rows = computed(() => recordBasicRows(props.panelCode))

async function resize(delta) {
  const { head, panelCode } = props
  if (delta < 0) {
    try {
      await ElMessageBox.confirm(tt('减少样品列将清空该列已填数据，确定减少吗？'), tt('减少样品列'),
        { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') })
    } catch { return }
  }
  if (props.editable && head === props.head && panelCode === props.panelCode && resizeRecordSamples(panelCode, head, delta)) emit('dirty')
}
</script>

<style scoped>
.rs-t { width: 100%; border-collapse: collapse; table-layout: fixed; }
.rs-t :deep(.el-textarea__inner) {
  font-size: 13.5px; line-height: 1.6; box-shadow: none !important; border: none;
  background: transparent; padding: 0; overflow-wrap: anywhere;
}
.rs-td, .rs-sectionbar { border: 1px solid #7f7f7f; vertical-align: middle; color: #333; }
.rs-td { padding: 4px 8px; background: #fff; }
.rs-label { background: #d9d9d9; text-align: center; font-weight: 500; }
.rs-txt { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; }
.rs-sectionbar { background: #ECEAE3; font-size: 14px; font-weight: 700; padding: 5px 10px; text-align: center; }
.rs-row-mid { height: 130px; } /* 原表的最小高度，表格行按内容自然撑开 */
.rs-sample-ctl { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-bottom: 6px; user-select: none; }
.rs-sample-label { font-size: 12.5px; color: #1c4f8a; }
.rs-sample-btn {
  width: 22px; height: 22px; padding: 0; line-height: 20px; text-align: center; border: 1px solid #8fb4e0;
  border-radius: 3px; color: #0d5bd3; background: #f4f9ff; cursor: pointer; font-size: 14px;
}
.rs-sample-btn:hover { background: #e8f2ff; }
.rs-sample-btn:disabled { color: #b6c2d0; border-color: #d4dde6; background: #f7fafc; cursor: not-allowed; }
.rs-sample-num { min-width: 18px; text-align: center; font-size: 13px; color: #333; font-weight: 600; }
@media print { .rs-sample-ctl { display: none !important; } }
</style>
