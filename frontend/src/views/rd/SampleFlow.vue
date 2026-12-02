<template>
  <!-- ═══════════════════════════════════════════════════════════════════
       样品进度跟踪（2026-11-18 用户口径，Excel #9；2026-11-20 扩为双外部面板）
         「设置类似产品文件列表的进度展示，提取样品单编号、客户名称、下单日期、
           审核人、确认人，字段填充列标题；列标题加一项进度描述……销售填写申请单之后
           可到此列表查询样品进展，可以看到到几级审核了」
        2026-11-20 追加：「样品追踪应该是追踪外部的两个样品面板，现在只是一个，
           加上在这个界面可以切换分别追踪这两个外部的单据」

       顶部切换两个外部单：RD_SAMPLE_EXT（开发样品，两级审批）/
       RD_SAMPLE_ND（非开发样品，一级审批）。切换后 KPI、清单、行点击跳转目标
       都跟着当前面板走；接口 /px/sampleFlow?panel= 按面板取不同表。
       写入:仅「进度描述」一列可双击就地编辑（走 /px/sampleProgress 窄接口，
       归属校验在服务端「只能提交人自己改」，不触发审批流）；其余一律只读。
       版式与 /rd/productFlow（产品文件流程管控）同一套语言:KPI → 检索条 → 清单表。
       ═══════════════════════════════════════════════════════════════════ -->
  <div class="sfl-page">
    <header class="sfl-head">
      <div>
        <h1 class="sfl-title">{{ tt('样品进度跟踪') }}</h1>
        <p class="sfl-sub">{{ tt(meta.sub) }}</p>
      </div>
      <p class="sfl-source">
        {{ tt('数据来源：样品单头信息与审批状态实时计算，本页只读不改单') }}
      </p>
    </header>

    <div class="sfl-switchbar">
      <el-radio-group v-model="panel" class="sfl-switch" @change="onPanelChange">
        <el-radio-button v-for="p in SAMPLE_PANELS" :key="p.code" :value="p.code">
          {{ tt(p.label) }}
        </el-radio-button>
      </el-radio-group>
    </div>

    <section class="sfl-kpis">
      <article v-for="k in kpiCards" :key="k.key" class="sfl-kpi">
        <span class="sfl-kpi-label">{{ tt(k.label) }}</span>
        <strong class="sfl-kpi-num" :class="'tone-' + k.tone">{{ k.value }}</strong>
        <span class="sfl-kpi-hint">{{ tt(k.hint) }}</span>
      </article>
    </section>

    <div class="sfl-bar">
      <el-select v-model="field" class="sfl-field" :placeholder="tt('字段')">
          <el-option v-for="f in SAMPLE_FLOW_FIELDS" :key="f" :label="tt(f)" :value="f" />
        </el-select>
        <el-input
        v-model="keyword"
        class="sfl-search"
        clearable
        :placeholder="tt('输入样品单编号 / 客户名称 / 审核人 / 进度描述（支持片段）')"
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <el-button type="primary" :loading="loading" @click="load">{{ tt('查询') }}</el-button>
      <span class="sfl-tip">{{ tt('到几级审核看「当前节点」列') }}</span>
    </div>

    <section v-if="denied" class="sfl-card sfl-denied">
      {{ tt(meta.denied) }}
    </section>

    <section v-else class="sfl-card">
      <div class="sfl-card-head">
        <h2 class="sfl-card-title">{{ tt('样品单清单') }}</h2>
        <span class="sfl-card-hint">{{ tt('共') }} {{ shown.length }} {{ tt('条') }}</span>
      </div>
      <el-table :data="shown" row-key="单据编号" size="small" border v-loading="loading" max-height="560">
        <el-table-column :label="tt('样品单编号')" width="170" fixed show-overflow-tooltip>
          <template #default="{ row }">
            <el-link type="primary" underline="never" class="sfl-no" @click.stop="openDoc(row)">
              {{ row['单据编号'] }}
            </el-link>
          </template>
        </el-table-column>
        <el-table-column prop="单据日期" :label="tt('下单日期')" width="110" align="center" />
        <el-table-column prop="审核人" :label="tt('审核人')" min-width="150" show-overflow-tooltip />
        <el-table-column prop="确认人" :label="tt('确认人')" min-width="150" show-overflow-tooltip />
        <el-table-column :label="tt('当前节点')" width="112" align="center">
          <template #default="{ row }">
            <span class="sfl-node" :class="'node-' + nodeOf(row)">{{ tt(nodeTextOf(row)) }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="进度描述" :label="tt('进度描述')" min-width="220">
          <template #default="{ row }">
            <!-- 双击就地编辑（2026-12-02 用户口径：「开发样品单和非开发样品单的进度描述加上双击编辑功能」）。
                 三键口径：Enter 保存 / Esc 取消 / **失焦保存**（点开下一行、点查询时先落库，不丢已输入内容）。
                 行显示值先不动：保存成功才回填，失败即原值。 -->
            <el-input
              v-if="editingRow === row"
              v-model="editText"
              type="textarea"
              :autosize="{ minRows: 1, maxRows: 4 }"
              size="small"
              maxlength="500"
              show-word-limit
              :placeholder="tt('输入进度描述')"
              @keydown.enter.exact.prevent="saveProgress(row)"
              @keydown.esc.stop="cancelProgress"
              @blur="saveProgress(row)"
            />
            <span
              v-else
              class="sfl-progress"
              :class="{ 'is-empty': !row['进度描述'] }"
              :title="row['进度描述'] || tt('双击编辑进度描述')"
              @dblclick.stop="startEdit(row)"
            >{{ row['进度描述'] || '—' }}</span>
          </template>
        </el-table-column>
      </el-table>
      <p v-if="!loading && !shown.length" class="sfl-empty">
        {{ tt(meta.empty) }}
      </p>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { tt } from '@/i18n'
import { ElMessage } from 'element-plus'
import {
  SAMPLE_FLOW_FIELDS, SAMPLE_PANEL_EXT, SAMPLE_PANEL_ND, SAMPLE_PANELS,
  filterSampleRows, sampleDocRoute, sampleKpisOf, sampleNodeOf, sampleNodeText,
} from '@/core/progress/sampleFlow'
// 进度描述走既有窄接口封装（POST /px/sampleProgress，只改这一列、不触发审批）
import { errMsg, updateSampleProgress } from '@/business/engine'
import { Search } from '@element-plus/icons-vue'
import request from '@/core/request'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { canViewPanel } from '@core/auth/panelAccess'

const router = useRouter()
const user = useUserStore()
const rows = ref([])
const loading = ref(false)
const denied = ref(false)
const keyword = ref('')
/** 字段查询（2026-11-19 用户口径） */
const field = ref('全部字段')
/** 当前追踪的外部样品单面板（2026-11-20）：默认开发样品单，与旧链接/旧行为一致 */
const panel = ref(SAMPLE_PANEL_EXT)

/**
 * 「进度描述」就地编辑状态（2026-12-02 用户口径）。
 * 只允许同时编辑一行；editingRow 存**行对象**而不是单号：el-table 的 row 是同一份响应式代理，
 * 切行/重渲染后 === 仍成立，用来判断「这一格是不是在编辑」，比按单号查更稳。
 */
const editingRow = ref(null)
/** 编辑框草稿值：三键（Enter/Esc/失焦）都只认它，行显示值在保存成功前不动 */
const editText = ref('')
/** 已发出保存请求的单号：Enter 与 blur 会先后触发，靠它去重，避免同一次编辑打两遍接口 */
const savingDocs = new Set()

const docNoOf = (row) => String(row?.['单据编号'] || '').trim()

/**
 * 面板文案（走 tt()）。两个面板只有「谁能看印什么/空态去哪新增/待二级说明」不同：
 *   · EXT 两级审批 ⇒「待二级确认」等确认人签核、完成后是「已审核」（本单不走归档，
 *     archived 通常仍为 'N'，不能因为没归档就退回「草稿」）；
 *   · ND 一级审批 ⇒ 没有二级节点，该卡恒 0（提示说明原因）、完成后是「已审核」。
 */
const PANEL_META = {
  [SAMPLE_PANEL_EXT]: {
    sub: '按外部开发样品单看进展：谁提交、审到第几级、谁在等确认，一屏看完',
    denied: '没有查看样品进度数据的权限（需要「外部-开发样品」的查看权）',
    empty: '暂无样品单；在「外部-开发样品」新增后会出现在这里',
    l2Hint: '等确认人签核',
    doneHint: '审批已通过（已审核/已归档）',
  },
  [SAMPLE_PANEL_ND]: {
    sub: '按外部非开发样品单看进展：谁提交、谁审核，一屏看完（本单只有一级审批）',
    denied: '没有查看样品进度数据的权限（需要「外部-非开发样品」的查看权）',
    empty: '暂无样品单；在「外部-非开发样品」新增后会出现在这里',
    l2Hint: '本单只有一级审批',
    doneHint: '已审核',
  },
}
const meta = computed(() => PANEL_META[panel.value] || PANEL_META[SAMPLE_PANEL_EXT])

const shown = computed(() => filterSampleRows(rows.value, { field: field.value, keyword: keyword.value }))

const kpiCards = computed(() => {
  // KPI 跟着当前面板统计：ND 单级审批 ⇒ 待二级恒 0（节点推导在 sampleFlow.js 收口）
  const k = sampleKpisOf(rows.value, panel.value)
  return [
    { key: 'total', label: '样品单总数', value: k.total, tone: 'total', hint: '不含已作废' },
    { key: 'l1', label: '待一级审核', value: k.l1, tone: 'l1', hint: '等审核人处理' },
    { key: 'l2', label: '待二级确认', value: k.l2, tone: 'l2', hint: meta.value.l2Hint },
    { key: 'done', label: '已完成', value: k.done, tone: 'done', hint: meta.value.doneHint },
  ]
})

const nodeOf = (row) => sampleNodeOf(row, panel.value)
const nodeTextOf = (row) => sampleNodeText(row, panel.value)

/** 有没有某面板的查看权：与导航/路由守卫同一真源（canViewPanel） */
function canView(code) {
  return canViewPanel({ isAdmin: user.isAdmin, visiblePanels: user.visiblePanels }, code)
}

async function load() {
  // 重拉会换掉整批行对象：先收掉编辑态，避免 editingRow 指向已失效的旧行
  cancelProgress()
  denied.value = false
  // 前端先把门：没有该面板查看权时只显示说明、不发请求。
  // request 拦截器把 403 当认证失效（登出 + 跳登录），切面板吃一次 403 会把整页踢出去。
  if (!canView(panel.value)) {
    rows.value = []
    denied.value = true
    return
  }
  loading.value = true
  try {
    const res = await request.get('/px/sampleFlow', { params: { panel: panel.value } })
    rows.value = Array.isArray(res?.data) ? res.data : []
  } catch (e) {
    // 兜底：后端 403（如权限刚被收回）同样给一句明确说明，不留空白页
    denied.value = true
    rows.value = []
  } finally {
    loading.value = false
  }
}

/** 切换面板：清掉上一张单的查询词（字段选择保留），重拉数据 ⇒ KPI 与清单一起刷新 */
function onPanelChange() {
  keyword.value = ''
  load()
}

/**
 * 双击「进度描述」进入就地编辑。
 * 正在编辑另一行时，先把上一行落库（与失焦保存同口径），避免切行把已输入内容丢掉。
 */
function startEdit(row) {
  const no = docNoOf(row)
  if (!no) return
  if (editingRow.value && editingRow.value !== row) void saveProgress(editingRow.value)
  editingRow.value = row
  editText.value = String(row['进度描述'] == null ? '' : row['进度描述'])
}

/** 收口编辑态：只清「当前锁定这一行」，避免切行时把刚打开的新行一起关掉 */
function endEdit(row) {
  if (editingRow.value !== row) return
  editingRow.value = null
  editText.value = ''
}

/** Esc：放弃草稿值，单元格回到库里的原值（随后 input 卸载触发的 blur 因 editingRow 已空而不再保存） */
function cancelProgress() {
  editingRow.value = null
  editText.value = ''
}

/**
 * 保存「进度描述」：走 /px/sampleProgress 窄接口（business/engine.updateSampleProgress）。
 * 只改这一列、不触发审批流；归属校验在服务端（只能提交人自己改，403），错误信息原样透出。
 * 三键口径：Enter 保存 / Esc 取消 / **失焦保存**。
 * 失败回滚：行值只在 await 成功后才回填，失败时行上仍是原值，这里只退出编辑态并报错。
 */
async function saveProgress(row) {
  // Enter 保存后 input 卸载会再触发一次 blur；切行后的残留 blur 也会带旧 row —— 两者都在这里挡掉
  if (!editingRow.value || editingRow.value !== row) return
  const no = docNoOf(row)
  if (!no) {
    endEdit(row)
    return
  }
  const text = String(editText.value == null ? '' : editText.value)
  const old = String(row['进度描述'] == null ? '' : row['进度描述'])
  if (text === old) {
    endEdit(row) // 没改动就不打接口
    return
  }
  if (savingDocs.has(no)) return // Enter 与 blur 双触发去重
  savingDocs.add(no)
  try {
    const res = await updateSampleProgress({ panelCode: panel.value, docNo: no, text })
    // 回填服务端落库后的值（后端会 trim 并截断 500 字），避免界面与库不一致
    row['进度描述'] = (res && typeof res === 'object' && '进度描述' in res) ? res['进度描述'] : text
    ElMessage.success(tt('进度已更新'))
    endEdit(row)
  } catch (e) {
    // 后端错误原样提示（403=不是提交人本人 / 400=该面板没有进度描述等），不吞成成功
    ElMessage.error(errMsg(e) || tt('进度更新失败'))
    endEdit(row) // 退出编辑态 ⇒ 单元格显示 row 上的原值 = 回滚
  } finally {
    savingDocs.delete(no)
  }
}

/**
 * 单号可点：跳到**当前面板**里那张单（2026-12-02 用户口径：「点击单号进行跳转到具体样品单即可，
 * 不要客户名称和其他地方点击也跳转」⇒ 整行点击已去掉，只留单号 el-link）。
 * 目标跟着当前面板走：EXT → RD_SAMPLE_EXT，ND → RD_SAMPLE_ND。
 * 路由用 ?docNo= 按单号定向打开（不是 ?focus=：focus 只在当前列表页里按下标找，
 * 目标在别的页/被可见范围挡住时就落空，正是 2026-11-20 报障的根因）。
 */
function openDoc(row) {
  const no = String(row?.['单据编号'] || '').trim()
  if (!no) return
  if (!canView(panel.value)) {
    ElMessage.warning(tt('没有查看该面板的权限'))
    return
  }
  router.push(sampleDocRoute(panel.value, no))
}

onMounted(load)
</script>

<style scoped>
.sfl-page { padding: 16px; }
.sfl-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 12px; }
.sfl-title { margin: 0 0 4px; font-size: 18px; font-weight: 600; color: #222; }
.sfl-sub { margin: 0; font-size: 13px; color: #666; line-height: 1.6; }
.sfl-source { margin: 0; font-size: 12px; color: #909399; white-space: nowrap; }
.sfl-switchbar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 12px; }
.sfl-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 12px; }
.sfl-kpi { border: 1px solid #f0f0f0; border-radius: 6px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; }
.sfl-kpi-label { font-size: 12px; color: #666; }
.sfl-kpi-num { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; color: #222; }
.sfl-kpi-num.tone-l1 { color: #d46b08; }
.sfl-kpi-num.tone-l2 { color: #0958d9; }
.sfl-kpi-num.tone-done { color: #389e0d; }
.sfl-kpi-hint { font-size: 12px; color: #909399; }
.sfl-bar { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.sfl-search { max-width: 460px; }
.sfl-tip { font-size: 12px; color: #909399; }
.sfl-card { border: 1px solid #f0f0f0; border-radius: 6px; padding: 12px; }
.sfl-card-head { display: flex; align-items: baseline; gap: 12px; margin-bottom: 8px; }
.sfl-card-title { margin: 0; font-size: 14px; font-weight: 600; color: #222; }
.sfl-card-hint { font-size: 12px; color: #909399; }
.sfl-denied { padding: 24px; color: #909399; text-align: center; }
.sfl-empty { margin: 16px 0 0; text-align: center; color: #909399; font-size: 13px; }
.sfl-node { display: inline-block; padding: 0 8px; border-radius: 10px; font-size: 12px; line-height: 20px; background: #f5f5f5; color: #595959; }
.sfl-node.node-l1 { background: #fff7e6; color: #d46b08; }
.sfl-node.node-l2 { background: #e6f4ff; color: #0958d9; }
.sfl-node.node-signed { background: #f6ffed; color: #237804; }
.sfl-node.node-done { background: #f6ffed; color: #389e0d; }
.sfl-node.node-void { background: #f5f5f5; color: #bfbfbf; }
.sfl-no { font-variant-numeric: tabular-nums; }
@media (max-width: 768px) {
  .sfl-head { flex-direction: column; gap: 6px; }
  .sfl-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sfl-source { white-space: normal; }
}
/* 进度描述单元格：单行省略（完整内容看 title），双击进入编辑 */
.sfl-progress { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: text; }
.sfl-progress.is-empty { color: #bfbfbf; }
.sfl-field { width: 130px; margin-right: 8px; }
</style>
