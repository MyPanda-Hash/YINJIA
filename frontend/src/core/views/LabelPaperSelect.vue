<template>
  <div class="label-paper">
    <div class="paper-options">
      <span>{{ tt('标签纸') }}<template v-if="orderRoll"> 75 × 100 mm</template></span>
      <el-radio-group v-model="paper" size="small" :disabled="disabled" :aria-label="tt('标签纸')">
        <el-radio-button v-for="id in labelPaperChoices(extra)" :key="id" :value="id">
          <template v-if="orderRoll">{{ id === '100x75' ? tt('横向') : tt('纵向') }}</template>
          <template v-else>{{ id === 'A4' ? id : id.replace('x', ' × ') + ' mm' }}</template>
        </el-radio-button>
      </el-radio-group>
      <el-button v-if="onTestPrint" size="small" :disabled="disabled" @click="onTestPrint">
        {{ tt('试打一张（不登记）') }}
      </el-button>
    </div>
    <div class="paper-hint" aria-live="polite">
      <template v-if="orderRoll">{{ tt('打印机固定纸宽 75 mm、走纸 100 mm。横向只旋转卡片，打印窗口保持纵向并适合纸张。') }}</template>
      <template v-else-if="paper === 'A4'">{{ tt('打印机选 A4，每页多张标签。浏览器打印时关闭页眉和页脚。') }}</template>
      <template v-else>
        <span>{{ tt('打印机设为纸宽 {w} mm、走纸长度 {h} mm，间隙另计。').replace('{w}', dimensions[0]).replace('{h}', dimensions[1]) }}</span>
        <span v-if="onTestPrint">{{ tt('每张标签一页 PDF，按实际大小（100%）打印。若跨标签，请校准打印机的纸张间隙。') }}</span>
        <span v-else>{{ tt('浏览器选无边距，缩放 100%，关闭页眉和页脚。') }}</span>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { labelPaperChoices } from '../panel/labelPaper.js'

defineProps({ extra: String, disabled: Boolean, onTestPrint: Function, orderRoll: Boolean })
const paper = defineModel({ type: String, required: true })
const dimensions = computed(() => paper.value.split('x'))
</script>

<style scoped>
.label-paper { min-width: 0; font-size: 13px; margin: 6px 0; }
.paper-options { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.paper-hint { display: flex; flex-wrap: wrap; column-gap: 6px; margin-top: 5px; font-size: 12px; line-height: 1.55; color: var(--el-text-color-regular); white-space: normal; }
.paper-hint span { text-wrap: pretty; }
@media (max-width: 480px) {
  .paper-options :deep(.el-radio-button__inner) { padding: 9px 7px; }
}
</style>
