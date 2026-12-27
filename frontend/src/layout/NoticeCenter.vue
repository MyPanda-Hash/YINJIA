<template>
  <div class="notice-center">
    <el-popover
      v-for="cfg in types"
      :key="cfg.type"
      :visible="visible === cfg.type"
      placement="bottom-end"
      :width="340"
      popper-class="notice-popover"
      @show="load(cfg.type)"
      @hide="handleHide(cfg.type)"
    >
      <template #reference>
        <button
          type="button"
          class="nc-ref"
          :class="[`type-${cfg.type}`, { active: visible === cfg.type }]"
          :aria-label="`${cfg.title}${badge[cfg.type] ? `，${badge[cfg.type]} 条` : ''}`"
          @click="visible = visible === cfg.type ? null : cfg.type"
        >
          <el-tooltip :content="tt(cfg.title)" placement="bottom">
            <el-badge :value="badge[cfg.type]" :max="99" :hidden="!badge[cfg.type]" class="nc-badge">
              <el-icon><component :is="cfg.icon" /></el-icon>
            </el-badge>
          </el-tooltip>
        </button>
      </template>
      <div class="nc-head">
        <div class="nc-heading">
          <span class="nc-title">{{ tt(cfg.title) }}</span>
          <span class="nc-scope">{{ user.account || user.realName }}</span>
        </div>
        <div class="nc-head-actions">
          <span v-if="cfg.type === 'msg' && badge.msg" class="nc-more" @click.stop="readAllMsg">{{ tt('全部已读') }}</span>
          <span class="nc-more" @click="openHistory(cfg)">
            <template v-if="cfg.type === 'msg'">{{ tt('全部记录') }}</template>
            <template v-else>{{ tt('全部') }} {{ badge[cfg.type] || 0 }} {{ tt('项') }}</template>
          </span>
        </div>
      </div>
      <div v-loading="loadingMap[cfg.type]" class="nc-list">
        <div
          v-for="n in currentNotices(cfg.type)"
          :key="n.id"
          class="nc-item"
          :class="{ unread: !n.read && n.attention }"
          @click="openDetail(n, cfg)"
        >
          <div class="nc-item-top">
            <span class="nc-item-title">{{ n.title }}</span>
            <span v-if="!n.read && n.attention" class="nc-dot"></span>
          </div>
          <div class="nc-item-summary">{{ n.content }}</div>
          <div class="nc-item-time">{{ n.time }}</div>
        </div>
        <el-empty v-if="!currentNotices(cfg.type).length" :description="tt('暂无数据')" :image-size="50" />
      </div>
    </el-popover>

    <el-dialog v-model="detailVisible" :title="tt(current?.typeTitle || '消息通知')" width="560px" append-to-body>
      <div v-if="current" class="nc-detail">
        <div class="nc-detail-head">
          <el-tag size="small" :type="current.tagType">{{ current.typeTitle }}</el-tag>
          <span class="nc-detail-title">{{ current.title }}</span>
        </div>
        <div class="nc-detail-time">{{ current.time }}</div>
        <div class="nc-detail-content">{{ current.content }}</div>
      </div>
      <template #footer>
        <el-button @click="openHistory(currentCrg)">{{ tt('全部记录') }}</el-button>
        <el-button :disabled="!hasPrev" @click="step(-1)">{{ tt('上一条') }}</el-button>
        <el-button :disabled="!hasNext" @click="step(1)">{{ tt('下一条') }}</el-button>
        <el-button @click="detailVisible = false">{{ tt('关闭') }}</el-button>
        <el-button v-if="current?.targetPath" type="primary" @click="goCurrent">
          {{ tt(current.actionLabel || '去处理') }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="historyVisible" :title="tt(historyCrg.title) + ' · ' + tt('全部记录')" width="620px" append-to-body>
      <div class="nc-history">
        <div
          v-for="n in historyList"
          :key="n.id"
          class="nc-item"
          :class="{ unread: !n.read && n.attention }"
          @click="openDetail(n, historyCrg)"
        >
          <div class="nc-item-top">
            <el-tag size="small" :type="n.tagType" class="nc-h-tag">{{ n.typeTitle }}</el-tag>
            <span class="nc-item-title">{{ n.title }}</span>
            <span v-if="!n.read && n.attention" class="nc-dot"></span>
          </div>
          <div class="nc-item-summary">{{ n.content }}</div>
          <div class="nc-item-time">{{ n.time }}</div>
        </div>
        <el-empty v-if="!historyList.length" :description="tt('暂无历史消息')" :image-size="60" />
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { apiGetBadge, apiGetNotices, apiGetMessages, apiReadMessage, apiReadAllMessages } from '@/business/api'
import { useUserStore } from '@/stores/user'
import { canViewPanel } from '@core/auth/panelAccess'
import { tt } from '@/i18n'
import { ElMessage } from 'element-plus'

const router = useRouter()
const user = useUserStore()

const types = [
  { type: 'todo', title: '待办', icon: 'Bell' },
  { type: 'msg', title: '消息', icon: 'ChatDotRound' },
  { type: 'dev', title: '产品开发', icon: 'Promotion' },
  { type: 'alarm', title: '预警', icon: 'Warning' },
]

const TAG_TYPE = { todo: 'warning', msg: 'primary', dev: 'primary', alarm: 'danger' }

const visible = ref(null)
const badge = ref({ todo: 0, msg: 0, dev: 0, alarm: 0 })
const listMap = reactive({ todo: [], msg: [], dev: [], alarm: [] })
const loadingMap = reactive({ todo: false, msg: false, dev: false, alarm: false })

// ── 业务事件消息(2026-09-09):消息码 + 参数 → i18n 模板渲染(键即中文模板,切语言消息跟着变) ──
const MSG_TPL = {
  APPROVAL_SUBMITTED: { title: '新的待审批单据', body: '{actor} 提交了「{panelName} {docNo}」，等待您审批。' },
  APPROVAL_APPROVED: { title: '审批通过', body: '您提交的「{panelName} {docNo}」已由 {actor} 审批通过。' },
  APPROVAL_REJECTED: { title: '审批被驳回', body: '您提交的「{panelName} {docNo}」被 {actor} 驳回。意见：{opinion}' },
  // 审批结果 → **单据上的检验人**(2026-11-11 用户口径「审批通过和驳回也要有消息提示对应的检验人」)。
  // 与上面两条的区别只是称呼:收件人是纸面「检验人/检验员」那一格的人,未必是建单的人。
  APPROVAL_APPROVED_INSPECTOR: { title: '审批通过', body: '您检验的「{panelName} {docNo}」已由 {actor} 审批通过。' },
  APPROVAL_REJECTED_INSPECTOR: { title: '审批被驳回', body: '您检验的「{panelName} {docNo}」被 {actor} 驳回。意见：{opinion}' },
  // 上游审核自动生成下游草稿(2026-11-17 用户口径,第二轮修订):**生成那一刻**就发,
  // 而且草稿是「要人去补充」的纸,不是「待审批」的单 —— 文案不许出现"待审批/等待审核"。
  // ① TO_FILL:仓库审核(两张单都收)→ 请补充完善后再审核;
  // ② FYI:生产销售(只收暂收退料单)→ 纯知会。
  AUTO_DRAFT_TO_FILL: {
    title: '已自动生成草稿单：请补充',
    body: '{actor} 审核「来料检验单 {sourceNo}」后已自动生成「{panelName} {docNo}」草稿，请补充完善后再审核。',
  },
  AUTO_DRAFT_FYI: {
    title: '已自动生成草稿单（知会）',
    body: '{actor} 审核「来料检验单 {sourceNo}」后已自动生成「{panelName} {docNo}」草稿（由仓库补充完善），特此知会。',
  },
  MODIFY_REQUESTED: { title: '新的修改申请', body: '{actor} 申请修改「{panelName} {docNo}」，等待您审批。' },
  DELETE_REQUESTED: { title: '新的删除申请', body: '{actor} 申请删除「{panelName} {docNo}」，等待您审批。' },
  // 规格书检验项目及标准变更 → 关联出货检验计划表核对(2026-09-11;仅变更提醒,不比对内容)
  SPEC_ITEMS_CHANGED: { title: '规格书检验项目已更新', body: '「规格书 {specNo}（{specName}）」的产品性能检验项目及检验标准已由 {actor} 修改，与本表（{panelName} {docNo}）可能不一致，请核对本表的必测项/型式检验。' },
  // 产品信息表申请修改/被弃审 → 引用它的四文件责任人核对(2026-10-16 用户口径
  // 「产品信息表要是申请修改怎么办,那些引用产品信息表的怎么办?应该也做一个提示通知」)
  PRODINFO_CHANGED: { title: '产品信息表已变动', body: '产品「{productCode}」的产品信息表（{docNo}）已由 {actor} 进入「{why}」，您负责的引用单据里那份数据可能已过期，请打开对应单据核对（单据上也有同款黄条提示）。' },
  // 审批结果通知(2026-09-12 补齐):删除/修改申请的审批结果此前不通知,申请人全靠自查
  DELETE_APPROVED: { title: '删除申请已通过', body: '您申请删除的「{panelName} {docNo}」已由 {actor} 同意，单据已作废。意见：{opinion}' },
  DELETE_REJECTED: { title: '删除申请被驳回', body: '您申请删除的「{panelName} {docNo}」被 {actor} 驳回，单据保持原状态。意见：{opinion}' },
  MODIFY_APPROVED: { title: '修改申请已同意', body: '您申请修改的「{panelName} {docNo}」已由 {actor} 同意，现在可以编辑，保存后将重新归档。' },
  MODIFY_REJECTED: { title: '修改申请被驳回', body: '您申请修改的「{panelName} {docNo}」被 {actor} 驳回。意见：{opinion}' },
  // 终止二级审批四码(模板词条 en.js 已预置;此前缺模板渲染成通用「业务消息」)
  TERM_REQUESTED: { title: '新的终止申请（待立项人审批）', body: '{actor} 申请终止「{panelName} {docNo}」（终止于阶段 {stage}），等待您（立项人）审批。' },
  TERM_TO_ADMIN: { title: '终止申请待管理员审批', body: '「{panelName} {docNo}」的终止申请（阶段 {stage}）已经立项人同意，等待管理员审批落实。' },
  TERM_APPROVED: { title: '终止已落实', body: '「{panelName} {docNo}」的终止申请（阶段 {stage}）已经管理员同意，终止已落实，单据已锁定。' },
  TERM_REJECTED: { title: '终止申请被驳回', body: '「{panelName} {docNo}」的终止申请（阶段 {stage}）被 {actor} 驳回。意见：{opinion}' },
  // 规格书两级分发(2026-09-12):下发→总负责人,分发→责任人
  SPEC_DISPATCHED: { title: '产品开发已下发', body: '产品「{productName}（{productCode}）」已下发产品开发，请使用「规格书分发」安排规格书编写。' },
  SPEC_ASSIGNED: { title: '新的规格书任务', body: '「{productName}（{productCode}）」的{kind}规格书已分发给您，请填写并保存（单据 {docNo}）。' },
  // 产品变更申请单(2026-09-21):会签三码 + 生效一码 + 驳回一码。
  // ⚠ CHANGE_EFFECTIVE 的 单据编号 挂的是**新建的下一版草稿**(点开就是自己那份文件),
  //   变更单号在参数 changeNo 里 —— 文案里两个号都给出来。
  SIGNOFF_REQUESTED: { title: '新的会签请求', body: '{actor} 提交了「{panelName} {docNo}」会签，请审阅并签署意见。' },
  SIGNOFF_PASSED: { title: '会签已全部通过', body: '「{panelName} {docNo}」的会签已全部通过，已自动转交管理员审批。' },
  SIGNOFF_REJECTED: { title: '会签被驳回', body: '「{panelName} {docNo}」的会签被 {actor} 驳回，已退回草稿。意见：{opinion}' },
  CHANGE_EFFECTIVE: { title: '变更已生效：本文件要出新版', body: '变更单 {changeNo} 已生效，已为「{panelName} {docNo}」生成下一版草稿，请据此修改后重新走受控审核。' },
  CHANGE_REJECTED: { title: '变更单被驳回', body: '变更单「{panelName} {docNo}」被 {actor} 驳回，请按意见修改后重新提交。意见：{opinion}' },
  // 质量单据两级审批(2026-10-04,特采单 + 品质管理·质量单据 7 张):编制=提交审批的人、
  // 审核=一级审批通过的人、批准=超级管理员。一级通过 → 超级管理员待批准;
  // 批准通过/二级驳回 → 提交人(编制人)与一级审核人各收一条。
  APPROVAL_L2_PENDING: { title: '待超级管理员批准', body: '「{panelName} {docNo}」已由 {actor} 一级审核通过，等待您批准。意见：{opinion}' },
  APPROVAL_L2_DONE: { title: '单据已批准', body: '您一级审核通过的「{panelName} {docNo}」已由 {actor} 批准通过。' },
  APPROVAL_L2_REJECTED: { title: '二级审批被驳回', body: '您一级审核通过的「{panelName} {docNo}」被 {actor} 驳回，已退回草稿。意见：{opinion}' },
  // 研发立项流程(2026-10-08,流程图③④):定级 → 分发对接人 → 对接人签核并确认责任人。
  // 收件人:③ 被选中的对接人本人;④ 被确认的项目责任人本人。
  LIAISON_ASSIGNED: { title: '您被指定为项目对接人', body: '「{panelName} {docNo}」（{level}）已由 {actor} 指定您为对接人，请签核并确认项目责任人。' },
  OWNER_CONFIRMED: { title: '您被确认为项目责任人', body: '「{panelName} {docNo}」已由 {actor} 确认您为项目责任人，请在「项目实施计划」中新建对应单据。' },
}

function fillTpl(text, params) {
  let out = tt(text)
  for (const [k, v] of Object.entries(params || {})) {
    out = out.split(`{${k}}`).join(v === null || v === undefined ? '' : String(v))
  }
  return out.replace(/\{[a-zA-Z]+\}/g, '').trim()
}

function mapMsg(r) {
  const tpl = MSG_TPL[r['消息码']] || { title: '业务消息', body: '{panelName} {docNo}' }
  const params = r.params || {}
  return {
    id: `msg:${r.id}`,
    rawId: r.id,
    type: 'msg',
    title: fillTpl(tpl.title, params),
    content: fillTpl(tpl.body, { ...params, panelName: params.panelName ? tt(params.panelName) : '' }),
    time: String(r['创建时间'] || '').replace('T', ' ').slice(0, 19),
    read: r['已读'] === 'Y',
    attention: r['提醒'] !== 0,
    panelCode: r['面板编码'] || '',
    formNo: params.docNo || r['单据编号'] || '',
    targetPath: r['面板编码'] ? `/panelx/list/${r['面板编码']}` : '',
    actionLabel: '去处理',
  }
}

// 气泡只展示尚需处理的消息。知会、处理结果和过往审批消息在「全部记录」里查阅。
function currentNotices(type) {
  const rows = listMap[type] || []
  return type === 'msg' ? rows.filter((m) => !m.read && m.attention) : rows
}

function mapTask(row) {
  if (row.type !== 'todo' || !row.state) return row
  return {
    ...row,
    title: [tt(row.panelName || row.panelCode), row.formNo, tt(row.state)].join(' '),
    content: fillTpl('提交人 {actor}', { actor: row.submitter || '—' }),
    actionLabel: '点击去审批',
  }
}

async function load(type) {
  if (loadingMap[type]) return
  loadingMap[type] = true
  try {
    if (type === 'msg') {
      const rows = await apiGetMessages({ limit: 100 })
      listMap.msg = (rows || []).map(mapMsg)
      // 不能拿前 100 条的未读条数覆盖后端的完整个人角标。
      await refreshBadge()
    } else {
      listMap[type] = (await apiGetNotices(type) || []).map(mapTask)
      badge.value = { ...badge.value, [type]: listMap[type].length }
    }
  } catch (e) {
    listMap[type] = []
  } finally {
    loadingMap[type] = false
  }
}

/** 全部已读(仅「消息」页签) */
async function readAllMsg() {
  try {
    const res = await apiReadAllMessages()
    badge.value = { ...badge.value, msg: res?.unread ?? 0 }
    listMap.msg = listMap.msg.map((m) => ({ ...m, read: true }))
    ElMessage.success(tt('已全部标记为已读'))
  } catch (e) {
    ElMessage.error(tt('操作失败'))
  }
}

const detailVisible = ref(false)
const historyVisible = ref(false)
const current = ref(null)
const currentCrg = ref(types[0])
const historyCrg = ref(types[0])
const historyList = ref([])

async function refreshBadge() {
  try {
    badge.value = { ...badge.value, ...(await apiGetBadge()) }
  } catch (e) {}
}

function decorate(n) {
  return { ...n, typeTitle: types.find((t) => t.type === n.type)?.title || n.type, tagType: TAG_TYPE[n.type] || 'info' }
}

function handleHide(type) {
  if (visible.value === type) visible.value = null
}

function openDetail(n, cfg) {
  // 业务消息:点开即已读(2026-09-09)
  if (n.type === 'msg' && !n.read && n.rawId) {
    n.read = true
    apiReadMessage(n.rawId)
      .then((res) => { badge.value = { ...badge.value, msg: res?.unread ?? 0 } })
      .catch(() => {})
  }
  current.value = decorate(n)
  currentCrg.value = cfg
  visible.value = null
  historyVisible.value = false
  detailVisible.value = true
}

function openHistory(cfg) {
  historyCrg.value = cfg
  historyList.value = listMap[cfg.type].map(decorate)
  visible.value = null
  detailVisible.value = false
  historyVisible.value = true
}

async function goCurrent() {
  if (!current.value?.targetPath) return
  if (current.value.panelCode && !canViewPanel(user, current.value.panelCode)) {
    ElMessage.warning(tt('无查看该面板的权限'))
    return
  }
  // 2026-11-11 用户报障「根据消息跳转要能够跳转到对应单据的页面,现在只能跳转到首页」:
  // 原来带的是 `?focus=<单号>`,而面板列表(PanelxList)只认 **`?docNo=`**(applyDocNoQuery →
  // 条件 _docNo → 直接定位到那张单)。focus 没人读 ⇒ 落回面板默认视图,看着就像"没跳"。
  const target = {
    path: current.value.targetPath,
    query: current.value.formNo ? { docNo: current.value.formNo } : {},
  }
  detailVisible.value = false
  historyVisible.value = false
  await router.push(target)
}

const hasPrev = computed(() => {
  if (!current.value) return false
  const list = listMap[current.value.type] || []
  return list.findIndex((n) => n.id === current.value.id) > 0
})

const hasNext = computed(() => {
  if (!current.value) return false
  const list = listMap[current.value.type] || []
  const idx = list.findIndex((n) => n.id === current.value.id)
  return idx >= 0 && idx < list.length - 1
})

function step(dir) {
  if (!current.value) return
  const list = listMap[current.value.type] || []
  const idx = list.findIndex((n) => n.id === current.value.id)
  const next = list[idx + dir]
  if (next) current.value = decorate(next)
}

let refreshTimer = null

onMounted(() => {
  refreshBadge()
  refreshTimer = window.setInterval(() => {
    if (visible.value !== 'msg') refreshBadge()
    if (visible.value) load(visible.value)
  }, 60_000)
})

onBeforeUnmount(() => {
  if (refreshTimer) window.clearInterval(refreshTimer)
})
</script>

<style scoped>
.notice-center {
  height: 34px;
  display: inline-grid;
  /* 自适应列数(原来写死 repeat(3,34px),加到 5 个页签后会折行错位) */
  grid-auto-flow: column;
  grid-auto-columns: 34px;
  align-items: center;
  flex: 0 0 auto;
  overflow: visible;
  border: 1px solid var(--t-border);
  border-radius: 6px;
  background: var(--t-sidebar-bg);
}

.nc-ref {
  position: relative;
  width: var(--ic-hit, 32px);
  height: var(--ic-hit, 32px);
  display: grid;
  place-items: center;
  margin: 0;
  padding: 0;
  appearance: none;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--t-navbar-text);
  font: inherit;
  /* 图标体系（2026-10-31）：与顶栏其它纯图标按钮同尺寸 16px、同命中区 32、同圆角 ——
     原来这一组是 17px / 34×32 / 圆角 4，紧邻全屏与帮助按钮，一排里两种规格。 */
  font-size: var(--ic-main, 16px);
  cursor: pointer;
  outline: none;
}

.nc-ref + .nc-ref::before {
  position: absolute;
  top: 7px;
  bottom: 7px;
  left: 0;
  width: 1px;
  background: var(--t-border);
  content: '';
}

.nc-ref:hover,
.nc-ref.active {
  color: var(--t-primary);
  background: var(--t-hover-bg);
}

.nc-ref.type-todo.active { color: #a56b14; background: #fff3dc; }
.nc-ref.type-msg.active { color: #1a56db; background: #e8f0fe; }
.nc-ref.type-dev.active { color: #1a56db; background: #e8f0fe; }
.nc-ref.type-alarm.active { color: #ad4438; background: #faece9; }

.nc-badge {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
}

.nc-badge :deep(.el-badge__content) {
  top: 0;
  right: 2px;
  min-width: 15px;
  height: 15px;
  padding: 0 3px;
  border: 2px solid var(--t-navbar-bg);
  background-color: var(--t-badge);
  font-size: 9px;
  line-height: 11px;
  transform: translate(52%, -38%);
}
.nc-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid var(--t-border-light);
  padding-bottom: 8px;
  margin-bottom: 6px;
}
/* 消息页签头部动作:全部已读 + 全部N项 */
.nc-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.nc-title {
  font-weight: 600;
  font-size: 14px;
  color: var(--t-text-1);
}
.nc-heading {
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.nc-scope {
  max-width: 120px;
  overflow: hidden;
  color: var(--t-text-3);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nc-more {
  font-size: 12px;
  color: var(--t-primary);
  cursor: pointer;
}
.nc-list {
  min-height: 86px;
  max-height: 320px;
  overflow: auto;
}
.nc-item {
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
}
.nc-item:hover {
  background: var(--t-hover-bg);
}
.nc-item-top {
  display: flex;
  align-items: center;
  gap: 6px;
}
.nc-item-title {
  font-size: 13px;
  color: var(--t-text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nc-item.unread .nc-item-title {
  font-weight: 600;
}
.nc-item-summary {
  display: -webkit-box;
  margin-top: 3px;
  overflow: hidden;
  color: var(--t-text-2);
  font-size: 12px;
  line-height: 18px;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.nc-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--t-badge);
  flex-shrink: 0;
}
.nc-item-time {
  font-size: 12px;
  color: var(--t-text-3);
  margin-top: 2px;
}
.nc-detail-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.nc-detail-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--t-text-1);
}
.nc-detail-time {
  font-size: 12px;
  color: var(--t-text-3);
  margin: 8px 0;
}
.nc-detail-content {
  font-size: 13px;
  line-height: 1.8;
  color: var(--t-text-2);
  background: var(--t-content-bg);
  border-radius: 8px;
  padding: 12px;
  min-height: 80px;
}
.nc-history {
  max-height: 420px;
  overflow: auto;
}
.nc-h-tag {
  flex-shrink: 0;
}

@media (max-width: 768px) {
  .notice-center {
    height: 36px;
    grid-template-columns: repeat(3, 36px);
  }

  .nc-ref {
    width: 36px;
    height: 34px;
    font-size: 18px;
  }
}

/* 320px 小屏(2026-10-21):4 个通知图标 + 头像 + 汉堡/品牌/工厂在 320 下还多出 18px,
   整页跟着出现横向滚动条 —— 小屏里通知组收窄到 30px 一格。 */
@media (max-width: 360px) {
  .notice-center {
    height: 32px;
    grid-template-columns: repeat(4, 30px);
  }

  .nc-ref {
    width: 30px;
    height: 30px;
    font-size: 16px;
  }
}

:global(.notice-popover) {
  max-width: calc(100vw - 20px);
}
</style>
