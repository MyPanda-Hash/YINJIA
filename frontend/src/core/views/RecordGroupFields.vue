<template>
  <fieldset v-if="groups.length" class="record-groups">
    <legend>{{ tt('父表头') }}</legend>
    <label v-for="g in groups" :key="g.key">
      <span>{{ tt(g.title) }}</span>
      <el-input v-model="g.name" size="small" :placeholder="tt(g.title)" maxlength="60" clearable />
    </label>
  </fieldset>
</template>

<script setup>
import { ref } from 'vue'
import { tt } from '@/i18n'
import request from '@/core/request'
import { editableGroups, changedGroups } from '@core/sheet/recordGroupLabels.js'

const props = defineProps({
  panelCode: { type: String, required: true },
  metadata: { type: Object, required: true },
  detailFields: { type: Array, required: true },
})
const groups = ref(editableGroups(props.metadata, props.detailFields))

async function save() {
  const cols = changedGroups(groups.value)
  if (!cols.length) return false
  const res = await request.post('/px/saveRowLabels', { panelCode: props.panelCode, cols })
  if (res?.code && res.code !== 200) throw new Error(res.message || tt('保存失败'))
  return true
}
defineExpose({ save })
</script>

<style scoped>
.record-groups { border: 1px solid var(--el-border-color); border-radius: 5px; margin: 0 0 8px; padding: 4px 10px; }
.record-groups legend { padding: 0 6px; font-size: 13px; }
.record-groups label { display: grid; grid-template-columns: 45% 1fr; align-items: center; gap: 8px; margin: 5px 0; font-size: 13px; }
.record-groups label span { overflow-wrap: anywhere; }
</style>
