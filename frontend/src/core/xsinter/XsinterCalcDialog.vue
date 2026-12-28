<!--
  XsinterCalcDialog.vue —— X烧结工艺清单 · 配方计算器  2026-10-30

  【用户口径】
    「计算器按文档中第一张表的内容，有公式的位置我都框起来了。白色填充是必要输入参数」
    「计算器输出填入的打印模板在第二个表。另外两个表是模具信息 和物料信息」
    ⇒ 输入 = 炭棒规格 + 模具 + 折算系数 + 密度上下限 + 10 行物料的设计添加量；
      输出 = 纸面「成型管控要求」五段 + 配方表 10 行。

  【算在哪】全部在 core/xsinter/calcEngine.js（纯函数 + 14 条单测，基准是真实单据
    T205-X冰箱炭棒-26102901.xlsx 的缓存值）。本组件只做「输入收集 → 显示 → 填入」，
    **不写任何公式** —— 公式散在模板里就没人测得住。

  【本单参数与纸面分开保存】
    「保存本单参数」单独保存本单输入快照，「填入单据」才更新纸面。
    与既有配方计算器同口径：设计添加量/比例/含量这类**结果**落明细表（历史单据要能追），
    折算系数/修正长度/密度上下限这类**参数**落单头（重算/复核要用）；
    一次性试算的中间量（体积、折算重量）只在弹窗里显示，不落库。

  【物料编号】
    与烧结工艺清单同一套：可手填，也可用「商品档案」下拉远程搜（invSearchOptions，按编号/名称）。
    名称随编号自动带出（带不出就保留用户手填值，不覆盖）。

  【设计添加量的单位】2026-10-30 用户口径「没有默认百分比%，填数字会超过1，计算异常」
    · 粉料1~5 / 胶粉1~2 = **比例**：填 45 或 45% 都按 45% 解释（→ 0.45），填 0.45 也是 45%；
    · 颗粒料1~3      = **克数**：填 2 就是 2 克（Excel E16:E18 直接进单支总重，不是比例）。
    换算全在 core/xsinter/designUnits.js（复用烧结工艺清单的 parseRatio 口径）——
    同一袋料在两张单上必须得出同一个比例，所以不另写第二套解释。
    落库的「设计添加量 / 添加比例」是**百分数**（45），与纸面「添加比例%」同单位。
-->
<template>
  <el-dialog
    :model-value="modelValue"
    :title="tt('X烧结配方计算')"
    width="1120px"
    top="4vh"
    append-to-body
    destroy-on-close
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <template #header>
      <div class="xc-heading">
        <span class="el-dialog__title">{{ tt('X烧结配方计算') }}</span>
        <el-button size="small" type="primary" :disabled="busy || previous === undefined" :loading="saving" @click="saveParams">{{ tt('保存本单参数') }}</el-button>
        <span v-if="tip">{{ tip }}</span>
      </div>
      <small>{{ tt('「保存本单参数」保存本次输入，下次打开本单自动恢复。要更新纸面结果，请点「填入单据」后保存单据。') }}</small>
      <el-alert v-if="readFailed" type="error" :closable="false" :title="tt('本单参数读取失败，已暂停参数保存。请重新打开配方计算。')" />
    </template>
    <div v-loading="busy" :inert="busy">
    <!-- ── 输入参数 ── -->
    <div class="xc-sec">{{ tt('一、输入参数') }}</div>
    <!-- ⚠ 表头必须显示（2026-10-30 用户口径「不太清楚每个代表什么，麻烦按我那个标识清楚」）：
         原先写了 :show-header="false"，5 个格子的标签（炭棒外径/内径/出货长度/模具出料口/中心杆）
         全被藏起来，界面上只剩 5 个空输入框，没人知道该填哪个。单位一并写进表头。 -->
    <el-table :data="[1]" border size="small" class="xc-grid">
      <el-table-column :label="tt('参数')" width="96" align="center">
        <template #default><span class="xc-lab">{{ tt('炭棒规格') }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('炭棒外径 mm')">
        <template #default><el-input v-model="form.rodOuter" size="small" /></template>
      </el-table-column>
      <el-table-column :label="tt('炭棒内径 mm')">
        <template #default><el-input v-model="form.rodInner" size="small" /></template>
      </el-table-column>
      <el-table-column :label="tt('炭棒出货长度 mm')">
        <template #default><el-input v-model="form.shipLength" size="small" /></template>
      </el-table-column>
      <el-table-column :label="tt('模具出料口内径 mm')">
        <template #default><el-input v-model="form.dieOutlet" size="small" /></template>
      </el-table-column>
      <el-table-column :label="tt('中心杆外径 mm')">
        <template #default><el-input v-model="form.rodDiameter" size="small" /></template>
      </el-table-column>
    </el-table>
    <el-table :data="[1]" border size="small" class="xc-grid xc-grid-gap">
      <el-table-column :label="tt('参数')" width="96" align="center">
        <template #default><span class="xc-lab">{{ tt('计算参数') }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('颗粒物料折算系数')">
        <template #default><el-input v-model="form.granuleFactor" size="small" /></template>
      </el-table-column>
      <el-table-column :label="tt('成型修正长度参数 mm')">
        <template #default><el-input v-model="form.lengthFix" size="small" /></template>
      </el-table-column>
      <el-table-column :label="tt('密度参数下限')">
        <template #default><el-input v-model="form.densLow" size="small" /></template>
      </el-table-column>
      <el-table-column :label="tt('密度参数上限')">
        <template #default><el-input v-model="form.densHigh" size="small" /></template>
      </el-table-column>
    </el-table>

    <!-- ── 物料录入 ── -->
    <div class="xc-sec">{{ tt('二、物料信息录入') }}</div>
    <el-table :data="lines" border size="small" class="xc-lines">
      <el-table-column :label="tt('No.')" width="56" align="center">
        <template #default="{ $index }">{{ $index + 1 }}</template>
      </el-table-column>
      <el-table-column :label="tt('物料种类')" width="110">
        <template #default="{ row }"><span class="xc-kind">{{ tt(row.kind) }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('物料编号')" min-width="170">
        <template #default="{ row }">
          <!-- 按**本行料位**预筛档案类别（粉料=炭粉+功能料-粉末 / 胶粉=胶粉 / 颗粒料=功能料-颗粒），
               见 core/xsinter/materialKindMap.js。认不出料位时退回可手填。
               ⚠ allow-create：实测档案里存在「所属类别」为空或写成「原材料」的物料
                 （BK1-D/10、YJ-YKRS-014 都这样），它们进不了任何按类别收窄的候选。
                 没有这条，用户会觉得"档案里明明有却选不到"。手打编号照常参与计算。 -->
          <el-select
            v-if="rowHasKindFilter(row.kind)"
            v-model="row.code"
            size="small"
            filterable
            clearable
            allow-create
            default-first-option
            :loading="row.loading"
            :filter-method="(q) => onFilter(row, q)"
            :placeholder="row.loading ? tt('加载中…') : tt('选择或直接输入编号')"
            @focus="loadRowOptions(row)"
            @change="() => onPickMaterial(row)"
          >
            <!-- 选中后**只回显编号**（2026-10-30 用户口径「下拉的时候能够看到名字，但是选择填写进去的时候
                 就显示编号就行了，因为后面已经有名称了，重复了」）：
                 右边紧邻的就是「物料名称」列，两格都带名字等于同一行写两遍，还把编号挤成省略号。
                 下拉里仍然是「编号 + 名称」两段（见下面 el-option）：搜编号、搜名字都能命中。 -->
            <template #label="{ value }">{{ value }}</template>
            <el-option v-for="o in shownOptions(row)" :key="o.value" :label="o.label" :value="o.value">
              <span class="xc-opt">
                <span class="xc-opt-code">{{ o.value }}</span>
                <span v-if="o.name" class="xc-opt-name">{{ o.name }}</span>
              </span>
            </el-option>
            <!-- 候选超过一页 ⇒ 页脚给翻页（2026-10-30 用户口径「提供切页选项…不会出现明明有这个物料
                 但是因为下拉框限制找不到」）。只有一页时不出现任何东西，免得白占一格。 -->
            <template v-if="pagerOf(row).pages > 1" #footer>
              <SelectPager
                :page="pagerOf(row).page" :pages="pagerOf(row).pages"
                :from="pagerOf(row).from" :to="pagerOf(row).to" :total="pagerOf(row).total"
                @go="(p) => gotoPage(row, p)"
              />
            </template>
          </el-select>
          <el-input v-else v-model="row.code" size="small" :placeholder="tt('手填物料编号')" />
        </template>
      </el-table-column>
      <el-table-column :label="tt('物料名称')" min-width="200">
        <template #default="{ row }"><el-input v-model="row.name" size="small" /></template>
      </el-table-column>
      <el-table-column :label="tt('设计添加量')" width="130">
        <template #default="{ row, $index }">
          <!-- 粉料1 是倒推值（Excel E9 = 1 − Σ其他），不可手填。
               单位必须**写在格子里**（2026-10-30 用户口径「没有默认百分比%，填数字会超过1」）：
               粉料/胶粉 = %，颗粒料 = 克 —— 同一列两种单位，只在表头写会误导其中一种。
               单位换算见 core/xsinter/designUnits.js（'45' 与 '45%' 都是 45%）。 -->
          <el-input
            v-model="row.design"
            size="small"
            :disabled="$index === 0"
            :placeholder="$index === 0 ? tt('自动倒推') : ''"
          >
            <template #suffix>
              <span class="xc-unit">{{ isGramRow(row.kind) ? 'g' : '%' }}</span>
            </template>
          </el-input>
        </template>
      </el-table-column>
      <el-table-column :label="tt('添加比例%')" width="120" align="right">
        <template #default="{ row, $index }">
          <!-- 一律给实际比例的百分数（0.4555 → 45.55）；颗粒料同样有比例（克数 ÷ 总重） -->
          <span class="xc-out">{{ ratioText(calc.rows[$index]?.actual) }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="tt('单支含量g')" width="130" align="right">
        <template #default="{ row, $index }">
          <span class="xc-out">{{ fmt(calc.rows[$index]?.perPiece) }}</span>
        </template>
      </el-table-column>
    </el-table>

    <!-- ── 计算结果 ── -->
    <div class="xc-sec">{{ tt('三、计算结果') }}</div>
    <el-table :data="[1]" border size="small" class="xc-grid">
      <!-- 这一行混的是体积/切割中值/折算量/单支总重/比例合计，不是「切割长度」一项 -->
      <el-table-column :label="tt('项目')" width="96" align="center">
        <template #default><span class="xc-lab">{{ tt('计算过程') }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('炭棒体积 cm³')">
        <template #default><span class="xc-out">{{ fmt(calc.volume) }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('切割长度中间值 mm')">
        <template #default><span class="xc-out">{{ fmt(calc.cut.mid) }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('折算物料重量 g')">
        <template #default><span class="xc-out">{{ fmt(calc.convWeight) }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('单支总重 g')">
        <template #default><span class="xc-out xc-strong">{{ fmt(calc.totalWeight) }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('比例合计')">
        <template #default><span class="xc-out">{{ fmt(calc.totalRatio) }}</span></template>
      </el-table-column>
    </el-table>
    <el-table :data="[1]" border size="small" class="xc-grid xc-grid-gap">
      <el-table-column :label="tt('项目')" width="96" align="center">
        <template #default><span class="xc-lab">{{ tt('成型管控要求') }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('成型切炭长度 mm（下限/中间值/上限）')">
        <template #default><span class="xc-out">{{ fmt(calc.cut.low) }} / {{ fmt(calc.cut.mid) }} / {{ fmt(calc.cut.high) }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('成型冷却长度 mm（下限/中间值/上限）')">
        <template #default><span class="xc-out">{{ fmt(calc.cool.low) }} / {{ fmt(calc.cool.mid) }} / {{ fmt(calc.cool.high) }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('炭棒重量 g（下限/中间值/上限）')">
        <template #default><span class="xc-out">{{ fmt(calc.weight.low) }} / {{ fmt(calc.weight.mid) }} / {{ fmt(calc.weight.high) }}</span></template>
      </el-table-column>
      <el-table-column :label="tt('密度要求')">
        <template #default><span class="xc-out">{{ fmt(calc.density.low) }} / {{ fmt(calc.density.mid) }} / {{ fmt(calc.density.high) }}</span></template>
      </el-table-column>
    </el-table>

    <el-alert v-if="probs.length" type="warning" :closable="false" show-icon class="xc-warn">
      <template #title>{{ tt('还不能计算，请先补全：') }}{{ probs.join('；') }}</template>
    </el-alert>

    </div>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">{{ tt('取消') }}</el-button>
      <el-button type="primary" :disabled="busy || probs.length > 0" @click="apply">{{ tt('填入单据') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { readRecipeInputs, saveRecipeInputs } from '../mold/recipeInputs.js'
import { HEAD_MAP, inputUrl, sheetForm, sheetSlots, decodeInputs, encodeInputs, validRecipeNumbers } from './recipeInputs.js'
import { tt } from '@/i18n'
import request from '@/core/request'
import { invRowsOf } from '@/core/panel/invCarry'
import { computeXsinter, problemsOf, ROW_KINDS } from './calcEngine.js'
import { engineDesignsOf, isGramRow, percentOf } from './designUnits.js'
import { kindsOfXsinterRow, rowHasKindFilter } from './materialKindMap.js'
import { xsinterMaterialOptions } from './materialOptions.js'
import { slicePage } from '@/core/ui/selectPage.js'
import SelectPager from '@/core/ui/SelectPager.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 当前单据头（打开时把已有的参数/规格带进来，用户可改） */
  head: { type: Object, default: () => ({}) },
  /** 当前配方表已有行（打开时带进来接着编） */
  rows: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'applied'])

const form = reactive(sheetForm({}))

const lines = ref(ROW_KINDS.map((kind) => ({ kind, code: '', name: '', design: '', options: [], loading: false })))

const input = computed(() => ({
  rodOuter: form.rodOuter, rodInner: form.rodInner, shipLength: form.shipLength,
  dieOutlet: form.dieOutlet, rodDiameter: form.rodDiameter,
  granuleFactor: form.granuleFactor, lengthFix: form.lengthFix,
  densLow: form.densLow, densHigh: form.densHigh,
  // ⚠ 喂给引擎的必须是**比例**：粉料/胶粉那 7 行把"人手填的 45"解释成 0.45，
  //   颗粒料那 3 行保留克数（见 core/xsinter/designUnits.js）
  designs: engineDesignsOf(lines.value),
}))
const calc = computed(() => computeXsinter(input.value))
const invalidNumbers = computed(() => !validRecipeNumbers(form, lines.value))
const numberHint = () => tt('请检查输入参数和设计添加量的数字格式，颗粒料请填写克数。')
const probs = computed(() => invalidNumbers.value ? [numberHint()] : problemsOf(input.value).map(msg => tt(msg)))

/**
 * 数值落库格式（2026-11-17 用户口径，Excel #10「各项数值的小数位数错误」）。
 *
 * <p>原来统一 `Math.round(n*1e6)/1e6` ⇒ 纸面上出现 `25.851768`、`109.414949`、
 * `2.24798` 这种 6 位小数，用户截图里红字标了「小数位错误」。</p>
 *
 * <p>改按**列语义**给位数：
 * · `ratio`（添加比例%）→ 2 位 —— 与配方表其他面板一致；
 * · `piece`（单支含量 g）→ 2 位；
 * · `weight`（炭棒重量 上下限/中间值 g）→ 2 位；
 * · `length`（成型切炭/冷却长度 mm）→ 1 位（Excel 原表就是 179.5 / 180.5）；</p>
 *
 * <p>⚠ 不改计算精度：`calcEngine` 内部仍按 r6 算（多道工序连乘不能中途截断），
 * 只在**落库/上纸**这一步按显示精度收敛。</p>
 */
const fmt = (v, kind = 'plain') => {
  if (v === null || v === undefined || v === '') return ''
  const n = Number(v)
  if (!Number.isFinite(n)) return ''
  // 2026-11-18 用户口径（X烧结打印截图红字标注）：
  //   成型切炭/冷却长度 = **2 位小数**（180.00 / 180.50，原来 1 位）、
  //   炭棒重量 = **2 位小数且补零**（112.40，原来 112.4）、
  //   密度要求 = **3 位小数**（0.550 / 0.565，原来按 plain 落到最多 6 位）。
  //   带固定位数的用 toFixed（补零），比例/单支含量仍是"去掉多余尾零"的口径。
  if (kind === 'len2') return n.toFixed(2)
  if (kind === 'length') return String(Math.round(n * 10) / 10)
  if (kind === 'density') return n.toFixed(3)
  if (kind === 'weight') return n.toFixed(2)
  if (kind === 'ratio' || kind === 'piece') return String(Math.round(n * 100) / 100)
  return String(Math.round(n * 1e6) / 1e6)
}

/**
 * 「添加比例%」格：一律给**实际比例**的百分数。
 * 颗粒料也有比例（Excel G16 = 克数 ÷ 单支总重），不再是"没有比例只显示克数"——
 * 2026-11-05 报障：颗粒料那格显示 "9 g"、并被当成比例乘总重，导致含量 722 与比例合计 10。
 */
function ratioText(actual) {
  const value = fmt(percentOf(actual))
  return value ? value + '%' : ''
}

const docNo = computed(() => String(props.head?.单据编号 || props.head?.编号 || '').trim())
const previous = ref()
const loading = ref(false)
const saving = ref(false)
const busy = computed(() => loading.value || saving.value)
const readFailed = ref(false)
const tip = ref('')
let session = 0

function initLines(rows) {
  lines.value = ROW_KINDS.map((kind, i) => ({
    kind, ...rows[i], all: [], optionsLoaded: false, loading: false, query: '', page: 1,
  }))
}

watch([() => props.modelValue, docNo], async ([open, no]) => {
  const current = ++session
  if (!open) return
  previous.value = undefined
  tip.value = no ? '' : tt('取得单据编号后可保存本单参数')
  readFailed.value = saving.value = loading.value = false
  Object.assign(form, sheetForm(props.head))
  initLines(sheetSlots(props.rows))
  nextTick(prefetchRowOptions)
  if (!no) return
  loading.value = true
  try {
    const content = await readRecipeInputs(request, no, inputUrl)
    if (session !== current) return
    if (content !== null) {
      const saved = decodeInputs(content)
      Object.assign(form, saved.form)
      initLines(saved.rows)
      tip.value = tt('已载入本单上次保存的参数')
    }
    previous.value = content
  } catch {
    if (session === current) readFailed.value = true
  } finally {
    if (session === current) loading.value = false
  }
}, { immediate: true })

async function saveParams() {
  if (busy.value || previous.value === undefined) return
  if (invalidNumbers.value) return ElMessage.warning(numberHint())
  const current = session
  saving.value = true
  try {
    const content = encodeInputs(form, lines.value)
    const stored = await saveRecipeInputs(request, docNo.value, content, previous.value, inputUrl)
    if (session !== current) return
    previous.value = stored
    tip.value = tt('已保存本单参数')
    ElMessage.success(tip.value)
  } catch (err) {
    if (session === current) ElMessage.error(err?.response?.status === 409
      ? tt('单据或参数已变化，请重新打开并核对。') : tt('未能确认本单参数已保存，请重新打开核对。'))
  } finally {
    if (session === current) saving.value = false
  }
}

// ── 按料位预筛商品档案（物料编号下拉）────────────────────────────────────
// 与成型工艺清单的配方计算器同一套后端接口与判据（RecipeCalcDialog.ensureKindRows）：
//   POST /px/queryFormDataList { panelCode:'INV', condition:{ 所属类别: k } }
// ⚠ 服务端 LIKE %值% 只当收窄，**判据是本地 trim 全等**（实测 condition 传 M-001 会带回 YJ-HSM-001）。
const invKindRows = ref({})        // { 类别: 档案行[] } —— 同类别只拉一次
const kindPending = new Map()      // 并发去重：同一类别正在拉时不重复发请求

async function ensureKindRows(kind) {
  const k = String(kind ?? '').trim()
  if (!k) return []
  if (invKindRows.value[k]) return invKindRows.value[k]
  if (kindPending.has(k)) return kindPending.get(k)
  const p = (async () => {
    try {
      // ⚠ 走 `/px/invOptions` 而不是 `/px/queryFormDataList(panelCode='INV')`：
      //   后者按 **INV（商品档案）面板自己的权限**校验，而「文件负责人」「研发审核」这类研发角色
      //   对 INV 没有任何授权 ⇒ 403 ⇒ 下拉全空（2026-10-30 用户报障：刘磊这两个计算器都不能引用物料，
      //   管理员正常）。专用端点按**本面板**（RD_X_SINTER）的查看权校验，语义 = 能看这张单就能选物料。
      const res = await request.get('/px/invOptions', {
        params: { panelCode: 'RD_X_SINTER', kind: k },
      })
      const rows = invRowsOf(res?.data).filter((r) => String(r?.['所属类别'] ?? '').trim() === k)
      invKindRows.value = { ...invKindRows.value, [k]: rows }
      return rows
    } catch {
      // 无权限/接口异常 ⇒ 该行下拉为空但**不影响计算**（物料编号是录入便利，不是计算输入）
      return []
    } finally { kindPending.delete(k) }
  })()
  kindPending.set(k, p)
  return p
}

/** 该行的下拉候选：按料位合并多个类别（粉料 = 炭粉 + 功能料-粉末）。
 *  去重/排序在 core/xsinter/materialOptions.js（纯函数，有单测）；**不封顶**，
 *  翻页在下面 shownOptions/pagerOf（core/ui/selectPage.js）。 */
async function loadRowOptions(row) {
  if (!rowHasKindFilter(row.kind)) return
  if (row.optionsLoaded) return          // 加载过（哪怕是空类别）就不重复拉
  row.loading = true
  try {
    const all = []
    for (const k of kindsOfXsinterRow(row.kind)) all.push(...(await ensureKindRows(k)))
    row.all = xsinterMaterialOptions(all)
    row.optionsLoaded = true
  } finally {
    row.loading = false
  }
}

/**
 * 本行候选经过**当前输入关键字**过滤后的全量。
 *
 * 为什么自己过滤（`filter-method`）而不是靠 el-select 内置的 filterable：
 *   内置过滤只看得见**已渲染**的 option。一旦分页，第 2 页的候选根本没渲染，
 *   用户打名字搜第 2 页上的物料就会"搜不到"—— 正是要修的那个毛病。
 *   所以过滤必须在**全量**上做，再把结果切页渲染。
 * 口径与内置一致：label（编号 + 名称）里包含关键字即命中，大小写无关。
 */
function filteredOptions(row) {
  const q = String(row.query || '').trim().toLowerCase()
  const all = row.all || []
  return q ? all.filter((o) => o.label.toLowerCase().includes(q)) : all
}

/** 当前页的候选（过滤 → 切页；页码越界由 slicePage 夹取，不会给空页） */
function shownOptions(row) {
  return slicePage(filteredOptions(row), row.page).items
}

/** 页脚需要的页码/区间信息（同一份计算，模板里只取一次结果） */
function pagerOf(row) {
  return slicePage(filteredOptions(row), row.page)
}

/** 用户改了关键字 ⇒ 回到第 1 页（否则停在第 3 页搜出 1 条时会被夹到第 1 页，看着像没反应） */
function onFilter(row, q) {
  row.query = String(q ?? '')
  row.page = 1
}

function gotoPage(row, p) {
  row.page = Number(p) || 1
}

/**
 * 打开弹窗就**预先把这几个类别拉一次**（料位前缀只有 粉料 / 胶粉 / 颗粒料 三组）。
 * 原来只在 `@focus` 时才拉 ⇒ 第一次点开物料编号下拉是空的、直接打字也没有候选，
 * 非要等一次往返才出现（2026-10-30 用户口径「这两个的物料的筛选效果要优化好」）。
 * 失败不拦：ensureKindRows 自己吞异常，下拉退回"可手填"。
 */
function prefetchRowOptions() {
  const kinds = new Set()
  for (const row of lines.value) for (const k of kindsOfXsinterRow(row.kind)) kinds.add(k)
  for (const k of kinds) ensureKindRows(k).catch(() => {})
}

/** 选中/手打编号 → 带出名称。
 *  ⚠ 2026-10-30 用户口径：「更换重新选编号之后需要清空后面文本内容重新填充」——
 *    原实现"名称已填就不覆盖"会让**上一袋料的名字**留在这一行（实测编号=黑卡戴银炭粉、
 *    名称却还是英克瑞斯碳洗200-500目），编号与名称对不上比空着更糟。
 *    现在编号一变就**整格重填**：先清空，再从候选/档案取新名称；取不到就留空（名称可手填）。 */
async function onPickMaterial(row) {
  const code = String(row.code ?? '').trim()
  if (!code) { row.name = ''; return }
  const hit = (row.all || []).find((o) => o.value === code)
  if (hit) { row.name = hit.name || ''; return }
  // allow-create 手打的编号不在候选里 ⇒ 先清空再回档案查一次
  row.name = ''
  try {
    const res = await request.get('/px/invOptions', {
      params: { panelCode: 'RD_X_SINTER', keyword: code },
    })
    const one = invRowsOf(res?.data).find((r) => String(r?.['存货编码'] ?? '').trim() === code)
    if (one) row.name = String(one['存货名称'] ?? '').trim()
  } catch { /* 档案查不到就留空，名称可手填，不阻断计算 */ }
}

/** 填入单据：头 12 格 + 配方表 10 行 */
function apply() {
  if (probs.value.length) return
  const c = calc.value
  const head = {
    [HEAD_MAP.rodOuter]: form.rodOuter,
    [HEAD_MAP.rodInner]: form.rodInner,
    [HEAD_MAP.dieOutlet]: form.dieOutlet,
    [HEAD_MAP.rodDiameter]: form.rodDiameter,
    [HEAD_MAP.granuleFactor]: form.granuleFactor,
    [HEAD_MAP.lengthFix]: form.lengthFix,
    [HEAD_MAP.densLow]: form.densLow,
    [HEAD_MAP.densHigh]: form.densHigh,
    // 切炭/冷却长度：1 位小数（Excel 原表就是 179.5 / 180.5）
    '切炭长度下限mm': fmt(c.cut.low, 'len2'),
    '切炭长度中间值mm': fmt(c.cut.mid, 'len2'),
    '切炭长度上限mm': fmt(c.cut.high, 'len2'),
    '冷却长度下限mm': fmt(c.cool.low, 'len2'),
    '冷却长度中间值mm': fmt(c.cool.mid, 'len2'),
    '冷却长度上限mm': fmt(c.cool.high, 'len2'),
    // 炭棒重量：2 位小数（原来是 109.414949 这种 6 位，用户截图标了「小数位错误」）
    '炭棒重量下限g': fmt(c.weight.low, 'weight'),
    '炭棒重量中间值g': fmt(c.weight.mid, 'weight'),
    '炭棒重量上限g': fmt(c.weight.high, 'weight'),
    '密度要求下限': fmt(c.density.low, 'density'),
    '密度要求中间值': fmt(c.density.mid, 'density'),
    '密度要求上限': fmt(c.density.high, 'density'),
  }
  // 2026-11-18 用户口径（X烧结截图）：「写了在配方计算回填的时候没有数据的行自己去掉，怎么现在还有显示的」
  //   ⇒ 回填只写**有物料**的行（物料编号或物料名称任一非空），其余（默认 10 行里的空行）不进单据。
  //   注意两点：
  //   ① 过滤前先带**原始下标** idx 去查 c.rows[idx]（计算结果是按行下标对齐的），过滤后再重排序号；
  //   ② `blankRows:10` 的默认空行是"新建空表时铺一次"（本表区为空才铺），
  //      回填写入 N 行后表区非空 ⇒ 不会再把 10 行空行铺回来。
  const detail = lines.value
    .map((r, idx) => ({ r, idx }))
    .filter(({ r }) => String(r.code || '').trim() !== '' || String(r.name || '').trim() !== '')
    .map(({ r, idx }, i) => {
    const gram = isGramRow(r.kind)
    const design = c.rows[idx]?.design
    const actual = c.rows[idx]?.actual
    return {
      序号: String(i + 1),
      物料种类: r.kind,
      物料编号: r.code || '',
      物料名称: r.name || '',
      // 落**百分数**而不是比例：纸面「添加比例%」那列直接印数字（45 而不是 0.45），
      // 重新打开计算器读回来也还是同一个值（'45' → 0.45 的容错在 designUnits）。
      设计添加量: fmt(gram ? design : percentOf(design), 'ratio'),
      // 添加比例恒存百分数：颗粒料现在也有实际比例（克数 ÷ 总重），旧口径存的是 9 克本身
      添加比例: fmt(percentOf(actual), 'ratio'),
      '单支含量g': fmt(c.rows[idx]?.perPiece, 'piece'),
    }
  })
  emit('applied', { head, detail })
  emit('update:modelValue', false)
}
</script>

<style scoped>
.xc-heading { display: flex; gap: 12px; align-items: center; }
.xc-sec {
  font-size: 13px; font-weight: 600; color: #303133;
  margin: 14px 0 6px;
}
.xc-sec:first-child { margin-top: 0; }
.xc-grid :deep(.el-table__cell) { padding: 3px 0; }
.xc-grid-gap { margin-top: 6px; }
.xc-lab { font-weight: 600; color: #606266; font-size: 12px; }
.xc-kind { color: #303133; font-size: 12px; }
/* 物料下拉的一行：编号左对齐等宽当"锚"，名称退成次要色 —— 一列扫下去是编号对齐，而不是一坨长句。
   scoped 样式对 el-option 的插槽内容照样生效（元素是这个组件渲染的，作用域属性跟着 vnode 走）。 */
.xc-opt { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.xc-opt-code { flex: none; font-variant-numeric: tabular-nums; }
.xc-opt-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #a3a9b3; }
.xc-out { font-variant-numeric: tabular-nums; color: #303133; font-size: 12px; }
.xc-unit { color: #909399; font-size: 12px; }
.xc-strong { font-weight: 700; color: #0d5bd3; }
.xc-lines :deep(.el-table__cell) { padding: 2px 0; }
.xc-warn { margin-top: 10px; }
</style>
