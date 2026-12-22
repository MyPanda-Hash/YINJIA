<template>
  <section class="report-chart" ref="container">
    <div class="scope">
      <span>{{ tt('共') }} {{ format(summary.count) }} {{ tt('条') }}</span>
      <span class="query-total">{{ tt('当前筛选总数量') }} <b>{{ format(summary.total) }}</b></span>
    </div>

    <div class="readout" aria-live="polite">
      <div class="metric"><span>{{ tt('日期') }}</span><b>{{ label(active.date) }}</b></div>
      <div class="metric"><span>{{ tt('产品编号') }}</span><b>{{ label(active.product) }}</b></div>
      <div class="people">
        <div class="person"><span>{{ tt('报工人') }}</span><span>{{ tt('报工数量') }}</span></div>
        <div class="names" :key="active.key" :style="{ minHeight: nameHeight + 'px' }">
          <div v-for="person in active.people" :key="person.name" class="person">
            <span><i class="dot" :style="{ background: color(person.name) }"></i>{{ label(person.name) }}</span>
            <b>{{ format(person.qty) }}</b>
          </div>
        </div>
      </div>
      <div class="metric group-total"><span>{{ tt('总数量') }}</span><b>{{ format(active.total) }}</b></div>
    </div>

    <div class="chart-heading">
      <strong>{{ tt('各产品报工量') }}</strong>
      <span class="hint">{{ tt('选择柱子查看各人报工数量') }}</span>
      <div v-if="groups.length > size" class="browse">
        <button type="button" :aria-label="tt('上一页')" :disabled="!start" @click="move(-1)">‹</button>
        <span>{{ start + 1 }}–{{ start + bars.length }} / {{ groups.length }}</span>
        <button type="button" :aria-label="tt('下一页')" :disabled="start + size >= groups.length" @click="move(1)">›</button>
      </div>
    </div>
    <div class="plot">
      <div class="axis" aria-hidden="true">
        <span v-for="tick in ticks" :key="tick.value" :style="{ bottom: tick.bottom + '%' }">{{ format(tick.value) }}</span>
      </div>
      <div class="columns">
        <span v-for="tick in ticks" :key="tick.value" class="grid-line" :class="{ zero: !tick.value }"
          :style="{ bottom: tick.bottom + '%' }"></span>
        <button v-for="(bar, i) in bars" :key="bar.group.key" type="button" class="column"
          :aria-pressed="bar.group === active" :aria-label="describe(bar.group)" :title="describe(bar.group)"
          @click="selected = start + i" @focus="selected = start + i">
          <span class="bar-value" :style="{ bottom: bar.top + '%' }">{{ format(bar.group.total) }}</span>
          <span v-for="part in bar.parts" :key="part.name" class="segment"
            :style="{ bottom: part.bottom + '%', height: part.height + '%', background: color(part.name) }"></span>
          <span class="caption">
            <b>{{ label(bar.group.product) }}</b>
            <span>{{ label(bar.group.date) }}</span>
            <span class="who">
              <i class="dot" :style="{ background: color(bar.parts[0].name) }"></i>{{ label(bar.parts[0].name) }}
              <template v-if="bar.parts.length > 1"> +{{ bar.parts.length - 1 }}</template>
            </span>
          </span>
        </button>
      </div>
    </div>

    <div v-if="days.length > 1" class="history">
      <div class="chart-heading">
        <strong>{{ tt('每日报工总量') }}</strong>
        <span class="day-total">{{ label(day.date) }} · {{ format(day.total) }}</span>
        <select :aria-label="tt('选择日期')" :value="active.dayIndex" @change="jump(Number($event.target.value))">
          <option v-for="(item, i) in days" :key="item.date" :value="i">{{ label(item.date) }}</option>
        </select>
      </div>
      <div class="timeline">
        <button v-for="(item, i) in days" :key="item.date" type="button" :tabindex="-1"
          :title="label(item.date) + ' · ' + format(item.total)" :aria-pressed="day === item"
          :aria-label="label(item.date) + ' · ' + format(item.total)" @click="jump(i)">
          <span :style="dayStyle(item.total)"></span>
        </button>
      </div>
      <div class="ends"><span>{{ label(days[0].date) }}</span><span>{{ label(days.at(-1).date) }}</span></div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { tt } from '@/i18n'
import { reportTimeline, stackReportBars } from './workReportSummary.js'

// 每次打开时由父组件加载一份新的非空汇总。选柱、切日期均只读这份数据。
const props = defineProps({ summary: { type: Object, required: true } })
const { days, groups, colors } = reportTimeline(props.summary.rows)
const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format
const label = value => value || tt('未填写')
const palette = ['#168678', '#5475c4', '#d78b26', '#9967bd', '#cb6162', '#358bac', '#77953d', '#ad694c']
function color(name) {
  const index = colors.get(name)
  return palette[index] ?? `hsl(${Math.round(index * 137.508) % 360} 54% 46%)`
}
function describe(group) {
  return [label(group.date), label(group.product), ...group.people.map(p => label(p.name) + ' ' + format(p.qty)),
    tt('总数量') + ' ' + format(group.total)].join(' · ')
}

const container = ref(null)
const size = ref(8)
const selected = ref(groups.length - 1)
const active = computed(() => groups[selected.value])
const day = computed(() => days[active.value.dayIndex])
const start = ref(Math.max(0, groups.length - size.value))
const plot = computed(() => stackReportBars(groups.slice(start.value, start.value + size.value)))
const bars = computed(() => plot.value.bars)
const ticks = computed(() => plot.value.ticks)
// 组内人数不同，切换柱子时仍保持图的位置不动。
const nameHeight = computed(() => Math.min(3, Math.max(...bars.value.map(b => b.parts.length))) * 26 - 6)
const clamp = i => Math.max(0, Math.min(i, groups.length - size.value))
function move(direction) {
  start.value = clamp(start.value + direction * size.value)
  selected.value = direction < 0 ? start.value : start.value + size.value - 1
}
function jump(i) {
  selected.value = days[i].start
  start.value = clamp(selected.value)
}
let observer
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width
    if (!width) return
    size.value = Math.max(1, Math.min(8, Math.floor((width - 80) / 114)))
    start.value = clamp(Math.max(start.value, selected.value - size.value + 1))
  })
  observer.observe(container.value)
})
onUnmounted(() => observer?.disconnect())

const low = days.reduce((n, d) => Math.min(n, d.total), 0)
const high = days.reduce((n, d) => Math.max(n, d.total), 0)
function dayStyle(qty) {
  const unit = 100 / (high - low || 1)
  return { bottom: (Math.min(0, qty) - low) * unit + '%', height: Math.abs(qty) * unit + '%' }
}
</script>

<style scoped>
.report-chart {
  color: var(--t-text-1);
  font-variant-numeric: tabular-nums;
  padding: 0 8px 4px;
  --caption: 76px;
}
.scope, .chart-heading, .browse, .ends {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
}
.scope, .ends { justify-content: space-between; }
.scope, .hint, .ends, .browse, .day-total { color: var(--t-text-2); font-size: 13px; }
.query-total b { margin-left: 6px; color: var(--t-text-1); font-size: 18px; }
.readout {
  display: grid;
  grid-template-columns: 1.1fr 1.2fr 2fr 1fr;
  gap: 16px;
  align-items: start;
  margin: 12px 0 18px;
  padding: 16px 18px;
  border: 1px solid var(--t-border);
  border-radius: 8px;
  background: var(--t-content-bg);
  overflow-wrap: anywhere;
}
.metric, .person { display: grid; gap: 9px; }
.metric > span, .people > .person { color: var(--t-text-2); font-size: 13px; }
.metric b { font-size: 17px; }
.person { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.person > :last-child, .group-total { text-align: right; }
.group-total b { font-size: 24px; line-height: 1; color: var(--t-primary); }
.names { display: grid; align-content: start; gap: 6px; max-height: 80px; overflow: auto; margin-top: 9px; }
.names .person { align-items: baseline; font-size: 15px; line-height: 20px; }
.dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; }
.chart-heading strong { font-size: 15px; }
button, select { cursor: pointer; font: inherit; color: inherit; }
button { border: 0; background: transparent; padding: 0; }
button:focus-visible, select:focus-visible { outline: 2px solid var(--t-primary); outline-offset: 1px; }
.browse, select { margin-left: auto; }
.browse { flex-wrap: nowrap; gap: 10px; }
.browse button, select {
  border: 1px solid var(--t-border);
  background: var(--t-card-bg);
  border-radius: 5px;
  height: 30px;
}
.browse button { width: 30px; font-size: 21px; line-height: 1; }
.browse button:hover:enabled { background: var(--t-hover-bg); color: var(--t-primary); }
.browse button:disabled { opacity: .38; cursor: default; }
.plot {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  column-gap: 10px;
  margin: 35px 0 calc(var(--caption) + 10px);
  height: clamp(156px, 29vh, 310px);
}
.columns { display: flex; position: relative; }
.axis { display: grid; justify-items: end; color: var(--t-text-2); font-size: 12px; }
.axis span { position: relative; grid-area: 1/1; align-self: end; transform: translateY(50%); }
.grid-line { position: absolute; inset-inline: 0; border-bottom: 1px dashed var(--t-border); }
.grid-line.zero { border-bottom-style: solid; }
.column { position: relative; flex: 1 1 0; min-width: 0; }
.column::before {
  content: '';
  position: absolute;
  inset: -26px 3px calc(-1 * var(--caption));
  border-radius: 6px;
}
.column:hover::before { background: var(--t-hover-bg); opacity: .52; }
.column[aria-pressed=true]::before { background: var(--el-color-primary-light-9); opacity: .68; }
.column[aria-pressed=true] .bar-value, .column[aria-pressed=true] .caption b { color: var(--t-primary); }
.bar-value, .segment, .caption { position: absolute; left: 50%; transform: translateX(-50%); }
.segment { width: min(48px, 53%); border-radius: 2px; }
.bar-value { padding-bottom: 5px; width: 100%; font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
.caption {
  top: calc(100% + 9px);
  width: calc(100% - 12px);
  display: grid;
  gap: 3px;
  font-size: 12px;
  color: var(--t-text-2);
}
.caption b, .caption span { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.caption b { color: var(--t-text-1); font-size: 14px; }
.who .dot { width: 7px; height: 7px; margin-right: 4px; }
.history { padding-top: 12px; border-top: 1px solid var(--t-border); }
select { font-size: 13px; padding: 0 6px; }
.timeline { display: flex; height: 54px; margin: 10px 0 6px; background: var(--t-content-bg); }
.timeline button { flex: 1 1 0; min-width: 0; position: relative; }
.timeline span {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  background: var(--t-primary);
  opacity: .38;
  width: min(90%, 40px);
}
.timeline button:hover span, .timeline button[aria-pressed=true] span { opacity: 1; }
.timeline button[aria-pressed=true] { box-shadow: inset 0 -2px var(--t-primary); background: var(--t-hover-bg); }
.ends { font-size: 12px; }
@media (max-width: 840px) {
  .report-chart { padding: 0; }
  .readout { grid-template-columns: 1fr 1fr; padding: 12px; gap: 12px; }
  .people { grid-column: 1/-1; grid-row: 2; }
  .group-total { grid-column: 1/-1; display: flex; align-items: center; justify-content: space-between; }
  .hint { display: none; }
  .metric b { font-size: 15px; }
  .group-total b { font-size: 20px; }
}
</style>
