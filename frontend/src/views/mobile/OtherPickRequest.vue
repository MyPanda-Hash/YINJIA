<template>
  <div class="op-request">
    <section v-if="editable" class="op-card">
      <h3>{{ tt('扫物料码') }}</h3>
      <p>{{ tt('扫入所需物料，填好数量后一起提交。') }}</p>
      <div class="op-bar">
        <el-input ref="scanInput" v-model="scanText" size="large" clearable :disabled="locked"
          :placeholder="tt('扫码或输入编码')" @keyup.enter="enterMaterial" />
        <el-button size="large" :disabled="locked" @click="enterMaterial">{{ tt('添加') }}</el-button>
        <el-button v-if="camera" type="primary" size="large" :disabled="locked" @click="emit('scan')">{{ tt('扫码') }}</el-button>
      </div>
      <p v-if="adding" role="status">{{ tt('正在查询物料') }}</p>
      <p v-for="(message, index) in notices" :key="index" role="alert">{{ message }}</p>
      <label class="op-dept">
        <span>{{ tt('领料部门') }}</span>
        <el-select v-model="deptId" filterable size="large" :disabled="locked || deptLoading"
          :loading="deptLoading" :placeholder="tt('请选择领料部门')">
          <el-option v-for="dept in departments" :key="dept.id"
            :label="dept.名称 || dept.编码" :value="Number(dept.id)" />
        </el-select>
      </label>
      <p v-if="deptError" role="alert">{{ deptError }}</p>
      <div v-for="(row, index) in lines" :key="row.物料编码" class="op-material">
        <div>
          <b>{{ row.物料名称 || row.物料编码 }}</b>
          <p>{{ row.物料编码 }} {{ row.规格型号 }}</p>
        </div>
        <el-button text type="danger" :disabled="locked" @click="lines.splice(index, 1)">{{ tt('移除') }}</el-button>
        <label class="op-input">
          <span>{{ tt('申请数量') }} {{ row.计量单位 }}</span>
          <el-input v-model="row.数量" inputmode="decimal" size="large" :disabled="locked"
            :aria-label="row.物料编码 + ' ' + tt('申请数量')" placeholder="0" @focus="$event.target.select()"
            @keyup.enter="focusCode" />
        </label>
        <p v-if="row.数量 && !validQuantity(row.数量)" class="op-full" role="alert">{{ tt(quantityHint) }}</p>
      </div>
      <el-button v-if="lines.length" type="primary" size="large" class="op-submit"
        :disabled="!draft || adding || locked || deptLoading" :loading="saving && !target" @click="submit">
        {{ tt('提交申请') }} ({{ lines.length }})
      </el-button>
      <p v-if="submitError" role="alert">{{ submitError }}</p>
    </section>

    <section class="op-card">
      <h3>{{ tt('我的其他领料申请') }} <small>{{ total }}</small></h3>
      <div class="op-bar">
        <el-input v-model="keyword" size="large" clearable :disabled="locked"
          :placeholder="tt('申请单号或物料')" @keyup.enter="loadMine(1)" @clear="loadMine(1)" />
        <el-button size="large" :loading="loading" :disabled="locked" @click="loadMine(1)">{{ tt('查询') }}</el-button>
      </div>
      <p v-if="savedNo" class="op-saved" role="status">{{ tt('申请已更新') }} · {{ savedNo }}</p>
      <p v-if="listError" role="alert">{{ listError }}</p>
      <p v-else-if="!docs.length && !loading">{{ tt('没有查到领料申请') }}</p>
      <article v-for="doc in docs" :key="doc.id" class="op-doc">
        <header>
          <strong>{{ doc.申请单号 }}</strong>
          <p>{{ doc.申请时间 }} · {{ doc.申请人 }} {{ doc.部门 }}</p>
          <p v-if="doc.出库单号?.length">{{ tt('出库单号') }} {{ doc.出库单号.join(' / ') }}</p>
        </header>
        <div v-for="line in doc.明细" :key="line.id" class="op-item">
          <b>{{ line.物料名称 || line.物料编码 }} <small>{{ line.计量单位 }}</small></b>
          <p>{{ line.物料编码 }} {{ line.规格型号 }}</p>
          <dl>
            <div><dt>{{ tt('申请数量') }}</dt><dd>{{ fmtQty(line.申请数量) }}</dd></div>
            <div><dt>{{ tt('已发数量') }}</dt><dd>{{ fmtQty(line.已发数量) }}</dd></div>
            <div><dt>{{ tt('撤回数量') }}</dt><dd>{{ fmtQty(line.撤回数量) }}</dd></div>
            <div :class="{ pending: line.待发数量 > 0 }"><dt>{{ tt('待发数量') }}</dt><dd>{{ fmtQty(line.待发数量) }}</dd></div>
          </dl>
          <div v-if="editable" class="op-actions">
            <el-button v-if="line.待发数量 > 0" plain type="danger" :disabled="locked || loading"
              @click="edit(doc, line, 'withdraw')">{{ tt('撤回待发数量') }}</el-button>
            <el-button plain type="primary" :disabled="locked || loading"
              @click="edit(doc, line, 'add')">{{ tt('追加数量') }}</el-button>
          </div>
        </div>
      </article>
      <div v-if="pages > 1" class="op-pager">
        <el-button :disabled="page <= 1 || loading || locked" @click="loadMine(page - 1)">{{ tt('上一页') }}</el-button>
        <span>{{ page }} / {{ pages }}</span>
        <el-button :disabled="page >= pages || loading || locked" @click="loadMine(page + 1)">{{ tt('下一页') }}</el-button>
      </div>
    </section>

    <el-dialog v-if="target" :model-value="true" append-to-body width="min(92%, 410px)" align-center
      :title="withdraw ? tt('撤回待发数量') : tt('追加数量')" :show-close="!saving"
      :close-on-click-modal="false" :close-on-press-escape="!saving" @close="target = null">
      <div class="op-confirm">
        <b>{{ target.doc.申请单号 }}</b>
        <p>{{ target.line.物料名称 }} {{ target.line.物料编码 }} {{ target.line.规格型号 }}</p>
        <p>{{ tt('已发数量') }} {{ fmtQty(target.line.已发数量) }} {{ target.line.计量单位 }}</p>
        <p>{{ tt('待发数量') }} {{ fmtQty(target.line.待发数量) }} {{ target.line.计量单位 }}</p>
        <p v-if="withdraw">{{ tt('撤回本行全部待发数量，已发部分保持不变。') }}</p>
        <template v-else>
          <label class="op-input">
            <span>{{ tt('本次追加') }} {{ target.line.计量单位 }}</span>
            <el-input v-model="amount" size="large" inputmode="decimal" placeholder="0" :disabled="saving"
              :aria-label="tt('本次追加')" />
          </label>
          <p v-if="amount && !validQuantity(amount)" role="alert">{{ tt(quantityHint) }}</p>
          <p v-if="change">{{ tt('追加后待发') }} {{ fmtQty(Number(target.line.待发数量) + change.数量) }} {{ target.line.计量单位 }}</p>
        </template>
        <p v-if="changeError" role="alert">{{ changeError }}</p>
      </div>
      <template #footer>
        <div class="op-actions">
          <el-button size="large" :disabled="saving" @click="target = null">{{ tt('取消') }}</el-button>
          <el-button size="large" :type="withdraw ? 'danger' : 'primary'" :disabled="!change || !!changeError"
            :loading="saving" @click="confirm">{{ withdraw ? tt('确认撤回') : tt('确认追加申请') }}</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'
import { fmtQty } from '@/business/mobilePick'
import { focusScanNow } from '@/business/scanFocus'
import { useUserStore } from '@/stores/user'
import { addMaterial, changeRequest, createRequest, requestDraft, requestMaterialCode, validQuantity } from './otherPickRequest'

const props = defineProps({ active: Boolean, editable: Boolean, camera: Boolean })
const emit = defineEmits(['scan'])
const user = useUserStore()
const base = '/px/otherPick'
const quantityHint = '请输入大于零的数量，最多保留四位小数。'
const scanInput = ref(null)
const scanText = ref('')
const adding = ref(false)
const notices = ref([])
const lines = ref([])
const departments = ref([])
const deptId = ref(null)
const deptLoading = ref(false)
const deptError = ref('')
const draft = computed(() => requestDraft(lines.value, deptId.value))
const submitError = ref('')
const saving = ref(false)
const savedNo = ref('')
const keyword = ref('')
const loading = ref(false)
const listError = ref('')
const docs = ref([])
const total = ref(0)
const page = ref(1)
const pages = computed(() => Math.ceil(total.value / 10))
const target = ref(null)
const amount = ref('')
const withdraw = computed(() => target.value?.action === 'withdraw')
const change = computed(() => changeRequest(target.value, amount.value))
const changeError = ref('')
const locked = computed(() => saving.value || !!target.value)

// 同一浏览器其他页签换账号后，Axios 读取的将是新令牌。不能把旧清单提交给新账号。
function requireSession() {
  if (!user.token || user.token !== localStorage.getItem('mes_token')) throw new Error('登录账号已变化，请重新登录')
}

async function loadDepartments() {
  if (!props.editable || deptLoading.value) return
  deptError.value = ''
  deptLoading.value = true
  try {
    const [all, mine] = await Promise.all([request.get('/px/mobilePick/depts'), request.get('/px/mobilePick/myDept')])
    departments.value = unwrapStrict(all) || []
    const own = Number(unwrapStrict(mine)?.id)
    if (!deptId.value) deptId.value = own || null
  } catch (e) {
    deptError.value = tt(errMsg(e) || '部门加载失败，请刷新重试')
  } finally {
    deptLoading.value = false
  }
}

function focusCode() {
  focusScanNow(() => props.active && props.editable && !locked.value ? scanInput.value : null)
}

function enterMaterial() {
  const code = scanText.value
  scanText.value = ''
  addCodes([code])
  focusCode()
}

function scanError(message) { notices.value = [message] }

// PDA 连扫时，前一条查询未返回也接收下一条，按扫码顺序加入。
const queue = []
async function addCodes(codes) {
  if (!props.active || !props.editable || locked.value || !Array.isArray(codes) || !codes.length) return
  queue.push(...codes)
  if (adding.value) return
  adding.value = true
  notices.value = []
  savedNo.value = submitError.value = ''
  try {
    while (queue.length) {
      const code = requestMaterialCode(queue.shift())
      if (!code) {
        notices.value.push(tt('请扫描或输入有效物料码'))
        continue
      }
      try {
        const material = unwrapStrict(await request.get(base + '/material', { params: { code } }))
        const result = addMaterial(lines.value, code, material)
        if (result === 'missing') notices.value.push(code + ' · ' + tt('未找到对应物料'))
        if (result === 'duplicate') notices.value.push(code + ' · ' + tt('物料已在清单中，请直接修改数量'))
      } catch (e) {
        notices.value.push(code + ' · ' + tt(errMsg(e) || '查询失败'))
      }
    }
  } finally {
    adding.value = false
  }
}

let queryId = 0
async function loadMine(current) {
  const id = ++queryId
  loading.value = true
  listError.value = ''
  try {
    requireSession()
    const data = unwrapStrict(await request.get(base + '/mine', { params: { page: current, keyword: keyword.value.trim() } }))
    if (id !== queryId) return
    requireSession()
    if (current > 1 && !data.列表.length) return loadMine(1)
    docs.value = data.列表
    total.value = Number(data.总数)
    page.value = current
  } catch (e) {
    if (id !== queryId) return
    docs.value = []
    total.value = 0
    listError.value = tt(errMsg(e) || '查询失败')
  } finally {
    if (id === queryId) loading.value = false
  }
}

let previous
async function submit() {
  if (!props.active || locked.value || !draft.value || adding.value || deptLoading.value || !props.editable) return
  saving.value = true
  savedNo.value = submitError.value = ''
  try {
    requireSession()
    previous = createRequest(draft.value, previous)
    const doc = unwrapStrict(await request.post(base + '/create', previous.body))
    savedNo.value = doc.申请单号
    previous = null
    lines.value = []
    notices.value = []
    keyword.value = ''
    await loadMine(1)
  } catch (e) {
    submitError.value = tt(errMsg(e) || '申请未确认，请刷新核对')
  } finally {
    saving.value = false
    if (savedNo.value) focusCode()
  }
}

function edit(doc, line, action) {
  amount.value = changeError.value = savedNo.value = ''
  target.value = { doc, line, action }
}

async function confirm() {
  if (!props.active || !props.editable || saving.value || !change.value || changeError.value) return
  saving.value = true
  try {
    requireSession()
    const doc = unwrapStrict(await request.post(base + '/' + target.value.action, change.value))
    docs.value = docs.value.map(row => row.id === doc.id ? doc : row)
    savedNo.value = doc.申请单号
    target.value = null
  } catch (e) {
    // 版本冲突或响应丢失时先重查，旧确认框不得基于新版数据重新发起操作。
    changeError.value = tt(errMsg(e) || '申请未确认，请刷新核对')
    await loadMine(page.value)
  } finally {
    saving.value = false
  }
}

function refresh() {
  if (locked.value) return
  savedNo.value = ''
  focusCode()
  return Promise.all([loadDepartments(), loadMine(page.value)])
}
watch(() => props.active, active => {
  if (!active) return
  refresh()
}, { immediate: true })
defineExpose({ addCodes, scanError, refresh, loading, locked })
</script>

<style scoped>
.op-request, .op-confirm { font-size: 14px; overflow-wrap: anywhere; line-height: 1.5; }
.op-card {
  margin: 10px 12px 0; padding: 12px; background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter); border-radius: 8px;
}
.op-card h3 { margin: 0; font-size: 15px; }
.op-card p, .op-confirm p { margin: 4px 0; color: var(--el-text-color-regular); }
.op-card p[role="alert"], .op-confirm p[role="alert"] { color: var(--el-color-danger); }
.op-card .op-saved { color: var(--el-color-success-dark-2); }
.op-bar, .op-dept, .op-input, .op-actions, .op-pager {
  display: flex; gap: 8px; align-items: center; margin-top: 10px;
}
.op-bar :deep(.el-input), .op-dept :deep(.el-select) { min-width: 0; flex: 1; }
.op-card :deep(.el-input__inner), .op-confirm :deep(.el-input__inner) { font-size: 16px; }
.op-card :deep(.el-button), .op-actions :deep(.el-button) {
  margin-left: 0; padding: 8px 12px; min-height: 44px; height: auto; white-space: normal; line-height: 1.4;
}
.op-material {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; column-gap: 8px;
  border-top: 1px solid var(--el-border-color-light); margin-top: 12px; padding-top: 12px;
}
.op-material p, .op-doc p { font-size: 13px; }
.op-input, .op-full { grid-column: 1 / -1; justify-content: space-between; }
.op-input :deep(.el-input) { width: 46%; flex-shrink: 0; }
.op-submit { width: 100%; margin-top: 12px; }
.op-doc { margin-top: 14px; border: 1px solid var(--el-border-color-light); border-radius: 8px; }
.op-doc header { padding: 10px; background: var(--el-fill-color-light); }
.op-doc header p { margin-bottom: 0; }
.op-item { padding: 10px; }
.op-item + .op-item { border-top: 1px solid var(--el-border-color-lighter); }
.op-item dl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 10px 0; }
.op-item dt { color: var(--el-text-color-regular); font-size: 12px; }
.op-item dd { margin: 0; font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; }
.op-item .pending, .op-item .pending dt { color: var(--el-color-primary); }
.op-actions { flex-wrap: wrap; justify-content: flex-end; }
.op-pager { flex-wrap: wrap; justify-content: space-between; }
@media (max-width: 480px) {
  .op-item dl { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .op-actions :deep(.el-button) { flex: 1; }
}
</style>
