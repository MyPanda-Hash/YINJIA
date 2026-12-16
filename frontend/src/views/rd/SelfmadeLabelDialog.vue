<template>
  <el-dialog v-model="visible" :title="tt('自制料标识卡')" width="470px" append-to-body destroy-on-close
    class="sm-print-dialog" @opened="weightInput?.focus()">
    <div class="sm-preview" :class="{ portrait }">
      <div class="sm-details">
        <div v-for="[key, value] in labelRows(card)" :key="key">
          <span>{{ tt(key) }}</span>
          <strong>{{ value || '—' }}</strong>
        </div>
      </div>
      <img v-if="ready" :src="ready.二维码图" alt="QR" />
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
      {{ tt('标签纸') }}
      <el-radio-group v-model="portrait" size="small">
        <el-radio-button v-for="paper in [LABEL_SIZE, PORTRAIT_SIZE]" :key="paper.w" :value="paper === PORTRAIT_SIZE">
          {{ paper.w }} × {{ paper.h }} mm
        </el-radio-button>
      </el-radio-group>
    </div>
    <div class="sm-hint">{{ tt('纸宽 × 走纸长度，请与打印机纸张设置保持一致') }}</div>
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
import { labelRows, selfmadeLabelOf, LABEL_SIZE, PORTRAIT_SIZE } from '@/business/selfmadeLabel'
import { prepareSelfmadeLabel, printSelfmadeLabel } from '@/business/selfmadeLabelPrint'

const visible = ref(false)
const portrait = ref(false)
const source = shallowRef({})
const weight = ref('')
const weightInput = ref(null)
const ready = shallowRef(null)
const failed = ref(false)
const card = computed(() => selfmadeLabelOf({ ...source.value, 物料重量: weight.value }))
const error = computed(() => {
  if (!card.value.物料编码 || !card.value.物料批次) return '材料名和主批次填全后才能打印标识卡'
  if (weight.value && !card.value.物料重量) return '请输入正数，整数最多14位，小数最多4位'
  if (card.value.物料重量 && !card.value.二维码内容) return '材料名和主批次不能包含 #'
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
    no: source.value.单据编号, size: portrait.value ? PORTRAIT_SIZE : LABEL_SIZE, translate: tt,
  })
  if (!ok) ElMessage.error(tt('打印失败'))
}
</script>

<style scoped>
.sm-preview { display: flex; align-items: center; gap: 16px; border: 1px solid #555; padding: 16px; }
.sm-preview.portrait { flex-direction: column; width: 72%; margin: auto; }
.sm-details { width: 100%; min-width: 0; display: grid; gap: 10px; }
.sm-details span, .sm-hint, .sm-code { color: var(--el-text-color-secondary); font-size: 12px; }
.sm-details strong { display: block; font-size: 17px; color: var(--el-text-color-primary); word-break: break-all; }
.sm-preview img { width: 120px; height: 120px; }
.sm-code { margin-top: 6px; word-break: break-all; }
.sm-weight, .sm-paper { display: flex; align-items: center; gap: 14px; margin-top: 16px; }
.sm-weight .el-input { flex: 1; }
.sm-error { margin-top: 6px; color: var(--el-color-danger); }
.sm-hint { margin-top: 8px; }
</style>
