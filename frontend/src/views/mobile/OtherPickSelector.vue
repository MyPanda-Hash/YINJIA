<template>
  <el-drawer v-model="shown" direction="btt" :size="scan ? 'auto' : '78%'" append-to-body
    :title="title" class="other-pick-selector" @close="cancel" @closed="$emit('closed')">
    <div class="ops-content">
      <div v-if="scan" class="ops-material">
        <strong>{{ material?.物料名称 }}</strong>
        {{ [scan.code, material?.规格型号].filter(Boolean).join(' · ') }}
      </div>
      <div v-else class="ops-row">
        <el-input v-model="keyword" clearable size="large" :placeholder="tt('搜索申请单号、申请人或物料')"
          @keyup.enter="load(1)" @clear="load(1)" />
        <el-button type="primary" size="large" :loading="loading" @click="load(1)">{{ tt('查询') }}</el-button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-else-if="scan">
        <button v-for="{doc, line} in records" :key="doc.id" type="button" class="ops-item ops-match"
          :disabled="loading" @click="choose(doc)">
          <span class="ops-row">
            <strong>{{ doc.申请人 }} · {{ doc.部门 }}</strong>
            <b>{{ tt('关联申请') }} ›</b>
          </span>
          <span class="ops-qty">{{ tt('待发') }} {{ fmtQty(line.待发数量) }} {{ line.计量单位 }}</span>
          <small>{{ doc.申请时间 }} · {{ doc.申请单号 }}</small>
        </button>
      </template>
      <el-empty v-else-if="!loading && !records.length" :description="tt('暂无待发申请')" :image-size="70" />
      <template v-else>
        <button v-for="item in records" :key="item.id" type="button" class="ops-item"
          :disabled="loading" @click="choose(item)">
          <span class="ops-row">
            <strong>{{ item.申请人 }} · {{ item.部门 }}</strong>
            <b>{{ tt('待发{n}项').replace('{n}', pendingLines(item)) }} ›</b>
          </span>
          <span class="ops-items">{{ item.明细.filter(l => l.待发数量 > 0).map(l => l.物料名称 || l.物料编码).join(' · ') }}</span>
          <small>{{ item.申请时间 }} · {{ item.申请单号 }}</small>
        </button>
      </template>
      <div v-if="!error && total > 10" class="ops-row">
        <el-button :disabled="page <= 1 || loading" @click="load(page - 1)">{{ tt('上一页') }}</el-button>
        <span>{{ page }} / {{ Math.ceil(total / 10) }}</span>
        <el-button :disabled="page * 10 >= total || loading" @click="load(page + 1)">{{ tt('下一页') }}</el-button>
      </div>
    </div>
    <template v-if="scan" #footer>
      <div class="ops-content ops-actions">
        <span>{{ tt('直接出库不会扣减申请待发数量') }}</span>
        <div>
          <el-button class="ops-direct" size="large" :disabled="loading" @click="direct">{{ tt('直接出库') }}</el-button>
          <el-button v-if="error" class="ops-retry" size="large" type="primary" :loading="loading"
            @click="load(1)">{{ tt('重试') }}</el-button>
        </div>
      </div>
    </template>
  </el-drawer>
</template>

<script setup>
import { computed, ref, onDeactivated, onBeforeUnmount } from 'vue'
import { tt } from '@/i18n'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import { useUserStore } from '@/stores/user'
import { fmtQty } from '@/business/mobilePick'
import { pendingLines, scanMatches } from './otherPickIssue'

const emit = defineEmits(['select', 'closed', 'direct'])
const user = useUserStore()
const shown = ref(false)
const scan = ref(null)
const records = ref([])
const material = computed(() => records.value[0]?.line)
const keyword = ref('')
const page = ref(1)
const total = ref(0)
const error = ref('')
const loading = ref(false)
const title = computed(() => !scan.value ? tt('选择申请') :
  error.value ? tt('未能核对待发申请') : tt('当前物料存在待发领料申请'))
let generation = 0
let session

// 主动选单立即打开。扫码先查，查无待发时直接沿用原扫码流程，不闪出抽屉。
function open(scanned = null) {
  session = user.token
  scan.value = scanned
  keyword.value = ''
  records.value = []
  error.value = ''
  total.value = 0
  page.value = 1
  if (!scanned) shown.value = true
  return load(1)
}

function checkSession() {
  if (session && session === user.token && session === localStorage.getItem('mes_token')) return true
  error.value = tt('登录账号已变化，请重新登录')
  records.value = []
  shown.value = true
  return false
}

async function load(target) {
  const token = ++generation
  if (!checkSession()) return
  loading.value = true
  try {
    const result = unwrapStrict(scan.value
      ? await request.get('/px/otherPick/pendingByMaterial', { params: { code: scan.value.code, page: target } })
      : await request.get('/px/otherPick/warehouse', { params: { page: target, keyword: keyword.value.trim(), pending: true } }))
    if (token !== generation || !checkSession()) return
    if (target > 1 && !result.列表.length) return load(1)
    const rows = scan.value ? scanMatches(result, scan.value.raw) : result.列表.filter(pendingLines)
    if (!rows) throw new Error('Invalid pending request response')
    error.value = ''
    if (scan.value && !rows.length) {
      // 首次查询由扫码函数继续处理。抽屉中的重试也可能查到所有申请已发完。
      if (!shown.value) return true
      loading.value = false
      direct()
      return
    }
    records.value = rows
    total.value = result.总数
    page.value = target
    shown.value = true
  } catch (e) {
    if (token !== generation) return
    records.value = []
    error.value = scan.value ? tt('请重试，或确认无需关联后直接出库') : tt(errMsg(e) || '查询失败')
    shown.value = true
  } finally {
    if (token === generation) loading.value = false
  }
}

function choose(item) {
  if (!shown.value || loading.value || !checkSession()) return
  shown.value = false
  emit('select', item, scan.value?.raw)
}

function direct() {
  if (!shown.value || loading.value || !scan.value || !checkSession()) return
  shown.value = false
  emit('direct', scan.value.raw)
}

function cancel() {
  generation++
  loading.value = false
  shown.value = false
}

onDeactivated(cancel)
onBeforeUnmount(cancel)
defineExpose({ open, shown, cancel })
</script>

<style scoped>
:global(.other-pick-selector.el-drawer) { border-radius: 16px 16px 0 0; max-height: 84%; }
:global(.other-pick-selector .el-drawer__header) { margin: 0; padding: 16px 16px 0; }
:global(.other-pick-selector .el-drawer__body) { padding: 14px 16px; }
:global(.other-pick-selector .el-drawer__footer) { padding: 10px 16px max(12px, env(safe-area-inset-bottom)); border-top: 1px solid var(--el-border-color-light); }
.ops-content { margin: auto; max-width: 720px; color: var(--el-text-color-primary); }
.ops-row { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
.ops-row :deep(.el-input) { flex: 1; min-width: 0; }
.ops-item {
  display: block; width: 100%; padding: 14px 0; font: inherit; text-align: left; color: inherit;
  background: none; border: 0; border-bottom: 1px solid var(--el-border-color-light); cursor: pointer;
}
.ops-item:active { background: var(--el-color-primary-light-9); }
.ops-item strong { font-size: 16px; overflow-wrap: anywhere; }
.ops-item b { font-size: 14px; flex: none; color: var(--el-color-primary); }
.ops-items { display: block; margin: 5px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ops-item small { color: var(--el-text-color-secondary); font-size: 12px; }
.ops-content > .ops-row:last-child { margin-top: 12px; }
.ops-material { font-size: 14px; overflow-wrap: anywhere; color: var(--el-text-color-regular); }
.ops-material strong { margin-right: 6px; color: var(--el-text-color-primary); }
.ops-qty { display: block; margin: 5px 0; font-weight: 600; }
.ops-match b { background: var(--el-color-primary); color: white; border-radius: 7px; padding: 10px; }
.ops-actions { display: flex; align-items: center; gap: 10px; justify-content: space-between; flex-wrap: wrap; }
.ops-actions span { flex: 1 1 130px; font-size: 13px; text-align: left; color: var(--el-text-color-regular); }
.ops-actions > div { margin-left: auto; }
</style>
