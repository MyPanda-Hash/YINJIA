<!-- 报告头、表格和表尾共用。只有显式指定格式的格子才使用这些控件。 -->
<template>
  <span v-if="!editable" class="rs-txt">{{ displayValue }}</span>
  <el-date-picker v-else-if="type === 'date'" size="small" class="rs-c-in rs-date-in" type="date"
    value-format="YYYY-MM-DD" :placeholder="tt('选择日期')" :model-value="controlValue('date', modelValue)"
    @update:model-value="(v) => emit('update:modelValue', controlToStored('date', v))" />
  <el-input-number v-else-if="type === 'decimal'" size="small" style="width:100%" :controls="false"
    :model-value="modelValue == null || modelValue === '' ? null : Number(modelValue)"
    @update:model-value="(v) => emit('update:modelValue', v ?? '')" />
  <el-select v-else size="small" clearable :placeholder="tt('请选择')" :model-value="modelValue"
    @update:model-value="(v) => emit('update:modelValue', v ?? '')">
    <el-option v-for="o in options" :key="o.value" :label="tt(o.label)" :value="o.value" />
  </el-select>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { cellText, controlValue, controlToStored } from '@/core/panel/sheetDateCells'

const props = defineProps({
  type: { type: String, required: true },
  modelValue: [String, Number],
  editable: Boolean,
  options: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue'])

// 固定字典只翻译展示值。数量与日期均沿用原值，不写回格式化文本。
const displayValue = computed(() => {
  if (props.type === 'enum') {
    const option = props.options.find((o) => o.value === props.modelValue)
    return tt(option?.label ?? props.modelValue ?? '')
  }
  return cellText(props.type, props.modelValue)
})
</script>
