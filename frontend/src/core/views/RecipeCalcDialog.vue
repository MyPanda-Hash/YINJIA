<template>
  <el-dialog
    :model-value="modelValue"
    :title="tt('配方计算')"
    width="min(1560px, 94vw)"
    top="3vh"
    append-to-body
    destroy-on-close
    class="rcd-dlg"
    @update:model-value="(v) => emit('update:modelValue', v)"
    @open="onOpen"
    @close="invalidateOpen"
  >
    <div v-loading="busy" :inert="busy" class="rcd">
      <div class="rcd-note">
        {{ tt('「保存本单参数」保存本次输入，下次打开本单自动恢复。要更新纸面结果，请点「填入单据」后保存单据。') }}
        <div v-if="readFailed" class="rcd-warn">{{ tt('本单参数读取失败，已暂停参数保存。请重新打开配方计算。') }}</div>
      </div>

      <!-- ① 工艺参数：本单输入与产品默认模板分开保存 -->
      <div class="rcd-sec-h">
        <span class="rcd-sec-t">① {{ tt('工艺参数') }}</span>
        <span class="rcd-muted">{{ paramScopeTip }}</span>
        <el-button type="primary" size="small" :disabled="busy || !canSaveInputs" :loading="saving" @click="saveParams">{{ tt('保存本单参数') }}</el-button>
        <span class="rcd-act" @click="loadSystemDefaults">{{ tt('恢复系统默认') }}</span>
        <span class="rcd-act" @click="openParamLib">{{ tt('参数库维护') }}</span>
      </div>
      <div class="rcd-params">
        <label v-for="f in PARAM_FIELDS" :key="f.key" class="rcd-pf">
          <span class="rcd-pf-lb">{{ tt(f.label) }}</span>
          <el-input v-model="form[f.key]" size="small" class="rcd-pf-in" @input="onDirtyInput" />
        </label>
      </div>

      <!-- ①b 烧结尺寸(模具):选了型号就用它的炭棒内外径与公差,不再手敲 -->
      <div class="rcd-sec-h">
        <span class="rcd-sec-t">①b {{ tt('烧结尺寸(模具)') }}</span>
        <span class="rcd-muted">{{ sinterTip }}</span>
        <span class="rcd-act" @click="openSinterTable">{{ tt('维护尺寸表') }}</span>
      </div>
      <div class="rcd-params">
        <label class="rcd-pf">
          <span class="rcd-pf-lb">{{ tt('车间') }}</span>
          <el-select v-model="sinterWorkshop" size="small" class="rcd-pf-in" clearable @change="onSinterWorkshopChange">
            <el-option v-for="w in sinterWorkshops" :key="w" :label="w" :value="w" />
          </el-select>
        </label>
        <label class="rcd-pf">
          <span class="rcd-pf-lb">{{ tt('型号') }}</span>
          <el-select v-model="sinterModel" size="small" class="rcd-pf-in" clearable filterable @change="onDirtyInput">
            <el-option v-for="r in sinterRowsInWorkshop" :key="r['型号']" :value="r['型号']"
                       :label="`${r['型号']}（${tt('炭棒')}${r['炭棒外径']}*${r['炭棒内径']}）`" />
          </el-select>
        </label>
        <div class="rcd-pf">
          <span class="rcd-pf-lb">{{ tt('带出尺寸') }}</span>
          <span class="rcd-r-v">{{ sinterSummary }}</span>
        </div>
      </div>

      <!-- ② 物料行 = 配方表的真源(2026-10-15 用户口径:配方表在弹窗里录,不由规格书带入) -->
      <div class="rcd-sec-h">
        <span class="rcd-sec-t">② {{ tt('物料行') }}</span>
        <span class="rcd-muted">{{ tt('优先使用本单上次保存的物料行，未保存过则从第 2 页配方表带入。') }}</span>
        <span class="rcd-act" @click="addMaterialRow">{{ tt('加一行') }}</span>
        <span v-if="invTip" class="rcd-muted">{{ invTip }}</span>
      </div>
      <div class="rcd-note rcd-note-tip">
        {{ tt('直接下拉选择物料，或按物料种类、编号、名称筛选。每页显示 50 条。') }}
        <span v-if="invKindTip" class="rcd-muted">{{ invKindTip }}</span>
      </div>
      <div class="rcd-material-scroll">
      <table class="rcd-tb rcd-materials">
        <thead>
          <tr>
            <th style="width:44px">No.</th>
            <th style="width:132px">{{ tt('物料种类') }}</th>
            <th>{{ tt('物料编号') }}</th>
            <th style="width:27%">{{ tt('物料名称') }}</th>
            <th style="width:110px">{{ tt('设计添加量') }}</th>
            <th style="width:134px">{{ tt('含水率%') }}</th>
            <th style="width:122px">{{ tt('实际添加比例') }}</th>
            <th style="width:96px">{{ tt('单支物料含量') }}</th>
            <th style="width:44px"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in editRows" :key="i">
            <td class="rcd-c">{{ i + 1 }}</td>
            <td>
              <!-- 物料种类:**前置筛选**(2026-10-15 用户口径「先通过前面的物料种类先进行一个筛选,
                   方便后面的物料编码、物料名称的查找」)—— 选定后它把同行的编号/名称候选收窄到该类商品。
                   词表是**候选**不是白名单:开 allow-create,档案里将来冒出的新类别(以及「折算物料」)照样敲得进来 -->
              <el-select v-model="r['物料种类']" size="small" class="rcd-sel" clearable filterable allow-create default-first-option
                         @change="onKindChange(i)">
                <el-option v-for="k in MATERIAL_KINDS" :key="k" :label="tt(k)" :value="k" />
              </el-select>
            </td>
            <td>
              <el-select v-model="r['物料编号']" size="small" class="rcd-sel" clearable filterable allow-create default-first-option
                         remote :debounce="300" :remote-method="(q) => searchInv(i, '物料编号', q)"
                         :loading="!!invOptLoading[optKey(i, '物料编号')]"
                         :title="r['物料编号']" @visible-change="(open) => open && searchInv(i, '物料编号', '')"
                         @change="onMaterialPick(i, '物料编号')">
                <!-- 选中后**只回显编号**（2026-10-30 用户口径，与 X烧结 同一口径）：右边紧邻的就是
                     「物料名称」列，两格都带名字等于同一行写两遍，还把编号挤成省略号。
                     下拉里仍然给「编号 — 名称」（候选 label），编号与名称两头都能搜。 -->
                <template #label="{ value }">{{ value }}</template>
                <el-option v-for="o in optSlice(i, '物料编号').items" :key="o.value" :label="o.label" :title="o.label" :value="o.value" />
                <!-- remote 下拉必须给 empty 槽:否则"没候选"时下拉整个不弹(点了没反应),
                     用户根本看不到"先选种类"这句提示(Element Plus 的 dropdownMenuVisible 依赖它有槽) -->
                <template #empty>
                  <div class="rcd-sel-empty">{{ tt('没有候选 —— 先在上面选「物料种类」收窄范围，或换个关键字') }}</div>
                </template>
                <!-- 候选超过一页 ⇒ 页脚翻页（2026-10-30 用户口径「明明有这个物料但是因为下拉框限制找不到」）。
                     只有一页时不出现，免得白占一格。 -->
                <template v-if="optSlice(i, '物料编号').pages > 1" #footer>
                  <SelectPager :page="optSlice(i, '物料编号').page" :pages="optSlice(i, '物料编号').pages"
                               :from="optSlice(i, '物料编号').from" :to="optSlice(i, '物料编号').to"
                               :total="optSlice(i, '物料编号').total"
                               @go="(p) => setOptPage(i, '物料编号', p)" />
                </template>
              </el-select>
            </td>
            <td>
              <el-select v-model="r['物料名称']" size="small" class="rcd-sel" clearable filterable allow-create default-first-option
                         remote :debounce="300" :remote-method="(q) => searchInv(i, '物料名称', q)"
                         :loading="!!invOptLoading[optKey(i, '物料名称')]"
                         :title="r['物料名称']" @visible-change="(open) => open && searchInv(i, '物料名称', '')"
                         @change="onMaterialPick(i, '物料名称')">
                <el-option v-for="o in optSlice(i, '物料名称').items" :key="o.value" :label="o.label" :title="o.label" :value="o.value" />
                <template #empty>
                  <div class="rcd-sel-empty">{{ tt('没有候选 —— 先在上面选「物料种类」收窄范围，或换个关键字') }}</div>
                </template>
                <template v-if="optSlice(i, '物料名称').pages > 1" #footer>
                  <SelectPager :page="optSlice(i, '物料名称').page" :pages="optSlice(i, '物料名称').pages"
                               :from="optSlice(i, '物料名称').from" :to="optSlice(i, '物料名称').to"
                               :total="optSlice(i, '物料名称').total"
                               @go="(p) => setOptPage(i, '物料名称', p)" />
                </template>
              </el-select>
            </td>
            <td class="rcd-c">
              <!-- 料位 1(= 按物料种类分组后的第 1 个粉料行,由 slot1RowIndex 点名)是**补差位**:
                   引擎只拷料位 2~7,这一格填什么都被丢掉(2026-10-15 静默失效)⇒ 禁用 + 灰底 + 值就地显示 -->
              <template v-if="i === autoDesignRow">
                <el-input size="small" class="rcd-mini rcd-auto" disabled
                          :placeholder="tt('自动补差')" :title="autoDesignTip" />
                <div class="rcd-auto-v" :title="autoDesignTip">{{ autoDesignText }}</div>
              </template>
              <el-input v-else v-model="r['设计添加量']" size="small" class="rcd-mini" />
            </td>
            <td class="rcd-c">
              <el-input v-if="powderIndex[i] != null" v-model="moisture[powderIndex[i]]" size="small" class="rcd-mini" @input="onMoistureInput(powderIndex[i])" />
              <span v-else class="rcd-muted">—</span>
              <span v-if="powderIndex[i] != null && archiveFilled.includes(powderIndex[i] + 1)" class="rcd-src" :title="tt('来自物料档案')">{{ tt('档案') }}</span>
            </td>
            <!-- 两列是算出来的(引擎输出),这里只读展示输入旁边 —— 回填预览那张表还要拿它跟旧值比 -->
            <td class="rcd-c">{{ rowCalc(i, '实际添加比例') }}</td>
            <td class="rcd-c">{{ rowCalc(i, '单支物料含量') }}</td>
            <td class="rcd-c"><span class="rcd-del" :title="tt('删除这一行')" @click="removeMaterialRow(i)">✕</span></td>
          </tr>
          <tr v-if="!editRows.length"><td colspan="9" class="rcd-muted">{{ tt('还没有物料行 —— 点上面「加一行」开始录') }}</td></tr>
        </tbody>
      </table>
      </div>

      <!-- ③ 料位(按上面这份物料行分组)+ 含水率 -->
      <div class="rcd-sec-h">
        <span class="rcd-sec-t">③ {{ tt('料位与含水率') }}</span>
        <span class="rcd-muted">{{ tt('料位按上面物料行的物料种类分组(粉料 1~5 / 胶粉 6~7 / 折算料 8~10);料位 1 是补差位。含水率默认从物料档案(商品·水分含量)按物料编号带出,档案没有的请手填 —— 只有粉料位的含水率参与计算。') }}</span>
        <span v-if="archiveTip" class="rcd-muted">{{ archiveTip }}</span>
      </div>
      <table class="rcd-tb">
        <thead>
          <tr>
            <th style="width:52px">{{ tt('料位') }}</th>
            <th style="width:74px">{{ tt('分组') }}</th>
            <th style="width:130px">{{ tt('物料编号') }}</th>
            <th>{{ tt('物料名称') }}</th>
            <th style="width:150px">{{ tt('设计值(来自物料行)') }}</th>
            <th style="width:110px">{{ tt('最终比例') }}</th>
            <th style="width:110px">{{ tt('单支克重g') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(s, i) in slots" :key="i" :class="{ 'rcd-empty': s.rowIndex < 0 }">
            <td class="rcd-c">{{ s.slot }}</td>
            <td class="rcd-c">{{ tt(s.group) }}</td>
            <td>{{ s.code }}</td>
            <td>{{ s.name }}</td>
            <td class="rcd-c">{{ designText(s) }}</td>
            <td class="rcd-c">{{ cell(i, 'ratio') }}</td>
            <td class="rcd-c">{{ cell(i, 'amount') }}</td>
          </tr>
        </tbody>
      </table>

      <!-- ④ 结果 -->
      <div class="rcd-sec-h">
        <span class="rcd-sec-t">④ {{ tt('计算结果') }}</span>
        <!-- 算不出来时最需要它:规格/型号/密度一键从产品信息与历史单带出(只填空格,不覆盖已填值) -->
        <span class="rcd-act" :class="{ 'rcd-act-off': carrying }" @click="carrySpec">{{ tt('按产品规格带出') }}</span>
        <span v-if="blockReason" class="rcd-warn">{{ blockReason }}</span>
      </div>
      <div v-if="result" class="rcd-grid">
        <div v-for="r in resultRows" :key="r.label" class="rcd-r">
          <span class="rcd-r-lb">{{ tt(r.label) }}</span>
          <span class="rcd-r-v">{{ r.value }}</span>
        </div>
      </div>
      <div v-if="visibleWarnings.length" class="rcd-warns">
        <div v-for="(w, i) in visibleWarnings" :key="i" class="rcd-warn">⚠ {{ w }}</div>
      </div>

      <!-- ⑤ 回填预览 -->
      <div class="rcd-sec-h">
        <span class="rcd-sec-t">⑤ {{ tt('回填预览') }}</span>
        <span class="rcd-muted">{{ tt('点「填入单据」后按下面这张表覆盖对应格(明细整表替换为上面那份物料行);未变化的格不列出。') }}</span>
      </div>
      <div v-if="patch" class="rcd-two">
        <table class="rcd-tb">
          <thead><tr><th>{{ tt('页 1 字段') }}</th><th style="width:110px">{{ tt('旧值') }}</th><th style="width:110px">{{ tt('新值') }}</th></tr></thead>
          <tbody>
            <tr v-for="d in headDiff" :key="d.key"><td>{{ d.key }}</td><td class="rcd-c rcd-old">{{ d.old || '—' }}</td><td class="rcd-c">{{ d.val }}</td></tr>
            <tr v-if="!headDiff.length"><td colspan="3" class="rcd-muted">{{ tt('页 1 无可回填的格子') }}</td></tr>
          </tbody>
        </table>
        <table class="rcd-tb">
          <thead><tr><th style="width:52px">No.</th><th>{{ tt('物料') }}</th><th style="width:110px">{{ tt('实际添加比例') }}</th><th style="width:110px">{{ tt('单支物料含量') }}</th></tr></thead>
          <tbody>
            <tr v-for="d in rowDiff" :key="d.rowIndex">
              <td class="rcd-c">{{ d.rowIndex + 1 }}</td>
              <td>{{ d.code }}</td>
              <td class="rcd-c"><span class="rcd-old">{{ d.oldRatio || '—' }}</span> → {{ d.实际添加比例 }}</td>
              <td class="rcd-c"><span class="rcd-old">{{ d.oldAmount || '—' }}</span> → {{ d.单支物料含量 }}</td>
            </tr>
            <tr v-if="!rowDiff.length"><td colspan="4" class="rcd-muted">{{ tt('没有可回填的物料行') }}</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 模板与单据独立，只有此处的「存为该产品参数」会写入产品模板。 -->
    <el-dialog v-model="paramLibVisible" :title="tt('参数库维护') + ' · ' + tt('配方计算参数')" width="820px" append-to-body>
      <div class="rcd-note">
        {{ tt('产品参数仅包含六项工艺系数，供尚未保存本单参数的单据使用。') }}
      </div>
      <StdLibManager ref="library" lib="mold.calcparam" show-item :show-add="false" @changed="onParamLibChanged" />
      <template #footer>
        <el-button :disabled="!productCode || productCode === DEFAULT_ITEM || busy" @click="saveProductParams">{{ tt('存为该产品参数') }}</el-button>
        <el-button @click="paramLibVisible = false">{{ tt('关闭') }}</el-button>
      </template>
    </el-dialog>

    <template #footer>
      <span class="rcd-foot">{{ footTip }}</span>
      <el-button @click="emit('update:modelValue', false)">{{ tt('取消') }}</el-button>
      <el-button type="primary" :disabled="busy || !patch" @click="apply">{{ tt('填入单据') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import request from '@/core/request'
import { tt } from '@/i18n'
import StdLibManager from './StdLibManager.vue'
import { compute } from '@/core/mold/recipeEngine.js'
import { applyArchiveMoisture, buildPatch, densityOf, matchSinterModel, moisturePercent, NO_RECIPE_ROWS, paramsFromHead,
  slot1RowIndex, slotsFromRows, specCarryFrom, sinterLengthWarning, sinterParams, sinterPatch, sinterRowsForWorkshop,
  sinterRowsFromQuery, unfilledDesignRows } from '@/core/mold/recipeSheet.js'
import { blankRecipeRow, buildRecipeRows, invRowsOfKind, invSearchOptions, materialClearFor, materialFillFor,
  uniqueInvRowBy } from '@/core/mold/recipeRows.js'
import { MATERIAL_KINDS } from '@/core/mold/materialKinds.js'
// 产品编号带 -tb 后缀(成型工艺清单/烧结工艺清单,见 core/panel/productCodeSuffix.js):
// 查产品信息表/规格书必须用**原始编号**,否则 condition 走 LIKE '%…-tb%' 一条都命中不到。
import { rawProductCode } from '@/core/panel/productCodeSuffix.js'
import { slicePage } from '@/core/ui/selectPage.js'
import SelectPager from '@/core/ui/SelectPager.vue'
import { invRowsOf } from '@/core/panel/invCarry.js'
import { PARAM_FIELDS, builtinDefaults, decodeRecipeInputs, encodeRecipeInputs,
  initialRecipeRows, powderRows, recipeTemplateForm, readRecipeInputs, saveRecipeInputs } from '@/core/mold/recipeInputs.js'

/**
 * 配方计算弹窗(2026-09-20)。
 *
 * 口径见 CONTEXT.md「配方计算器(Recipe Calculator)」与 docs/adr/0004:
 *   - 公式 = 与《炭棒工艺配方设计器》exe 逐位一致(core/mold/recipeEngine.js),本弹窗不做任何计算;
 *   - 输入按单号手动保存，不打印。只有回填进单据字段的值进入纸面；
 *   - **配方表的物料行在本弹窗里录**(2026-10-15 用户口径变更:原来是"页 2 手填 + 规格书带出",
 *     现改为"配方计算器里填写数据然后填入单据");所以两道输入闸的判据是本弹窗这份行
 *     (core/mold/recipeRows.js),不再是页 2 有没有行;
 *   - 可调参数(一切几/折算比/公差/漂移)= 系统默认 + 按产品编号覆盖,落标准库 yj_std_lib
 *     (lib=mold.calcparam,条目名=产品编号,条目名"默认"为系统默认),维护界面用现成的 StdLibManager。
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  head: { type: Object, required: true },
  /** 页 2 配方表**已有的行**:弹窗打开时带进来接着编(页面为空就传 [],从零加)。只读来源。 */
  rows: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'applied'])

const LIB = 'mold.calcparam'
const DEFAULT_ITEM = '默认'
const docNo = computed(() => String(props.head?.['单据编号'] || props.head?.['编号'] || '').trim())
const previous = ref()
const loading = ref(false)
const saving = ref(false)
const readFailed = ref(false)
const library = ref(null)
const busy = computed(() => loading.value || saving.value)
const canSaveInputs = computed(() => !!docNo.value && previous.value !== undefined)
let opened = 0
function invalidateOpen() { opened++ }
watch(docNo, () => {
  if (props.modelValue) {
    invalidateOpen()
    emit('update:modelValue', false)
  }
})

const form = reactive(builtinDefaults())
const moisture = ref(Array(10).fill(''))
const moistureTouched = ref([])          // 用户手改过的料位下标(档案不许覆盖)
const archiveFilled = ref([])            // 本次由档案带出的料位号(界面上标「档案」)
const archiveTip = ref('')
const invTip = ref('')                   // 物料行里「按编号查商品档案」的结果提示
/**
 * 配方表的物料行 —— **本弹窗是配方表的真源**(2026-10-15 用户口径变更)。
 * 未保存本单参数时从页 2 拷贝物料行，props.rows 始终只读。
 * 引擎/告警/回填全部吃这份行,点「填入单据」时整表写回页 2。纯函数在 core/mold/recipeRows.js。
 */
const editRows = ref([])
const paramScopeTip = ref('')
const paramLibVisible = ref(false)

/* ── 烧结尺寸表(60 行模具↔炭棒内外径公差对照):选了型号 ⇒ 尺寸以表为准 + 回填页 1 检验要求四格 ── */
const sinterRows = ref([])
const sinterWorkshop = ref('')
const sinterModel = ref('')
const sinterTip = ref('')
const sinterWorkshops = computed(() => [...new Set(sinterRows.value.map((r) => String(r['车间'] ?? '').trim()).filter(Boolean))])
const sinterRowsInWorkshop = computed(() => sinterRowsForWorkshop(sinterRows.value, sinterWorkshop.value || String(props.head?.['生产车间'] ?? '')))
const sinterRow = computed(() => sinterRowsInWorkshop.value.find((r) => String(r['型号'] ?? '').trim() === sinterModel.value) || null)
const sinterSummary = computed(() => {
  const r = sinterRow.value
  if (!r) return tt('未选型号 —— 尺寸按单据上的炭棒规格')
  return `${tt('外径')} ${r['炭棒外径']} ${r['炭棒外径公差']} / ${tt('内径')} ${r['炭棒内径']} ${r['炭棒内径公差']}`
})
const sinterHint = computed(() => (sinterRow.value ? (sinterLengthWarning(sinterRow.value, props.head?.['炭棒规格3']) || '') : ''))

/** 车间默认取单据上的生产车间;表里 `1/3` 这类写法由 sinterRowsForWorkshop 按 '/' 拆开匹配 */
function onSinterWorkshopChange() { sinterModel.value = '' }

async function loadSinterRows(session) {
  sinterRows.value = []
  sinterTip.value = tt('正在读取生产模具表…')
  try {
    const res = await request.post('/px/queryFormDataList', {
      // 2026-10-30 面板合并：烧结尺寸表(RD_SINTER_TOL)已并入「生产模具表」PROD_MOLD（同一张物理表）。
      // 列名改成用户口径（炭棒尺寸/外模规格/…），行键由 recipeSheet.sinterRowsFromQuery 归一化回原名，
      // 下游按 型号/模具尺寸/… 读代码一个字都不用改。
      panelCode: 'PROD_MOLD', condition: {}, pageNo: 1, pageSize: 500,
    })
    if (session !== opened) return
    sinterRows.value = sinterRowsFromQuery(res)
    sinterTip.value = sinterRows.value.length
      ? `· ${tt('来自生产模具表')} ${sinterRows.value.length} ${tt('个型号')}`
      : `· ${tt('尺寸表没有可用行')}`
  } catch {
    if (session !== opened) return
    // 权限/接口异常都按"读不到"处理:退回单据上手填,不阻断计算(探测过的 403 场景)
    sinterRows.value = []
    sinterTip.value = `· ${tt('读不到生产模具表（可能没有该面板权限），尺寸按单据上手填')}`
  }
}

/** 维护入口:直接开那个档案面板(它没有侧栏菜单,入口就放在用它的人手边) */
function openSinterTable() {
  const url = `${location.origin}${location.pathname}#/panelx/list/PROD_MOLD`
  window.open(url, '_blank')
}

/** 产品模板仅用于还没有保存过本单输入的单据。 */
function openParamLib() { paramLibVisible.value = true }
async function onParamLibChanged() {
  if (previous.value === null) await loadTemplate(opened)
}

const productCode = computed(() => String(props.head?.['产品编号'] || '').trim())
const scopeTip = () => (productCode.value ? `${tt('当前产品')}：${productCode.value}` : tt('当前单据未填产品编号'))
const onDirtyInput = () => { /* 输入即触发 computed 重算,这里只作为 el-input 的挂钩点 */ }
/** 含水率手感:用户改过的料位记下来,后续档案加载不再覆盖它 */
function onMoistureInput(i) {
  if (!moistureTouched.value.includes(i)) moistureTouched.value = [...moistureTouched.value, i]
  archiveFilled.value = archiveFilled.value.filter((n) => n !== i + 1)
  archiveTip.value = ''
}

const overrides = computed(() => {
  const base = Object.fromEntries(
    Object.entries(form).map(([k, v]) => [k, Number(String(v).trim())]).filter(([, v]) => Number.isFinite(v)))
  // 选了烧结尺寸 ⇒ 外径/内径以表为准(engine 入参用 od/id 覆盖,单据上的炭棒规格退居兜底)
  if (sinterRow.value) {
    const sp = sinterParams(sinterRow.value)
    if (sp.od !== null) base.od = sp.od
    if (sp.id !== null) base.id = sp.id
  }
  return base
})

const layout = computed(() => slotsFromRows(editRows.value))
const powders = computed(() => powderRows(layout.value.slots, editRows.value))
const powderIndex = computed(() => editRows.value.map((row) => {
  const slot = powders.value.indexOf(row)
  return slot < 0 ? null : slot
}))
// 改种类或删除行可能让后面的粉料前移。按行身份搬运水分和来源，绝不沿用前一物料的输入。
watch(powders, (next, old) => {
  if (next.every((row, i) => row === old[i])) return
  const from = next.map((row) => row ? old.indexOf(row) : -1)
  moisture.value = from.map((i) => moisture.value[i] ?? '')
  moistureTouched.value = from.flatMap((i, j) => moistureTouched.value.includes(i) ? [j] : [])
  archiveFilled.value = from.flatMap((i, j) => archiveFilled.value.includes(i + 1) ? [j + 1] : [])
}, { flush: 'sync' })

const slots = computed(() => layout.value.slots
  // 弹窗输入是百分数(exe 前端同款),引擎吃小数 —— 换算在 recipeSheet.moisturePercent 里,有单测
  .map((s, i) => ({ ...s, moisture: moisturePercent(moisture.value[i]) })))

/**
 * 料位 1(补差位)那一行在物料行里的下标;-1 = 没有粉料行(全折算料/全胶粉/空表)⇒ **一格都不禁用**。
 * 判定全在 recipeSheet.slot1RowIndex 里(复用 slotsFromRows + groupOfMaterialType,有单测),
 * 组件只按它决定哪一格的「设计添加量」改成"由系统反推"。
 */
const autoDesignRow = computed(() => slot1RowIndex(editRows.value))
/** 反推出来的补差值(1 − 料位2~7),与 ③ 表「设计值(来自物料行)」同一句口径:「补差 38.00%」 */
const autoDesignText = computed(() => (autoDesignRow.value < 0 ? '' : designText(slots.value[0])))
const autoDesignTip = computed(() => tt('料位 1（按物料种类分组后的第 1 个粉料行）是补差位，它的值由系统反推 = 1 - 料位 2~7 之和；这一格填什么都不会参与计算'))

const parsed = computed(() => {
  if (sinterModel.value && !sinterRow.value) return { error: tt('当前模具型号不可用，请重新选择或清空型号。') }
  // 第三参 = **弹窗里这份物料行**:一行物料都没有时 paramsFromHead 给出阻断项(见 NO_RECIPE_ROWS)。
  // ⚠ 口径变更(2026-10-15):判据不再是页 2 有没有行 —— 行就是在弹窗里录的。
  const { params, missing } = paramsFromHead(props.head, overrides.value, editRows.value)
  if (missing.length) return { missing }
  try {
    return { params, result: compute(params, slots.value.map((s) => ({ design_ratio: s.designRatio, amount_g: s.amountG, moisture: s.moisture }))) }
  } catch (e) {
    return { error: e.message }
  }
})
const result = computed(() => parsed.value.result || null)
const blockReason = computed(() => {
  // 弹窗里一行物料都没有(文案得对症:「请先在页 1 填好…」对物料行说不通)
  if (parsed.value.missing?.includes(NO_RECIPE_ROWS)) {
    return tt('还没有物料行 —— 请在下面「② 物料行」里加上至少 1 行（填物料种类 + 物料编号），再回来算')
  }
  if (parsed.value.missing?.length) return `${tt('单据上还缺')}：${parsed.value.missing.join('、')}${tt('（请先在页 1 填好，或补齐密度管控范围）')}`
  if (parsed.value.error) return parsed.value.error
  return ''
})
const patch = computed(() => (result.value
  ? buildPatch(result.value, slots.value, sinterRow.value ? sinterPatch(sinterRow.value) : null)
  : null))
/** 配方表自己的问题:分组/容量告警 + 「设计添加量」没填(会被静默按 0 算,最需要点名的一条) */
const rowWarnings = computed(() => {
  const list = [...layout.value.warnings]
  const unfilled = unfilledDesignRows(editRows.value, slots.value)
  if (unfilled.length) {
    // 空着 = 引擎按 0 算;料位 1 是补差位会把差额吃下来 ⇒ 两行全空也照样"出结果",这条告警就是拦这个。
    list.push(tt('有 {n} 行的「设计添加量」为空或不是数字（第 {rows} 行），这些行会被按 0 参与计算；不用的料请填 0，不要留空')
      .replace('{n}', unfilled.length).replace('{rows}', unfilled.join('、')))
  }
  return list
})
/** 空料位不必报"水分未采集"(那不是问题,是没这个料位) */
const visibleWarnings = computed(() => {
  const emptySlots = slots.value.filter((s) => s.rowIndex < 0).map((s) => s.slot)
  const engineWarnings = (result.value?.warnings || []).filter((w) => !emptySlots.some((n) => w.startsWith(`料位 ${n} `)))
  return [...rowWarnings.value, ...engineWarnings]
})

const fixed = (x, d) => (Number.isFinite(x) ? x.toFixed(d) : '—')
const isPowder = (s) => s.group === '粉料'
const designText = (s) => {
  if (s.rowIndex < 0) return '—'
  if (s.group === '折算料') return `${fixed(s.amountG, 2)} g/支`
  const base = `${fixed((s.designRatio || 0) * 100, 2)}%`
  return s.derived ? `${tt('补差')} ${base}` : base
}
const cell = (i, kind) => {
  if (!result.value) return '—'
  const v = kind === 'ratio' ? result.value.final_ratios[i] * 100 : result.value.final_amounts[i]
  return kind === 'ratio' ? `${fixed(v, 2)}%` : fixed(v, 2)
}
const resultRows = computed(() => {
  if (!result.value) return []
  const r = result.value
  return [
    { label: '理论最低灌料重量g', value: fixed(r.pour_weights.low, 1) },
    { label: '理论灌料中间值g', value: fixed(r.pour_weights.std, 1) },
    { label: '理论最高灌料重量g', value: fixed(r.pour_weights.high, 1) },
    // 纸面只有一个水分格 ⇒ 它显示/回填的是**实际水分**(2026-11-03 用户口径,
    // 见 core/mold/recipeSheet.js 的 buildPatch 注释);物料平均水分仍作为参考行列出,
    // 让工艺员看得见灌料湿重是按哪个含水率换算的。
    { label: '理论水分', value: `${fixed(r.actual_moisture * 100, 2)}%` },
    { label: '最短长度mm', value: fixed(r.lengths.low, 1) },
    { label: '中间值mm', value: fixed(r.lengths.std, 1) },
    { label: '最长长度mm', value: fixed(r.lengths.high, 1) },
    { label: '最低重量g', value: fixed(r.demold.low, 1) },
    { label: '中间值g', value: fixed(r.demold.mid, 1) },
    { label: '最高重量g', value: fixed(r.demold.high, 1) },
    { label: '物料平均水分（参考）', value: `${fixed(r.moisture.powder_avg * 100, 2)}%` },
  ]
})
const headDiff = computed(() => (patch.value ? Object.entries(patch.value.head)
  .map(([key, val]) => ({ key, val, old: String(props.head?.[key] ?? '') }))
  .filter((d) => d.old !== d.val) : []))
const rowDiff = computed(() => (patch.value ? patch.value.rows.map((r) => ({
  ...r,
  oldRatio: String(editRows.value?.[r.rowIndex]?.['实际添加比例'] ?? ''),
  oldAmount: String(editRows.value?.[r.rowIndex]?.['单支物料含量'] ?? ''),
})) : []))
/** 物料行上那两列算出来的值(按行号对齐 patch.value.rows,与「回填预览」同一份数据源) */
const calcByRow = computed(() => {
  const map = new Map()
  for (const r of (patch.value?.rows || [])) map.set(r.rowIndex, r)
  return map
})
const rowCalc = (i, key) => String(calcByRow.value.get(i)?.[key] ?? '—')

/* ── 物料行的增/删/按档案查一格(2026-10-15)──────────────────────────────────────
   加行/删行都是**改弹窗里这份草稿**,不动物单据;写回只发生在点「填入单据」时。
   两格(物料编号 / 物料名称)互为反向带出,**走同一套取数与防打架闸门**(见下)——
   取数仍走既有档案查询(INV→bs_inv),不新开后端接口。 */
function addMaterialRow() {
  editRows.value = [...editRows.value, blankRecipeRow()]
  resetRowOptions()
}
function removeMaterialRow(i) {
  const next = editRows.value.slice()
  next.splice(i, 1)
  editRows.value = next
  resetRowOptions()   // 行号是候选表的键,删行会让后面的行号整体前移 ⇒ 旧候选必须作废
}
// 有种类时精确过滤；未选种类时，展开先列配方可用类别，输入后仍可跨类别联网查档案。
const invKindRows = ref({})            // { 种类: 档案行[] } 按种类缓存 —— 同一种类只拉一次
const invKindTip = ref('')             // 该种类缓存的状态提示(条数/读不到)
const invSeen = ref([])                // 见过的档案行(种类池/远程搜索/逐码补查的并集);查过的不再打请求
const kindPending = new Map()          // 正在拉的种类(多行同类/连点只打一枪)
const invOpts = ref({})                // { '行号|格': {options, matched} } 两格各自的候选
const invOptLoading = ref({})          // { '行号|格': true }  远程搜索中(下拉显 loading)
const invSearchSeq = new Map()         // 同一格的搜索序号 —— 慢的那次回来不许盖掉新的
const fillingAt = ref(null)            // 正在被"对侧带出"写入的行号(防 A→B→A 的同步回环)

const invCodeOf = (r) => String(r?.['存货编码'] ?? '').trim()
const optKey = (i, field) => `${i}|${field}`
const optList = (i, field) => invOpts.value[optKey(i, field)]?.options || []
/** 该格的页码（1 起；换关键字/换种类时回到 1） */
const invPages = ref({})
const optPage = (i, field) => invPages.value[optKey(i, field)] || 1
function setOptPage(i, field, page) {
  invPages.value = { ...invPages.value, [optKey(i, field)]: Number(page) || 1 }
}
/**
 * 这一格**当前页**的候选（过滤在取数那一步做完，这里只切页）。
 * 候选本身**不封顶**（invSearchOptions 传 cap=0）：被截掉的那部分在界面上等于不存在，
 * 用户会以为档案里没有这个料 —— 2026-10-30 用户口径「明明有这个物料但是因为下拉框限制找不到」。
 */
const optSlice = (i, field) => slicePage(optList(i, field), optPage(i, field))
function setOpts(key, val) { invOpts.value = { ...invOpts.value, [key]: val } }
/** 行结构变了(加行/删行)⇒ 行号做键的候选表整体作废 */
function resetRowOptions() {
  invSearchSeq.clear()
  invOpts.value = {}
  invOptLoading.value = {}
  invPages.value = {}
}

/** 把取回来的档案行并进"见过"的缓存(按 编码+名称 去重:同码不同名是真重码,必须保留两条给唯一命中判据用) */
function rememberRows(rows) {
  const have = new Set(invSeen.value.map((r) => `${invCodeOf(r)}\u0000${String(r?.['存货名称'] ?? '').trim()}`))
  const add = []
  for (const r of (Array.isArray(rows) ? rows : [])) {
    const key = `${invCodeOf(r)}\u0000${String(r?.['存货名称'] ?? '').trim()}`
    if (!invCodeOf(r) || have.has(key)) continue
    have.add(key)
    add.push(r)
  }
  if (add.length) invSeen.value = [...invSeen.value, ...add]
}
/**
 * 按种类取档案行(**按种类缓存**,同一种类只拉一次;失败不缓存 ⇒ 下次会重试,与旧实现同口径)。
 * ⚠ 服务端 LIKE %值% 只当收窄,判据是本地 trim 全等(invRowsOfKind)——
 * 实测 `condition {存货编码:'M-001'}` 会带回 `YJ-HSM-001`,类别同理。
 */
async function ensureKindRows(kind, showTip = true) {
  const k = String(kind ?? '').trim()
  if (!k) return []
  if (Object.hasOwn(invKindRows.value, k)) return invKindRows.value[k]
  if (kindPending.has(k)) return kindPending.get(k)
  const p = (async () => {
    try {
      // ⚠ 走 `/px/invOptions`（按**本面板** RD_MOLD_PROC 的查看权校验），
      //   不再用 `/px/queryFormDataList(panelCode='INV')` —— 后者按 INV 面板自身的权限校验，
      //   研发角色（文件负责人/研发审核）对 INV 没有授权 ⇒ 403 ⇒ 物料下拉全空
      //   （2026-10-30 用户报障：刘磊的两个配方计算器都不能引用物料，管理员正常）。
      const res = await request.get('/px/invOptions', {
        params: { panelCode: 'RD_MOLD_PROC', kind: k },
      })
      const raw = invRowsOf(res?.data)
      rememberRows(raw)
      const rows = invRowsOfKind(raw, k)
      invKindRows.value = { ...invKindRows.value, [k]: rows }
      if (showTip) invKindTip.value = rows.length
        ? `· ${tt('该类别商品')} ${rows.length} ${tt('条，候选只在这一类里找')}`
        : `· ${tt('商品档案里没有这一类的物料，可手打编号')}`
      return rows
    } catch {
      // 无权限/接口异常 ⇒ 下拉只剩手打,不阻断计算(与带出失败同一口径);不缓存,下次重试
      if (showTip) invKindTip.value = `· ${tt('读不到商品档案（可能没有该面板权限），请手打编号')}`
      return []
    } finally { kindPending.delete(k) }
  })()
  kindPending.set(k, p)
  return p
}
/** 没选种类时的远程搜索:服务端 keyword(编码/名称一起模糊)。空关键字不发请求。
 *  同 ensureKindRows:走 `/px/invOptions` 按本面板权限校验，避免研发角色因缺 INV 授权而搜不到。 */
async function remoteInvSearch(kw) {
  const res = await request.get('/px/invOptions', {
    params: { panelCode: 'RD_MOLD_PROC', keyword: kw },
  })
  const rows = invRowsOf(res?.data)
  rememberRows(rows)
  return rows
}
// 没有筛选条件时复用分类缓存，不拉整套商品档案。
async function candidateRows(kind, q) {
  if (kind) return ensureKindRows(kind, false)
  if (q) return remoteInvSearch(q)
  return (await Promise.all(MATERIAL_KINDS.map((k) => ensureKindRows(k, false)))).flat()
}
async function searchInv(i, field, kw) {
  const key = optKey(i, field)
  const kind = String(editRows.value[i]?.['物料种类'] ?? '').trim()
  const q = String(kw ?? '').trim()
  const seq = Symbol(key)
  invSearchSeq.set(key, seq)
  invOptLoading.value = { ...invOptLoading.value, [key]: true }
  try {
    const rows = await candidateRows(kind, q)
    if (invSearchSeq.get(key) !== seq) return       // 这一格已经发起了更新的一次搜索 ⇒ 本次结果作废
    // cap=0 = 不封顶：命中多少给多少，界面上按 50 条一页翻（core/ui/selectPage.js）
    setOpts(key, invSearchOptions(rows, field, q, 0))
    setOptPage(i, field, 1)                         // 换了关键字 ⇒ 回到第 1 页
  } catch {
    if (invSearchSeq.get(key) === seq) setOpts(key, { options: [], matched: 0 })   // 读不到就只剩手打
  } finally {
    if (invSearchSeq.get(key) === seq) {
      const next = { ...invOptLoading.value }
      delete next[key]
      invOptLoading.value = next
    }
  }
}
/** 种类选定 ⇒ 预取该类档案(缓存 + 并进"见过"池),并把这一行两格的旧候选作废(下次输入重新取) */
function onKindChange(i) {
  invTip.value = ''
  const kind = String(editRows.value[i]?.['物料种类'] ?? '').trim()
  const next = { ...invOpts.value }
  for (const field of ['物料编号', '物料名称']) {
    const key = optKey(i, field)
    invSearchSeq.delete(key)
    delete invOptLoading.value[key]
    delete next[key]
  }
  invOpts.value = next
  // 清空种类 ⇒ 同行的编号/名称跟着退回空白（2026-10-30 用户口径「叉掉分类、编号、名称自己退回空白」）。
  // 候选范围本来就是靠它收窄的，种类没了还留着那对值 = 假装这颗料仍属于刚被清掉的类别。
  // 反过来**选上**种类只作废旧候选，绝不动已经录好的物料（那一步是补分类，不是改物料）。
  if (!kind) {
    const clear = materialClearFor(editRows.value[i], '物料种类')
    if (Object.keys(clear).length) Object.assign(editRows.value[i], clear)
    invKindTip.value = ''
    return
  }
  // 预取只是热身:两格的候选由下拉**打开/输入**时经 remote-method 填(那时种类池已在缓存里,零请求)
  ensureKindRows(kind).catch(() => {})
}
/**
 * 挑中/手填一格后,拿**唯一命中**的档案行。
 * 顺序:见过的缓存(本地,零请求)→ 服务端按这一格等值查(再按 trim 全等收紧)。
 * 为什么要服务端兜底:① 没选种类时本地没有池;② 手打的编号可能不属于所选种类 —— 档案的真值优先于筛选。
 * "本地已有同值多行"直接判重码返回 null(口径与 uniqueInvRowBy 一致:宁可不带,不带错)。
 */
async function lookupInvRow(field, value) {
  const col = field === '物料编号' ? '存货编码' : '存货名称'
  const want = String(value ?? '').trim()
  if (!want) return null
  const local = uniqueInvRowBy(invSeen.value, col, want)
  if (local) return local
  if (invSeen.value.filter((r) => String(r?.[col] ?? '').trim() === want).length > 1) return null
  try {
    // 同 ensureKindRows：走 `/px/invOptions`（按 RD_MOLD_PROC 权限），不走 INV 面板权限，
    // 否则研发角色手打编号后带不出名称/类别（2026-10-30 同批修复）。
    const res = await request.get('/px/invOptions', {
      params: { panelCode: 'RD_MOLD_PROC', keyword: want },
    })
    const rows = invRowsOf(res?.data)
    rememberRows(rows)
    return uniqueInvRowBy(rows, col, want)
  } catch {
    return null   // 无权限/查不到都按"档案没有"处理,不阻断、不清空用户输入
  }
}
/** 按物料编号取唯一命中那一行(含水率带出/逐条补查用) */
const invRowOfCode = (code) => lookupInvRow('物料编号', code)

/**
 * 挑中一格后的带出(两格共用入口;防打架三条:被操作的那格永不回写 + 值真的不同才写 +
 * 写入期间的行标记 fillingAt)。fill 的算法在 recipeRows.materialFillFor(有单测)。
 */
async function onMaterialPick(i, field) {
  if (fillingAt.value === i) return                 // 正在被对侧带出写 ⇒ 不接手(防 A→B→A)
  const row = editRows.value[i]
  const typed = String(row?.[field] ?? '').trim()
  invTip.value = ''
  // 清空一格（点下拉里的 ✕ / 退格清光）⇒ 兄弟格一起退回空白（2026-10-30 用户口径
  // 「叉掉分类、编号、名称自己退回空白」，与 X烧结 同一口径）。
  // 原来这里直接 return，于是"编号清掉了、名称还留着"—— 屏幕上还是那袋料，
  // 存回单据就是旧名字配空编号，属于静默错数。
  if (!typed) {
    const clear = materialClearFor(row, field)
    if (Object.keys(clear).length) {
      fillingAt.value = i
      try { Object.assign(editRows.value[i], clear) } finally { fillingAt.value = null }
    }
    return
  }
  const kind = String(row['物料种类'] ?? '').trim()
  const inv = kind
    ? uniqueInvRowBy(await ensureKindRows(kind), field === '物料编号' ? '存货编码' : '存货名称', typed)
    : await lookupInvRow(field, typed)
  // 等请求期间用户又改了这一格 ⇒ 这次带出作废(异步竞态不许把旧结果写回去)
  if (row !== editRows.value[i] || String(row?.[field] ?? '').trim() !== typed
      || String(row['物料种类'] ?? '').trim() !== kind) return
  if (!inv) {
    invTip.value = field === '物料编号'
      ? `· ${tt('这些物料编号在商品档案里查不到，物料名称/物料种类请手填')}`
      : `· ${tt('这个物料名称在商品档案里查不到或重名，物料编号请手填')}`
    return
  }
  const fill = materialFillFor(row, inv, field)
  // 从候选直接换编号时同步替换旧档案名称，手填的自定义名称继续保留。
  if (field === '物料编号' && inv['存货名称'] && row['物料名称']
      && invSeen.value.some((r) => r['存货名称'] === row['物料名称'])) {
    fill['物料名称'] = inv['存货名称']
  }
  if (Object.keys(fill).length) {
    fillingAt.value = i
    try { Object.assign(editRows.value[i], fill) } finally { fillingAt.value = null }
    invTip.value = `· ${tt('已按商品档案带出')}：${Object.keys(fill).map((k) => tt(k)).join('、')}`
  }
  // 含水率:同一份档案行顺带更新(只粉料位参与计算;用户手改过的格不覆盖 —— 复用已测的 applyArchiveMoisture)
  const code = String(fill['物料编号'] ?? row['物料编号'] ?? '').trim()
  const pct = Number(inv['水分含量'])
  if (!code || !Number.isFinite(pct) || pct <= 0) return
  const merged = applyArchiveMoisture(slots.value, moisture.value, moistureTouched.value, { [code]: pct })
  moisture.value = merged.values
  archiveFilled.value = [...new Set([...archiveFilled.value, ...merged.filledSlots])]
}
const footTip = computed(() => {
  if (blockReason.value) return blockReason.value
  const n = headDiff.value.length + rowDiff.value.length
  return n ? `${tt('将写入')} ${n} ${tt('处')}` : tt('没有需要写入的变化')
})

/** 显式保存的本单输入优先。加载期间锁定控件，旧请求不得覆盖下一张单。 */
async function onOpen() {
  const session = ++opened
  const no = docNo.value
  loading.value = true
  saving.value = false
  previous.value = undefined
  readFailed.value = false
  paramLibVisible.value = false
  moisture.value = Array(10).fill('')
  moistureTouched.value = []
  archiveFilled.value = []
  archiveTip.value = ''
  invTip.value = ''
  Object.assign(form, builtinDefaults())
  paramScopeTip.value = scopeTip()
  sinterModel.value = ''
  sinterWorkshop.value = String(props.head?.['生产车间'] ?? '').trim()
  editRows.value = initialRecipeRows(props.rows)
  resetRowOptions()
  invKindTip.value = ''
  const molds = loadSinterRows(session)
  try {
    const content = no ? await readRecipeInputs(request, no) : null
    if (session !== opened) return
    const saved = decodeRecipeInputs(content, props.rows)
    previous.value = content
    if (saved) {
      Object.assign(form, saved.form)
      sinterWorkshop.value = saved.workshop
      sinterModel.value = saved.model
      editRows.value = saved.rows
      moisture.value = saved.moisture
      // 连空白和零也照原样还原，本轮不再触发档案自动带入。
      paramScopeTip.value = `${no} · ${tt('已载入本单上次保存的参数')}`
      return
    }
    await Promise.all([loadTemplate(session), loadArchiveMoisture(session)])
    if (!no && session === opened) paramScopeTip.value = tt('取得单据编号后可保存本单参数')
  } catch {
    if (session === opened) readFailed.value = true
  } finally {
    await molds
    if (session === opened) loading.value = false
  }
}

/**
 * 含水率从物料档案带出(商品面板 INV 的「水分含量」,见 tools/migrate-recipe-materials.sql)。
 * 口径:只查粉料位的物料(只有它们参与湿重换算);按物料编号逐个查(等值条件),
 * 结果用 applyArchiveMoisture 合并 —— 用户手改过的格不覆盖。档案读不到就退回手填,不阻断计算。
 *
 * 2026-10-15 优化:不再是"打开就全量拉档案再就地查",而是**先按这份物料行里出现过的种类各拉一次**
 * (1~3 个种类;这份候选本来就要给用户挑编号/名称用,不白拉),再逐码在本地的"见过"缓存里查;
 * 只有本地没有的码才真的按码打请求(粉料位至多 10 个)。全量那条路在生产几千行时是最贵的一步。
 */
async function loadArchiveMoisture(session) {
  const codes = [...new Set(slots.value.filter((s) => isPowder(s) && s.code).map((s) => s.code))]
  if (!codes.length) return
  const kinds = [...new Set(editRows.value.map((r) => String(r?.['物料种类'] ?? '').trim()).filter(Boolean))]
  await Promise.all(kinds.map((k) => ensureKindRows(k)))
  if (session !== opened) return
  const archive = {}
  await Promise.all(codes.map(async (code) => {
    const row = await invRowOfCode(code)
    const v = row ? Number(row['水分含量']) : NaN
    archive[code] = Number.isFinite(v) && v > 0 ? v : null
  }))
  if (session !== opened) return
  const merged = applyArchiveMoisture(slots.value, moisture.value, moistureTouched.value, archive)
  moisture.value = merged.values
  archiveFilled.value = merged.filledSlots
  archiveTip.value = merged.filledSlots.length
    ? `· ${tt('已从档案带出')} ${merged.filledSlots.length} ${tt('个料位的含水率')}`
    : `· ${tt('档案里没有这些物料的含水率，请手填')}`
}
async function fetchParam(item) {
  const res = await request.get('/stdlib/list', { params: { lib: LIB, item } })
  if (res?.code !== 200 || !Array.isArray(res.data)) throw new Error('Parameter library unavailable')
  return res.data.find((r) => r.item === item && Number(r.enabled) === 1) || null
}
async function loadTemplate(session, systemOnly = false) {
  const item = systemOnly ? '' : productCode.value
  try {
    const entry = (item && await fetchParam(item)) || await fetchParam(DEFAULT_ITEM)
    if (session !== opened) return
    const obj = entry ? JSON.parse(entry.content) : {}
    Object.assign(form, recipeTemplateForm(obj, entry && entry.item !== DEFAULT_ITEM))
    paramScopeTip.value = entry ? `${scopeTip()}；${tt('已载入')}「${entry.item}」${tt('的参数')}` : tt('已载入内置默认值')
  } catch {
    if (session !== opened) return
    Object.assign(form, builtinDefaults())
    paramScopeTip.value = `${scopeTip()}；${tt('参数库读取失败，已退回内置默认值')}`
  }
}
async function loadSystemDefaults() {
  const session = opened
  loading.value = true
  try { await loadTemplate(session, true) }
  finally { if (session === opened) loading.value = false }
}
async function saveParams() {
  if (busy.value || !canSaveInputs.value) return
  const session = opened
  const no = docNo.value
  const content = encodeRecipeInputs({
    form, workshop: sinterWorkshop.value, model: sinterModel.value, rows: editRows.value, moisture: moisture.value,
  })
  saving.value = true
  try {
    const stored = await saveRecipeInputs(request, no, content, previous.value)
    if (session !== opened) return
    previous.value = stored
    paramScopeTip.value = `${no} · ${tt('已保存本单参数')}`
    ElMessage.success(tt('已保存本单参数'))
  } catch (err) {
    if (session === opened) ElMessage.error(err?.response?.status === 409
      ? tt('单据或参数已变化，请重新打开并核对。') : tt('未能确认本单参数已保存，请重新打开核对。'))
  } finally { if (session === opened) saving.value = false }
}

// 模板写入必须按产品重新查找，不能复用加载系统默认值时得到的 id。
async function saveProductParams() {
  const item = productCode.value
  if (!item || item === DEFAULT_ITEM || busy.value) return
  const session = opened
  const content = JSON.stringify(Object.fromEntries(PARAM_FIELDS.map(({ key }) => [key, form[key]])))
  saving.value = true
  try {
    const target = await fetchParam(item)
    if (session !== opened) return
    const res = target ? await request.post('/stdlib/update', { id: target.id, content })
      : await request.post('/stdlib/add', { lib: LIB, item, content })
    if (res?.code !== 200 || (await fetchParam(item))?.content !== content) throw new Error('Template verification failed')
    if (session !== opened) return
    await library.value?.load()
    ElMessage.success(tt('已存为该产品参数'))
  } catch {
    if (session === opened) ElMessage.error(tt('保存失败'))
  } finally { if (session === opened) saving.value = false }
}

/* ── 按产品规格一键带出(2026-09-21)────────────────────────────────────────
   做同一产品的第二张单时,炭棒规格/烧结型号/密度范围本来都要重敲;这三样都能从已有数据推出来:
     · 炭棒规格 1/2/3 ← 产品信息表 RD_PROD_INFO(炭棒外径/炭棒内径/炭棒长度);
     · 烧结型号       ← 按外径/内径在生产模具表里匹配(先看单据车间,匹配不到不猜);
     · 密度上下限     ← **该产品最近一张已保存的成型工艺清单**(只有「密度管控要求」文本也能解析)。
   取不到就如实提示,**绝不编造密度**(质量口径的数不能猜);已填的格一律不动(specCarryFrom 有单测)。
   放在 ③ 区头:算不出来时(blockReason)它就在眼前。 */
const carrying = ref(false)
/** 该面板下某条件的最新一张单据号(列表按新→旧;单据类面板列表键是「编号」,档案类是「单据编号」) */
async function listDocNos(panelCode, condition) {
  const res = await request.post('/px/queryFormDataList', { panelCode, condition, pageNo: 1, pageSize: 6 })
  const d = res?.data
  const list = Array.isArray(d) ? d : (d?.list || d?.rows || [])
  return list.map((r) => String(r?.['编号'] ?? r?.['单据编号'] ?? '').trim()).filter(Boolean)
}
/** 单据表头(字段名口径,与页 1 一致) */
async function fetchHeadRow(panelCode, code) {
  const res = await request.get('/px/getFormDescriptor', { params: { panelCode, code } })
  const d = res?.data
  return (d && (d.data || d)) || null
}
/**
 * 该产品最近一张**带密度**的成型工艺清单。
 * ⚠ 必须跳过当前这张单:它自己就是该产品最新的一张(还没填密度),不跳就会误判"历史没有密度"。
 * 取不到就给 null —— 界面据此提示"密度请手工填",绝不猜一个密度出来。
 */
async function findDensityHistory(code) {
  const cur = String(props.head?.['单据编号'] ?? props.head?.['编号'] ?? '').trim()
  const nos = (await listDocNos('RD_MOLD_PROC', { 产品编号: code })).filter((no) => no !== cur)
  for (const no of nos.slice(0, 3)) {
    const head = await fetchHeadRow('RD_MOLD_PROC', no)
    if (densityOf(head)) return head
  }
  return null
}
async function carrySpec() {
  if (carrying.value) return
  const session = opened
  // 2026-11-04 修:本面板的产品编号存的是 `YJ-CB-2026-001-tb` 形态,
  //   直接拿去查产品信息表(RD_PROD_INFO 存原始编号)命中 0 行 ⇒ 规格/密度"一键带出"总是空。
  //   实测 SQL:`产品编号 LIKE '%YJ-CB-2026-001-tb%'` = 0 行,剥后缀才命中。
  //   密度历史查询仍用原样 code(listDocNos('RD_MOLD_PROC', …) 查的是本面板自己的单,存的就是带后缀值)。
  const code = rawProductCode(productCode.value)
  if (!code) { ElMessage.warning(tt('请先在页 1 产品基本信息里选「炭棒编号」')); return }
  carrying.value = true
  try {
    let product = null
    let history = null
    try {
      const pNo = (await listDocNos('RD_PROD_INFO', { 产品编号: code }))[0]
      if (pNo) product = await fetchHeadRow('RD_PROD_INFO', pNo)
    } catch { /* 读不到就当没有,靠 missing 提示 */ }
    try {
      history = await findDensityHistory(code)
    } catch { /* 同上 */ }

    if (session !== opened) return
    const { patch, skipped, missing } = specCarryFrom(product, history, props.head)
    const keys = Object.keys(patch)
    keys.forEach((k) => { props.head[k] = patch[k] })

    // 烧结型号:拿带出后的外径/内径(含单据上已有的)去尺寸表匹配,匹配到就选中
    const od = patch['炭棒规格1'] || props.head?.['炭棒规格1']
    const id = patch['炭棒规格2'] || props.head?.['炭棒规格2']
    const model = matchSinterModel(sinterRows.value, sinterWorkshop.value || String(props.head?.['生产车间'] ?? ''), od, id)
    if (model) sinterModel.value = model

    const uniqSkip = [...new Set(skipped)]
    if (keys.length) ElMessage.success(`${tt('已带出')} ${keys.length} ${tt('处')}：${keys.join('、')}`)
    if (uniqSkip.length) ElMessage.info(`${tt('已有值未覆盖')}：${uniqSkip.join('、')}`)
    if (model) ElMessage.success(`${tt('烧结型号已选中')}：${model}`)
    else if (od && id) ElMessage.info(tt('尺寸表里没匹配到型号，请手工选'))
    if (missing.length) {
      const extra = missing.includes('密度') ? tt('（密度范围请手工填，或先给该产品存一张成型工艺清单）') : ''
      ElMessage.warning(`${tt('没有可带出的')}：${missing.join('、')}${extra}`)
    }
  } catch (e) {
    ElMessage.error(tt('带出失败') + '：' + (e?.message || e))
  } finally {
    carrying.value = false
  }
}

/**
 * 回填:页 1 十一个格(patch.head)+ **页 2 配方表整表替换为弹窗里这份物料行**
 * (设计文档口径:比例 2 位小数带 %、含量 2 位小数)。
 *
 * ⚠ 明细不再逐行改原行(那要求行必须先在页 2 存在),而是把整份新行交给面板
 * (emit applied 的 payload.rows),由面板按本表区(表区='配方表')换掉旧行 ——
 * 页 2 原来是空的也能一次写进去。行内两列由 buildRecipeRows 并好(纯函数+单测)。
 */
function apply() {
  if (!patch.value) return
  Object.entries(patch.value.head).forEach(([key, val]) => { props.head[key] = val })
  emit('applied', { rows: buildRecipeRows(editRows.value, patch.value.rows) })
  ElMessage.success(`${tt('已填入单据')}（${headDiff.value.length + rowDiff.value.length} ${tt('处')}）`)
  emit('update:modelValue', false)
}
</script>

<style scoped>
.rcd { font-size: 12px; }
.rcd-note { padding: 6px 10px; margin-bottom: 10px; background: #f4f8ff; border: 1px solid #d6e4ff; border-radius: 4px; color: #4a5568; line-height: 1.6; }
/* ② 区的取数口径说明:比顶部那条 note 轻一档,不抢物料行的注意力 */
.rcd-note-tip { padding: 4px 10px; margin-bottom: 6px; background: #fafcff; border-color: #e4eeff; }
.rcd-sec-h { display: flex; align-items: center; gap: 10px; margin: 12px 0 6px; flex-wrap: wrap; }
.rcd-sec-t { font-weight: 600; color: #303133; }
.rcd-muted { color: #909399; font-size: 11px; line-height: 1.5; }
.rcd-act { color: #409eff; cursor: pointer; border: 1px solid #a0cfff; border-radius: 3px; padding: 1px 8px; font-size: 11px; }
.rcd-act:hover { background: #ecf5ff; }
.rcd-act-off { opacity: 0.5; pointer-events: none; }
.rcd-params { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 14px; }
.rcd-pf { display: flex; align-items: center; gap: 8px; }
.rcd-pf-lb { width: 132px; color: #606266; text-align: right; }
.rcd-pf-in { flex: 1; min-width: 0; }
.rcd-tb { width: 100%; border-collapse: collapse; }
.rcd-material-scroll { overflow-x: auto; }
.rcd-materials { table-layout: fixed; min-width: 1160px; }
.rcd-tb th, .rcd-tb td { border: 1px solid #dcdfe6; padding: 2px 6px; height: 26px; }
.rcd-tb th { background: #fafafa; font-weight: 500; color: #606266; }
.rcd-c { text-align: center; }
.rcd-empty { background: #fbfbfb; color: #c0c4cc; }
.rcd-mini { width: 78px; }
.rcd-mini :deep(.el-input__inner) { text-align: center; }
/* 料位 1(补差位)那一格:不参与计算 ⇒ 灰底只读 + 下面挂着反推出来的值(与 ③ 表的「补差 xx%」同口径) */
.rcd-auto :deep(.el-input__wrapper) { background: #f2f3f5; }
.rcd-auto-v { font-size: 10px; color: #909399; line-height: 1.4; white-space: nowrap; }
/* 表格单元格里的下拉:撑满格子(默认宽度不定),与同格的输入框口径一致 */
.rcd-sel { width: 100%; }
/* remote 下拉的"没有候选"提示(下拉面板里的空槽):小字、不抢眼、可换行 */
.rcd-sel-empty { padding: 6px 10px; color: #909399; font-size: 11px; line-height: 1.5; white-space: normal; }
.rcd-del { color: #f56c6c; cursor: pointer; padding: 0 6px; font-size: 12px; }
.rcd-del:hover { color: #c45656; }
.rcd-src { margin-left: 3px; font-size: 10px; color: #67c23a; border: 1px solid #b3e19d; border-radius: 2px; padding: 0 2px; vertical-align: middle; }
.rcd-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 4px 14px; }
.rcd-r { display: flex; justify-content: space-between; border-bottom: 1px dashed #ebeef5; padding: 2px 0; }
.rcd-r-lb { color: #606266; }
.rcd-r-v { font-weight: 600; font-variant-numeric: tabular-nums; }
.rcd-warns { margin-top: 6px; }
.rcd-warn { color: #e6a23c; line-height: 1.7; }
.rcd-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
.rcd-old { color: #c0c4cc; text-decoration: line-through; }
.rcd-foot { margin-right: auto; float: left; color: #909399; font-size: 11px; line-height: 32px; }
@media (max-width: 900px) {
  .rcd-params { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rcd-two { grid-template-columns: minmax(0, 1fr); }
}
</style>

