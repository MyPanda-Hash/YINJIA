<template>
  <el-table-column :label="tt('状态')" width="102" align="center">
    <template #default="{ row }">
      <el-tag v-if="row.占用满" size="small" type="warning" :title="occupiedTip(row, tt)">{{ tt('生单占用') }}</el-tag>
      <el-tag v-else-if="row.已完成" size="small" type="info">{{ tt('已完成') }}</el-tag>
      <span v-else-if="row.剩余可打 > 0">{{ tt('可打印') }}</span>
      <el-tag v-else size="small" type="warning">{{ tt('待收货') }}</el-tag>
    </template>
  </el-table-column>
</template>

<script setup>
import { tt } from '@/i18n'
import { occupiedTip } from '@core/selection/orderPending'
</script>
