<template>
  <div class="order-bom-details">
    <el-table v-if="row.明细.length" :data="row.明细" border stripe size="small">
      <el-table-column v-for="key in columns" :key="key" :label="tt(key)"
                       :min-width="width(key)" :align="numeric.includes(key) ? 'right' : 'left'">
        <template #default="scope">{{ displayField(scope.row, key, tt) }}</template>
      </el-table-column>
    </el-table>
    <div v-for="(issue, i) in row.异常" :key="i" class="issue">
      {{ tt(issue.类别) }} · {{ issue.半成品编码 || issue.物料编码 }} {{ tt(issue.异常原因) }}
    </div>
    <el-button link type="primary" @click="preview = !preview">
      {{ tt(preview ? '收起' : '预览与打印') }}
    </el-button>
    <WoBomPreview v-if="preview" :row="row" />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { tt } from '@/i18n'
import { displayField } from '@/business/scheduledBom'
import WoBomPreview from './WoBomPreview.vue'

defineProps({ row: { type: Object, required: true } })
const preview = ref(false)
const columns = ['类别', '物料编码', '物料名称', '规格型号', '单耗', '原单位', '行需求', '单位',
  '损耗量', '半成品编码', '清单来源', '组装清单号', '混料清单号']
const numeric = ['单耗', '行需求', '损耗量']
function width(key) {
  if (['原单位', '单位'].includes(key)) return 74
  if (['物料名称', '规格型号'].includes(key)) return 170
  return /编码|清单号/.test(key) ? 145 : 105
}
</script>

<style scoped>
.order-bom-details { padding: 8px 16px 8px 44px; background: var(--el-fill-color-lighter); }
.issue { color: var(--el-color-warning-dark-2); font-size: 13px; margin: 6px 0; }
</style>
