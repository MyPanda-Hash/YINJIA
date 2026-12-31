<template>
  <el-dialog v-model="visible" :title="tt('自制料标识卡')" width="470px" top="5vh" append-to-body destroy-on-close
    class="sm-print-dialog" @opened="weightInput?.focus()">
    <div class="sm-page-preview" :style="{ '--rotate-scale': SELFMADE_ROTATION_SCALE }">
      <div class="sm-preview" :class="{ rotated: !portrait, compact: compactSelfmadeLabel(card) }">
        <div class="sm-details">
          <div v-for="[key, value] in labelRows(card)" :key="key">
            <span>{{ tt(key) }}：</span>
            <strong>{{ value || '—' }}</strong>
          </div>
        </div>
        <img v-if="ready" :src="ready.二维码图" alt="QR" />
      </div>
    </div>
    <div v-if="ready" class="sm-code">{{ ready.二维码内容 }}</div>
    <label class="sm-weight">
      {{ tt('本张数量') }}
      <el-input ref="weightInput" v-model="weight" inputmode="decimal" :placeholder="tt('如 25.5')"
        :aria-label="tt('本张数量')" clearable @keyup.enter="print">
        <template #append>kg</template>
      </el-input>
    </label>
    <div v-if="error" class="sm-error" role="alert">{{ tt(error) }}</div>
    <div class="sm-paper">
      <span>{{ tt('标签纸') }} 75 × 100 mm</span>
      <el-radio-group v-model="paper" size="small" :aria-label="tt('打印方向')">
        <el-radio-button value="75x100">{{ tt('纵向') }}</el-radio-button>
        <el-radio-button value="100x75">{{ tt('横向') }}</el-radio-button>
      </el-radio-group>
    </div>
    <div class="sm-note">
      {{ tt('打印机固定纸宽 75 mm、走纸 100 mm。横向只旋转卡片，打印窗口保持纵向并适合纸张。') }}
    </div>
    <template #footer>
      <el-button @click="visible = false">{{ tt('关闭') }}</el-button>
      <el-button type="primary" :disabled="!ready" @click="print">{{ tt('打印标识卡') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import { useSelfmadePaper } from './useSelfmadePaper'
import { compactSelfmadeLabel, SELFMADE_ROTATION_SCALE, labelRows, selfmadeLabelOf } from '@/business/selfmadeLabel'
import { prepareSelfmadeLabel, printSelfmadeLabel } from '@/business/selfmadeLabelPrint'

const emit = defineEmits(['submitted'])
const visible = ref(false)
const paper = useSelfmadePaper()
// 沿用已保存的选项值，不将方向选择写成物理纸张尺寸。
const portrait = computed(() => paper.value === '75x100')
const source = shallowRef({})
const weight = ref('')
const weightInput = ref(null)
const ready = shallowRef(null)
const failed = ref(false)
const card = computed(() => selfmadeLabelOf({ ...source.value, 物料重量: weight.value }))
const error = computed(() => {
  if (!card.value.物料编码 || !card.value.物料批次) return '材料名和主批次填全后才能打印标识卡'
  if (weight.value && !card.value.物料重量) return '请输入正数，整数最多14位，小数最多4位'
  if (card.value.物料批次.includes('#')) return '主批次不能包含 #'
  return failed.value ? '二维码生成失败，请重试' : ''
})

function open(row) {
  weight.value = ''
  source.value = { 材料名: row.材料名, 主批次: row.主批次, 单据编号: row.单据编号 }
  visible.value = true
}
defineExpose({ open })

// 编辑即时撤掉旧图。即使上一次异步绘码较慢，也不能覆盖本次称重结果。
watch([card, visible], async ([current, showing], _, onCleanup) => {
  ready.value = null
  failed.value = false
  if (!showing || !current.二维码内容) return
  let cancelled = false
  onCleanup(() => { cancelled = true })
  try {
    const label = await prepareSelfmadeLabel(current)
    if (!cancelled) ready.value = label
  } catch {
    if (!cancelled) failed.value = true
  }
}, { flush: 'sync' })

function print() {
  if (!ready.value) return
  const ok = printSelfmadeLabel(ready.value, {
    no: source.value.单据编号, rotate: !portrait.value, translate: tt,
  })
  if (ok) emit('submitted', ready.value)
  else ElMessage.error(tt('打印失败'))
}
</script>

<style scoped>
.sm-page-preview { position: relative; width: 75mm; height: 99.6mm; margin: auto; outline: 1px solid #ccc; background: white; }
.sm-preview { display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box;
  width: 100%; height: 100%; border: 1px solid #555; padding: 6mm; color: #000; background: white; }
.sm-preview.rotated { transform: rotate(90deg) scale(var(--rotate-scale)); }
.sm-details { width: 100%; min-width: 0; display: grid; gap: 5mm; font-size: 4mm; line-height: 1.2; }
.sm-details > div { display: flex; align-items: flex-start; gap: 1mm; font-size: 4.4mm; }
.sm-details span { max-width: 55%; overflow-wrap: anywhere; letter-spacing: 0.2mm; }
.sm-details strong { display: block; flex: 1; min-width: 0; word-break: break-all; border-bottom: 1px solid; padding: 0 1mm 0.6mm; }
.compact .sm-details { gap: 2mm; }
.compact .sm-details > div { font-size: 2.6mm; }
.sm-preview img { width: 30mm; height: 30mm; align-self: flex-end; }
.compact img { width: 36mm; height: 36mm; }
.sm-code, .sm-note { color: var(--el-text-color-secondary); font-size: 12px; }
.sm-code { margin-top: 6px; word-break: break-all; }
.sm-paper { display: flex; align-items: center; gap: 6px 12px; flex-wrap: wrap; margin: 10px 0 6px; }
.sm-note { line-height: 1.5; }
.sm-weight { display: flex; align-items: center; gap: 14px; margin-top: 16px; }
.sm-weight .el-input { flex: 1; }
.sm-error { margin-top: 6px; color: var(--el-color-danger); }
</style>
