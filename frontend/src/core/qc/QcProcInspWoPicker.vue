<!-- QcProcInspWoPicker.vue — 选生产工单(2026-10-15;2026-10-16 扩到首件检验单;2026-11-12 扩到出货检验表观)

     用户口径:「选择生产工单加工单行号唯一确定当前的生产工单」(制程检验单)、
     「让当前的首件检验单也可以选择到生产工单。当前制程检验单中存在实现方式,可以参照制程检验单
     的实现方式进行」(首件检验单)、
     「同时增加当前出货表观可选生产工单,实现方式和出货功能检验的选择工单一致」(出货检验表观)
     ⇒ **同一个弹窗**按 mode 分流,不复制一份:

       mode='proc' (默认) → /qc/procInsp/woLines  + /qc/procInsp/fromWoLine  → 生成**制程检验单**草稿
                            (表头带产品/批次/产线,明细留空,检验项目随后用「取出货检验计划」带入);
       mode='first'      → /qc/firstInsp/woLines + /qc/firstInsp/fromWoLine → 生成**首件检验单**草稿
                            (表头多带客户代码/客户名称,明细按《成型工艺清单》预铺 —— 与报工审核
                             自动出单同源,故手工建的与自动出的长得一样);
       mode='asm'        → /qc/asmInsp/woLines   + /qc/asmInsp/fromWoLine   → 生成**出货检验表观**草稿
                            (2026-11-12:与自动出单同一份表头组装、明细按《出货检验计划表》预铺;
                             准入 = **已进入末道工序**(组装/装箱/组装装箱都算;判据/话术在后端 AsmInspEntry)。

     🔴 2026-10-20 口径(首件检验单):用户口径「首件检验单需要关联当前的生产工单即可,不需要实现成型
        报工完成流程才产生。就是当前检验单能选取工单,未完工的工单就可以选取,但是已经完成的就不需要
        能被选取,已经被当前的检验单选取的也不能被再次选取。」⇒
          · 首件这边**不再有成型报工门禁**:服务端只回「未完工 + 未被本单占用」的行,每行都可选,
            故成型完工量/成型计划量/可开单/已建单号四列**只在制程模式显示**,首件模式改显示「生产状态」
            (与「生产工单」列表同一套判据:未排产/在产/未完工;完工与已结案的行不会出现在本列表);
          · 制程检验单保持原样(已排产 + 成型报工门禁 + 强制开单通道)。

     🔴 2026-11-12 口径(出货检验表观,mode='asm'):准入 = **已进入末道工序**(2026-11-18 修订:
        用户口径「这个出货检验表观应该修改为进入末道工序的就能在这里被选择」;判据在后端 AsmInspEntry):
          · 末道工序名不统一 —— 组装 / 装箱 / 组装装箱 都算(工艺路线里标了「是否末道工序」的那道优先,
            没标则取加工顺序最后一道);未进入的行**照旧列出并置灰**写明原因
            (与制程「门禁不藏行」同一口径),有「强制开单」权限可填原因越闸(留痕 yj_usage_log);
          · 列显示 进入环节(末道工序)/ 进入量 / 已审报工量 / 已建单号 / 生产状态。
          · ⚠ 出货功能检验(proc)与首件检验(first)的准入**不受影响**(用户口径:这两个不修改)。

     ⚠ 文件名保留历史名(QcProcInsp…):改名要动 PanelxList 的 import 与模板,收益只是好看;
       调用方一处(mode 由 PanelxList 按当前面板给)。

     为什么不用通用「选单」:来源须已审核(工单行不进审核流)、须带量明细行(工单行是单层)、
     且头行映射只认来源**表头**(而本单要的字段都在来源**行**上)。详见 QcProcInspController 类注释。

     可撤回:删本组件 + PanelxList 的挂载与 action 分支 + PanelConfigService 的按钮注入。 -->
<template>
  <el-dialog :model-value="modelValue" :title="tt('选生产工单')" width="1080px" top="6vh" append-to-body
             destroy-on-close @update:model-value="(v) => emit('update:modelValue', v)" @open="load(1)">
    <div v-if="isAbnormal" class="wopick-tip">{{ tt('选择一条工单行关联生产异常分析报告。') }}</div>
    <div v-else class="wopick-tip">
      {{ isFirst
        ? tt('选择一条未完工的生产工单行（工单号 + 工单行号唯一确定）生成今天的首件检验单草稿（每天一张，明细按成型工艺清单预铺）。')
        : (isAsm
          ? tt('选择一条已进入末道工序的生产工单行（工单号 + 工单行号唯一确定）生成出货检验（表观）草稿；已建单的行会标出来，重复选择不会重复建单。')
          : tt('选择一条生产工单行（工单号 + 工单行号唯一确定）生成出货检验（功能）草稿；已建单的行会标出来，重复选择不会重复建单。')) }}
    </div>
    <!-- 列表门槛(制程,2026-10-18 用户口径「选取的生产工单应该至少排产完成[成]型才能出现」):
         后端 woLines 只回**已排产入线**(有预排台账的还要求成型那道已排)的工单行,见 WoInspGate.pickable。
         门禁(2026-10-19「成型完成后的生产工单才能生成检验单」)仍逐行判定:置灰 + 写明原因,
         真正的拦截在后端(422)。
         🔴 2026-10-20:首件检验单**已退出**这道门禁(用户口径「未完工的工单就可以选取」)——
         服务端只回未完工、且**今天**还没有首件检验单的工单行,每行都可选。
         🔴 2026-11-12:首件检验单按「每天一个生产批次」出(**一天一张**),故准入按**天**判:
         昨天出过单不影响今天再建;今天已出过的行不再列出。 -->
    <div v-if="!isAbnormal" class="wopick-gate">{{ isFirst
      ? tt('只列未完工的工单行；已完工、已结案或今天已有首件检验单的工单行不再列出。')
      : (isAsm
        ? tt('只列末道工序是「组装/装箱」的工单行（组装、装箱、组装装箱都算）；尚未进入末道工序的行会置灰并写明原因。')
        : tt('只列已排产（成型已排）的工单行；成型未报工的行会置灰并写明原因。')) }}</div>

    <div class="wopick-bar">
      <el-input v-model="keyword" :placeholder="tt('工单号 / 产品编码 / 产品名称')" clearable style="width: 280px"
                @keyup.enter="load(1)" />
      <el-button type="primary" @click="load(1)">{{ tt('查询') }}</el-button>
    </div>

    <el-table v-loading="loading" :data="rows" size="small" border height="380" highlight-current-row
              :row-class-name="rowClass" @current-change="onCurrent" @row-dblclick="confirm">
      <el-table-column :label="tt('工单号')" prop="工单号" width="150" />
      <el-table-column :label="tt('工单行号')" prop="工单行号" width="80" align="right" />
      <el-table-column :label="tt('产品编码')" prop="产品编码" width="110" />
      <el-table-column v-if="isFirst" :label="tt('工艺清单单号')" prop="工艺清单单号" min-width="165" show-overflow-tooltip>
        <template #default="{ row }">
          <el-tag v-if="row.绑定工艺失效" type="danger" size="small">{{ tt('关联工艺失效') }}</el-tag>
          <span v-else>{{ row.工艺清单单号 || tt('未匹配工艺清单') }}</span>
        </template>
      </el-table-column>
      <el-table-column v-if="isFirst" :label="tt('工艺版本')" prop="工艺版本" width="110" show-overflow-tooltip />
      <el-table-column :label="tt('产品名称')" prop="产品名称" min-width="180" show-overflow-tooltip />
      <el-table-column :label="tt('规格型号')" prop="规格型号" min-width="140" show-overflow-tooltip />
      <el-table-column :label="tt('批次号')" prop="批次号" width="100" />
      <el-table-column :label="tt('生产线')" prop="生产线" width="100" />
      <el-table-column :label="tt('排产数量')" prop="排产数量" width="90" align="right" />
      <!-- 门禁三列只对制程检验单有意义(首件已退出成型报工门禁;表观单按「进入末道工序」判) -->
      <el-table-column v-if="mode === 'proc'" :label="tt('成型完工量')" prop="成型完工量" width="100" align="right" />
      <el-table-column v-if="mode === 'proc'" :label="tt('成型计划量')" prop="成型计划量" width="100" align="right" />
      <!-- 表观单专用三列(2026-11-12):进到哪道 / 流进来多少 / 那道自己报了多少 -->
      <el-table-column v-if="isAsm" :label="tt('进入环节')" prop="进入环节" width="110">
        <template #default="{ row }">
          <el-tag v-if="row['进入环节']" size="small" type="success">{{ tt(row['进入环节']) }}</el-tag>
          <span v-else>{{ '-' }}</span>
        </template>
      </el-table-column>
      <el-table-column v-if="isAsm" :label="tt('进入量')" prop="进入量" width="90" align="right" />
      <el-table-column v-if="isAsm" :label="tt('已审报工量')" prop="已审报工量" width="100" align="right" />
      <el-table-column v-if="!isFirst && !isAbnormal" :label="tt('可开单')" width="130">
        <template #default="{ row }">
          <el-tooltip v-if="row['预警放行']" :content="tt(row['不能开单原因'])" placement="top">
            <el-tag size="small" type="warning">{{ tt('预警放行') }}</el-tag>
          </el-tooltip>
          <el-tag v-else-if="row['可开单']" size="small" type="success">
            {{ row['免门禁'] ? tt('免门禁') : (row['存量放行'] ? tt('存量放行') : tt('可开单')) }}
          </el-tag>
          <el-tooltip v-else :content="tt(row['不能开单原因'])" placement="top">
            <el-tag size="small" type="info">{{ isAsm ? tt('未进入末道工序') : tt('成型未报工') }}</el-tag>
          </el-tooltip>
        </template>
      </el-table-column>
      <!-- 首件模式:未完工的工单行才列出来(后端已过滤)。这里放「生产状态」而不是裸的「完工状态」——
           口径与「生产工单」列表同一套(PlangStatus):未排产/在产/未完工;完工与已结案的行根本不会出现。
           (2026-10-20 用户报障:库里 完工状态 为空时这里兜底显示「未开工」,与生产工单列表的「未排产」对不上)
           2026-11-12:表观单同样下发「生产状态」,一并显示。 -->
      <el-table-column v-if="isFirst || isAsm" :label="tt('生产状态')" width="100">
        <template #default="{ row }">
          <el-tag size="small" :type="prodStatusType(row['生产状态'])">
            {{ tt(row['生产状态'] || '未完工') }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column v-if="!isAbnormal" :label="tt('客户')" prop="客户" width="80" />
      <!-- 已建单号:制程仍按原样标出来;首件那边「已有首件单」的行后端直接不列(用户口径:不能再选取) -->
      <el-table-column v-if="!isFirst && !isAbnormal" :label="tt('已建单号')" prop="已建单号" width="140">
        <template #default="{ row }">
          <el-tag v-if="row['已建单号']" size="small" type="info">{{ row['已建单号'] }}</el-tag>
          <span v-else>{{ '-' }}</span>
        </template>
      </el-table-column>
    </el-table>

    <div v-if="blockedReason" class="wopick-warn">{{ blockedReason }}</div>

    <div class="wopick-page">
      <el-pagination layout="total, prev, pager, next" :total="total" :current-page="pageNo"
                     :page-size="pageSize" @current-change="load" />
    </div>

    <template #footer>
      <el-button @click="emit('update:modelValue', false)">{{ tt('取消') }}</el-button>
      <!-- 强制开单(2026-10-16):门禁拦截行的**人工通道**(行业口径:金蝶/畅捷通都保留"下推补生成",
           留通道 = 特殊场景不必改库)。仅当后端下发「可强制开单」时出现;必须填原因,写 yj_usage_log 留痕。 -->
      <el-button v-if="canForce" type="warning" :loading="saving" @click="forceCreate">{{ tt('强制开单') }}</el-button>
      <el-button type="primary" :loading="saving" :disabled="!cur || !canConfirm" @click="confirm">{{ tt('确定') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import request from '@core/request'
import { panelViewError, unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'
import { productionOptions } from './moldStandards.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 'proc' = 制程检验单(默认) / 'first' = 首件检验单 / 'asm' = 出货检验表观 —— 只切换接口与话术,弹窗长得一样 */
  mode: { type: String, default: 'proc' },
})
const emit = defineEmits(['update:modelValue', 'picked'])

/** 接口基路径:三套后端入口字段完全对齐(QcProcInspController / QcFirstInspController / QcAsmInspController) */
const isAbnormal = computed(() => props.mode === 'abnormal')
const base = computed(() => isAbnormal.value ? '/qc/abnormal' : (props.mode === 'first' ? '/qc/firstInsp'
  : (props.mode === 'asm' ? '/qc/asmInsp' : '/qc/procInsp')))
const isFirst = computed(() => props.mode === 'first')
/** 出货检验表观(2026-11-12):准入/列与制程单不同 —— 见文件头 */
const isAsm = computed(() => props.mode === 'asm')

const keyword = ref('')
const rows = ref([])
const total = ref(0)
const pageNo = ref(1)
const pageSize = 20
const loading = ref(false)
const saving = ref(false)
const cur = ref(null)
/** 门禁元信息(后端下发):{门禁档位, 存量拦截, 可强制开单} */
const gateMeta = ref({})

/** 选中行的拦截原因(门禁不通过时显示在表格下方);tt() 走词典/机翻,后端中文话术同样能出英文 */
const expired = computed(() => isFirst.value && cur.value?.绑定工艺失效)
const blockedReason = computed(() => expired.value ? tt('工艺清单版本已变化，请重新核对')
  : (cur.value && !cur.value['可开单'] ? tt(String(cur.value['不能开单原因'] || '')) : ''))
/** 只有后端说「可开单」的行才允许确定(后端 fromWoLine 还会再硬校验一次,返回 422) */
const canConfirm = computed(() => !expired.value && !loading.value && (isAbnormal.value
  ? !!cur.value?.工单号 && Number(cur.value.工单行号) > 0
  : !!cur.value?.可开单))
/** 拦截行 + 当前用户有「强制开单」权限(管理员恒过) ⇒ 出人工通道按钮 */
const canForce = computed(() => !!(cur.value && cur.value['可开单'] === false && gateMeta.value['可强制开单']))

function rowClass({ row }) {
  return row && row['可开单'] === false && !gateMeta.value['可强制开单'] ? 'wopick-blocked' : ''
}

/**
 * 首件模式的「生产状态」标签色(值由后端 PlangStatus 按生产工单列表口径算好):
 * 在产=橙、完工=绿(理论不会出现)、其余(未排产/未完工)=灰。
 */
function prodStatusType(state) {
  if (state === '在产') return 'warning'
  if (state === '完工') return 'success'
  return 'info'
}

function onCurrent(r) {
  cur.value = r
  if (r && r['可开单'] === false && !gateMeta.value['可强制开单']) {
    ElMessage.warning(tt(String(r['不能开单原因'] || '该工单行暂不能生成检验单')))
  }
}

let loadSeq = 0
async function load(page) {
  const seq = ++loadSeq
  pageNo.value = page || 1
  loading.value = true
  cur.value = null
  rows.value = []
  try {
    const data = unwrapStrict(await request.get(`${base.value}/woLines`, {
      params: { keyword: keyword.value, pageNo: pageNo.value, pageSize },
    }))
    if (seq !== loadSeq) return
    // 展开未锁定版本的候选，但仍按服务端工单行数分页。其它检验面板保持原有的一行一单。
    rows.value = isFirst.value ? productionOptions(data) : (data?.list || [])
    total.value = data?.totalSize || 0
    gateMeta.value = data?.gate || {}
  } catch (error) {
    if (seq !== loadSeq) return
    total.value = 0
    gateMeta.value = {}
    ElMessage.error(panelViewError(error, tt, '生产工单行加载失败'))
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

/** 确定:warn 档(后端判为「预警放行」)先弹确认 —— 现场知道自己在绕过什么,后端同时写留痕 */
async function confirm() {
  if (!cur.value) return
  if (!canConfirm.value) {
    return ElMessage.warning(blockedReason.value || tt('该工单行暂不能生成检验单'))
  }
  // 生产异常只回传已选行，不能调用任何创建检验单的接口。
  if (isAbnormal.value) {
    emit('picked', cur.value)
    emit('update:modelValue', false)
    return
  }
  if (cur.value['预警放行']) {
    try {
      await ElMessageBox.confirm(tt('该工单行的成型工序尚未报工，确认仍要生成检验单吗？'), tt('预警放行'),
        { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') })
    } catch {
      return
    }
  }
  return submit({})
}

/** 强制开单:仅管理员/持权用户;必须填原因(后端还会再校验权限,403 兜底) */
async function forceCreate() {
  if (!cur.value || !canForce.value) return
  let reason = ''
  try {
    const r = await ElMessageBox.prompt(tt('强制开单原因'), tt('强制开单'), {
      inputPlaceholder: tt('强制开单原因'),
      type: 'warning',
      confirmButtonText: tt('确定'),
      cancelButtonText: tt('取消'),
      inputValidator: (v) => (v && String(v).trim() ? true : tt('请填写强制开单原因')),
    })
    reason = String(r.value || '').trim()
  } catch {
    return
  }
  return submit({ 强制开单: true, 强制开单原因: reason })
}

async function submit(extra) {
  if (!cur.value || saving.value || loading.value || expired.value) return
  saving.value = true
  try {
    const data = unwrapStrict(await request.post(`${base.value}/fromWoLine`, {
      工单号: cur.value['工单号'],
      工单行号: cur.value['工单行号'],
      ...(isFirst.value ? { 工艺清单单号: cur.value.工艺清单单号 || '' } : {}),
      ...extra,
    }))
    emit('update:modelValue', false)
    emit('picked', data || {})
  } catch (error) {
    ElMessage.error(error?.message || (isFirst.value ? tt('生成首件检验单失败')
      : (isAsm.value ? tt('生成出货检验（表观）失败') : tt('生成出货检验（功能）失败'))))
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.wopick-tip { margin-bottom: 8px; color: #606266; font-size: 12px; line-height: 1.6; }
.wopick-gate { margin-bottom: 8px; color: #e6a23c; font-size: 12px; line-height: 1.6; }
.wopick-bar { display: flex; gap: 8px; margin-bottom: 8px; }
.wopick-warn { margin-top: 8px; color: #f56c6c; font-size: 12px; }
.wopick-page { margin-top: 8px; display: flex; justify-content: flex-end; }
:deep(.wopick-blocked) { color: #a8abb2; background: #fafafa; }
</style>
