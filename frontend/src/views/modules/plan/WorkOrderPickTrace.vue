<template>
  <section class="pick-trace">
    <p v-if="!rows.length" class="pick-note">{{ tt('暂无领料申请或收发记录') }}</p>
    <template v-else>
      <p class="pick-note">{{ tt('点击物料行查看申请、发料和退料明细。实发含待审发料，已退只计已审核退料。') }}</p>
      <el-table ref="table" :data="rows" class="pick-summary" size="small" max-height="540" border @row-click="toggle">
        <el-table-column type="expand" width="40">
          <template #default="{ row }">
            <div class="pick-history">
              <el-table :data="row.过程明细" size="small" border :empty-text="tt('暂无过程明细')">
                <el-table-column :label="tt('类型')" min-width="86">
                  <template #default="{ row: entry }">{{ tt(entry.类型) }}</template>
                </el-table-column>
                <el-table-column :label="tt('单据编号')" min-width="146">
                  <template #default="{ row: entry }">
                    <span>{{ entry.单据编号 || (entry.申请ID ? tt('申请记录 #{n}').replace('{n}', entry.申请ID) : '—') }}</span>
                    <small v-if="entry.来源领料单号 && entry.来源领料单号 !== entry.单据编号">
                      {{ tt('来源领料单号') }} {{ entry.来源领料单号 }}
                    </small>
                  </template>
                </el-table-column>
                <el-table-column :label="tt('批次与轮次')" min-width="110">
                  <template #default="{ row: entry }">
                    {{ batchRound(entry) }}
                  </template>
                </el-table-column>
                <el-table-column :label="tt('物料编码')" min-width="126">
                  <template #default="{ row: entry }">
                    {{ entry.物料编码 || row.物料编码 }}
                    <small v-if="entry.物料编码 && entry.物料编码 !== row.物料编码" class="pick-flag">
                      {{ tt('替代物料') }} {{ entry.物料名称 }}
                    </small>
                  </template>
                </el-table-column>
                <el-table-column :label="tt('数量')" min-width="88" align="right">
                  <template #default="{ row: entry }">{{ quantity(entry.数量) }} {{ row.计量单位 }}</template>
                </el-table-column>
                <el-table-column :label="tt('仓库及批号')" min-width="130">
                  <template #default="{ row: entry }">{{ [entry.仓库, entry.批号].filter(Boolean).join(' · ') || '—' }}</template>
                </el-table-column>
                <el-table-column :label="tt('状态')" min-width="100">
                  <template #default="{ row: entry }">{{ tt(entry.状态) || '—' }}</template>
                </el-table-column>
                <el-table-column :label="tt('操作时间')" prop="时间" min-width="144" />
              </el-table>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="tt('工单行号')" min-width="72" align="center">
          <template #default="{ row }">{{ row.工单行号 || tt('整单') }}</template>
        </el-table-column>
        <el-table-column :label="tt('领料类型')" min-width="82">
          <template #default="{ row }">{{ tt(row.领料类型 || '未分类') }}</template>
        </el-table-column>
        <el-table-column :label="tt('物料编码')" min-width="124">
          <template #default="{ row }">
            <button type="button" class="pick-code" :title="tt('查看申请、发料和退料明细')"
              @click.stop="table.toggleRowExpansion(row)">{{ row.物料编码 || '—' }}</button>
          </template>
        </el-table-column>
        <el-table-column :label="tt('物料名称')" min-width="144">
          <template #default="{ row }">
            {{ row.物料名称 || '—' }}
            <small v-if="row.规格型号">{{ row.规格型号 }}</small>
          </template>
        </el-table-column>
        <el-table-column :label="tt('单位')" prop="计量单位" min-width="58" />
        <el-table-column :label="tt('申请数量')" min-width="96" align="right">
          <template #default="{ row }">{{ quantity(row.申请数量) }}</template>
        </el-table-column>
        <el-table-column :label="tt('实发数量')" min-width="114" align="right">
          <template #default="{ row }">
            {{ quantity(row.实发数量) }}
            <small v-if="row.待审发料数量 > 0" class="pick-flag">{{ tt('含待审 {n}').replace('{n}', quantity(row.待审发料数量)) }}</small>
          </template>
        </el-table-column>
        <el-table-column :label="tt('已退数量')" min-width="114" align="right">
          <template #default="{ row }">
            {{ quantity(row.已退数量) }}
            <small v-if="row.待审退料数量 > 0" class="pick-flag">{{ tt('另有 {n} 待审').replace('{n}', quantity(row.待审退料数量)) }}</small>
          </template>
        </el-table-column>
        <el-table-column :label="tt('待发数量')" min-width="114" align="right">
          <template #default="{ row }">
            <strong :class="{ 'pick-due': row.待发数量 > 0 }">{{ quantity(row.待发数量) }}</strong>
            <small v-if="row.已结未发数量 > 0">{{ tt('已结未发 {n}').replace('{n}', quantity(row.已结未发数量)) }}</small>
          </template>
        </el-table-column>
      </el-table>
      <p class="pick-note">{{ tt('待发按每批申请分别计算，手工结单后不再待发，退料不增加待发数量。') }}</p>
    </template>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { tt } from '@/i18n'
import { fmtQty } from '@/business/mobilePick'

defineProps({ rows: { type: Array, required: true } })
const table = ref()

function toggle(row, column) {
  if (column?.type !== 'expand') table.value.toggleRowExpansion(row)
}

// 历史单据缺少申请量时显示“—”，有数量时沿用手机端四位小数。
const quantity = value => value == null || value === '' || !Number.isFinite(Number(value)) ? '—' : fmtQty(value)

function batchRound(entry) {
  return [
    entry.批次号 > 0 && tt('第{n}批').replace('{n}', entry.批次号),
    entry.轮次 > 0 && tt('第{n}轮').replace('{n}', entry.轮次),
  ].filter(Boolean).join(' · ') || '—'
}
</script>

<style scoped>
.pick-note { margin: 5px 0; font-size: 12px; line-height: 1.55; color: var(--el-text-color-regular); }
.pick-summary { font-variant-numeric: tabular-nums; }
.pick-summary :deep(.el-table__row) { cursor: pointer; }
.pick-summary :deep(.el-table__expanded-cell) { padding: 0; }
.pick-summary :deep(.cell) { word-break: normal; overflow-wrap: anywhere; }
.pick-history { padding: 8px 12px 8px 36px; background: var(--el-fill-color-lighter); }
.pick-history :deep(.el-table__row) { cursor: default; }
.pick-code { background: none; border: 0; padding: 0; color: #1e6fb8; cursor: pointer; font: inherit; text-align: left; overflow-wrap: anywhere; }
.pick-summary small { display: block; font-size: 12px; color: var(--el-text-color-secondary); }
.pick-summary .pick-flag { color: #995500; }
.pick-due { color: #b54912; }
</style>
