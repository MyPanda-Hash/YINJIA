<template>
  <div class="changes">
    <div v-if="!archive" class="timeline">
      <span>{{ tt('申请') }}：{{ person('applyBy') }} {{ record.applyAt }}</span>
      <span v-if="record.approveAt">{{ tt('修改审批') }}：{{ person('approveBy') }} {{ record.approveAt }}</span>
      <span v-if="record.rearchiveAt">{{ tt('再归档') }}：{{ person('rearchiveBy') }} {{ record.rearchiveAt }}</span>
      <span v-else>{{ tt('修改进行中——内容随保存实时更新，再归档审批后定格') }}</span>
    </div>
    <p v-if="record.reason">{{ tt('修改原因') }}：{{ record.reason }}</p>
    <table v-if="record.changes.length">
      <thead>
        <tr>
          <th style="width: 10%">{{ tt('类型') }}</th><th style="width: 24%">{{ tt('字段') }}</th>
          <th>{{ tt('原内容') }}</th><th>{{ tt('新内容') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(item, i) in record.changes" :key="i">
          <td>{{ tt(item.kind) }}</td><td>{{ item.label }}</td>
          <td class="before">{{ valueOfField(item.old) }}</td><td>{{ valueOfField(item.new) }}</td>
        </tr>
      </tbody>
    </table>
    <p v-else>{{ archive ? tt('本次保存未变更字段值') : tt('本次修改未变更头字段') }}</p>
    <div v-if="meta.addedRows || meta.removedRows || meta.changedRows" class="timeline">
      <strong>{{ tt('明细变化') }}</strong>
      <span v-for="item in counts" :key="item.label">
        {{ tt(item.label) }} {{ item.count || 0 }} {{ tt('行') }}
        <template v-if="item.samples?.length">（{{ item.samples.join('、') }}{{ item.count > item.samples.length ? '…' : '' }}）</template>
      </span>
    </div>
    <p v-if="meta.truncated">{{ tt('字段变化过多，仅显示前 80 条') }}</p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'

const props = defineProps({ record: { type: Object, required: true }, archive: Boolean })
const meta = computed(() => props.record.changeMeta)
const counts = computed(() => [
  { label: '新增', count: meta.value.addedRows, samples: meta.value.addedSamples },
  { label: '删除', count: meta.value.removedRows, samples: meta.value.removedSamples },
  { label: '修改', count: meta.value.changedRows },
])

function person(key) {
  return props.record[key + 'Name'] || props.record[key] || '—'
}

function valueOfField(value) {
  return value == null || value === '' ? '—' : value
}
</script>

<style scoped>
.changes { padding: 0 16px; overflow-wrap: anywhere; }
.timeline { display: flex; gap: 6px 16px; flex-wrap: wrap; }
table { width: 100%; table-layout: fixed; border-collapse: collapse; margin: 8px 0; }
th, td { border: 1px solid var(--el-border-color); padding: 6px; text-align: left; white-space: pre-wrap; }
th { background: var(--el-fill-color-light); }
.before { color: var(--el-text-color-secondary); }
</style>
