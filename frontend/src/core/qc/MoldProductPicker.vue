<template>
  <section class="mold-picker">
    <form class="mp-search" @submit.prevent="search(1)">
      <el-input v-model="keyword" clearable size="large" :placeholder="tt('扫码或输入产品、工单号')" @clear="search(1)" />
      <slot name="scan" :scan="scan" />
      <el-button type="primary" size="large" native-type="submit" :loading="busy">{{ tt('查询') }}</el-button>
    </form>
    <p v-if="error" role="alert" class="mp-error">{{ error }}</p>
    <p v-else-if="!busy && !rows.length" class="mp-muted">{{ tt(patrol ? '当天没有匹配的在产工单' : '没有匹配的工单') }}</p>
    <article v-for="(row,i) in rows" :key="[row.行id,row.工艺清单单号,i].join(':')" class="mp-result">
      <strong>{{ row.编号1 || row.产品编码 }}</strong> <span>{{ row.型号1 }}</span>
      <div>{{ row.工单号 }} #{{ row.工单行号 }} · {{ row.批次号 || '—' }}</div>
      <div>{{ [row.生产车间, row.生产线, row.排产班组].filter(Boolean).join(' / ') }}</div>
      <div class="mp-muted">{{ row.工艺清单单号 || tt('未匹配工艺清单') }} {{ row.工艺版本 }}</div>
      <template v-if="row.工艺清单单号">
        <div>{{ tt('长度') }} {{ rangeText(row.长度标准1, tt) || '—' }} · {{ tt('内径') }} {{ rangeText(row.内径标准1, tt) || '—' }} · {{ tt('重量') }} {{ rangeText(row.重量标准1, tt) || '—' }}</div>
      </template>
      <div class="mp-actions">
        <el-button v-if="!patrol && (row.已有单号 || row.历史单号)" size="large" :disabled="disabled"
          @click="emit('open',row.已有单号 || row.历史单号)">{{ tt('打开已有首件') }} {{ row.已有单号 || row.历史单号 }}</el-button>
        <el-button v-if="allowSelect && (patrol || !row.已有单号)" type="primary" size="large"
          :disabled="disabled || !row.工艺清单单号" @click="emit('select',row)">{{ tt(patrol ? '选用此产品' : '新建今日首件') }}</el-button>
      </div>
    </article>
    <el-pagination v-if="total > pageSize" layout="prev, pager, next" :pager-count="5" :page-size="pageSize"
      :total="total" :current-page="page" @current-change="search" />
  </section>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import request from '@core/request'
import { tt } from '@/i18n'
import { productionOptions, localDay, rangeText } from './moldStandards.js'
const props = defineProps({
  panelCode: {type:String, required:true}, date:String, workshop:String, disabled:Boolean,
  headers:Object, allowSelect:{ type:Boolean, default:true }, normalizeKeyword:Function,
})
const emit = defineEmits(['select','open'])
const patrol = computed(()=>props.panelCode === 'QC_LINE_PATROL')
const keyword = ref(''), rows = ref([]), page = ref(1), total = ref(0), busy = ref(false), error = ref('')
const pageSize = 12
let seq = 0
function scan(code) {
  keyword.value = String(code || '').trim()
  return search(1)
}
async function search(n) {
  const id = ++seq
  rows.value = []
  page.value = n
  busy.value = true
  error.value = ''
  try {
    const filter = props.normalizeKeyword ? props.normalizeKeyword(keyword.value) : keyword.value.trim()
    const res = await request.get('/qc/mold/woLines', {headers:props.headers,params:{
      panelCode:props.panelCode, date:String(props.date || localDay()).slice(0,10),
      workshop:props.workshop || '', keyword:filter, pageNo:n, pageSize,
    }})
    if (id !== seq) return
    if (res.code !== 200) throw new Error(res.message || tt('查询失败'))
    rows.value = productionOptions(res.data)
    total.value = Number(res.data.totalSize || 0)
  } catch(e) {
    if (id === seq) { error.value = e.message || tt('查询失败'); total.value = 0 }
  } finally {
    if (id === seq) busy.value = false
  }
}
watch(()=>[props.panelCode, props.date, props.workshop], ()=>search(1), {immediate:true})
</script>
<style scoped>
.mp-search,.mp-actions{display:flex;gap:8px;align-items:center}
.mp-search .el-input{min-width:0;flex:1}
.mp-actions{flex-wrap:wrap;margin-top:8px;justify-content:flex-end}
.mp-actions .el-button,.mp-search .el-button{margin:0;padding-inline:12px}
.mp-result{border-bottom:1px solid var(--el-border-color);padding:14px 2px;font-size:14px;line-height:1.65;overflow-wrap:anywhere}
.mp-result strong{font-size:17px;margin-right:8px}
.mp-muted{color:var(--el-text-color-secondary)}
.mp-error{color:var(--el-color-danger)}
</style>
