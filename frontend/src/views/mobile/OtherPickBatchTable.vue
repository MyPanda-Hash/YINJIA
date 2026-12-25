<template>
  <div class="mo-batch-head">
    <el-checkbox
      :model-value="batchAllOn === true"
      :indeterminate="batchAllOn === 'indeterminate'"
      :title="tt('全选')"
      @change="(on) => $emit('all', on)"
    />
    <span class="mo-bh-lot">{{ tt('批号') }}</span>
    <span class="mo-bh-wh">{{ tt('仓库') }}</span>
    <span class="mo-bh-avail">{{ tt('可用') }}</span>
    <span class="mo-bh-qty">{{ tt('本次') }}</span>
  </div>
  <div
    v-for="(b, i) in selRows"
    :key="i"
    class="mo-batch-row"
    :class="{
      'is-checked': b.checked,
      'is-scanned': b.scanned,
      'is-skip': skipScanned && b.scanned && round4(b.qty) <= 0,
    }"
  >
    <el-checkbox :model-value="b.checked" @change="(v) => $emit('check', i, v)" />
    <span class="mo-bh-lot">
      <span class="mono">{{ b.lot || tt('无批次') }}</span>
      <span v-if="isDefaultLot(b.lot)" class="mo-batch-default" :title="tt('默认批（金蝶不分批商品的批号）')">
        {{ tt('默认批') }}
      </span>
      <span v-if="b.scanned" class="mo-batch-scan">{{ tt('扫到') }}</span>
    </span>
    <span class="mo-bh-wh">{{ b.warehouse || '—' }}</span>
    <span class="mo-bh-avail num">{{ fmt(b.avail) }}</span>
    <span class="mo-bh-qty num">{{ b.qty > 0 ? fmt(b.qty) : '—' }}</span>
  </div>
  <!-- 扫到的那一批这次不领 ⇒ 标黄提醒(不拦「加入清单」,只是让人看见) -->
  <div v-if="skipScanned" class="mo-batch-tip mo-batch-tip-skip">
    {{ tt('扫到的这一批这次不领:不影响加入清单,只是提醒这批没出库') }}
  </div>
  <div class="mo-batch-tip">{{ tt('勾选的批次按顺序自动填入本次数量（PC0000 最先）') }}</div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { isDefaultLot, allCheckedState, round4, skippedScanned } from '@/business/batchAlloc'
import { fmtQty as fmt } from '@/business/mobilePick'

const props = defineProps({ selRows: { type: Array, required: true } })
defineEmits(['all', 'check'])
const batchAllOn = computed(() => allCheckedState(props.selRows))
const skipScanned = computed(() => skippedScanned(props.selRows))
</script>

<style scoped>
/* 批次勾选表(2026-11-28 扫码出库):PC0000 最前、按顺序扣;一行 44px 命中区 */
.mo-mat { display: flex; align-items: baseline; gap: 8px; padding: 10px 12px; background: var(--el-fill-color-lighter); border-bottom: 1px solid var(--el-border-color-lighter); }
.mo-mat-name { font-size: 14px; font-weight: 600; }
.mo-mat-meta { font-size: 12px; color: var(--el-text-color-secondary); word-break: break-all; }
.mo-batch-head, .mo-batch-row {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px; font-size: 12px;
}
.mo-batch-head { background: var(--el-fill-color-light); color: var(--el-text-color-secondary); }
.mo-batch-row { border-top: 1px solid var(--el-border-color-lighter); font-size: 13px; }
.mo-batch-row.is-checked { background: var(--el-color-primary-light-9); }
.mo-batch-row.is-scanned { box-shadow: inset 3px 0 0 var(--el-color-warning); }
/* 扫到的那一批这次不领(2026-12-02 用户口径「可以不领这项批次号的料,但是标黄」):
   整行淡黄 + 左黄条;只提醒,不拦「加入清单」、不改数量逻辑 */
.mo-batch-row.is-skip {
  background: var(--el-color-warning-light-9);
  box-shadow: inset 3px 0 0 var(--el-color-warning);
}
.mo-batch-row.is-skip .mono { color: var(--el-color-warning-dark-2); font-weight: 600; }
.mo-bh-lot { flex: 1; min-width: 0; display: flex; align-items: center; gap: 4px; word-break: break-all; }
.mo-bh-wh { flex: none; width: 66px; color: var(--el-text-color-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mo-bh-avail { flex: none; width: 56px; text-align: right; font-variant-numeric: tabular-nums; }
.mo-bh-qty { flex: none; width: 62px; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
.mo-batch-default {
  flex: none; padding: 0 4px; border-radius: 3px; font-size: 10px;
  background: var(--el-color-primary-light-9); color: var(--el-color-primary);
}
.mo-batch-scan {
  flex: none; padding: 0 4px; border-radius: 3px; font-size: 10px;
  background: var(--el-color-warning-light-8); color: var(--el-color-warning-dark-2);
}
.mo-batch-tip { padding: 6px 12px 10px; font-size: 11px; color: var(--el-text-color-secondary); }
/* 「扫到的这一批这次不领」提示(2026-12-02):与标黄的行呼应,颜色提到 warning */
.mo-batch-tip-skip {
  padding-bottom: 4px; color: var(--el-color-warning-dark-2);
  border-left: 3px solid var(--el-color-warning); margin-left: 12px;
}
.mo-bh-lot { flex-wrap: wrap; }
.mo-bh-wh, .mo-bh-avail, .mo-bh-qty { overflow-wrap: anywhere; }
.mo-bh-wh { white-space: normal; }
.mo-batch-head, .mo-batch-row { min-height: 44px; }
@media (max-width: 420px) {
  .mo-batch-head, .mo-batch-row { gap: 6px; padding: 6px 8px; }
  .mo-bh-avail, .mo-bh-qty { width: 52px; }
}
</style>
