<template>
  <el-table-column :label="tt('已打印待收货')" width="116" align="right">
    <template #default="{ row }">
      <span :title="trace(row)">{{ row.已打印待收货 ?? '—' }}</span>
    </template>
  </el-table-column>
  <el-table-column :label="tt('生单占用')" width="92" align="right">
    <template #default="{ row }">
      <span :class="{ 'quota-busy': occupiedQtyOf(row) > 0 }" :title="occupiedTip(row, tt) || trace(row)">
        {{ row.在途占用数量 ?? '—' }}
      </span>
    </template>
  </el-table-column>
  <el-table-column prop="已执行数量" :label="tt('已执行数量')" width="98" align="right" />
  <el-table-column prop="已退货数量" :label="tt('已退货数量')" width="98" align="right" />
  <el-table-column prop="未执行数量" :label="tt('未执行数量')" width="98" align="right" />
  <el-table-column :label="tt('剩余可打')" width="94" align="right">
    <template #default="{ row }"><b :title="trace(row)">{{ row.剩余可打 ?? '—' }}</b></template>
  </el-table-column>
</template>

<script setup>
import { tt } from '@/i18n'
import { occupiedQtyOf, occupiedTip } from '@core/selection/orderPending'

function trace(row) {
  return [tt('累计已送'), row.累计已送 ?? '—', '·', tt('已打印数量'), row.已打印数量 ?? '—'].join(' ')
}
</script>

<style scoped>
.quota-busy { color: var(--el-color-warning-dark-2); font-weight: 600; }
</style>
