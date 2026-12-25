<template>
  <div class="wb-left">
    <div class="wb-left-head">{{ tt('工序/工艺') }} / {{ tt('生产线') }}</div>
    <!-- 按工序/工艺分组(2026-10-05,依《新系统产线命名.xlsx》):分发维度=生产线,功能分组=成型/切炭/组装 -->
    <template v-for="g in lineGroups" :key="g.车间">
      <div class="wb-shop-group">{{ tt(g.车间) }}<span class="wb-shop-cnt">{{ g.lines.length }}</span></div>
      <div v-for="l in g.lines" :key="l.生产线" class="wb-line"
           :class="{ active: currentLine === l.生产线, off: l.停用 }" @click="emit('select', l)">
        <div class="wb-line-name">
          <!-- 勾选只统计所选生产线，不切换右侧明细。 -->
          <span class="wb-line-pick" @click.stop>
            <el-checkbox size="small" :model-value="pickedLines.includes(l.生产线)"
                         :title="tt('勾选车间查看所选车间合计，明细表仍按当前生产线合计')"
                         @change="(v) => toggleLine(l.生产线, v)" />
          </span>
          {{ l.生产线 }}
          <span v-if="l.停用" class="wb-tag off-line">{{ tt('停用') }}</span>
        </div>
        <div class="wb-line-row">
          <span class="wb-qty" :title="tt('本线未完工任务的计划数量合计')">{{ num(lineQty(l)) }}</span>
          <!-- 今日已排/日产能(2026-10-31):只显示、不拦截;未配产能的线明确写"未配",不显示 0 -->
          <span v-if="Number(l.日产能 || 0) > 0" class="wb-daycap"
                :class="{ over: l.今日余量 != null && Number(l.今日余量) < 0 }"
                :title="tt('今日已排/日产能/今日余量')">
            {{ num(l.今日已排) }}/{{ num(l.日产能) }}
          </span>
          <span v-else class="wb-daycap unset" :title="tt('产线档案未配日产能')">{{ tt('未配产能') }}</span>
        </div>
        <!-- 次行(2026-11-12):本线已报完工量 · 本线未完工量,与主数字同一批行(11px 灰字,210px 栏内单行省略) -->
        <div v-if="lineFlowText(l)" class="wb-line-sub"
             :title="tt('已报完工量和剩余量仅统计当前线的未完工任务')">{{ lineFlowText(l) }}</div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { tt } from '@/i18n'
import { qtyText } from '@/business/dayPlan'
import { lineQty } from '@/business/woBoardSummary'

const props = defineProps({ lines: Array, currentLine: String })
const pickedLines = defineModel('pickedLines', { type: Array, required: true })
const emit = defineEmits(['select'])
const num = value => qtyText(value) || '0'

const lineGroups = computed(() => {
  const m = new Map()
  for (const l of props.lines) {
    const k = l.产线分组 ? `${l.生产车间}·${l.产线分组}` : (l.生产车间 || '未归类')
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(l)
  }
  return [...m.entries()].map(([车间, lines]) => ({ 车间, lines }))
})

function lineFlowText(l) {
  const parts = []
  const done = l['本线已报完工量']
  const left = l['本线未完工量']
  if (done !== undefined && done !== null && done !== '') parts.push(`${tt('已报')} ${num(done)}`)
  if (left !== undefined && left !== null && left !== '') parts.push(`${tt('未完工')} ${num(left)}`)
  return parts.join(' · ')
}

function toggleLine(name, checked) {
  const s = new Set(pickedLines.value)
  if (checked) s.add(name)
  else s.delete(name)
  pickedLines.value = [...s]
}
</script>

<style scoped>
.wb-left { width: 210px; flex: none; background: #fff; border: 1px solid #e4e7ed; border-radius: 4px; overflow: auto; }
.wb-left-head { padding: 8px 10px; font-weight: 600; font-size: 13px; color: #116a5b; border-bottom: 1px solid #e4e7ed; }
.wb-line { padding: 6px 10px; border-bottom: 1px dashed #ebeef5; cursor: pointer; }
.wb-line:hover { background: #f5f7fa; }
.wb-line.active { background: #e6f3ef; }
.wb-line.off .wb-line-name { color: #909399; }
.wb-line-name { font-size: 12px; color: #303133; font-weight: 600; display: flex; align-items: center; gap: 6px; }
/* 左侧每行「勾选车间」复选框(2026-11-20):只影响跨车间合计,不切换右侧明细;
   去掉 el-checkbox 默认的 30px 右外边距,别把线名挤到下一行 */
.wb-line-pick { display: inline-flex; align-items: center; flex: none; }
.wb-line-pick :deep(.el-checkbox) { margin-right: 0; height: auto; }
.wb-line-pick :deep(.el-checkbox__label) { display: none; }
/* 左侧行次行「已报 X · 未完工 Y」(2026-11-12):11px 灰字;左栏固定 210px ⇒ 单行省略,
   长数字(如 12345)也不换行、不横向撑破;字段缺失时模板整行不渲染 */
.wb-line-sub { margin-top: 1px; font-size: 11px; color: #909399; line-height: 1.3;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* 左侧行:主数字(=本线排产数量) + 今日已排/日产能小标签;窄栏放不下时换行,不溢出 */
.wb-line-row { display: flex; align-items: center; justify-content: space-between; gap: 2px 6px; flex-wrap: wrap; margin-top: 2px; }
.wb-tag { font-size: 11px; padding: 0 6px; border-radius: 3px; cursor: pointer; }
.wb-tag.off-line { background: #909399; color: #fff; cursor: default; }
.wb-qty { font-weight: 600; color: #303133; font-size: 12px; font-variant-numeric: tabular-nums; }
.wb-shop-group { padding: 6px 10px 2px; font-size: 12px; font-weight: 600; color: #116a5b; background: #f5f7fa; display: flex; justify-content: space-between; }
.wb-shop-cnt { color: #909399; font-weight: 400; }
.wb-daycap { font-size: 11px; color: #909399; }
.wb-daycap.over { color: #f56c6c; font-weight: 700; }
.wb-daycap.unset { color: #c0c4cc; }
</style>
