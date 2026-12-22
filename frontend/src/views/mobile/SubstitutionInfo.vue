<template>
  <div v-if="hasOriginal || hasActual || options.length || issues.length" class="sub-info">
    <!-- 扫码结果和历史单据的主行是实物。需求清单的主行是原料。 -->
    <div v-if="hasOriginal" class="sub-used">
      {{ tt('替代原料') }} <strong>{{ row.原物料编号 }}</strong> {{ row.原物料名称 }}
    </div>
    <div v-if="hasActual" class="sub-used">
      {{ pick ? tt('本轮实发物料') : tt('本锅实投物料') }}
      <strong>{{ actual }}</strong> {{ pick ? row.实际物料名称 : row.实投物料名称 }}
    </div>
    <div v-if="options.length" class="sub-options">
      <span>{{ tt('可替代料') }}</span>
      <span v-for="item in options" :key="item.物料编号" class="sub-option">
        <strong>{{ item.物料编号 }}</strong> {{ item.物料名称 }}
      </span>
    </div>
    <div v-if="issues.length" class="sub-history">
      <span>{{ tt('替代领料记录') }}</span>
      <div v-for="(item,i) in issues" :key="i">
        <strong>{{ item.物料编号 }}</strong> {{ item.物料名称 }} · {{ fmtWeight(item.数量, item.单位) }} {{ weightUnit(item.单位) }}
        <div>{{ item.领料单号 }} · {{ item.仓库 }} · {{ item.批号 || tt('无批次') }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { fmtWeight, weightUnit } from '@/business/mobileWeight'

const props = defineProps({ row: { type: Object, required: true }, pick: Boolean, closed: Boolean })
const hasOriginal = computed(() => props.row.原物料编号 && props.row.原物料编号 !== (props.row.编码 || props.row.物料编号))
const actual = computed(() => props.pick ? props.row.实际物料编号 : props.row.实投物料编号)
const hasActual = computed(() => actual.value && actual.value !== props.row.编码)
const issues = computed(() => props.row.替代领料记录 || [])
// 同锅或同轮已选料后，清空或撤回才可更换。已结束的单据仅展示实物历史。
const options = computed(() => props.closed || props.row.数量 > 0 || props.row.实投 > 0
  ? [] : props.row.可替代料 || [])
</script>

<style scoped>
.sub-info { font-size: 12px; line-height: 1.5; margin-top: 6px; overflow-wrap: anywhere; }
.sub-used { color: var(--el-color-success-dark-2); }
.sub-options { display: flex; align-items: baseline; gap: 4px; flex-wrap: wrap; }
.sub-options, .sub-history { color: var(--el-text-color-regular); }
.sub-option {
  padding: 2px 6px; border-radius: 4px; background: var(--el-color-primary-light-9);
  color: var(--el-color-primary-dark-2); max-width: 100%;
}
.sub-history { margin-top: 4px; }
.sub-history > div { margin-top: 3px; padding-left: 6px; border-left: 2px solid var(--el-color-success-light-5); }
.sub-history > div > div { color: var(--el-text-color-secondary); }
</style>
