<template>
  <div class="order-bom-details">
    <section v-for="group in groups" :key="group.kind" class="materials" :aria-label="tt(group.kind)">
      <h3>{{ tt(group.kind) }} <span>({{ group.rows.length }})</span></h3>
      <el-table v-if="group.rows.length" :data="group.rows" border stripe size="small">
        <el-table-column v-for="key in group.columns" :key="key" :label="tt(key)"
                         :min-width="widths[key] || 88" :align="numeric.includes(key) ? 'right' : 'left'">
          <template #default="scope">{{ displayField(scope.row, key, tt) }}</template>
        </el-table-column>
      </el-table>
      <div v-for="(issue, i) in group.issues" :key="i" class="issue">
        {{ [issue.半成品编码, issue.物料编码, tt(issue.异常原因)].filter(Boolean).join(' · ') }}
      </div>
    </section>
    <el-button link type="primary" @click="preview = !preview">
      {{ tt(preview ? '收起' : '预览与打印') }}
    </el-button>
    <WoBomPreview v-if="preview" :row="row" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { tt } from '@/i18n'
import { displayField, materialTables } from '@/business/scheduledBom'
import WoBomPreview from './WoBomPreview.vue'

const props = defineProps({ row: { type: Object, required: true } })
const preview = ref(false)
const groups = computed(() => materialTables.map(({ kind, columns }) => ({
  kind, columns, rows: props.row.明细[kind],
  issues: props.row.异常.filter(issue => issue.类别 === kind),
})).filter(group => group.rows.length || group.issues.length))
const numeric = ['单耗', '行需求', '损耗量', '半成品单耗']
const widths = {
  物料编码: 110, 物料名称: 124, 规格型号: 112, 单耗: 82, 原单位: 64, 单位: 60,
  损耗量: 84, 清单来源: 108, 半成品编码: 112, 半成品单耗: 80, 组装清单号: 128, 混料清单号: 128,
}
</script>

<style scoped>
.order-bom-details { padding: 12px 12px 10px 20px; background: var(--el-fill-color-lighter); }
.materials { margin-bottom: 12px; }
.materials h3 {
  margin: 0 0 8px;
  padding-left: 8px;
  border-left: 3px solid var(--el-color-primary);
  color: var(--el-text-color-primary);
  font-size: 14px;
  line-height: 18px;
}
.materials h3 span { font-weight: normal; color: var(--el-text-color-secondary); }
.issue { color: var(--el-color-warning-dark-2); font-size: 13px; margin: 6px 0; }
</style>
