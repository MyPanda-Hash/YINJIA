<template>
  <span class="print-paper">
    {{ tt('纸型') }}：
    <el-select :model-value="size" size="small" :aria-label="tt('纸型')" style="width: 210px" @change="select">
      <el-option v-for="p in PAPER_SIZES" :key="p.id" :label="tt(p.label)" :value="p.id" />
    </el-select>
    {{ tt('打印方向') }}：
    <el-radio-group :model-value="paper" size="small" :aria-label="tt('打印方向')" @change="select">
      <el-radio-button v-for="p in directions" :key="p.id" :value="p.id">{{ tt(p.direction) }}</el-radio-button>
    </el-radio-group>
  </span>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { PAPER_SIZES, PRINT_PAPERS, paperSize, savePaperPref } from '@core/panel/printProfile'

const paper = defineModel({ type: String, required: true })
const size = computed(() => paperSize(paper.value))
const directions = computed(() => PRINT_PAPERS.filter((p) => p.size === size.value))

function select(id) {
  paper.value = id
  savePaperPref(null, id)
}
</script>

<style scoped>
.print-paper { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; white-space: nowrap; }
</style>
