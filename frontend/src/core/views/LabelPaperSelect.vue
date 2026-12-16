<template>
  <div class="label-paper">
    <span>{{ tt('标签纸') }}</span>
    <el-radio-group v-model="paper" size="small" :disabled="disabled" :aria-label="tt('标签纸')">
      <el-radio-button value="100x75">100 × 75 mm</el-radio-button>
      <el-radio-button value="75x100">75 × 100 mm</el-radio-button>
      <el-radio-button v-if="allowA4" value="A4">A4</el-radio-button>
    </el-radio-group>
  </div>
</template>

<script setup>
import { tt } from '@/i18n'

defineProps({ allowA4: Boolean, disabled: Boolean })
const paper = defineModel({ type: String, required: true })
</script>

<style scoped>
.label-paper { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; font-size: 13px; margin: 6px 0; }
</style>
