<template>
  <div class="order-bom-details">
    <div class="stock-tools">
      <span v-if="stockFailed" class="issue" role="alert">{{ tt('现存量读取失败，请重试') }}</span>
      <span v-else>{{ tt('全部仓库现存量，未扣除占用') }}</span>
      <el-button link type="primary" :loading="stock === null && !stockFailed" @click.stop="refreshId++">
        {{ tt('刷新现存量') }}
      </el-button>
    </div>
    <section v-for="group in groups" :key="group.kind" class="materials" :aria-label="tt(group.kind)">
      <h3>{{ tt(group.kind) }} <span>({{ group.rows.length }})</span></h3>
      <el-table v-if="group.rows.length" :data="group.rows" border stripe size="small">
        <el-table-column :label="tt('二维码')" width="92" align="center">
          <template #default="{ row }">
            <img v-if="row.二维码图" :src="row.二维码图" :alt="row.物料编码" class="material-qr" />
          </template>
        </el-table-column>
        <el-table-column v-for="key in group.columns" :key="key" :label="tt(key)"
                         :min-width="widths[key] || 88" :align="numeric.includes(key) ? 'right' : 'left'">
          <template #default="scope">
            <span v-if="key === '现存量'" class="stock">
              {{ stockText(scope.row) }}
            </span>
            <template v-else>{{ displayField(scope.row, key, tt) }}</template>
          </template>
        </el-table-column>
      </el-table>
      <div v-for="(issue, i) in group.issues" :key="i" class="issue">
        {{ [issue.半成品编码, issue.物料编码, tt(issue.异常原因)].filter(Boolean).join(' · ') }}
        <span v-if="issue.物料编码 || issue.半成品编码"> · {{ tt('现存量') }} {{ stockText(issue) }}</span>
      </div>
    </section>
    <el-button link type="primary" @click="preview = !preview">
      {{ tt(preview ? '收起' : '预览与打印') }}
    </el-button>
    <WoBomPreview v-if="preview" :row="row" />
  </div>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { tt } from '@/i18n'
import request from '@core/request'
import { unwrapStrict } from '@/business/engine'
import { displayField, materialTables, stockLabel } from '@/business/scheduledBom'
import { materialQrImage } from '@/business/woBomSheet'
import WoBomPreview from './WoBomPreview.vue'

const props = defineProps({ row: { type: Object, required: true } })
const preview = ref(false)
const stock = shallowRef(null)
const stockFailed = ref(false)
const refreshId = ref(0)

// 展开时才挂载，手输工单自动展开也走这里。收起后不复用上次库存。
watch([() => props.row, refreshId], async ([row], _, onCleanup) => {
  let active = true
  onCleanup(() => { active = false })
  stock.value = null
  stockFailed.value = false
  try {
    const data = unwrapStrict(await request.post('/px/woBomSheet/scheduled/stock', {
      行id: row.行id, 工单号: row.工单号,
    }))
    if (active) stock.value = data
  } catch {
    if (active) stockFailed.value = true
  }
}, { immediate: true })

function stockText(row) {
  if (stockFailed.value) return '—'
  return stock.value ? stockLabel(stock.value, row) : '…'
}

const groups = computed(() => materialTables.map(({ kind, columns }) => ({
  kind, columns: columns.flatMap(key => key === '物料名称' ? [key, '现存量'] : [key]),
  rows: props.row.明细[kind].map(r => ({ ...r, 二维码图: materialQrImage(r.物料编码) })),
  issues: props.row.异常.filter(issue => issue.类别 === kind),
})).filter(group => group.rows.length || group.issues.length))
const numeric = ['单耗', '行需求', '现存量', '损耗量', '半成品单耗']
const widths = {
  物料编码: 106, 物料名称: 112, 现存量: 112, 规格型号: 96, 单耗: 74, 原单位: 62, 单位: 54, 行需求: 76,
  损耗量: 64, 清单来源: 96, 半成品编码: 98, 半成品单耗: 76, 组装清单号: 114, 混料清单号: 114,
}
</script>

<style scoped>
.order-bom-details { padding: 12px 12px 10px 20px; background: var(--el-fill-color-lighter); }
.materials { margin-bottom: 12px; }
.material-qr { display: block; width: 74px; height: 74px; margin: auto; }
.materials h3 {
  margin: 0 0 8px;
  padding-left: 8px;
  border-left: 3px solid var(--el-color-primary);
  color: var(--el-text-color-primary);
  font-size: 14px;
  line-height: 18px;
}
.materials h3 span { font-weight: normal; color: var(--el-text-color-secondary); }
.stock-tools { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; color: var(--el-text-color-regular); }
.stock { color: var(--el-color-primary); font-weight: 600; font-variant-numeric: tabular-nums; }
.issue { color: var(--el-color-warning-dark-2); font-size: 13px; margin: 6px 0; }
</style>
