<template>
  <el-drawer v-model="shown" direction="btt" size="78%" append-to-body
    :title="tt('选择申请')" class="other-pick-selector" @closed="$emit('closed')">
    <div class="ops-content">
      <div class="ops-row">
        <el-input v-model="keyword" clearable size="large" :placeholder="tt('搜索申请单号、申请人或物料')"
          @keyup.enter="load(1)" @clear="load(1)" />
        <el-button type="primary" size="large" :loading="loading" @click="load(1)">{{ tt('查询') }}</el-button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <el-empty v-else-if="!loading && !records.length" :description="tt('暂无待发申请')" :image-size="70" />
      <button v-for="item in records" :key="item.id" type="button" class="ops-item"
        :disabled="loading" @click="choose(item)">
        <span class="ops-row">
          <strong>{{ item.申请人 }} · {{ item.部门 }}</strong>
          <b>{{ tt('待发{n}项').replace('{n}', pendingLines(item)) }} ›</b>
        </span>
        <span class="ops-items">{{ item.明细.filter(l => l.待发数量 > 0).map(l => l.物料名称 || l.物料编码).join(' · ') }}</span>
        <small>{{ item.申请时间 }} · {{ item.申请单号 }}</small>
      </button>
      <div v-if="total > 10" class="ops-row">
        <el-button :disabled="page <= 1 || loading" @click="load(page - 1)">{{ tt('上一页') }}</el-button>
        <span>{{ page }} / {{ Math.ceil(total / 10) }}</span>
        <el-button :disabled="page * 10 >= total || loading" @click="load(page + 1)">{{ tt('下一页') }}</el-button>
      </div>
    </div>
  </el-drawer>
</template>

<script setup>
import { ref, onDeactivated } from 'vue'
import { tt } from '@/i18n'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import { useUserStore } from '@/stores/user'
import { pendingLines } from './otherPickIssue'

const emit = defineEmits(['select', 'closed'])
const user = useUserStore()
const shown = ref(false)
const records = ref([])
const keyword = ref('')
const page = ref(1)
const total = ref(0)
const error = ref('')
const loading = ref(false)
let generation = 0
let session

function open() {
  session = user.token
  keyword.value = ''
  records.value = []
  total.value = 0
  shown.value = true
  load(1)
}

function checkSession() {
  if (session && session === user.token && session === localStorage.getItem('mes_token')) return true
  error.value = tt('登录账号已变化，请重新登录')
  records.value = []
  return false
}

async function load(target) {
  const token = ++generation
  if (!checkSession()) return
  loading.value = true
  error.value = ''
  try {
    const params = { page: target, keyword: keyword.value.trim(), pending: true }
    const result = unwrapStrict(await request.get('/px/otherPick/warehouse', { params }))
    if (token !== generation || !shown.value || !checkSession()) return
    if (target > 1 && !result.列表.length) return load(1)
    records.value = result.列表.filter(pendingLines)
    total.value = result.总数
    page.value = target
  } catch (e) {
    if (token !== generation) return
    records.value = []
    error.value = tt(errMsg(e) || '查询失败')
  } finally {
    if (token === generation) loading.value = false
  }
}

function choose(item) {
  if (!shown.value || loading.value || !checkSession()) return
  shown.value = false
  emit('select', item)
}

onDeactivated(() => { shown.value = false })
defineExpose({ open, shown })
</script>

<style scoped>
:global(.other-pick-selector.el-drawer) { border-radius: 16px 16px 0 0; }
:global(.other-pick-selector .el-drawer__header) { margin: 0; padding: 16px 16px 0; }
:global(.other-pick-selector .el-drawer__body) { padding: 14px 16px; }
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
</style>
