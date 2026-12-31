<template>
  <div class="col-hdr" :class="{ filtering: filters.has(prop) }" @click.stop="filters.toggle(prop)">
    <slot />
    <span v-if="filters.has(prop)" class="col-hdr-tag" @click.stop="filters.clear(prop)"
          :title="tt('清除筛选')">{{ filters.text[prop] }} ×</span>
    <el-icon v-else class="col-hdr-ic"><Search /></el-icon>
  </div>
  <el-input v-if="filters.open === prop" v-model="filters.text[prop]" size="small"
            :placeholder="tt('筛选...')" clearable class="col-filter-inp"
            @click.stop @clear="filters.clear(prop)" @keyup.escape="filters.clear(prop)" />
</template>

<script setup>
import { Search } from '@element-plus/icons-vue'
import { tt } from '@/i18n'

defineProps({
  filters: { type: Object, required: true },
  prop: { type: String, required: true },
})
</script>

<style scoped>
.col-hdr {
  display: inline-flex; align-items: center; gap: 3px;
  cursor: pointer; user-select: none; font-size: 12px;
}
.col-hdr:hover .col-hdr-ic { color: #409eff; }
.col-hdr.filtering { color: #409eff; font-weight: 600; }
.col-hdr-ic { font-size: 12px; color: #c0c4cc; transition: color 0.15s; }
.col-hdr-tag {
  font-size: 10px; color: #fff; background: #409eff;
  border-radius: 8px; padding: 0 5px; line-height: 16px;
  white-space: nowrap; max-width: 60px; overflow: hidden; text-overflow: ellipsis;
}
.col-filter-inp { margin-top: 2px; width: 100%; }
.col-filter-inp :deep(.el-input__inner) { font-size: 12px; }
</style>
