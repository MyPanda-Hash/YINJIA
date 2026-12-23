<template>
  <div class="sub-scope" @click.stop>
    <div v-if="column !== '不可替代产品'" class="sub-range">
      <span v-if="!column">{{ tt('可替代产品') }}</span>
      <span>{{ scopeText(included, excluded, tt) }}</span>
      <el-button v-if="legacy && editable" link type="primary" @click="change([])">{{ tt('恢复全部') }}</el-button>
    </div>
    <div v-if="column !== '可替代产品'" class="sub-exclude">
      <span v-if="!column">{{ tt('不可替代产品') }}</span>
      <el-switch v-if="editable" size="small" :model-value="!!codes.length || picking"
                 :aria-label="tt('不可替代产品')" @change="on => on ? picking = true : change([])" />
      <button v-if="editable" type="button" class="sub-select" @click="picking = true">
        {{ codes.length ? codes.join('、') : tt('选择产品') }}
      </button>
      <span v-else>{{ codes.join('、') || '—' }}</span>
    </div>
    <RefPickDialog v-if="picking" v-model="picking" mode="detail" :field="field"
                   :row="{ 不可替代产品: codes.join(',') }" @confirm="rows => change(rows.map(r => r[field.refField]))" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import RefPickDialog from '../views/RefPickDialog.vue'
import { productCodes, productScope, scopeText } from './substituteRules.js'

const props = defineProps({
  field: { type: Object, required: true },
  included: String, excluded: String, column: String, editable: Boolean,
})
const emit = defineEmits(['change'])
const picking = ref(false)
const codes = computed(() => productCodes(props.excluded))
const legacy = computed(() => productCodes(props.included).length > 0)

async function change(values) {
  if (!props.editable) return
  const next = productScope(values)
  if (legacy.value) {
    const message = tt('此操作将移除原有指定产品限制，改为“{scope}”。是否继续？')
    try { await ElMessageBox.confirm(message.replace('{scope}', scopeText('', next.不可替代产品, tt)), tt('提示')) }
    catch { return }
  }
  emit('change', next)
}
</script>

<style scoped>
.sub-scope { display:flex; flex-direction:column; gap:6px; white-space:normal; line-height:1.5; overflow-wrap:anywhere }
.sub-range,.sub-exclude { display:flex; gap:8px; align-items:center; min-width:0 }
.sub-range span:first-child:not(:only-child),.sub-exclude span:first-child { flex-shrink:0 }
.sub-range span:only-child,.sub-range span:last-of-type { flex-shrink:1; min-width:0 }
.sub-select { color:var(--el-color-primary); font:inherit; text-align:left; border:0; background:none; cursor:pointer; padding:2px 0; white-space:normal; overflow-wrap:anywhere }
.sub-select:hover { text-decoration:underline }
</style>
