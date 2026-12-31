<template>
  <button v-if="repairs.length" type="button" :disabled="busy" @click.stop="review">
    {{ tt('只补检验子项') }} ({{ repairs.length }})
  </button>
</template>

<script setup>
import { computed, h, onBeforeUnmount, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import request from '@/core/request'
import { specCarryRequest } from '@/core/insp/specCarry'
import { applyReviewedNames, planNameRepairs } from '@/core/insp/planSubitems'

const props = defineProps({ spec: { type: Object, required: true }, rows: { type: Array, required: true } })
const emit = defineEmits(['repaired'])
const repairs = computed(() => planNameRepairs(props.spec.specRows, props.rows))
const busy = ref(false)
let active = true
onBeforeUnmount(() => { active = false })

async function review() {
  if (busy.value) return
  const spec = props.spec
  const preview = repairs.value
  const stillOpen = () => active && spec === props.spec
  busy.value = true
  try {
    const message = h('div', [
      h('p', tt('按规格书 {no} 补齐以下项目名称，保留原有行和其他内容。').replace('{no}', spec.specNo)),
      h('ol', { style: { maxHeight: '42vh', overflow: 'auto', paddingLeft: '1.5em', listStyle: 'decimal' } },
        preview.map(({ name }) => h('li', name))),
    ])
    await ElMessageBox.confirm(message, tt('只补检验子项'), {
      confirmButtonText: tt('确认'), cancelButtonText: tt('取消'),
    })
    if (!stillOpen()) return
    const { url, params } = specCarryRequest(spec.code)
    const res = await request.get(url, { params })
    if (!stillOpen()) return
    if (!applyReviewedNames(spec, res?.data ?? res, props.rows, preview)) {
      ElMessage.warning(tt('单据或规格书已变化，请重新核对'))
      return
    }
    emit('repaired')
    ElMessage.success(tt('已补齐检验子项，请核对后保存'))
  } catch (error) {
    if (stillOpen() && error !== 'cancel' && error !== 'close') {
      ElMessage.warning(tt('取规格书失败，请手工填写'))
    }
  } finally {
    busy.value = false
  }
}
</script>
