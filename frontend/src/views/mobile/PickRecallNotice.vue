<template>
  <el-dialog :model-value="groups.length > 0" :title="tt('发料已退回')"
    append-to-body align-center destroy-on-close width="min(92vw, 460px)"
    :close-on-click-modal="false" :close-on-press-escape="false" :show-close="false">
    <div class="pr-scroll">
      <section v-for="g in groups" :key="g.id" class="pr-group">
        <div class="pr-title">
          <strong>{{ g.工单号 }} #{{ g.工单行号 }}</strong>
          <el-button v-if="!docId" type="primary" plain @click="dismiss(g)">{{ tt('查看请领单') }}</el-button>
        </div>
        <div v-if="g.领料类型" class="pr-round">
          <span>{{ tt(g.领料类型) }}</span>
          <span v-if="g.领料类型 === '组装' && g.批次号">{{ tt('第{n}批').replace('{n}', g.批次号) }}</span>
        </div>
        <div v-for="r in g.rounds" :key="r.轮次id" class="pr-round">
          <span>{{ tt('第{n}轮').replace('{n}', r.轮次) }}</span>
          <span>{{ r.领料单号 }}</span>
        </div>
        <p v-if="g.完成方式 === '结单'">{{ tt('这张请领单仍处于手工结单状态。如需发料，请确认车间已恢复请领，再撤销结单。') }}</p>
        <p v-else-if="g.状态 === '已完成'">{{ tt('这张请领单已完成，请勿重复发料。') }}</p>
        <p v-else>{{ tt('本轮已退回，请核对实际发料和待发数量，避免重复发料。') }}</p>
      </section>
    </div>
    <p v-if="editing" class="pr-warning">{{ tt('已保留未写入的内容。请记下数量，刷新后重新扫码。') }}</p>
    <template #footer>
      <el-button type="primary" size="large" @click="dismiss()">{{ tt('知道了') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useUserStore } from '@/stores/user'
import request from '@core/request'
import { unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'
import { acknowledgeRecalls, pendingRecalls, recallScope } from '@/business/mobilePickRecall'

const props = defineProps({ docId: Number, busy: Boolean, editing: Boolean })
const emit = defineEmits(['reload', 'open', 'visible'])
const user = useUserStore()
const scope = computed(() => recallScope(request.defaults.baseURL, user.userInfo?.factory || user.factory?.code, user.account))
const groups = ref([])
let timer, flight
let active = false

function display(items) {
  groups.value = items
  emit('visible', items.length > 0)
}

// 另一个浏览器标签页可能已切换账号。请求拦截器用的是 localStorage 的令牌。
function sameSession() {
  return !!(user.token && scope.value && localStorage.getItem('mes_token') === user.token)
}

function dismiss(group) {
  if (!sameSession()) return display([])
  acknowledgeRecalls(group ? [group] : groups.value, scope.value)
  display([])
  if (group) emit('open', group.id)
  else emit('reload')
}

async function poll() {
  clearTimeout(timer)
  if (!active || document.hidden || flight) return
  if (!sameSession()) return display([])
  if (props.busy || groups.value.length) {
    timer = setTimeout(poll, 1500)
    return
  }
  const current = new AbortController()
  flight = current
  try {
    const result = unwrapStrict(await request.get('/px/mobilePick/recalls', {
      params: props.docId ? { id: props.docId } : {}, signal: current.signal,
    }))
    if (flight !== current || document.hidden || props.busy || !sameSession()) return
    const items = pendingRecalls(result, scope.value, props.docId)
    if (items.length) display(items)
  } catch { /* 临时离线不打断扫码，下一轮查询重试。 */ }
  finally {
    if (flight === current) {
      flight = null
      timer = setTimeout(poll, props.busy ? 1500 : 15000)
    }
  }
}

function pause() {
  clearTimeout(timer)
  flight?.abort()
  flight = null
}

function onVisibility() {
  if (!document.hidden) return poll()
  pause()
  // 离开期间仓库可能已经重提。切回时重新查，不直接显示过期的退回。
  if (groups.value.length) display([])
}

function reset() {
  pause()
  display([])
  poll()
}

function onStorage(e) {
  if (e.key === 'mes_token' || e.key === scope.value) reset()
}

function start() {
  if (active) return
  active = true
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('storage', onStorage)
  poll()
}

function stop() {
  active = false
  pause()
  display([])
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('storage', onStorage)
}

onMounted(start)
onActivated(start)
onDeactivated(stop)
onBeforeUnmount(stop)
watch([scope, () => user.token, () => props.docId], reset)
</script>

<style scoped>
.pr-scroll { max-height: 45vh; overflow: auto; }
.pr-group + .pr-group { border-top: 1px solid var(--el-border-color-light); padding-top: 12px; }
.pr-title, .pr-round { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; overflow-wrap: anywhere; }
.pr-title { color: var(--el-text-color-primary); justify-content: space-between; }
.pr-round { font-variant-numeric: tabular-nums; margin-top: 6px; }
.pr-group p, .pr-warning { margin: 8px 0 12px; line-height: 1.5; }
.pr-warning { color: var(--el-color-warning-dark-2); }
</style>
