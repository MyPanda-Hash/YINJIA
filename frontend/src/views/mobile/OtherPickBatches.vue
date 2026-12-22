<template>
  <div class="oib" ref="editor">
    <strong>{{ line.物料名称 }} · {{ line.物料编码 }}</strong>
    <div class="oib-meta">{{ line.规格型号 }} {{ tt('待发') }} {{ fmtQty(line.待发数量) }} {{ line.计量单位 }}</div>
    <label class="oib-row">
      <b>{{ tt('本轮数量') }}</b>
      <el-input v-model="quantity" ref="amount" size="large" inputmode="decimal" placeholder="0"
        :aria-label="tt('本轮数量')" @focus="$event.target.select()" />
      <span>{{ line.计量单位 }}</span>
    </label>
    <p v-if="quantity && validation" class="oib-warn" role="alert">{{ tt(validation) }}</p>
    <p v-if="batch">{{ tt('扫码批号') }} {{ batch }}</p>
    <p v-if="loading">{{ tt('正在查询仓库和批次') }}</p>
    <template v-else>
      <p v-if="selection.missing" class="oib-warn">{{ tt('原仓库或批次已变化，请重新选择。') }}</p>
      <div v-if="offerBatch" class="oib-row">
        <span>{{ tt('扫码批号与本轮分配不同') }}</span>
        <el-button type="primary" plain @click="useScanned">{{ tt('改用扫码批号') }}</el-button>
      </div>
      <div v-if="rows.length" class="oib-row">
        <el-checkbox v-model="manual">{{ tt('手选仓库') }}</el-checkbox>
        <el-button v-if="!manual" text type="primary" @click="selectBatches(null)">{{ tt('自动分配') }}</el-button>
      </div>
      <template v-if="manual">
        <el-select v-model="warehouse" filterable size="large" :placeholder="tt('请选择发料仓库')">
          <el-option v-for="wh in warehouses" :key="wh.仓库编码" :value="wh.仓库编码"
            :label="[wh.仓库, wh.仓库编码].filter(Boolean).join(' · ')" />
        </el-select>
        <el-input v-model="lot" clearable size="large" :placeholder="tt('批号（可选）')" />
        <p v-if="lot.length > 50" class="oib-warn" role="alert">{{ tt('批号不能超过50个字符') }}</p>
        <p class="oib-warn">{{ tt('手选仓库后请核对批号和实际库存') }}</p>
      </template>
      <template v-else-if="rows.length">
        <div class="oib-batch oib-meta">
          <span>{{ tt('仓库及批号') }}</span><span>{{ tt('现存量') }}</span><span>{{ tt('本轮数量') }}</span>
        </div>
        <label v-for="(row, i) in allocation.rows" :key="i" class="oib-batch">
          <span>
            <input type="checkbox" :checked="row.checked" @change="toggle(i, $event.target.checked)" />
            {{ row.warehouse }} · {{ row.lot || tt('无批次') }}
            <b v-if="batch && row.lot === batch">{{ tt('扫到') }}</b>
          </span>
          <span>{{ fmtQty(row.avail) }}</span><b>{{ fmtQty(row.qty) }}</b>
        </label>
        <p v-if="!validation && !draft" class="oib-warn">{{ tt('请先选择发料仓库或批次') }}</p>
        <p v-else-if="allocation.rows.some(r => r.qty > r.avail)" class="oib-warn">{{ tt('原分配超过当前库存，请核对。') }}</p>
        <p v-else-if="draft && allocation.shortage > 0" class="oib-warn">
          {{ tt('可用量不足，差额仍从以下仓库发出') }}
          {{ deficitTarget.warehouse }} · {{ deficitTarget.lot || tt('无批次') }} · {{ fmtQty(allocation.shortage) }}
        </p>
      </template>
    </template>
    <p v-if="error" role="alert" class="oib-warn">{{ error }}</p>
    <div class="oib-row">
      <el-button size="large" @click="$emit('cancel')">{{ tt('取消') }}</el-button>
      <el-button v-if="error" size="large" @click="load">{{ tt('重试') }}</el-button>
      <el-button size="large" type="primary" :disabled="!draft || loading" @click="$emit('save', draft)">
        {{ tt('确认数量') }}
      </el-button>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, toRefs } from 'vue'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'
import { fmtQty } from '@/business/mobilePick'
import { allocateSelection, issueAllocation, issueQuantityError, issueSelection } from './otherPickIssue'

const props = defineProps({
  docId: [Number, String], line: Object, batch: String, previous: Object,
})
defineEmits(['cancel', 'save'])
const editor = ref(null)
const amount = ref(null)
const loading = ref(false)
const error = ref('')
let stock = []
const warehouses = ref([])
const quantity = ref(String(props.previous?.quantity ?? ''))
const selection = reactive({ rows: [], manual: false, warehouse: '', lot: '', checked: null })
const { rows, manual, warehouse, lot, checked } = toRefs(selection)
const offerBatch = ref(false)
const validation = computed(() => issueQuantityError(props.line, quantity.value))
const allocation = computed(() => {
  const need = validation.value ? 0 : Number(quantity.value)
  return allocateSelection(rows.value, need, checked.value, need === props.previous?.quantity && selection.quantities)
})
const deficitTarget = computed(() => allocation.value.rows.find(row => row.checked && row.scanned)
  || allocation.value.rows.find(row => row.checked))
const draft = computed(() => {
  let fallback
  if (manual.value) {
    const wh = warehouses.value.find(item => item.仓库编码 === warehouse.value)
    if (!wh || lot.value.length > 50) return null
    fallback = { ...wh, 仓库: wh.仓库 || wh.仓库编码, 批号: lot.value }
  }
  return issueAllocation(props.line, quantity.value, allocation.value.rows, fallback)
})

function selectBatches(next) {
  selection.quantities = null
  selection.missing = false
  checked.value = next
}

function toggle(i, on) {
  selectBatches(allocation.value.rows.map((row, index) => index === i ? on : row.checked))
}

function useScanned() {
  offerBatch.value = false
  selectBatches(null)
  Object.assign(selection, issueSelection(stock, warehouses.value, props.line.物料编码, props.batch))
  // 指定改用扫码批次时，没查到该批次也不能直接改发别的批号。
  if (!rows.value.some(r => r.scanned)) manual.value = true
}

async function load() {
  loading.value = true
  error.value = ''
  const params = { id: props.docId, code: props.line.物料编码 }
  try {
    const [result, options] = await Promise.all([
      request.get('/px/otherPick/stock', { params }),
      request.get('/px/otherPick/warehouses'),
    ])
    stock = unwrapStrict(result)
    warehouses.value = unwrapStrict(options)
    Object.assign(selection, issueSelection(stock, warehouses.value, params.code, props.batch, props.previous))
    offerBatch.value = !!props.batch && !!props.previous?.parts.some(p => p.批号 !== props.batch)
    if (manual.value && !warehouses.value.length) error.value = tt('没有可选的发料仓库')
  } catch (e) {
    error.value = tt(errMsg(e) || '查询失败')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  editor.value?.scrollIntoView({ block: 'start' })
  amount.value?.focus()
  load()
})
</script>

<style scoped>
.oib { border-color: var(--el-color-primary-light-5); }
.oib-row { display: flex; gap: 8px; justify-content: space-between; align-items: center; margin-top: 10px; }
.oib-row :deep(.el-input) { flex: 1; min-width: 90px; }
.oib :deep(.el-input__inner) { font-size: 16px; }
.oib :deep(.el-button) { height: 44px; margin: 0; padding: 0 12px; }
.oib > .el-input, .oib > .el-select { margin-top: 8px; }
.oib p { margin: 8px 0 0; font-size: 13px; }
.oib-meta { margin-top: 4px; color: var(--el-text-color-secondary); font-size: 13px; }
.oib-warn { color: var(--el-color-warning-dark-2); }
.oib-batch { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 6px; align-items: center; text-align: right; }
.oib-batch > :first-child { text-align: left; }
label.oib-batch { min-height: 44px; border-bottom: 1px solid var(--el-border-color-lighter); cursor: pointer; }
.oib-batch input { width: 18px; height: 18px; margin: 0; vertical-align: middle; accent-color: var(--el-color-primary); }
.oib-batch b { color: var(--el-color-primary); }
</style>
