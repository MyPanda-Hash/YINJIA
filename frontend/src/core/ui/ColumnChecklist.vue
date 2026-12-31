<template>
  <teleport to="body">
    <div class="report-filter-panel" :style="{ left: x + 'px', top: y + 'px', '--filter-y': y + 'px' }" @click.stop>
      <div class="filter-panel-header">{{ tt('筛选') }}<slot name="title" /></div>
      <slot name="search" />
      <div class="filter-panel-body" v-loading="loading">
        <div v-if="!loading && !options.length && showEmpty">{{ tt('暂无数据') }}</div>
        <el-checkbox-group v-if="!loading" v-model="selected">
          <el-checkbox v-for="v in options" :key="String(v)" :value="v" class="filter-panel-item">
            <span class="filter-panel-text" :title="label(v)">{{ label(v) }}</span>
          </el-checkbox>
        </el-checkbox-group>
      </div>
      <div class="filter-panel-footer">
        <el-button size="small" @click="emit('clear')">{{ tt('清除') }}</el-button>
        <el-button size="small" type="primary" @click="emit('confirm')">{{ tt('确定') }}</el-button>
      </div>
    </div>
  </teleport>
</template>

<script setup>
import { tt } from '@/i18n'

const selected = defineModel({ type: Array, required: true })
const emit = defineEmits(['clear', 'confirm'])
const props = defineProps({
  x: Number, y: Number, options: { type: Array, required: true },
  loading: Boolean, showEmpty: Boolean, format: Function,
})
function label(value) {
  if (value === '' || value == null) return tt('（空）')
  return props.format ? props.format(value) : value
}
</script>

<style scoped>
/* ---- 筛选面板 ---- */
.report-filter-panel {
  position: fixed;
  z-index: 9999;
  background: #fff;
  border: 1px solid #e4e7ed;
  border-radius: 4px;
  box-shadow: 0 6px 16px rgba(0,0,0,.08);
  min-width: 160px;
  max-width: 220px;
}
.filter-panel-header {
  padding: 8px 12px 6px;
  font-size: 12px;
  font-weight: 600;
  color: #606266;
  border-bottom: 1px solid #f0f0f0;
}
.filter-panel-body {
  min-height: 40px;
  max-height: min(240px, calc(100vh - var(--filter-y) - 90px));
  overflow-y: auto;
  padding: 6px 12px;
}
.report-filter-panel > :slotted(.el-input) { margin: 8px 10px 0; width: calc(100% - 20px); }
.filter-panel-item {
  display: flex !important;
  margin-inline: 0 !important;
  height: 26px;
}
.filter-panel-text {
  display: inline-block; vertical-align: middle;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 140px;
}
.filter-panel-footer {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  padding: 8px 12px;
  border-top: 1px solid #f0f0f0;
}
</style>
