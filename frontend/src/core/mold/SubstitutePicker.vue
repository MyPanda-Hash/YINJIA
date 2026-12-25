<template>
  <RefPickDialog :model-value="modelValue" :field="field" :row="target" mode="detail"
                 :initial-rows="initial" :selectable="item => selectable(item.存货编码)"
                 @update:model-value="v => emit('update:modelValue', v)"
                 @confirm="items => emit('confirm', items, scope)">
    <template #options>
      <div class="sub-batch">
        <div>
          <strong>{{ tt('原物料编号') }}　{{ target.原物料编号 }}　{{ target.原物料名 }}</strong>
          <div class="sub-tip">{{ tt('所选替代料共用以下范围，导入后可逐行调整。') }}</div>
        </div>
        <SubstituteScope editable :field="productField" :included="scope.可替代产品"
                         :excluded="scope.不可替代产品" @change="value => scope = value" />
      </div>
    </template>
  </RefPickDialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { tt } from '@/i18n'
import RefPickDialog from '../views/RefPickDialog.vue'
import SubstituteScope from './SubstituteScope.vue'
import { materialFilter } from './substituteRules.js'

const props = defineProps({
  modelValue: Boolean, canAdd: Boolean,
  pick: { type: Object, required: true },
  productField: { type: Object, required: true },
  rows: { type: Array, required: true },
})
const emit = defineEmits(['update:modelValue', 'confirm'])
const target = props.pick.row
const field = computed(() => ({ ...props.pick.field, singleRef: !props.canAdd }))
const selectable = materialFilter(target, props.rows)
const initial = target.替代物料编号 ? [{ 存货编码: target.替代物料编号, 存货名称: target.替代物料名 }] : []
// 弹窗内的选择是临时值。只有外层点击确定导入后，才把它们写入真实明细。
const scope = ref({ 可替代产品: target.可替代产品, 不可替代产品: target.不可替代产品 })
</script>

<style scoped>
.sub-batch { display:grid; grid-template-columns: minmax(200px,2fr) minmax(260px,3fr); align-items:center; gap:18px; padding:12px 14px; margin-bottom:12px; background:var(--el-fill-color-light); border-radius:6px; overflow-wrap:anywhere }
.sub-tip { margin-top:6px; color:var(--el-text-color-secondary); font-size:12px }
.sub-batch :deep(.sub-scope) { max-height:110px; overflow:auto }
</style>
