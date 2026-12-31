<template>
  <el-dialog v-model="visible" :title="tt('报工汇总')" width="min(1540px, 96vw)"
    top="3vh" append-to-body destroy-on-close>
    <AssemblyDailyTable v-if="visible" :query="query" :filters="filters" />
  </el-dialog>
</template>

<script setup>
import { onDeactivated, ref } from 'vue'
import { tt } from '@/i18n'
import AssemblyDailyTable from './AssemblyDailyTable.vue'

defineProps({ query: Object, filters: Object })
const visible = ref(false)
onDeactivated(() => { visible.value = false })
defineExpose({ open: () => { visible.value = true } })
</script>
