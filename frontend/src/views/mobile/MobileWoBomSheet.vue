<template>
  <main class="mobile-bom">
    <section class="scan-card">
      <h2>{{ tt('工单物料表') }}</h2>
      <form class="scan-row" @submit.prevent="lookup">
        <el-input v-model="keyword" clearable :placeholder="tt('扫工单码或输工单号')" @input="reset" />
        <el-button type="primary" native-type="submit" :loading="loading">{{ tt('查询') }}</el-button>
        <el-button v-if="nativeScan" :disabled="scanning" @click="scan">{{ tt('扫码') }}</el-button>
      </form>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <fieldset v-if="rows.length > 1">
        <legend>{{ tt('选择工单行') }}</legend>
        <button v-for="row in rows" :key="row.行id" type="button" class="line"
                :aria-pressed="selected?.行id === row.行id" @click="selected = row">
          <strong>{{ row.工单号 }} #{{ row.工单行号 }}</strong>
          <span>{{ row.产品编码 }} · {{ row.产品名称 }}</span>
          <span>{{ row.产品规格 }} · {{ tt('排产数量') }} {{ row.排产数量 }}</span>
        </button>
      </fieldset>
    </section>
    <WoBomPreview v-if="selected" :key="selected.行id" :row="selected" station />
  </main>
</template>

<script setup>
import { onBeforeUnmount, ref } from 'vue'
import request from '@core/request'
import { errMsg, unwrapStrict } from '@/business/engine'
import { hasNativeScan, scanOnce } from '@/business/nativeScan'
import { resolveWoBomLookup } from '@/business/woBomSheet'
import { tt } from '@/i18n'
import WoBomPreview from '@/views/modules/plan/WoBomPreview.vue'

const nativeScan = hasNativeScan()
const keyword = ref('')
const rows = ref([])
const selected = ref(null)
const loading = ref(false)
const scanning = ref(false)
const error = ref('')
let generation = 0
let disposed = false

onBeforeUnmount(() => { disposed = true; generation++ })
function reset() {
  generation++
  rows.value = []
  selected.value = null
  error.value = ''
  loading.value = false
}
async function scan() {
  if (scanning.value) return
  scanning.value = true
  const id = generation
  try {
    const result = await scanOnce({ formats: ['QR_CODE', 'CODE_128', 'CODE_39'] })
    if (disposed || id !== generation) return
    if (result.ok) {
      keyword.value = result.text
      await lookup()
    } else if (result.reason !== 'cancelled') {
      reset()
      error.value = tt('未能识别工单码')
    }
  } catch (e) {
    if (!disposed && id === generation) {
      reset()
      error.value = tt(errMsg(e) || '未能识别工单码')
    }
  } finally {
    scanning.value = false
  }
}
async function lookup() {
  reset()
  const id = generation
  const { params, error: inputError } = resolveWoBomLookup(keyword.value)
  if (!params) { error.value = tt(inputError); return }
  loading.value = true
  try {
    const data = unwrapStrict(await request.get('/px/woBomSheet/lines', { params, headers: { 'X-Mobile-Page': 'MOBILE_WO_BOM_SHEET' } }))
    if (id !== generation) return
    const list = Array.isArray(data?.list) ? data.list : []
    rows.value = params.lineNo ? list.filter(row => Number(row.工单行号) === params.lineNo) : list
    if (rows.value.length === 1) selected.value = rows.value[0]
    else if (!rows.value.length) error.value = tt('没有找到这张工单的有效行')
  } catch (e) {
    if (id === generation) error.value = tt(errMsg(e))
  } finally {
    if (id === generation) loading.value = false
  }
}
</script>

<style scoped>
.mobile-bom { padding: 10px; min-width: 0; }
.scan-card { padding: 12px; border-radius: 8px; background: var(--el-bg-color); margin-bottom: 10px; }
h2 { margin: 0 0 10px; font-size: 18px; }
.scan-row { display: flex; flex-wrap: wrap; gap: 8px; }
.scan-row .el-input { flex: 1 1 140px; min-width: 0; }
.scan-row .el-button { margin: 0; }
fieldset { margin: 10px 0 0; padding: 0; border: 0; min-width: 0; }
.line { display: grid; text-align: left; width: 100%; gap: 4px; margin-top: 6px; padding: 8px; border: 1px solid var(--el-border-color); border-radius: 6px; background: var(--el-fill-color-lighter); color: var(--el-text-color-primary); overflow-wrap: anywhere; }
.line[aria-pressed=true] { border-color: var(--el-color-primary); }
.error { color: var(--el-color-danger); margin-bottom: 0; }
</style>
