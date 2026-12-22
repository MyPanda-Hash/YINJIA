<template>
  <div class="mix-time-field">
    <div class="mt-row">
      <button type="button" class="mt-main" :class="{ 'mt-now': allowNow }" :disabled="disabled"
              :aria-expanded="allowNow ? undefined : editing" @click="allowNow ? takeNow() : toggleEditor()"
              :title="action" :aria-label="[label, modelValue, action].join(' ')">
        <span class="mt-label"><i aria-hidden="true">*</i>{{ label }}</span>
        <span class="mt-value" :class="{ 'mt-empty': !modelValue }">{{ modelValue || tt('请选择') }}</span>
      </button>
      <button type="button" class="mt-adjust" :disabled="disabled" :aria-expanded="editing"
              :aria-label="[toggleText, label].join(' ')" @click="toggleEditor">
        {{ toggleText }}
      </button>
    </div>
    <div v-if="editing" class="mt-parts" role="group" :aria-label="label">
      <label>{{ tt('日期') }}
        <input type="date" required max="9999-12-31" :value="day" :disabled="disabled"
               @input="day = $event.target.value; applyParts()" />
      </label>
      <label>{{ tt('时分') }}
        <input type="time" required step="60" :value="time" :disabled="disabled"
               @input="time = $event.target.value; applyParts()" />
      </label>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { tt } from '@/i18n'
import { localMinute } from './mixTime.js'

const props = defineProps({ modelValue: String, label: String, disabled: Boolean, allowNow: Boolean, startDate: String })
const emit = defineEmits(['update:modelValue'])
const editing = ref(false)
const day = ref('')
const time = ref('')
const toggleText = computed(() => editing.value ? tt('收起') : tt('调整'))
const action = computed(() => props.allowNow ? tt('设为手机当前时间') : toggleText.value)

watch(() => props.modelValue, value => {
  // 清空其中一格时保留另一格，等填完整再交给表单校验。
  if (value) {
    day.value = value.slice(0, 10)
    time.value = value.slice(11, 16)
  }
}, { immediate: true })

function toggleEditor() {
  editing.value = !editing.value
  // 结束时间只借用开始日期，时分必须由操作员选择。展开和收起都不写表单。
  if (editing.value && !day.value && !time.value && props.startDate) day.value = props.startDate.slice(0, 10)
}

function takeNow() {
  editing.value = false
  emit('update:modelValue', localMinute())
}

function applyParts() {
  const full = day.value.length === 10 && time.value.length >= 5
  emit('update:modelValue', full ? day.value + ' ' + time.value.slice(0, 5) : '')
}
</script>

<style scoped>
.mix-time-field { min-width: 0; }
.mt-row, .mt-main, .mt-parts { display: flex; align-items: center; gap: 8px; }
button, input {
  min-width: 0; min-height: 44px; box-sizing: border-box; font: inherit; color: var(--el-text-color-primary);
  border: 1px solid var(--el-border-color); border-radius: 6px; background: var(--el-bg-color);
}
button { cursor: pointer; touch-action: manipulation; }
button:disabled { opacity: .6; cursor: default; }
.mt-main { flex: 1; justify-content: space-between; flex-wrap: wrap; gap: 2px 6px; padding: 6px 9px; }
.mt-main:active { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.mt-empty { font-weight: 400; color: var(--el-text-color-regular); }
.mt-label { color: var(--el-text-color-regular); font-size: 13px; }
.mt-label i { font-style: normal; color: var(--el-color-danger); margin-right: 2px; }
.mt-value { font-variant-numeric: tabular-nums; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
.mt-adjust { align-self: stretch; padding: 0 10px; font-size: 14px; color: var(--el-color-primary); }
.mt-parts { flex-wrap: wrap; margin-top: 6px; }
.mt-parts label { flex: 1 1 120px; min-width: 0; color: var(--el-text-color-regular); font-size: 13px; }
.mt-parts label:first-child { flex-basis: 154px; }
input { display: block; margin-top: 2px; width: 100%; padding: 0 6px; font-size: 16px; }
</style>
