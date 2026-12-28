<template>
  <!-- 左侧「单据选择」栏(对齐 PANDA 暂收入库单选择):模糊搜索框 + 顶/底翻页条 + 小表格(列按单据配置:
       首列单号/次列日期/末列审核状态标签,中间列由挂载方挑重要字段),
       点行切换右侧当前单据(数据=当前页单据列表镜像,过滤纯前端)。
       表格 width:100% + min-width:max-content(拖宽跟随/拖窄出横向滚动条),全格 nowrap 无交叉。 -->
  <!-- 2026-12-02(第二轮用户口径):「我需要的是左边这个能够完全显示出来,而不是点展开按钮。
       需要下面滑动很麻烦」⇒ 栏宽由 fitOnce 按**表格真实内容宽**自动拟合(maxAllowedW 上限 = 窗口宽 62%),
       列表自己就宽到把所有列显示完;先后加过的「⤢ 展开大窗」按钮已按用户要求**删除**。 -->
  <div v-if="!collapsed" ref="railEl" class="doc-select-rail" :style="{ width: width + 'px' }">
    <div class="dsr-head">
      <span class="dsr-title" :title="title">{{ title }}</span>
      <span class="dsr-coll" :title="tt('收起')" @click="$emit('toggle')">«</span>
    </div>
      <!-- 单据状态页签(2026-11-10 出货检验单用户口径):「未完成 / 已完成 / 全部」三段,
           **顺序与默认项由挂载方传的 tabs 决定**(数组顺序即渲染顺序,首项 = 打开页面默认选中);
           由挂载方传 tabs 才渲染(未传 = 本组件与从前一模一样,其他页面的左栏零变化);
           label 以中文原文下发、此处走 tt() 出译名(同表格列头口径)。
           过滤是**后端**做的(分页 50 条/页,前端只过滤当前页等于骗人),本组件只上报点了哪个键。 -->
    <div v-if="tabs.length" class="dsr-tabs">
      <button
        v-for="t in tabs"
        :key="t.key"
        type="button"
        class="dsr-tab"
        :class="{ active: t.key === activeTab }"
        @click="$emit('tab', t.key)"
      >{{ tt(t.label) }}</button>
    </div>
    <div class="dsr-filters">
      <!-- 模糊搜索(2026-09-20):**全库**搜——关键字上抛 PanelxList 走后端 keyword LIKE,跨页命中;
           不在本组件内过滤,故「共有数据」显示的就是命中张数(原部门下拉已按用户口径删除) -->
      <div class="dsr-kw">
        <el-input v-model="kw" size="small" clearable :placeholder="tt('模糊搜索')" @keyup.enter="apply" @clear="apply" />
        <el-button size="small" type="primary" plain @click="apply">{{ tt('查找') }}</el-button>
      </div>
      <!-- 日期范围(2026-12-07 用户口径「供应商打印:做个过滤,可以只看某个时间段的单据,并且固定下来」):
           只有挂载方传 dateFilter 才渲染(其余面板左栏与改动前完全一致);过滤在**后端**做 ——
           关键字上抛 parent,这里只负责选与上报。清空 = 该端不设边界(截止留空 = 至今)。 -->
      <div v-if="dateFilter" class="dsr-date">
        <el-date-picker
          v-model="dateRange"
          type="daterange"
          size="small"
          value-format="YYYY-MM-DD"
          :start-placeholder="tt('开始日期')"
          :end-placeholder="tt('结束日期')"
          :clearable="true"
          unlink-panels
          @change="onDateChange"
        />
      </div>
      <div class="dsr-count">
        <span class="dsr-count-text">
          {{ tt('共有数据: {n} 条').replace('{n}', String(total)) }}
          <span v-if="keyword" class="dsr-count-sub">（{{ tt('模糊搜索') }}: {{ keyword }}）</span>
        </span>
        <!-- 列表排序(2026-12-03 用户口径「可以选择未处理的先排序再按时间排序还是正常按时间顺序排序」):
             只在父组件传了 sortOptions 时才出现(= 参与转ERP链的单据);选了即上抛,由父组件重取列表。
             文案全部走 tt(),中文原文即键。 -->
        <el-select
          v-if="sortOptions.length"
          :model-value="sortMode"
          class="dsr-sort"
          size="small"
          :title="tt('列表排序方式')"
          @change="(v) => emit('sort', v)"
        >
          <el-option v-for="o in sortOptions" :key="o.key" :label="tt(o.label)" :value="o.key" />
        </el-select>
      </div>
      <!-- 勾选摘要(2026-10-31 批量生单):「勾了哪几张」必须一眼看见,否则多页翻着勾很容易糊 -->
      <div v-if="selectable" class="dsr-picked">
        <span>{{ tt('已勾选') }} <b>{{ checked.length }}</b> {{ tt('张') }}</span>
        <el-button v-if="checked.length" link type="primary" size="small" @click="$emit('checkAll', { nos: checked, checked: false })">{{ tt('清空') }}</el-button>
      </div>
    </div>
    <!-- 翻页条(选择栏**上方**唯一一条,2026-09-20):整页翻 50 条/页,与左栏内容同一数据源(后端分页页号) -->
    <DocRailPager
      :page-no="pageNo" :page-count="pageCount" :from="rangeFrom" :to="rangeTo" :total="total"
      @go="(p) => $emit('page', p)"
    />
    <div class="dsr-grid">
      <table ref="tableEl">
        <thead>
          <tr>
            <!-- 勾选列(2026-10-31):「批量生单」靠它挑来源单 —— 全选框只作用于**本页**,
                 跨页勾选由父组件按单号保留(checked) -->
            <th v-if="selectable" class="dsr-check">
              <el-checkbox
                :model-value="allOnPage"
                :indeterminate="someOnPage && !allOnPage"
                :disabled="!pageNos.length"
                :title="tt('全选本页')"
                @change="(v) => $emit('checkAll', { nos: pageNos, checked: v })"
              />
            </th>
            <th v-for="c in cols" :key="c.label" :class="c.align === 'center' ? 'a-center' : 'a-left'" :style="cellStyle(c)">{{ tt(c.label) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in viewRows"
            :key="r.key"
            :class="{ active: r.no === currentNo }"
            @click="$emit('select', r.idx)"
          >
            <td v-if="selectable" class="dsr-check" @click.stop>
              <el-checkbox
                :model-value="checked.includes(r.no)"
                :disabled="!r.no"
                @change="(v) => $emit('check', { no: r.no, checked: v })"
              />
            </td>
            <td
              v-for="(c, ci) in cols"
              :key="c.label"
              :class="[c.align === 'center' ? 'a-center' : 'a-left', { 'dsr-no': c.no }]"
              :style="cellStyle(c)"
              :title="r.titles[ci] || r.cells[ci]"
            >
              <span v-if="c.tag && r.cells[ci]" class="dsr-tag" :class="tagClass(r.cells[ci])">{{ tt(r.cells[ci]) }}</span>
              <button v-else-if="c.onClick && String(r.cells[ci]).trim()" type="button" class="dsr-link"
                      @click.stop="c.onClick(rows[r.idx])">{{ r.cells[ci] }}</button>
              <template v-else>{{ r.cells[ci] }}</template>
            </td>
          </tr>
          <tr v-if="!viewRows.length">
            <td :colspan="cols.length + (selectable ? 1 : 0)" class="dsr-empty">{{ tt('暂无数据') }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <!-- 2026-09-20 用户口径:翻页条只留选择栏**上方**那一条,底部这条删除(不再需要) -->
    <div class="dsr-resizer" :title="tt('拖动调整宽度')" @mousedown.prevent="startDrag"></div>
  </div>
  <div v-else class="doc-select-rail coll" :title="title" @click="$emit('toggle')">»</div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { tt } from '@/i18n'
import DocRailPager from './DocRailPager.vue'

const props = defineProps({
  title: { type: String, default: '' },
  /** 当前页单据列表(PanelxList list,行键=中文标签) */
  rows: { type: Array, default: () => [] },
  /** 当前单据编号(高亮) */
  currentNo: { type: String, default: '' },
  collapsed: { type: Boolean, default: false },
  /** 单据总张数(后端 totalSize,全量而非本页)——「共有数据」与页码都按它算 */
  total: { type: Number, default: 0 },
  /** 当前页号(1 基,= 后端 pageNo) */
  pageNo: { type: Number, default: 1 },
  /** 每页条数(整页翻的步长,当前 50) */
  pageSize: { type: Number, default: 50 },
  /** 生效中的模糊搜索关键字(后端 keyword;显示用,父组件是唯一真源) */
  keyword: { type: String, default: '' },
  /** 列配置(按单据定制):[{label, keys(候选行键,取首个非空), align, tag(状态标签), no(单号样式)}];
   *  约定首列=单号、次列=日期、末列=审核状态(tag),中间列由挂载方按单据挑重要字段 */
  columns: { type: Array, default: null },
  /** 勾选列(2026-10-31「批量生单」):为真时每行一个勾选框 + 表头全选本页;
   *  勾选状态由父组件按**单号**保管(翻页/切单据都不丢),本组件只负责展示与上报 */
  selectable: { type: Boolean, default: false },
  /** 已勾选的单号(PanelxList 是唯一真源) */
  checked: { type: Array, default: () => [] },
  /** 左栏顶部状态页签(2026-11-10 出货检验单):[{ key, label }],label 是**中文原文**,渲染时走 tt()。
   *  默认空数组 ⇒ 不渲染页签条,其他面板的左栏与改动前完全一致(用户口径「不要修改其他页面的这个组件」)。
   *  过滤在后端做:页签键只是上抛给挂载方,由挂载方带进 condition 控制键(见 PanelxList 的 _statusTab)。 */
  tabs: { type: Array, default: () => [] },
  /** 当前生效的页签键('all' = 全部/不过滤);父组件是唯一真源 */
  activeTab: { type: String, default: 'all' },
  /** 列表排序方式(2026-12-03):'time' = 时间倒序(缺省) / 'pending' = 未处理优先。
   *  排序由**后端**执行(见 PanelxList.load 的 params.sortMode),本组件只负责选与上报。 */
  sortMode: { type: String, default: 'time' },
  /** 排序选项 [{ key, label }]:**空数组 = 不渲染排序下拉**(= 本面板没有这个能力位,
   *  如不合格品处理单/各类检验单 —— 它们没有「是否已转ERP」,未处理优先无从谈起)。
   *  label 是中文原文,渲染走 tt()。 */
  sortOptions: { type: Array, default: () => [] },
  /** 左栏「日期范围」过滤(2026-12-07 供应商采购打印):为真才渲染那行日期选择器。
   *  默认 false ⇒ 其他面板的左栏与改动前完全一致(用户口径「不要修改其他页面的这个组件」)。 */
  dateFilter: { type: Boolean, default: false },
  /** 生效中的起始日期(yyyy-MM-dd;空 = 不设下界) */
  dateFrom: { type: String, default: '' },
  /** 生效中的截止日期(yyyy-MM-dd;空 = 至今,不设上界) */
  dateTo: { type: String, default: '' },
})
const emit = defineEmits(['select', 'toggle', 'page', 'search', 'check', 'checkAll', 'tab', 'sort', 'date-change'])

/** 总页数:按总张数与每页条数算,至少 1 页 */
const pageCount = computed(() => Math.max(1, Math.ceil((props.total || 0) / Math.max(1, props.pageSize))))
/** 本页首/末条的全局序号(展示「1-50 / 59」) */
const rangeFrom = computed(() => (props.rows.length ? (props.pageNo - 1) * props.pageSize + 1 : 0))
const rangeTo = computed(() => (props.rows.length ? rangeFrom.value + props.rows.length - 1 : 0))

// 单号候选键(2026-12-03 补 工艺路线编码:ROUTE 面板的编号列叫工艺路线编码,不是「编号」)
const noOf = (row) => String(row['编号'] || row['单据编号'] || row['单号'] || row['工艺路线编码'] || '')

/** 兜底列(未传 columns 时):单号/日期/往来单位/审核状态(「部门」列 2026-09-20 去掉:
 *  实测多数面板该列恒空,带左栏的面板已各自指定中间列) */
const DEFAULT_COLUMNS = [
  { label: '单号', keys: ['编号', '单据编号', '单号'], align: 'left', no: true },
  { label: '日期', keys: ['日期', '单据日期'], align: 'left' },
  { label: '供应商', keys: ['供应商', '客户'], align: 'left' },
  { label: '审核状态', keys: ['单据状态'], align: 'center', tag: true },
]
const cols = computed(() => (props.columns && props.columns.length ? props.columns : DEFAULT_COLUMNS))
/** 列的单元格样式:目前只有「单格最大宽」一档(见 docRailDetail.RAIL_DETAIL_CLAMP_PX)——
 *  明细派生列(物料编码/物料名称)一张单挂多个物料时是「A / B」并排,不夹会把左栏撑出横向滚动条。
 *  夹掉的文字在 title(悬停)里仍是全量。 */
function cellStyle(c) {
  return c && c.clampPx ? { maxWidth: c.clampPx + 'px' } : null
}
const colValue = (row, c) => {
  // derive 列:值由挂载方函数从行派生(如转ERP状态:行上无现成字段,由 ERP单号/是否已转ERP 推出)
  if (typeof c.derive === 'function') return c.derive(row) ?? ''
  for (const k of c.keys || [c.label]) {
    const v = row[k]
    if (v !== undefined && v !== null && String(v).trim() !== '') return v
  }
  return ''
}

const kw = ref(props.keyword || '')
/** 外部(父组件)改动关键字时同步输入框:切面板/清空/查询弹窗重置都要跟随 */
watch(() => props.keyword, (v) => { if (String(v || '') !== (kw.value || '').trim()) kw.value = String(v || '') })
/** 点「查找」/回车:关键字上抛,由父组件走后端全库模糊搜索(本组件不再本地过滤) */
function apply() { emit('search', (kw.value || '').trim()) }

/** 本地日期(yyyy-MM-dd):「至今」在日期控件里显示成**今天**(用户口径「2026-1-1 到现在」),
 *  但上抛时仍回空串 —— 存的是"不限",过一天不会变成过期范围。 */
function localToday() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const dateRange = ref([props.dateFrom || null, props.dateTo || localToday()])
watch(() => [props.dateFrom, props.dateTo], ([f, t]) => {
  const cur = dateRange.value || []
  const want = [f || null, t || localToday()]
  if (String(cur[0] || '') !== String(want[0] || '') || String(cur[1] || '') !== String(want[1] || '')) {
    dateRange.value = want
  }
})
function onDateChange(v) {
  const arr = Array.isArray(v) ? v : []
  const from = arr[0] ? String(arr[0]) : ''
  const toRaw = arr[1] ? String(arr[1]) : ''
  // 截止 = 今天 ⇒ 视为「至今」(回空串),这样默认范围永远是"到今天"而不是写死某一天
  const to = toRaw && toRaw !== localToday() ? toRaw : ''
  emit('date-change', [from, to])
}

/** 行视图:仅做"行契约→单元格"映射(idx 保持指向 props.rows,点行回传原始下标) */
const viewRows = computed(() => props.rows.map((row, idx) => ({
  key: noOf(row) + '#' + idx,
  idx,
  no: noOf(row),
  cells: cols.value.map((c) => colValue(row, c)),
  // 悬停提示:列可给 titleFor(「采购订单号」格里只印第一个号 + `...`,悬停仍能看到全部号);
  // 没给就回落格子文字 —— 与改动前完全一致,其他列/其他面板零变化。
  titles: cols.value.map((c) => (typeof c.titleFor === 'function' ? c.titleFor(row) : null)),
})))

/** 本页可勾的单号(空单号不参与 —— 勾了也没法拿去生单) */
const pageNos = computed(() => viewRows.value.map((r) => r.no).filter(Boolean))
/** 本页是否已全勾 / 有部分勾(表头全选框的两态) */
const allOnPage = computed(() => pageNos.value.length > 0 && pageNos.value.every((no) => props.checked.includes(no)))
const someOnPage = computed(() => pageNos.value.some((no) => props.checked.includes(no)))

/** 状态标签色彩(沿用系统制造绿体系:主色=已审核,青蓝=已完成(与已审核区分),
 *  中性灰=草稿,琥珀=流转中,红=作废/驳回) */
const TAG_OK = ['已生单', '已审核', '已归档', '生产中', '已完工', '已关闭', '已审批', '已通过', '已转']
/** 已完成(金蝶自动关单):与「已审核」同为正常终态,但语义是"做完了",用青蓝一眼区分 */
const TAG_DONE = ['已完成']
const TAG_PENDING = ['部分生单', '会签中', '审批中', '待二级审批', '待批准', '修改中', '删除申请中', '修改申请中', '提交审批']
const TAG_DANGER = ['已作废', '已中止', '已终止', '审批驳回', '驳回']
function tagClass(status) {
  const s = String(status || '')
  if (TAG_DONE.includes(s)) return 'done'
  if (TAG_OK.includes(s)) return 'ok'
  if (TAG_DANGER.includes(s)) return 'danger'
  if (TAG_PENDING.includes(s)) return 'pending'
  return 'draft'
}

// ---- 拖拽调宽:只改本栏外层宽度;表格 width:100% + min-width:max-content ——
// 面板拖宽时表格跟随一起变宽(列同步伸展),拖窄到自然宽以下时容器出横向滚动条。
// 宽度不做任何持久化(不写 localStorage):每次进页面按内容量一次即可。
const MIN_W = 200
const DEFAULT_W = 320 // 量出自然宽之前的兜底值
const width = ref(DEFAULT_W)
const railEl = ref(null)
const tableEl = ref(null)

/** 栏宽上限(2026-12-02 第二轮用户口径:「我需要的是左边这个能够完全显示出来,而不是点展开按钮。
 *  需要下面滑动很麻烦」)。
 *
 *  原来硬编码 `MAX_W = 560`:视口 1155(客户现场就是这种窗口)时,左栏 6 列的自然宽常在 500~700,
 *  一撞 560 的帽子表就被截断 —— 而 `.dsr-grid` 的横向滚动条在**列表最底部**,
 *  要横向看被截掉的列得先滚到第 50 行下面,这就是用户说的「需要下面滑动很麻烦」。
 *  ⇒ 上限改成**随窗口宽度走**(62%,夹在 360~1200):1155 宽的窗口 → 716,够放下整张表;
 *    再宽的屏也不会把右侧单据挤没(超过 62% 才出横向滚动条,兜底行为保留)。 */
function maxAllowedW() {
  const vw = typeof window === 'undefined' ? 1280 : (window.innerWidth || 1280)
  return Math.max(360, Math.min(1200, Math.round(vw * 0.62)))
}

/** 进入面板时量表格自然宽,把栏宽定到刚好完整展示;用户一旦拖拽即停止自动拟合(不持久化)。
 *  量法:临时切 max-content 取真实自然宽——表格常态跟随容器,直接量只会量到容器宽。
 *  只增不减:首帧数据未到时量到的是空表头宽,数据到达后会被真实值纠正。 */
let autoFit = true
let fittedW = 0
function fitOnce() {
  if (!autoFit) return
  const el = tableEl.value
  if (!el) return
  const prev = el.style.width
  el.style.width = 'max-content'
  const natural = Math.ceil(el.getBoundingClientRect().width || el.scrollWidth || 0)
  el.style.width = prev
  if (!natural) return
  // +8 的余量:`.dsr-grid` 的**纵向**滚动条占 4px(见下方 `::-webkit-scrollbar{width:4px}`),
  // 它吃掉的是可用宽度 —— 只按"表格自然宽 +1"定栏宽,永远会剩 3~5px 的横向滚动量,
  // 那 4px 的横向条仍然会出现(用户口径:不希望还有底部横滑)。
  const target = Math.min(maxAllowedW(), Math.max(MIN_W, natural + 8))
  if (shrinkNext) { shrinkNext = false; fittedW = target; width.value = target; return }
  if (target > fittedW) { fittedW = target; width.value = target }
}
const refit = () => { autoFit = true; fittedW = 0; nextTick(fitOnce) }
// 切面板:旧面板的拟合值已无意义,清零后允许首轮拟合直接收缩到新面板的自然宽
const refitShrink = () => { autoFit = true; fittedW = 0; shrinkNext = true; nextTick(fitOnce) }
let shrinkNext = false
onMounted(() => nextTick(fitOnce))
watch(() => props.title, refitShrink)
watch(() => props.rows.length, (n) => { if (!n) refitShrink(); else nextTick(fitOnce) })
// 列配置变化(换面板/列增删)也要重拟合:只等 rows.length 会漏掉"列变了、行数没变"
watch(() => cols.value.map((c) => c.label).join('|'), () => nextTick(fitOnce))

// ── 内容一变就重拟合(2026-12-02 第二轮)─────────────────────────────────────
// 光靠 rows.length 不够:翻页后行数一样(50→50)、单据状态标签从「草稿」变「已审核」、
// 供应商名长短不同 —— 表格自然宽都会变,但长度没变 ⇒ 老逻辑不会重算,栏宽停在旧值上把列截掉。
// 用 MutationObserver 盯表格内容(childList/characterData,不盯 attributes —— 否则 fitOnce
// 自己改 style.width 又会触发自己,来回抖),合到一帧里跑一次。
let contentObs = null
let rafId = 0
function scheduleFit() {
  if (rafId) return
  rafId = (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(f, 16))(() => {
    rafId = 0
    fitOnce()
  })
}
function watchContent() {
  const el = tableEl.value
  if (!el || typeof MutationObserver === 'undefined') return
  contentObs?.disconnect()
  contentObs = new MutationObserver(scheduleFit)
  contentObs.observe(el, { childList: true, subtree: true, characterData: true })
}
onMounted(() => nextTick(watchContent))
watch(() => tableEl.value, () => nextTick(watchContent))
/** 窗口变宽/变窄 ⇒ 上限跟着变(1155 与 1920 的合理栏宽不一样),重算一次 */
function onWinResize() { scheduleFit() }
onMounted(() => { if (typeof window !== 'undefined') window.addEventListener('resize', onWinResize) })
// 收成 « 把手再展开回来时重新拟合一次(面板宽度变了,旧拟合值不作数)
watch(() => props.collapsed, (c) => { if (!c) refit() })
let dragging = false
function onDragMove(e) {
  if (!dragging) return
  const left = railEl.value?.getBoundingClientRect().left ?? 0
  width.value = Math.min(maxAllowedW(), Math.max(MIN_W, Math.round(e.clientX - left)))
}
function detachDrag() {
  document.removeEventListener('mousemove', onDragMove)
  document.removeEventListener('mouseup', onDragEnd)
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
}
function onDragEnd() {
  if (!dragging) return
  dragging = false
  detachDrag()
}
function startDrag() {
  dragging = true
  autoFit = false // 用户开始拖拽:停止自动拟合,栏宽此后完全由拖拽决定
  document.body.style.userSelect = 'none'
  document.body.style.cursor = 'col-resize'
  document.addEventListener('mousemove', onDragMove)
  document.addEventListener('mouseup', onDragEnd)
}
// 卸载:解绑拖拽监听 + 停掉内容观察/窗口监听
onBeforeUnmount(() => {
  detachDrag()
  contentObs?.disconnect()
  contentObs = null
  if (typeof window !== 'undefined') window.removeEventListener('resize', onWinResize)
})
</script>

<style scoped>
.dsr-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--el-color-primary);
  font: inherit;
  cursor: pointer;
}
.dsr-link:hover, .dsr-link:focus-visible { text-decoration: underline; }
.doc-select-rail {
  position: relative;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--t-border, #dce4e1);
  background: #fafbfd;
  min-height: 0;
}
.dsr-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  font-weight: 600;
  color: var(--t-text-1, #1e2b27);
  border-bottom: 1px solid var(--t-border-light, #edf1ef);
  background: var(--t-card-bg, #fff);
}
.dsr-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}
.dsr-coll {
  cursor: pointer;
  padding: 0 6px;
  color: var(--t-text-3, #8b9893);
  user-select: none;
}
.dsr-coll:hover { color: var(--t-primary, #116a5b); }
/* 状态页签条(2026-11-10):紧贴栏头下沿,等分三格、字号 11px(与侧栏表格同密度),
   未激活灰字(透明底边),激活主色字 + 2px 主色底边(不通栏、不描边,保持轻量);
   高度约 24px,只在挂载方传 tabs 的面板出现 —— 它挤占的是 .dsr-grid 的 flex 余量,
   不改 .dsr-grid 的 max-height 预算(见下)。 */
.dsr-tabs {
  display: flex;
  flex: 0 0 auto;
  border-bottom: 1px solid var(--t-border-light, #edf1ef);
  background: var(--t-card-bg, #fff);
}
.dsr-tab {
  flex: 1 1 0;
  min-width: 0;
  padding: 3px 0 2px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  color: var(--t-text-3, #8b9893);
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsr-tab:hover { color: var(--t-text-1, #1e2b27); }
.dsr-tab.active {
  color: var(--t-primary, #116a5b);
  border-bottom-color: var(--t-primary, #116a5b);
  font-weight: 600;
}
.dsr-filters { padding: 8px 10px; border-bottom: 1px solid var(--t-border-light, #edf1ef); }
.dsr-kw { display: flex; gap: 6px; margin-top: 8px; }
/* 日期范围(2026-12-07):与模糊搜索同宽、整行铺满;栏窄时 Element 自己会缩成约 2/3 宽 */
.dsr-date { margin-top: 8px; }
.dsr-date :deep(.el-date-editor) { width: 100%; box-sizing: border-box; }
/* 共有数据 + 排序下拉同一行:计数占余量、下拉贴右(2026-12-03)。
   没有下拉的面板(.dsr-sort 不渲染)行为与从前一致 —— 只是外面多套了一层 span。 */
.dsr-count {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--t-text-2, #5d6c67);
}
.dsr-count-text { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsr-sort { flex: 0 0 auto; width: 104px; }
.dsr-sort :deep(.el-select__wrapper) { min-height: 22px; padding: 0 6px; font-size: 12px; }
.dsr-count-sub { margin-left: 6px; color: var(--t-text-3, #8b9893); }
/* 勾选摘要(批量生单):已勾几张 + 清空 */
.dsr-picked { margin-top: 6px; font-size: 12px; color: var(--t-text-2, #5d6c67); display: flex; align-items: center; gap: 6px; }
.dsr-picked b { color: var(--t-primary, #116a5b); }
/* 勾选列:窄一列,复选框缩到 12px 的视觉密度(侧栏字号 11px,默认尺寸会把行撑高) */
.dsr-check { width: 22px; text-align: center; padding: 2px 0 !important; }
.dsr-check :deep(.el-checkbox) { height: auto; margin-right: 0; }
.dsr-check :deep(.el-checkbox__inner) { transform: scale(0.85); }

/* 表格外层:宽度跟随侧栏(100%);表格超宽即出横向滚动条(常显),绝不溢出侧栏。
   max-height 钉在视口内(约减去 工具栏+单号行+栏头/筛选 的高度):行数多时列表在侧栏内部
   纵向滚动(独立的滚动条),不再把整个布局撑高、逼整页滚动;行数少时不生效,行为不变。
   2026-11-10 状态页签条(.dsr-tabs ≈ 24px)只在传 tabs 的面板出现,它吃掉的是 flex 余量
   (本元素 flex:1 + min-height:0),所以 max-height 预算**不用跟着改** —— 不带页签的面板
   与从前一致,带页签的 QC_PROC_INSP 表格整体下移约 24px 但仍在视口内。 */
.dsr-grid {
  flex: 1;
  width: 100%;
  min-height: 0;
  max-height: calc(100vh - 230px);
  overflow-x: auto;
  overflow-y: auto;
}
/* 滚动条极窄(4px)+平时隐藏:滑块与轨道默认全透明,悬停侧栏时滑块才显色
   (悬停=将要使用;离开即隐)。轨道不画底色,4px 占位视觉上无感 */
.dsr-grid::-webkit-scrollbar { width: 4px; height: 4px; }
.dsr-grid::-webkit-scrollbar-track { background: transparent; }
.dsr-grid::-webkit-scrollbar-thumb {
  background: transparent;
  border-radius: 2px;
}
.dsr-grid:hover::-webkit-scrollbar-thumb { background: var(--el-color-primary-light-7, #b8d3ce); }
.dsr-grid:hover::-webkit-scrollbar-thumb:hover { background: var(--el-color-primary-light-5, #88b4ac); }
/* 表格:width:100% 跟随侧栏(拖宽即同步变宽,列一起伸展);
   min-width:max-content 保证不被压缩到内容自然宽以下(拖窄时由外层出横向滚动条) */
.dsr-grid table {
  width: 100%;
  min-width: max-content;
  border-collapse: collapse;
  font-size: 11px;
}
.dsr-grid th,
.dsr-grid td {
  padding: 2px 4px;
  border-bottom: 1px solid var(--t-border-light, #edf1ef);
  white-space: nowrap; /* 强制单行:杜绝折行/竖排/交叉 */
  line-height: 1.2;
  vertical-align: middle;
  /* 只有给了 max-width(见 cellStyle,明细派生列)的格子才会真的触发省略号:
     表格是 min-width:max-content,正常情况下每格都拿得到自然宽,这里的 clip 不生效。 */
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsr-grid th {
  position: sticky;
  top: 0;
  /* 表头浅主色变体(系统制造绿 light-9) */
  background: var(--el-color-primary-light-9, #e8f1ef);
  color: var(--t-primary-dark, #0d584c);
  font-weight: 600;
  z-index: 1;
  border-bottom: 1px solid var(--el-color-primary-light-7, #b8d3ce);
}
.dsr-grid tbody tr { cursor: pointer; }
.dsr-grid tbody tr:hover { background: var(--t-hover-bg, #e9f3f0); }
.dsr-grid tbody tr.active { background: var(--el-color-primary-light-9, #e8f1ef); }
.dsr-grid tbody tr.active:hover { background: var(--el-color-primary-light-8, #cfe1de); }
.a-left { text-align: left; }
.a-center { text-align: center; }
.dsr-no { color: var(--t-primary, #116a5b); }
.dsr-empty { text-align: center; color: var(--t-text-3, #8b9893); padding: 16px 0; cursor: default; }

/* 状态标签:圆角 + 细边框 + 略小字号(紧凑) */
.dsr-tag {
  display: inline-block;
  padding: 0 5px;
  border-radius: 8px;
  border: 1px solid transparent;
  font-size: 10px;
  line-height: 14px;
  white-space: nowrap;
}
.dsr-tag.ok {
  color: var(--t-primary-dark, #0d584c);
  border-color: var(--el-color-primary-light-5, #88b4ac);
  background: var(--el-color-primary-light-9, #e8f1ef);
}
/* 已完成:青蓝(与「已审核」的绿明确区分——语义是"下游全部执行完、系统自动关单") */
.dsr-tag.done {
  color: #4338ca;
  border-color: #c7d2fe;
  background: #eef2ff;
}
.dsr-tag.draft {
  color: var(--t-text-2, #5d6c67);
  border-color: var(--t-border, #dce4e1);
  background: var(--t-content-bg, #f2f5f4);
}
.dsr-tag.pending { color: #8a6d1f; border-color: #e6d3a3; background: #fbf5e6; }
.dsr-tag.danger { color: #a83b2f; border-color: #eec3bc; background: #fdf1ef; }

/* 右缘拖拽手柄:仅改变栏宽 */
.dsr-resizer {
  position: absolute;
  top: 0;
  right: -2px;
  bottom: 0;
  width: 6px;
  cursor: col-resize;
  z-index: 2;
}
.dsr-resizer:hover { background: var(--el-color-primary-light-7, #b8d3ce); }

.doc-select-rail.coll {
  width: 22px;
  align-items: center;
  justify-content: flex-start;
  padding-top: 8px;
  color: var(--t-text-3, #8b9893);
  cursor: pointer;
  font-weight: 600;
  user-select: none;
}
.doc-select-rail.coll:hover { color: var(--t-primary, #116a5b); background: var(--t-hover-bg, #e9f3f0); }

</style>
