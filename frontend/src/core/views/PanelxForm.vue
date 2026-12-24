<template>
  <div class="panelx-form">
    <div class="card">
      <!-- 工具栏（T+ 分组形态） -->
      <div class="tools">
        <span v-for="g in groups" :key="g.name" class="tb-group">
          <span class="tb-main" :class="{ disabled: isDisabled(g.actions[0]) }" @click="onButton(g.actions[0])">{{ tt(actionCaption(panelCode, g.name)) }}</span>
          <el-dropdown v-if="g.actions.length > 1" @command="(a) => onButton(a)" trigger="click">
            <span class="tb-caret"><el-icon><ArrowDown /></el-icon></span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-for="a in g.actions.slice(1)" :key="a" :command="a" :disabled="isDisabled(a)">
                  <span class="act-name">{{ tt(actionCaption(panelCode, a)) }}</span><span v-if="SHORTCUTS[a]" class="act-sc">{{ SHORTCUTS[a] }}</span>
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </span>
        <span v-if="showWithdraw" class="tb-group">
          <button type="button" class="tb-main withdraw-btn" data-action="withdraw-approval"
            :disabled="withdrawing || saving" @click="onButton('撤回审批')">{{ tt('撤回审批') }}</button>
        </span>
        <span class="tb-group">
          <span v-if="!embedded" class="tb-main back" @click="back">{{ tt('返回') }}</span>
        </span>
        <div class="tools-right">
          <span class="pg">◁</span><span class="pg">◀</span><span class="pg">▶</span><span class="pg">▷</span>
        </div>
      </div>

      <!-- 单据标题 -->
      <div class="head">
        <div class="title">
          <span class="no">{{ isEdit ? (form['单据编号'] || form['锭号'] || form['编号'] || '') : tt('（新增）') }}</span>
          <el-tag v-if="showsGenerationStatus(panelCode) && form['生单状态']" size="small" :type="form['生单状态'] === '已生单' ? 'success' : form['生单状态'] === '部分生单' ? 'warning' : 'info'">{{ tt(form['生单状态']) }}</el-tag>
          <el-tag v-if="form['单据状态']" size="small" :type="statusTag(form['单据状态'])" :class="{ 'st-done': form['单据状态'] === '已完成' }">{{ tt(form['单据状态']) }}</el-tag>
          <!-- 来源提示(2026-11-11 第三版,用户口径「不需要跳转」):只显示,不点、不跳面板;
               采购入库单表头的「来源 / 来源单号」两列隐藏,信息挂在单号这里 -->
          <span v-if="sourceHint" class="doc-source" :class="{ 'doc-source-empty': sourceHint.empty }" :title="sourceHintTitle">{{ sourceHintText }}</span>
        </div>
      </div>

      <!-- 表头（3 列） -->
      <div v-loading="loading" class="fields udl-fields">
        <!-- data-code = 字段数据键:校验失败时靠它把缺必填的那一栏滚到视野里并高亮
             (2026-10-19 用户报「出货检验计划表提示标题不能为空,但不知道填哪」) -->
        <div v-for="r in visibleFormMeta" :key="r.code" class="field" :data-code="r.code">
          <label :title="tt(r.name)">{{ tt(r.name) }}<span v-if="r.isNotNull" class="req">*</span></label>
          <el-input v-if="isText(r)" v-model="form[r.code]" :disabled="!editable || fieldLocked(r)" :placeholder="tt(r.name)" />
          <el-input-number
            v-else-if="isNumber(r)"
            v-model="form[r.code]"
            :disabled="!editable || fieldLocked(r)"
            :controls="false"
            style="width: 100%"
          />
          <!-- 参照字段双模:≤20 弹窗,>20 下拉搜索(动态按数据量切换) -->
          <el-select
            v-if="isRef(r) && refModeMap[r.code] === 'select'"
            v-model="form[r.code]"
            clearable filterable remote allow-create default-first-option
            :disabled="!editable || fieldLocked(r)"
            :remote-method="(kw) => loadRefOptions(r, kw)"
            :loading="refSelectData[r.code]?.loading"
            :placeholder="tt('输入搜索')"
            style="width: 100%"
            @focus="checkRefMode(r)"
            @change="(v) => onRefSelectChange(r, v)"
          >
            <!-- 编码型参照(refField≠displayField):候选列表与选中态都显示存值(编码),按名称挑选走 display 同名字段 -->
            <el-option
              v-for="o in (refSelectData[r.code]?.options || [])"
              :key="o.value"
              :label="refShowsCode(r) ? o.value : o.label"
              :value="o.value"
            />
          </el-select>
          <div v-else-if="isRef(r)" class="ref-ctl">
            <el-input
              :model-value="refText(r, form[r.code])"
              readonly
              :disabled="!editable || fieldLocked(r)"
              :placeholder="isEdit ? '' : tt('点击选择')"
              @click="openRefPick(r)"
            />
            <el-button v-if="editable && !fieldLocked(r)" class="ref-btn" size="small" :icon="Search" @click="openRefPick(r)" />
          </div>
          <div v-else-if="isSelect(r) && dictModeOf(r) === 'dialog'" class="ref-ctl">
            <el-input
              :model-value="form[r.code]"
              readonly
              :disabled="!editable || fieldLocked(r)"
              :placeholder="tt('请选择')"
              @click="openDictPick(r)"
            />
            <el-button v-if="editable && !fieldLocked(r)" class="ref-btn" size="small" :icon="Search" @click="openDictPick(r)" />
          </div>
          <el-select v-else-if="isSelect(r)" v-model="form[r.code]" :disabled="!editable || fieldLocked(r)" filterable clearable allow-create style="width: 100%">
            <el-option v-for="o in r.options || []" :key="o" :label="o.label ?? o" :value="o.value ?? o" />
          </el-select>
          <el-date-picker
            v-else-if="isDate(r)"
            v-model="form[r.code]"
            :disabled="!editable || fieldLocked(r)"
            type="date"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
          <el-switch v-else-if="isBool(r)" v-model="form[r.code]" :disabled="!editable || fieldLocked(r)" />
          <el-input v-else v-model="form[r.code]" :disabled="!editable || fieldLocked(r)" :placeholder="r.name" />
        </div>
      </div>

      <!-- 附件区:头表保留附件1..附件6 列位,页面单格聚合呈现,上传按序占第一个空余列位
           (单号键兜底:label=单号 的面板如来料三单/送料暂收单,数据键只有 编号/单号) -->
      <div v-if="visibleAttachMeta.length && (form['单据编号'] || form['编号'])" class="attach-strip">
        <span class="attach-strip-label">{{ tt('附件') }}</span>
        <div class="attach-slot">
          <FileAttachCell
            :panel-code="panelCode"
            :doc-no="form['单据编号'] || form['编号'] || ''"
            :slots="attachKeys"
            :values="attachValues"
            :can-edit="attachEditable"
            @change="applyAttachSlots"
          />
        </div>
      </div>

      <!-- 表体：三明细上下堆叠（对齐真实 T+：每区自带 明细/汇总 页签行 + 图标行 + 网格 + 分隔条） -->
      <div v-if="tabs.length" class="detail">
        <div v-for="(tab, ti) in tabs" :key="tab.key" class="detail-block">
          <div class="dt-head">
            <div class="dt-tabs">
              <span class="dt-tab" :class="{ on: (subActive[tab.key] || 'detail') === 'detail' }" @click="subActive[tab.key] = 'detail'">
                {{ tab.label }}<span v-if="tab.isRequired" class="req">*</span>
              </span>
              <span
                v-if="tab.summaryItems && tab.summaryItems.length"
                class="dt-tab"
                :class="{ on: subActive[tab.key] === 'summary' }"
                @click="subActive[tab.key] = 'summary'"
              >{{ tab.label }}汇总</span>
            </div>
            <div class="dt-actions">
              <el-button v-if="editable" type="primary" :icon="Plus" @click="addDetailRow(tab)" class="add-data-btn">{{ tt('新增数据') }}</el-button>
              <span class="dt-ic" v-if="ti === 0">{{ tt('Ctrl+V列粘贴') }}</span>
              <span class="dt-ic">{{ tt('定位') }}</span>
              <span class="dt-ic">{{ tt('复制到剪贴板') }}</span>
              <span class="dt-ic">{{ tt('从剪贴板粘贴') }}</span>
              <span class="dt-ic">{{ tt('另存为EXCEL模板') }}</span>
              <span class="dt-ic">{{ tt('批量修改') }}</span>
              <span class="dt-ic" v-if="ti === 0">{{ tt('销售订单查询') }}</span>
              <span class="dt-ic">{{ tt('存货中心') }}</span>
              <span class="dt-ic" v-if="visibleFields(tab).some((field) => field.dataName === '现存量')" @click="refreshTabCurrentStock(tab)">{{ tt('现存量提取') }}</span>
              <span class="dt-ic">{{ tt('更多') }}</span>
              <span v-if="tab.key === 'materials' && selectedProduct" class="filter-hint">{{ tt('当前产品：') }}{{ selectedProduct }} {{ tt('的 BOM 子件') }}</span>
              <span class="tab-hint">{{ tabHint(tab) }}</span>
            </div>
          </div>

          <!-- 明细视图 -->
          <template v-if="(subActive[tab.key] || 'detail') === 'detail'">
            <el-table
              :data="tabData(tab)"
              size="small"
              border
              :show-summary="true"
              :summary-method="(p) => summarize(p, tab)"
              height="380"
              :row-class-name="(o) => (tab.key === 'products' ? prodRowCls(o) : '')"
              @click.capture="(e) => onTableClickCapture(tab, e)"
              @row-click="(row) => onRowClickDetail(tab, row)"
            >
              <el-table-column v-if="tab.subTable" type="expand" width="40">
                <template #default="{ row }">
                  <div class="sub-wrap">
                    <div class="sub-head">
                      <span class="sub-title">{{ tab.subTable.label }}</span>
                      <el-button v-if="editable" size="small" :icon="Plus" @click="addSubRow(row, tab)">{{ tt('增行') }}</el-button>
                    </div>
                    <el-table :data="row['子表材料'] || []" size="small" border>
                      <el-table-column label="序号" width="50" align="center">
                        <template #default="{ $index }">{{ $index + 1 }}</template>
                      </el-table-column>
                      <el-table-column v-for="sr in tab.subTable.fields" :key="sr.dataName" :label="sr.dataName" min-width="100">
                        <template #default="{ row: sr }">
                          <el-select v-if="sr.dataType === '下拉框' || sr.dataType === '标准库'" v-model="sr[sr.dataName]" :disabled="!editable" filterable allow-create style="width: 100%">
                            <el-option v-for="o in sr.options || []" :key="o" :label="o" :value="o" />
                          </el-select>
                          <el-input-number v-else-if="sr.dataType === '小数' || sr.dataType === '整数'" v-model="sr[sr.dataName]" :controls="false" :disabled="!editable" style="width: 100%" />
                          <el-input v-else v-model="sr[sr.dataName]" :disabled="!editable" />
                        </template>
                      </el-table-column>
                      <el-table-column v-if="editable" label="操作" width="50" align="center">
                        <template #default="{ $index }">
                          <el-icon class="del" @click="row['子表材料'].splice($index, 1)"><Delete /></el-icon>
                        </template>
                      </el-table-column>
                    </el-table>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="序号" width="50" align="center" fixed="left">
                <template #default="{ $index }">{{ $index + 1 }}</template>
              </el-table-column>
              <el-table-column
                v-for="dr in visibleFields(tab)"
                :key="dr.dataName"
                :label="dr.dataName"
                min-width="110"
                :class-name="dr.computed ? 'computed-col' : ''"
              >
                <template #default="{ row }">
                  <template v-if="dr.dataType === '参照'">
                    <span
                      class="ref-cell"
                      :class="{ disabled: !detailRefEnabled(dr), 'dblclick-ref': detailRefTrigger(dr) === 'dblclick' }"
                      :title="detailRefHint(dr)"
                      @click="openDetailRef(dr, row, tab, 'click')"
                      @dblclick.stop="openDetailRef(dr, row, tab, 'dblclick')"
                    >{{ drRefText(dr, row) }}</span>
                  </template>
                  <el-select v-else-if="dr.dataType === '下拉框'" v-model="row[dr.dataName]" :disabled="!editable || dr.computed" filterable allow-create style="width: 100%" @change="onDetailChange(dr, row, tab)">
                    <el-option v-for="o in dr.options || []" :key="o" :label="o.label ?? o" :value="o.value ?? o" />
                  </el-select>
                  <!-- 标准库字段(检验数据记录的「检验项」等):2026-09-24 起单据表单同样支持
                       —— 此前只有文书式记录表面板支持,单据表单落到普通文本框,导致「取不到检验项目」。
                       下拉候选=后端下发的 options(yj_std_lib 启用条目);⌄ 标准库=条目增删/停用维护入口。 -->
                  <span v-else-if="dr.dataType === '标准库'" class="std-lib-cell">
                    <el-select v-model="row[dr.dataName]" :disabled="!editable || dr.computed" filterable allow-create style="width: 100%" @change="onDetailChange(dr, row, tab)">
                      <el-option v-for="o in dr.options || []" :key="o" :label="o" :value="o" />
                    </el-select>
                    <span v-if="dr.stdLib" class="rsp-lib-pick" :title="tt('标准库')" @click.stop="openStdLib(dr, row)">⌄</span>
                  </span>
                  <el-switch v-else-if="dr.dataType === '是否'" v-model="row[dr.dataName]" :disabled="!editable || dr.computed" />
                  <el-image
                    v-else-if="dr.dataType === '图片'"
                    :src="row[dr.dataName] || ''"
                    fit="contain"
                    style="width: 34px; height: 34px"
                  >
                    <template #error>
                      <span class="img-ph">图</span>
                    </template>
                  </el-image>
                  <el-input-number
                    v-else-if="dr.dataType === '小数' || dr.dataType === '整数'"
                    v-model="row[dr.dataName]"
                    :controls="false"
                    :disabled="!editable || dr.computed"
                    style="width: 100%"
                    @change="onDetailChange(dr, row, tab)"
                  />
                  <el-date-picker
                    v-else-if="dr.dataType === '日期'"
                    v-model="row[dr.dataName]"
                    type="date"
                    value-format="YYYY-MM-DD"
                    :disabled="!editable || dr.computed"
                    style="width: 100%"
                  />
                  <!-- 明细里的「多行文本」字段,同上(元数据驱动,非面板硬编码) -->
                  <el-input
                    v-else-if="isMultiline(dr)"
                    v-model="row[dr.dataName]"
                    type="textarea"
                    :autosize="{ minRows: 1, maxRows: 6 }"
                    resize="none"
                    :disabled="!editable || dr.computed"
                    class="multi-text"
                  />
                  <el-input v-else v-model="row[dr.dataName]" :disabled="!editable || dr.computed || drLocked(dr)" />
                </template>
              </el-table-column>
              <el-table-column v-if="editable" label="操作" width="50" align="center" fixed="right">
                <template #default="{ $index }">
                  <el-icon class="del" @click="detailData[tab.key].splice($index, 1)"><Delete /></el-icon>
                </template>
              </el-table-column>
            </el-table>
          </template>

          <!-- 汇总视图（真实 T+ 仅产成品明细/材料明细有汇总页签） -->
          <el-table v-else :data="summaryRows(tab)" size="small" border>
            <el-table-column prop="label" label="汇总项目" min-width="220" />
            <el-table-column prop="value" label="数值" min-width="160" align="right" />
          </el-table>

          <div v-if="ti < tabs.length - 1" class="dt-splitter"></div>
        </div>
      </div>
      <!-- 表尾备注区（对齐真实 T+：备注 + 分隔线 + 审核信息行） -->
      <div class="remark">
        <label>备注</label>
        <el-input v-model="form['备注']" :disabled="!editable" style="width: 100%" />
      </div>
      <div class="footer-hr"></div>

      <!-- 表尾（审核信息栏，对齐真实 T+ 底栏） -->
      <div class="audit-line">
        <span>制单人：{{ form['发起人编号'] || '-' }}</span>
        <span>审核人：{{ form['审核人'] || '-' }}</span>
        <span>审核日期：{{ rmtTime(form['审核日期']) }}</span>
        <span>审核时间：{{ rmtTime(form['审核时间']) }}</span>
        <span>打印次数：{{ form['打印次数'] ?? 0 }}</span>
        <span>创建时间：{{ rmtTime(form['创建时间']) }}</span>
        <span>修改时间：{{ rmtTime(form['更新时间']) }}</span>
        <span>变更人：{{ form['变更人'] || '-' }}</span>
        <span>变更日期：{{ rmtTime(form['变更日期']) }}</span>
        <span>审核机器人：{{ form['审核机器人'] || '-' }}</span>
        <span>审核意见：{{ form['审核意见'] || '-' }}</span>
      </div>

      <!-- 拉式选单（配置驱动：selectConfig 定义来源面板/列/字段映射，对齐 T+ 选单前提：已生效且未中止） -->
      <el-dialog v-model="selectVisible" :title="selectCrg?.title || '选单'" width="920px" append-to-body>
        <div class="sel-tip">{{ selectCrg?.tip || '选择来源单据，明细将带入当前单据' }}</div>
        <el-table
          :data="selectList"
          v-loading="selectLoading"
          size="small"
          border
          height="360"
          @selection-change="(r) => (selectRows = r)"
        >
          <el-table-column type="selection" width="45" />
          <el-table-column
            v-for="c in selectCols"
            :key="c"
            :prop="c"
            :label="c"
            :width="['单据编号', '单据日期', '客户', '预完工日', '预计交货日期'].includes(c) ? 120 : undefined"
            :min-width="['存货名称', '产品名称'].includes(c) ? 200 : undefined"
          />
          <el-table-column label="明细行" min-width="240">
            <template #default="{ row }">
              <span class="sel-item">{{ row['存货名称'] || row['产品名称'] || '' }} × {{ row['数量'] }}{{ row['销售单位'] || row['生产单位'] || '' }}（{{ row['存货编码'] || row['产品编码'] || '' }}）</span>
            </template>
          </el-table-column>
        </el-table>
        <template #footer>
          <el-button @click="selectVisible = false">取消</el-button>
          <el-button type="primary" :disabled="!selectRows.length" @click="confirmSelect">
            确定生单（{{ selectRows.length }} 行）
          </el-button>
        </template>
      </el-dialog>
    </div>
    <RefPickDialog v-model="refVisible" :field="refPick?.field" :row="refPick?.row" :mode="refPick?.mode" @confirm="onRefConfirm" />
    <component v-if="finishBinNo" :is="engine.FinishBinView" mode="allocate" :receipt="finishBinNo"
      @close="finishBinNo = ''" />
    <!-- 采购入库单:工具栏「多仓库入库」弹窗(每行 ▾ 加一行仓库子行,合计不超过可入库数量) -->
    <PurInMultiWhDialog v-model="purInMultiWhVisible" :doc-no="form['单据编号'] || ''" :rows="purInDetailRows"
                        @saved="onPurInMultiWhSaved" />

    <!-- 下拉框字段弹窗模式(>20 条):字典项搜索选择 -->
    <el-dialog v-model="dictPickVisible" :title="tt('选择') + '：' + (dictPickField ? tt(dictPickField.name) : '')" width="440px" append-to-body :close-on-click-modal="false">
      <el-input v-model="dictPickKeyword" :placeholder="tt('输入搜索')" clearable class="dict-pick-search" />
      <div class="dict-pick-list">
        <div v-for="(o, i) in dictPickOptions" :key="i" class="dict-pick-item" @click="onDictPick(o)">
          {{ o.label }}
        </div>
        <el-empty v-if="!dictPickOptions.length" :description="tt('暂无数据')" :image-size="50" />
      </div>
      <template #footer>
        <el-button @click="clearDictPick">{{ tt('清空') }}</el-button>
        <el-button type="primary" @click="dictPickVisible = false">{{ tt('取消') }}</el-button>
      </template>
    </el-dialog>
    <ApprovalHistoryDialog v-model="approvalVisible" :panelCode="panelCode" :formNo="approvalNo" />
    <SelectVoucherDialog v-model="selVisible" :panelCode="panelCode" :config="selCfg" @generated="onSelGenerated" />
    <ImportDialog v-model="impVisible" :fields="impFields" :target-label="impLabel" @imported="onImported" />
    <BomImportDialog v-model="bomImpVisible" @done="onBomImported" />
    <ScanFillDialog
      v-model="scanVisible"
      :panel-code="panelCode"
      :panel-name="payloadCache?.panelName || panelCode"
      :header-fields="visibleFormMeta"
      :detail-tabs="tabs"
      @apply="onScanApply"
    />
    <!-- 标准库维护(单据表单:检验项等标准库字段的条目增删/停用;复用文书面板同一组件) -->
    <el-dialog v-model="stdLibVisible" :title="tt('标准库') + (stdLibCode ? '：' + stdLibCode : '')" width="720px" append-to-body>
      <StdLibManager :lib="stdLibCode" :add-item="stdLibItem" pickable @pick="onStdLibPick" @changed="refreshStdLibOptions" />
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onDeactivated } from 'vue'
import { useRoute, useRouter } from 'vue-router'

// 2026-08-20：支持弹窗嵌入（列表页双击打开表单弹窗）——panelCodeProp/codeProp 优先于路由；embedded 时保存/返回改为 emit
const props = defineProps({
  panelCodeProp: { type: String, default: '' },
  codeProp: { type: String, default: '' },
  embedded: { type: Boolean, default: false },
})
const emit = defineEmits(['saved'])
import { tt } from '@/i18n'
import { actionCaption } from '@core/panel/actionCaption.js'
import { showsGenerationStatus } from '@core/panel/generationStatus.js'
import request from '@core/request'
import { sourceHintOf, sourceHintText as sourceHintTextOf, sourceHintTitle as sourceHintTitleOf, hasHiddenSourceColumn } from '@core/panel/sourceHint'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Back, Plus, Delete, ArrowDown, Search } from '@element-plus/icons-vue'
import { useAppContext, usePanelRuntime } from '@core/panel-runtime'
import { ensureScanFillAction } from '@core/button-groups'
import { applyRefCarry, refConfigOf, refShowsCode } from '@core/ref/refCarry'
import { applyCalcRules } from '@core/panel/calcRules'
import { blankRowOf } from '@core/panel/detailRows'
import { sumKeepScale } from '@core/panel/sumTotals'
import RefPickDialog from './RefPickDialog.vue'
import FileAttachCell from './FileAttachCell.vue'
import ApprovalHistoryDialog from './ApprovalHistoryDialog.vue'
import { useApprovalWithdrawal } from './useApprovalWithdrawal.js'
import { approvalError, approvalIdentity, approvalTarget, isApprovalDecision } from '@core/panel/approvalAction.js'
import { patrolError } from '../../i18n/patrolDay.js'
import SelectVoucherDialog from './SelectVoucherDialog.vue'
import PurInMultiWhDialog from './PurInMultiWhDialog.vue'
import ImportDialog from './ImportDialog.vue'
import BomImportDialog from './BomImportDialog.vue'
import ScanFillDialog from './ScanFillDialog.vue'
import StdLibManager from './StdLibManager.vue'
// 「删除」结果提示口径(2026-11-04):只认服务端回写的真实状态,不许无条件报"已删除"
import { deleteOutcome } from './deleteOutcome.js'
import { erpOutcome, erpOutcomeText, erpFailureOutcome, ERP_CALL_TIMEOUT_MS, ERP_BUSY_KEY, ERP_UNAUDIT_WARN, erpClickBlocked } from './erpOutcome.js'

const engine = usePanelRuntime()
const { SHORTCUTS } = engine

const route = useRoute()
const router = useRouter()
const { user, tabs: tabsStore, locale: localeStore } = useAppContext()

// 语言热切换:轻量重拉字段标签与按钮组(仅换显示定义),
// 表单输入值/明细数据/页签状态全部保留(meta.code 键不随语言变化)。
watch(() => localeStore.locale, async () => {
  if (!panelCode.value || !isFrontPage()) return
  try {
    const payload = isEdit.value
      ? await engine.getFormDescriptor({ panelCode: panelCode.value, code: code.value })
      : await engine.getNewFormPermMatrix({ panelCode: panelCode.value, operationName: operationName.value })
    if (Array.isArray(payload.meta) && payload.meta.length) meta.value = payload.meta
    const panelConfig = await engine.getPanelConfig(panelCode.value).catch(() => null)
    const panelMetadata = panelConfig?.metadata || payload.metadata || {}
    const configuredGroups = payload.buttonGroups?.length ? payload.buttonGroups : panelMetadata.buttonGroups
    groups.value = filterGroups(ensureScanFillAction(configuredGroups, panelMetadata))
  } catch { /* 重拉失败保持现状 */ }
})

const panelCode = computed(() => props.panelCodeProp || route.params.panelCode)
const operationName = computed(() => route.query.operationName || '新增流程')
const code = computed(() => props.codeProp || route.query.code)
const isEdit = computed(() => !!code.value)
/**
 * 采购入库单专属:明细行「拆分仓库」(2026-11-17 客户口径「草稿状态下要可以实现一个明细划分多个仓库来存放」)。
 * 只在采购入库单面板出现 —— 拆行之所以安全,是因为台账/流水/转ERP 都按「行 × 仓库」取数,
 * 这套口径是为采购入库写的,别的面板不顺手推广(它们的仓库语义不同)。
 */
const isPurInPanel = computed(() => String(panelCode.value) === 'PURCHASE_IN')

/**
 * 本实例「自己的」页签路径(实例私有快照)+ 「我现在是不是前台页签」。
 *
 * 🔴 与 PanelxList 同源的问题(2026-11-11「打开多个单,这个单的名字反复横跳」):
 *   PortalLayout 按 `route.path` 做 keep-alive key ⇒ 每个表单页签一份实例,而 `route` 是全局共享的。
 *   被缓存的旧表单实例照样跟着别人的路由变化重算 panelCode/code 并调 load() ——
 *   于是它按**别人的面板**取回单据,再把「面板名-单号」写到 route.path 指向的页签标题上。
 *   ⇒ 是否干活 / 改哪个页签,一律用本快照判。
 */
const ownPath = ref(String(route.path || ''))
/** 本实例是不是**前台页签**(= 当前路由就是本实例承载的页面) */
function isFrontPage() {
  return !ownPath.value || route.path === ownPath.value
}

const form = reactive({})
const { visible: showWithdraw, busy: withdrawing, withdraw: withdrawApproval } = useApprovalWithdrawal(
  panelCode, () => (isEdit.value && !loading.value ? form : null), load,
)
/**
 * 单号旁的「来源」提示(2026-11-11 第三版:「**不需要跳转**」—— 纯提示,点了没反应)。
 * 取表头两条隐藏列(`来源` = 来源面板名,`来源单号` = 那张单的编号);
 * 没有上游单据的老单显示「无上游单据」,而不是留空。
 * 只在「来源是隐藏列」的面板上挂(采购入库单);`来源` 本来是可见字段的面板(如 ASM_BOM)不重复挂。
 */
const sourceHint = computed(() => {
  if (!hasHiddenSourceColumn(meta.value)) return null
  return sourceHintOf(form)
})
const sourceHintText = computed(() => (sourceHint.value ? sourceHintTextOf(sourceHint.value, tt) : ''))
const sourceHintTitle = computed(() => (sourceHint.value ? sourceHintTitleOf(sourceHint.value, tt) : ''))
const meta = ref([])
const detailDef = ref(null)
const detailData = reactive({})
const activeTab = ref('')
const subActive = reactive({})
// 产成品明细选中行 → 材料明细联动过滤（材料行按自身 子件BOM 存储值归属，纯本地数据）
const selectedProduct = ref(null)
const groups = ref([])
// ---- 参照字段双模:仅表头(≤20 弹窗,>20 下拉);明细单元格恒为弹窗(参照字段在表格内不走此逻辑) ----
const refModeMap = reactive({})
const refSelectData = reactive({})
const REF_DROPDOWN_THRESHOLD = 20

async function checkRefMode(r) {
  if (refModeMap[r.code]) return refModeMap[r.code]
  refModeMap[r.code] = 'dialog'
  try {
    const count = await engine.refRowCount(r)
    refModeMap[r.code] = count > REF_DROPDOWN_THRESHOLD ? 'dialog' : 'select'
    if (refModeMap[r.code] === 'select') await loadRefOptions(r, '')
  } catch (e) { /* 保持弹窗 */ }
  return refModeMap[r.code]
}

async function loadRefOptions(r, keyword) {
  if (!refSelectData[r.code]) refSelectData[r.code] = reactive({ options: [], loading: false })
  refSelectData[r.code].loading = true
  try {
    refSelectData[r.code].options = await engine.refSelectOptions(r, keyword)
  } catch (e) {
    refSelectData[r.code].options = []
  } finally {
    refSelectData[r.code].loading = false
  }
}

/** 下拉选中带回:与弹窗确认同口径,按 refMap 把选中项源数据行的其他字段整串回填。
 *  allow-create 自由输入/清空时无源行,静默跳过(不动已填字段,与弹窗取消一致)。 */
function onRefSelectChange(r, v) {
  const opt = (refSelectData[r.code]?.options || []).find((o) => o.value === v)
  if (!opt?.row) return
  applyRefCarry(form, opt.row, refConfigOf(r), r.code)
  applyCalc()
}

// ---- 下拉框字段双模(≤20 下拉 / >20 弹窗):options 内嵌于面板配置,按数量直接判定 ----
const dictModeMap = reactive({}) // code -> 'dialog' | 'select'

function dictModeOf(r) {
  if (!dictModeMap[r.code]) {
    dictModeMap[r.code] = (r.options || []).length > REF_DROPDOWN_THRESHOLD ? 'dialog' : 'select'
  }
  return dictModeMap[r.code]
}

function resetDictModes() {
  Object.keys(dictModeMap).forEach((k) => delete dictModeMap[k])
}

// 字典弹窗选择(>20 条):搜索 + 列表点击回填
const dictPickVisible = ref(false)
const dictPickField = ref(null)
const dictPickKeyword = ref('')
const dictPickOptions = computed(() => {
  const r = dictPickField.value
  if (!r) return []
  const kw = dictPickKeyword.value.trim().toLowerCase()
  const opts = (r.options || []).map((o) => ({ value: o.value ?? o, label: o.label ?? o }))
  if (!kw) return opts
  return opts.filter((o) =>
    String(o.label).toLowerCase().includes(kw) || String(o.value).toLowerCase().includes(kw))
})

function openDictPick(r) {
  if (!editable.value || fieldLocked(r)) return
  dictPickField.value = r
  dictPickKeyword.value = ''
  dictPickVisible.value = true
}

function onDictPick(option) {
  const r = dictPickField.value
  if (r) form[r.code] = option.value
  dictPickVisible.value = false
  dictPickField.value = null
}

function clearDictPick() {
  const r = dictPickField.value
  if (r) form[r.code] = ''
  dictPickVisible.value = false
  dictPickField.value = null
}
// 审批按钮权限（提交审批/审批情况公开；审批通过/驳回需角色审批权限）
const APPROVE_ACTIONS = ['审批通过', '审批驳回']
// 直接「审核」:列表页(PanelxList)2026-11-13 起已放开给有审批权的角色;本页(表单页)只到
// RD_APPROVAL / RD_PROD_INFO 这类**保存即归档**的纸面单,直审在那里没有实际用途
// ⇒ 维持「仅管理员」不变(避免把只有草稿才成立的直审口径开到归档单上)。
const ADMIN_ONLY_ACTIONS = ['审核']
// 两级审批面板(与 PanelxList.DIRECT_AUDIT_BLOCKED / 后端 ButtonService.TWO_LEVEL_PANELS 同口径):
// 直审会一步跨过第二级签核 ⇒ 这两张单连管理员也不给该入口,免得点了才报「走两级审批」。
const DIRECT_AUDIT_BLOCKED_PANELS = ['RD_PROD_INFO', 'RD_SAMPLE_EXT']
function filterGroups(raw) {
  const canApprove = user.isAdmin || user.approvePanels.includes(panelCode.value)
  const auditBlocked = DIRECT_AUDIT_BLOCKED_PANELS.includes(String(panelCode.value))
  return (raw || [])
    .map((g) => {
      let actions = (g.actions || g.items || []).filter((a) => {
        if (a === '审核' && auditBlocked) return false
        return !(!user.isAdmin && ADMIN_ONLY_ACTIONS.includes(a))
      })
      if (!canApprove) actions = actions.filter((a) => !APPROVE_ACTIONS.includes(a))
      return { ...g, actions }
    })
    .filter((g) => (g.actions || []).length > 0)
}

const loading = ref(false)
const saving = ref(false)
/**
 * 转ERP 推送中(2026-11-12 客户报障「转ERP 反应好慢,点了两下就生成两个入库单」)。
 * 表单页的转ERP 与列表页同款:推送期间按钮置灰 + 再点只弹提示。
 * 服务端 KingdeePushService.pushDocument 另有单号级互斥,兜住前端管不到的情况(两个标签页/两台电脑)。
 */
const erpPushing = ref(false)
const payloadCache = ref(null)
const approvalVisible = ref(false)
const approvalNo = ref('')
const selVisible = ref(false)
const impVisible = ref(false)
const impFields = ref([])
const impLabel = ref('明细')
// 物料清单(WLBOM)批量导入:一个产品一张单(2026-10-21,见 BomImportDialog.vue)
const bomImpVisible = ref(false)
const scanVisible = ref(false)
const selCfg = ref(null)

// ---------- 标准库字段(检验项等):下拉候选来自 yj_std_lib;⌄ 打开条目维护 ----------
const stdLibVisible = ref(false)
const stdLibCode = ref('')
const stdLibItem = ref('默认')
const stdLibTarget = ref(null)   // { row, field } —— 「填入」时写回哪一格

function openStdLib(field, row) {
  if (!field?.stdLib) return
  stdLibCode.value = field.stdLib
  stdLibItem.value = field.stdLibItem || '默认'
  stdLibTarget.value = { row, field }
  stdLibVisible.value = true
}
/** 「填入」:把选中的标准库条目写进当前单元格 */
function onStdLibPick(text) {
  const t = stdLibTarget.value
  if (t?.row && t?.field) t.row[t.field.dataName] = text
  stdLibVisible.value = false
}
/** 条目增删/停用后:重拉面板配置,就地刷新同库字段的 options(不重载单据数据,避免冲掉未保存的编辑) */
async function refreshStdLibOptions() {
  const lib = stdLibCode.value
  if (!lib) return
  try {
    const cfg = await engine.getPanelConfig(panelCode.value)
    const next = (cfg?.detail?.tabs || []).flatMap((t) => t.fields || []).filter((f) => f.stdLib === lib)
    const apply = (fields) => {
      for (const f of fields || []) {
        if (f.stdLib !== lib) continue
        const hit = next.find((n) => n.dataName === f.dataName)
        if (hit) f.options = hit.options
      }
    }
    apply(meta.value)
    for (const t of detailDef.value?.tabs || []) apply(t.fields)
  } catch { /* 刷新失败不阻断 */ }
}

// ---------- 拉式选单（配置驱动：selectConfig 定义来源面板/列/字段映射） ----------
const selectVisible = ref(false)
const selectList = ref([])
const selectLoading = ref(false)
const selectRows = ref([])
const selectCrg = ref(null)
const selectCols = computed(() => selectCrg.value?.columns || [])

function selectConfigFor(action = '选单') {
  const payload = payloadCache.value || {}
  const configs = payload.selectConfigs || {}
  if (configs[action]) return configs[action]
  // 后端目前只下发单来源的 selectConfig(不发 selectConfigs),所以「选XX」下拉项此前一律返回 null、
  // 点了只弹「演示环境暂未实现」—— 与「选单」同样回落到 selectConfig(不影响已能工作的路径)。
  if (action === '选单' || action.startsWith('选')) return payload.selectConfig || Object.values(configs)[0]
  return null
}

async function openSelectDialog(cfg = selectConfigFor()) {
  if (!cfg) {
    ElMessage.info('演示环境暂未实现「选单」，界面与 T+ 保持一致')
    return
  }
  selectCrg.value = cfg
  selectVisible.value = true
  selectLoading.value = true
  selectRows.value = []
  try {
    // 对齐 T+ 选单前提：已生效（已审核）且未中止的来源单据
    const condition = { ...(cfg.condition || {}), 单据状态: '已审核' }
    const res = await engine.queryFormDataList({ panelCode: cfg.source, condition, pageNo: 1, pageSize: 100 })
    let rows = res.list || []
    // 来源列表返回单据级行（带 detail）时展开为明细行（对齐 T+ 选单按明细行展示/带出；有 detailRows 配置则保持单据粒度）
    if (!cfg.detailRows && rows.some((r) => r.detail)) {
      const flat = []
      for (const r of rows) {
        const d = r.detail
        const key = cfg.detailKey || (d ? Object.keys(d)[0] : null)
        if (key && Array.isArray(d[key])) {
          d[key].forEach((it, index) => flat.push({
            ...r,
            ...it,
            _sourceFormNo: r['编号'] || r['单据编号'] || r['锭号'] || '',
            _sourceRowNo: index + 1,
          }))
        }
      }
      if (flat.length) rows = flat
    }
    // detailRows 配置时选单粒度=单据（如工序汇报单选生产工单）：按单据编号去重，避免一张多产品单显示多行
    if (cfg.detailRows) {
      const seen = new Set()
      rows = rows.filter((r) => {
        const k = r['单据编号'] || r['编号'] || ''
        if (!k || seen.has(k)) return false
        seen.add(k)
        return true
      })
    }
    selectList.value = rows
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || '来源单据加载失败')
  } finally {
    selectLoading.value = false
  }
}

function confirmSelect() {
  const cfg = selectCrg.value
  if (!cfg) return
  // 表头字段映射（headerMap：from 来源字段 → to 当前表头字段；fixed 为固定值）
  const first = selectRows.value[0] || {}
  for (const m of cfg.headerMap || []) {
    if (m.fixed !== undefined) form[m.to] = m.fixed
    else if (m.from) form[m.to] = first[m.from] ?? form[m.to]
  }
  // 来源单号回填（对齐 T+：来源单据 + 来源单号）
  const sourceNos = [...new Set(selectRows.value.map((r) => r['单据编号'] || r['编号'] || '').filter(Boolean))]
  if (sourceNos.length) {
    if (cfg.sourceNoField) form[cfg.sourceNoField] = sourceNos.join('、')
    // 来源单据:采购入库单 2026-11-11 起把它正名为「来源」并挪到表头末尾(其余面板仍叫「来源单据」),
    // 故按**本面板实际登记的键**写,不写死 —— 写死会让改名那张单的键落不下去(保存时被丢弃)。
    const srcDocKey = ['来源', '来源单据'].find((k) => visibleFormMeta.value.some((f) => f.code === k))
    if (srcDocKey && form[srcDocKey] === undefined && form['匹配来源单号'] === undefined) form[srcDocKey] = cfg.title || '选单'
  }
  // 明细行来源：默认选中行；配置 detailRows 时（如工序汇报单选生产工单）对每个选中单据取工序明细合并（对齐 T+ 选单带出工序行）
  let srcRows = selectRows.value
  if (cfg.detailRows) {
    const extra = []
    for (const r of selectRows.value) {
      const part = cfg.detailRows(r)
      if (Array.isArray(part)) extra.push(...part)
    }
    if (extra.length) srcRows = extra
  }
  // 明细行映射（detailMap：from → to）
  const rows = srcRows.map((r) => {
    const out = {}
    for (const m of cfg.detailMap || []) {
      out[m.to] = r[m.from] ?? ''
    }
    const sourceNo = r._sourceFormNo || r['编号'] || r['单据编号'] || r['锭号'] || sourceNos[0] || ''
    const sourceQtyField = cfg.sourceQuantityField || '数量'
    const targetQtyField = cfg.targetQuantityField || ''
    out['来源面板'] = cfg.source || ''
    out['来源单号'] = sourceNo
    out['来源行号'] = r._sourceRowNo || 1
    out['来源数量'] = targetQtyField && out[targetQtyField] !== undefined
      ? out[targetQtyField]
      : (r[sourceQtyField] ?? 0)
    return out
  })
  if (rows.length && detailDef.value?.tabs?.[0]) {
    const targetTab = detailDef.value.tabs[0]
    detailData[targetTab.key] = rows
  }
  selectVisible.value = false
  ElMessage.success('已带入 ' + rows.length + ' 行明细')
  applyCalc()
}
const status = computed(() => form['单据状态'] || '草稿')
// 再审批撤回后恢复“修改中”，编辑、送审口径与纸面一致。
const canSubmit = computed(() => ['草稿', '修改中'].includes(status.value))
const editable = computed(() => !isEdit.value || canSubmit.value || status.value === '启用' || status.value === '停用')

/** 附件上传闸门(与 PanelxList 同口径 2026-09-20):**凡配了附件列位的单据,已审核/已完成也允许补附件**
 *  (佐证材料,只写附件列与 yj_attachment,不动业务字段;金蝶同步进来的订单本来就是已审核);仅「已作废」禁止 */
const ATTACH_EDIT_PANELS = new Set([
  'PU_ORDER', 'SO_ORDER', 'OUTSOURCE_ORDER', 'WO_ORDER', 'KHDD',
  'QC_RECV', 'QC_INSP', 'QC_RETURN', 'PURCHASE_IN', 'SALE_OUT',
  // 2026-10-18 调拨单/盘点单:与出入库单对齐——留存根/签字单等佐证材料,审核后也要能补
  'TRANSFER', 'STOCKTAKE',
])
const attachEditable = computed(() => {
  if (editable.value) return true
  if (!ATTACH_EDIT_PANELS.has(panelCode.value)) return false
  if (!(form['单据编号'] || form['编号'])) return false
  return status.value !== '已作废'
})

// 金蝶已删除/已作废(2026-11-16 在册核对):红/橙 —— 让人一眼看出"不是我们这边能修改的状态"
const STATUS_TAG = {
  草稿: 'info', 已审核: 'primary', 已完成: 'success', 生产中: 'warning', 已完工: 'success',
  已中止: 'danger', 已关闭: 'info', 金蝶已删除: 'danger', 金蝶已作废: 'warning',
}
function statusTag(s) {
  return STATUS_TAG[s] || 'info'
}

const tabs = computed(() => {
  const d = detailDef.value
  if (!d) return []
  if (Array.isArray(d.tabs)) return d.tabs
  return [{ key: 'detail', label: d.label || '明细', fields: d.fields || [], isRequired: true }]
})

function visibleFields(tab) {
  return (tab.fields || []).filter((r) => !r.hidden)
}

const visibleMeta = computed(() => (meta.value || []).filter((r) => !r.hidden))
/** 附件字段不进表头网格:单独「附件」区渲染,单据存在时常驻上传/查看(同 PanelxList 附件区) */
const visibleAttachMeta = computed(() => visibleMeta.value.filter((r) => isAttach(r)))
const visibleFormMeta = computed(() => visibleMeta.value.filter((r) => !isAttach(r)))
/** 头表附件列位键(附件1..附件6):页面单格聚合,上传按序占第一个空余列位 */
const attachKeys = computed(() => visibleAttachMeta.value.map((r) => r.code))
const attachValues = computed(() => Object.fromEntries(attachKeys.value.map((k) => [k, form[k] || ''])))
function applyAttachSlots(map) {
  Object.entries(map || {}).forEach(([k, v]) => { form[k] = v })
}

function fieldLocked(r) {
  // 锭号：自动编码；仅勾选「是否手工修改单据编码」时草稿可改
  if (r.autoCode) return !(status.value === '草稿' && form['是否手工修改单据编码'])
  // 存货类别：创建后固定，不允许修改
  if (r.code === '类别' && isEdit.value) return true
  return false
}

function isDisabled(action) {
  const s = status.value
  // 转ERP 正在推送中(连金蝶,十几秒很常见):这一次没结束前不许再点 —— 重复点击 = 重复入库
  if (erpClickBlocked(action, erpPushing.value)) return true
  const map = {
    保存: !editable.value,
    保存新增: !editable.value,
    保存为草稿: !editable.value,
    删除: s !== '草稿' || !isEdit.value,
    审核: s !== '草稿' || !isEdit.value,
    弃审: s !== '已审核',
    中止执行: !['已审核', '生产中', '已完工'].includes(s) || !isEdit.value,
    整单中止: !['已审核', '生产中', '已完工'].includes(s) || !isEdit.value,
    草稿: s !== '已中止',
    取消中止: s !== '已中止',
    修改: !['已审核', '生产中', '已完工'].includes(s) || !isEdit.value,
    审批情况: false,
    撤回审批: !showWithdraw.value || withdrawing.value || saving.value,
    提交审批: !canSubmit.value || !isEdit.value,
    审批通过: !['审批中', '待二级审批'].includes(s) || !isEdit.value,
    审批驳回: !['审批中', '待二级审批'].includes(s) || !isEdit.value,
    扫描填单: false,
    // 多仓库入库(2026-11-17):只在"已保存的草稿"上可用 —— 拆行按行 id 动库,新单还没 id
    仓位分单: !['已审核','已归档','已生效'].includes(s) || form['是否已转ERP'] !== '是' || !form['ERP单号'],
    多仓库入库: s !== '草稿' || !isEdit.value || !editable.value,
  }
  // 2026-08-25：所有「生成XX」生单按钮统一仅已审核可用（对齐 T+：已审核才能选择生单）
  // 2026-09-20：去掉残留的「生产中」档(状态推导无此档,全库无此值),与后端 PushGenerateHandler 的「仅已审核」一致
  if (map[action] === undefined && action.startsWith('生成')) {
    return s !== '已审核' || !isEdit.value
  }
  return map[action] === true
}

/**
 * 灰按钮「为什么不能点」(2026-10-13,与列表页 PanelxList.warnDisabled 同口径):
 * 原来 isDisabled 命中就静默 return,用户点了没反应只当按钮坏了。
 * ⚠ 纯解释:只读既有 editable/status,**不新增也不放松门禁**。
 */
function disabledReason(action) {
  const s = status.value
  // 转ERP 推送中:说清"正在推,别重复点"(否则只是灰着,用户以为按钮坏了)。
  // 必须排在 saving 之前 —— 转ERP 也走 saving 那套 finally,不排前面只会说成"正在保存"
  if (erpClickBlocked(action, erpPushing.value)) return tt(ERP_BUSY_KEY)
  if (saving.value) return tt('正在保存，请稍候')
  // 新增态还没建单:审核/弃审/删除/修改都点不动,原因不是状态而是「这张单还不存在」
  if (!isEdit.value) return tt('该单据尚未保存') + '，' + '「' + tt(action) + '」' + tt('不可用')
  const stText = s ? tt(String(s)) : tt('未知')
  // 保存类:editable 为假 = 已建单且状态不是 草稿/启用/停用(与 editable 同一判据)
  if (['保存', '保存为草稿', '保存新增'].includes(action)) return tt('单据状态') + '：' + stText + '，' + tt('仅草稿可编辑')
  if (action.startsWith('生成')) return tt('单据状态') + '：' + stText + '，' + tt('仅已审核可生单')
  return tt('单据状态') + '：' + stText + '，' + '「' + tt(action) + '」' + tt('不可用')
}

/** 防刷屏:同一句话 2s 内只弹一次,ElMessage 再按内容合并成一条带计数 */
let lastDisabledTip = ''
let lastDisabledTipAt = 0
function warnDisabled(action) {
  const text = disabledReason(action)
  if (!text) return
  const now = Date.now()
  if (text === lastDisabledTip && now - lastDisabledTipAt < 2000) return
  lastDisabledTip = text
  lastDisabledTipAt = now
  ElMessage.warning({ message: text, grouping: true })
}

function isText(r) {
  return !r.dataType || r.dataType === '文本' || r.dataType === 'STRING'
}
function isAttach(r) {
  return r.dataType === '附件'
}
function isNumber(r) {
  return ['小数', '整数', 'Decimal', 'Long', 'Integer', 'Double'].includes(r.dataType)
}
function isDate(r) {
  return ['日期', '时间', 'DATE', 'DateTime', 'Date'].includes(r.dataType)
}
function isBool(r) {
  return ['是否', 'Boolean', 'BOOL'].includes(r.dataType)
}
function isSelect(r) {
  return r.dataType === '下拉框' || r.dataType === '参照'
}
/** 「多行文本」字段类型:明细网格里渲染成可自撑高的多行框(见 §5 字段与参照) */
function isMultiline(r) {
  return String(r?.dataType || '') === '多行文本'
}
/**
 * ⚠ 「多行文本」**只在明细网格生效**,表头位保持单行。
 *   原因:`place='header,detail'` 的字段(三张检验单的 处理方式/备注 就是)是**一行 yj_field
 *   同时供表头与明细**,若表头也渲染多行框,一屏 4 列的表头网格会被一个 6 行高的框撑开、
 *   下面整排字段(执行标准/单据状态/审核人…)被推下去留一大块空白(2026-10-15 实测截图)。
 *   用户口径本来也只说「明细行文字过长时多行显示」⇒ 范围收在明细,表头不动。
 */

// ---------- 参照字段弹窗选择（开发约束十一-1：能对应基础档案的字段弹窗拉取勾选导入） ----------
const refVisible = ref(false)
const refPick = ref(null)

/* ── 采购入库单:工具栏「多仓库入库」(2026-11-17 用户口径,第三轮) ──
   用户原话:「写法还是改成有个多仓库入库按钮(在顶部)。点击后和生单一样的界面。
     然后每行明细的头部有个下拉扩展的倒三角,点一下就多出一行明细来。但是总数量不超过最大数量。」
   前两轮的做法(操作列拆分图标 / 仓库格子多选弹窗)都按用户口径撤掉了;
   现在入口只有这一颗工具栏按钮,明细拆分全在弹窗里做(PurInMultiWhDialog)。 */
const purInMultiWhVisible = ref(false)

const finishBinNo = ref('')
function openPurInMultiWh() {
  if (!editable.value || !isEdit.value) {
    ElMessage.warning(tt('请先保存单据，再拆分仓库'))
    return
  }
  purInMultiWhVisible.value = true
}

/** 当前单据的明细行(弹窗按这份数据展开仓库子行;拆完重载单据) */
const purInDetailRows = computed(() => {
  const key = tabs.value?.[0]?.key
  return key ? (detailData[key] || []) : []
})

async function onPurInMultiWhSaved() {
  await load()
}

function isRef(r) {
  return r.dataType === '参照' && (r.ref || r.refPanel)
}

function refText(r, v) {
  if (v === undefined || v === null || v === '') return ''
  const t = engine.refLabelOf(r, v)
  return t === null || t === undefined ? String(v) : t
}

function drRefText(dr, row) {
  return refText(dr, row[dr.dataName])
}

function openRefPick(r) {
  if (!editable.value || fieldLocked(r)) return
  refPick.value = { field: r, kind: 'header', code: r.code, mode: 'header' }
  refVisible.value = true
}

function detailRefConfig(dr) {
  return dr.ref || dr
}

function detailRefTrigger(dr) {
  const r = detailRefConfig(dr)
  return r.trigger || r.refTrigger || 'click'
}

function detailRefEnabled(dr) {
  if (!editable.value || dr.computed) return false
  const r = detailRefConfig(dr)
  const statuses = r.statuses || r.refStatuses
  return !Array.isArray(statuses) || statuses.length === 0 || statuses.includes(status.value)
}

/**
 * 明细参照格的悬停提示:
 * · 采购入库单的「仓库」→ 说明"可以选多个仓库,勾多个就把这行拆成多行";
 * · 其它参照字段保持原口径(双击触发的存货参照才提示双击)。
 */
function detailRefHint(dr) {
  if (!detailRefEnabled(dr)) return ''
  return detailRefTrigger(dr) === 'dblclick' ? '双击选择存货' : ''
}

function openDetailRef(dr, row, tab, trigger = 'click') {
  if (!detailRefEnabled(dr) || detailRefTrigger(dr) !== trigger) return
  refPick.value = { field: dr, kind: 'detail', row, tab, mode: 'detail' }
  refVisible.value = true
}

async function onRefConfirm(rows) {
  const p = refPick.value
  if (!p || !rows.length) return
  const r = p.field
  const rp = refConfigOf(r)
  const refField = rp.field || rp.refField
  const multi = !!(rp.multi || rp.refMulti)
  const vals = rows.map((x) => x[refField])
  if (p.kind === 'header') {
    form[p.code] = multi ? vals.join('、') : vals[0]
    applyRefCarry(form, rows[0] || {}, rp, p.code)
  } else {
    const row = p.row
    const tab = p.tab
    const changedRows = []
    const applyMap = (target, srcRow) => applyRefCarry(target, srcRow, rp, r.dataName)
    const rillRow = (target, srcRow) => {
      target[r.dataName] = srcRow[refField]
      applyMap(target, srcRow)
      changedRows.push(target)
    }
    // 明细行参照：勾选 N 行一次导入 → 当前行填第一行，其余每行生成一条明细（含 refMap 带出）
    rillRow(row, rows[0] || {})
    if (rows.length > 1 && tab) {
      for (let i = 1; i < rows.length; i++) {
        const nr = addDetailRow(tab)
        rillRow(nr, rows[i])
      }
    }
    await engine.fillCurrentStock(changedRows)
  }
  refVisible.value = false
  applyCalc()
  ElMessage.success(`已导入 ${rows.length} 行${await engine.refPanelName(r)}数据`)
}

function rmtTime(t) {
  if (!t) return '-'
  if (typeof t === 'number') return new Date(t).toLocaleString('zh-CN', { hour12: false })
  const s = String(t)
  return s.length > 10 ? s.slice(0, 19).replace('T', ' ') : s
}

// 明细数据：材料明细在选中产成品时只显示归属于该产成品的行（按材料行自身 子件BOM=产品编码 的存储值）
function tabData(tab) {
  const rows = detailData[tab.key] || []
  if (tab.key === 'materials' && selectedProduct.value) {
    const byBom = rows.filter((m) => m['子件BOM'] === selectedProduct.value)
    if (byBom.length) return byBom
    return rows
  }
  return rows
}

function prodRowCls({ row }) {
  return selectedProduct.value && row['产品编码'] === selectedProduct.value ? 'prod-selected' : ''
}

// 捕获阶段监听：点产成品明细行触发联动（材料明细按 子件BOM 存储值过滤）
async function onTableClickCapture(tab, e) {
  if (!e || !e.target || !e.target.closest) return
  const tr = e.target.closest('tr')
  if (!tr) return
  // 主表与固定列（序号列 fixed=left）都可能触发：两种 body 容器都支持
  const body = tr.closest('.el-table__body-wrapper') || tr.closest('.el-table__fixed-body-wrapper')
  const rows = body ? [...body.querySelectorAll('tbody tr')] : []
  const idx = rows.indexOf(tr)
  if (tab.key !== 'products') return
  const row = (detailData['products'] || [])[idx]
  if (!row || !row['产品编码']) return
  selectProduct(row['产品编码'])
}

// row-click 兜底：普通单元格点击走此路径（控件内点击被 el-select 等吞掉时由捕获阶段补上）
function onRowClickDetail(tab, row) {
  if (tab.key === 'products' && row && row['产品编码'] && row['产品编码'] !== selectedProduct.value) {
    selectProduct(row['产品编码'])
  }
}

// 选中产成品：行高亮 + 材料明细按自身 子件BOM=产品编码 的存储值过滤（纯本地数据,无外部取数）
function selectProduct(code) {
  selectedProduct.value = code
}

function tabHint(tab) {
  if (tab.key === 'materials') return '需用数量 = 定额需用数量 × 产品数量 ÷ 定额生产数量；计划数量 = 需用数量 + 损耗数量（损耗数量手工录入）'
  if (tab.key === 'processes') return '金额 = 计划数量 × 工价；行「手工完工」用于工序级完工；展开行维护本工序材料'
  if (tab.key === 'products') return '产品数量为工单生产数量，材料明细按此数量展开定额'
  return ''
}

function addDetailRow(tab) {
  const rows = detailData[tab.key] || (detailData[tab.key] = [])
  // 新行默认值统一走 blankRowOf(2026-11-17):必填的数量字段留空、非必填的才预填 0
  const row = blankRowOf(tab.fields)
  if (tab.subTable) row['子表材料'] = []
  // 材料明细：新增行自动归属当前选中的产成品（子件BOM=产品编码），保证联动过滤精确
  if (tab.key === 'materials' && selectedProduct.value) row['子件BOM'] = selectedProduct.value
  rows.push(row)
  return row
}

function addSubRow(row, tab) {
  if (!row['子表材料']) row['子表材料'] = []
  const sr = blankRowOf(tab.subTable.fields)
  row['子表材料'].push(sr)
}

// ---------- 表达式计算链 ----------

function num(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function productQty(data = detailData) {
  const rows = data.products || []
  return rows.reduce((s, r) => s + num(r['数量']), 0)
}

function applyCalc(data = detailData) {
  for (const tab of tabs.value) {
    const rows = data[tab.key] || []
    // 「产品数量」= 产成品明细的合计数量,是这些公式的额外变量(不写回行)
    const extraVars = { 产品数量: productQty(data) }
    for (const row of rows) {
      if (tab.key === 'processes') {
        row['工序行码'] = `GX${String(num(row['加工顺序']) || rows.indexOf(row) + 1).padStart(3, '0')}`
      }
      // 求值口径统一在 @core/panel/calcRules(与后端 CalcRuleService 同一份规则、同一个守卫)
      applyCalcRules(tab.calc, row, extraVars)
    }
  }
}

watch(detailData, applyCalc, { deep: true })

// ---------- 明细字段联动 ----------

/**
 * 明细格只读判定(2026-12-03):只锁「由工单行带入」的工序报工产品字段。
 * ⚠ 不能把后端按 yj_field.editable=0 下发的 readonly 一律当真 —— 报工单的「工单行号 / 批次号」
 *   在元数据里也是 editable=0,但现场必须能手填(用户口径「填写生产工单号和工单行号后带入产品信息」)。
 */
function drLocked(dr) {
  return panelCode.value === 'WO_REPORT' && ['产品编码', '产品名称', '产品规格'].includes(dr.dataName)
}

async function onDetailChange(dr, row, tab) {
  // 工序报工(2026-12-03 用户口径):填「工单号 + 工单行号」后把该工单行的产品编码/名称/规格带进本行,
  //   生产线空着时也带上排产线。取数走 /px/workReport/lineInfo(与后端保存时 stampProductInfo 同一口径)。
  if (panelCode.value === 'WO_REPORT' && ['工单号', '工单行号'].includes(dr.dataName)) {
    // 换了工单或行号 ⇒ 旧产品信息先清掉,否则新行解析失败时会留着上一行的产品(误导 + 可能落库)
    row['产品编码'] = ''
    row['产品名称'] = ''
    row['产品规格'] = ''
    await fillWoReportProduct(row)
    return
  }
  if (['存货编码', '存货名称', '产品编码', '产品名称', '材料编码', '材料名称', '仓库', '预出仓库', '出库仓库'].includes(dr.dataName)) {
    try { await engine.fillCurrentStock(row) } catch (error) { ElMessage.error(engine.errMsg(error) || '现存量刷新失败') }
  }
}

/**
 * 工序报工明细:按 工单号 + 工单行号 取该行产品信息并回填(空值不覆盖)。
 * 行号为空时按工单第一行带(与后端 lineInfo 的缺省一致);带不进来不提示 ——
 * 保存时后端 stampProductInfo 会再按同一口径补一次,不影响落库。
 */
async function fillWoReportProduct(row) {
  const wo = String(row['工单号'] || '').trim()
  if (!wo) return
  const xc = Number(row['工单行号'] || 0)
  try {
    const res = await request.get('/px/workReport/lineInfo', { params: { woNo: wo, line: xc > 0 ? xc : undefined } })
    const d = res?.data || {}
    for (const k of ['产品编码', '产品名称', '产品规格']) {
      const v = d[k]
      if (v !== undefined && v !== null && String(v).trim() !== '') row[k] = v
    }
    if (!String(row['生产线'] || '').trim() && d['生产线']) row['生产线'] = d['生产线']
  } catch { /* 只读带出,失败静默(保存时后端兜底) */ }
}

async function refreshTabCurrentStock(tab) {
  try {
    const count = await engine.fillCurrentStock(detailData[tab.key] || [])
    ElMessage.success(`已按库存状况表刷新 ${count} 行现存量`)
  } catch (error) {
    ElMessage.error(engine.errMsg(error) || '现存量提取失败')
  }
}

// ---------- 汇总 ----------

function summaryRows(tab) {
  const items = tab.summaryItems || []
  const rows = detailData[tab.key] || []
  return items.map((it) => {
    // 汇总值位数跟明细走(2026-10-03:原先恒 2 位,明细 decimal(18,4) 的 4 位被砍)
    const v = sumKeepScale(rows.map((r) => r[it.field])) ?? 0
    return { label: it.label, value: v }
  })
}

// 明细网格合计行（对齐 T+ 网格底部合计）
function summarize({ columns }, tab) {
  const rows = tabData(tab)
  const sums = ['合计']
  for (let i = 1; i < columns.length; i++) {
    const col = columns[i]
    if (!col) continue
    const label = String(col.label || '')
    if (i === columns.length - 1) {
      sums.push('')
      continue
    }
    const field = (tab.fields || []).find((r) => r.dataName === label)
    if (field && (field.dataType === '小数' || field.dataType === '整数')) {
      // 位数跟本列明细走(decimal(18,4) 的明细不再被合计砍成 2 位,见 @core/panel/sumTotals)
      sums.push(sumKeepScale(rows.map((r) => r[label])) ?? 0)
    } else {
      sums.push('')
    }
  }
  return sums
}

// ---------- 校验 / 加载 / 按钮 ----------

/**
 * 校验失败时把「缺必填」的那一栏滚到视野中央并闪烁(2026-10-19 用户报障:
 *   「出货检验计划表出现标题不能为空,但是未提示哪一个数据未填」)。
 *
 * 背景:PanelxList 早就给列表页做过同类定位(见其 focusMissingField / 文书类 focusField),
 * 但**表单页(PanelxForm)一直只返回文案**、不做定位 —— 而 RD_INSP_PLAN 这类面板的表单
 * 有 18 个字段、「标题」又在最上面一排,用户看到提示不知道指的是哪一栏。
 *
 * 定位纯属锦上添花:**拿不到 DOM 就静默跳过**,绝不改变校验结果、提示文案或保存流程。
 * @param {string} code 字段数据键(= form 的键,中文)
 */
function focusMissingField(code) {
  if (!code) return
  nextTick(() => {
    try {
      const hit = Array.from(document.querySelectorAll('.fields .field'))
        .find((el) => el.dataset && el.dataset.code === code)
      if (!hit) return
      hit.scrollIntoView({ behavior: 'smooth', block: 'center' })
      hit.classList.add('field-blink')
      setTimeout(() => hit.classList.remove('field-blink'), 3200)
      // 顺带把焦点放到那一栏的输入框里,键盘用户直接能打字
      const inp = hit.querySelector('input, textarea')
      if (inp && !inp.disabled) inp.focus({ preventScroll: true })
    } catch { /* 定位失败不影响校验 */ }
  })
}

function validate() {
  for (const r of visibleMeta.value) {
    if (panelCode.value === 'RD_APPROVAL' && r.code === '文档编号') continue
    if (r.isNotNull && (form[r.code] === undefined || form[r.code] === null || String(form[r.code]).trim() === '')) {
      // 先定位再返回提示:用户才看得到要填哪一栏(定位失败无副作用)
      focusMissingField(r.code)
      return `${r.name}不能为空`
    }
  }
  for (const tab of tabs.value) {
    if (tab.isRequired && !(detailData[tab.key] || []).length) return `请至少添加一行${tab.label}`
  }
  return ''
}

async function load() {
  // 缓存实例(不是前台页签)不取数:panelCode/code 都是路由派生值,取回来的是别人页签的单据
  if (!isFrontPage()) return
  loading.value = true
  try {
    const configPromise = engine.getPanelConfig(panelCode.value).catch(() => null)
    let payload
    if (isEdit.value) {
      payload = await engine.getFormDescriptor({ panelCode: panelCode.value, code: code.value })
    } else {
      payload = await engine.getNewFormPermMatrix({ panelCode: panelCode.value, operationName: operationName.value })
    }
    Object.keys(detailData).forEach((k) => delete detailData[k])
    const dd = payload.detailData
    if (Array.isArray(dd)) detailData.detail = dd
    else if (dd && typeof dd === 'object') Object.assign(detailData, dd)
    Object.keys(form).forEach((k) => delete form[k])
    Object.assign(form, payload.data || {})
    meta.value = payload.meta || []
    detailDef.value = payload.detail || null
    // 参照字段双模检查(≤20 弹窗,>20 下拉)
    const refFields = (meta.value || []).filter(isRef)
    for (const rf of refFields) checkRefMode(rf)
    const panelConfig = await configPromise
    const panelMetadata = panelConfig?.metadata || payload.metadata || {}
    const configuredGroups = payload.buttonGroups?.length
      ? payload.buttonGroups
      : panelMetadata.buttonGroups
    groups.value = filterGroups(ensureScanFillAction(configuredGroups, panelMetadata))
    payloadCache.value = payload
    const firstTab = tabs.value.find((t) => t.type !== 'summary')
    if (firstTab && !activeTab.value) activeTab.value = firstTab.key
    for (const t of tabs.value) {
      if (!subActive[t.key]) subActive[t.key] = 'detail'
    }
    applyCalc()
    // 产成品→材料联动：默认不选中（点击产成品明细行才过滤材料明细），加载后重置
    selectedProduct.value = null
    // 页签标题 = 面板名-单据号（新单显示 面板名-新增），便于多单据区分（弹窗嵌入模式跳过）
    if (!props.embedded) {
      const no = isEdit.value ? (form['单据编号'] || form['锭号'] || form['编号'] || '') : '新增'
      // 复用顶部 tabsStore。只写**本实例自己**那个页签,且必须仍是前台页签 ——
      // 缓存实例按 route.path 找人,会把别人的页签改成自己的名字(2026-11-11 名字横跳)
      if (isFrontPage()) {
        const cur = tabsStore.tabs.find((x) => x.path === ownPath.value)
        if (cur) cur.title = (payload.panelName || '表单') + '-' + no
        // 页面标题 = 真实面板名（路由 meta.title 是通用占位，配置加载后覆盖）
        document.title = (payload.panelName || '表单') + ' · YINJIA-MES'
      }
    }
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || '加载失败')
    back()
  } finally {
    loading.value = false
  }
}

async function onButton(action) {
  // 2026-08-25：灰按钮（disabled）点击不执行；
  // 2026-10-13：改为「不执行 + 说清为什么点不动」(与列表页同口径)
  if (isDisabled(action)) { warnDisabled(action); return }
  if (action === '撤回审批') return withdrawApproval()
  const target = isApprovalDecision(action) ? approvalTarget(panelCode.value, form) : null
  // 转ERP 未结束前再点一律拦下(2026-11-12 客户报障「点两下生成两个入库单」);
  // isDisabled 已置灰,这里再拦一道防"置灰样式还没刷新就被连点"的竞态。
  if (erpClickBlocked(action, erpPushing.value)) { ElMessage.warning(tt(ERP_BUSY_KEY)); return }
  if (APPROVE_ACTIONS.includes(action) && !user.isAdmin && !user.approvePanels.includes(panelCode.value)) {
    return ElMessage.warning('当前角色无审批权限')
  }
  // 多仓库入库(2026-11-17 用户口径):工具栏按钮 → 整单明细 + 每行 ▾ 展开仓库子行的分配界面
  if (action === '仓位分单' && panelCode.value === 'FINISH_IN') {
    finishBinNo.value = form['单据编号'] || form['编号']
    return
  }
  if (action === '多仓库入库') {
    openPurInMultiWh()
    return
  }
  if (action === '扫描填单') {
    if (!editable.value) {
      try {
        await ElMessageBox.confirm(
          tt('当前单据不可编辑，扫描结果将保存为一张新草稿。'),
          tt('扫描填单'),
          { confirmButtonText: tt('继续扫描'), cancelButtonText: tt('取消'), type: 'warning' },
        )
      } catch (error) {
        return
      }
    }
    scanVisible.value = true
    return
  }
  if (action === '修改') {
    ElMessage.info(isEdit.value ? '当前单据已处于编辑状态' : '请先打开单据后再修改')
    return
  }
  if (action === '放弃' || action === '取消') {
    back()
    return
  }
  // Excel 导入：识别当前主明细 tab 字段，导入后追加明细行
  if (action === '导入') {
    // 物料清单(WLBOM)= 一个产品一张单的批量导入(2026-10-21),不能走通用「追加到当前单」:
    // Excel 里每行都带物料编码,要按产品**分组建单**,故走专用对话框 BomImportDialog。
    // 注意 WLBOM 的菜单入口打开的是**表单页**(PanelxForm),不是列表页,
    // 所以这里必须也拦一道,只改 PanelxList 的话按钮点了没反应(2026-10-21 实测踩到)。
    if (panelCode.value === 'WLBOM') {
      bomImpVisible.value = true
      return
    }
    const tab = tabs.value[0]
    if (!tab) return ElMessage.warning('该面板无明细可导入')
    impFields.value = (tab.fields || []).filter((f) => !f.hidden)
    impLabel.value = tab.label || '明细'
    impVisible.value = true
    return
  }
  // 拉式选单（配置驱动：selectConfig.generateButton 存在 → 新弹窗直接生单；否则旧带入流程）
  if (action === '选单' || action.startsWith('选')) {
    const sc = selectConfigFor(action)
    if (sc) {
      if (sc.generateButton) {
        selCfg.value = sc
        selVisible.value = true
      } else {
        openSelectDialog(sc)
      }
      return
    }
    ElMessage.info('演示环境暂未实现「选单」，界面与 T+ 保持一致')
    return
  }
  if (action === '新增') {
    if (isEdit.value && status.value === '草稿') {
      try {
        await ElMessageBox.confirm(tt('当前单据尚未保存，切换新增将丢弃修改，是否继续？'), tt('提示'), { type: 'warning' })
      } catch (e) {
        return
      }
    }
    router.replace({ path: `/panelx/form/${panelCode.value}`, query: { operationName: operationName.value } })
    return
  }
  if (action === '删除') {
    try {
      await ElMessageBox.confirm(`确认删除单据 ${form['单据编号'] || form['锭号'] || form['编号']}？`, '提示', { type: 'warning' })
    } catch (e) {
      return
    }
  }
  // 人工审核：确认弹窗 + 审核意见（选填）；审核人取当前登录人（后端从 JWT 取）
  let auditOpinion = ''
  if (action === '审核') {
    // 已审核过的单据不允许再次审核，也不允许补填审批意见；
    // 2026-11-13 与列表页同口径:可审的是「没提交审批」的两档(草稿 / 修改中)
    const stNow = String(status.value || '')
    if (!['草稿', '修改中'].includes(stNow)) {
      return ElMessage.warning(['审批中', '待二级审批'].includes(stNow)
        ? tt('该单已提交审批：请用「审批通过」完成审批')
        : tt('仅草稿状态可审核，已审核单据不允许再次审核'))
    }
    const no = form['单据编号'] || form['锭号'] || form['编号'] || ''
    try {
      const { value } = await ElMessageBox.prompt(
        tt('单据：{no}（当前状态：{st}）').replace('{no}', no).replace('{st}', tt(stNow)),
        tt('人工审核确认'),
        { confirmButtonText: tt('确认审核'), cancelButtonText: tt('取消'), inputType: 'textarea', inputPlaceholder: tt('审核意见（选填）') }
      )
      auditOpinion = value || ''
    } catch (e) {
      return
    }
  } else if (action === '弃审') {
    if (status.value !== '已审核') return ElMessage.warning(tt('仅已审核状态可弃审'))
    // 已转过 ERP 的单据弃审:确认框里把"先去金蝶删掉那张"说清(2026-11-12 用户口径:
    // 弃审→审核→重推是正常流程,MES 改错就靠它;但旧单不清就会在金蝶留两张)
    const erpNo = String(form['ERP单号'] || '').trim()
    const pushed = String(form['是否已转ERP'] || '') === '是' || erpNo !== ''
    try {
      await ElMessageBox.confirm(
        pushed
          ? tt(ERP_UNAUDIT_WARN).replace('{no}', erpNo || '—')
          : tt('确认弃审该单据？弃审后需重新审核。'),
        tt('弃审确认'), { type: 'warning' },
      )
    } catch (e) {
      return
    }
  }
  // 审批流：提交审批/审批通过（确认+意见）、审批驳回（意见必填）、审批情况（历史弹窗）
  let approvalOpinion = ''
  if (action === '提交审批' || action === '审批通过') {
    if (action === '提交审批' && !canSubmit.value) return ElMessage.warning(tt('仅草稿或修改中状态可提交审批'))
    if (action === '审批通过' && status.value !== '审批中') return ElMessage.warning(tt('仅审批中状态可审批通过'))
    const no = form['单据编号'] || form['锭号'] || form['编号'] || ''
    try {
      const { value } = await ElMessageBox.prompt(
        tt('单据：{no}（当前状态：{st}）').replace('{no}', no).replace('{st}', status.value),
        tt('{action}确认').replace('{action}', tt(actionCaption(panelCode.value, action))),
        { confirmButtonText: tt('确认{n}').replace('{n}', tt(actionCaption(panelCode.value, action))), cancelButtonText: tt('取消'), inputType: 'textarea', inputPlaceholder: tt(action === '审批通过' ? '审批意见（选填）' : '提交说明（选填）') }
      )
      approvalOpinion = value || ''
    } catch (e) {
      return
    }
  } else if (action === '审批驳回') {
    if (status.value !== '审批中') return ElMessage.warning(tt('仅审批中状态可审批驳回'))
    const no = form['单据编号'] || form['锭号'] || form['编号'] || ''
    try {
      const { value } = await ElMessageBox.prompt(
        tt('单据：{no}（当前状态：审批中）\n驳回必须填写审批意见').replace('{no}', no),
        tt('审批驳回确认'),
        { confirmButtonText: tt('确认驳回'), cancelButtonText: tt('取消'), inputType: 'textarea', inputPlaceholder: tt('驳回原因（必填）'), inputValidator: (v) => (v && v.trim() ? true : tt('驳回必须填写审批意见')) }
      )
      approvalOpinion = value || ''
    } catch (e) {
      return
    }
  } else if (action === '审批情况') {
    approvalNo.value = form['编号'] || form['单据编号'] || form['锭号'] || ''
    approvalVisible.value = true
    return
  }
  if (['保存', '保存为草稿', '保存新增'].includes(action)) {
    const msg = validate()
    if (msg) return ElMessage.warning(msg)
  }
  if (action === '刷新') {
    await load()
    return
  }
  saving.value = true
  // 转ERP 推送期间置"进行中":按钮随即置灰(见 isDisabled/disabledReason),连点不会发第二次请求
  if (action === '转ERP') erpPushing.value = true
  try {
    const rd = { ...form }
    if (target) {
      delete rd.审批版本
      Object.assign(rd, approvalIdentity(target, panelCode.value, form))
    }
    if (tabs.value.length) rd.detail = { ...detailData }
    if (auditOpinion !== '') rd['审核意见'] = auditOpinion
    if (approvalOpinion !== '') rd['审批意见'] = approvalOpinion
    const res = await engine.callButton({
      panelCode: panelCode.value,
      buttonName: action,
      formData: rd,
      buttonParam: isEdit.value ? { code: form['编号'] } : {},
      // 转ERP 连金蝶(取 token + 保存),默认 15 s 会把"推送成功但慢"错报成失败(见 erpOutcome.js)
      ...(action === '转ERP' ? { timeoutMs: ERP_CALL_TIMEOUT_MS } : {}),
    })
    // 推式生单结果：直接跳转目标面板列表页（不弹窗、不新开标签页），新单按创建时间倒序显示在第一张（草稿内联可编辑）
    if (res?.gotoPanel) {
      if (props.embedded) {
        emit('saved', res)
        return
      }
      if (res.gotoPanel === 'WORK_ORDER_LIST') {
        // 单轨(2026-09-26):生产工单落 plang,前往生产工单列表页(独立路由,非 panelx 面板)
        ElMessage.success(`已生成生产工单：${(res['编号清单'] || [res['编号']]).join('、')}`)
        tabsStore.close(ownPath.value)
        router.push('/prod/plan/workOrderList')
        tabsStore.open({ path: '/prod/plan/workOrderList', title: '生产工单' })
        return
      }
      ElMessage.success(`已生成${res.gotoPanel}：${res['编号']}，请在列表页继续填写`)
      const targetPath = `/panelx/list/${res.gotoPanel}`
      tabsStore.close(ownPath.value) // 关闭当前源表单页签（页签被目标面板替换）
      router.push(targetPath)
      tabsStore.open({ path: targetPath, title: res.gotoPanel })
      return
    }
    // ⚠ 2026-11-04 修(用户报障「陈秀丽账号删除单据时显示删除成功了,但实际上还没有删除成功」):
    //   文件类面板的「删除」对**非管理员、非草稿**单据**不会真删** —— 服务端
    //   ButtonService.deleteDocFile 只落一条「删除申请」(yj_doc_status.deleting='Y'),
    //   等管理员审批通过才作废。此前这里无条件弹「「删除」成功」⇒ 用户以为删掉了。
    //   判据只认服务端回写的真实状态,文案口径见 core/views/deleteOutcome.js(有单测)。
    if (action === '删除') {
      const o = deleteOutcome(res?.['单据状态'])
      const msg = tt(o.key) + (o.fallback ? o.fallback : '')
      ElMessage[o.level](msg)
    } else if (action === '转ERP') {
      // 2026-11-09 用户报障「已转的还能再转、一直显示执行成功」:服务端对已转单据**不重复推送**,
      // 只回一句「该单据已转入ERP」,这里原来无条件报成功 ⇒ 要按 core/views/erpOutcome.js 的口径提示。
      const o = erpOutcome(res)
      if (o.already) ElMessage.warning(erpOutcomeText(o, tt))
      else ElMessage.success(panelCode.value === 'WO_REPORT' && action === '提交审批' ? tt('报工已提交并生效') : `「${action}」成功`)
    } else {
      ElMessage.success(panelCode.value === 'WO_REPORT' && action === '提交审批' ? tt('报工已提交并生效') : `「${action}」成功`)
    }
    if (target || action === '提交审批') {
      await load()
      return
    }
    if (action === '新增流程' && !isEdit.value) {
      back()
      return
    }
    if (action === '保存新增') {
      router.replace({ path: `/panelx/form/${panelCode.value}`, query: { operationName: operationName.value } })
    } else if (['保存', '保存为草稿', '删除', '审核', '弃审', '中止执行', '整单中止', '草稿', '取消中止'].includes(action)) {
      if (action === '删除') {
        back()
      } else if (isEdit.value && res?.['编号']) {
        await load()
      } else {
        back()
      }
    }
  } catch (e) {
    // 转ERP 超时 ≠ 失败(金蝶侧慢;服务端可能已推完),提示先刷新确认,别弹英文 timeout
    const erpFail = action === '转ERP' ? erpFailureOutcome(e) : { key: '' }
    if (erpFail.key) { ElMessage.warning(tt(erpFail.key)); return }
    const msg = patrolError(approvalError(engine.errMsg(e), tt), tt) || '按钮执行失败'
    if (msg.includes('演示环境暂未实现')) ElMessage.info(msg)
    else ElMessage.error(msg)
  } finally {
    saving.value = false
    // 无论成败都要放开:卡在 true 会让转ERP 按钮永久点不动
    if (action === '转ERP') erpPushing.value = false
  }
}

function normalizeScanData(payload) {
  const header = {}
  const fields = new Map(visibleMeta.value.map((field) => [field.code || field.dataName || field.name, field]))
  for (const [key, value] of Object.entries(payload?.header || {})) {
    const field = fields.get(key)
    if (!field || field.hidden || field.computed || field.autoCode || fieldLocked(field)) continue
    header[key] = value
  }

  const detail = {}
  const tabMap = new Map(tabs.value.map((tab) => [tab.key, tab]))
  for (const [tabKey, rows] of Object.entries(payload?.detail || {})) {
    const tab = tabMap.get(tabKey)
    if (!tab || !Array.isArray(rows)) continue
    const writable = new Set((tab.fields || [])
      .filter((field) => !field.hidden && !field.computed)
      .map((field) => field.dataName || field.code || field.name))
    const recognizedRows = rows.map((row) => Object.fromEntries(
      Object.entries(row || {}).filter(([key]) => writable.has(key)),
    ))
    detail[tabKey] = recognizedRows
  }
  return { header, detail }
}

async function onScanApply(payload) {
  const recognized = normalizeScanData(payload)
  if (!editable.value) {
    let draftNo = ''
    try {
      const created = await engine.callButton({
        panelCode: panelCode.value,
        buttonName: '保存',
        formData: {},
        buttonParam: {},
      })
      draftNo = created?.['编号'] || created?.formNo || ''
      if (!draftNo) throw new Error('未返回单据编号')

      const descriptor = await engine.getFormDescriptor({ panelCode: panelCode.value, code: draftNo })
      const detail = { ...(descriptor.detailData || {}) }
      for (const [tabKey, rows] of Object.entries(recognized.detail)) {
        detail[tabKey] = payload?.detailMode === 'append'
          ? [...(detail[tabKey] || []), ...rows]
          : rows
      }
      applyCalc(detail)
      await engine.callButton({
        panelCode: panelCode.value,
        buttonName: '保存',
        formData: { ...(descriptor.data || {}), ...recognized.header, detail },
        buttonParam: { code: draftNo },
      })

      ElMessage.success(`识别数据已保存为新草稿 ${draftNo}`)
      if (props.embedded) {
        emit('saved', { ...created, focus: draftNo })
      } else {
        await router.replace({
          path: `/panelx/form/${panelCode.value}`,
          query: { ...route.query, code: draftNo },
        })
      }
      return
    } catch (error) {
      const prefix = draftNo ? `已创建空草稿 ${draftNo}，但` : ''
      ElMessage.error(prefix + (engine.errMsg(error) || '识别数据保存失败'))
      return
    }
  }

  Object.assign(form, recognized.header)
  for (const [tabKey, rows] of Object.entries(recognized.detail)) {
    detailData[tabKey] = payload?.detailMode === 'append'
      ? [...(detailData[tabKey] || []), ...rows]
      : rows
  }
  applyCalc()
  ElMessage.success('识别数据已填入单据，请核对后保存')
}

function back() {
  if (props.embedded) {
    emit('saved')
    return
  }
  router.push({ path: `/panelx/list/${panelCode.value}` })
}

// 物料清单(WLBOM)批量导入完成:每个产品各是一张新单,故重新载入当前单即可(2026-10-21)
function onBomImported() {
  load()
}

// Excel 导入完成：行追加到主明细，提示保存落库
function onImported(rows) {
  const tab = tabs.value[0]
  if (!tab || !Array.isArray(rows)) return
  const target = detailData[tab.key] || (detailData[tab.key] = [])
  for (const r of rows) target.push(r)
  ElMessage.success('已导入 ' + rows.length + ' 行到「' + (tab.label || tab.key) + '」，请点击保存落库')
}

// 新选单弹窗生单完成：2026-08-25 不再弹窗展示，直接跳目标面板列表页并定位新选入单据
function onSelGenerated(generated) {
  const first = generated && generated[0]
  if (!first) return
  const path = '/panelx/list/' + first.panel
  router.push({ path, query: { focus: first.no } })
  tabsStore.open({ path, title: first.panel, query: { focus: first.no } })
}

onMounted(() => {
  load()
})

// keep-alive 切离时关闭所有弹窗（防止 append-to-body 弹窗在路由切换后残留）
onDeactivated(() => {
  selectVisible.value = false
  selVisible.value = false
  refVisible.value = false
  impVisible.value = false
  scanVisible.value = false
})

// 从列表页「选单」入口（?select=1）跳转而来：load 完成后自动弹出选单对话框（payloadCache 异步赋值）
watch(payloadCache, (v) => {
  if (route.query.select && v && v.selectConfig && !selVisible.value) openSelectDialog()
})

watch(() => [panelCode.value, code.value], () => {
  scanVisible.value = false
  // 2026-08-20：关闭页签/切走时 panelCode 变 undefined——不触发加载
  if (!panelCode.value || panelCode.value === 'undefined') return
  // 🔴 不是本实例的页面(路由已切到别的页签)⇒ 不重载:缓存实例读到的 panelCode/code 是**别人**的,
  //   照它 load() 会取回别的单据、再把别人的页签改成"面板名-单号"(2026-11-11 名字横跳)。
  //   真正切回本页时这条 watch 会再触发一次,照常重载。
  if (!isFrontPage()) return
  // 路由参数变化（同组件切换面板）时关闭所有弹窗，防止 append-to-body 弹窗残留
  selectVisible.value = false
  selVisible.value = false
  refVisible.value = false
  impVisible.value = false
  resetDictModes()
  load()
})
</script>

<style scoped>
/* 校验缺必填时的闪烁高亮(2026-10-19 出货检验计划表「标题不能为空」定位用)。
   与 DataRecordSheet / DocSheet / RecordSheetPanels 各自的 .field-blink 同一观感;
   这里必须**单独定义** —— scoped 样式不会跨组件继承。 */
.field-blink {
  animation: pxfBlink 1.1s ease-in-out 2;
  border-radius: 4px;
}
@keyframes pxfBlink {
  0%, 100% { background: transparent; }
  50% { background: var(--el-color-warning-light-7, #fdf6ec); box-shadow: 0 0 0 2px var(--el-color-warning-light-5, #f5dab1); }
}
/* 「多行文本」字段类型的观感:**保持单行输入框的原样**(默认边框/底色/聚焦高亮一律不动),
   只把高度、行高、内边距调成和能力一致,内容超长时自动撑高折行。
   ⚠ 不要写 `border:0 / background:transparent / box-shadow:none` —— 2026-10-15 实测踩到:
     那样这几列会变成"没有框的纯文字格",跟同排的单行框(表区/行号/数量)一眼看出不一样,
     用户直接反馈「我没看到修改」。`class` 落在 el-input 的外层 div 上,
     真正的 <textarea> 在里面,所以要 :deep 下去改。 */
.multi-text :deep(.el-textarea__inner) {
  min-height: 32px !important;
  padding: 5px 11px;
  line-height: 22px;
  resize: none;
  font-family: inherit;
}
/* 已完成(金蝶自动关单):靛蓝,与「已审核」的品牌绿明确区分 ——
   覆盖 el-tag 的三个 CSS 变量(元素级变量优先级高于 .el-tag--xxx 的单类规则) */
.st-done {
  --el-tag-bg-color: #eef2ff;
  --el-tag-border-color: #c7d2fe;
  --el-tag-text-color: #4338ca;
}
.card {
  background: var(--t-card-bg);
  border-radius: 6px;
  padding: 12px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
}
.tools {
  display: flex;
  align-items: center;
  gap: 0;
  flex-wrap: wrap;
  background: #f5f7fa;
  border-bottom: 1px solid #d0d7e3;
  padding: 8px 12px;
}
.tb-group {
  display: inline-flex;
  align-items: center;
  margin-right: 12px;
}
.tb-main {
  display: inline-flex;
  align-items: center;
  padding: 0;
  font-size: 13px;
  color: #222;
  background: transparent;
  cursor: pointer;
  user-select: none;
  text-decoration: none;
}
.tb-main:hover {
  color: #3788FF;
}
.tb-main.disabled {
  color: #999;
  cursor: not-allowed;
}
.tb-main.back {
  margin-left: 0;
}
.withdraw-btn { border: 0; }
.tb-caret {
  display: inline-flex;
  align-items: center;
  padding: 0 2px;
  font-size: 12px;
  color: #222;
  cursor: pointer;
  outline: none;
}
.tb-caret:hover {
  color: #3788FF;
}
.tools-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 2px;
}
.tools-right .pg {
  width: 22px;
  height: 20px;
  border: 1px solid #d0d7e3;
  background: #fff;
  color: #222;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 12px;
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 8px 0 4px;
}
.title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.title .no {
  font-size: 16px;
  font-weight: 700;
  color: #222;
}
/* 来源提示(2026-11-11):采购入库单的「来源 / 来源单号」不再占表头格子,挂成单号旁的一条提示 */
.doc-source {
  font-size: 12px;
  padding: 1px 8px;
  border-radius: 8px;
  color: #0f766e;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
  font-weight: 400;
  white-space: nowrap;
}
/* 第三版用户口径「不需要跳转」:提示只是提示,不可点。
   有来源 = 绿;没有上游单据 = 灰。 */
.doc-source-empty {
  color: #6b7280;
  background: #f3f4f6;
  border-color: #e5e7eb;
}
.fields {
  display: block;
  padding: 12px;
  background: #fff;
  min-height: 0;
}
/* 附件区:表头网格下方独立一行,附件格常驻上传/查看(锁定单据只读) */
.attach-strip {
  display: flex;
  align-items: flex-start;
  gap: 6px 14px;
  flex-wrap: wrap;
  padding: 8px 12px;
  margin-top: 6px;
  border-top: 1px dashed #e4e7ed;
  background: #fbfdff;
}
.attach-strip-label {
  flex: 0 0 auto;
  padding-top: 8px;
  font-size: 13px;
  color: #606266;
}
.attach-slot {
  flex: 1 1 auto;
  min-width: 240px;
}
.field {
  display: inline-block;
  vertical-align: top;
  margin: 0 24px 8px 0;
}
.field label {
  display: block;
  margin-bottom: 4px;
  font-size: 13px;
  color: #222;
  text-align: left;
  white-space: nowrap;
}
.field .req {
  color: #dc2626;
}
.field .el-input,
.field .el-select,
.field .el-date-editor,
.field .ref-ctl {
  width: 160px !important;
}
.field .ref-ctl {
  display: flex;
  align-items: center;
  gap: 2px;
}.field .req {
  color: #dc2626;
}
.detail {
  margin-top: 12px;
}
.tab-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}
.prod-selected {
  background: #eef4ff !important;
}
.filter-hint {
  font-size: 12px;
  color: #0d5bd3;
  font-weight: 600;
  margin-right: 8px;
}
.tab-hint {
  font-size: 12px;
  color: var(--t-text-3);
}
.sub-tabs {
  margin-top: 2px;
}
.sub-wrap {
  padding: 6px 8px;
}
.sub-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
}
.sub-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--t-text-1);
}
.del {
  cursor: pointer;
  color: #dc2626;
}
.img-ph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  font-size: 11px;
  color: var(--t-text-3);
  border: 1px dashed var(--t-border);
  border-radius: 3px;
}
.act-name {
  display: inline-flex;
}
.act-sc {
  margin-left: 12px;
  font-size: 12px;
  color: var(--t-text-3);
}
.audit-line {
  margin-top: 12px;
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--t-text-3);
}
.ref-ctl {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
}
.ref-ctl .el-input {
  flex: 1;
}
.ref-btn {
  flex-shrink: 0;
}
.dict-pick-search {
  margin-bottom: 8px;
}
.dict-pick-list {
  max-height: 320px;
  overflow: auto;
  border: 1px solid var(--el-border-color-lighter, #e4e7ed);
  border-radius: 4px;
}
.dict-pick-item {
  padding: 7px 12px;
  cursor: pointer;
  font-size: 13px;
  border-bottom: 1px solid var(--el-border-color-lighter, #f0f2f5);
  transition: background 0.15s;
}
/* 标准库字段单元格:下拉 + ⌄ 条目维护入口(2026-09-24) */
.std-lib-cell {
  display: flex;
  align-items: center;
  gap: 4px;
}
.std-lib-cell .rsp-lib-pick {
  flex: none;
  color: var(--el-color-primary);
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
}
.dict-pick-item:last-child {
  border-bottom: none;
}
.dict-pick-item:hover {
  background: var(--el-color-primary-light-9, #ecf5ff);
}
.ref-cell {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  padding: 0 6px;
  color: var(--t-primary);
  cursor: pointer;
}
.ref-cell.disabled {
  color: inherit;
  cursor: default;
}
.sel-tip {
  font-size: 12px;
  color: var(--t-text-3);
  margin-bottom: 8px;
}
.sel-item {
  margin-right: 10px;
  white-space: nowrap;
}
:deep(.computed-col) {
  background: var(--t-content-bg);
}
:deep(.el-table__footer-wrapper .cell) {
  font-weight: 600;
}
.detail-block {
  margin-bottom: 4px;
}
.dt-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0 2px;
}
.dt-tabs {
  display: flex;
  align-items: center;
  gap: 14px;
}
.dt-tab {
  font-size: 14px;
  color: #666;
  cursor: pointer;
  padding-bottom: 3px;
  user-select: none;
}
.dt-tab.on {
  color: #3788FF;
  font-weight: 700;
  border-bottom: 2px solid #3788FF;
}
.dt-tab .req {
  color: #dc2626;
}
.dt-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: #333;
}
.dt-ic {
  color: #333;
  cursor: pointer;
}
.dt-ic:hover {
  color: #3788FF;
}
.dt-splitter {
  height: 8px;
  border-top: 1px solid #ddd;
  margin: 6px 0;
}.remark {
  margin-top: 14px;
}
.remark label {
  display: block;
  margin-bottom: 4px;
  font-size: 13px;
  color: #222;
}
.footer-hr {
  border-top: 1px solid #ccc;
  margin: 10px 0;
}
.audit-line {
  margin-top: 10px;
  display: flex;
  gap: 40px;
  flex-wrap: wrap;
  font-size: 13px;
  color: #222;
}
.dt-head {
  border-bottom: 1px solid #ccc;
  padding: 8px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: #fff;
}
.dt-tabs {
  display: flex;
  align-items: flex-end;
  gap: 2px;
}
.dt-tab {
  display: inline-block;
  padding: 4px 12px;
  cursor: pointer;
  font-size: 13px;
  color: #222;
  border: 1px solid transparent;
  border-bottom: none;
  margin-bottom: -1px;
  user-select: none;
  background: transparent;
}
.dt-tab.on {
  border: 1px solid #ccc;
  border-bottom: 1px solid #fff;
  background: #fff;
  font-weight: 700;
}
.dt-tab .req {
  color: #dc2626;
}
.dt-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: #222;
}
.dt-ic {
  color: #222;
  cursor: pointer;
  text-decoration: none;
}
.dt-ic:hover {
  color: #3788FF;
}
.dt-splitter {
  height: 10px;
  border-bottom: 1px solid #d0d7e3;
  background: #f5f7fa;
}
.detail :deep(.el-table th.el-table__cell) {
  background: #f7f9fc;
  color: #222;
  font-weight: 700;
}

/* ═══════ 移动端响应式（≤768px）：单列字段、触控尺寸、明细横向滚动 ═══════ */
@media (max-width: 768px) {
  .card { padding: 8px; border-radius: 0; }

  .tools { gap: 4px 8px; padding: 8px; }
  .tools .tb-group { margin-right: 8px; }
  .tools .tb-main { min-height: 32px; font-size: 13px; }
  .tools .tb-caret { min-height: 32px; }
  .tools-right { font-size: 12px; }
  .tools-right .pg { width: 26px; height: 26px; min-height: 26px; font-size: 11px; }

  .head { margin: 6px 0 2px; }
  .title .no { font-size: 16px; max-width: 60vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .head :deep(.el-tag) { height: 22px; line-height: 20px; font-size: 12px; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .fields.udl-fields { padding: 10px 8px; }
  .fields.udl-fields .field { display: block; width: 100%; margin: 0 0 10px; }
  .fields.udl-fields .field label { margin-bottom: 6px; }
  .fields.udl-fields .field .el-input,
  .fields.udl-fields .field .el-select,
  .fields.udl-fields .field .el-date-editor,
  .fields.udl-fields .field .ref-ctl { width: 100% !important; }
  .fields.udl-fields .field :deep(.el-input__wrapper),
  .fields.udl-fields .field :deep(.el-select__wrapper) { min-height: 32px; }
  .fields.udl-fields :deep(.el-date-editor.el-input) { width: 100%; height: 32px; }
  .fields.udl-fields :deep(.el-date-editor .el-input__wrapper) { height: 32px; }
  .fields.udl-fields .ref-ctl .ref-btn { min-height: 32px; min-width: 32px; }

  .detail-block { min-width: 0; }
  .dt-head { overflow-x: auto; -webkit-overflow-scrolling: touch; gap: 8px; padding: 8px 4px; }
  .dt-head .dt-tabs, .dt-head .dt-actions { flex-shrink: 0; }
  .dt-head .dt-tab { padding: 6px 10px; font-size: 13px; }
  .dt-head .dt-actions { gap: 8px; font-size: 12px; }
  .dt-head .add-data-btn { min-height: 36px; }

  .remark { margin-top: 10px; }
  .audit-line { gap: 6px 12px; font-size: 12px; line-height: 1.6; }
}
</style>
