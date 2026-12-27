<template>
  <div class="mp-sh-limit" :class="{ 'is-blocked': blocked }" :role="blocked ? 'alert' : 'status'">
    <b>{{ blocked ? tt('超出可请领数量') : tt('超计划请领') }}</b>
    <span v-if="basis?.允许超产比例 != null">{{ tt('允许超产比例') }} {{ fmtQty(basis.允许超产比例) }}%</span>
    <span v-if="available != null">{{ tt('本次最多可领') }} <b>{{ fmtQty(available) }} {{ unit }}</b></span>
    <span>{{ tt('累计请领上限') }} {{ fmtQty(limit) }} {{ unit }}</span>
    <span v-if="basis?.上道工序">
      {{ tt('上道已报工') }} · {{ tt(basis.上道工序) }} {{ fmtQty(basis.上道已报工) }}
      <template v-if="basis.上道已报工 !== basis.上道折成品">
        · {{ tt('折合成品') }} {{ fmtQty(basis.上道折成品) }} {{ productUnit ?? unit }}
      </template>
    </span>
    <span v-if="basis?.按上道实绩">{{ tt('按上道实绩计算') }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { fmtQty } from '@/business/mobilePick'

const props = defineProps({
  quantity: Number,
  available: Number,
  limit: Number,
  unit: String,
  basis: Object,
  productUnit: String,
})
const blocked = computed(() => props.quantity > (props.available ?? props.limit))
</script>

<style scoped>
.mp-sh-limit {
  grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 4px 14px; padding: 9px 12px;
  border-radius: 6px; line-height: 1.5; background: var(--el-color-primary-light-9); color: var(--el-color-primary);
  overflow-wrap: anywhere;
}
.mp-sh-limit.is-blocked { background: var(--el-color-danger-light-9); color: var(--el-color-danger-dark-2); }
</style>
