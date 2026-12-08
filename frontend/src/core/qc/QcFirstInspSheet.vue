<template>
  <!-- ═══════════════════════════════════════════════════════════════════
       首件检验单(QC_FIRST_INSP)—— 纸张式记录表 · **样品 × 测试项目矩阵**

       版式一比一照《炭棒成型车间首件检验记录表》(用户 2026-10-15 给的图片):
         报告头   : 表单管理人 / 密级 / 使用范围(右上三格,头字段)
         大标题   : 炭棒成型车间首件检验记录表
         抬头行   : 产品编号 | 产品型号 | 生产日期 | 组别(单据级,四对)
         两级表头 : 第一级 = 分组(表观及脱粉 / 尺寸及重量 / 强度 / 浊度及压降)
                    第二级 = 测试项目(炭棒表观状态 / 炭棒外径mm / … )
                    左上角斜线格 = 「测试项目 ╲ 样品序号」
         标准行   : 每个测试项目该填的标准(来自《成型工艺清单》RD_MOLD_PROC)
                    **表观/脱粉两列纸面是灰底 `#D9D9D9` + `/`(只读、不填)**,其余列照旧可改
         数据区   : 1#..8# 八个样品行,**按纸面黄格逐格定可填范围**(第十一轮 2026-11-15 口径,
                    唯一真源 docs/design/首件检验单-可填范围.md):表观/脱粉 1#/2#、
                    外径/内径/长度/重量 3#/4#、跌落+挤压强度 5#/6#、压降/浊度 7#/8#;
                    可填格铺黄 `#FFF3CA`,其余格打「/」= 本格无需填写
                    (10 列 × 8 行 = 可填 20 格 / 打 `/` 60 格,判据 = firstInspCols.sampleRowsOf)
         相关要求 : 受控表单原文十条(2026-11-19 用户口径「按图2 十条替换旧六条」;
                    第 8 条 = 严重粘模/脱粉停产、第 10 条 = C-95)
         表尾     : 检验结果 | 检验人 | 审核人(2026-10-18 补审核人;
                    2026-11-19 去掉「批准」—— 本单 2026-11-09 起就是**单级审批**:
                    提交审批 → 审批通过 → 已审核,没有二级)⚠ 别再把批准加回来

       ⚠ 用户口径(2026-10-15 第二轮):「测试项目需要可新增,也就是新增列即可」
         ⇒ 每个测试项目 = **一列**(列模型纯函数在 core/qc/firstInspCols.js,有单测);
           加列 = 写 1 行「标准」+ 8 行「样品」的长表行,表结构一分不动。
           列头可改名/删列/改分组/改标准;减列会先确认(填过数据的列提示会一起清掉)。

       ⚠ 表观及脱粉那两列**不是数字格**(图片里是"无粘模/轻微粘模/严重粘模"这种勾选),
         这里按可勾的选项渲染;其余列是文本录入格(图片里那些 "/" 是"本格无需填写"的占位)。
       ═══════════════════════════════════════════════════════════════════ -->
  <div class="fi-sheet" :class="{ 'is-editing': editable }">
    <!-- 相关要求(纸面底部那十条)里**必须让人看见**的两条,做成纸张顶部提醒条 —— 只读态也显示,
         打印/导出一样带出来(它们本身就是要贴在单上的处置要求):
           · 第 10 条 C-95 客户相关产品:脱模后立马进行首件检验(判据 = 表头「客户代码」,出单时从工单带入);
           · 第 8 条 表观严重粘模/明显脱粉:马上停止生产 + 已生产的产品暂时隔离标示(红色)。 -->
    <div v-if="c95Notice || stopLineNotice" class="fi-alerts">
      <div v-if="c95Notice" class="fi-alert is-warn">
        ⚠ {{ tt('C-95客户相关产品脱模后立马进行首件检验。') }}
      </div>
      <div v-if="stopLineNotice" class="fi-alert is-danger">
        ⚠ {{ tt('炭棒表观出现严重粘模或明显脱粉情况，需马上停止生产，已生产的产品暂时隔离标示（红色）。') }}
      </div>
    </div>
    <!-- 顶栏 = 右上信息三格 + 大标题(同一块,标题在这块空白里居中)
         ① 报告头右上信息三格(表单管理人/密级/使用范围)
         ⚠ 2026-10-16 用户口径(截图红框)「当前上面这一部分均不能填写需要实现变为可填写的实现」:
           原实现是纯文本 `<span>{{ head[...] }}</span>`,而这 4 个抬头字段当时**库里根本没有**
           (既非头表列、也无 yj_field 登记)⇒ 永远空白且无处可填。现已在 migrate-first-insp.sql
           第 J 段补上列 + yj_field 登记,这里按可填格子渲染(草稿态可填、只读态显示文本)。
         ⚠ 2026-10-16 第二轮用户口径(截图红框)「让当前的红框内容居于空白位置中央」:
           原实现里标题是紧跟信息三格之后的普通块 ⇒ 顶部空一大片、标题贴着「产品编号」那一行。
           现:标题**绝对居中于整块顶栏**(横向 = 整张纸正中,与纸质表单一致;纵向 = 顶栏空白正中)。 -->
    <div class="fi-header">
      <div class="fi-topbar">
        <table class="fi-info"><tbody>
          <tr v-for="f in INFO_FIELDS" :key="f.key">
            <th>{{ tt(f.label) }}</th>
            <td>
              <el-select
                v-if="editable && !isLocked(f.key) && f.options"
                v-model="head[f.key]"
                size="small"
                clearable
                class="fi-cell"
                :placeholder="tt('请选择')"
                @change="emit('dirty')"
              >
                <el-option v-for="o in f.options" :key="o" :label="tt(o)" :value="o" />
              </el-select>
              <el-input
                v-else-if="editable && !isLocked(f.key)"
                v-model="head[f.key]"
                size="small"
                class="fi-cell"
                maxlength="50"
                @input="emit('dirty')"
              />
              <span v-else>{{ head[f.key] || '' }}</span>
            </td>
          </tr>
        </tbody></table>
      </div>

      <!-- ② 大标题(不参与右栏排布;纵横向都以顶栏为参照居中) -->
      <div class="fi-title">{{ tt('炭棒成型车间首件检验记录表') }}</div>
    </div>

    <!-- ③ 抬头四对:全部可填(产品编号/产品型号 支持参照或手填;生产日期用日期选择;组别取生产线)
         ⚠ 生产日期那一格给**固定宽 240px**(用户口径 2026-10-16 第五轮「增长当前生产日期框体长度
           让当前控件不会超出距离」):日期控件自带 220px 默认宽,格子按 `table-layout:fixed` 平摊时
           只有 ~150px ⇒ 控件会顶出格线、压到「组别」上。其余各列照旧平摊。
         ⚠ 2026-10-29 用户口径(截图红框)「当前首件检验单中的内容超出当前行无法实现自动换行」:
           抬头(产品型号)的值是 `32*12*112.2序号:Z045物料编码:T123` 这种长串,格宽只有 ~150px;
           原实现是**单行 el-input**(文本横向滚,格线一裁就只见半截),故值格一律改
           **textarea + autosize** ⇒ 文本在本格内换行、行高随之长高,整行内容都看得见;
           只读态(span)同样按词换行,见样式 `.fi-head td > span`。 -->
    <table class="fi-head"><tbody><tr>
      <template v-for="f in HEAD_FIELDS" :key="f.key">
        <th>{{ tt(f.label) }}</th>
        <td :style="f.date ? { width: '240px' } : null">
          <el-date-picker
            v-if="editable && !isLocked(f.key) && f.date"
            v-model="head[f.key]"
            type="date"
            size="small"
            value-format="YYYY-MM-DD"
            class="fi-cell"
            :placeholder="tt('选择日期')"
            @change="emit('dirty')"
          />
          <el-input
            v-else-if="editable && !isLocked(f.key)"
            v-model="head[f.key]"
            type="textarea"
            :autosize="{ minRows: 1, maxRows: 4 }"
            size="small"
            class="fi-cell"
            maxlength="200"
            @input="emit('dirty')"
          />
          <span v-else>{{ headText(f) }}</span>
        </td>
      </template>
    </tr></tbody></table>

    <!-- ④ 两级表头 + 标准行 + 1#..8# 数据区
         ⚠ 2026-10-16 第五轮(用户口径「修复当前红框会因为过多列而挤压的问题,当前实现可以拉滚动条移动」):
           列多(自由新增测试项目)时**不再把每列压扁**,而是给表格一个最小宽度、外面套一层横向滚动容器
           ⇒ 列宽保住 120px,不够就拉滚动条(打印时不裁切,见 .fi-grid-scroll 的 @media print)。 -->
    <div class="fi-grid-scroll">
    <table class="fi-grid" :style="{ minWidth: gridMinWidth }">
      <colgroup>
        <col style="width: 96px" />
        <col v-for="c in columns" :key="c.key" />
        <col v-if="editable" style="width: 40px" />
      </colgroup>
      <thead>
        <tr>
          <!-- 左上角斜线格:测试项目 ╲ 样品序号 -->
          <th rowspan="2" class="corner">
            <span class="corner-a">{{ tt('测试项目') }}</span>
            <span class="corner-b">{{ tt('样品序号') }}</span>
          </th>
          <th v-for="g in groups" :key="'g-' + g" :colspan="groupCols(g).length" class="group">{{ tt(g) }}</th>
          <th v-if="editable" rowspan="2" class="col-op no-print">
            <span class="fi-addcol" :title="tt('新增一个测试项目（即新增一列）')" @click="addTestItem()">＋</span>
          </th>
        </tr>
        <tr>
          <template v-for="g in groups" :key="'h-' + g">
            <th v-for="c in groupCols(g)" :key="c.key" class="col-head">
              <!-- 列名的**文字**版本:只读态直接用它;可编辑态屏上让位给下面的改名输入框,
                   但**打印时显形** —— el-input 是单行控件,列一窄文字就被裁成「炭棒表」这种残词 -->
              <span class="fi-colhead-text">{{ columnHeadText(c) }}</span>
              <template v-if="editable">
                <el-input
                  :model-value="c.label"
                  size="small"
                  class="fi-colname"
                  :title="tt('点这里改测试项目名')"
                  @update:model-value="v => renameColumn(c, v)"
                />
                <!-- 分组可选(图片上四个分组是固定的;新增的列默认落最后一组,要挪就点这里) -->
                <el-select
                  :model-value="c.group"
                  size="small"
                  class="fi-colgroup"
                  :title="tt('这一列归到哪个分组')"
                  @update:model-value="v => setColumnGroup(c, v)"
                >
                  <el-option v-for="g2 in GROUP_ORDER" :key="g2" :label="tt(g2)" :value="g2" />
                </el-select>
                <span class="fi-coldel no-print" :title="tt('删除本列')" @click="removeCol(c)">×</span>
              </template>
            </th>
          </template>
        </tr>
      </thead>
      <tbody>
        <!-- 标准行:来自《成型工艺清单》;可改(工艺清单没维护时品质自己补)
             ⚠ 第十轮 2026-11-14(纸面口径):**表观/脱粉两列的标准格纸面是灰底 `#D9D9D9` + `/`、不填**
               ⇒ 这两格只读(`std-check` 判据 = isCheckColumn,与可填范围同源),其余列照旧可改。
               老单据里这两格万一有值(历史数据),只读态照原样显示、不吞数据。
             ⚠ 拖动下标(用户口径 2026-10-17「这个拖动下标应该跟着当前的这个表格框的右下角走」):
               原生 textarea 的抓手贴在**文本域**右下角,而同行里别的格内容更高时,文本域只占格子上半截
               ⇒ 抓手悬在半空(实测底差最大 64px,截图红框就是这个)。改为:关掉原生抓手(resize:none),
               在**每个格子的右下角**自绘一个 `.fi-rowgrip`,锚在 td 上 ⇒ 永远跟着本格右下角走;
               往下拖 = 本行加高(stdRowH,px),文本域 min-height 同步跟上(写字区一起变大)。
               表格里百分比高度解析不了(实测 height:100% 在 td 里一律算成 auto),所以只用 px。 -->
        <tr class="standard-row" :class="{ 'has-std-h': !!stdRowH && editable }" :style="stdRowStyle">
          <th class="rowlabel">{{ tt('标准') }}</th>
          <td v-for="c in columns" :key="c.key" :class="{ 'std-check': isCheckColumn(c) }">
            <!-- 表观/脱粉:纸面灰底 `/`、不填(只读;有历史值就照原样显示) -->
            <span v-if="isCheckColumn(c)" class="fi-stdtext">{{ c.standard || '/' }}</span>
            <el-input
              v-else-if="editable"
              :model-value="c.standard"
              size="small"
              type="textarea"
              :autosize="{ minRows: 1, maxRows: 6 }"
              class="fi-cell"
              @update:model-value="v => setStandard(c, v)"
            />
            <span v-else class="fi-stdtext">{{ c.standard || '/' }}</span>
            <span
              v-if="editable && !isCheckColumn(c)"
              class="fi-rowgrip no-print"
              :title="tt('拖动调整「标准」行的行高')"
              @mousedown.prevent="startRowResize"
            ></span>
          </td>
          <td v-if="editable" class="col-op no-print"></td>
        </tr>
        <!-- 数据区:1#..8#(⚠ 可填范围 = 纸面黄格,判据 firstInspCols.sampleRowsOf:表观/脱粉 1#/2#、
               外径/内径/长度/重量 3#/4#、跌落+挤压强度 5#/6#、压降/浊度 7#/8#;
               认不出列名的新增列按分组兜底。可填格铺黄 `#FFF3CA`,其余格只读打「/」;
               老单据里那些不可填的格若已填过值,照原样显示,不吞数据) -->
        <tr v-for="sample in samples" :key="sample" class="sample-row">
          <th class="rowlabel">{{ sample }}#</th>
          <td v-for="c in columns" :key="c.key" :class="[{ 'is-check': isCheckColumn(c) }, zoneClass(sample, c)]">
            <!-- 表观及脱粉:勾选式(无粘模/轻微粘模/严重粘模 …),纸面只给 1#/2#。 -->
            <template v-if="isCheckColumn(c)">
              <div v-if="editable && fillable(sample, c)" class="fi-checks">
                <span v-for="o in checkOptions(c)" :key="o" class="fi-check">
                  <span
                    class="fi-box"
                    :class="{ on: isChecked(sample, c, o) }"
                    @click="toggleCheck(sample, c, o)"
                  >{{ isChecked(sample, c, o) ? '☑' : '□' }}</span>
                  <span
                    class="fi-check-txt"
                    :class="{ 'is-stop': stopOption(o) && isChecked(sample, c, o) }"
                    @click="toggleCheck(sample, c, o)"
                  >{{ tt(o) }}</span>
                </span>
              </div>
              <span v-else class="fi-checktext" :title="fillable(sample, c) ? '' : sampleHint(c)">
                {{ cellText(sample, c) || '/' }}
              </span>
            </template>
            <!-- 其余列:文本录入格(本列那两支样品);不属于本列的格只读打「/」 -->
            <template v-else>
              <el-input
                v-if="editable && fillable(sample, c)"
                :model-value="cellText(sample, c)"
                size="small"
                class="fi-cell"
                :title="tt(READING_HINT)"
                @update:model-value="v => setMeasured(sample, c, v)"
              />
              <span v-else :title="fillable(sample, c) ? '' : sampleHint(c)">
                {{ cellText(sample, c) || '/' }}
              </span>
            </template>
          </td>
          <td v-if="editable" class="col-op no-print"></td>
        </tr>
        <!-- 一列都没有:提示怎么开始 -->
        <tr v-if="!columns.length">
          <td :colspan="1 + (editable ? 1 : 0)" class="fi-empty">
            {{ editable
              ? tt('暂无测试项目，点表头右上角「＋」新增一列；也可以用工具栏「取成型工艺清单」按产品带入')
              : tt('暂无测试项目') }}
          </td>
        </tr>
      </tbody>
    </table>
    </div>

    <!-- ⑤ 相关要求(受控表单原文十条;模板与服务端报表、Excel 导出**共用** REQUIREMENTS 这一份,
         别三处各写一遍。红字按**片段**标:第 10 条整行红、第 8 条只有后半句红) -->
    <div class="fi-requirements">
      <b>{{ tt('相关要求') }}：</b>
      <ol>
        <li v-for="(segs, i) in REQUIREMENTS" :key="i">
          <span v-for="(seg, j) in segs" :key="j" :class="{ 'is-red': seg.red }">{{ tt(seg.t) }}</span>
        </li>
      </ol>
    </div>

    <!-- ⑥ 表尾:检验结果 | 检验人 | 审核人(三段)
         ⚠ 2026-10-18 补「审核人」(用户口径「为当前的首件检验单增加审核功能,审核功能实现参照当前的
           制程检验单」):制程那张纸的表尾是「检验人 | 审核人」(QcProcInspSheet.vue),首件同口径。
           取值 = head['审核人'],**不是本表物理列** —— 后端 QueryService 按「非两级审批面板」把
           yj_doc_status.shr/shsj 覆盖到虚拟字段 审核人/审核时间。
         ⚠ 2026-11-19 去掉「批准」(用户口径「没有二级审核,只需要审核人就行,去掉批准人」):
           本单 2026-11-09 起已是**单级审批**(提交审批 → 审批通过 → 已审核,与来料检验单同形),
           纸面 2026-11-06 补的那第四格「批准」再也无人落值 —— 留着只会印出空格。
           保存时 ButtonService 会把审核/审批这几个键从 body 摘掉,不会误写列。 -->
    <table class="fi-foot"><tbody><tr>
      <th>{{ tt('检验结果') }}</th>
      <td>
        <el-input v-if="editable" v-model="head['总结论']" size="small" class="fi-cell" @input="emit('dirty')" />
        <span v-else>{{ head['总结论'] || '' }}</span>
      </td>
      <th>{{ tt('检验人') }}</th>
      <td>{{ head['检验员'] || '' }}</td>
      <th>{{ tt('审核人') }}</th>
      <td>{{ head['审核人'] || '' }}</td>
    </tr></tbody></table>
  </div>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import {
  columnsOf, groupsOf, addColumn, removeColumn, updateColumn,
  columnHasContent, ensureItems, ROW_STANDARD, ROW_SAMPLE, GROUP_ORDER,
  seedDefaultColumns, isFillableCell, columnHeadText, isCheckColumn, sampleRowsOf,
} from './firstInspCols.js'
import { buildFirstInspExport } from './firstInspExport.js'

const props = defineProps({
  head: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  editable: { type: Boolean, default: false },
})
const emit = defineEmits(['dirty'])

/** 本地版本号:明细数组/行可能被面板 markRaw 处理(非响应式),push/splice 后不会触发重渲染 */
const bump = ref(0)

const items = computed(() => {
  bump.value // ← 建立依赖:变更后强制重算并触发重渲染
  const d = props.head?.detail
  return d && Array.isArray(d.items) ? d.items : []
})

/**
 * 新建草稿的**兜底铺列**:图片上的 10 个测试项目一打开就在(用户口径「把这些先填充进去就可以了,
 * 不需要空着什么都没有」)。只在"可编辑 + 明细一行都没有"时动手,铺完标脏让用户保存。
 * ⚠ 后端报工自动出单/点「取成型工艺清单」时**已经**按工艺清单铺过(那时能带出标准),这里是
 *   "还没选产品 / 产品还没有工艺清单"那一刻的兜底 —— 已有列就一行不动(seedDefaultColumns 幂等)。
 */
watch(
  () => [props.editable, props.head?.['单据编号'], items.value.length],
  () => {
    if (!props.editable || items.value.length) return
    const n = seedDefaultColumns(props.head)
    if (n) { bump.value++; emit('dirty') }
  },
  { immediate: true },
)
const columns = computed(() => {
  bump.value
  // ⚠ 必须**按分组排好**再渲染:表头第一级是分组(colspan = 本组列数),表体一格一列。
  //   若表体按"录入先后"平铺、表头按"分组先后"归并,两行的列就对不上 —— 截图实测抓到的就是这个:
  //   第二列的分组名没处长(并在第一组里)、表体的格子整体右移一格。
  //   ⇒ 列序 = groupsOf 的组序 × 组内列序,表头与表体共用这一个数组。
  const cols = columnsOf(items.value)
  return groupsOf(cols).flatMap((g) => cols.filter((c) => c.group === g))
})
const groups = computed(() => groupsOf(columns.value))
const groupCols = (g) => columns.value.filter((c) => c.group === g)
const samples = [1, 2, 3, 4, 5, 6, 7, 8]
/**
 * 可填范围(**第十一轮 2026-11-15 纸面口径**;唯一真源 docs/design/首件检验单-可填范围.md):
 * 用户口径「**没有黄色的格子就打上斜杠、不可填写**,对应的表格改成黄色」⇒ 纸面黄格才要填,
 * 其余格打 `/`。四对样品行**按列名认**(不是按分组一刀切):
 *   · 表观状态 / 脱粉情况(勾选式)          → 1#、2#
 *   · 外径 / 内径 / 长度 / 重量              → 3#、4#
 *   · 跌落 / 挤压强度(抗压强度)            → 5#、6#(2026-11-15 用户口径:挤压与跌落同一对)
 *   · 压降 / 浊度NTU                        → 7#、8#
 *   · 认不出列名的新增列                    → 按分组兜底(未知分组 7#/8#)
 * 判据在 core/qc/firstInspCols.js 的 sampleRowsOf(单测钉死 10 列 × 8 行矩阵:可填 20 格 / `/` 60 格)。
 */
function fillable(sample, c) {
  return isFillableCell(sample, c)
}

/**
 * 不可填格的 title:说清**本列自己**该填哪两支样品(否则用户只看到一片「/」,不知道去哪填)。
 * 文案复用既有词条「按相关要求：本组测试只记录 2 支样品（{a}）」—— 逐列换成该列的那两行。
 */
function sampleHint(c) {
  return tt('按相关要求：本组测试只记录 2 支样品（{a}）')
    .replace('{a}', sampleRowsOf(c).map((n) => `${n}#`).join('、'))
}

/**
 * 纸面「可填区」底色 —— 用户口径(2026-11-14):「**对应的表格改成黄色**」。
 * 纸面上黄格 `#FFF3CA` 就是"这格要填"的标记 ⇒ **所有可填格都铺黄**(不再只给勾选列);
 * 不可填格保持白底 + `/`。只读态/打印件一样带(纸面本来就有,打印走 print-color-adjust: exact)。
 * 色值取自用户给的原图(量色:#FFF3CA)。
 */
function zoneClass(sample, c) {
  return fillable(sample, c) ? 'gz-y' : ''
}

/**
 * 相关要求第 7 条:「所有测试均按照检测设备的实际读数进行记录数据。」
 * ⇒ **录入值照设备读数原样落库,不做任何取整/换算**(2026-11-19 用户口径:
 *   旧六条里「内外径/长度/重量保留小数点后1位」那条已随原文替换删除 ⇒ 原先「失焦按 0.1 取整
 *   并弹提示」的规则一并去掉,否则会与新第 7 条「按实际读数记录」打架)。
 *   录入格只给一句提示,不再按列名分规则。
 */
const READING_HINT = '按检测设备的实际读数记录'

/**
 * 相关要求第 8 条:「炭棒表观出现严重粘模或明显脱粉情况，需马上停止生产，已生产的产品暂时隔离标示（红色）」
 * ⇒ 这两个勾选项一旦记录:勾的当下弹一次红色警示,纸张顶部**常驻红色横幅**(只读态/打印件一样带),
 *   选项文字标红(见 .fi-check-txt.is-stop)。刻意**不代填**「检验结果」—— 结论由品质据实填。
 */
const STOP_OPTIONS = ['严重粘模（脱皮）', '严重脱粉']
const stopOption = (o) => STOP_OPTIONS.includes(o)
const stopLineNotice = computed(() => {
  bump.value
  // ⚠ 直接扫明细行,别用 isChecked()(它经 rowOf 会**顺手补行** —— computed 里改数据是隐患)
  return (props.head?.detail?.items || []).some((r) => String(r?.['实测数值'] ?? '')
    .split(/[、,，;；]/).map((x) => x.trim()).some((x) => STOP_OPTIONS.includes(x)))
})

/**
 * 相关要求第 10 条:「C-95客户相关产品脱模后立马进行首件检验，压降测试数据需要在3个小时内出结果，
 *   合格后方可进行生产作业。」
 * C-95 是**客户代码**(dm_kh.dm;出单时从工单行带入 head['客户代码'],见 QcInspAutoService);
 * 老单据 / 手工建的单只有客户名称或产品编码时,退而在这几个字段里找 "C-95"/"C95"(词边界,别误命中 ABC95)。
 */
const C95_KEYS = ['客户代码', '客户名称', '产品编码', '产品名称', '规格型号']
const c95Notice = computed(() => C95_KEYS
  .some((k) => /(^|[^A-Za-z0-9])C-?95([^0-9]|$)/i.test(String(props.head?.[k] || ''))))

/**
 * 数据区表格的**最小宽度**(列多时不挤压,超出就横向拉滚动条)。
 * 用户口径(2026-10-16 第五轮):「修复当前红框会因为过多列而挤压的问题,当前实现可以拉滚动条移动」
 * ⇒ 行标签 96 + 每个测试项目列 120 + (可编辑时的)操作列 40;表格 `width:100%` 照旧 ——
 *   容器够宽就铺满、不够宽就按这个最小宽出滚动条(`table-layout:fixed` 下每列 ≈120px)。
 */
const COL_MIN_WIDTH = 120
const gridMinWidth = computed(() => {
  const cols = Math.max(1, columns.value.length)
  return `${96 + cols * COL_MIN_WIDTH + (props.editable ? 40 : 0)}px`
})

/**
 * 纸面《相关要求》十条 —— **模板、Excel 导出、服务端报表(qc_first_insp.jrxml)共用这一份文案**
 * (别三处各写一遍,否则改文案必漏一处)。
 *
 * 每条 = **片段数组** `{ t: 文案, red?: true }`:红字是**片段级**的(同一行可以前半句黑、后半句红),
 * 渲染时逐片过 tt(),导出时逐片拼接。
 *
 * ⚠ 2026-11-19 用户口径(截图红字「描述文字未修改」):「按图2 十条替换旧六条」——
 *   旧六条是照着早期截图誊的,与受控表单原文不一致(用户逐字核对过新十条)。
 *   纸面事实文案,不入 tt() 的源串;渲染与导出时逐片过 tt()。
 *
 * ⚠ 2026-11-20 红字口径(用户逐条点明):
 *   · 第 10 条(C-95)**整行红**;
 *   · 第 8 条**只有后半句**「需马上停止生产，已生产的产品暂时隔离标示（红色）」红,前半句黑;
 *   · 「其余都为黑字」⇒ 第 9 条及 1～7 条全黑。
 *   服务端报表同口径:`qc_first_insp.jrxml` 的第 8 条用 `markup="styled"` 包 `<font color="#FF0000">`,
 *   第 10 条用 `reqRed` 样式 —— 改红字必改两处。
 *
 * ⚠ Excel 导出**带不出红字**:xlsx 社区版会丢掉单元格样式(见 firstInspExport.js 头注),
 *   导出纸上仍是黑字 —— 要红字请用「打印」或「导出报表(PDF)」。
 */
const REQUIREMENTS = [
  [{ t: '首件在脱模时取前2架模具内炭棒8支测试数据，并进行判定。' }],
  [{ t: '测试判定标准依据工艺管控清单。' }],
  [{ t: '表观及脱粉8支全检，记录2支数据。' }],
  [{ t: '尺寸及重量8支全检，取炭棒最长和最短的记录数据。' }],
  [{ t: '跌落强度测试2支，抗压强度工序单有要求才测，没有要求则只测跌落强度。' }],
  [{ t: '压降测试：依照工艺管控清单，明确测试方法并要求测试压降的才进行测试。' }],
  [{ t: '所有测试均按照检测设备的实际读数进行记录数据。' }],
  [
    { t: '炭棒表观出现严重粘模或明显脱粉情况，' },
    { t: '需马上停止生产，已生产的产品暂时隔离标示（红色）', red: true },
  ],
  [{ t: '测试样品需保留至本班次生产完成。' }],
  [{ t: 'C-95客户相关产品脱模后立马进行首件检验，压降测试数据需要在3个小时内出结果，合格后方可进行生产作业。', red: true }],
]

/**
 * 导出 Excel(.xlsx)—— 导出的是**当前这张纸**(《炭棒成型车间首件检验记录表》),
 * 不是列表页那套"头字段键值 + 全明细"的数据导出。
 * 版式(标题/抬头/两层表头/标准行/1#..8# 矩阵/相关要求/表尾)由 core/qc/firstInspExport.js 给
 * (纯函数 + 单测),这里只做 xlsx 的 aoa_to_sheet + 列宽 + 合并 + writeFile(照 QcProcInspSheet 的写法)。
 * 入口:面板右侧「文档输出 → 导出」→「导出 Excel(.xlsx)」(PanelxList.exportSheetExcel 按面板码路由到本函数)。
 */
async function exportFirstInspExcel() {
  const XLSX = await import('xlsx')
  const head = props.head || {}
  const no = String(head['单据编号'] || head['编号'] || '')
  const name = tt('炭棒成型车间首件检验记录表')
  const { aoa, cols, merges } = buildFirstInspExport({
    title: name,
    subtitle: `惠州市银嘉环保科技有限公司　　${tt('单据编号')}：${no}　　${tt('单据状态')}：${tt(String(head['单据状态'] || ''))}`,
    headPairs: HEAD_FIELDS.map((f) => ({ label: tt(f.label), value: headText(f) })),
    columns: columns.value,
    items: items.value,
    requirements: REQUIREMENTS.map((segs) => segs.map((seg) => tt(seg.t)).join('')),
    foot: {
      resultLabel: tt('检验结果'), result: String(head['总结论'] || ''),
      byLabel: tt('检验人'), by: String(head['检验员'] || ''),
      // 审核人(2026-10-18):虚拟字段,后端取自 yj_doc_status.shr —— 与纸面/服务端报表表尾同口径
      // (2026-11-19 表尾去掉「批准」:单级审批没有二级,别再补 approverLabel/approver)
      auditorLabel: tt('审核人'), auditor: String(head['审核人'] || ''),
    },
  })
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  ws['!cols'] = cols
  ws['!merges'] = merges
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 28))
  XLSX.writeFile(wb, `${name}-${no || '导出'}.xlsx`)
}

/**
 * 纸张右上信息三格(图片上那三行)。数据键 = yj_field 的 col_name(与后端列同名)。
 * 密级/使用范围 给下拉候选(与成型工艺清单 RD_MOLD_PROC 同一套口径,见 migrate-first-insp.sql 第 J 段)。
 */
const INFO_FIELDS = [
  { key: '表单管理人', label: '表单管理人' },
  { key: '密级', label: '密级', options: ['保密', '内部', '公开'] },
  { key: '使用范围', label: '使用范围', options: ['炭棒成型车间', '工艺科/成型车间', '工程技术中心', '银嘉内部', '公司内'] },
]

/**
 * 抬头四对(图片上那一行)。**纸面标签 → 数据键**的映射:
 *   产品编号 → 产品编码(报工带出的产品编号就是它)
 *   产品型号 → 规格型号(报工带出的规格;没有再退回产品名称,纸面不空)
 *   生产日期 → 生产日期(第 J 段新加的独立字段;空则回落到检验日期/单据日期,见 headDates)
 *   组别     → 生产线(纸面「组别」= 产线/车间口径)
 */
const HEAD_FIELDS = [
  { key: '产品编码', label: '产品编号' },
  { key: '规格型号', label: '产品型号' },
  { key: '生产日期', label: '生产日期', date: true },
  { key: '生产线', label: '组别' },
]

/** 只读判定:该字段在 yj_field 里登记成不可编辑(未登记 ≠ 锁定,与其它纸张同口径)。
 *  ⚠ 2026-11-06:后端契约 —— yj_field.editable=0 在 dataSchema 里下发的是 **`readonly:true`**
 *    (PanelConfigService.fieldSpec:`if (!f.editable()) m.put("readonly", true)`),不是 editable:false;
 *    原实现只判 editable===false/0 ⇒ 恒 false(死代码)。现在同时认 readonly / editable 两种口径。 */
function isLocked(key) {
  const f = (props.fields || []).find((x) => (x.dataName || x.name || x.code) === key)
  return !!f && (f.readonly === true || f.editable === false || f.editable === 0)
}

/**
 * 只读态取值:生产日期这一格给**回落链** —— 老单据(第 J 段加字段之前生成的)没这个值,
 * 直接显示会空白(图片上这里是有日期的);按 生产日期 → 检验日期 → 单据日期 依次回落。
 * 可填态不用它(v-model 直绑真实字段,填什么存什么)。
 */
function headText(f) {
  const data = props.head || {}
  if (f.key === '生产日期') return data['生产日期'] || data['检验日期'] || data['单据日期'] || ''
  if (f.key === '规格型号') return data['规格型号'] || data['产品名称'] || ''
  return data[f.key] || ''
}

/** 这一列的「定义行」(标准行)与某样品的行 —— 行不存在时按需补出来(老单据/手填列) */
function rowOf(sample, col) {
  const want = sample === null ? ROW_STANDARD : ROW_SAMPLE
  const found = items.value.find((r) => String(r['行类型']) === want
    && String(r['检验列'] || r['检验项目'] || '') === col.key
    && (sample === null || String(r['样品序号']) === `${sample}#`))
  if (found) return found
  const arr = ensureItems(props.head)
  const next = {
    表区: '首件检验',
    行类型: want,
    样品序号: sample === null ? '标准' : `${sample}#`,
    检验列: col.key,
    检验项目: col.label,
    项目分组: col.group,
    标准: sample === null ? String(col.standard || '') : '',
    实测数值: '',
    结果判断: '',
    行号: arr.reduce((m, r) => Math.max(m, Number(r?.['行号']) || 0), 0) + 1,
    备注: '',
  }
  arr.push(next)
  return next
}

function cellText(sample, c) {
  return String(rowOf(sample, c)['实测数值'] ?? '')
}
function setMeasured(sample, c, v) {
  rowOf(sample, c)['实测数值'] = String(v ?? '')
  bump.value++
  emit('dirty')
}
function setStandard(c, v) {
  rowOf(null, c)['标准'] = String(v ?? '')
  bump.value++
  emit('dirty')
}

/**
 * 「标准」行的可调行高(拖动下标拖出来的,**纯版面偏好、不入库** —— 刷新即回到"按内容自适应")。
 *
 * 用户口径(2026-10-17):「这个拖动下标应该跟着当前的这个表格框的右下角走」——
 * 原实现用的是 textarea 原生抓手,它贴在**文本域**右下角;同行里别的格内容更高时,
 * 文本域只占格子上半截,抓手就悬在半空(实测底差最大 64px)。
 *
 * 修法:原生抓手关掉(`resize: none`),自绘 `.fi-rowgrip` 锚在**每个 td 的右下角**;
 * 拖动改这里的 stdRowH,行 `height` 与文本域 `min-height` 一起跟着走。
 * ⚠ 只用 px:表格里**百分比高度解析不了**(实测:`height:100%` 在 td 里一律算成 auto,
 *   给 tr 显式 px 高度也救不回来),所以撑满格子这件事只能靠算出来的 px。
 * ⚠ 行 `height` 在表格里是**最小值** —— 标准文字更高时仍是内容说了算(打印照样完整),
 *   往下拖只会在内容之上再留出空间。
 */
const stdRowH = ref(0)        // 0 = 不干预,按内容自适应(初始态与改前完全一致)
const GRIP_MIN_H = 32         // 行高下限,别让人拖成一条线
const STD_CELL_PAD = 12       // .fi-grid td 的上下 padding(5+5)+ 边框余量:文本域要减掉它才不撑破格
const stdRowStyle = computed(() => {
  if (!props.editable || !stdRowH.value) return null
  return { height: `${stdRowH.value}px`, '--fi-std-h': `${Math.max(24, stdRowH.value - STD_CELL_PAD)}px` }
})

/** 按住格子右下角的拖动下标 → 上下拖动改本行行高(松手即止,拖不出去) */
let gripDrag = null
function startRowResize(e) {
  if (!props.editable) return
  const tr = e.currentTarget?.closest?.('tr')
  const startY = e.clientY
  // 首次拖动以**当前实际行高**为起点,避免"一按就跳"
  const startH = stdRowH.value || Math.round(tr?.getBoundingClientRect?.().height || GRIP_MIN_H)
  const move = (ev) => { stdRowH.value = Math.max(GRIP_MIN_H, Math.round(startH + (ev.clientY - startY))) }
  const up = () => {
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', up)
    document.body.style.userSelect = ''
    document.body.style.cursor = ''
    gripDrag = null
  }
  gripDrag = { up }
  // 拖动期间禁掉文本选中与光标跳变(与 DocSelectRail 的 resizer 同一套做法)
  document.body.style.userSelect = 'none'
  document.body.style.cursor = 'ns-resize'
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', up)
}
onBeforeUnmount(() => gripDrag?.up())
function renameColumn(c, v) {
  const label = String(v ?? '')
  updateColumn(props.head, c.key, { label })
  bump.value++
  emit('dirty')
}
/** 把某列挪到另一个分组(图片上四个分组是固定的;新增列默认落最后一组) */
function setColumnGroup(c, g) {
  updateColumn(props.head, c.key, { group: g })
  bump.value++
  emit('dirty')
}

/** 新增一个测试项目 = 新增一列(用户口径:「测试项目需要可新增,也就是新增列即可」) */
function addTestItem() {
  if (!props.editable) return
  const r = addColumn(props.head, {})
  bump.value++
  emit('dirty')
  ElMessage.success(`${tt('已新增一列')}：${r.label}${tt('，请在列头改成要测的项目名')}`)
}
/** 删列:填过数据的先确认(会连同标准行与 8 个样品行一起清掉) */
async function removeCol(c) {
  if (!props.editable) return
  if (columnHasContent(items.value, c.key)) {
    try {
      await ElMessageBox.confirm(
        `${tt('删除本列将连同已填内容一起清空')}（${c.label}），${tt('确定删除吗？')}`,
        tt('删除本列'),
        { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') },
      )
    } catch { return /* 取消 */ }
  }
  removeColumn(props.head, c.key)
  bump.value++
  emit('dirty')
}

/* ── 表观及脱粉两列:勾选式(图片上是"无粘模(均匀)/轻微粘模(粗糙)/严重粘模(脱皮)"这类) ──
   ⚠ 「哪一列算勾选式」的判据不在这里 —— 它在 core/qc/firstInspCols.js 的 isCheckColumn,
     因为**可填范围**也依赖它(前两列只填 1#/2#),两处必须同源。 */
const CHECK_OPTIONS = {
  appearance: ['无粘模（均匀）', '轻微粘模（粗糙）', '严重粘模（脱皮）'],
  depowder: ['无明显脱粉', '轻微脱粉', '严重脱粉'],
}
function checkOptions(c) {
  if (/脱粉/.test(c.label) || c.key === 'depowder') return CHECK_OPTIONS.depowder
  return CHECK_OPTIONS.appearance
}
function isChecked(sample, c, option) {
  return cellText(sample, c).split(/[、,，;；]/).map((s) => s.trim()).includes(option)
}
function toggleCheck(sample, c, option) {
  if (!props.editable) return
  const cur = cellText(sample, c).split(/[、,，;；]/).map((s) => s.trim()).filter(Boolean)
  const i = cur.indexOf(option)
  const turningOn = i < 0                                  // 这一步是"勾上"还是"取消"
  if (i >= 0) cur.splice(i, 1)
  else cur.push(option)
  setMeasured(sample, c, cur.join('、'))
  // 相关要求第 8 条:勾上「严重粘模（脱皮）」/「严重脱粉」⇒ 当场红色警示(纸张顶部同时挂常驻红幅)
  if (turningOn && stopOption(option)) {
    ElMessageBox.alert(
      tt('炭棒表观出现严重粘模或明显脱粉情况，需马上停止生产，已生产的产品暂时隔离标示（红色）。'),
      tt('相关要求'),
      { type: 'error', confirmButtonText: tt('确定') },
    ).catch(() => { /* 关掉即可,不阻断录入 */ })
  }
}

/** 「导出 Excel」入口(PanelxList.exportSheetExcel 按面板码 QC_FIRST_INSP 路由到它) */
defineExpose({ exportFirstInspExcel })
</script>

<style scoped>
.fi-sheet {
  background: #fff;
  border: 1px solid #8a8a8a;
  max-width: 1560px;
  min-width: 980px;
  margin: 14px auto 24px;
  color: #222;
  font-size: 13.5px;
}
/* 相关要求提醒条(纸张顶部;只读态与打印件一样带出来) */
.fi-alerts {
  display: flex;
  flex-direction: column;
}
.fi-alert {
  padding: 5px 10px;
  font-size: 13px;
  font-weight: 600;
  border-bottom: 1px solid;
}
.fi-alert.is-warn {
  background: #fff7e6;
  border-color: #f0c36d;
  color: #8a6d3b;
}
.fi-alert.is-danger {
  background: #fdecea;
  border-color: #e6a19a;
  color: #b3261e;
}
/* 数据区滚动容器(2026-10-16 第五轮):列多时不挤压 —— 表格按 gridMinWidth 撑开,这里出横向滚动条。
   ⚠ 打印/导出时不能裁切:滚动容器打印时退回可见(表格保持最小宽,由打印机分页)。 */
.fi-grid-scroll {
  overflow-x: auto;
}
@media print {
  .fi-grid-scroll {
    overflow: visible;
  }
}
/* 顶栏(右上信息三格 + 大标题)
   ⚠ 2026-10-16 第二轮用户口径(截图红框)「让当前的红框内容居于空白位置中央」:
     标题**绝对定位于整块顶栏**并两向居中 —— 横向仍以**整张纸**为参照(与纸质表单一致,不受右侧
     380px 信息三格挤压),纵向落在这块空白的正中央。
     padding-bottom 顶住标题行原来的高度(6+31+10 = 47px):标题一旦脱离文档流就撑不高顶栏了,
     少这一段会把下面的抬头四对整体往上提,纸张版式就跟着动。 */
.fi-header {
  position: relative;
  padding-bottom: 47px;
}
.fi-topbar {
  display: flex;
  justify-content: flex-end;
}
.fi-info {
  border-collapse: collapse;
  table-layout: fixed;
  width: 380px;
  /* 标题绝对定位后横向上会压过信息三格那一行的范围(窄屏才可能真重叠);
     这里让信息三格**盖在标题之上**并自带白底,任何时候都读得到、点得着。 */
  position: relative;
  z-index: 1;
  background: #fff;
}
.fi-info th,
.fi-info td {
  border: 1px solid #8a8a8a;
  padding: 5px 8px;
  font-size: 13px;
}
.fi-info th {
  background: #f2f2f2;
  font-weight: 600;
  width: 130px;
  text-align: center;
}
.fi-title {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 标题只是一行字,别挡住右上三格的输入框/下拉(它横向上确实覆盖到那一行) */
  pointer-events: none;
  font-family: 'SimSun', 'Songti SC', serif;
  font-size: 27px;
  font-weight: 700;
  letter-spacing: 3px;
}
/* 纸张四张表共用一套框线 */
.fi-head,
.fi-grid,
.fi-foot {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
.fi-head th,
.fi-head td,
.fi-grid th,
.fi-grid td,
.fi-foot th,
.fi-foot td {
  border: 1px solid #8a8a8a;
  padding: 5px 6px;
  text-align: center;
  vertical-align: middle;
}
.fi-head th,
.fi-foot th {
  background: #f2f2f2;
  font-weight: 600;
}
.fi-head td {
  text-align: left;
}
/* 两级表头 */
.fi-grid thead .corner {
  position: relative;
  background: #e8e8e8;
  height: 62px;
}
.corner-a,
.corner-b {
  position: absolute;
  font-weight: 600;
  font-size: 12.5px;
}
.corner-a {
  top: 6px;
  right: 8px;
}
.corner-b {
  bottom: 6px;
  left: 8px;
}
.fi-grid thead .group {
  background: #e0e0e0;
  font-weight: 600;
  font-size: 14.5px;
  height: 30px;
}
.fi-grid thead .col-head {
  background: #d9d9d9;
  font-weight: 600;
  min-height: 34px;
  position: relative;
  padding-right: 16px;
}
.col-head small {
  font-size: 11px;
  font-weight: 500;
}
/* 列头里的改名输入:纸上观感(无边框),悬停才显边框 */
.fi-colname :deep(.el-input__wrapper) {
  box-shadow: none;
  background: transparent;
  padding: 0 2px;
}
/* 列名的**文字**版本(见模板注释):可编辑态屏上藏起来、打印时显形。
   ⚠ 必须先有这条默认显示规则 —— 只读态(不可编辑)就是靠它把列名画出来的。 */
.fi-colhead-text {
  display: inline;
  word-break: break-word;
  line-height: 1.25;
}
.fi-sheet.is-editing .fi-colhead-text {
  display: none;
}
.fi-colname :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px #b7c7dd inset;
}
.fi-colname :deep(.el-input__inner) {
  text-align: center;
  font-weight: 600;
  font-size: 13px;
  height: 22px;
}
/* 列头下的分组选择:小号淡墨(不与列名抢视线),悬停该列头才显形。
   ⚠ 不能只靠 :hover 显形 —— 探针要点它、触摸屏也没有 hover;故用 opacity 过渡而非 display,
     元素始终可点(点得到、测得到),只是不刺眼。 */
.fi-colgroup {
  opacity: 0.35;
  transition: opacity 0.12s;
}
.col-head:hover .fi-colgroup {
  opacity: 1;
}
.fi-colgroup :deep(.el-select__wrapper) {
  box-shadow: none;
  background: transparent;
  min-height: 18px;
  padding: 0 2px;
}
.fi-colgroup :deep(.el-select__wrapper:hover) {
  box-shadow: 0 0 0 1px #b7c7dd inset;
}
.fi-colgroup :deep(.el-select__selected-item) {
  font-size: 11px;
  font-weight: 400;
  color: #666;
  justify-content: center;
}
.fi-coldel {
  position: absolute;
  top: 1px;
  right: 2px;
  cursor: pointer;
  color: #b23;
  font-size: 13px;
  line-height: 1;
}
.fi-addcol {
  display: inline-block;
  width: 22px;
  height: 22px;
  line-height: 20px;
  border: 1px solid #8a8a8a;
  border-radius: 3px;
  background: #fff;
  cursor: pointer;
  font-size: 15px;
}
.fi-addcol:hover {
  background: #eef6fe;
  border-color: #1f5fa8;
  color: #1f5fa8;
}
/* 行标签列 */
.rowlabel {
  background: #f2f2f2;
  font-weight: 600;
}
/* 标准行 */
.standard-row td {
  background: #f7f7f7;
  vertical-align: top;
  min-height: 40px;
  /* 自绘的拖动下标锚在**本格**右下角(见 .fi-rowgrip),必须有定位上下文 */
  position: relative;
}
/* 标准行的**表观/脱粉**两格:纸面是灰底 `#D9D9D9` + `/`(不填、只读;第十轮 2026-11-14 口径)。
   放在 .standard-row td 之后 ⇒ 同特异性下后者居上,灰底盖得住默认的 #f7f7f7。 */
.standard-row td.std-check {
  background: #d9d9d9;
}
/* 标准行的拖动下标(2026-10-17 用户口径「这个拖动下标应该跟着当前的这个表格框的右下角走」):
   ① 关掉 textarea 原生抓手 —— 它贴在**文本域**右下角,同行别的格更高时就悬在半空(实测底差 64px);
   ② 拖过行高后(has-std-h),把文本域撑到格底,写字区跟着一起变大。
   ⚠ Element Plus 的 autosize 会把 min-height **内联**写到 textarea 上(按 minRows 算出来),
     所以"撑满格子"这条只能用 !important 才盖得住 —— 故**只在用户拖过行高时**启用,
     默认态(has-std-h 不在)一个字都不干预,与改前的 autosize 行为完全一致。
   ⚠ 只用 px:表格里**百分比高度解析不了**(实测 height:100% 在 td 里一律算成 auto)。 */
.standard-row .fi-cell :deep(.el-textarea__inner) {
  resize: none;
}
.standard-row.has-std-h .fi-cell :deep(.el-textarea__inner) {
  min-height: var(--fi-std-h) !important;
}
.fi-rowgrip {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 14px;
  height: 14px;
  cursor: ns-resize;
  /* 与原生抓手同款的三道斜线(只在右下角那半格显形) */
  background-image: repeating-linear-gradient(-45deg, #a9a9a9 0 1px, transparent 1px 4px);
  -webkit-mask-image: linear-gradient(-45deg, #000 0 52%, transparent 52%);
  mask-image: linear-gradient(-45deg, #000 0 52%, transparent 52%);
}
.fi-rowgrip:hover {
  background-image: repeating-linear-gradient(-45deg, #1f5fa8 0 1px, transparent 1px 4px);
}
/* 打印/导出不带拖动下标(它不是纸面上的东西) */
@media print {
  .fi-rowgrip {
    display: none !important;
  }
}
.fi-stdtext {
  display: inline-block;
  width: 100%;
  white-space: pre-wrap;
  word-break: break-word;
  text-align: left;
}
/* 数据区 */
.sample-row td {
  height: 56px;
}
.sample-row td.is-check {
  text-align: left;
  padding: 4px 6px;
}
/* 「可填区」底色 —— 用户口径(2026-11-14)「对应的表格改成黄色」:纸面黄格 = 要填的格,
   ⇒ **所有可填格**都铺 `#FFF3CA`(不再只给勾选列),不可填格白底 + `/`。
   ⚠ 放在 .sample-row td.is-check 之后,那些勾选格才吃得到底色。 */
.sample-row td.gz-y {
  background: #fff3ca;
}
.fi-checks {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.fi-check {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 12.5px;
  line-height: 1.45;
  cursor: pointer;
  white-space: nowrap;
}
.fi-box {
  color: #666;
  font-size: 13px;
}
.fi-box.on {
  color: #1f5fa8;
}
.fi-checktext {
  font-size: 12.5px;
}
/* 相关要求第 8 条:严重粘模 / 严重脱粉 一旦勾上,选项文字标红 */
.fi-check-txt.is-stop {
  color: #b3261e;
  font-weight: 600;
}
.fi-empty {
  height: 64px;
  color: #909399;
}
.col-op {
  background: #fafafa;
}
/* 格内直编:去边框,白纸观感 */
.fi-cell {
  width: 100%;
}
/* 抬头格子里的控件必须**收在格子里**(2026-10-16 第五轮用户口径「生产日期的控件不要超出当前框体」):
   日期选择器自带 220px 默认宽(`--el-date-editor-width`),格子按 fixed 布局平摊时放不下就会顶出格线。
   这里用更高特异性把 root 宽度按 100% 收口(生产日期那格另给了 240px 固定宽,所以控件也不憋屈)。 */
.fi-head td .fi-cell {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
/* 抬头值格**必须会换行**(2026-10-29 用户报「内容超出当前行无法实现自动换行」):
   值控件已改 textarea+autosize(见模板 ③),这里把 paper 观感与换行规则补齐 ——
   `word-break: break-word` + `overflow-wrap: anywhere` 是给 `32*12*112.2序号:Z045物料编码:T123`
   这种**没有空格的长串**用的(textarea 默认只在词边界换行,长串会横向溢出再被裁)。 */
.fi-head td .fi-cell :deep(.el-textarea__inner) {
  width: 100%;
  min-height: 22px;
  line-height: 1.35;
  padding: 1px 2px;
  resize: none;
  text-align: center;
  word-break: break-word;
  overflow-wrap: anywhere;
}
/* 只读态(span):长值同样在格内换行,别让 td 把文字裁掉 */
.fi-head td > span {
  display: block;
  line-height: 1.35;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.fi-head td :deep(.el-date-editor.el-input),
.fi-head td :deep(.el-date-editor .el-input__wrapper) {
  width: 100%;
  box-sizing: border-box;
}
.fi-cell :deep(.el-input__wrapper),
.fi-cell :deep(.el-textarea__inner),
.fi-cell :deep(.el-input__wrapper.is-focus),
.fi-cell :deep(.el-textarea__inner:focus) {
  box-shadow: none !important;
  border: none;
  background: transparent;
  padding: 0 2px;
}
.fi-cell :deep(.el-input__inner),
.fi-cell :deep(.el-textarea__inner) {
  text-align: center;
  font-size: 13px;
}
.standard-row .fi-cell :deep(.el-textarea__inner) {
  text-align: left;
}
/* 相关要求 + 表尾 */
.fi-requirements {
  padding: 8px 12px;
  border-top: none;
  line-height: 1.65;
  font-size: 12.5px;
}
.fi-requirements ol {
  margin: 2px 0 0 20px;
  padding: 0;
}
/* 《相关要求》红字**片段**(口径见 REQUIREMENTS 上方注释:第 10 条整行、第 8 条后半句)。
   文字颜色不受 print-color-adjust 影响(那条只管底色),所以打印件照样是红的。 */
.fi-requirements li .is-red {
  color: #ff0000;
}
/* 表尾:三组「标签 96px + 值列」(检验结果 | 检验人 | 审核人;
   2026-11-19 删掉第四组「批准」—— 单级审批没有二级,别再把 nth-child(7) 加回来);
   标签格定宽(表格 table-layout:fixed),三个值列平分剩余宽度 —— 与纸面/服务端报表同口径 */
.fi-foot th {
  width: 96px;
}
.fi-foot th:nth-child(3),
.fi-foot th:nth-child(5) {
  text-align: center;
}
.fi-foot td {
  text-align: left;
  height: 38px;
}
</style>

<!-- 打印整张:只保留纸张(与检验数据记录表 / 检验目录 / 项目进度查询同口径)。
     ⚠ 2026-10-17 修 —— 此前本组件**没有**这段:公共打印样式(见 DocSheet.vue 的非 scoped 块)
       把 `body.approval-printing .portal` 整体 `visibility: hidden`,再逐个 whitelist 纸张根类名
       (`.approval-sheet` / `.progress-sheet` / `.catalog-sheet` / `.qc-rec-sheet` / `.rsp-sheet`),
       而 `.fi-sheet` **不在名单里** ⇒ 点「打印」出来是一张**空白页**
       (实测 `getComputedStyle(.fi-sheet).visibility === 'hidden'`)。
     ⚠ 列多时的屏上行为是"表格按 min-width 撑开 + 外层横向滚动";打印必须把它缩回纸宽,
       否则右半张被裁掉。@page 用**具名页** `fi-wide` 只给本纸张用横向 A4,不影响别的纸张。 -->
<style>
@media print {
  body.approval-printing .portal {
    visibility: hidden;
  }
  body.approval-printing .topbar,
  body.approval-printing .func-zone,
  body.approval-printing .tabsbar,
  body.approval-printing .help-panel,
  body.approval-printing .nav-mask,
  body.approval-printing .approval-side,
  body.approval-printing .tools {
    display: none !important;
  }
  body.approval-printing .portal-body,
  body.approval-printing .portal-main,
  body.approval-printing .portal-content,
  body.approval-printing .panelx-list,
  body.approval-printing .approval-layout {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    padding-right: 0 !important;
    margin: 0 !important;
  }
  body.approval-printing .fi-sheet {
    visibility: visible !important;
    position: absolute !important;
    top: 0 !important;
    left: 0 !important;
    width: 100% !important;
    min-width: 0 !important;
    max-width: none !important;
    margin: 0 !important;
    border: 1px solid #8a8a8a !important;
    box-shadow: none !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  body.approval-printing .fi-sheet * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  /* 屏上靠 min-width 撑开 + 横向滚动;打印要把表格收回纸宽,否则右半张被裁 */
  body.approval-printing .fi-grid-scroll {
    overflow: visible !important;
  }
  body.approval-printing .fi-grid {
    min-width: 0 !important;
    width: 100% !important;
  }
  /* 打印时文本域按内容撑高(2026-12-04 用户口径「存在滚动条的内容，打印要显示完全」):
     抬头值格(maxRows 4)/标准行(maxRows 6)在网页上超出会滚动,打印只印可见行 ⇒ 用
     field-sizing 按内容长高,整段上纸(行高随之增加,浏览器自然分页)。 */
  body.approval-printing .fi-sheet textarea {
    field-sizing: content !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    overflow: visible !important;
  }
  /* 纸面缩到一页(与检验目录/项目进度查询同一套口径:10px + 1px 内边距 + 允许换行) */
  body.approval-printing .fi-head th,
  body.approval-printing .fi-head td,
  body.approval-printing .fi-grid th,
  body.approval-printing .fi-grid td,
  body.approval-printing .fi-foot th,
  body.approval-printing .fi-foot td {
    font-size: 10px !important;
    padding: 1px 2px !important;
    height: auto !important;
    line-height: 1.3 !important;
    word-break: break-all !important;
  }
  body.approval-printing .fi-title {
    font-size: 20px !important;
  }
  body.approval-printing .fi-grid .el-input__inner,
  body.approval-printing .fi-grid .el-textarea__inner,
  body.approval-printing .fi-head .el-input__inner,
  /* 抬头值格已改 textarea(2026-10-29 换行),打印字号要同步收 10px,否则抬头比表体大一号 */
  body.approval-printing .fi-head .el-textarea__inner,
  body.approval-printing .fi-check,
  body.approval-printing .fi-stdtext {
    font-size: 10px !important;
  }
  body.approval-printing .fi-check {
    line-height: 1.3 !important;
  }
  /* 列名用**文字版**画(输入框是单行控件,列一窄就被裁成「炭棒表」这种残词) */
  body.approval-printing .col-head .fi-colhead-text {
    display: inline !important;
  }
  body.approval-printing .col-head .fi-colname,
  body.approval-printing .col-head .fi-colgroup {
    display: none !important;
  }
  /* 占位提示词("请选择"/"选择日期")不该印在纸上。
     ⚠ el-select 的"请选择"**不是** input placeholder,而是 `.el-select__placeholder.is-transparent`
       (选中值那一个没有 is-transparent —— 只藏 placeholder,别把真值一起藏了,实测两种态都抓过)。 */
  body.approval-printing .fi-sheet input::placeholder,
  body.approval-printing .fi-sheet textarea::placeholder {
    color: transparent !important;
  }
  body.approval-printing .fi-sheet .el-select__placeholder.is-transparent {
    visibility: hidden !important;
  }
  /* 弹窗(append-to-body,不在 .portal 里)**不跟着 .portal 一起隐藏** ⇒ 开着弹窗按打印会把它印上去 */
  body.approval-printing .el-overlay,
  body.approval-printing .el-message-box__wrapper,
  body.approval-printing .el-message {
    display: none !important;
  }
  /* 编辑态控件不该出现在纸面上(拖动下标/加列/删列/分组下拉/操作列) */
  body.approval-printing .fi-rowgrip,
  body.approval-printing .fi-addcol,
  body.approval-printing .fi-coldel,
  body.approval-printing .fi-colgroup,
  body.approval-printing .col-op {
    display: none !important;
  }
  /* 相关要求 10 条:屏幕 12.5px 偏大,打印按 10px/1.35 收(2026-12-07 用户改格式后
     第 10 条 + 签名行被挤到第 2 页;收字号后一页装下,内容仍完整) */
  body.approval-printing .fi-requirements {
    font-size: 10px !important;
    line-height: 1.35 !important;
    padding: 4px 8px !important;
  }
  @page {
    margin: 8mm;
  }
}
</style>
