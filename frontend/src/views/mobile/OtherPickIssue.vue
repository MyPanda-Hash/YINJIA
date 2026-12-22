<template>
  <div class="oi">
    <template v-if="!doc">
      <div class="oi-card">
        <div class="oi-row">
          <el-input v-model="keyword" clearable size="large" :placeholder="tt('搜索申请单号、申请人或物料')"
            @keyup.enter="load(1)" @clear="load(1)" />
          <el-button size="large" type="primary" :loading="loading" @click="load(1)">{{ tt('查询') }}</el-button>
        </div>
        <div class="oi-row">
          <el-radio-group v-model="pending" @change="load(1)">
            <el-radio-button :value="true">{{ tt('待发料') }}</el-radio-button>
            <el-radio-button :value="false">{{ tt('全部') }}</el-radio-button>
          </el-radio-group>
          <span class="oi-muted">{{ tt('共{n}单').replace('{n}', total) }}</span>
        </div>
      </div>
      <div v-if="!loading && !records.length && !error" class="oi-card oi-muted">{{ tt('没有查到领料申请') }}</div>
      <button v-for="item in records" :key="item.id" type="button" class="oi-card oi-link"
        :disabled="loading" @click="open(item)">
        <span class="oi-row">
          <strong>{{ item.申请单号 }}</strong>
          <span class="oi-badge">{{ status(item) }}</span>
        </span>
        <span class="oi-meta">{{ item.申请人 }} · {{ item.部门 }} · {{ item.申请时间 }}</span>
        <span class="oi-desc">{{ item.明细.map(row => row.物料名称 || row.物料编码).join(' · ') }}</span>
      </button>
      <div v-if="total > 10" class="oi-row oi-pages">
        <el-button size="large" :disabled="page <= 1 || loading" @click="load(page - 1)">{{ tt('上一页') }}</el-button>
        <span>{{ page }} / {{ Math.ceil(total / 10) }}</span>
        <el-button size="large" :disabled="page * 10 >= total || loading" @click="load(page + 1)">{{ tt('下一页') }}</el-button>
      </div>
    </template>
    <template v-else>
      <div class="oi-card" ref="heading">
        <div class="oi-row">
          <strong>{{ doc.申请单号 }}</strong>
          <el-button :disabled="locked" @click="back">{{ tt('返回列表') }}</el-button>
        </div>
        <div class="oi-meta">{{ doc.申请人 }} · {{ doc.部门 }} · {{ doc.申请时间 }}</div>
        <div v-if="doc.出库单号?.length" class="oi-meta">{{ tt('出库单号') }} {{ doc.出库单号.join(' · ') }}</div>
        <div v-if="issued" class="oi-success" role="status">{{ tt('已生成其他出库单') }} {{ issued }}</div>
        <div v-if="canIssue && pendingLines(doc) && !editing" class="oi-row">
          <el-input ref="scanInput" v-model="scanText" clearable size="large" :disabled="locked"
            :placeholder="tt('扫码或输入编码')" @keyup.enter="locate(scanText)" />
          <el-button type="primary" plain size="large" :disabled="locked" @click="locate(scanText)">{{ tt('定位') }}</el-button>
          <el-button v-if="camera" size="large" :disabled="locked" @click="$emit('scan')">{{ tt('扫码') }}</el-button>
        </div>
      </div>
      <OtherPickBatches v-if="editing" class="oi-card" :doc-id="doc.id" :line="editing.line"
        :batch="editing.batch" :previous="staged[editing.line.id]" @save="stage" @cancel="cancelEdit" />
      <div v-for="line in doc.明细" :key="line.id" class="oi-card">
        <div class="oi-row">
          <strong>{{ line.物料名称 || line.物料编码 }}</strong>
          <el-button v-if="canIssue && line.待发数量 > 0" size="large" type="primary" plain
            :disabled="locked || !!editing" @click="edit(line)">
            {{ tt(staged[line.id] ? '修改本轮' : '发料') }}
          </el-button>
        </div>
        <div class="oi-meta">{{ [line.物料编码, line.规格型号].filter(Boolean).join(' · ') }}</div>
        <div class="oi-stats">
          <span>{{ tt('申请数量') }} {{ fmtQty(line.申请数量) }}</span>
          <span>{{ tt('已发') }} {{ fmtQty(line.已发数量) }}</span>
          <span v-if="line.撤回数量 > 0">{{ tt('已撤回') }} {{ fmtQty(line.撤回数量) }}</span>
          <b>{{ tt('待发') }} {{ fmtQty(line.待发数量) }} {{ line.计量单位 }}</b>
        </div>
        <div v-if="staged[line.id]" class="oi-summary">
          <div class="oi-row">
            <b>{{ tt('本轮发料') }} {{ fmtQty(staged[line.id].quantity) }} {{ line.计量单位 }}</b>
            <el-button :disabled="locked || !!editing" text type="danger" @click="delete staged[line.id]">{{ tt('移除') }}</el-button>
          </div>
          <div v-for="(part, i) in staged[line.id].parts" :key="i" class="oi-row">
            <span>{{ part.仓库 }} · {{ part.批号 || tt('无批次') }}</span>
            <b>{{ fmtQty(part.数量) }}</b>
          </div>
        </div>
      </div>
      <div v-if="canIssue && stagedCount && !editing" class="oi-foot">
        <span>{{ tt('本轮共{n}种物料').replace('{n}', stagedCount) }}</span>
        <el-button size="large" type="primary" :loading="posting" :disabled="locked" @click="submit">
          {{ tt('提交本轮发料') }}
        </el-button>
      </div>
    </template>
    <div v-if="error" ref="notice" role="alert" class="oi-card oi-error">{{ error }}</div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import request from '@core/request'
import { unwrapStrict, errMsg } from '@core/panel-engine'
import { canDo } from '@core/auth/panelAccess'
import { tt } from '@/i18n'
import { useUserStore } from '@/stores/user'
import { fmtQty } from '@/business/mobilePick'
import { focusScanNow } from '@/business/scanFocus'
import { createRequest } from './otherPickRequest'
import { issueDraft, locateIssueLine, pendingLines } from './otherPickIssue'
import OtherPickBatches from './OtherPickBatches.vue'

const props = defineProps({ active: Boolean, camera: Boolean })
defineEmits(['scan'])
const user = useUserStore()
const canIssue = computed(() => canDo(user, 'MOBILE_PICK', 'pick') && canDo(user, 'MOBILE_PICK', 'submit'))
const keyword = ref('')
const pending = ref(true)
const page = ref(1)
const records = ref([])
const total = ref(0)
const doc = ref(null)
const heading = ref(null)
const issued = ref('')
const scanInput = ref(null)
const scanText = ref('')
const editing = ref(null)
const staged = ref({})
const stagedCount = computed(() => Object.keys(staged.value).length)
const loading = ref(false)
const posting = ref(false)
const locked = computed(() => loading.value || posting.value)
const notice = ref(null)
const error = ref('')
let retry
let generation = 0
let activePage = true
function leave() { activePage = false }
onDeactivated(leave)
onBeforeUnmount(leave)

function status(item) {
  const n = pendingLines(item)
  if (n) return tt('待发{n}项').replace('{n}', n)
  return tt(item.明细.some(line => line.已发数量 > 0) ? '已完成' : '已撤回')
}

function scanError(message) {
  error.value = message
  nextTick(() => notice.value?.scrollIntoView({ block: 'nearest' }))
}

function focus() {
  focusScanNow(() => activePage && props.active && scanInput.value)
}

function open(item) {
  doc.value = item
  retry = null
  staged.value = {}
  editing.value = null
  scanText.value = error.value = issued.value = ''
  nextTick(() => heading.value?.scrollIntoView({ block: 'start' }))
  focus()
}

async function load(target) {
  const token = ++generation
  loading.value = true
  error.value = ''
  const current = doc.value
  const params = current ? { keyword: current.申请单号, page: 1, pending: false }
    : { keyword: keyword.value.trim(), page: target, pending: pending.value }
  try {
    const result = unwrapStrict(await request.get('/px/otherPick/warehouse', { params }))
    if (token !== generation) return
    if (current) {
      const refreshed = result.列表.find(item => item.id === current.id)
      if (refreshed) return open(refreshed)
      open(null)
      return load(1)
    }
    if (target > 1 && !result.列表.length) return load(1)
    records.value = result.列表
    total.value = result.总数
    page.value = target
  } catch (e) {
    if (token !== generation) return
    records.value = []
    total.value = 0
    scanError(tt(errMsg(e) || '查询失败'))
  } finally {
    if (token === generation) loading.value = false
  }
}

async function discard() {
  if (!editing.value && !stagedCount.value) return true
  try {
    await ElMessageBox.confirm(tt('本轮数量还未提交，确定放弃吗？'), tt('放弃本轮发料'),
      { confirmButtonText: tt('确定'), cancelButtonText: tt('取消'), type: 'warning' })
    return true
  } catch { return false }
}

async function refresh() {
  if (!locked.value && await discard()) await load(page.value)
}

async function back() {
  if (locked.value || !(await discard())) return
  open(null)
  await load(page.value)
}

// 页面缓存和页签切换只刷新未编辑的数据，仓库提交流程始终带原申请版本。
function resume() {
  activePage = true
  if (locked.value || editing.value) return
  if (stagedCount.value) focus()
  else load(page.value)
}
watch(() => props.active, active => { if (active) resume() }, { immediate: true })

function edit(line, batch = '') {
  error.value = ''
  issued.value = ''
  editing.value = { line, batch }
}

function locate(raw) {
  if (!activePage || !props.active || !doc.value || editing.value || locked.value || !canIssue.value) return
  const hit = locateIssueLine(doc.value.明细, raw)
  if (!hit) {
    scanError(tt('该物料不在本单待发明细中'))
    focus()
    return
  }
  scanText.value = ''
  edit(hit.line, hit.batch)
}

function cancelEdit() {
  editing.value = null
  focus()
}

function stage(draft) {
  staged.value[editing.value.line.id] = draft
  cancelEdit()
}

async function submit() {
  if (locked.value || editing.value || !canIssue.value) return
  const draft = issueDraft(doc.value, staged.value)
  if (!draft) return scanError(tt('请刷新申请并核对本轮数量'))
  posting.value = true
  try {
    try {
      await ElMessageBox.confirm(tt('本轮将生成一张待审核的其他出库单，剩余数量可分次发料。确定提交？'),
        tt('提交本轮发料'), { type: 'warning', confirmButtonText: tt('确定提交'), cancelButtonText: tt('取消') })
    } catch { return }
    if (!activePage || !props.active) return
    if (!user.token || localStorage.getItem('mes_token') !== user.token) {
      return scanError(tt('登录账号已变化，请重新登录'))
    }
    retry = createRequest(draft, retry)
    const result = unwrapStrict(await request.post('/px/otherPick/issue', retry.body))
    if (!result?.出库单号 || result.申请?.id !== draft.id) return scanError(tt('发料结果未确认，请刷新核对'))
    open(result.申请)
    issued.value = result.出库单号
  } catch (e) {
    scanError(tt(errMsg(e) || '提交失败'))
  } finally {
    posting.value = false
  }
}
defineExpose({ locked, loading, refresh, resume, scanError, locate })
</script>

<style scoped>
.oi {
  grid-column: 1 / -1; width: min(100%, 760px); margin: 0 auto; padding: 0 12px;
  overflow-wrap: anywhere; color: var(--el-text-color-primary); font-size: 14px;
  font-variant-numeric: tabular-nums; line-height: 1.5;
}
.oi-card {
  display: block; width: 100%; margin-top: 10px; padding: 12px; scroll-margin-top: 58px;
  border-radius: 8px; border: 1px solid var(--el-border-color-lighter); background: var(--el-bg-color);
}
.oi-link { font: inherit; color: inherit; text-align: left; cursor: pointer; }
.oi-link:active { border-color: var(--el-color-primary); }
.oi-row, .oi-foot, .oi-stats { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.oi-row + .oi-row, .oi-meta + .oi-row, .oi-pages, .oi-stats, .oi-summary { margin-top: 8px; }
.oi-row :deep(.el-input) { min-width: 0; flex: 1; }
.oi-row :deep(.el-button) { margin-left: 0; }
.oi-row :deep(.el-button--large) { height: 44px; padding: 0 10px; }
.oi-row :deep(.el-input__inner) { font-size: 16px; }
.oi-badge { font-size: 12px; border-radius: 5px; padding: 3px 7px; flex: none; }
.oi-badge, .oi-summary { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.oi-summary { padding: 4px 10px 10px; border-radius: 6px; }
.oi-muted, .oi-meta { font-size: 13px; color: var(--el-text-color-secondary); }
.oi-meta, .oi-desc { display: block; margin-top: 4px; }
.oi-desc { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.oi-stats { flex-wrap: wrap; justify-content: flex-start; font-size: 13px; }
.oi-success { color: var(--el-color-success-dark-2); padding: 10px 0; }
.oi-error { color: var(--el-color-danger); scroll-margin-bottom: 80px; }
.oi-foot {
  position: sticky; bottom: 0; padding: 10px 0; background: var(--el-bg-color-page);
  font-weight: 600; z-index: 1;
}
</style>
