<template>
  <div class="panelx-list" @click="closeToolbarMenus">
    <!-- ══════════ ① 顶部工具栏（T+ 灰条 + 单据翻页）══════════ -->
    <!-- 来料检验要求(档案特例):7 页签 Excel 复刻整表,工具栏/单据卡片/明细表格/页脚全部不渲染,由组件自带迷你工具栏接管 -->
    <div v-if="!isApprovalDoc && !isQcInspReq" class="tools">
      <button type="button" class="toolbar-query-btn" :title="tt('按表头字段查询单据')" @click.stop="openQueryDialog">
        <el-icon><Search /></el-icon>
        <span>{{ tt('查询') }}</span>
      </button>
      <!-- 库存状况:仓库下拉(按仓库编码精确过滤,字典改名不影响绑定) -->
      <el-select
        v-if="panelCode === 'STOCK_STATUS'"
        v-model="stockWh"
        class="wh-filter"
        size="small"
        clearable
        filterable
        :placeholder="tt('全部仓库')"
        @change="onStockWhChange"
      >
        <el-option v-for="w in warehouseOptions" :key="w.code" :label="`${w.name}（${w.code}）`" :value="w.code" />
      </el-select>
      <button v-if="panelCode === 'STOCK_STATUS'" type="button" class="toolbar-query-btn" @click.stop="openStockAdd">
        <el-icon><Plus /></el-icon>
        <span>{{ tt('新增库存') }}</span>
      </button>
      <!-- 历史送货单打印(2026-12-15 第二轮用户口径「做成一个按钮跳转的形式」):
           入口只放在「供应商采购打印」面板的工具栏 —— 按送货单查历史、勾一批一起打材料码。
           路由 /scm/supplierDeliveryNotes;供应商与内部账号同一个地址(供应商守卫已放行)。 -->
      <button v-if="panelCode === 'SUPPLIER_PU_ORDER'" type="button" class="toolbar-query-btn"
        :title="tt('按历史送货单给一批单打材料码')" @click.stop="gotoSupplierDeliveryNotes">
        <el-icon><Tickets /></el-icon>
        <span>{{ tt('历史送货单打印') }}</span>
      </button>
      <div class="tb-group" v-for="(g, gi) in listToolbarGroups" :key="'g' + gi">
        <span class="tb-main" :class="{ disabled: isDisabled(btnName(g)) }" @click="onButton(btnName(g))">
          <span class="act-name">{{ tt(actionCaption(panelCode, g.name)) }}</span>
        </span>
        <span v-if="actsOf(g).length > 1" class="tb-caret" @click.stop="toggleGroup(gi)">▼</span>
        <div v-if="openGroup === gi" class="tb-menu">
          <!-- 下拉排除主按钮（组按钮=第一个 action，下拉只列其余动作，避免「审核」重复） -->
          <div class="ctx-item" :class="{ disabled: isDisabled(a) }" v-for="a in dropItems(g)" :key="a" @click="onGroupAction(a)">{{ tt(actionCaption(panelCode, a)) }}</div>
        </div>
      </div>
      <button v-if="showWithdraw" type="button" class="tb-group tb-main" data-action="withdraw-approval"
        :disabled="withdrawing" @click="onButton('撤回审批')">{{ tt('撤回审批') }}</button>
      <button v-if="reportListSelectable" class="tb-group tb-main" type="button"
        :disabled="loading || !workReportQuery" @click="workSummary.open()">{{ tt('报工汇总') }}</button>
      <button v-if="reportListSelectable" class="tb-group tb-main" type="button"
        :disabled="loading || !workReportQuery" @click="workSummary.open(true)">{{ tt('组装日报表') }}</button>
      <!-- 对外正式报表:后端 JasperReports 模板(IT 维护版式:公司抬头+页眉页脚+页码)。
           该面板在 reports/report-templates.properties 里登记了模板才出现 —— 没有模板时前端完全无感。
           2026-11-24 报工记录(WO_REPORT_LIST)例外:它是平表,「导出报表」改为**按勾选行导出 Excel**
           (无 .jrxml 模板;权限=面板可见,不再要求管理员)。 -->
      <template v-if="isRdPanel">
        <div v-if="hasListExport || reportTemplates.length" class="tb-group">
          <span class="tb-main" @click="hasListExport ? onButton('导出') : reportVisible = true">{{ tt('导出') }}</span>
          <template v-if="hasListExport && (reportTemplates.length || user.isAdmin)">
            <span class="tb-caret" @click.stop="toggleGroup(-2)">▼</span>
            <div v-if="openGroup === -2" class="tb-menu">
              <div v-if="reportTemplates.length" class="ctx-item" @click="reportVisible = true">{{ tt('选择报表模板') }}</div>
              <div v-if="user.isAdmin" class="ctx-item" @click="openManage">{{ tt('模板管理') }}</div>
            </div>
          </template>
        </div>
        <span v-else-if="user.isAdmin" class="tb-main" @click="openManage">{{ tt('模板管理') }}</span>
      </template>
      <span
        v-else-if="(reportListSelectable || reportTemplates.length || user.isAdmin) && !docOutputHiddenSet.has('导出报表')"
        class="tb-main"
        :title="reportListSelectable ? tt('按勾选行导出 Excel（明细表）') : tt('服务端正式报表：含公司抬头、页眉页脚与页码')"
        @click.stop="reportVisible = true"
      >
        <span class="act-name">{{ tt('导出报表') }}</span>
      </span>
      <div class="tools-right">
        <template v-if="reportMode">
          <span class="doc-chip">{{ panelName }}</span>
          <span class="report-count">{{ tt('共') }} {{ reportCount }} {{ tt('条') }}</span>
          <span class="page-btn" :title="tt('首页')" @click="reportPage(1)">◁</span>
          <span class="page-btn" :title="tt('上一页')" @click="reportPage(query.pageNo - 1)">◀</span>
          <span class="page-no">{{ pageText(query.pageNo, reportPageCount, '页') }}</span>
          <span class="page-btn" :title="tt('下一页')" @click="reportPage(query.pageNo + 1)">▶</span>
          <span class="page-btn" :title="tt('末页')" @click="reportPage(reportPageCount)">▷</span>
        </template>
        <template v-else>
          <span v-if="cfgCache?.metadata?.gridOnly" class="doc-chip">{{ panelName }}</span>
          <span v-else class="doc-chip">{{ tt('单据：') }}{{ cur['编号'] || cur['单据编号'] || '-' }}</span>
          <span v-if="cur['批次号']" class="doc-batch" :title="tt('批次号')">{{ tt('批次号') }}: {{ cur['批次号'] }}</span>
          <span v-if="cur['类别']" class="doc-cat">{{ tt(cur['类别']) }}</span>
          <span v-if="cur['单据状态']" class="doc-status" :class="cur['单据状态']">{{ tt(cur['单据状态']) }}</span>
          <span v-if="showGenerationStatus && cur['生单状态']" class="doc-status" :class="cur['生单状态']">{{ tt(cur['生单状态']) }}</span>
          <template v-if="!singleDocMode">
            <span class="page-btn" :title="tt('首页')" @click="pageFirst">◁</span>
            <span class="page-btn" :title="tt('上一张')" @click="page(-1)">◀</span>
            <span class="page-no">{{ pageText(curNo, total, '张') }}</span>
            <span class="page-btn" :title="tt('下一张')" @click="page(1)">▶</span>
            <span class="page-btn" :title="tt('末页')" @click="pageLast">▷</span>
          </template>
        </template>
      </div>
    </div>

    <!-- 报表沿用配置查询字段；单据页显示当前单据表头，草稿态原地编辑。
         查询弹窗/级联面板(收发存/台账/库存状况):查询条件只在弹窗(级联下拉),不显示内联区 -->
    <div v-if="reportMode && !reportQueryDialog && !isCascadePanel" class="fields udl-fields">
      <div class="field" v-for="qr in queryFields" :key="qr.dataName">
        <label :class="{ req: qr.isRequired }">{{ qr.displayName || tt(qr.dataName) }}</label>
        <div v-if="qType(qr) === 'ref' && refModeMap[qr.dataName] === 'select'" class="query-ref-select">
          <el-select
            v-model="condition[qr.dataName]"
            clearable filterable remote allow-create default-first-option
            :remote-method="(kw) => loadRefSelectOptions(qr, qr.dataName, kw)"
            :loading="refSelectData[qr.dataName]?.loading"
            :placeholder="qr.placeholder || tt('输入搜索')"
            style="width: 100%"
            @change="search"
            @clear="search"
            @focus="checkRefMode(qr, qr.dataName)"
          >
            <el-option v-for="o in (refSelectData[qr.dataName]?.options || [])" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
        </div>
        <!-- 查询区参照字段「输入即查」(2026-11-13 用户口径「报工记录中上方的查询不能只是选择查询的,
             而是可以输入后就查询的形式」):只在后端下发 metadata.queryInputRef === true 时启用
             (真源 = yj_panel.config,目前仅报工记录 WO_REPORT_LIST);标志不下发 ⇒ 走下面原来的只读分支,
             行为与改造前逐字一致。
             交互口径(与后端 QueryService.appendDirectFilters 的 `_fuzzy` / 数组契约配套):
               · 边打边联想(debounce 300ms;空关键字一个请求都不发),下拉显示「编码 — 名称」;
               · 选中候选 ⇒ 条件写**编码**、摘掉模糊标记(后端等值);
               · 未选候选直接回车(名称片段「钢管」也必须查得到)⇒ 先拿片段去参照档案里解析命中档案的
                 **编码集合**,条件写编码数组(后端 IN)、摘标记;一条都解析不到才退化写输入文本 + `_fuzzy`
                 标记(后端对编码列 RTRIM LIKE 片段);
               · 清空 ⇒ 删条件 + 摘标记;放大镜保留,精确选择仍走原 RefPickDialog,确认后回显编码。 -->
        <div v-else-if="qType(qr) === 'ref' && queryInputRef" class="query-ref query-ref-input">
          <el-autocomplete
            :model-value="queryInputTextOf(qr.dataName)"
            value-key="value"
            :debounce="300"
            :trigger-on-focus="false"
            select-when-unmatched
            clearable
            :fetch-suggestions="(kw, cb) => fetchQueryInputSuggestions(qr, kw, cb)"
            :placeholder="qr.placeholder || tt('编码/名称，回车查询')"
            :title="tt('输入编码或名称，回车即查；也可从下拉选中精确档案')"
            @update:model-value="(v) => setQueryInputText(qr.dataName, v)"
            @select="(item) => onQueryInputCommit(qr, item)"
            @clear="onQueryInputClear(qr)"
          >
            <template #default="{ item }">
              <span class="query-input-opt">{{ item.text }}</span>
            </template>
          </el-autocomplete>
          <el-button :icon="Search" :title="tt('打开参照')" @click="openQueryRef(qr, 'page')" />
        </div>
        <div v-else-if="qType(qr) === 'ref'" class="query-ref">
          <el-input
            :model-value="condition[qr.dataName] || ''"
            readonly
            clearable
            :placeholder="qr.placeholder || '请选择'"
            @click="openQueryRef(qr, 'page')"
            @clear="clearQueryRef(qr, 'page')"
          />
          <el-button :icon="Search" title="打开参照" @click="openQueryRef(qr, 'page')" />
        </div>
        <el-select
          v-else-if="qType(qr) === 'select'"
          v-model="condition[qr.dataName]"
          clearable
          filterable
          :placeholder="qr.placeholder || ''"
          @change="search"
        >
          <el-option v-for="o in qOptions(qr)" :key="o.value" :label="o.label ?? o.value" :value="o.value" />
        </el-select>
        <!-- 报表内联查询区「单据日期」= 日期段(2026-11-18 用户口径「报工记录，要可以选择某个日期段的」)。
             只放开 INLINE_DATE_RANGE_PANELS 里的面板(当前=报工记录;其它报表面板仍是原来的单日查询,
             口径不动)。值走 condition 的 开始日期/结束日期 两个控制键 —— 与后端 queryFlat 的
             日期段过滤同一契约(见 @core/report/reportQuery 的 dateRangeToCondition)。
             ⚠ 宽度必须显式给:`.field :deep(.el-date-editor)` 是 160px,两段日期会挤成一团;
               这里 250px 由 DateRangeQuery 的 width prop 以内联 style 下发(优先级高于上面的 :deep)。 -->
        <DateRangeQuery
          v-else-if="qType(qr) === 'date' && qr.dataName === '单据日期' && inlineDateRangePanel"
          class="query-date-range"
          :model-value="pageDateRange"
          clearable
          width="250px"
          @update:model-value="onPageDateRangeInput"
          @change="onPageDateRange"
        />
        <el-date-picker
          v-else-if="qType(qr) === 'date'"
          v-model="condition[qr.dataName]"
          type="date"
          value-format="YYYY-MM-DD"
          :placeholder="qr.placeholder || '选择日期'"
          @change="search"
        />
        <el-input v-else v-model="condition[qr.dataName]" :placeholder="qr.placeholder || ''" @keyup.enter="search" clearable @clear="search" />
      </div>
    </div>
    <!-- 文书式面板:完整纸张居中 + 功能按钮右侧竖排(不按表头/表中/表尾三段式) -->
    <template v-else-if="isApprovalDoc">
      <div class="approval-layout" v-loading="isRdEditPanel(panelCode) && inlineSaving" :class="{ 'rail-on': !!docRailCfg && !railCollapsed }">
        <!-- 左「单据选择」栏(2026-10-19 用户口径:「特采单与质量单据下面的单据都需要增加一个和来料检验单一样的选择」):
             纸面分支原先没有左栏,只能靠右栏「上一张/下一张」翻 —— 这批文书式单据(特采单/质量单据一族)
             张数多、还要看审核状态,故把网格分支那套 DocSelectRail **原样搬进来**(同一份 railBind,
             同一套选行/翻页/模糊搜索守卫),布局上作为 .approval-layout 的第一个 flex 项。 -->
        <DocSelectRail
          v-if="docRailCfg"
          v-bind="railBind"
          @select="onRailSelect"
          @toggle="railCollapsed = !railCollapsed"
          @page="onRailPage"
          @search="onRailSearch"
          @check="onRailCheck"
          @check-all="onRailCheckAll"
          @tab="onRailTab"
          @sort="onRailSort"
          @date-change="onRailDateRange"
        />
        <!-- 项目进度查询(RD_PROGRESS)= 汇总查看面板:数据由「项目实施计划归档 / 立项申请」自动导入,
             人工不再往里写 ⇒ **单元格恒只读**(:editable 硬编码 false,2026-10-09 用户口径「去掉自己写入功能」)。
             单据生命周期按钮(保存/审批)不受影响:draftEditable 未动,「⟳ 同步阶段进度」重跑自动导入后仍可保存入库。
             要恢复正常编辑:把下面 :editable 改回 draftEditable 即可(组件里 editable 分支保留未删)。 -->
        <ProgressControlSheet
          v-if="panelCode === 'RD_PROGRESS'"
          ref="approvalSheetRef"
          :head="cur" :fields="headerFields" :editable="false"
          @dirty="markInlineDirty"
          @open-sheets="openDataSheets"
        />
        <!-- 两份目录共用列、完成检验及单据跳转，仅数据和报告面板不同。 -->
        <QcCatalogSheet
          v-else-if="panelCode === 'QC_CATALOG' || panelCode === 'QC_SELF_CATALOG'"
          :key="panelCode" :panel-code="panelCode"
          ref="approvalSheetRef"
          :head="cur" :fields="sheetAllFields" :editable="draftEditable && !annOn"
          @dirty="markInlineDirty"
        />
        <QcInspRecSheet
          v-else-if="panelCode === 'QC_INSP_REC' || panelCode === 'QC_SELF_INSP_REC'"
          ref="approvalSheetRef"
          :head="cur" :fields="sheetAllFields" :editable="draftEditable && !annOn"
          :variant="panelCode === 'QC_SELF_INSP_REC' ? 'self' : 'incoming'"
          @dirty="markInlineDirty"
          @refresh-config="onFieldEditRefresh"
        />
        <!-- 制程检验单(QC_PROC_INSP,2026-10-12 用户口径「参考检验数据记录的做法」):
             纸张式可填写报表 —— 表区横向分组(外观|尺寸|出货重量 并排,组名横跨本组列)。
             写法与 QcInspRecSheet 同款:props=head/fields/editable,行取 head.detail,
             单元格 v-model 直绑 + @input=emit('dirty') 走引擎脏标记(markRaw 行不可直写)。 -->
        <!-- 出货检验两张单共用同一份纸面组件(2026-11-12):
             功能单 QC_PROC_INSP(出货检验功能记录表)/ 表观单 QC_ASM_INSP(出货检验表观,原组装成品检验单)。
             版式与字段完全同一套(图2),差异只通过 props 注入:
               · title            纸面标题(表观单=「出货检验表观」,用户口径「还是叫出货检验表观」)
               · formCode         右上表单编号(用户口径「沿用原来的表单编号」⇒ 两张都用 YJ-QR-154)
               · panelCode        选项库维护接口按面板落库(处理意见选项各自独立)
               · resultTextField  「录入对应结果」落哪列:功能单=实测数值、表观单=检验结果(各自历史数据所在列) -->
        <QcProcInspSheet
          v-else-if="PROC_INSP_SHEET_PANELS.includes(String(panelCode))"
          ref="approvalSheetRef"
          :head="cur" :fields="headerFields" :detail-fields="sheetDetailFields"
          :editable="draftEditable && !annOn"
          :panel-code="String(panelCode)"
          :title="procInspSheetTitle"
          form-code="YJ-QR-154"
          :result-text-field="procInspResultTextField"
          @dirty="markInlineDirty"
          @open-items="qcInspPlanVisible = true"
        />
        <QcFirstInspSheet
          v-else-if="panelCode === 'QC_FIRST_INSP'"
          ref="approvalSheetRef"
          :head="cur" :fields="headerFields" :editable="draftEditable && !annOn"
          @dirty="markInlineDirty"
        />
        <!-- 出厂检验报告(QC_OQC_REPORT,2026-11-01 用户口径「改成和首件检验单相同的形式」):
             与首件检验单同一形态 —— 整页 A4 受控表单纸居中、左单据选择栏、右按钮竖栏、纸上直接填
             (c-95-12 / YJ-QR-05/A1:抬头 9 格 + 7 列主表 + 检验结论/备注 + 卫生安全 15 行 + 签署)。
             原来这里是「表头字段条 + 17 列明细表格」的数据页,已整体弃用;
             服务端 Jasper 版式(reports/qc_oqc.jrxml)仍保留,只给导出报表的 PDF/Excel 用。 -->
        <QcOqcSheet
          v-else-if="panelCode === 'QC_OQC_REPORT'"
          ref="approvalSheetRef"
          :head="cur" :fields="headerFields" :editable="draftEditable && !annOn"
          @dirty="markInlineDirty"
        />
        <!-- 巡线检验·成型车间巡线记录表(QC_LINE_PATROL,2026-11-14 用户口径「新增成型车间巡线记录表,
             巡线检验入口,设定在品质模块下面。先可填即可」):
             纸面版式照用户给的第二张纸样(脱模检验记录表 1843×1109);
             与首件检验单/出厂检验报告同一形态 —— 整页纸居中 + 左单据选择栏 + 右侧按钮竖栏,
             纸上是 12 列 × 每块 4 子行(块级列 rowspan=4),可增删块。
             契约唯一真源 docs/design/成型车间巡线记录表-首版.md(§一 版式 / §二 库表)。 -->
        <QcLinePatrolSheet
          v-else-if="panelCode === 'QC_LINE_PATROL'"
          ref="approvalSheetRef"
          :head="cur" :fields="headerFields" :editable="draftEditable && !annOn"
          @dirty="markInlineDirty"
        />
        <!-- 检验委托单(INSP_COMMISSION,2026-11-15 用户口径「检验委托单为主要实际单据,需要这个单据完成形式
             实现为图片中的,可以在检验类别这里带入到送样登记表的内容,需要完成基础的审批流程」):
             纸面照《水家电综合检测中心 检验委托单(委托检验合同)》YJ-QP-701-1-01 (00) 一比一,
             「检验类别」格给「选择检验项目」按钮 → 从送样登记表 SAMPLE_REG(内部检测目录)勾选带入,
             带入内容 = 行表(head.detail.items)+ 检验类别/检验依据/合计收费。
             契约唯一真源 docs/design/检验委托单-首版.md(§四 纸面组件契约)。 -->
        <InspCommissionSheet
          v-else-if="panelCode === 'INSP_COMMISSION'"
          ref="approvalSheetRef"
          :head="cur" :fields="headerFields" :editable="draftEditable && !annOn"
          @dirty="markInlineDirty"
        />
        <!-- 产品文件列表:4 文件×状态矩阵(设计《文件汇总表》)。只读视图 ——
             数据源与产品信息表侧栏「产品开发」按钮同一份(DevTaskService),不另存状态 -->
        <ProdDocListSheet
          v-else-if="panelCode === 'RD_PROD_DOCLIST'"
          ref="approvalSheetRef"
          :head="cur" :panel-code="panelCode"
          :filter="prodDocFilter"
          @rows="onProdDocRows"
          @clear-filter="clearProdDocFilter"
        />
        <DataRecordSheet
          v-else-if="panelCode === 'RD_FILTER_EFF'"
          ref="approvalSheetRef"
          :panel-code="panelCode"
          :head="cur" :fields="sheetAllFields" :editable="draftEditable && !annOn"
          :metadata="cfgCache?.metadata || {}"
          :can-edit-groups="canConfigFields(user, panelCode)"
          :detail-fields="sheetDetailFields"
          @dirty="markInlineDirty"
          @refresh-config="onFieldEditRefresh"
        />
        <!-- 数据记录表其余 7 张(配置驱动:碱性/矿化/抑菌/阻垢性能/RO保护/浸泡安全/压降精度)。
             ⚠ 四文件里的三张引用方(成型工艺清单/组装工艺清单/出货检验计划表)都落在这里 ⇒
             「本单引用的规格书变了」黄条挂在本分支容器内(2026-10-16 用户口径)。 -->
        <div v-else-if="isRecordSheetPanel" class="sheet-scroll">
          <div v-if="specDrift" class="spec-drift-banner">
            <span class="sdb-tag">{{ tt('规格书已变动') }}</span>
            <span class="sdb-txt">
              <template v-if="specDrift.reason === 'spec_in_flux'">{{ tt('本单引用的规格书 {no} 正在修改（{st}），请及时核对数据').replace('{no}', String(specDrift.specNo || '')).replace('{st}', tt(String(specDrift.specStatus || ''))) }}</template>
              <template v-else>{{ tt('本单引用的规格书 {no} 已更新（{t}），请及时核对数据').replace('{no}', String(specDrift.specNo || '')).replace('{t}', String(specDrift.specChangedAt || '')) }}</template>
              <span class="sdb-hint">{{ tt('如数据已变：点侧栏「弃审」退回草稿 → 再点「按规格书带入」取最新数据') }}</span>
            </span>
          </div>
          <!-- 「本单引用的产品信息表变了」黄条(2026-10-16 用户口径)—— 与上面规格书那条同款式、同位置:
               四文件(规格书/成型工艺清单/组装工艺清单/出货检验计划表)都是按 [产品编号] 引用产品信息表的,
               产品信息表一进修改流程(或被弃审),这四张单里的数据就可能过期。判定在服务端,前端只显示。 -->
          <div v-if="prodDrift" class="spec-drift-banner">
            <span class="sdb-tag">{{ tt('产品信息表已变动') }}</span>
            <span class="sdb-txt">
              <template v-if="prodDrift.reason === 'prod_in_flux'">{{ tt('本单引用的产品信息表 {no} 正在修改（{st}），请及时核对数据').replace('{no}', String(prodDrift.prodNo || '')).replace('{st}', tt(String(prodDrift.prodStatus || ''))) }}</template>
              <template v-else-if="prodDrift.reason === 'prod_reaudited'">{{ tt('本单引用的产品信息表 {no} 已被反审核退回草稿，请核对数据').replace('{no}', String(prodDrift.prodNo || '')) }}</template>
              <template v-else>{{ tt('本单引用的产品信息表 {no} 已更新（{t}），请及时核对数据').replace('{no}', String(prodDrift.prodNo || '')).replace('{t}', String(prodDrift.prodChangedAt || '')) }}</template>
              <span class="sdb-hint">{{ tt('如数据已变：点侧栏「弃审」退回草稿 → 重新按产品信息表核对后再归档') }}</span>
            </span>
          </div>
          <RecordSheetPanels
            ref="approvalSheetRef"
            :head="cur" :fields="sheetAllFields" :detail-fields="sheetDetailFields" :editable="draftEditable && !annOn" :panel-code="panelCode"
            :bom-approver="bomApprovalRef?.signature?.docNo === curDocNo ? bomApprovalRef.signature.name : ''"
            :metadata="cfgCache?.metadata || {}" :can-edit-groups="canConfigFields(user, panelCode)"
            :my-dept-rows="changeDeptRows" :dept-lock-all="user.isAdmin === true && !changeSignoffFillOpen" :dept-fill-open="changeRowEditOpen"
            @dirty="markInlineDirty"
            @refresh-config="onFieldEditRefresh"
            @open-file="onOpenLinkedFile"
          />
        </div>
        <!-- 纸面滚动容器(2026-10-16):立项申请/项目实施计划**定死纸宽 1242px**(DocSheet 的
             FIXED_SHEET_W),窄窗装不下时**在纸面区自己横向滚动**,右侧操作栏不被挤出去
             (此前纸面是 flex:1 弹性宽,永远不会溢出,所以从来没有这个容器)。 -->
        <div v-else class="sheet-scroll">
          <!-- 纸面缩放条(2026-11-24 用户报障「面板看起来有点小…也调不大」)：
               定死纸宽的面板窄窗会被自动缩到 0.7 左右且无法放大 ⇒ 给一个手动缩放入口
               （适应宽度 / 缩小 / 放大，最大 150%），按面板记住选择。口径见 sheetZoom.js。 -->
          <div v-if="sheetZoomEnabled" class="sheet-zoom-bar no-print">
            <span class="szb-title">{{ tt('纸面缩放') }}</span>
            <el-button class="szb-btn" size="small" text :disabled="!canSheetZoomOut" :title="tt('缩小')" @click="sheetZoomOut">－</el-button>
            <span class="szb-val" :class="{ 'is-auto': sheetZoomUser === null }">{{ sheetZoomLabel }}</span>
            <el-button class="szb-btn" size="small" text :disabled="!canSheetZoomIn" :title="tt('放大')" @click="sheetZoomIn">＋</el-button>
            <el-button class="szb-btn szb-fit" size="small" text :disabled="sheetZoomUser === null" @click="sheetZoomFit">{{ tt('适应宽度') }}</el-button>
          </div>
          <DocSheet ref="approvalSheetRef" :head="cur" :fields="headerFields" :editable="draftEditable && !annOn" :attach-can-edit="attachEditable"
                :config="docSheetConfig" :panel-code="panelCode" :audited="curDocStatus === '已审核' || curDocStatus === '已归档'" :user="{ realName: user.realName, isAdmin: user.isAdmin, userName: user.userName || user.account }" :user-zoom="sheetZoomUser" @zoom-change="onSheetZoomChange" @dirty="markInlineDirty" @term-changed="onTermChanged" />
        </div>
        <!-- 项目实施计划:阶段进度面板(与文书面板并列,结构化10阶段+完成按钮) -->

        <div class="approval-side" :class="{ collapsed: sideCollapsed, 'preview-on': previewInSide, 'is-rd': isRdPanel }">
          <!-- ═══ 单据预览：**替换**右侧栏（2026-11-13 用户口径）────────────────────────
               用户原话：「把侧边栏换成右边展开，使用的时候替换右边栏，要有返回按钮」。
               形态：点「单据预览」→ 右栏整体换成「单据预览」面板（表格列表 + 返回按钮）；
               点「返回」或再点「单据预览」→ 恢复原来的操作按钮栏。两者互斥，不叠在一起。 -->
          <!-- ═══ 单据预览：**把左侧「单据选择」栏那套表格搬到右栏**（2026-11-13 用户口径）═══
               用户原话：「我要左边栏的展示效果在右边展示，而不是换成右边之前的样式」。
               ⇒ 直接复用 DocSelectRail（与表格单据左栏**同一个组件**：单号 | 日期 | 中间列… |
                 审核状态 的表格、上方翻页条、模糊搜索全库跨页、可拖宽），
                 只是挂在右边，并在标题处给一个「← 返回」。 -->
          <div v-if="previewInSide" class="ps-wrap">
            <div class="ps-backbar">
              <span class="ps-back" :title="tt('返回')" @click="closeSidePreview">← {{ tt('返回') }}</span>
              <span class="ps-cap">{{ tt('单据预览') }}</span>
            </div>
            <DocSelectRail
              v-if="previewRailBind"
              v-bind="previewRailBind"
              @select="onRailSelect"
              @toggle="closeSidePreview"
              @page="onRailPage"
              @search="onRailSearch"
            />
          </div>
          <div v-else class="as-side-title" @click="sideCollapsed = !sideCollapsed">
            <span v-if="!sideCollapsed">{{ tt(panelName) }}</span>
            <span class="as-side-toggle">{{ sideCollapsed ? '◀' : '▶' }}</span>
          </div>
          <template v-if="!sideCollapsed && !previewInSide">
            <!-- 单据状态胶囊 + 单据切换分页器(2026-10-09 用户口径「把进度查询表侧边栏上边的单据切换去掉」):
                 单单据面板(RD_PROGRESS)全库只有一张单,切换无意义 ⇒ 这两块整块不渲染。 -->
            <div v-if="!singleDocMode" class="as-side-status-row">
              <span v-if="localPaper" class="doc-status">{{ tt('新增') }}</span>
              <span v-else-if="cur['单据状态']" class="doc-status" :class="cur['单据状态']" :title="cur['单据状态']">{{ tt(cur['单据状态']) }}</span>
              <span v-else class="doc-status none">—</span>
            </div>
            <div v-if="productDraftReadOnly" class="as-side-hint rd-edit-hint" role="status">
              {{ editHint }}
              <el-button v-if="rdCanEdit && editPhase !== 'checking'" size="small" @click="rdEdit.retry">{{ tt('重试编辑') }}</el-button>
              <el-button v-if="rdCanEdit && hasUnsavedChanges()" size="small" @click="copyUnsavedRd">{{ tt('复制到新单') }}</el-button>
            </div>
            <div v-if="!singleDocMode" class="as-side-pager">
              <span class="page-btn" :title="tt('最前一张')" @click="pageFirst">◁</span>
              <span class="page-btn" :title="tt('上一张')" @click="page(-1)">◀</span>
              <span class="page-no">{{ localPaper ? tt('未保存') : pageText(curNo, total, '') }}</span>
              <span class="page-btn" :title="tt('下一张')" @click="page(1)">▶</span>
              <span class="page-btn" :title="tt('最后一张')" @click="pageLast">▷</span>
            </div>
            <!-- ═══ 模糊搜索态:字段+内容条件行 → 查找 → 结果清单(点行即切换查看) ═══ -->
            <div v-if="fuzzyMode" class="fuzzy-panel">
              <div class="fuzzy-head">
                <span>{{ tt('模糊搜索') }}</span>
                <span class="fuzzy-back" :title="tt('返回')" @click="closeFuzzy">↩</span>
              </div>
              <div v-for="(row, fi) in fuzzyRows" :key="'fz' + fi" class="fuzzy-row">
                <el-select v-model="row.field" size="small" filterable :placeholder="tt('字段')" class="fuzzy-field">
                  <el-option-group v-for="g in fuzzyFieldGroups" :key="g.label" :label="g.label">
                    <el-option v-for="o in g.options" :key="o.value" :label="o.label" :value="o.value" />
                  </el-option-group>
                </el-select>
                <el-input
                  v-model="row.value"
                  size="small"
                  class="fuzzy-value"
                  :placeholder="tt('内容')"
                  @keyup.enter="runFuzzySearch"
                />
                <span class="fuzzy-del" :title="tt('删除该条件')" @click="removeFuzzyRow(fi)">×</span>
              </div>
              <div class="fuzzy-btns">
                <span class="as-side-btn" @click="addFuzzyRow">{{ tt('添加条件') }}</span>
                <span class="as-side-btn primary" @click="runFuzzySearch">{{ tt('查找') }}</span>
              </div>
              <div v-if="fuzzySearched" class="fuzzy-result">
                <div class="fuzzy-result-head">
                  {{ tt('结果') }}：
                  <template v-if="isProdDocMatrix">{{ prodDocFilteredRows.length }} {{ tt('个产品') }}</template>
                  <template v-else>{{ total }} {{ tt('张') }}<span v-if="total > (list.length || 0)">{{ tt('（清单仅显示前 {m} 张）').replace('{m}', String(list.length)) }}</span></template>
                </div>
                <div
                  v-for="r in fuzzyResultRows"
                  :key="r.no"
                  class="fuzzy-result-row"
                  :class="{ on: !isProdDocMatrix && r.no === curDocNo }"
                  @click="openFuzzyResult(r)"
                >
                  <span class="fz-no">{{ r.no }}</span>
                  <span class="fz-meta">{{ r.date }} {{ isProdDocMatrix ? r.status : tt(r.status) }}</span>
                </div>
                <div v-if="!fuzzyResultRows.length" class="fuzzy-empty">{{ tt(isProdDocMatrix ? '未找到匹配的产品' : '未找到匹配单据') }}</div>
              </div>
            </div>
            <!-- ═══ 单据预览查找态:全量单据卡片(编号/状态/日期+关键摘要字段),点击即跳转,档案查看效果 ═══ -->
            <div v-else-if="previewMode" class="fuzzy-panel">
              <div class="fuzzy-head">
                <span>{{ tt(isProdDocMatrix ? '产品预览查找' : '单据预览查找') }}</span>
                <span class="fuzzy-back" :title="tt('返回')" @click="closeDocPreview">↩</span>
              </div>
              <el-input
                v-model="previewKw"
                size="small"
                clearable
                :placeholder="tt(isProdDocMatrix ? '输入产品编号或文件状态快速筛选' : '输入编号或任意内容快速筛选')"
                class="preview-kw"
              />
              <div class="preview-cards">
                <div
                  v-for="c in previewCards"
                  :key="c.no"
                  class="preview-card"
                  :class="{ on: !isProdDocMatrix && c.no === curDocNo }"
                  @click="openPreviewCard(c)"
                >
                  <div class="pc-head">
                    <span class="pc-no" :title="c.no">{{ c.no }}</span>
                    <span v-if="c.status" class="doc-status" :class="c.status">{{ tt(c.status) }}</span>
                  </div>
                  <!-- 一行摘要（2026-11-11）：登记过摘要字段的面板（立项申请）把「客户名/项目等级」
                       与日期排在同一行，卡片两行扫完 —— 参照销售订单左侧列表的 日期/客户。
                       没登记的面板仍逐行 标签：值（行为与改前一致）。 -->
                  <div class="pc-date">
                    {{ c.date }}
                    <span v-if="c.summary" class="pc-sum" :title="c.summary"> · {{ c.summary }}</span>
                  </div>
                  <div v-for="(f, i) in c.fields" :key="i" class="pc-field">
                    <span class="pc-label">{{ tt(f.label) }}</span>
                    <span class="pc-value">{{ f.value }}</span>
                  </div>
                  <div v-if="!c.fields.length && !c.summary" class="pc-none">{{ tt('（无摘要字段）') }}</div>
                </div>
                <div v-if="!previewCards.length" class="fuzzy-empty">{{ tt(isProdDocMatrix ? '未找到匹配的产品' : '未找到匹配单据') }}</div>
              </div>
            </div>
            <div v-else class="as-side-btns">
              <div class="as-side-section">{{ tt('① 查找') }}</div>
              <!-- 待检验目录（自制）(2026-12-05):singleDoc 纸张目录,全部行都在同一张「目录单」里
                   ⇒ 「查询」不该去别的单据里找,而是**在本单的行里定位**(与来料目录 2026-11-12 口径同源)。
                   故这三个单据级查找按钮对它无意义,只留一个「查询定位」(点开同一个条件弹窗)。 -->
              <template v-if="!rowLocatePanel">
                <!-- 查询单据:编号模糊(单据编号/文档编号) + 首次归档时间区间(所有文件面板)
                     ⚠ 产品文件列表(单单据+矩阵)改叫「查询产品」:按产品编号筛矩阵行 -->
                <div class="as-side-btn" @click="docQueryVisible = true">{{ tt(isProdDocMatrix ? '查询产品' : '查询单据') }}</div>
                <!-- 模糊搜索:字段+内容(表头/明细/全部字段)多条件 AND,命中一张直接跳转,多张列清单;
                     矩阵面板的字段清单换成矩阵列(产品编号/是否受控/受控日期/状态（任一文件）) -->
                <div class="as-side-btn" @click="openFuzzy">{{ tt('模糊搜索') }}</div>
                <!-- 单据预览:全量单据卡片化预览(关键信息摘要),快速分辨并跳转——文件档案查看效果;
                     矩阵面板的卡片 = 产品行(编号 + 受控 + 4 个文件状态) -->
                <!-- 2026-11-13 用户口径：「把侧边栏换成右边展开，使用的时候替换右边栏，要有返回按钮」。
                     ⇒ 产品信息表 / 立项申请：点本按钮把**右侧操作栏整体换成预览面板**（带返回）；
                       其余面板仍走原来的窄侧栏卡片预览（openDocPreview），行为逐字不变。 -->
                <div class="as-side-btn" @click="openPreviewEntry()">{{ tt(isProdDocMatrix ? '产品预览' : previewBtnLabel) }}</div>
              </template>
              <div v-else class="as-side-btn" @click="openQueryDialog">{{ tt('查询定位') }}</div>
              <button v-if="summaryPath" type="button" class="as-side-btn" @click="router.push(summaryPath)">{{ tt('汇总表') }}</button>
              <!-- 流程管控(2026-11-11 用户口径:「新的流程管控面板应该放在产品文件列表」)——
                   入口就放在这张表的侧栏,点开是**独立页面** /rd/productFlow(版式照项目流程管控:
                   KPI + 检索 + 5 步时间轴),不再是本页里的内嵌切换。 -->
              <div v-if="isProdDocMatrix" class="as-side-btn" @click="openProductFlow">{{ tt('流程管控') }}</div>

              <!-- ② 本单操作(2026-10-16 用户口径「侧边栏按钮放得有点乱,整理一下」)——
                   **位置固定、内容随状态换**:这一段永远只放"本单这一步该做什么"。
                     草稿   = 新增 / 保存(主,实心) / 保存为草稿
                     修改中 = 提交审批(主) / 保存 / 保存为草稿
                     审批中 = 审批通过(主) / 审批驳回 / 审批情况   ← 旧版藏在「申请修改 ▼」下拉里,用户找不到
                     已归档 = 申请修改(主) / 修改记录
                   通用动作(新增/保存/保存为草稿…)来自面板元数据的工具栏动作组(sheetSideGroups);
                   **判据一条没改** —— 能不能点仍由 isDisabled(状态×身份) 与服务端门禁决定,这里只调位置与主次。
                   危险动作(删除/撤回/弃审)一律下沉到 ⑤ 危险操作,不再夹在中间。 -->
              <div class="as-side-section">{{ tt('② 本单操作') }}</div>
              <template v-for="(g, gi) in sheetSideGroups" :key="'sg' + gi">
                <div
                  class="as-side-btn"
                  :class="{ primary: btnName(g) === '保存' && curDocStatus === '草稿', disabled: isDisabled(btnName(g)) }"
                  :title="btnName(g) === '修改' ? tt('修改：退回草稿后可以继续修改，改完保存即重新归档') : ''"
                  @click="onSideAction(btnName(g))"
                >{{ tt(actionCaption(panelCode, btnName(g))) }}</div>
                <div
                  v-for="a in dropItems(g)"
                  :key="a"
                  class="as-side-btn sub"
                  :class="{ disabled: isDisabled(a) }"
                  @click="onSideAction(a)"
                >{{ tt(actionCaption(panelCode, a)) }}</div>
              </template>
              <!-- 四个受控文件:非该文件责任人只读时,把"责任人是谁"写在侧栏(否则用户只会觉得点不动)。
                   2026-10-16 用户报障「一填写保存规格书就提示报错」——真正卡点是本单的**产品编号**
                   在分发记录里查不到(实测多为 产品编号 被手改成别的值,如把封面「编号」填成 111),
                   而旧提示只说"尚未分发责任人",看不出是"哪张产品"。现在把后端原因(含产品编号)原样显示。 -->
              <div v-if="devFileGate?.applicable && devFileGate.canEdit === false"
                   style="font-size:12px;color:#e6a23c;line-height:1.7;padding:2px 0 6px;border-bottom:1px dashed #dcdfe6;margin-bottom:4px">
                <!-- 2026-10-28 用户口径:名字后面只跟「（只读）」会被读成"这个人只读"或"这一格只读",
                     实际规则是**除该负责人之外的人只读** ⇒ 提示词改成把规则说全。 -->
                <div v-if="devFileGate.ownerName">{{ tt('本文件责任人') }}：{{ devFileGate.ownerName }}（{{ tt('除表单负责人之外只读') }}）</div>
                <div v-else-if="devFileGate.reason">{{ tt(devFileGate.reason) }}</div>
                <div v-else>{{ tt('尚未分发责任人') }}：{{ tt('请先在产品信息表点「分发责任人」') }}</div>
              </div>
              <!-- 规格书两级分发:已分配单展示归属;非 责任人∪总负责人∪管理员 只读 -->
              <div v-if="panelCode === 'RD_SPEC_DOC' && specDocAssign?.hasAssign"
                   style="font-size:12px;color:#606266;line-height:1.7;padding:2px 0 6px;border-bottom:1px dashed #dcdfe6;margin-bottom:4px">
                <div>{{ tt('责任人') }}：{{ specDocAssign.ownerName || specDocAssign.owner }}<span v-if="specAssignBlocked">（{{ tt('只读') }}）</span></div>
                <div>{{ tt('总负责人') }}：{{ specDocAssign.supervisorName || specDocAssign.supervisor || tt('未落实') }}</div>
              </div>
              <!-- 审批闭环(2026-10-16 侧栏整理:从「申请修改 ▼」下拉与 hasApprovalBtns 特例里**提出来**,独立成一段)
                   —— 门禁逐条与原来一致,只是不再按面板藏:
                     · 提交审批:仅标准流文书面板(QC_INSP_REC / RD_DOM_TEST / 品质单据 / 出厂检验报告)需要显式提交 ——
                       自动送审的文书面板保存后直接等待首审，提交人可以撤回本次申请;
                     · 审批通过 / 审批驳回:状态∈{审批中,待二级审批} + 有审批权者(管理员 ∪ 角色勾了审核反审核);
                       一级节点排除提交人本人(服务端 ButtonService 编制与审批分离必拒,这里提前禁用并说明原因);
                       二级节点只认被一级选中的二级审核人(l2ApproverNow,被选中即授权,不依赖角色审批权);
                     · 主按钮 = 审批通过(实心):它就是"本单这一步"的动作。
                   弃审 → ⑤ 危险操作。 -->
              <template v-if="hasApprovalBtns && ['草稿', '修改中'].includes(curDocStatus)">
                <div class="as-side-btn" :class="{ disabled: isDisabled('提交审批') }" @click="onSideAction('提交审批')">{{ tt('提交审批') }}</div>
                <!-- 2026-11-13 用户口径「单据的按钮界面都需要加上审核」:纸面文书(来料检验记录 / 数据记录表 /
                     品质单据…)的侧栏也放一颗直审,和工具栏那颗同一条判据(有审批权 ∪ 状态∈草稿/修改中,
                     已提交审批的只能用「审批通过」——见 isDisabled/disabledReason 的 DIRECT_AUDIT_ACTION 分支)。 -->
                <div
                  v-if="canAuditHere()"
                  class="as-side-btn"
                  :class="{ disabled: isDisabled('审核') }"
                  :title="isDisabled('审核') ? disabledReason('审核') : tt('审核：一步到位（草稿 → 已审核），不需要再走提交审批')"
                  @click="onSideAction('审核')"
                >{{ tt('审核') }}</div>
              </template>
              <template v-if="!sideReadonly && IN_APPROVAL.includes(curDocStatus)">
                <template v-if="approvalBtnsVisible">
                  <div
                    class="as-side-btn primary"
                    :class="{ disabled: isDisabled('审批通过') }"
                    :title="isDisabled('审批通过') ? disabledReason('审批通过') : ''"
                    @click="onSideAction('审批通过')"
                  >{{ tt(approveBtnLabel) }}</div>
                  <!-- 2026-10-28:授予「本人自审」时提前说清楚 —— 别让人以为这条通过和平时一样 -->
                  <div v-if="selfAuditNow" class="as-side-hint">{{ tt('本单由你提交；本面板没有其他审批人（或已授「本人自审」），通过后会记为自审') }}</div>
                  <div
                    class="as-side-btn"
                    :class="{ disabled: isDisabled('审批驳回') }"
                    :title="isDisabled('审批驳回') ? disabledReason('审批驳回') : ''"
                    @click="onSideAction('审批驳回')"
                  >{{ tt(rejectBtnLabel) }}</div>
                </template>
                <!-- 轮不到我处理:不藏成"什么都没有"(用户会以为流程坏了),也不给点了必被拒的按钮,
                     只把"现在在等谁"说出来 —— 见 approvalBtnsVisible 注释 -->
                <div v-else class="as-side-hint">{{ tt(approvalWaitingTip) }}</div>
                <button v-if="showWithdraw" type="button" class="as-side-btn" data-action="withdraw-approval"
                  :disabled="withdrawing" @click="onSideAction('撤回审批')">{{ tt('撤回审批') }}</button>
              </template>
              <ProductBomApproval v-if="panelCode === 'RD_PROD_INFO'" :key="curDocNo" ref="bomApprovalRef"
                :doc-no="curDocNo" :head="cur" :dirty="inlineDirtyFlag"
                :allowed="!productDraftReadOnly && canPanelDo(user, panelCode, 'bomapprove')" />
              <div class="as-side-btn sub" @click="onSideAction('审批情况')">{{ tt('审批情况') }}</div>
              <!-- 直接「审核 / 弃审」入口(2026-10-17 用户口径「为当前制程检验单增加审核」;
                   2026-10-18 首件检验单同口径放开)。
                   ⚠ 2026-11-06 起**直审入口整体撤掉**:制程/首件两张单并入质量单据两级审批
                     (见 DIRECT_AUDIT_PANELS 已清空、L2_DOC_PANELS 已登记),后端会拒直审 ⇒
                     审批与弃审改由上面的统一审批组 / ⑤危险操作段承担;本块保留只为将来某个工序
                     检验单确要走直审时把面板码加回名单即可。 -->
              <template v-if="canDirectAuditHere">
                <div class="as-side-btn" :class="{ disabled: isDisabled('审核') }" @click="onSideAction('审核')">{{ tt('审核') }}</div>
                <div class="as-side-btn" :class="{ disabled: isDisabled('弃审') }" @click="onSideAction('弃审')">{{ tt('弃审') }}</div>
              </template>
              <!-- 产品变更申请单(RD_CHANGE,2026-09-21):会签子流程(审批本身走上面的统一审批块)。
                   状态链 草稿 →(填写中)→ 会签中(可选，会签人可填本部门行)→ 待批准(admin 终审) → 已生效;驳回回草稿。
                   显隐按"状态 × 身份":发起人(∪管理员)才提交/撤回,会签人(∪管理员)才签。服务端每步都再校验一次身份。
                   2026-10-16 侧栏整理:本块的「审批通过/审批驳回/审批情况」删掉 —— 已并入统一审批块,不再重复渲染。 -->
              <template v-if="isChangePanel">
                <div v-if="['草稿', '修改中'].includes(curDocStatus) && cur['需会签'] === '是' && isChangeInitiator"
                     class="as-side-btn primary" @click="onSideAction('提交会签')">{{ tt('提交会签') }}</div>
                <template v-if="curDocStatus === '会签中'">
                  <!-- 2026-11-24 用户口径：「现在会签人只能点会签通过，但是不能填对应的部门评审意见」
                       ⇒ 会签中只放开「三、部门评审意见」的本部门行；点会签通过前会自动保存一次。 -->
                  <div v-if="changeSignoffFillOpen" class="as-side-hint">{{ tt('会签人可在「三、部门评审意见」填写本部门那一行，保存后再点「会签通过」') }}</div>
                  <div v-if="iAmChangeSigner" class="as-side-btn primary" @click="onSideAction('会签通过')">{{ tt('会签通过') }}</div>
                  <div v-if="iAmChangeSigner" class="as-side-btn" @click="onSideAction('会签驳回')">{{ tt('会签驳回') }}</div>
                  <div v-if="isChangeInitiator" class="as-side-btn sub" @click="onSideAction('撤回会签')">{{ tt('撤回会签') }}</div>
                </template>
                <div v-if="['草稿', '修改中'].includes(curDocStatus) && cur['需会签'] !== '是' && isChangeInitiator"
                     class="as-side-btn primary" @click="onSideAction('提交审批')">{{ tt('提交审批') }}</div>
              </template>
              <!-- 申请修改:2026-10-18 起**融合进「弃审」** —— 用户口径「把这两个融合,按钮名写为弃审,
                   也是需要申请修改审批之后才可以弃审」:
                   已归档单据点「弃审」= 先填修改原因发起申请修改;管理员审批通过(进入修改中)后再点弃审才真正退回草稿。
                   故侧栏不再单独放「申请修改」;修改申请中的审批/撤回与修改中的提交审批仍各自成条。 -->
              <div
                v-if="false"
                class="as-side-btn"
                @click="onSideAction('申请修改')"
              >{{ tt('申请修改') }}</div>
              <div v-if="isDocArchivePanel && curDocStatus === '修改中' && !productDraftReadOnly" class="as-side-btn primary" @click="onSideAction('提交审批')">{{ tt('提交审批') }}</div>
              <template v-if="isDocArchivePanel && curDocStatus === '修改申请中' && (canApproveHere() || l2ApproverNow)">
                <div class="as-side-btn primary" @click="onSideAction('修改审批通过')">{{ tt('修改审批通过') }}</div>
                <div class="as-side-btn" @click="onSideAction('修改审批驳回')">{{ tt('修改审批驳回') }}</div>
              </template>
              <!-- 修改单据(2026-11-06 用户口径「一级审批人和管理员都能看到一个修改单据按钮，点击就可以进行修改，
                   修改完成点击保存回到归档状态，但是有一个修改记录记录谁修改的什么时候」)——
                   归档态才出现;谁能改由后端 canDirectModify 判定(管理员 ∪ 本单一級审批人),前端只按身份/署名预判显示。 -->
              <div class="as-side-btn" v-if="canDirectModifyDoc" @click="onSideAction('修改单据')">{{ tt('修改单据') }}</div>
              <div class="as-side-btn" v-if="isModLogPanel" @click="openModifyLog">{{ tt('修改记录') }}</div>
              <!-- ③ 流程(2026-10-16 侧栏整理):本面板的**业务流转**按钮单独成段,与通用动作彻底分开。
                   数字 1/2/3 = 业务顺序(立项:定级 → 分发对接人 → 确认责任人;产品信息表:分发责任人 → 规格书分发),
                   已完成的显示当前值(如「项目定级 · 二级」「分发对接人 · 系统管理员」)。
                   ⚠ 显隐与置灰仍全部来自后端(rdApprovalFlowState / canGradeProject / canDevDispatch…),一条判据没改。 -->
              <div v-if="panelCode === 'RD_APPROVAL' || panelCode === 'RD_PROD_INFO' || sampleActions.length || (isDevFilePanel && pendingDocs.rows.length)"
                   class="as-side-section">{{ tt('③ 流程') }}</div>
              <button v-for="action in sampleActions" :key="action.grant" type="button"
                      class="as-side-btn sample-stock" :class="{ disabled: !sampleReady || sampleBusy }"
                      :disabled="!sampleReady || sampleBusy" :title="sampleReady ? tt(action.name) : tt('样品单通过审核后才能生单')"
                      @click="generateSampleStock(action)">{{ tt(action.name) }}</button>
              <!-- 🔴 2026-10-28 第二轮：侧栏「定级分发」按钮**已删除** ——
                   用户口径「在审批人点击审批通过的时候弹窗能定级能选对接人，把定级分发这个按钮去掉，
                   就是把定级分发的功能合并到审批通过里面」。
                   定级 + 分发对接人现在只在「审批通过」弹窗里做（apvLevel + apvLiaison）。
                   下面这条「补发对接人」是**极窄的补救入口**：只对「已审批但无对接人」的单显示
                   （历史单审批时还没有对接人字段，正式账套实测 2 张）—— 判据来自后端
                   rdFlow.canRepairLiaison，正常单据恒 false，界面上看不到。 -->
              <div
                class="as-side-btn"
                v-if="panelCode === 'RD_APPROVAL' && rdFlow.canRepairLiaison"
                :class="{ disabled: !rdFlow.canRepairLiaison }"
                :title="repairLiaisonTip"
                @click="openRepairLiaison"
              ><span class="as-side-step">1</span>{{ tt('补发对接人') }}{{ rdFlow.level ? '·' + rdFlow.level : '' }}</div>
              <!-- 对接人签核(2026-10-08 研发流程图④):对接人签核并在同一弹窗里选择项目责任人 -->
              <div
                class="as-side-btn"
                v-if="panelCode === 'RD_APPROVAL'"
                :class="{ disabled: !rdFlow.canConfirmOwner }"
                :title="ownerSignTip"
                @click="openOwner"
              ><span class="as-side-step">2</span>{{ tt('对接人签核') }}{{ rdFlow.ownerName ? '·' + tt('责任人') + ' ' + rdFlow.ownerName : (rdFlow.liaisonName ? '·' + rdFlow.liaisonName : '') }}</div>
              <!-- 责任人确认收到(2026-10-19 用户口径:流程第 4 步)
                   「对接人签核然后选择责任人,责任人只需要确认收到就可以开始填写项目实施计划了」。
                   ⚠ 显隐/置灰全部来自后端 canConfirmReceipt(责任人本人 ∪ 管理员),确认后才放开 RD_PLAN 填单。 -->
              <div
                class="as-side-btn"
                v-if="panelCode === 'RD_APPROVAL'"
                :class="{ disabled: !rdFlow.canConfirmReceipt }"
                :title="receiptTip"
                @click="openReceipt"
              ><span class="as-side-step">3</span>{{ tt('责任人确认收到') }}{{ rdFlow.ownerAck ? '·' + tt('已确认') : '' }}</div>
              <!-- 分发责任人(2026-09-20;原名「产品开发下发」):仅产品信息表;
                   已归档 **且 二级审核人 ∪ 管理员** 才可点;已分发后按钮变「改责任人」(分发后随时可改) -->
              <div
                class="as-side-btn"
                v-if="panelCode === 'RD_PROD_INFO'"
                :class="{ disabled: !canDevDispatch || devDispatch.busy }"
                :title="devDispatch.dispatched ? tt('重新分发/调整四个文件的责任人')
                  : (canDevDispatch ? tt('把四个下游文件各自分给责任人')
                    : (curDocStatus === '已归档' ? tt('仅二级审核人或管理员可分发责任人') : tt('仅已归档的产品信息表可分发责任人')))"
                @click="onDevDispatch"
              ><span class="as-side-step">1</span>{{ devDispatch.dispatched ? tt('改责任人') : tt('分发责任人') }}</div>
              <!-- 规格书两级分发(第二级):已下发产品出现;仅总负责人/管理员可用,负责人未落实(挂起)时置灰 -->
              <div
                class="as-side-btn"
                v-if="panelCode === 'RD_PROD_INFO' && devDispatch.dispatched"
                :class="{ disabled: !canSpecDispatch }"
                :title="canSpecDispatch ? tt('把该产品的规格书单据分发给责任人填写')
                  : (devDispatch.supervisorResolved ? tt('仅总负责人或管理员可分发规格书') : tt('产品信息表「责任人」未匹配到启用账号，任务挂起'))"
                @click="openSpecAssign"
              ><span class="as-side-step">2</span>{{ tt('规格书分发') }}</div>
              <!-- 待开发单据(2026-10-10):四个下游面板(规格书/成型工艺清单/组装工艺清单/出货检验计划表)
                   各自一个按钮,**只有被分发到该面板的人**才看得到 —— 显隐判据是 pendingDocs.rows.length>0,
                   它由后端 /px/rdDev/pendingDocs 按 rd_dev_task 的负责人过滤后下发,前端不自己算权限。
                   红点数字 = pendingCount(rows 里「未开发」的条数),为 0 时整个红点不渲染。 -->
              <div
                v-if="isDevFilePanel && pendingDocs.rows.length"
                class="as-side-btn has-badge"
                @click="openPendingDocs"
              >{{ tt('待开发单据') }}<span v-if="pendingDocs.pendingCount > 0" class="pending-docs-badge">{{ pendingDocs.pendingCount }}</span></div>
              <!-- 工具栏动作组已在「② 本单操作」段渲染(2026-10-16 侧栏整理:不再落在流程按钮之后) -->
              <!-- ── 文档输出(2026-10-09 归位) ──
                   只有真正"出文档"的两个按钮留在这里;其余(项目定级 / 分发对接人 / 确认责任人 /
                   分发责任人 / 规格书分发 / 以及上面的工具栏动作组 新增·选单·保存·删除·审批·生单·刷新·更多)
                   一律归「单据操作」。此前本标题夹在它们**之前**,把它们全归到了「文档输出」下面。 -->
              <!-- ④ 文档输出(2026-10-09 归位;2026-10-16 侧栏整理加序号) -->
              <div class="as-side-section">{{ tt('④ 文档输出') }}</div>
              <!-- 打印:独立按钮(与导出分离;导出走格式选择 PDF/Excel) -->
              <div v-if="isApprovalDoc" class="as-side-btn" @click="printApprovalSheet">{{ tt('打印') }}</div>
              <!-- 对外正式报表:后端 JasperReports 模板(IT 维护版式:公司抬头+页眉页脚+页码)。
                   该面板在 reports/report-templates.properties 里登记了模板才出现 —— 没有模板时前端完全无感。
                   2026-10-28:特采单(QC_TC_IN)按用户口径隐藏本按钮,见 DOC_OUTPUT_HIDDEN -->
              <div v-if="!isRdPanel && (reportListSelectable || reportTemplates.length || user.isAdmin) && !docOutputHiddenSet.has('导出报表')" class="as-side-btn" @click="reportVisible = true">{{ tt('导出报表') }}</div>
              <!-- 导出 / 扫描填单(2026-10-09 用户口径「导出和扫描填单放到下边」):
                   原混在「单据操作」的工具栏动作组里(见 APPROVAL_SIDE_EXCLUDE 已把它们排除),
                   现显式放在侧栏末尾的「文档输出」下,与 打印/导出报表 同组。
                   2026-10-28:特采单(QC_TC_IN)按用户口径隐藏「导出」,见 DOC_OUTPUT_HIDDEN -->
              <div
                v-if="!docOutputHiddenSet.has('导出')"
                class="as-side-btn"
                :class="{ disabled: isDisabled('导出') }"
                @click="onSideAction('导出')"
              >{{ tt('导出') }}</div>
              <div
                v-if="!sideReadonly"
                class="as-side-btn"
                :class="{ disabled: isDisabled('扫描填单') }"
                @click="onSideAction('扫描填单')"
              >{{ tt('扫描填单') }}</div>

              <!-- 标注笔 / 橡皮擦(2026-10-16;2026-10-27 简化):仅**研发管理面板**(RD_*)且已载单据时出现。
                   标注只落在**只读纸面与打印**上 —— 可编辑态的值在 <input> 里,HTML 无法只给其中几个字上色。

                   🔴 2026-10-27 用户口径(#11)「字体颜色标注调出易误操作操作,需要简化」——
                   旧交互是**三步**:① 点「标注笔」进模式 → ② 纸面划选 → ③ 弹色盘选色。
                   误操作根源是第 ① 步:进了模式之后整张纸被切成只读(`:editable` 关掉),
                   用户以为"点了没反应"或"纸变成不能填了",而按钮还亮着、很容易忘记退出。
                   简化后按**纸面是否本来就只读**分流(见下方 annPenReady):
                     · 已审核/已归档的纸(最常标注的场景)**划选即出色盘**,不用点按钮 —— 三步变两步;
                     · 草稿/可编辑的纸仍先点「标注笔」:那里鼠标划选还要用来"选字改内容",
                       不区分就会误触。这时「标注笔」才是真正的模式开关。
                     · 「橡皮擦」始终是独立模式(点字即擦),用完再点一次退出。 -->
              <template v-if="annActive">
                <div
                  class="as-side-btn"
                  :style="annMode === 'pen' ? 'background:#116a5b;color:#fff' : ''"
                  @click="toggleAnnMode('pen')"
                >{{ tt('标注笔') }}</div>
                <div
                  class="as-side-btn"
                  :style="annMode === 'eraser' ? 'background:#b94d3f;color:#fff' : ''"
                  @click="toggleAnnMode('eraser')"
                >{{ tt('橡皮擦') }}</div>
                <!-- 模式提示:说明"现在能做什么"。
                     2026-10-28 最终版:回到**划选即弹**(业界主流)。
                     中间那版"划选后再点一下"实战不可用 —— 浏览器第二次点击 mousedown 会先清选区,
                     两种语义分不开,表现为"点了弹不出来"。 -->
                <div class="as-side-hint">
                  {{ tt(annMode === 'eraser'
                    ? '点击已标注的文字即可擦除；再点一次「橡皮擦」退出'
                    : '划选要标注的文字即弹出颜色盘') }}
                </div>
              </template>
              <!-- 字段管理:配置类动作(动态字段 / 备用列池),不属于"本单操作" ⇒ 归到输出段末尾,弱化显示 -->
              <!-- 2026-11-11 用户口径「设计库设计这个的显示框」：原来走 .sub（透明无边框的纯文本），
                   在侧栏里看着不像可点的东西。按 antd 默认按钮规格单独加一圈框：
                   边框 colorBorder #d9d9d9 / 高 controlHeight 32 / 圆角 borderRadius 6 / 白底 colorBgContainer /
                   文字 colorText rgba(0,0,0,.88)，hover 转 colorPrimary #1677ff。 -->
              <div v-if="hasFieldAdmin" class="as-side-btn sub boxed" @click="onSideAction('字段管理')">{{ tt('字段管理') }}</div>

              <!-- ⑤ 危险操作(2026-10-16 侧栏整理):破坏性 / 中断性动作统一沉底 + 红色描边 ——
                   原先「删除」在段首、弃审夹在中间,容易误触也难找。
                   判据一条没改:删除走 isApprovalDoc;撤回删除/修改申请只在自己那个申请态出现;
                   弃审走 canUnauditHere(已审核·已归档 + 审批权或四文件责任人,与后端 unaudit 同口径);
                   QC/标准流面板沿用原「有审批权就给按钮、按状态置灰」的显隐口径。 -->
              <div v-if="!sideReadonly && (isApprovalDoc || curDocStatus === '修改申请中' || canUnauditHere || (hasApprovalBtns && canApproveHere()))"
                   class="as-side-section">{{ tt('⑤ 危险操作') }}</div>
              <!-- 删除组:整单删除;下拉含管理员删除审批(通过/驳回);删除申请中出「撤回删除申请」(卡死单据出口)。
                   菜单贴底 ⇒ flip-up 向上展开(否则超出侧栏可视区)。 -->
              <div class="as-side-del danger" v-if="isApprovalDoc && !sideReadonly">
                <div class="as-side-btn-row">
                  <div class="as-side-btn" style="flex: 1" @click="onSideAction('删除')">{{ tt('删除') }}</div>
                  <div class="as-side-caret" :title="tt('更多操作')" @click.stop="openDelMenu = !openDelMenu">▼</div>
                </div>
                <div v-if="curDocStatus === '删除申请中'" class="as-side-btn" @click="pickDelAction('撤回删除申请')">{{ tt('撤回删除申请') }}</div>
                <div v-if="openDelMenu" class="as-side-menu flip-up" @click.stop>
                  <div class="as-side-menu-item danger" @click="pickDelAction('删除')">{{ tt('删除') }}（{{ tt('整单删除') }}）</div>
                  <template v-if="canApproveHere()">
                    <div class="as-side-menu-item danger" @click="pickDelAction('删除审批通过')">{{ tt('删除审批通过') }}</div>
                    <div class="as-side-menu-item danger" @click="pickDelAction('删除审批驳回')">{{ tt('删除审批驳回') }}</div>
                  </template>
                </div>
              </div>
              <!-- 修改申请中:卡死时由发起人本人或审批人撤回 -->
              <div v-if="isDocArchivePanel && curDocStatus === '修改申请中'" class="as-side-btn" @click="onSideAction('撤回修改申请')">{{ tt('撤回修改申请') }}</div>
              <!-- 反审核(弃审)—— 用户口径 2026-10-16「加上可反审核的机制,方便申请修改」:
                   文书归档面板在「已审核/已归档」时,走「申请修改→管理员审批→修改→再归档」闭环太重;
                   有审批权的人(∪管理员,四文件面板另放该文件责任人)可直接反审核退回草稿,改完保存即重新归档。
                   后端 ButtonService.unaudit 对归档一族**先落快照**(snapshotOnUnaudit),修改记录照样逐条留痕。 -->
              <div
                v-if="!productDraftReadOnly && (canUnauditHere || (hasApprovalBtns && canApproveHere()))"
                class="as-side-btn"
                :class="{ disabled: isDisabled('弃审') }"
                :title="tt('弃审：已审核直接退回草稿；已归档需先申请修改并经审批(修改中)后才可弃审')"
                @click="onSideAction('弃审')"
              >{{ panelCode === 'RD_PROD_INFO' ? tt('整单弃审') : tt('弃审') }}</div>
            </div>
          </template>
        </div>
      </div>

      <!-- 标注色盘(选中文字后浮出;position:fixed 用视口坐标,内联样式免动本文件巨大的样式段)。
           点色即落库并关闭;「加粗」是叠加开关,勾上再点色 = 该段着色且加粗。
           2026-10-28:加 .ann-palette 类 —— 原来它只靠内联样式,没有任何可选择的标识,
           探针/测试无法确认"到底弹没弹"(只能靠肉眼看截图)。 -->
      <div
        v-if="annPending"
        class="ann-palette"
        :style="`position:fixed;left:${annPending.x + 8}px;top:${annPending.y + 8}px;z-index:3000;background:#fff;border:1px solid #d8d8d8;border-radius:6px;box-shadow:0 6px 20px rgba(0,0,0,.16);padding:8px 10px;width:172px`"
      >
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">
          <i
            v-for="cc in ANNOTATION_COLORS"
            :key="cc"
            :title="cc"
            :style="`display:block;width:22px;height:22px;border-radius:4px;cursor:pointer;border:1px solid rgba(0,0,0,.12);background:${cc}`"
            @click="pickAnnColor(cc)"
          ></i>
        </div>
        <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#333;margin-bottom:8px">
          <input v-model="annBold" type="checkbox" /> {{ tt('加粗') }}
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <span style="font-size:12px;color:#888;cursor:pointer" @click="annPending = null">{{ tt('取消') }}</span>
        </div>
      </div>
    </template>
    <div v-if="reportMode" class="report-body" :class="{ 'has-dock': isStockDetail }" v-loading="loading">
      <div class="report-heading">
        <strong>{{ panelName }}</strong>
        <span>{{ reportPeriod }}</span>
        <template v-if="reportListSelectable && workFiltered">
          <span class="work-conditions" :title="workFilterText">{{ workFilterText }}</span>
          <el-button size="small" link type="primary" @click="clearWorkFilters">{{ tt('清空筛选') }}</el-button>
        </template>
      </div>
      <!-- 分仓库选择(2026-10-15,库存明细):与采购入库单「选单」弹窗同款的勾选列表,只是数据源 = 仓库档案,
           勾选后按编码多选过滤主表(condition._whCodes,后端走 IN)。浮层定位,不改表格结构。 -->
      <aside v-if="isStockDetail" class="wh-dock" :style="{ top: (mcNotice ? 96 : 52) + 'px' }">
        <!-- 浮层定位:标题条与(可能的)提示条都占位在表格上方,故 top 随提示条是否出现而变(52 / 96) -->
        <div class="wh-dock-head">{{ tt('分仓库') }}</div>
        <div class="wh-dock-meta">{{ tt('共有数据') }}:{{ whDockRows.length }} {{ tt('条') }}</div>
        <div class="wh-dock-list">
          <!-- 用户 2026-10-15 第五轮:① 勾选即查询(没有查询按钮)② 只能勾一个 ③ 一个都没勾 = 空列表 -->
          <el-checkbox
            v-for="w in whDockRows"
            :key="w.code"
            :label="w.code"
            :model-value="whDockSelected === w.code"
            class="wh-dock-item"
            @change="() => pickWhDock(w.code)"
          >
            <span class="wh-dock-name">{{ w.name }}</span>
            <span class="wh-dock-code">{{ w.code }}</span>
          </el-checkbox>
        </div>
        <div class="wh-dock-tip">{{ tt('勾选仓库即查询(单选);不勾选显示全部') }}</div>
      </aside>
      <!-- 顶部常驻提示(用户口径:取消月结后要一直有一串「还没上月月结」的提示) -->
      <div v-if="isStockDetail && mcNotice" class="mc-notice">
        <el-icon><WarningFilled /></el-icon>
        <span>{{ tt(mcNotice) }}</span>
      </div>
      <el-table
        class="report-table"
        :data="reportList"
        :row-class-name="finishStockRow"
        border
        stripe
        size="small"
        height="100%"
        show-summary
        :summary-method="sumMethod"
        empty-text="暂无符合条件的数据"
        @row-click="(row) => (current = row)"
        @selection-change="(rows) => (reportChecked = rows)"
        @expand-change="onMcExpand"
      >
        <!-- 报工记录勾选行(2026-11-24 用户口径「可以选择出所选行导出 Excel」):
             勾选列只在 WO_REPORT_LIST 出;勾选后「导出报表 → 导出 Excel（勾选行）」按这些行出表。
             其它报表/条码面板不受影响(qrKey 的勾选列是另一套)。 -->
        <el-table-column v-if="reportListSelectable" type="selection" width="42" fixed="left" />
        <el-table-column type="index" :label="tt('序号')" width="58" fixed="left" :index="(i) => (query.pageNo - 1) * query.pageSize + i + 1" />
        <!-- 报表面板的勾选列(2026-10-18,条码管理三面板):报表模式走的是这张表,不经过 blocks,
             所以勾选列必须在这里单独出一列 —— 行键 = metadata.qrLabelKey(条码面板=「码内容」,一批一码),
             勾选后工具栏「打印标签」按所选行出纸,并到 yj_barcode_label_log 留痕 -->
        <el-table-column v-if="qrKey" width="40" fixed="left" align="center">
          <template #header>
            <el-checkbox
              :model-value="qrReportAllChecked"
              :indeterminate="qrReportSomeChecked"
              :title="tt('本页全选')"
              @change="(v) => qrToggleReportPage(v)"
            />
          </template>
          <template #default="{ row }">
            <el-checkbox
              :model-value="qrSel.has(qrRowKey(row))"
              :disabled="!qrRowKey(row)"
              @change="() => qrToggleRow(row)"
            />
          </template>
        </el-table-column>
        <!-- 库存月结明细(2026-10-15):展开该 (物料,仓库,批号) 在「上月」的全部单据 —— **一张表**,
             不按 入库/出库/结转 分组(用户口径:看「单据类型」就行);月结结转行显示成「2026-09月结」;
             数量带方向(入库正/出库负)⇒ 整串单据的合计就是该月净变动 -->
        <el-table-column v-if="isStockDetail" type="expand" width="46">
          <template #default="{ row }">
            <div class="mc-detail">
              <div v-if="!mcDetail[row.id]" class="mc-detail-loading">{{ tt('展开加载中') }}…</div>
              <template v-else>
                <div class="mc-detail-title">
                  {{ tt('单据明细') }} ·
                  {{ tt('上月') }} {{ mcDetail[row.id]['上月期间'] }}
                  {{ tt('月结状态') }}:{{ mcDetail[row.id]['上月状态'] }}
                </div>
                <div v-if="mcDetail[row.id]['月结快照']" class="mc-detail-snap">
                  <!-- 「期初数量」= 上上个月(如 8 月)的月末结转,也就是被结那个月(9 月)的期初 ——
                       用户第十二轮点名,故把来源月份写在数字后面,免得被当成本月数 -->
                  <span class="mc-snap-item">
                    <b>{{ tt('期初数量') }}</b>{{ mcDetail[row.id]['月结快照']['期初数量'] ?? '—' }}
                    <i class="mc-snap-note">({{ mcDetail[row.id]['期初月份'] }}{{ tt('月末结转') }})</i>
                  </span>
                  <span class="mc-snap-item"><b>{{ tt('入库数量') }}</b>{{ mcDetail[row.id]['月结快照']['入库数量'] ?? '—' }}</span>
                  <span class="mc-snap-item"><b>{{ tt('出库数量') }}</b>{{ mcDetail[row.id]['月结快照']['出库数量'] ?? '—' }}</span>
                  <span class="mc-snap-item"><b>{{ tt('结存数量') }}</b>{{ mcDetail[row.id]['月结快照']['结存数量'] ?? '—' }}</span>
                  <span class="mc-snap-item"><b>{{ tt('最晚出库日期') }}</b>{{ mcDetail[row.id]['月结快照']['最晚出库日期'] ?? '—' }}</span>
                </div>
                <div v-else class="mc-detail-snap mc-dim">
                  {{ mcDetail[row.id]['上月状态'] === '已取消'
                    ? tt('上月月结已取消,以下陈列该月原始单据')
                    : tt('上月未月结,以下陈列该月原始单据') }}
                </div>
                <!-- 口径提示(2026-10-20 用户两次追问「月结后为什么还会有 9 月份的单据」「为什么部分批次有结转行、
                     部分没有」之后补):已月结时上月一律只显示「月结」那一条 —— 有余额的批次是结转行,
                     月末结存为 0 的批次按口径不写结转行、这里显示 0;上月的原始单据不再铺(它们只有净额、没有期初,
                     拿来当余额必错),要看那几笔请走「库存台账」按日期查。 -->
                <div v-if="mcDetail[row.id]['上月状态'] === '已月结'" class="mc-detail-snap mc-dim mc-dim-tip">
                  {{ tt('已月结:上月只显示月结(月末结存为 0 的批次显示 0,不写结转行);上月原始单据请在库存台账按日期查看') }}
                </div>
                <!-- 注:此前的「统一预警」输入框 + 应用按钮已按用户 2026-10-15 当日改口径
                     (「统一预警是对所有数据的,要放在按钮栏那里,点击给弹窗」)**移到工具条 + 弹窗**,
                     展开区只保留下面批次表里的**按批次单独设置**(走 /api/stock/warn/set)。 -->
                <!-- **二次展开**(用户 2026-10-15 第十五轮:「根据统一批次号不同单据做二次展开」):
                     外层 = 批次号一行(汇总:月结数量 / 当月单据数 / 当月合计 / 余额),
                     点该行的 `>` 再展开 ⇒ 该批次的单据明细(**第一条是月结**,后面是当月单据)。 -->
                <el-table v-if="(mcDetail[row.id]['单据明细'] || []).length"
                          :data="mcBatchGroups(row.id)" size="small" border row-key="批次号">
                  <el-table-column type="expand" width="46">
                    <template #default="{ row: g }">
                      <el-table :data="g.单据" size="small" border max-height="300">
                        <el-table-column prop="单据日期" :label="tt('单据日期')" width="110" />
                        <el-table-column prop="单据类型" :label="tt('单据类型')" width="150" />
                        <el-table-column prop="单据编号" :label="tt('单据编号')" min-width="170" />
                        <el-table-column prop="数量" :label="tt('数量')" width="110" align="right" />
                        <!-- 单价:用户 2026-10-15「把单价也给我删除了」⇒ 不展示 -->
                        <el-table-column prop="往来单位" :label="tt('往来单位')" min-width="150" />
                        <el-table-column prop="经手人" :label="tt('经手人')" width="100" />
                      </el-table>
                    </template>
                  </el-table-column>
                  <el-table-column prop="批次号" :label="tt('批次号')" width="150">
                    <template #default="{ row: g }">
                      {{ g.批次号 || tt('无批次号') }}
                    </template>
                  </el-table-column>
                  <el-table-column prop="月结数量" :label="tt('月结数量')" width="120" align="right" />
                  <el-table-column prop="当月单据数" :label="tt('当月单据数')" width="110" align="right" />
                  <el-table-column prop="当月合计" :label="tt('当月合计')" width="110" align="right" />
                  <el-table-column prop="余额" :label="tt('余额')" width="110" align="right" />
                  <!-- 预警数量:库存明细里直接设置(用户 2026-10-15 第十六轮)。落库到 kucun.[预警数量],
                       出库审批时按「出库后余额 < 预警数量」拦截(StockWarnService.checkOutbound)。
                       余额低于预警时数字标红,一眼看出哪批要警戒。
                       权限(2026-10-15 用户改口径:只有库存明细用 warn 词):没勾「预警配置」的角色
                       **输入框整体不渲染**(只读文本展示阈值),服务端同词闸门兜底。 -->
                  <el-table-column :label="tt('预警数量')" width="160">
                    <template #default="{ row: g }">
                      <el-input-number v-if="canConfigWarnHere" size="small" :controls="false" :min="0" style="width: 110px"
                                       :model-value="mcWarn(row.id, g.批次号)"
                                       @change="(v) => saveMcWarn(row, g.批次号, v)" />
                      <span v-else>{{ mcWarn(row.id, g.批次号) }}</span>
                      <span v-if="g.余额 < mcWarn(row.id, g.批次号)" class="mc-warn-hit">{{ tt('低于预警') }}</span>
                    </template>
                  </el-table-column>
                  <el-table-column :label="tt('首次月结')" min-width="140">
                    <template #default="{ row: g }">
                      {{ (g.单据.find((x) => String(x['单据类型'] || '').includes('月结')) || {})['单据编号'] || '—' }}
                    </template>
                  </el-table-column>
                </el-table>
                <div v-else class="mc-detail-snap mc-dim">
                  {{ mcDetail[row.id]['上月状态'] === '已月结'
                    ? tt('上月期末结存为 0,无结转行')
                    : tt('上月无出入库单据') }}
                </div>
              </template>
            </div>
          </template>
        </el-table-column>
        <template v-for="column in reportColumnTree" :key="column.label">
          <el-table-column v-if="column.children" :label="tt(column.label)" align="center">
            <el-table-column
              v-for="child in column.children"
              :key="child.prop"
              :prop="child.prop"
              :min-width="child.width"
              :align="child.align"
              :show-overflow-tooltip="!child.wrap"
            >
              <template #header>
                <div class="report-col-container">
                  <span class="report-col-title">{{ tt(child.label) }}</span>
                  <span class="report-col-operator" :class="{ 'has-sort': reportSortOn(child.prop) }">
                    <span class="report-col-sorter"
                          :class="{on: reportSortOn(child.prop)}"
                          :title="tt('点击排序：升序 → 降序 → 取消')"
                          @click.stop="cycleReportSort(child.prop)">{{ reportSortCaret(child.prop) }}</span>
                    <span v-if="hasDistinctValues(child.prop)"
                          class="report-col-filter"
                          :class="{on: reportCols.isFiltered(child.prop)}"
                          @click.stop="openFilterAt(child.prop, $event)">
                      <el-icon><Filter /></el-icon>
                    </span>
                  </span>
                </div>
              </template>
            </el-table-column>
          </el-table-column>
          <el-table-column
            v-else
            :prop="column.prop"
            :min-width="column.width"
            :align="column.align"
            :show-overflow-tooltip="!column.wrap"
          >
            <template #default="{ row }">
              <template v-if="isStockStatus && column.prop === '预警数量'">
                <el-input-number
                  v-if="warnEdit.id === row.id"
                  ref="warnEditRef"
                  v-model="warnEdit.value"
                  :controls="false"
                  :min="0"
                  :precision="0"
                  size="small"
                  class="warn-input"
                  @keyup.enter="saveWarnEdit"
                  @keyup.esc="warnEdit.id = null"
                  @blur="saveWarnEdit"
                />
                <!-- 库存状况(2026-10-15 用户改口径:库存状况不需要 warn 词):编辑入口恢复原样
                     —— 不做 warn 词判定,服务端按 add/modify 在 /px/callButton 侧校验。 -->
                <span v-else class="warn-editable" :title="tt('点击修改预警数量，留空使用默认阈值50')" @click="startWarnEdit(row)">{{ row['预警数量'] == null || row['预警数量'] === '' ? '—' : row['预警数量'] }}</span>
              </template>
              <!-- 条码面板的单号列:点击弹窗(复制编号 / 查看对应单据;跳转受面板查看权限限制) -->
              <span v-else-if="barcodeDocProp && column.prop === barcodeDocProp"
                    class="doc-no-link"
                    :title="tt('点击查看或复制编号')"
                    @click.stop="openDocNoDialog(row, column.prop)">{{ row[column.prop] }}</span>
              <!-- 出货检验明细表(2026-11-23 用户口径「实现点击对应的单号可以转到对应的单据」):
                   单据编号 → 该出货检验单(面板列表 ?docNo= 定位);工单号 → 生产工单页定位该工单行。
                   只有这两列算链接,契约与权限闸门的唯一真源 = @core/qc/qcInspDetailLinks。 -->
              <span v-else-if="reportLinkKind(column.prop) && row[column.prop]"
                    class="doc-no-link"
                    :title="tt('点击跳转到该单据')"
                    @click.stop="openReportLink(row, column.prop)">{{ row[column.prop] }}</span>
              <!-- 检验数据记录明细表(2026-11-24 恢复 2026-11-11 的交付):来料检验单号 / 检验数据记录单号
                   可点跳转(用户口径「只有上面两个才用」);采购订单 / 送料暂收单 / 采购入库单 三组
                   只显示单号+行号,走下面的普通单元格 -->
              <span v-else-if="qcRecLinkPanel(column.prop) && row[column.prop]"
                    class="doc-no-link"
                    :title="tt('点击跳转到该单据')"
                    @click.stop="gotoLinkedDoc(row[column.prop], qcRecLinkPanel(column.prop))">{{ row[column.prop] }}</span>
              <span v-else>{{ row[column.prop] }}</span>
            </template>
            <template #header>
              <div class="report-col-container">
                <span class="report-col-title">{{ tt(column.label) }}</span>
                <span class="report-col-operator" :class="{ 'has-sort': reportSortOn(column.prop),
                  'work-filter': workFilterPinned(column.prop) }">
                  <span class="report-col-sorter"
                        :class="{on: reportSortOn(column.prop)}"
                        :title="tt('点击排序：升序 → 降序 → 取消')"
                        @click.stop="cycleReportSort(column.prop)">{{ reportSortCaret(column.prop) }}</span>
                  <button v-if="workFilterPinned(column.prop) || hasDistinctValues(column.prop)"
                        type="button" :title="tt('筛选') + ' · ' + tt(column.label)"
                        class="report-col-filter"
                        :class="{on: reportCols.isFiltered(column.prop)}"
                        @click.stop="openFilterAt(column.prop, $event)">
                    <el-icon><Filter /></el-icon>
                  </button>
                </span>
              </div>
            </template>
          </el-table-column>
        </template>
        <!-- 检验数据记录明细表:已完成检验的行给「取消完成」(2026-11-24 恢复 2026-11-11 的交付)。
             待检验目录已不显示这些行(statusGate 只放行「已完成检验」),而反审核挂靠单据前必须先取消完成
             —— 见 QcCatalogService.assertLinkedRowNotCompleted。点「取消完成」把目录行回弹成
             「正在检验中」(+写一条修改记录):该行随即离开本表并重新出现在「待检验目录」。 -->
        <el-table-column v-if="qcRecDetailReopen" :label="tt('操作')" width="112" align="center" fixed="right">
          <template #default="{ row }">
            <span
              v-if="row[QC_REC_DETAIL_REOPEN.statusField] === QC_REC_DETAIL_REOPEN.doneStatus
                && (panelCode !== QC_SELF_REC_DETAIL_PANEL || row[QC_REC_DETAIL_REOPEN.rowIdField])"
              class="doc-no-link"
              :class="{ disabled: qcRecReopenBusy }"
              :title="tt('取消完成并回弹为正在检验中（之后才可反审核挂靠的检验单与检验数据记录）')"
              @click.stop="reopenCatalogRow(row)"
            >{{ tt('取消完成') }}</span>
            <span v-else class="qc-reopen-na">—</span>
          </template>
        </el-table-column>
      </el-table>
    </div>


    <!-- !isApprovalDoc:文书式面板(RD 全系)只走上方纸张分支,单据卡片(含表头字段条)整体不渲染——
         9357460 拆分报表链时此排除丢失,曾致 RD 每个面板纸张下方多出一条全空表头。
         来料检验要求同样走专属分支,单据卡片不渲染 -->
    <template v-else-if="!isApprovalDoc && !isQcInspReq">
      <!-- 单据卡片:左「单据选择」栏(送料暂收单等启用,对齐 PANDA 左停靠选择列表) + 右侧表头/明细 -->
      <div class="doc-rail-layout" :class="{ 'rail-on': !!docRailCfg && !railCollapsed }">
        <DocSelectRail
          v-if="docRailCfg"
          v-bind="railBind"
          @select="onRailSelect"
          @toggle="railCollapsed = !railCollapsed"
          @page="onRailPage"
          @search="onRailSearch"
          @check="onRailCheck"
          @check-all="onRailCheckAll"
          @tab="onRailTab"
          @sort="onRailSort"
          @date-change="onRailDateRange"
        />
        <div class="doc-rail-main">
          <div v-if="!cfgCache?.metadata?.gridOnly" class="fields header-fields udl-fields" :class="{ 'is-draft': draftEditable }">
      <!-- data-code + field-blink:保存时缺必填的表头字段由本组件自己点亮(2026-11-17 用户报障
           「点击保存后并没高亮提示是那个数据行」—— 本布局没有纸面 sheet 组件,原来只有 sheet 才有高亮) -->
      <div
        class="field" v-for="field in headerEditFields" :key="headerFieldKey(field)"
        :data-code="headerFieldKey(field)"
        :class="{ 'field-blink': isMissingHintHead(headerFieldKey(field)) }"
      >
        <label :class="{ req: field.isRequired }">{{ headerFieldLabel(field) }}<span
          v-if="printBatchLockReason(field)" class="field-lock-badge" :title="printBatchLockReason(field)"
        >{{ tt('已按材料码批次号锁定') }}</span></label>
        <template v-if="draftEditable">
          <div v-if="isRefSelect(field)" class="query-ref-select">
            <el-select
              v-model="cur[headerFieldKey(field)]"
              clearable filterable remote allow-create default-first-option
              :disabled="headerFieldLocked(field)"
              @change="(v) => onHeaderRefSelectChange(field, v)"
              :remote-method="(kw) => loadRefSelectOptions(field, headerFieldKey(field), kw)"
              :loading="refSelectData[headerFieldKey(field)]?.loading"
              :placeholder="tt('输入搜索')"
              style="width: 100%"
              @focus="checkRefMode(field, headerFieldKey(field))"
            >
              <!-- 编码型参照(refField≠displayField):候选列表与选中态都显示存值(编码),按名称挑选走 display 同名字段 -->
              <el-option
                v-for="o in (refSelectData[headerFieldKey(field)]?.options || [])"
                :key="o.value"
                :label="refShowsCode(field) ? o.value : o.label"
                :value="o.value"
              />
            </el-select>
          </div>
          <div v-else-if="isReferenceField(field)" class="query-ref">
            <el-input
              :model-value="headerRefText(field)"
              readonly
              :disabled="headerFieldLocked(field)"
              placeholder="请选择"
              @click="openHeaderRef(field)"
            />
            <el-button
              :icon="Search"
              title="打开参照"
              :disabled="headerFieldLocked(field)"
              @click="openHeaderRef(field)"
            />
          </div>
          <div v-else-if="isSelectField(field) && dictModeOf(field, headerFieldKey(field)) === 'dialog'" class="query-ref">
            <el-input
              :model-value="cur[headerFieldKey(field)]"
              readonly
              :disabled="headerFieldLocked(field)"
              :placeholder="tt('请选择')"
              @click="openDictPick(field)"
            />
            <el-button
              :icon="Search"
              :title="tt('选择')"
              :disabled="headerFieldLocked(field)"
              @click="openDictPick(field)"
            />
          </div>
          <el-select
            v-else-if="isSelectField(field)"
            v-model="cur[headerFieldKey(field)]"
            :disabled="headerFieldLocked(field)"
            clearable
            filterable
            allow-create
            @change="markInlineDirty"
          >
            <el-option v-for="option in fieldOptions(field)" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
          <el-date-picker
            v-else-if="isDateField(field)"
            v-model="cur[headerFieldKey(field)]"
            :disabled="headerFieldLocked(field)"
            type="date"
            value-format="YYYY-MM-DD"
            @change="markInlineDirty"
          />
          <el-input-number
            v-else-if="isNumberField(field)"
            v-model="cur[headerFieldKey(field)]"
            :disabled="headerFieldLocked(field)"
            :controls="false"
            @change="markInlineDirty"
          />
          <el-switch
            v-else-if="isBooleanField(field)"
            v-model="cur[headerFieldKey(field)]"
            :disabled="headerFieldLocked(field)"
            @change="markInlineDirty"
          />
          <el-input
            v-else
            v-model="cur[headerFieldKey(field)]"
            :disabled="headerFieldLocked(field)"
            @change="markInlineDirty"
          />
        </template>
        <div v-else class="field-readonly" :title="printBatchLockReason(field) || String(cur[headerFieldKey(field)] ?? '')">
          {{ formatFieldValue(field, cur[headerFieldKey(field)]) }}
        </div>
      </div>
      <!-- 采购订单:表头「送料」只读摘要(方案 A 轻量版)——一行文字;浮层挂在字段区**末尾**(见下方锚点) -->
      <button
        v-if="showBatchSummary"
        type="button"
        class="batch-sum-line"
        :title="tt('点击查看送料批次')"
        @click="openBatchDialog"
      >
        <span class="bsl-tag">{{ tt('送料') }}</span>
        <span>{{ tt('已送') }} {{ batchTab.sum.batches }} {{ tt('批') }}</span>
        <!-- 已送未编号:2026-09-21 起批次号在**采购入库单审核时**才取号,故这里点名几批还在等编号 -->
        <span v-if="batchTab.sum.pending" class="bsl-pending">({{ tt('{n} 批待编号').replace('{n}', batchTab.sum.pending) }})</span>
        <span class="bsl-sep">/</span>
        <span>{{ tt('剩余') }} {{ batchTab.sum.left }}</span>
        <span class="bsl-sep">/</span>
        <span>{{ tt('可补') }} {{ batchTab.sum.ret }}</span>
        <span class="bsl-caret">▸</span>
      </button>
    </div>

    <!-- 附件区:头表保留附件1..附件6 列位,页面单格聚合呈现,上传按序占第一个空余列位
         (单号键兜底:label=单号 的面板如来料三单/送料暂收单,数据键只有 编号/单号) -->
    <div v-if="attachFields.length && curDocNo" class="attach-strip">
      <span class="attach-strip-label">{{ tt('附件') }}</span>
      <div class="attach-slot">
        <FileAttachCell
          :panel-code="panelCode"
          :doc-no="curDocNo"
          :slots="attachKeys"
          :values="attachValues"
          :can-edit="attachEditable"
          @change="applyAttachSlots"
        />
      </div>
    </div>

    <!-- ═══ 打印专用版式(屏幕隐藏,打印时经 body.doc-printing 激活):宽明细单据 A4 纸面优化层——
         表头紧凑四列网格 + table-layout:fixed 百分比列宽 + 宽表列合并(名称/型号、合格/不良)
         + thead 跨页自动重复;@page 横向/纵向由 prepareDocPrint 动态注入 ═══ -->
    <div v-if="docPrintRendered" class="doc-print" aria-hidden="true">
      <div class="dp-title">{{ tt(panelName) }}</div>
      <div class="dp-head">
        <div v-for="f in docPrintHead" :key="headerFieldKey(f)" class="dp-pair">
          <span class="dp-label">{{ tt(headerFieldLabel(f)) }}：</span>
          <span class="dp-value">{{ formatFieldValue(f, cur[headerFieldKey(f)]) }}</span>
        </div>
      </div>
      <table class="dp-table">
        <colgroup>
          <col v-for="(c, i) in docPrintCols" :key="i" :style="{ width: c.pct + '%' }" />
        </colgroup>
        <thead>
          <tr><th v-for="(c, i) in docPrintCols" :key="i">{{ c.title }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="(r, ri) in docPrintRows" :key="ri">
            <td v-for="(c, ci) in docPrintCols" :key="ci">{{ c.text(r, ri) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="!isApprovalDoc && !isQcInspReq" class="body" :class="{ 'draft-body': draftEditable }" v-loading="loading">
      <!-- ══════════ ③b 主表预览表格（配置 mainTable 时显示：主表字段列，点行切换当前单据，明细联动） -->
      <div v-if="mainGrid" class="main-grid">
        <div class="dt-head">
          <span class="dt-tab on">{{ mainGrid.label }}</span>
          <span class="dt-ics">
            <span class="dt-ic" :title="tt('点行切换当前单据')">{{ tt('定位') }}</span>
          </span>
        </div>
        <el-table :data="mainRows" border size="small" :row-class-name="mainRowCls" @row-click="onMainRowClick" @row-dblclick="openMaintain">
          <el-table-column type="index" :label="tt('序号')" width="60" align="center" :index="(i) => i + 1" />
          <el-table-column v-for="c in mainCols" :key="c" :prop="c" :label="tt(c)" min-width="110" show-overflow-tooltip>
            <template #header>
              <div class="col-hdr" :class="{ filtering: hasColFilter(c) }" @click.stop="toggleColFilter(c)">
                <span>{{ tt(c) }}</span>
                <span
                  class="col-hdr-sort"
                  :class="{ on: isSortOn(mainSort, c) }"
                  :title="tt('点击排序：升序 → 降序 → 取消')"
                  @click.stop="cycleSort(mainSort, c)"
                >{{ sortCaret(mainSort, c) }}</span>
                <span v-if="hasColFilter(c)" class="col-hdr-tag" @click.stop="clearColFilter(c)" :title="tt('清除')">{{ colFilterText[c] }} ×</span>
                <el-icon v-else class="col-hdr-ic"><Search /></el-icon>
              </div>
              <el-input v-if="filterColProp === c" v-model="colFilterText[c]" size="small" :placeholder="tt('筛选...')" clearable class="col-filter-inp" @click.stop @clear="clearColFilter(c)" @keyup.escape="clearColFilter(c)" />
            </template>
          </el-table-column>
        </el-table>
      </div>
      <!-- ══════════ ③ 表中 · 明细区块（配置驱动：区块内多页签，同 T+）══════════ -->
      <div class="detail" v-for="b in blocks" :key="b.id">
        <div v-if="isApproved" class="approved-stamp">{{ tt('已审批') }}</div>
        <div class="dt-head">
          <span v-for="it in headItems(b)" :key="it.kind + it.key" class="dt-tab" :class="{ on: isOn(b, it) }" @click="switchTab(b, it)">{{ tt(it.label) }}</span>
          <span v-if="b.id === 'B' && activeTab(b).key === 'materials' && selectedProduct" class="filter-hint">{{ tt('当前产品：') }}{{ selectedProduct }} {{ tt('的 BOM 子件') }}</span>
          <span class="dt-ics">
            <!-- 新增数据(2026-10-21 起可下拉):物料清单(WLBOM)用户口径「可以通过点击新增数据的下拉栏:
                 导入商品数据,然后勾选商品里面的数据进行一个批量导入」⇒ 同一颗按钮点开是两项菜单。
                 ⚠ 只有声明过商品导入的面板(当前 = WLBOM)才下拉,其余面板保持原来的一击加行,
                   免得一次无人要求的按钮改版波及全部单据面板。
                 🔴 2026-11-24:两个分支都改判 canAddDetailRow(b) = 单据可编辑 ∧ 面板「新增保存」(add)词。
                   取消该面板的 add 词后按钮即消失;下拉里的「导入商品数据」同样是加行,一并受控
                   (真闸门在后端 ButtonService.saveArchive 的新增行校验)。 -->
            <el-dropdown
              v-if="canAddDetailRow(b) && canImportProducts(b)"
              trigger="click"
              @command="(cmd) => onAddDetailCommand(cmd, b)"
            >
              <el-button size="small" type="primary" :icon="Plus" :class="{ 'btn-blink': isMissingHintTab(b) }">
                {{ tt('新增数据') }}<el-icon class="el-icon--right"><ArrowDown /></el-icon>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="add">{{ tt('新增数据') }}</el-dropdown-item>
                  <el-dropdown-item command="importProduct">{{ tt('导入商品数据') }}</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <el-button v-else-if="canAddDetailRow(b)" size="small" type="primary" :icon="Plus" :class="{ 'btn-blink': isMissingHintTab(b) }" @click="addInlineDetailRow(b)">{{ tt('新增数据') }}</el-button>
            <span class="dt-ic" v-for="ic in b.isMain ? iconA : iconB" :key="ic" @click="onIcon(ic, b)">{{ tt(ic) }}</span>
          </span>
        </div>
        <!-- 提示和分页共用表头一行，空表保留总数、页容量和翻页控件。 -->
        <div v-if="showArchiveBar(b)" class="arch-pager">
          <span v-if="b.isMain && isMixSubstitute" class="arch-hint">{{ tt('可多选同单位替代料，默认适用全部产品。开启不可替代产品可排除多个编号。') }}</span>
          <span v-else-if="b.isMain && cfgCache?.metadata?.archiveHint" class="arch-hint">{{ tt(cfgCache.metadata.archiveHint) }}</span>
          <el-pagination v-if="archPages[b.id]?.visible"
            small background
            v-model:page-size="archPageSize"
            layout="total, sizes, prev, next, jumper"
            :page-sizes="ARCH_SIZE_OPTS"
            :total="archPages[b.id].total"
            :current-page="archPages[b.id].page"
            @size-change="onArchSizeChange"
            @current-change="(p) => (archPage = p)"
          />
        </div>
        <!-- ══════════ 分区渲染(2026-10-16 恢复,检验单族):明细带类别列(表区/检验类型) ⇒ 按类别纵向分区 ══════════
             用户口径:「不同检验项目类别就能自动分格开来实现」+「字母自动编 / 每区只显示本区内容」;
             成品检验单再加:「外观/尺寸/出货重量 三区**固定**,没有数据时也显示成截图那个形式」。
             每区 = 区标题(A.外观…) + 该区**自己的列头** + 该区的行 ⇒ 不同区列集可不同;
             **固定组**哪怕一行都没有也出一块(区内给一个空行,点它即新增行、录入即落真行)。
             🔴 2026-10-17:组装成品检验单(QC_ASM_INSP)**已退出分区**(见 SECTION_PANELS 注释)——
               它的类别列正名为「检验类型」摆在明细第一列,三类检验项由生单时预铺成普通明细行;
               这里只为成型/切炭两张工序检验单保留。 -->
        <template v-if="isSectioned(b)">
          <div v-for="sec in archSections(b)" :key="'sec-' + b.id + '-' + (sec.sector || 'none')" class="arch-section">
            <div class="arch-section-title">
              <span>{{ sec.title }}</span>
              <!-- 2026-10-16 用户口径「不需要增加除去非最底下的明细行的增加行的实现」⇒
                   分区**不提供任何加行入口**(原「＋新增检验项」已删);本区没有数据时给一句指引,
                   并把该区的固定项名点出来(固定项仍要看得见,但加行只在下方的「明细行」列表里做)。 -->
              <span v-if="sec.empty" class="arch-section-hint">
                {{ tt('暂无数据：请在下方「明细行」新增或带入') }}<template v-if="sec.fixedHint"> · {{ tt('本区固定项') }}：{{ sec.fixedHint }}</template>
              </span>
            </div>
            <el-table
              :data="sec.rows"
              border
              size="small"
              :show-summary="false"
              :row-class-name="(o) => rowCls(o, b)"
              :cell-class-name="(o) => missingCellCls(o)"
              @selection-change="(r) => (delSel = r)"
              @cell-dblclick="(row, col, cell, ev) => onDetailCellDblclick(row, col, cell, ev, b)"
              @row-click="(row) => onRowClick(row, b)"
              @click.capture="(e) => onTableClick(b, e)"
            >
              <el-table-column v-if="delMode && b.isMain" type="selection" width="45" fixed="left" />
              <el-table-column width="56" align="center" :label="tt('序号')">
                <template #default="{ row }">{{ row._placeholder ? '' : sectionRowNo(sec.rows, row) }}</template>
              </el-table-column>
              <el-table-column
                v-for="c in sec.cols"
                :key="'sc-' + (sec.sector || 'none') + '-' + c.prop"
                :prop="c.prop"
                :label="tt(c.label)"
                :width="c.width"
                :min-width="c.width ? undefined : 120"
                :show-overflow-tooltip="false"
              >
                <template #default="{ row }">
                  <template v-if="archEditable(b) && !row._placeholder">
                    <span v-if="c.field && c.field.computed" class="inline-computed-value">{{ formatFieldValue(c.field, row[c.prop], row) }}</span>
                    <span v-else-if="isSelectField(c.field)" class="cell-lazy" :title="tt('点击编辑')" @click="activateCell(row, b, c.prop)">{{ formatFieldValue(c.field, row[c.prop], row) }}</span>
                    <span v-else-if="isReferenceField(c.field)" class="cell-lazy" :title="tt('点击编辑')" @click="activateCell(row, b, c.prop)">{{ formatFieldValue(c.field, row[c.prop], row) }}</span>
                    <template v-else-if="isActiveCell(row, b, c.prop)">
                      <el-select
                        v-if="isSelectField(c.field)"
                        v-model="row[c.prop]"
                        size="small"
                        v-cell-focus
                        clearable
                        @change="markInlineDirty()"
                      >
                        <el-option v-for="o in fieldOptions(c.field)" :key="o" :label="o" :value="o" />
                      </el-select>
                      <el-input v-else v-model="row[c.prop]" size="small" v-cell-focus @input="markInlineDirty()" />
                    </template>
                    <span v-else class="cell-lazy" :title="tt('点击编辑')" @click="activateCell(row, b, c.prop)">{{ formatFieldValue(c.field, row[c.prop], row) }}</span>
                  </template>
                  <!-- 空态行(本区没有数据时撑出列头与空格):「检验项目」格显示**该区固定项名**
                       (端盖两头/管身两侧),其余格留空 —— **不可点、不加行**(用户口径:加行只在下方的
                       「明细行」列表里做,分区不再提供任何加行入口)。 -->
                  <template v-else-if="row._placeholder">
                    <span v-if="c.prop === '检验项目' && row['检验项目']" class="cell-preset">{{ row['检验项目'] }}</span>
                  </template>
                  <span v-else>{{ formatFieldValue(c.field, row[c.prop], row) }}</span>
                </template>
              </el-table-column>
              <el-table-column v-if="detailEditable(b)" width="60" align="center" :label="tt('操作')">
                <template #default="{ row }">
                  <span v-if="!row._placeholder" class="arch-row-del" :title="tt('删除本行')" @click.stop="removeSectionRow(b, row)">✕</span>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </template>
        <!-- ══════════ 明细行列表(通用表格)══════════
             ⚠ 2026-10-16 修正:分区视图**不替代**这张明细表 —— 用户口径「中间为固定的检验项目、
             下面为明细行」(照旧系统截图:上面是 A~E 分区,下面是「今日品检明细」那条列表)。
             ⇒ 分区(中间)与明细行(下面)同时呈现:分区按表区铺出固定检验项、便于按组填写;
               明细行列表照旧显示本单全部行/全部列(行选择、右键菜单、列筛选、导出等能力都还在)。 -->
        <div v-if="isSectioned(b)" class="arch-detail-band">
          <div class="arch-section-title">
            <span>{{ tt('明细行') }}</span>
            <span class="arch-section-hint">{{ tt('本单明细(全部列;与上方分区是同一批行)') }}</span>
          </div>
        </div>
        <el-table
          :data="pagedBlockRows(b)"
          :height="tableH(b)"
          border
          size="small"
          :show-summary="tabView(b, activeTab(b)) !== 'summary'"
          :summary-method="(p) => sumMethodFor(b, p)"
          :sum-text="tt('合计')"
          :row-class-name="(o) => rowCls(o, b)"
          :cell-class-name="(o) => missingCellCls(o)"
          @selection-change="(r) => (delSel = r)"
          @cell-dblclick="(row, col, cell, ev) => onDetailCellDblclick(row, col, ev, b)"
          @row-click="(row) => onRowClick(row, b)"
          @click.capture="(e) => onTableClick(b, e)"
          @scroll.capture="(e) => onArchScroll(e, b)"
        >
          <el-table-column v-if="delMode && b.isMain" type="selection" width="45" fixed="left" />
          <!-- 档案二维码标签(勾选即打,INV 商品/WHLOC 仓位):自管勾选集(跨页保留),与删除模式的 selection 列互不相干;
               表头复选框=本页全选。行键=qrLabelKey 列(存货编码;仓位=仓库+仓位编码 复合),空编码行禁勾 -->
          <el-table-column v-if="qrKey && b.isMain" width="40" fixed="left" align="center">
            <template #header>
              <el-checkbox
                :model-value="qrPageAllChecked(b)"
                :indeterminate="qrPageSomeChecked(b)"
                :title="tt('本页全选')"
                @change="(v) => qrTogglePage(b, v)"
              />
            </template>
            <template #default="{ row }">
              <el-checkbox
                :model-value="qrSel.has(qrRowKey(row))"
                :disabled="!qrRowKey(row)"
                @change="() => qrToggleRow(row)"
              />
            </template>
          </el-table-column>
          <el-table-column v-if="cfgCache?.metadata?.showRowNumber" :label="tt('序号')" width="62" align="center">
            <template #default="{ row, $index }">{{ row._placeholder ? '' : (archPages[b.id]?.offset ?? 0) + $index + 1 }}</template>
          </el-table-column>
          <template v-for="c in archGridCols(b)" :key="c.spacer ? 'lazy-' + c.spacer : c.prop">
            <!-- 列级虚拟化(2026-09-28):视口外的列整列不渲染,以左右占位列撑住总宽 —— 表格总宽、
                 滚动条、列位置与整列渲染完全一致;滚动时窗口移动,列按需进出。
                 此前(五期)只懒渲染单元格内容,全部 el-table-column 组件与占位 td 仍在,
                 el-table 逐列/逐格更新机制仍是宽表挂载长帧的主体(CPU 剖面:update/renderCell/getColumnElIndex)。 -->
            <el-table-column
              v-if="c.spacer"
              :width="c.width"
              :label="''"
              column-key="col-lazy-spacer"
              :resizable="false"
              class-name="col-lazy-spacer"
            />
            <!-- 2026-11-30 用户口径:「不要出现格子内信息被省略的情况」——
                 以前只读单据走 show-overflow-tooltip,Element Plus 会给 .cell 加
                 `.cell.el-tooltip{white-space:nowrap}`,于是单号变成 `SL-2026-11-...`、
                 采购订单行号左边的数字被切。改成**换行显示全文**(行高随内容变高),
                 看整段不再需要点开或悬停。可编辑格(.cell-lazy)的 nowrap 也在样式里一起清掉。 -->
            <el-table-column
              v-else
              :prop="c.prop"
              :label="c.label"
              :width="archColW(b, c)"
              :min-width="archColW(b, c) ? undefined : c.width"
              :align="c.align"
              :show-overflow-tooltip="false"
            >
            <template #header>
              <div class="col-hdr" :class="{ filtering: hasColFilter(c.prop) }" @click.stop="toggleColFilter(c.prop)">
                <span class="col-hdr-text" :class="{ req: c.field?.isRequired }">{{ c.label }}</span>
                <span
                  class="col-hdr-sort"
                  :class="{ on: isSortOn(blockSortOf(b), c.prop) }"
                  :title="tt('点击排序：升序 → 降序 → 取消')"
                  @click.stop="cycleSort(blockSortOf(b), c.prop)"
                >{{ sortCaret(blockSortOf(b), c.prop) }}</span>
                <span v-if="hasColFilter(c.prop)" class="col-hdr-tag" @click.stop="clearColFilter(c.prop)" :title="tt('清除筛选')">{{ colFilterText[c.prop] }} ×</span>
                <el-icon v-else class="col-hdr-ic"><Search /></el-icon>
              </div>
              <el-input
                v-if="filterColProp === c.prop"
                v-model="colFilterText[c.prop]"
                size="small"
                :placeholder="tt('筛选...')"
                clearable
                class="col-filter-inp"
                @click.stop
                @clear="clearColFilter(c.prop)"
                @keyup.escape="clearColFilter(c.prop)"
              />
            </template>
            <template #default="{ row }">
              <!-- 列级虚拟化后,走到这里的都是可见列,不再需要单元格级占位(原 col-lazy-empty 分支已随五期机制下线) -->
              <SubstituteScope v-if="isMixSubstitute && !row._placeholder && (c.prop === '可替代产品' || c.prop === '不可替代产品')"
                :column="c.prop" :field="fieldDefOf('不可替代产品')" :editable="archEditable(b) && !annOn && canEditSubstitute(row)"
                :included="row.可替代产品" :excluded="row.不可替代产品" @change="patch => updateSubstituteScope(row, b, patch)" />
              <template v-else-if="archEditable(b) && !row._placeholder">
                <span v-if="c.field.computed" class="inline-computed-value">{{ formatFieldValue(c.field, row[c.prop], row) }}</span>
                <!-- 批次号(分批链路单据):只由生单/随链写入、行随单头一致 —— 明细格只读,要改请在单头改 -->
                <span v-else-if="detailBatchLocked(c.prop)" class="cell-locked" :title="tt('随单头批次号一致,不可修改')">{{ row[c.prop] ?? '' }}</span>
                <!-- 生产线档案「停用」列:开关形式(同生产加工单表单开关风格)——@change 同步乐观翻转(点击即动画),
                     POST 落库,失败回滚;停用后从排产工作台消失、排入被后端拦截(2026-09-24 随生产域下拉) -->                <span v-else-if="isLineToggleCol(c.prop)" class="line-toggle-cell">
                  <el-switch
                    :model-value="toBool(row[c.prop])"
                    @change="(v) => toggleLineDisable(row, v)"
                  />
                </span>
                <!-- 档案页参照列同样懒挂载(2026-09-16):大数据档案每行常驻参照编辑器是 DOM 膨胀主源之一;
                     单据页行数少,保持常驻(点即选)不变 -->
                <div v-else-if="isReferenceField(c.field) && (!singleDocMode.value || isActiveCell(row, b, c.prop))" class="inline-ref-editor" :class="{ active: isActiveDetailRefRow(row, b, c.prop) }">
                  <el-input
                    :model-value="formatFieldValue(c.field, row[c.prop], row)"
                    readonly
                    :title="detailRefTrigger(c.field) === 'dblclick' ? tt('双击选择存货') : tt('点击选择')"
                    @click="openClickDetailRef(c.field, row, b)"
                  />
                  <el-icon v-if="detailRefTrigger(c.field) === 'dblclick' && isActiveDetailRefRow(row, b, c.prop)" class="list-ref-icon"><Search /></el-icon>
                </div>
                <span v-else-if="isReferenceField(c.field)" class="cell-lazy" :title="tt('点击编辑')" @click="activateCell(row, b, c.prop)">{{ formatFieldValue(c.field, row[c.prop], row) }}</span>
                <!-- 分区选择(2026-10-08):候选 = 本表 (大区,存储分区) 的实际数据去重并集,不落任何存储
                     ⇒ 点格**直接开**「仓位分区」弹窗(不进"激活编辑器"那一套),与参照列的交互形态一致 -->
                <span v-else-if="isZonePickField(c.field)" class="cell-lazy zone-pick-cell" :title="tt('点击选择分区')" @click="openZonePick(row, b, c.field)">{{ formatFieldValue(c.field, row[c.prop], row) }}</span>
                <!-- 编辑器懒渲染:仅激活单元格挂载编辑控件,其余单元格显示纯文本,
                     避免大数据量面板(如数据字典 210 行)每格常驻编辑器导致 DOM 膨胀 -->
                <template v-else-if="isActiveCell(row, b, c.prop) || (cfgCache?.metadata?.gridOnly && isBooleanField(c.field))">
                  <el-select
                    v-if="isSelectField(c.field)"
                    v-model="row[c.prop]"
                    v-cell-focus
                    :disabled="c.field.computed"
                    filterable
                    clearable
                    allow-create
                    @change="onInlineDetailChange(activeTab(b).key, row, c.field)"
                  >
                    <el-option v-for="option in fieldOptions(c.field)" :key="option.value" :label="option.label" :value="option.value" />
                  </el-select>
                  <el-date-picker
                    v-else-if="isDateField(c.field)"
                    v-model="row[c.prop]"
                    v-cell-focus
                    :disabled="c.field.computed"
                    type="date"
                    value-format="YYYY-MM-DD"
                    @change="onInlineDetailChange(activeTab(b).key, row, c.field)"
                  />
                  <el-input-number
                    v-else-if="isNumberField(c.field)"
                    :model-value="activeCellEcho"
                    v-cell-focus
                    :disabled="c.field.computed"
                    :controls="false"
                    @update:model-value="(v) => onActiveCellEchoInput(row, c.prop, v)"
                    @change="onInlineDetailChange(activeTab(b).key, row, c.field)"
                  />
                  <el-switch
                    v-else-if="isBooleanField(c.field)"
                    :model-value="toBool(row[c.prop])"
                    v-cell-focus
                    :disabled="c.field.computed"
                    @update:model-value="(v) => onInlineBoolInput(activeTab(b).key, row, c.field, v)"
                  />
                  <el-input
                    v-else-if="isMultilineField(c.field)"
                    :model-value="activeCellEcho"
                    v-cell-focus
                    type="textarea"
                    :autosize="{ minRows: 1, maxRows: 6 }"
                    resize="none"
                    class="multi-text"
                    :disabled="c.field.computed"
                    @update:model-value="(v) => onActiveCellEchoInput(row, c.prop, v)"
                    @change="onInlineDetailChange(activeTab(b).key, row, c.field)"
                  />
                  <el-input
                    v-else
                    :model-value="activeCellEcho"
                    v-cell-focus
                    :disabled="c.field.computed"
                    @update:model-value="(v) => onActiveCellEchoInput(row, c.prop, v)"
                    @change="onInlineDetailChange(activeTab(b).key, row, c.field)"
                  />
                </template>
                <!-- 未激活时的纯文本呈现:「多行文本」列**不截断**,整段文字换行显示、行高跟着变高
                     (用户口径 2026-10-15:「当前需要点击后才能显示多行,不点击就不能」) -->
                <span
                  v-else
                  class="cell-lazy"
                  :class="{ 'cell-multiline': isMultilineField(c.field) }"
                  @click="activateCell(row, b, c.prop)"
                >{{ formatFieldValue(c.field, row[c.prop], row) }}</span>
              </template>
              <span v-else :class="{ 'cell-multiline': isMultilineField(c.field) }">{{ tt(row[c.prop] ?? '') }}</span>
            </template>
          </el-table-column>
          </template>
        </el-table>
      </div>

    </div>

    <!-- ══════════ ④ 表尾（固定在页面底部，滚动明细时始终可见；备注 + 审核行）══════════ -->
    <div v-if="showFooter" class="footer">
      <div class="remark">
        <label>{{ tt('备注') }}</label>
        <el-input v-model="remarkText" size="small" placeholder="" :disabled="!draftEditable" />
      </div>
      <div class="footer-hr"></div>
      <div class="audit-line">
        <span>{{ tt('制单人：') }}{{ cur['制单人'] || cur['发起人编号'] || '' }}</span>
        <span>{{ tt('审核人：') }}{{ cur['审核人'] || '' }}</span>
        <span>{{ tt('审核日期：') }}{{ cur['审核日期'] || '' }}</span>
        <span>{{ tt('审核时间：') }}{{ cur['审核时间'] || '' }}</span>
        <span>{{ tt('打印次数：') }}{{ cur['打印次数'] ?? 0 }}</span>
        <span>{{ tt('创建时间：') }}{{ cur['创建时间'] || '' }}</span>
        <span>{{ tt('审核意见：') }}{{ cur['审核意见'] || '-' }}</span>
      </div>
    </div>

        </div>
      </div>
    </template>

    <!-- 来料检验要求(QC_INSP_REQ,档案式特例):品质资料 7 张检验要求表=规格书式页签+Excel 复刻表格。
         整表一张虚拟单(detail.items 全量行按物料类别分页签),保存走 saveInlineDraft(saveArchive 整表 upsert)。
         上一分支(458 起,直到本注释前的 </template>)条件含 !isQcInspReq,对 QC_INSP_REQ 恒假——
         本面板内容必须作为外层链的独立分支接在其后,放进那个 template 内部永远不渲染(空白页教训)。 -->
    <template v-else-if="isQcInspReq">
      <div class="qc-insp-wrap" v-loading="loading">
        <QcInspReqSheet
          :head="cur" :editable="draftEditable && !annOn" :panel-code="panelCode" :fields="sheetAllFields"
          @dirty="markInlineDirty"
          @save="saveInlineDraft('保存')"
          @refresh="load()"
          @refresh-config="onFieldEditRefresh"
        />
      </div>
    </template>



    <!-- 未保存离开守卫(规范 §6.2):同步拦截路由,模板弹窗三态 -->
    <el-dialog v-model="leaveVisible" :title="tt('未保存提示')" width="420px" append-to-body :close-on-click-modal="false" @close="onLeaveDialogClose">
      <span>{{ leaveQuestion }}</span>
      <template #footer>
        <el-button @click="onLeaveChoice('stay')">{{ tt('取消') }}</el-button>
        <el-button @click="onLeaveChoice('discard')">{{ tt('不保存') }}</el-button>
        <el-button type="primary" @click="onLeaveChoice('save')">{{ tt('保存') }}</el-button>
      </template>
    </el-dialog>

    <!-- 送料记录弹窗(2026-12-18 用户口径):第一层按去向单据分组,展开后看批次/物料明细 -->
    <el-dialog
      v-model="batchDialogVisible"
      :title="tt('送料批次台账')"
      width="860px"
      append-to-body
      :close-on-click-modal="false"
    >
      <div class="batch-dialog-body" v-loading="batchTab.loading">
        <el-table :data="batchGroups" border size="small" max-height="460" row-key="key">
          <el-table-column type="expand" width="42">
            <template #default="{ row: group }">
              <div class="batch-group-detail">
                <el-table :data="group.rows" border size="small" max-height="240">
                  <el-table-column prop="batchNo" :label="tt('批次号')" min-width="160">
                    <template #default="{ row }">{{ row.batchNo || '—' }}</template>
                  </el-table-column>
                  <el-table-column prop="materialCode" :label="tt('物料编码')" min-width="130">
                    <template #default="{ row }">{{ row.materialCode || '—' }}</template>
                  </el-table-column>
                  <el-table-column prop="createTime" :label="tt('日期')" width="150" />
                  <el-table-column prop="batchQty" :label="tt('数量')" width="90" align="right" />
                  <el-table-column :label="tt('状态')" width="100" align="center">
                    <template #default="{ row }">{{ tt(batchStatusKey(row.status)) }}</template>
                  </el-table-column>
                </el-table>
              </div>
            </template>
          </el-table-column>
          <el-table-column :label="tt('去向单号')" min-width="200">
            <template #default="{ row: group }">
              <span v-if="batchTargetDisplay(group).clickable">{{ batchTargetDisplay(group).text }}</span>
              <span v-else class="bpb-void">
                <template v-if="batchTargetDisplay(group).text">{{ batchTargetDisplay(group).text }} </template>{{ tt('已作废') }}
              </span>
            </template>
          </el-table-column>
          <el-table-column :label="tt('数量')" width="100" align="right">
            <template #default="{ row: group }">{{ sumKeepScale(group.rows.map((r) => r.batchQty)) ?? 0 }}</template>
          </el-table-column>
          <el-table-column :label="tt('状态')" width="100" align="center">
            <template #default="{ row: group }">{{ group.status ? tt(batchStatusKey(group.status)) : '—' }}</template>
          </el-table-column>
          <el-table-column :label="tt('操作')" width="80" align="center">
            <template #default="{ row: group }">
              <el-button link type="primary" :disabled="!group.targetFormNo || group.targetInvalid" @click="onBatchTabRow(group)">{{ tt('查看') }}</el-button>
            </template>
          </el-table-column>
          <template #empty>{{ tt('该订单暂无送料批次') }}</template>
        </el-table>
      </div>
    </el-dialog>

    <RefPickDialog v-model="queryRefVisible" :field="queryRefField" mode="query" @confirm="onQueryRefConfirm" />
    <RefPickDialog v-model="headerRefVisible" :field="headerRefField" mode="header" @confirm="onHeaderRefConfirm" />
    <SubstitutePicker v-if="isMixSubstitute && detailRefPick?.field?.dataName === '替代物料编号'"
      v-model="detailRefVisible" :pick="detailRefPick" :rows="cur.detail[detailRefPick.tabKey]" :can-add="canAddRowsHere"
      :product-field="fieldDefOf('不可替代产品')" @confirm="onDetailRefConfirm" />
    <RefPickDialog v-else v-model="detailRefVisible" :field="detailRefPick?.field" :row="detailRefPick?.row" mode="detail" @confirm="onDetailRefConfirm" />
    <!-- 分批送料对话框(2026-09-20 P0):采购订单「生成送料暂收单」逐行填本次送料数量 -->
    <BatchSendDialog
      v-model="batchSendVisible"
      :source-panel="batchSend?.sourcePanel || ''"
      :target-panel="batchSend?.targetPanel || ''"
      :source-no="batchSend?.sourceNo || ''"
      @generated="onBatchGenerated"
    />
    <!-- 统一生单对话框(2026-10-31):「生单」(非定制化)与「批量生单」共用 ——
         列出勾选来源单的明细行,挑行 + 填本次数量后逐张转单(分批链路带批次号) -->
    <GenerateLinesDialog
      v-model="genVisible"
      :source-panel="panelCode"
      :action="genAction"
      :source-nos="genDocNos"
      :merge="genMerge"
      @generated="onGenerateDone"
    />
    <!-- 合单选单弹窗(2026-11-24):点「合单生单」先弹它选采购订单,确定后才开合单页面 ——
         金蝶 ERP 选单口径(只列已审核 + 还有未送量 + 同一供应商) -->
    <MergePickDocsDialog
      v-model="mergePickVisible"
      :source-panel="panelCode"
      :target-panel="pushTargets[mergePickAction] || ''"
      @confirm="onMergeDocsPicked"
    />
    <!-- 合单送货单选单(2026-12-07 用户口径「无金额打印(送货单)也要有和合单生单一样的功能」):
         与合单生单**同一个选单窗**(mode=delivery 只换文案/不参与已添加判定),供应商会话锁定
         自己的供应商(服务端 QueryService 还会再强制一次范围);确定后进合并打印弹窗。 -->
    <MergePickDocsDialog
      v-model="deliveryPickVisible"
      mode="delivery"
      :source-panel="panelCode"
      :supplier="''"
      :supplier-locked="deliverySupplierLocked"
      :supplier-label="deliverySupplier"
      :default-date-from="railDateFrom"
      :default-date-to="railDateTo"
      @confirm="onDeliveryDocsPicked"
    />
    <!-- 合单送货单:勾选过的多张订单 → 一张合并送货单(每行带来源订单号 + 手填赠品数量) -->
    <MergedDeliveryNoteDialog
      v-model="deliveryPrintVisible"
      :docs="deliveryPickDocs"
      :supplier="deliverySupplier"
      :supplier-code="deliverySupplierCode"
      :source-panel="panelCode"
      :default-date-from="railDateFrom"
      :default-date-to="railDateTo"
    />

    <!-- 下拉框字段弹窗模式(>20 条):字典项搜索选择 -->
    <el-dialog v-model="dictPickVisible" :title="tt('选择') + '：' + (dictPickField ? headerFieldLabel(dictPickField) : '')" width="440px" append-to-body :close-on-click-modal="false">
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
    <!-- ⚠ 不加 append-to-body + v-if="panelAlive"(2026-10-20 合并两处同源修复):
         根因:PortalLayout 用 `<component :is="Component" :key="route.path">` + keep-alive ⇒ 每个面板
         路径一份实例;而「库存台账」「收发存汇总」都是 metadata.reportQueryDialog 面板,进页面各自
         自动弹这个「查询」窗。append-to-body 会把遮罩挂到 body,**脱离 keep-alive 实例**,
         实例失活时 onDeactivated 置 queryDialogVisible=false 也收不走它(失活实例不再渲染)
         ⇒ 切换面板后两份遮罩叠在一起(实测 标题 ["查询","查询"] / z-index 2115、2121 同时可见),
         背景发黑、像弹了两层窗。留在组件内渲染,遮罩就随实例一起隐藏。
         本地额外保留 `v-if="panelAlive"`(实例私有的 instanceActive)作为双保险 ——
         万一将来谁把 append-to-body 加回来,失活实例也不会渲染自己的弹窗。 -->
    <el-dialog v-if="panelAlive" v-model="queryDialogVisible" :title="tt('查询')" width="760px" destroy-on-close class="header-query-dialog" @open="loadPlans" @close="onQueryDialogClose">
      <!-- 查询方案:下拉调用 + 保存 + 维护 -->
      <div class="query-plan-bar">
        <span class="plan-label">{{ tt('查询方案') }}</span>
        <el-select
          v-model="selectedPlan"
          :placeholder="tt('选择方案')"
          clearable
          filterable
          size="small"
          class="plan-select"
          @change="(v) => v && applyPlan(v)"
        >
          <el-option v-for="p in queryPlans" :key="p.name" :value="p.name" :label="p.name">
            <span class="plan-option-name">{{ p.name }}</span>
            <span class="plan-option-meta">{{ planSummary(p) }}</span>
          </el-option>
        </el-select>
        <el-button size="small" type="primary" plain @click="saveCurrentPlan">{{ tt('保存方案') }}</el-button>
        <el-button size="small" @click="planManageVisible = true">{{ tt('方案维护') }}</el-button>
      </div>
      <div class="query-dialog-fields">
        <!-- 生效中条件(2026-10-20):已查过一次又被(工具栏「查询」/后台刷新)打开时,先把**正在生效**的
             条件原样显示在顶部。用户口径的"查询问题"之一就是「弹窗关掉重开,刚才选的条件没了」——
             其实是草稿被重置,而生效条件一直在 condition 里。这里让两边都看得见,取消即回到生效状态。 -->
        <div v-if="reportQueryDialog && rqdDone" class="query-active-cond">
          <span class="query-active-label">{{ tt('生效中') }}</span>
          <span class="query-active-text">{{ activeQuerySummary }}</span>
        </div>
        <!-- 查询弹窗面板(T+):单个「单据日期」区间控件(日期段必填的统一入口) -->
        <div v-if="reportQueryDialog" class="query-dialog-field">
          <label class="req-label">{{ tt('单据日期') }}<span class="req-star">*</span></label>
          <el-date-picker
            v-model="rqdRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            :range-separator="tt('至')"
            :start-placeholder="tt('开始日期')"
            :end-placeholder="tt('结束日期')"
            style="width: 100%"
          />
        </div>
        <!-- 模糊搜索(报表面板):后端 keyword 全字段 OR LIKE,与字段条件/高级筛选三者 AND -->
        <div v-if="reportMode" class="query-dialog-field">
          <label>{{ tt('模糊搜索') }}</label>
          <el-input v-model="reportKeyword" clearable :placeholder="tt('任意字段包含关键字')" @keyup.enter="applyHeaderQuery" />
        </div>
        <div v-if="showGenerationStatus" class="query-dialog-field">
          <label>{{ tt('生单状态') }}</label>
          <el-select v-model="queryDraft._generationStatus" clearable :placeholder="tt('全部')">
            <el-option :label="tt('全部')" value="" />
            <el-option v-for="state in ['未生单', '部分生单', '已生单']" :key="state" :label="tt(state)" :value="state" />
          </el-select>
        </div>
        <div v-for="field in queryDialogFields" :key="headerFieldKey(field)" class="query-dialog-field">
          <label :class="{ 'req-label': rqdFieldRequired(field) }">
            {{ headerFieldLabel(field) }}<span v-if="rqdFieldRequired(field)" class="req-star">*</span>
          </label>
          <!-- 参照双模(2026-09-21):按档案行数自动选控件 —— ≤20 行可搜索下拉(仓库 6 个),
               >20 行参照弹窗(存货 3838 个);都不开 allow-create,未建档值手输不进条件 -->
          <el-select
            v-if="isReferenceField(field) && refModeMap[headerFieldKey(field)] === 'select'"
            v-model="queryDraft[headerFieldKey(field)]"
            clearable filterable remote default-first-option
            :remote-method="(kw) => loadRefSelectOptions(field, headerFieldKey(field), kw)"
            :loading="refSelectData[headerFieldKey(field)]?.loading"
            :placeholder="tt('输入搜索')"
            style="width: 100%"
            @focus="checkRefMode(field, headerFieldKey(field))"
            @change="onDialogRefSelectChange(field)"
          >
            <el-option
              v-for="o in (refSelectData[headerFieldKey(field)]?.options || [])"
              :key="o.value" :label="o.label" :value="o.value"
              :disabled="ledgerOptionDisabled(field, o)"
            />
          </el-select>
          <div v-else-if="isReferenceField(field)" class="query-ref">
            <el-input
              :model-value="queryDraft[headerFieldKey(field)] ?? ''"
              readonly
              clearable
              placeholder="请选择"
              @click="openQueryRef(field, 'dialog')"
              @clear="clearQueryRef(field, 'dialog')"
            />
            <el-button :icon="Search" title="打开参照" @click="openQueryRef(field, 'dialog')" />
          </div>
          <el-select v-else-if="isSelectField(field)" v-model="queryDraft[headerFieldKey(field)]" clearable filterable allow-create>
            <el-option v-for="option in fieldOptions(field)" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
          <el-date-picker v-else-if="isDateField(field)" v-model="queryDraft[headerFieldKey(field)]" type="date" value-format="YYYY-MM-DD" />
          <el-input-number v-else-if="isNumberField(field)" v-model="queryDraft[headerFieldKey(field)]" :controls="false" />
          <el-select v-else-if="isBooleanField(field)" v-model="queryDraft[headerFieldKey(field)]" clearable>
            <el-option label="是" :value="true" />
            <el-option label="否" :value="false" />
          </el-select>
          <el-input v-else v-model="queryDraft[headerFieldKey(field)]" clearable @keyup.enter="applyHeaderQuery" />
          <!-- 台账/库存状况(2026-09-21):「档案∩有流水」联动提示 —— 选仓后存货候选收窄;选存货后无流水仓置灰 -->
          <div v-if="dialogFieldHint(field)" class="query-field-hint">{{ dialogFieldHint(field) }}</div>
        </div>
      </div>
      <!-- 日期范围(2026-09-24):起/止两段,查询时并入高级筛选(ge/le)服务端过滤 -->
      <div v-if="dateFieldLabel" class="adv-filter-section">
        <div class="adv-filter-head">
          <span class="adv-filter-title">{{ tt('日期范围') }}</span>
          <span class="adv-filter-dim">{{ tt(dateFieldLabel) }}</span>
        </div>
        <div class="adv-range-row">
          <el-date-picker v-model="dateFrom" type="date" value-format="YYYY-MM-DD" size="small" :placeholder="tt('起')" style="width: 150px" />
          <span class="adv-filter-dash">-</span>
          <el-date-picker v-model="dateTo" type="date" value-format="YYYY-MM-DD" size="small" :placeholder="tt('止')" style="width: 150px" />
          <el-button link type="primary" size="small" @click="clearDateRange">{{ tt('清空') }}</el-button>
        </div>
      </div>
      <!-- 高级筛选:字段(全部字段)+ 运算符 + 值。报表=服务端全表过滤(点查询定格条件 POST advFilters,
           分页 totalSize/导出与所见一致);单据/档案=前端过滤当前加载行(mainRows/blockRows) -->
      <div class="adv-filter-section">
        <div class="adv-filter-head">
          <span class="adv-filter-title">{{ tt('高级筛选') }}</span>
          <el-button size="small" text type="primary" :icon="Plus" @click="addAdvFilter">{{ tt('添加条件') }}</el-button>
        </div>
        <div v-for="(f, i) in advFilters" :key="i" class="adv-filter-row">
          <el-select v-model="f.field" filterable :placeholder="tt('字段')" class="adv-field" size="small">
            <el-option v-for="fd in advFilterFields" :key="fd" :label="tt(fd)" :value="fd" />
          </el-select>
          <el-select v-model="f.op" class="adv-op" size="small">
            <el-option v-for="op in ADV_OPS" :key="op.value" :label="tt(op.label)" :value="op.value" />
          </el-select>
          <el-input
            v-if="f.op !== 'empty' && f.op !== 'notEmpty'"
            v-model="f.value"
            :placeholder="tt('值')"
            class="adv-value"
            size="small"
            clearable
            @keyup.enter="applyHeaderQuery"
          />
          <span v-else class="adv-value adv-no-value"></span>
          <el-button link type="danger" size="small" @click="removeAdvFilter(i)">✕</el-button>
        </div>
      </div>
      <template #footer>
        <el-button @click="resetHeaderQuery">{{ tt('重置') }}</el-button>
        <el-button @click="queryDialogVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :icon="Search" @click="applyHeaderQuery">{{ tt('查询') }}</el-button>
      </template>
    </el-dialog>

    <!-- 查询方案维护:列表管理(调用/更新/重命名/删除) -->
    <el-dialog v-model="planManageVisible" :title="tt('方案维护')" width="560px" append-to-body>
      <div v-if="!queryPlans.length" class="plan-empty">{{ tt('暂无保存的查询方案') }}</div>
      <div v-for="p in queryPlans" :key="p.name" class="plan-row">
        <div class="plan-info">
          <div class="plan-name">{{ p.name }}</div>
          <div class="plan-meta">{{ planSummary(p) }} · {{ p.updatedAt }}</div>
        </div>
        <div class="plan-ops">
          <el-button link type="primary" size="small" @click="applyPlan(p.name); planManageVisible = false">{{ tt('调用') }}</el-button>
          <el-button link type="primary" size="small" @click="updatePlan(p.name)">{{ tt('更新') }}</el-button>
          <el-button link size="small" @click="renamePlan(p.name)">{{ tt('重命名') }}</el-button>
          <el-button link type="danger" size="small" @click="deletePlan(p.name)">{{ tt('删除') }}</el-button>
        </div>
      </div>
    </el-dialog>
    <NewVoucherDialog v-model:visible="newVisible" :panelCode="panelCode" :panel-name="panelName" @saved="onNewSaved" />
    <ImportDialog v-model="impVisible" :fields="impFields" :target-label="impLabel" @imported="onImported" />
    <BomImportDialog v-model="bomImpVisible" @done="onBomImported" />
    <!-- 导入商品数据(2026-10-21,物料清单):勾选商品档案(INV)多行 → 批量追加到当前单明细,
         不自动保存(与 ImportDialog 同口径,保存仍由用户点「保存」)。 -->
    <ProductImportDialog v-model="productImpVisible" @confirm="applyProductRows" />
    <ApprovalHistoryDialog v-model="approvalVisible" :panelCode="panelCode" :formNo="approvalNo" />
    <!-- 修改记录弹窗:滚动3条(字段变化/补充/清空 + 明细变化摘要) -->
    <!-- ═══ 项目进度查询:该项目的数据记录表单据(点项目编号弹出;多张先选取再查看,单张直接查看) ═══ -->
    <el-dialog v-model="dataSheetsVisible" :title="tt('数据记录表单据') + ' · ' + dataSheetsCode" width="1240px" top="4vh" append-to-body>
      <div v-loading="dataSheetsLoading">
        <div v-if="!dataSheetsLoading && !dataSheetsRows.length" class="mod-log-empty">
          {{ tt('该项目暂无数据记录表单据（数据记录表按文档编号关联立项申请，请确认已按该项目编号填写）') }}
        </div>
        <!-- ① 选取列表(多张时先选后看) -->
        <el-table
          v-else-if="!dsActive"
          :data="dataSheetsRows" size="small" border max-height="480"
          row-class-name="ds-sel-row" @row-click="selectDataSheet"
        >
          <el-table-column prop="panelName" :label="tt('数据记录表')" min-width="150" />
          <el-table-column prop="docNo" :label="tt('单据编号')" min-width="130" />
          <el-table-column prop="docDate" :label="tt('单据日期')" width="110" align="center" />
          <el-table-column :label="tt('单据状态')" width="120" align="center">
            <template #default="{ row }">
              <span class="doc-status" :class="row.status">{{ tt(row.status) }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="tt('操作')" width="90" align="center">
            <template #default>
              <span class="ds-jump">{{ tt('查看') }} →</span>
            </template>
          </el-table-column>
        </el-table>
        <!-- ② 查看视图(选取后渲染;返回列表可再选,多张时胶囊可快捷切换) -->
        <template v-else>
          <div class="ds-viewbar">
            <span class="ds-back" @click="dsActive = null">← {{ tt('返回列表') }}</span>
            <span v-if="dataSheetsRows.length > 1" class="ds-switch">
              <span
                v-for="r in dataSheetsRows"
                :key="r.panelCode + r.docNo"
                class="ds-pill"
                :class="{ on: dsActive.panelCode === r.panelCode && dsActive.docNo === r.docNo }"
                @click="selectDataSheet(r)"
              >{{ tt(r.panelName) }} {{ r.docNo }}</span>
            </span>
          </div>
          <div class="ds-doc-wrap" v-loading="dsActive.loading">
            <DataRecordSheet
              v-if="dsActive.doc && dsActive.panelCode === 'RD_FILTER_EFF'"
              :head="dsActive.doc" :fields="dsActive.allFields" :editable="false"
              :detail-fields="dsActive.detailFields || []" :metadata="dsActive.metadata || {}"
            />
            <RecordSheetPanels
              v-else-if="dsActive.doc"
              :head="dsActive.doc" :fields="dsActive.allFields" :editable="false" :panel-code="dsActive.panelCode"
              :detail-fields="dsActive.detailFields || []" :metadata="dsActive.metadata || {}"
            />
            <div v-else class="mod-log-empty">{{ tt('加载中…') }}</div>
          </div>
        </template>
      </div>
      <template #footer>
        <el-button @click="dataSheetsVisible = false">{{ tt('关闭') }}</el-button>
      </template>
    </el-dialog>

    <!-- ═══ 文书面板导出:格式选择(打印预览 / PDF / Excel;打印为独立按钮不经过这里) ═══ -->
    <el-dialog v-model="exportFmtVisible" :title="tt('选择导出格式')" width="420px" append-to-body>
      <div class="efmt-list">
        <div class="efmt-item" @click="previewSheetPdf">
          <span class="efmt-ico">🖨</span>
          <div class="efmt-txt">
            <div class="efmt-name">{{ tt('打印预览') }}</div>
            <div class="efmt-desc">{{ sheetPdfPreviewDesc }}</div>
          </div>
        </div>
        <div class="efmt-item" @click="exportSheetPdf">
          <span class="efmt-ico">📄</span>
          <div class="efmt-txt">
            <div class="efmt-name">{{ tt('导出 PDF') }}</div>
            <div class="efmt-desc">{{ sheetPdfDesc }}</div>
          </div>
        </div>
        <div class="efmt-item" @click="exportSheetExcel">
          <span class="efmt-ico">📊</span>
          <div class="efmt-txt">
            <div class="efmt-name">{{ tt('导出 Excel（.xlsx）') }}</div>
            <div class="efmt-desc">{{ sheetExcelDesc }}</div>
          </div>
        </div>
      </div>
      <template #footer>
        <template v-if="isRdPanel && !docOutputHiddenSet.has('导出报表')">
          <el-button v-if="reportTemplates.length" type="primary" link @click="exportFmtVisible = false; reportVisible = true">{{ tt('选择报表模板') }}</el-button>
          <el-button v-else-if="user.isAdmin && !SAMPLE_PANELS.has(panelCode)" type="primary" link @click="exportFmtVisible = false; openManage()">{{ tt('模板管理') }}</el-button>
        </template>
        <el-button @click="exportFmtVisible = false">{{ tt('取消') }}</el-button>
      </template>
    </el-dialog>

    <!-- ═══ 对外正式报表(后端 JasperReports 模板):业务只选格式,版式由 IT 的 .jrxml 决定 ═══
         2026-11-24 报工记录(WO_REPORT_LIST):平表没有 .jrxml,导出改为**前端按勾选行生成 Excel**
         (当前列设置 + 当前排序/筛选结果),两个入口:勾选行 / 全部当前结果。 -->
    <WorkReportSummary v-if="reportListSelectable" ref="workSummary"
      :query="workReportQuery" :filters="reportCols.headerFilters" />
    <el-dialog v-model="reportVisible" :title="tt('导出报表')" width="460px" append-to-body>
      <template v-if="reportListSelectable">
        <div class="rpt-tpl-empty">{{ tt('报工记录为明细表：勾选行后导出所选行；也可导出当前查询结果全部行') }}</div>
        <div class="efmt-list" v-loading="workExporting">
          <div class="efmt-item" @click="exportReportExcel(true)">
            <span class="efmt-ico">📋</span>
            <div class="efmt-txt">
              <div class="efmt-name">{{ tt('导出 Excel（勾选行）') }}</div>
              <div class="efmt-desc">{{ tt('只导出当前勾选的') }} {{ reportCheckedRows.length }} {{ tt('行') }}</div>
            </div>
          </div>
          <div class="efmt-item" @click="exportReportExcel(false)">
            <span class="efmt-ico">📊</span>
            <div class="efmt-txt">
              <div class="efmt-name">{{ tt('导出 Excel（全部当前结果）') }}</div>
              <div class="efmt-desc">{{ tt('按当前查询条件与列设置导出全部行') }}</div>
            </div>
          </div>
        </div>
      </template>
      <template v-else>
      <div v-if="reportTemplates.length" class="rpt-tpl-row">
        <span class="rpt-tpl-label">{{ tt('报表模板') }}</span>
        <el-select v-model="selectedReportCode" size="default" style="flex:1" :placeholder="tt('选择报表模板')">
          <el-option v-for="t in reportTemplates" :key="t.code" :label="t.name" :value="t.code" />
        </el-select>
      </div>
      <div v-else class="rpt-tpl-empty">{{ tt('该面板暂无报表模板，可点下方「模板管理」上传') }}</div>
      <div class="efmt-list">
        <div class="efmt-item" @click="downloadReport('pdf')">
          <span class="efmt-ico">📄</span>
          <div class="efmt-txt">
            <div class="efmt-name">{{ tt('导出 PDF') }}</div>
            <div class="efmt-desc">{{ sheetPreviewUsesPaper
              ? tt('按当前单据的纸张版式生成（与「打印」同一份渲染，所见即所得）')
              : tt('服务端正式报表：含公司抬头、页眉页脚与页码') }}</div>
          </div>
        </div>
        <div class="efmt-item" @click="previewServerReport">
          <span class="efmt-ico">🖨</span>
          <div class="efmt-txt">
            <div class="efmt-name">{{ tt('打印预览') }}</div>
            <div class="efmt-desc">{{ sheetPreviewUsesPaper
              ? tt('按当前单据的纸张版式生成（与「打印」同一份渲染，所见即所得）')
              : tt('在浏览器新窗口内打开 PDF，可直接打印') }}</div>
          </div>
        </div>
        <div class="efmt-item" @click="downloadReport('xlsx')">
          <span class="efmt-ico">📊</span>
          <div class="efmt-txt">
            <div class="efmt-name">{{ tt('导出 Excel（.xlsx）') }}</div>
            <div class="efmt-desc">{{ tt('报表数据行 + 页眉信息，可在 Excel 里直接编辑') }}</div>
          </div>
        </div>
      </div>
      </template>
      <template #footer>
        <el-button v-if="user.isAdmin && !reportListSelectable" type="primary" link @click="openManage">{{ tt('模板管理') }}</el-button>
        <el-button @click="reportVisible = false">{{ tt('取消') }}</el-button>
      </template>
    </el-dialog>

    <!-- ═══ 报表模板管理(仅管理员;ADR-0002) ═══ -->
    <el-dialog v-model="manageVisible" :title="tt('报表模板管理')" width="780px" append-to-body>
      <div class="rpt-mg-toolbar">
        <el-button type="primary" size="small" @click="startTemplateUpload">{{ tt('上传模板') }}</el-button>
        <span class="rpt-mg-tip">{{ tt('模板为 .jrxml（Jaspersoft Studio 制作）；字段中文名须与面板字段标签一致；上传即生效') }}</span>
      </div>
      <el-table :data="manageList" size="small" border height="320">
        <el-table-column prop="code" :label="tt('编码')" width="140" />
        <el-table-column prop="name" :label="tt('名称')" width="140" />
        <el-table-column prop="panelCode" :label="tt('绑定面板')" width="150" />
        <el-table-column :label="tt('状态')" width="70" align="center">
          <template #default="{ row }">
            <el-tag :type="row.enabled ? 'success' : 'info'" size="small">{{ row.enabled ? tt('启用') : tt('停用') }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="updateBy" :label="tt('更新')" width="130" />
        <el-table-column :label="tt('操作')" min-width="150">
          <template #default="{ row }">
            <el-button size="small" link type="primary" @click="previewTpl(row)">{{ tt('预览') }}</el-button>
            <el-button size="small" link :type="row.enabled ? 'warning' : 'success'" @click="toggleTpl(row)">{{ row.enabled ? tt('停用') : tt('启用') }}</el-button>
            <el-button size="small" link type="danger" @click="removeTpl(row)">{{ tt('删除') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="manageVisible = false">{{ tt('关闭') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="uploadFormVisible" :title="tt('上传模板')" width="520px" append-to-body>
      <div class="rpt-up-row"><span class="rpt-up-label">{{ tt('模板文件') }}</span>
        <input ref="rptFileRef" type="file" accept=".jrxml,.xml" @change="onRptFile" /></div>
      <div class="rpt-up-row"><span class="rpt-up-label">{{ tt('模板编码') }}</span>
        <el-input v-model="uploadForm.templateCode" size="small" style="width:260px" placeholder="小写字母/数字/下划线,如 so_order" /></div>
      <div class="rpt-up-row"><span class="rpt-up-label">{{ tt('报表名称') }}</span>
        <el-input v-model="uploadForm.name" size="small" style="width:260px" /></div>
      <div class="rpt-up-row"><span class="rpt-up-label">{{ tt('绑定面板') }}</span>
        <el-input v-model="uploadForm.panelCode" size="small" style="width:260px" /></div>
      <div class="rpt-up-row"><span class="rpt-up-label">{{ tt('备注') }}</span>
        <el-input v-model="uploadForm.remark" size="small" style="width:260px" /></div>
      <template #footer>
        <el-button @click="uploadFormVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="uploading" @click="submitUpload">{{ tt('上传并启用') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="modifyLogVisible" :title="tt('修改记录') + ' · ' + modifyLogNo" width="720px" append-to-body>
      <div v-if="!modifyLogRecords.length" class="mod-log-empty">{{ tt('暂无修改记录') }}</div>
      <div v-else class="mod-log-list">
        <div v-for="(r, ri) in modifyLogRecords" :key="ri" class="mod-log-card">
          <div v-if="!r.rearchiveAt" class="mod-log-open">{{ tt('修改进行中——内容随保存实时更新，再归档审批后定格') }}</div>
          <div class="mod-log-head">
            <span class="mod-log-seq">{{ tt('第') }} {{ modifyLogRecords.length - ri }} {{ tt('次修改') }}</span>
            <span>{{ tt('申请') }}：{{ r.applyBy || '-' }} {{ r.applyAt || '' }}</span>
            <span>{{ tt('修改审批') }}：{{ r.approveBy || '-' }} {{ r.approveAt || '' }}</span>
            <span>{{ tt('再归档') }}：{{ r.rearchiveBy || '-' }} {{ r.rearchiveAt || tt('未归档') }}</span>
          </div>
          <!-- 修改原因(2026-09-30):申请时必填的那句话,逐条展示 —— 需求原文
               「修改:不需要反审核,只需填写修改原因」,原因就是这条闭环的全部新增信息 -->
          <div v-if="r.reason" class="mod-log-reason">{{ tt('修改原因') }}：{{ r.reason }}</div>
          <table v-if="(r.changes || []).length" class="mod-log-table">
            <thead><tr><th style="width:70px">{{ tt('类型') }}</th><th style="width:140px">{{ tt('字段') }}</th><th>{{ tt('原内容') }}</th><th>{{ tt('新内容') }}</th></tr></thead>
            <tbody>
              <tr v-for="(c, ci) in r.changes" :key="ci">
                <td><span class="mod-kind" :class="String(c.kind)">{{ tt(String(c.kind)) }}</span></td>
                <td>{{ c.label }}</td>
                <td class="mod-old">{{ c.old || '—' }}</td>
                <td class="mod-new">{{ c.new || '—' }}</td>
              </tr>
            </tbody>
          </table>
          <div v-else class="mod-log-nodata">{{ tt('本次修改未变更头字段') }}</div>
          <div v-if="r.changeMeta && (r.changeMeta.addedRows || r.changeMeta.removedRows || r.changeMeta.changedRows)" class="mod-log-meta">
            {{ tt('明细变化') }}：{{ tt('新增') }} {{ r.changeMeta.addedRows || 0 }} {{ tt('行') }} / {{ tt('删除') }} {{ r.changeMeta.removedRows || 0 }} {{ tt('行') }} / {{ tt('修改') }} {{ r.changeMeta.changedRows || 0 }} {{ tt('行') }}
            <span v-if="(r.changeMeta.addedSamples || []).length">（{{ tt('新增') }}：{{ r.changeMeta.addedSamples.join('、') }}{{ (r.changeMeta.addedRows || 0) > (r.changeMeta.addedSamples || []).length ? ' …' : '' }}）</span>
            <span v-if="(r.changeMeta.removedSamples || []).length">（{{ tt('删除') }}：{{ r.changeMeta.removedSamples.join('、') }}{{ (r.changeMeta.removedRows || 0) > (r.changeMeta.removedSamples || []).length ? ' …' : '' }}）</span>
          </div>
        </div>
      </div>
    </el-dialog>
    <!-- 规格书分发弹窗(两级分发第二级):总负责人把已有规格书单逐张绑定责任人(2026-09-12 改口径,不按种类建单) -->
    <el-dialog v-model="specAssignVisible" :title="tt('规格书分发') + (specAssignStateData?.productName ? ' · ' + specAssignStateData.productName : '')" width="640px" append-to-body>
      <div class="dq-form">
        <div class="dq-row" style="margin-bottom:6px">
          <span class="dq-label">{{ tt('总负责人') }}</span>
          <span>{{ specAssignStateData?.supervisorName || specAssignStateData?.supervisor || tt('产品信息表「责任人」未匹配到启用账号，任务挂起') }}</span>
        </div>
        <div v-if="(specAssignStateData?.assigns || []).length" class="mod-log-meta" style="margin-bottom:8px">
          {{ tt('已分发规格书') }}：{{ specAssignStateData.assigns.length }} {{ tt('张') }}
        </div>
        <table v-if="(specAssignStateData?.assigns || []).length" class="mod-log-table" style="margin-bottom:10px">
          <thead><tr><th>{{ tt('单据编号') }}</th><th>{{ tt('规格书种类') }}</th><th>{{ tt('责任人') }}</th><th style="width:70px">{{ tt('单据状态') }}</th></tr></thead>
          <tbody>
            <tr v-for="a in specAssignStateData.assigns" :key="a['单据编号']">
              <td>{{ a['单据编号'] }}</td>
              <td>{{ a['规格书种类'] }}</td>
              <td>{{ a.ownerName || a['责任人'] }}</td>
              <td>{{ tt(String(a.status)) }}</td>
            </tr>
          </tbody>
        </table>
        <div v-for="(row, ri) in specAssignRows" :key="ri" class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('新增分发') }}</span>
          <el-select v-model="row['编号']" style="flex:1" filterable :placeholder="tt('请选择规格书单据')">
            <el-option v-for="d in specDocsAvail" :key="d['单据编号']" :label="specDocLabel(d)" :value="d['单据编号']" />
          </el-select>
          <el-select v-model="row['责任人']" style="flex:1" filterable :placeholder="tt('请选择责任人')">
            <el-option v-for="u in specAssignUsers" :key="u.userName" :label="`${u.realName}（${u.userName}）`" :value="u.userName" />
          </el-select>
          <span style="cursor:pointer;color:#f56c6c;padding:0 4px" @click="specAssignRows.splice(ri, 1)">×</span>
        </div>
        <!-- 分发过的单据不再重复分发:候选=未分配单据(服务端过滤)−本弹窗已选;没有候选只留提示 -->
        <div v-if="specDocsAvail.length" class="as-side-btn" style="display:inline-block" @click="specAssignRows.push({ '编号': '', '责任人': '' })">+ {{ tt('新增分发') }}</div>
        <div v-else class="mod-log-meta">{{ tt('该产品暂无可分发的规格书单据') }}</div>
      </div>
      <template #footer>
        <el-button @click="specAssignVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="specAssignBusy" @click="submitSpecAssign">{{ tt('分发') }}</el-button>
      </template>
    </el-dialog>
    <!-- 待开发单据弹窗(2026-10-10):列出**分发给我的**产品信息表单据(可能多张)。
         单据编号=产品信息表那张单的编号;状态只有「未开发」(产品信息表还没提交审批)/
         「已开发」(审批通过,本面板下游单已建,下游单号见「下游单据编号」)。 -->
    <el-dialog v-model="pendingDocsVisible" :title="tt('待开发单据')" width="720px" append-to-body>
      <table v-if="pendingDocs.rows.length" class="mod-log-table">
        <thead>
          <tr>
            <th>{{ tt('单据编号') }}</th>
            <th style="width:110px">{{ tt('产品编号') }}</th>
            <th>{{ tt('产品名称') }}</th>
            <th style="width:90px">{{ tt('状态') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in pendingDocs.rows" :key="r['单据编号']">
            <td>
              <span class="pending-docs-link" @click="openPendingDoc(r)">{{ r['单据编号'] }}</span>
            </td>
            <td>{{ r['产品编号'] }}</td>
            <td>{{ r['产品名称'] }}</td>
            <td>
              <el-tag :type="r['状态'] === '未开发' ? 'warning' : 'success'" size="small">{{ tt(String(r['状态'] || '')) }}</el-tag>
            </td>
          </tr>
        </tbody>
      </table>
      <template #footer>
        <el-button @click="pendingDocsVisible = false">{{ tt('关闭') }}</el-button>
      </template>
    </el-dialog>
    <!-- 分发责任人弹窗:四个下游文件各自预填责任人，可逐个改。
         二级审核人把开发任务落到人头上以后,四个文件才对该责任人开放编辑 —— 四文件并行,无串行依赖。 -->
    <el-dialog v-model="devAssignVisible" :title="tt('分发责任人') + (devDispatch.productCode ? ' · ' + devDispatch.productCode : '')" width="620px" append-to-body>
      <div class="dq-form">
        <div class="mod-log-meta" style="margin-bottom:8px">{{ tt('为四个下游文件各指定一个责任人；分发后这四个文件同时对该责任人开放编辑（互不依赖）。') }}</div>
        <div v-for="row in devAssignRows" :key="row.panel" class="dq-row" style="align-items:center">
          <span class="dq-label" style="width:130px">{{ tt(row.label) }}</span>
          <el-select v-model="row.owner" style="flex:1" filterable clearable :placeholder="tt('请选择责任人（留空=挂起）')">
            <el-option v-for="u in devAssignUsers" :key="u.username" :label="`${u.realName}（${u.username}）`" :value="u.username" />
          </el-select>
        </div>
        <div class="mod-log-meta">{{ tt('二级审核人') }}：{{ devDispatch.l2Approver || tt('（未选，历史单由有编辑权的人分发）') }}</div>
      </div>
      <template #footer>
        <el-button @click="devAssignVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="devAssignBusy" @click="confirmDevAssign">{{ tt('分发') }}</el-button>
      </template>
    </el-dialog>

    <!-- 外部开发样品单审批时补齐配方。仅旧单可能停在二级。 -->
    <el-dialog v-model="sampleL1Visible" :title="tt(sampleBackfillTitle)" width="880px" append-to-body>
      <div class="dq-form">
        <div class="mod-log-meta" style="margin-bottom:8px">
          {{ tt('请补齐配方及工艺要求。审批通过后，修改内容将写入样品单并保留审批记录。') }}
        </div>
        <div v-if="sampleL1Error" class="dq-error">{{ sampleL1Error }}</div>
        <div v-for="(r, ri) in sampleL1Rows" :key="'sl1' + ri" class="sl1-row">
          <div class="sl1-row-head">
            <span class="sl1-idx">{{ ri + 1 }}</span>
            <span class="sl1-spec">{{ r.产品整体规格 || '—' }}</span>
            <span class="sl1-spec">{{ r.炭棒规格 || '—' }}</span>
            <span class="sl1-spec">{{ r.样品数量 || '—' }}</span>
          </div>
          <div class="sl1-field">
            <span class="dq-label">{{ tt('配方及工艺要求') }}<i class="sl1-req">*</i></span>
            <el-input v-model="r.配方及工艺要求" type="textarea" :autosize="{ minRows: 2, maxRows: 6 }" :placeholder="tt('填写配方与实现工艺（审批通过后写入本行）')" />
          </div>
          <div class="sl1-two">
            <div class="sl1-field">
              <span class="dq-label">{{ tt('组装要求') }}</span>
              <el-input v-model="r.组装要求" type="textarea" :autosize="{ minRows: 1, maxRows: 4 }" />
            </div>
            <div class="sl1-field">
              <span class="dq-label">{{ tt('性能要求') }}</span>
              <el-input v-model="r.性能要求" type="textarea" :autosize="{ minRows: 1, maxRows: 4 }" />
            </div>
          </div>
        </div>
        <div class="dq-row" style="align-items:flex-start">
          <span class="dq-label">{{ tt('审批意见') }}</span>
          <el-input v-model="sampleL1Opinion" type="textarea" :rows="2" :placeholder="tt('审批意见（选填）')" />
        </div>
      </div>
      <template #footer>
        <el-button @click="sampleL1Visible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="sampleL1Busy" @click="confirmSampleL1">{{ tt('审批通过') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="l2PickVisible" :title="tt('选取二级审核人')" width="460px" append-to-body>
      <div class="dq-form">
        <div class="mod-log-meta" style="margin-bottom:8px">{{ tt('一级审批通过后，由该审核人完成二级签核；二级通过即归档，随后由其分发责任人。') }}</div>
        <div v-if="l2PickHiddenSubmitter" class="mod-log-meta" style="margin-bottom:8px">{{ tt('已按「编制与审批分离」排除提交人（提交人不能当二级审核人）：') }}{{ l2PickHiddenName }}</div>
        <div v-if="l2PickError" class="dq-error">{{ l2PickError }}</div>
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('二级审核人') }}</span>
          <el-select v-model="l2PickUser" style="flex:1" filterable :placeholder="tt('请选择二级审核人')">
            <el-option v-for="u in l2PickOptions" :key="u.username" :label="`${u.realName}（${u.username}）`" :value="u.username" />
          </el-select>
        </div>
        <div class="dq-row" style="align-items:flex-start">
          <span class="dq-label">{{ tt('审批意见') }}</span>
          <el-input v-model="l2PickOpinion" type="textarea" :rows="3" :placeholder="tt('审批意见（选填）')" />
        </div>
      </div>
      <template #footer>
        <el-button @click="l2PickVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="l2PickBusy" @click="confirmL2Pick">{{ tt('确认审批通过') }}</el-button>
      </template>
    </el-dialog>

    <!-- 补发对接人（2026-10-28 第二轮：定级分发按钮已并入「审批通过」弹窗）。
         这是**补救入口**，不是常规路径：只在「已审批但对接人为空」的历史单上出现
         （判据 = 后端 rdFlow.canRepairLiaison）。等级这里只读沿用，改级仍只能弃审。 -->
    <el-dialog v-model="repairLiaisonVisible" :title="tt('补发对接人')" width="440px" append-to-body>
      <div class="dq-form">
        <div class="mod-log-meta" style="margin-bottom:8px">{{ tt('本单已审批但没有对接人：补一个对接人后，他才能签核并确认项目责任人') }}</div>
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('项目等级') }}</span>
          <span>{{ rdFlow.level || tt('（未定级）') }}</span>
        </div>
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('对接人') }}</span>
          <el-select v-model="liaisonUser" style="flex:1" filterable clearable :placeholder="tt('请选择对接人账号')">
            <el-option v-for="u in rdFlowUsers" :key="u.username" :label="`${u.realName}（${u.username}）`" :value="u.username" />
          </el-select>
        </div>
      </div>
      <template #footer>
        <el-button @click="repairLiaisonVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="repairLiaisonBusy" @click="confirmRepairLiaison">{{ tt('确定') }}</el-button>
      </template>
    </el-dialog>

    <!-- 确认责任人弹窗(2026-10-08 研发流程图④):对接人签核 + 选定项目责任人。
         被选中的责任人姓名会随「文档编号」参照带到项目实施计划的「负责人」格。 -->
    <el-dialog v-model="ownerVisible" :title="tt('对接人签核')" width="460px" append-to-body>
      <div class="dq-form">
        <div class="mod-log-meta" style="margin-bottom:8px">{{ tt('对接人签核时选择本项目的责任人；责任人确认收到后，由他到「项目实施计划」填写对应单据。') }}</div>
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('项目责任人') }}</span>
          <el-select v-model="ownerUser" style="flex:1" filterable clearable :placeholder="tt('请选择项目责任人账号')">
            <el-option v-for="u in rdFlowUsers" :key="u.username" :label="`${u.realName}（${u.username}）`" :value="u.username" />
          </el-select>
        </div>
        <div class="mod-log-meta">{{ tt('对接人') }}：{{ rdFlow.liaisonName || rdFlow.liaison || tt('（未分发）') }}</div>
      </div>
      <template #footer>
        <el-button @click="ownerVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="ownerBusy" @click="confirmOwner">{{ tt('签核并确认') }}</el-button>
      </template>
    </el-dialog>

    <!-- 责任人确认收到弹窗(2026-10-19 用户口径:流程第 4 步)——
         责任人本人点一下即可,不选人、不填意见;确认后放开「项目实施计划」填单。 -->
    <el-dialog v-model="receiptVisible" :title="tt('责任人确认收到')" width="460px" append-to-body>
      <div class="dq-form">
        <div class="mod-log-meta" style="margin-bottom:8px">{{ tt('确认收到后即可填写项目实施计划；若立项需要变动，反审核会把项目实施计划一并退回草稿。') }}</div>
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('项目责任人') }}</span>
          <span>{{ rdFlow.ownerName || rdFlow.owner || tt('（未确认）') }}</span>
        </div>
        <div class="mod-log-meta">{{ tt('项目等级') }}：{{ rdFlow.level || tt('（未定级）') }} · {{ tt('对接人') }}：{{ rdFlow.liaisonName || rdFlow.liaison || tt('（未分发）') }}</div>
      </div>
      <template #footer>
        <el-button @click="receiptVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="receiptBusy" @click="confirmReceipt">{{ tt('确认收到') }}</el-button>
      </template>
    </el-dialog>

    <!-- 立项申请「审批通过 + 定级」弹窗(2026-10-08 研发流程图②):用户口径「冯总审核及定级」= 一次动作两件事。
         2026-10-28 追加对接人:「可以由管理员在审批定级的时候确定一个对接人进行分发，后续也默认是这个对接人」
         ⇒ 弹窗里多一个对接人下拉(默认带出已有对接人),选了就与定级同一动作完成分发。
         2026-10-28 第二轮:侧栏「定级分发」按钮已删除,**本弹窗是定级与分发对接人的唯一入口**;
         不选对接人时该单会停在"已审批、未分发",由侧栏「补发对接人」补救(仅缺对接人时出现)。 -->
    <!-- 测试申请单「审批通过 + 分发测试负责人」弹窗(2026-10-29)。
         用户口径:「借鉴前面的立项申请的流程,现在也加上在审批的时候可以分发对应的负责人
         去测试之后填写数据记录表」—— 与立项申请「审批定级 + 分发对接人」同一范式:
         审批弹窗里选人 → 通过即写 rd_dom_test_head.测试负责人 + 留痕 + 通知。 -->
    <el-dialog v-model="domApvVisible" :title="tt('审批通过并分发测试负责人')" width="460px" append-to-body>
      <div class="dq-form">
        <div class="mod-log-meta" style="margin-bottom:8px">{{ tt('审批通过时可以指定测试负责人：他会去填写关联到本单的数据记录表。') }}</div>
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('测试负责人') }}</span>
          <el-select v-model="domApvTester" style="flex:1" filterable clearable :placeholder="tt('测试负责人（选填）')">
            <el-option v-for="u in rdFlowUsers" :key="u.username" :label="`${u.realName}（${u.username}）`" :value="u.username" />
          </el-select>
        </div>
        <div class="dq-tip">{{ tt('不选则审批后由管理员用「分发测试负责人」补上') }}</div>
        <div class="dq-row" style="align-items:flex-start">
          <span class="dq-label">{{ tt('审批意见') }}</span>
          <el-input v-model="domApvOpinion" type="textarea" :rows="3" :placeholder="tt('审批意见（选填）')" />
        </div>
      </div>
      <template #footer>
        <el-button @click="domApvVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="domApvBusy" @click="confirmDomApprove">{{ tt('确认审批通过') }}</el-button>
      </template>
    </el-dialog>

    <!-- 产品变更申请表：审批通过 + 签字/日期（2026-11-11）。
         这三个值通过后写进 rd_change_head 备用2/3/4，纸面「批准 / 签字 / 日期」三格即显示并可打印。 -->
    <el-dialog v-model="chgApvVisible" :title="tt(changeFinalStage ? '批准（产品变更申请单）' : '审批通过（签字）')" width="460px" append-to-body>
      <div class="dq-form">
        <div class="mod-log-meta" style="margin-bottom:8px">{{ tt('批准后系统自动写入当前登录人的姓名与当天日期，并回填到纸面「批准 / 签字 / 日期」三格，保存与打印都可见。') }}</div>
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('批准') }}</span>
          <span class="dq-fixed">{{ user?.realName || user?.userName || '' }}<span class="dq-fixed-hint">{{ tt('（系统自动写入）') }}</span></span>
        </div>
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('日期') }}</span>
          <span class="dq-fixed">{{ todayStr() }}<span class="dq-fixed-hint">{{ tt('（当天）') }}</span></span>
        </div>
        <div class="dq-row" style="align-items:flex-start">
          <span class="dq-label">{{ tt('审批意见') }}</span>
          <el-input v-model="chgApvOpinion" type="textarea" :rows="3" :placeholder="tt('审批意见（选填）')" />
        </div>
      </div>
      <template #footer>
        <el-button @click="chgApvVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="chgApvBusy" @click="confirmChangeApprove">{{ tt(changeFinalStage ? '确认批准' : '确认审批通过') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="apvVisible" :title="tt('审批通过并定级')" width="460px" append-to-body>
      <div class="dq-form">
        <div class="mod-log-meta" style="margin-bottom:8px">{{ tt('审核通过与项目定级是同一步骤：定级后即可分发对接人。等级会随「文档编号」参照带到下游。') }}</div>
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('项目等级') }}</span>
          <el-radio-group v-model="apvLevel">
            <el-radio-button v-for="lv in gradeOptions" :key="lv" :value="lv">{{ tt(lv) }}</el-radio-button>
          </el-radio-group>
        </div>
        <!-- 2026-11-17 用户口径（1117问题 #3）：「冯总审核后直接跳转到秀丽分发，**不要下拉选择二级审核人**」
             ⇒ 对接人固定为陈秀丽，不再给下拉。后端 confirmRdApprove 仍会兜底默认，
             老单/接口直连也不会漏分发。要换人仍可在「产品信息表→定级分发」等既有入口改。 -->
        <div class="dq-row" style="align-items:center">
          <span class="dq-label">{{ tt('对接人') }}</span>
          <span class="dq-fixed">{{ tt('陈秀丽') }}<span class="dq-fixed-hint">{{ tt('（审批后自动分发）') }}</span></span>
        </div>
        <div class="dq-tip">{{ tt('审批通过即自动分发对接人（陈秀丽），无需选择；如需更换请审批后到「定级分发」修改') }}</div>
        <div class="dq-row" style="align-items:flex-start">
          <span class="dq-label">{{ tt('审批意见') }}</span>
          <el-input v-model="apvOpinion" type="textarea" :rows="3" :placeholder="tt('审批意见（选填）')" />
        </div>
      </div>
      <template #footer>
        <el-button @click="apvVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="apvBusy" @click="confirmRdApprove">{{ tt('确认审批通过') }}</el-button>
      </template>
    </el-dialog>

    <!-- 查询单据弹窗(文件面板):编号模糊(单据编号/文档编号) + 首次归档时间区间 -->
    <el-dialog v-model="docQueryVisible" :title="tt(isProdDocMatrix ? '查询产品' : '查询单据')" width="480px" append-to-body>
      <div class="dq-form">
        <div class="dq-row">
          <span class="dq-label">{{ tt(isProdDocMatrix ? '产品编号' : '编号') }}</span>
          <el-input
            v-model="docQueryNo"
            clearable
            :placeholder="tt(isProdDocMatrix ? '产品编号模糊匹配（筛选下方产品行）' : '单据编号/文档编号模糊匹配')"
            @keyup.enter="applyDocQuery"
          />
        </div>
        <template v-if="!isProdDocMatrix">
          <div class="dq-row">
            <span class="dq-label">{{ tt('归档时间') }}</span>
            <el-date-picker v-model="docQueryRange" type="daterange" value-format="YYYY-MM-DD" :start-placeholder="tt('起')" :end-placeholder="tt('止')" style="width: 100%" />
          </div>
          <div class="dq-tip">{{ tt('按首次归档时间过滤；草稿未归档不计入区间') }}</div>
        </template>
        <div v-else class="dq-tip">{{ tt('本面板是产品文件矩阵（库里只有 1 张单据）：按产品编号筛选表格里的产品行') }}</div>
      </div>
      <template #footer>
        <el-button @click="clearDocQuery">{{ tt('清空') }}</el-button>
        <el-button type="primary" @click="applyDocQuery">{{ tt('查询') }}</el-button>
      </template>
    </el-dialog>
    <!-- 新增库存弹窗(库存状况):存货/仓库按编码校验基础档案,期初现存量+预警数量 -->
    <el-dialog v-model="stockAddVisible" :title="tt('新增库存')" width="460px" append-to-body>
      <div class="dq-form">
        <div class="dq-row">
          <span class="dq-label">{{ tt('存货编码') }}</span>
          <el-input v-model="stockAddForm['存货编码']" :placeholder="tt('基础档案·存货中的编码，如 CL001')" />
        </div>
        <div class="dq-row">
          <span class="dq-label">{{ tt('仓库') }}</span>
          <el-select v-model="stockAddForm['仓库']" style="width: 100%" filterable :placeholder="tt('选择仓库（基础档案·仓库）')">
            <el-option v-for="w in warehouseOptions" :key="w.code" :label="`${w.name}（${w.code}）`" :value="w.code" />
          </el-select>
        </div>
        <div class="dq-row">
          <span class="dq-label">{{ tt('批号') }}</span>
          <el-input v-model="stockAddForm['批号']" :placeholder="tt('可留空')" />
        </div>
        <div class="dq-row">
          <span class="dq-label">{{ tt('入库日期') }}</span>
          <el-date-picker v-model="stockAddForm['入库日期']" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </div>
        <div class="dq-row">
          <span class="dq-label">{{ tt('现存量') }}</span>
          <el-input-number v-model="stockAddForm['现存量']" :min="0" :precision="2" style="width: 100%" />
        </div>
        <div class="dq-row">
          <span class="dq-label">{{ tt('预警数量') }}</span>
          <el-input-number v-model="stockAddForm['预警数量']" :min="0" :precision="0" style="width: 100%" :placeholder="tt('留空使用默认阈值50')" />
        </div>
      </div>
      <template #footer>
        <el-button @click="stockAddVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="stockAdding" @click="submitStockAdd">{{ tt('确定') }}</el-button>
      </template>
    </el-dialog>
    <!-- **统一预警弹窗**(库存明细,2026-10-15 当日改口径:「统一预警是对所有数据的,要放在按钮栏那里,
         点击给弹窗」):按钮栏「统一预警」动作打开本弹窗;作用域 = 全部数据(不按物料过滤),
         左栏勾了仓库就只作用该仓库 ⇒ POST /api/stock/warn/setAllData。
         权限:无「预警配置」(warn)词的角色在动作分支就被拦下(服务端同词闸门 403 兜底)。 -->
    <el-dialog v-model="warnAllVisible" :title="tt('统一预警')" width="460px" append-to-body
               :close-on-click-modal="false" @close="closeWarnAll">
      <div class="dq-form">
        <div class="dq-row">
          <span class="dq-label">{{ tt('预警数量') }}</span>
          <el-input-number v-model="warnAllQty" :min="0" :precision="0" :controls="false"
                           style="width: 100%" :placeholder="tt('请填写预警数量')" />
        </div>
        <div class="dq-tip">
          {{ whDockSelected
            ? tt('将对所选仓库的全部数据设置') + '：' + whDockSelected
            : tt('将对全部数据设置') }}
        </div>
      </div>
      <template #footer>
        <el-button @click="closeWarnAll">{{ tt('取消') }}</el-button>
        <el-button type="primary" :loading="warnAllSaving" @click="warnAllSubmit">{{ tt('确定') }}</el-button>
      </template>
    </el-dialog>
    <SelectVoucherDialog v-model="selVisible" :panelCode="panelCode" :config="selCfg" @generated="onSelGenerated" />
    <component v-if="finishBinNo" :is="engine.FinishBinView" mode="allocate" :receipt="finishBinNo"
      @close="finishBinNo = ''" />
    <el-dialog v-if="finishLabelNo" :model-value="true" append-to-body destroy-on-close
      :title="tt('成品打码') + ' · ' + finishLabelNo" width="min(860px, 96vw)" top="4vh"
      :close-on-click-modal="false" @close="finishLabelNo = ''">
      <component :is="engine.FinishLabelView" :receipt="finishLabelNo" />
    </el-dialog>
    <QrLabelDialog v-model="qrVisible" :labels="qrLabels" :title="qrDialogTitle" :tip="qrDialogTip" />
    <!-- 单号弹窗(条码三面板):复制编号 / 查看对应单据 —— 后者受**面板查看权限**限制,无权限置灰不跳 -->
    <el-dialog v-model="docNoDlg.visible" :title="tt('单据编号')" width="420px" append-to-body>
      <div class="doc-no-dlg-row">
        <span class="doc-no-dlg-label">{{ tt('编号') }}</span>
        <span class="doc-no-dlg-value">{{ docNoDlg.no }}</span>
      </div>
      <div class="doc-no-dlg-row">
        <span class="doc-no-dlg-label">{{ tt('来源') }}</span>
        <span class="doc-no-dlg-value">{{ tt(docNoDlg.title) }}</span>
      </div>
      <div v-if="!docNoDlg.allowed" class="doc-no-dlg-tip">{{ tt('无查看该面板的权限') }}:{{ tt(docNoDlg.title) }}</div>
      <template #footer>
        <el-button @click="copyDocNo">{{ tt('复制编号') }}</el-button>
        <el-button type="primary" :disabled="!docNoDlg.allowed" @click="gotoDocNo">{{ tt('查看单据') }}</el-button>
      </template>
    </el-dialog>
    <!-- 采购入库单·多仓库入库(2026-11-17):工具栏按钮 → 和生单一样的界面,每行 ▾ 展开仓库子行 -->
    <PurInMultiWhDialog v-model="purInMultiWhVisible" :doc-no="purInMultiWhNo" :rows="purInMultiWhRows"
                        @saved="onPurInMultiWhSaved" />
    <!-- 采购订单·打印材料码(2026-10-04):批次号在打印时登记 + 预约该行数量 -->
    <MaterialLabelDialog v-model="materialLabelVisible" :order-no="materialLabelNo" :panel-code="panelCode" @printed="onMaterialLabelPrinted" />
    <!-- 采购订单·打印(2026-11-07 用户口径「打印报表的时候需要能够编辑,像打印材料码的编辑一样,
         要可以勾选打印和填写数量」):有金额/无金额两个报表共用这一张弹窗,确认后才出纸 -->
    <PurchaseOrderPrintDialog
      v-model="puPrintVisible"
      :panel-code="String(panelCode)"
      :doc-no="puPrintNo"
      :with-amount="puPrintAmount"
    />
    <DetailMaintainDialog v-model="maintainVisible" :panel-code="panelCode" :row="maintainRow" @saved="onMaintainSaved" />
    <!-- 字段管理(动态字段/备用列池):绑定/停用自定义字段(入口按「自定义字段」权限显隐) -->
    <FieldManagerDialog v-model="fieldMgrVisible" :panel-code="panelCode" @done="cfgCache = null; load()" />
    <!-- 立项申请 · 全屏单据预览(2026-11-17 用户口径):按申请立项人筛「我申请的」+ 返回 + 跳转。
         组件内部 Teleport 到 body,故挂在根级任意位置都不影响布局。 -->
    <ApprovalPreviewOverlay
      :visible="approvalPreviewOpen"
      :fields="cfgCache?.dataSchema?.fields || []"
      :base-query="previewBaseQuery"
      :query-preview="engine.queryFormDataList"
      :me="myApplicantName"
      :owner-key="previewOwnerKey"
      :subject="previewSubject"
      :panel-code="String(panelCode || '')"
      :title-text="previewOverlayTitle"
      @close="closeApprovalPreview"
      @jump="jumpToApprovalDoc"
    />
    <!-- 检验项目/检验方案(2026-10-09 **合并口径**):三类工序检验单(成型/切炭/组装成品)工具栏**唯一**入口 ——
         同一个弹窗两用:上=方案表、下=该方案的项目表(可勾选);①勾选后「带入明细」把项目写进当前单据
         (表区=检验项目,再按现有模板填实测/判定);②表头的新增/编辑/停用就地维护标准本身
         (bs_qc_plan + bs_qc_item),维护动作不往检验单写数据。
         2026-10-17 加**第二个只读来源**(组装成品检验单 QC_ASM_INSP 专属):「出货检验计划」——
         按本单产品编码读 RD_INSP_PLAN 里已填的检验项目,勾选后同样「带入明细」,不碰标准库。
         2026-10-18 该来源扩到**制程检验单 QC_PROC_INSP**(用户报障:制程检验单没填产品编码却看到
         出货检验计划的行)。见 SHIP_PLAN_SOURCE_PANELS 与弹窗里的 shipMode。 -->
    <QcInspPlanDialog
      v-model="qcInspPlanVisible"
      :product-code="String(cur?.['产品编码'] || '')"
      :panel-code="String(panelCode || '')"
      :ship-source="SHIP_PLAN_SOURCE_PANELS.includes(panelCode)"
      @pick="applyInspItems"
      @pick-ship="applyShipPlanItems"
    />
    <!-- 选生产工单(2026-10-15 制程检验单 / 2026-10-16 首件检验单):列生产工单行
         (工单号+工单行号唯一确定),选中即生成一张草稿并跳过去(mode 决定建哪种单、走哪套接口)。 -->
    <QcProcInspWoPicker v-model="woPickerVisible" :mode="woPickerMode" @picked="openPickedProcInsp" />
    <!-- 仓位分区弹窗(2026-10-08):候选来自本面板已加载的仓位行,不落存储 ⇒ 分区随仓位存在;
         选中时「大区 + 存储分区」**一起回填**(用户口径:它们是一个组合) -->
    <ZonePickDialog v-model="zonePickVisible" :rows="zonePickRows" :area-key="ZONE_PAIR.area" :zone-key="ZONE_PAIR.zone" @pick="onZonePick" />
    <ScanFillDialog
      v-model="scanVisible"
      :panel-code="panelCode"
      :panel-name="panelName"
      :header-fields="headerFields"
      :detail-tabs="cfgCache?.detail?.tabs || []"
      @apply="onScanApply"
    />

    <!-- 表格列自定义(排序/栏名/显隐)+ 字段视图作用域(2026-11-13 两层:系统整体 → 角色) -->
    <el-dialog v-model="colPrefVisible" :title="tt('表格调整')" width="560px" append-to-body :close-on-click-modal="false">
      <div class="col-pref-scope">
        <el-radio-group v-model="colPrefScope" size="small" @change="onColPrefScopeChange">
          <el-radio-button value="system">{{ tt('系统整体') }}</el-radio-button>
          <el-radio-button value="role">{{ fieldScopeRoleLabel }}</el-radio-button>
        </el-radio-group>
        <span v-if="colPrefScope === 'role'" class="col-pref-count">
          {{ tt('本角色已定制 {n} 个面板').replace('{n}', fieldScopePanelCount) }}
        </span>
      </div>
      <div class="col-pref-tip">
        <template v-if="colPrefScope === 'role'">{{ tt('勾选=本角色显示；序号决定顺序（只有勾选的字段才有序号，1 在最前）；栏名仍按系统整体。') }}</template>
        <template v-else>{{ tt('拖动或用箭头调整列顺序；勾选=显示；栏名可改。') }}</template>
        <span class="col-pref-count">{{ tt('总') }} {{ colPrefRows.length }} {{ tt('列') }} / {{ tt('显示') }} {{ colPrefRows.filter(r => r.visible).length }}</span>
      </div>
      <div v-if="colPrefScope === 'role'" class="col-pref-tpl">
        <el-button link size="small" @click="copyRoleFromSystem('detail')">{{ tt('从系统整体复制') }}</el-button>
        <el-button v-if="fieldScopeIsAdmin" link size="small" @click="openApplyRole('detail')">{{ tt('套用到其他角色') }}</el-button>
      </div>
      <div class="col-pref-list">
        <div v-for="(item, idx) in colPrefRows" :key="item.label" class="col-pref-row"
             draggable="true"
             @dragstart="colDragIdx = idx" @dragover.prevent @drop="onColDrop(idx)">
          <div class="cp-drag" :title="tt('拖动排序')">⋮⋮</div>
          <div class="cp-order">
            <el-button link size="small" :disabled="idx === 0" @click="moveCol(idx, -1)">▲</el-button>
            <el-button link size="small" :disabled="idx === colPrefRows.length - 1" @click="moveCol(idx, 1)">▼</el-button>
          </div>
          <!-- 角色作用域:序号(只有勾选的字段有);系统整体作用域不显示序号 -->
          <div v-if="colPrefScope === 'role'" class="cp-seq">
            <el-input-number v-if="item.visible" :model-value="item.seq" :min="1" :max="colPrefRows.filter(r => r.visible).length"
                             :controls="false" size="small" class="cp-seq-input"
                             @change="(v) => onColSeqInput(item.label, v)" />
            <span v-else class="cp-seq-dash">—</span>
          </div>
          <el-checkbox v-model="item.visible" class="cp-vis" :disabled="!!item.required"
                       @change="() => onColToggle()" />
          <div class="cp-label">
            {{ item.label }}
            <span v-if="item.required" class="cp-flag">{{ tt('必填') }}</span>
            <span v-else-if="item.overridden" class="cp-flag cp-flag-own">{{ tt('已定制') }}</span>
          </div>
          <el-input v-model="item.alias" class="cp-alias" size="small" :placeholder="item.label" clearable
                    :disabled="colPrefScope === 'role'" />
        </div>
      </div>
      <template #footer>
        <el-button size="small" @click="colPrefVisible = false">{{ tt('取消') }}</el-button>
        <el-button size="small" :loading="colPrefResetting" @click="resetColPrefs">
          {{ colPrefScope === 'role' ? tt('恢复继承') : tt('恢复默认') }}
        </el-button>
        <el-button type="primary" size="small" :loading="colPrefSaving" @click="saveColPrefs">{{ tt('保存') }}</el-button>
      </template>
    </el-dialog>

    <!-- 批量转ERP:显示已审核+未转ERP的单据,勾选后批量推送 -->
    <el-dialog v-model="batchErpVisible" :title="tt('批量转ERP')" width="600px" append-to-body :close-on-click-modal="false">
      <div class="col-pref-tip">{{ tt('以下为已审核且未转入ERP的单据，勾选后点击"开始转ERP"') }}</div>
      <el-table :data="batchErpList" size="small" border max-height="400" @selection-change="(val) => (batchErpSel = val)">
        <el-table-column type="selection" width="45" />
        <el-table-column prop="单据编号" :label="tt('单据编号')" width="160" />
        <el-table-column prop="单据日期" :label="tt('单据日期')" width="110" />
        <el-table-column prop="partner" :label="tt('供应商/客户')" />
        <el-table-column :label="tt('状态')" width="80">
          <template #default="{ row }">
            <el-tag v-if="row.result === 'ok'" type="success" size="small">{{ row.erpBillNo || '成功' }}</el-tag>
            <el-tag v-else-if="row.result === 'skip'" type="info" size="small">{{ tt('已转') }}</el-tag>
            <el-tag v-else-if="row.result === 'fail'" type="danger" size="small">{{ tt('失败') }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button size="small" @click="batchErpVisible = false">{{ tt('关闭') }}</el-button>
        <el-button type="primary" size="small" :loading="batchErpLoading" :disabled="!batchErpSel.length" @click="doBatchErp">
          {{ tt('开始转ERP') }} ({{ batchErpSel.length }})
        </el-button>
      </template>
    </el-dialog>

    <!-- 销售出库单 → 生成出厂检验报告(2026-11-01)
         用户口径:「同时当前实现方式不改变,让当前勾选对应的销售出库单时候能转跳到当前这个
         出厂检验报告来进行操作这种实现我感觉会好一点。」
         勾选出库明细行(一份报告=一个产品) → POST /api/oqc/generate 建报告草稿 →
         跳到 QC_OQC_REPORT 并打开第一张新单继续填/审批/打印。后端生成逻辑不动。 -->
    <el-dialog v-model="oqcPickVisible" :title="tt('生成出厂检验报告')" width="1020px" append-to-body
               :close-on-click-modal="false" @opened="applyOqcDefaultSelection">
      <div class="col-pref-tip">
        {{ tt('勾选要生成出厂检验报告的出库明细行（一份报告=一个产品）') }}
        <span v-if="oqcPickNo" class="col-pref-count">{{ tt('出库单号') }}: {{ oqcPickNo }}</span>
      </div>
      <!-- 标准行数=0 = 出货检验计划表里还没这个产品 ⇒ 建出来的报告是空单,置灰不可勾并醒目提示。
           行数后缀走可翻译词条「（{n} 行）」:中文=全角括号、英文=(n row(s)) —— 别在模板里裸写全角括号,
           否则切英文会留下中文标点(2026-11-01 实测)。 -->
      <div v-if="oqcNoPlanCount" class="oqc-warn">
        {{ tt('标准行数为 0 的产品没有出货检验计划，不会被生成报告') }}{{ tt('（{n} 行）').replace('{n}', oqcNoPlanCount) }}
      </div>
      <div v-if="oqcBadBatchCount" class="oqc-warn">
        {{ tt('出库未填真实批次，已按最近一批带入，请核对') }}{{ tt('（{n} 行）').replace('{n}', oqcBadBatchCount) }}
      </div>
      <el-table ref="oqcTableRef" :data="oqcRows" size="small" border max-height="420" row-key="id"
                @selection-change="(val) => (oqcSel = val)">
        <el-table-column type="selection" width="46" :selectable="(row) => Number(row.标准行数) > 0" />
        <el-table-column prop="存货编码" :label="tt('存货编码')" width="120" />
        <el-table-column prop="存货名称" :label="tt('存货名称')" min-width="170" show-overflow-tooltip />
        <el-table-column prop="规格型号" :label="tt('规格型号')" width="150" show-overflow-tooltip />
        <el-table-column prop="批号" :label="tt('批号')" width="120" />
        <el-table-column prop="数量" :label="tt('数量')" width="90" align="right" />
        <el-table-column :label="tt('标准行数')" width="120" align="center">
          <template #default="{ row }">
            <el-tag v-if="Number(row.标准行数) > 0" type="success" size="small">{{ row.标准行数 }}</el-tag>
            <el-tag v-else type="danger" size="small">{{ tt('无检验计划') }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="tt('批次可用')" width="100" align="center">
          <template #default="{ row }">
            <el-tag v-if="String(row.批次可用 || '').startsWith('否')" type="warning" size="small">{{ tt('否') }}</el-tag>
            <span v-else>{{ tt('是') }}</span>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button size="small" @click="oqcPickVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" size="small" :loading="oqcGenerating" @click="doOqcGenerate">
          {{ tt('生成出厂检验报告') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 表头字段自定义(表头调整:排序/栏名/显隐)+ 字段视图作用域(2026-11-13 两层:系统整体 → 角色) -->
    <el-dialog v-model="headPrefVisible" :title="tt('表头调整')" width="560px" append-to-body :close-on-click-modal="false">
      <div class="col-pref-scope">
        <el-radio-group v-model="headPrefScope" size="small" @change="onHeadPrefScopeChange">
          <el-radio-button value="system">{{ tt('系统整体') }}</el-radio-button>
          <el-radio-button value="role">{{ fieldScopeRoleLabel }}</el-radio-button>
        </el-radio-group>
        <span v-if="headPrefScope === 'role'" class="col-pref-count">
          {{ tt('本角色已定制 {n} 个面板').replace('{n}', fieldScopePanelCount) }}
        </span>
      </div>
      <div class="col-pref-tip">
        <template v-if="headPrefScope === 'role'">{{ tt('勾选=本角色显示；序号决定顺序（只有勾选的字段才有序号，1 在最前）；栏名仍按系统整体。') }}</template>
        <template v-else>{{ tt('拖动或用箭头调整字段顺序；勾选=显示；栏名可改。') }}</template>
        <span class="col-pref-count">{{ tt('总') }} {{ headPrefRows.length }} {{ tt('个') }} / {{ tt('显示') }} {{ headPrefRows.filter(r => r.visible).length }}</span>
      </div>
      <div v-if="headPrefScope === 'role'" class="col-pref-tpl">
        <el-button link size="small" @click="copyRoleFromSystem('header')">{{ tt('从系统整体复制') }}</el-button>
        <el-button v-if="fieldScopeIsAdmin" link size="small" @click="openApplyRole('header')">{{ tt('套用到其他角色') }}</el-button>
      </div>
      <div class="col-pref-list">
        <div v-for="(item, idx) in headPrefRows" :key="item.label" class="col-pref-row"
             draggable="true"
             @dragstart="headDragIdx = idx" @dragover.prevent @drop="onHeadDrop(idx)">
          <div class="cp-drag" :title="tt('拖动排序')">⋮⋮</div>
          <div class="cp-order">
            <el-button link size="small" :disabled="idx === 0" @click="moveHead(idx, -1)">▲</el-button>
            <el-button link size="small" :disabled="idx === headPrefRows.length - 1" @click="moveHead(idx, 1)">▼</el-button>
          </div>
          <div v-if="headPrefScope === 'role'" class="cp-seq">
            <el-input-number v-if="item.visible" :model-value="item.seq" :min="1" :max="headPrefRows.filter(r => r.visible).length"
                             :controls="false" size="small" class="cp-seq-input"
                             @change="(v) => onHeadSeqInput(item.label, v)" />
            <span v-else class="cp-seq-dash">—</span>
          </div>
          <el-checkbox v-model="item.visible" class="cp-vis" :disabled="!!item.required"
                       @change="() => onHeadToggle()" />
          <div class="cp-label">
            {{ item.label }}
            <span v-if="item.required" class="cp-flag">{{ tt('必填') }}</span>
            <span v-else-if="item.overridden" class="cp-flag cp-flag-own">{{ tt('已定制') }}</span>
          </div>
          <el-input v-model="item.alias" class="cp-alias" size="small" :placeholder="item.label" clearable
                    :disabled="headPrefScope === 'role'" />
        </div>
      </div>
      <template #footer>
        <el-button size="small" @click="headPrefVisible = false">{{ tt('取消') }}</el-button>
        <el-button size="small" :loading="headPrefResetting" @click="resetHeadPrefs">
          {{ headPrefScope === 'role' ? tt('恢复继承') : tt('恢复默认') }}
        </el-button>
        <el-button type="primary" size="small" :loading="headPrefSaving" @click="saveHeadPrefs">{{ tt('保存') }}</el-button>
      </template>
    </el-dialog>

    <!-- 角色字段模板:套用到其他角色(仅管理员) -->
    <el-dialog v-model="applyRoleVisible" :title="tt('套用到其他角色')" width="440px" append-to-body>
      <div class="col-pref-tip">
        {{ tt('把本角色在这个面板的字段显隐与顺序整份复制给所选角色；目标角色原有定制会被覆盖。') }}
      </div>
      <el-select v-model="applyRoleTarget" filterable :placeholder="tt('选择目标角色')" style="width: 100%">
        <el-option v-for="r in applyRoleOptions" :key="r.code" :label="`${r.name}（${r.code}）`" :value="r.code" />
      </el-select>
      <template #footer>
        <el-button size="small" @click="applyRoleVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" size="small" :loading="applyRoleSaving" :disabled="!applyRoleTarget" @click="doApplyRole">
          {{ tt('确定套用') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- ══════════ 报表表头筛选面板(teleport 到 body,按列头位置定位) ══════════ -->
    <teleport to="body">
      <div v-if="reportFilterVisible"
           class="report-filter-panel"
           :style="{ left: reportFilterX + 'px', top: reportFilterY + 'px' }"
           @click.stop>
        <div class="filter-panel-header">{{ tt('筛选') }}<template v-if="reportListSelectable"> · {{ tt(reportFilterProp) }}</template></div>
        <el-input v-if="reportListSelectable" v-model="filterSearch" size="small" clearable
                  :placeholder="tt('输入搜索')" @keydown.esc="reportFilterVisible = false" />
        <div class="filter-panel-body" v-loading="filterLoading">
          <div v-if="reportListSelectable && !filterLoading && !filterOptions.length">{{ tt('暂无数据') }}</div>
          <el-checkbox-group v-if="!filterLoading" v-model="reportCols.headerFilters[reportFilterProp]">
            <el-checkbox v-for="v in filterOptions"
                         :key="String(v)" :value="v" class="filter-panel-item">
              <span class="filter-panel-text">
                {{ v === '' || v == null ? tt('（空）') : v }}
              </span>
            </el-checkbox>
          </el-checkbox-group>
        </div>
        <div class="filter-panel-footer">
          <el-button size="small"
                     @click="reportCols.clearFilter(reportFilterProp)">{{ tt('清除') }}</el-button>
          <el-button size="small" type="primary"
                     @click="reportFilterVisible = false">{{ tt('确定') }}</el-button>
        </div>
      </div>
    </teleport>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted, onDeactivated, onActivated, watch, nextTick, markRaw, shallowRef, toRaw, provide } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Filter, Plus, Search, WarningFilled, ArrowDown, Tickets } from '@element-plus/icons-vue'
import { tt, ttOption } from '@/i18n'
import { actionCaption } from '@core/panel/actionCaption.js'
import { showsGenerationStatus } from '@core/panel/generationStatus.js'
import { useAppContext, usePanelRuntime } from '@core/panel-runtime'
import { ensureScanFillAction } from '@core/button-groups'
import { PROGRESS_COLUMNS } from '@core/progress/progressColumns'
import { applyDocDefaults, todayStr, docNoFromDate } from '@core/panel/docDefaults'
import { parseSamplingQty } from '@core/insp/samplingQty'
import { applyInspectorDefault } from '@core/qc/qcInspector'
import { applyCalcRules } from '@core/panel/calcRules'
import { blankRowOf } from '@core/panel/detailRows'
import { sumKeepScale } from '@core/panel/sumTotals'
import { batchStatusKey, batchTargetDisplay, groupBatchRows } from '@core/selection/batchStatus'
import { qtyDecimalsOf, formatQtyByUnit, floorTo } from '@core/panel/unitPrecision'
import { SHEET_MARGIN, SHEET_MM, SHEET_PAGE_H, SHEET_PAGE_W, planSheetPages, sheetPrintBody } from '@core/panel/sheetPrintHtml'
import { printInPage } from '@core/panel/printChannel'
import { docKeyOf, findStashedRow, stashKeysToDrop } from '@core/panel/tabDraft'
import { detailRailColumn } from '@core/panel/docRailDetail'
// 左栏「采购订单号」只印一个号 + `...`(2026-12-02):合单生单的表头是多单串,口径收在纯函数里
import { poRailColumn } from '@core/panel/docRailPoNo'
// 来料检验单「合格+不合格 ≠ 送检数量」软确认(2026-12-04):判定/文案是纯函数,见 business/inspQtyCheck.js
import { inspQtyDiffs, inspQtyText, hasInspQtyGrid, INSP_QTY_ACTIONS, INSP_QTY_CONFIRM_KEY, INSP_QTY_PANEL, INSP_QTY_MSG_PREFIX } from '@/business/inspQtyCheck.js'
// 来料检验明细「不合格率」自动算(2026-12-09 用户口径):与「不合格品处理单·不合格品比例」
// 共用同一份百分比格式化(一位小数、去尾零),后端 ButtonService.inspNgRateText 逐字对齐。
import { ratioPercentText } from '@core/views/sheetAutoRatio'
import { useUnsavedStore } from '@/stores/unsaved'

import QrLabelDialog from './QrLabelDialog.vue'
import { chooseLabelPaper } from './chooseLabelPaper'
import MaterialLabelDialog from './MaterialLabelDialog.vue'
import PurInMultiWhDialog from './PurInMultiWhDialog.vue'
import PurchaseOrderPrintDialog from './PurchaseOrderPrintDialog.vue'
import FieldManagerDialog from './FieldManagerDialog.vue'
import QcInspPlanDialog from '@core/qc/QcInspPlanDialog.vue'
import { missingInspections } from '@core/qc/qcProcInspGroups'
import { defaultShipRows, shipRowType } from '@core/qc/shipPlanDefaults'
import QcProcInspSheet from '@core/qc/QcProcInspSheet.vue'
import QcFirstInspSheet from '@core/qc/QcFirstInspSheet.vue'
// 出厂检验报告(2026-11-01):与首件检验单同款纸张式受控记录表(c-95-12 / YJ-QR-05/A1)
import QcOqcSheet from '@core/qc/QcOqcSheet.vue'
// 巡线检验·成型车间巡线记录表(2026-11-14):纸面 12 列 × 每块 4 子行(契约见 docs/design/成型车间巡线记录表-首版.md)
import QcLinePatrolSheet from '@core/qc/QcLinePatrolSheet.vue'
// 检验委托单(2026-11-15):纸面照《检验委托单(委托检验合同)》YJ-QP-701-1-01 (00);
// 「检验类别」从送样登记表 SAMPLE_REG 的检测目录勾选带入(契约 docs/design/检验委托单-首版.md)
import InspCommissionSheet from '@core/qc/InspCommissionSheet.vue'
// 首件检验单的列模型(「取成型工艺清单」按列合并时用:已有列只刷标准、保留已填数据)
import { mergeFetchedColumns } from '@core/qc/firstInspCols.js'
import { mergeMoldHead } from '@core/qc/moldStandards.js'
import QcProcInspWoPicker from '@core/qc/QcProcInspWoPicker.vue'
import ZonePickDialog from './ZonePickDialog.vue'
import request from '@core/request'
import { useReportColumns } from '@core/report/useReportColumns'
import WorkReportSummary from '@core/report/WorkReportSummary.vue'
import { checkedWorkRows, useWorkReportRows } from '@core/report/useWorkReportRows.js'
import { fitColWidth, needsWrap } from '@core/report/colWidth'
import { labelColWidth, detailColWidth } from '@core/panel/detailColWidth'
// 通用「日期范围查询」控件(2026-11-09 从订单结转抽出的共用实现,带今日/本周/本月快捷档)。
// 2026-11-18:报工记录的内联查询区「单据日期」也用它(用户口径「要可以选择某个日期段的」)——
// 与订单结转/生产工单同一份控件、同一套快捷档,不另写一套 date-range。
import DateRangeQuery from '@core/ui/DateRangeQuery.vue'
// 库存报表「查询弹窗」门(台账/收发存汇总):要不要弹 / 开之前重置什么 / 必填校验,全部是纯函数
// (2026-10-20 修「重复弹窗 + 查询异常」—— 弹窗门此前只按"查过没有"判,弹窗开着时后台再调 load 会重开一次)
import {
  cleanCondition as cleanReportCondition,
  dateRangeFromCondition,
  dateRangeToCondition,
  defaultReportRange,
  normalizeDateRange,
  reportQueryDialogOn,
  shouldAutoOpenReportQuery,
  validateReportQuery,
} from '@core/report/reportQuery'
import { ALL_FIELDS, buildFuzzyQuery } from '@core/search/fuzzyQuery'
// 查询区参照字段「输入即查」(2026-11-13):条件写入/摘 `_fuzzy` 标记的纯函数(单测见 queryInput.test.js)
import { applyCodes, applyFuzzy, applyPicked, clearField, normalizeCodeList } from '@core/search/queryInput'
// 产品文件列表的矩阵行筛选(单一口径,与 ProdDocListSheet 共用;纯函数 + 单测)
import { PROD_DOC_FIELD_OPTIONS, buildProdDocFilter, filterProdDocRows } from '@core/prod/prodDocSearch'
import { nextSortState, sortRows } from '@core/sort/rowSort'
import { canConfigFields, canConfigWarn, canPanelDo, canViewPanel, canReverseFinish } from '@core/auth/panelAccess'
// 出货检验明细表(QC_PROC_INSP_DETAIL / QC_ASM_INSP_DETAIL)的单号跳转契约(2026-11-23):
// 单据编号 → 出货检验单、工单号 → 生产工单页;只有这两列算链接,权限闸门也在同一份纯函数里。
import {
  LINK_WO_LINE_COL,
  detailLinkKind,
  docJumpTarget,
  progressTarget,
  workOrderJumpTarget,
} from '@core/qc/qcInspDetailLinks'
import { applyRefCarry, refConfigOf, refShowsCode } from '@core/ref/refCarry'
import { BARCODE_PANELS, barcodeLabelsOf } from '@core/panel/barcodeLabel'
import RefPickDialog from './RefPickDialog.vue'
import SubstitutePicker from '../mold/SubstitutePicker.vue'
import SubstituteScope from '../mold/SubstituteScope.vue'
import { importSubstitutes, scopeText } from '../mold/substituteRules.js'
import BatchSendDialog from './BatchSendDialog.vue'
import GenerateLinesDialog from './GenerateLinesDialog.vue'
import MergePickDocsDialog from './MergePickDocsDialog.vue'
// 合单送货单打印弹窗(2026-12-07):选单 → 勾行/填赠品数量 → 一张合并送货单
import MergedDeliveryNoteDialog from './MergedDeliveryNoteDialog.vue'
import NewVoucherDialog from './NewVoucherDialog.vue'
import ApprovalHistoryDialog from './ApprovalHistoryDialog.vue'
import { useApprovalWithdrawal } from './useApprovalWithdrawal.js'
import { sameAccount } from '../auth/accountIdentity.js'
import { approvalError, approvalIdentity, approvalTarget, isApprovalDecision } from '@core/panel/approvalAction.js'
import SelectVoucherDialog from './SelectVoucherDialog.vue'
import DocSelectRail from './DocSelectRail.vue'
/** 立项申请的全屏单据预览（2026-11-17）：按申请立项人筛选 + 返回 + 跳转 */
import ApprovalPreviewOverlay from './ApprovalPreviewOverlay.vue'
import DocSheet from './DocSheet.vue'
import FileAttachCell from './FileAttachCell.vue'
// 标注笔/橡皮擦:纸面(RecordSheetPanels 里的 AnnotatedText)通过 provide/inject 拿状态,
// 侧栏按钮与色盘在本组件 ⇒ 不必逐层透传 prop
import { provideAnnotations, ANN_KEY } from '@core/panel/annotationBus.js'
import { ANNOTATION_COLORS } from '@core/panel/docAnnotation.js'
import ProgressControlSheet from './ProgressControlSheet.vue'
import QcCatalogSheet from './QcCatalogSheet.vue'
import QcInspRecSheet from './QcInspRecSheet.vue'
import ProdDocListSheet from './ProdDocListSheet.vue'
import DataRecordSheet from './DataRecordSheet.vue'
import RecordSheetPanels from './RecordSheetPanels.vue'
import ProductBomApproval from './ProductBomApproval.vue'
import { useProductReview } from './useProductReview.js'
import { useSampleStock } from './useSampleStock.js'
import { recordSheetConfigs } from './recordSheetConfigs'
import { devAssignmentRows } from '../panel/devAssignment'
import { groupTitle, recordExportHeaders } from '@core/sheet/recordGroupLabels.js'
import { recordPanelCodes } from '@core/sheet/recordBasics.js'
// 单据预览卡片的摘要口径（2026-11-11）：按面板挑「最主要的信息」，纯函数 + 单测
import {
  isFullPreviewPanel, previewLineText, previewSummaryOf, resolvePreviewOwnerKey,
} from '@core/panel/docPreview.js'
// 列表按单号定位的公共口径（2026-11-20）：单号键序 编号→单据编号→锭号、预览下标换页码。
// load() 的 ?focus= 深链与「预览点跳转」的 focus 消费共用，纯函数 + 单测见 docFocus.test.js
import { docNoOf, findDocIndex, fetchPreviewTarget, generatedDocTarget, shouldRestoreAfterDocNo } from '@core/panel/docFocus.js'
import { draftError, followSavedNumber, stripBlankSampleRows } from './sampleDraft.js'
import { patrolPanel, patrolSubmission } from '../qc/patrolDay.js'
import { patrolError } from '../../i18n/patrolDay.js'
import { copyRdInputs, editConflict, isDraftState, isRdEditPanel, localRdDraft } from './productDraft.js'
import { useNewEntry, usePanelTabIdentity } from './panelTabIdentity.js'
import { useRdEdit } from './useRdEdit.js'
import { archivePage, ARCH_SIZE_OPTS } from './archivePage.js'
// 左栏列表排序方式「时间倒序 / 未处理优先」(2026-12-03):口径、记忆键、传参判据全在纯函数里 + 单测
import {
  RAIL_SORT_OPTIONS, RAIL_SORT_TIME, normalizeRailSort, railSortParam, railSortStorageKey, railSortVisible,
} from '@/business/railSort.js'
// 左栏「单据状态页签」的登记表(2026-12-04 抽出):检验单族 未完成/已完成/全部,订单族 未完成/全部
import { RAIL_STATUS_TABS as railStatusTabsMap, railTabsOf, railDefaultTab } from '@/business/railStatusTabs.js'
import { missingKeyFromMessage } from './recordSheetFocus'
// 产品变更申请表：会签人填本部门行 / 管理员终审的纯判断（单测见 changeCosign.test.js）
import {
  canFillOwnDeptRow, changeApproveLabel, changeRejectLabel, changeWaitingTip,
  isChangeFinalStage as isChangeFinalStageOf, isChangeSigner, splitChangeSigners,
} from './changeCosign'
import QcInspReqSheet from './QcInspReqSheet.vue'
import { isQcInspReqPanel } from './qcInspReqConfig'
// 检验数据记录明细表(QC_INSP_REC_DETAIL,2026-11-11):单号跳转列 + 行内「取消完成」的取参口径。
// 2026-11-24:该表的这两处渲染在 merge 9e8e5db2c(2026-11-13)里被整段丢掉,本次按原实现恢复
// (常量的定义一直都在,丢的只是 PanelxList 里的渲染与动作 —— 详见下方 qcRecDetailLinks 段注释)。
import { QC_REC_DETAIL_PANEL, QC_REC_DETAIL_LINKS, QC_REC_DETAIL_REOPEN } from '@core/qc/qcInspRecDetail'
import { QC_SELF_REC_DETAIL_PANEL, QC_SELF_REC_DETAIL_LINKS, isSelfPurchaseSource, blockInspectionAction, SELF_PURCHASE_PATH } from '@core/qc/qcSelfRecDetail'
import { approvalSheetCfg, planSheetCfg, qcSheetCfgs, sampleExtSheetCfg, sampleNdSheetCfg, fixedSheetWidth } from './docSheetConfigs'
// 不合格品处理单(制程/成品)表头两格:不合格品数量 ≤ 生产量、比例自动算(2026-12-03 用户口径)。
// 纸面显示在 DocSheet(同一份纯函数),这里是**保存闸门**;后端 ButtonService 再拦一道。
import { ngQtyIssue, ngQtyIssueText } from './qcNgRatio.js'
// 检验数据记录(自制)三数量:合格/不合格 ≤ 送检(2026-12-04 用户口径「这个需要强制校验而不是作为
// 单独一个提示」)。纸面描红/红字在 QcInspRecSheet(同一份纯函数),这里是**保存闸门**;后端再拦一道。
import { selfInspQtyIssue, selfInspQtyIssueText } from '@core/qc/qcSelfInspQty'
import { MAX_SHEET_ZOOM, MIN_SHEET_ZOOM, ZOOM_STEP, clampZoom, clearStoredZoom, loadStoredZoom, saveStoredZoom } from './sheetZoom'
import ImportDialog from './ImportDialog.vue'
import BomImportDialog from './BomImportDialog.vue'
import ProductImportDialog from './ProductImportDialog.vue'
import DetailMaintainDialog from './DetailMaintainDialog.vue'
import ScanFillDialog from './ScanFillDialog.vue'
import { erpOutcome, erpOutcomeText, erpFailureOutcome, ERP_CALL_TIMEOUT_MS, ERP_BUSY_KEY, ERP_BATCH_BUSY_KEY, ERP_UNAUDIT_WARN, erpClickBlocked } from './erpOutcome.js'

const engine = usePanelRuntime()
const { user, tabs, locale: localeStore } = useAppContext()
const route = useRoute()
const router = useRouter()
/** 页签栏(× 关闭)取"未保存状态 + 保存/放弃"的登记处,见 stores/unsaved.js
 *  (tabs 已由上面的 useAppContext() 解构出来,别重复声明) */
const unsavedGuard = useUnsavedStore()

// ── 纸质单据/标签打印:统一由面板 runtime 下发,本组件不直接依赖 business/print-formats ──
const {
  printPuOrder, printQcReturn, printProductCards, printLocationCards,
  printPuOrderNoAmount, woQrText, printShipNote,
} = engine

// 语言热切换:仅重拉面板配置(字段标签/面板名/列别名随 Accept-Language 更新),
// 不重拉数据——分页、滚动、弹窗、筛选、展开状态全部保留。
watch(() => localeStore.locale, async () => {
  if (!panelCode.value || invalidPanel.value) return
  try {
    cfgCache.value = null
    await loadCrg()
  } catch { /* 配置重拉失败保持现状 */ }
})

/**
 * 可选的面板码 prop(2026-10-25)。
 *
 * 默认面板码取自 `route.params.panelCode`(标准地址 /panelx/list/:panelCode);
 * 但有些入口只用**静态地址**指向某一个固定面板(如「供应商采购打印」/scm/supplierPrint),
 * 路由里没有 :panelCode 参数,params 为空 ⇒ 组件会判"面板编号无效"直接 return,
 * 既不取配置也不取数(2026-10-25 实测:界面只剩一颗查询按钮、单数据为 0)。
 * 故允许由路由 `props` 直接指定面板码;不传时行为与原来完全一致。
 */
// eslint-disable-next-line vue/require-prop-types
const routeProps = defineProps({ panelCode: { type: String, default: '' }, selfInspection: Boolean })
const { panelCode, operationName } = usePanelTabIdentity(route, routeProps, tabs)
const invalidPanel = computed(() => !panelCode.value || panelCode.value === 'undefined')

// 立项申请表/项目实施计划/项目进度查询/数据记录表(功能性滤效+其余7张)+实验室使用记录表4张:文件类文书式特例面板
/** 使用「出货检验纸面」(QcProcInspSheet / 图2 表样)的面板(2026-11-12 起两张单共用):
 *  出货检验单功能 QC_PROC_INSP + 出货检验表观 QC_ASM_INSP(原组装成品检验单)。
 *  纸面标题:功能单印「出货检验功能记录表」、表观单印「出货检验表观」(用户口径「还是叫出货检验表观」);
 *  表单编号:两张都印 YJ-QR-154(用户口径「沿用原来的表单编号即可」)。
 *  「录入对应结果」落库列:功能单=实测数值;表观单=检验结果(原组装成品检验的历史数据都在这列,
 *  不切换的话老单在新纸面上会看起来"全空")。 */
const PROC_INSP_SHEET_PANELS = ['QC_PROC_INSP', 'QC_ASM_INSP']
const procInspSheetTitle = computed(() => (String(panelCode.value) === 'QC_ASM_INSP' ? '出货检验表观' : '出货检验功能记录表'))
const procInspResultTextField = computed(() => (String(panelCode.value) === 'QC_ASM_INSP' ? '检验结果' : '实测数值'))
const RECORD_SHEET_PANELS = Object.keys(recordSheetConfigs)
const isApprovalDoc = computed(() => ['RD_APPROVAL', 'RD_PLAN', 'RD_PROGRESS', 'RD_PROD_DOCLIST', 'RD_FILTER_EFF', 'QC_CATALOG', 'QC_INSP_REC',
  // 检验数据记录（自制）QC_SELF_INSP_REC（2026-12-04 自制物料检验链路）：
  //   与来料记录**共用同一份纸面**（QcInspRecSheet，:variant="self"），必须同属文书式面板，
  //   否则会掉进「表头字段平铺 + 明细表格」的数据页分支 —— 纸面根本不会渲染（见模板 175 行那段）。
  'QC_SELF_INSP_REC',
  // 待检验目录（自制）(2026-12-05):单据式纸张控制列表(QcCatalogSheet)。列进来才会走
  // 「纸张 + 右侧竖排按钮」分支,否则会掉进「表头字段平铺 + 明细表格」的数据页。
  'QC_SELF_CATALOG',
  // 制程检验单(2026-10-12):用户口径「参考检验数据记录的做法」—— 作为文书式面板,
  // 整页纸张居中 + 功能按钮右侧竖排,由 QcProcInspSheet 以报表形态接管
  'QC_PROC_INSP', 'QC_FIRST_INSP',
  // 出货检验表观(原组装成品检验单 QC_ASM_INSP,2026-11-12 用户口径「将出货检验表观的格式也修改为这种格式」):
  // 与出货检验单功能共用 QcProcInspSheet 同一套纸面(图2);数据侧只多两列
  // (qc_asm_insp_detail.内部批次 / head 内部批次清单·表单审核人,见 migrate-qc-asm-insp-batch-table-20261112.sql)。
  'QC_ASM_INSP',
  // 出厂检验报告(2026-11-01 用户口径):「和首件检验单相同的形式」——
  // 改为纸张式受控表单(QcOqcSheet,c-95-12 / YJ-QR-05/A1),不再是表头+17 列明细的数据页。
  'QC_OQC_REPORT',
  // 巡线检验·成型车间巡线记录表(QC_LINE_PATROL,2026-11-14 用户口径「照第二张图纸面样式,先可填即可」):
  // 纸张式记录表(QcLinePatrolSheet:标题/日期/审核人 + 12 列表头 + 每块 2 子行),
  // 不列进来会退回「表头字段平铺 + 明细表格」的数据页,与用户给的纸样不符。
  // 审批流:2026-11-20 用户第 5 条「为当前页面增加一级审批流程」⇒ 单级审批
  // (提交审批 → 审批通过 → 已审核 → 弃审 → 草稿),故**进** hasApprovalBtns(见下方名单);
  // 后端同批登记 ButtonService.SINGLE_LEVEL_INSP_PANELS(编制格 = 巡线人员)。
  // 契约唯一真源 docs/design/成型车间巡线记录表-首版.md。
  'QC_LINE_PATROL',
  // 样品二级目录两张单（2026-11-06）：各自有 DocSheet 版式（sampleExt/NdSheetCfg），
  // 不列进来会退回「表头字段平铺」的数据页，与《新系统-样品流程和相关表格式.xlsx》的表格版式不符。
  'RD_SAMPLE_EXT', 'RD_SAMPLE_ND',
  // 检验委托单(INSP_COMMISSION,2026-11-15 用户口径「检验委托单为主要实际单据,需要这个单据完成形式
  // 实现为图片中的」):纸面由 InspCommissionSheet 接管(委托检验合同 YJ-QP-701-1-01 (00)),
  // 「检验类别」从送样登记表的检测目录勾选带入。不列进来会退回「表头字段平铺 + 明细表格」的数据页。
  // 契约唯一真源 docs/design/检验委托单-首版.md。
  'INSP_COMMISSION',
  ...RECORD_SHEET_PANELS, ...Object.keys(qcSheetCfgs)].includes(String(panelCode.value)))
const isRecordSheetPanel = computed(() => RECORD_SHEET_PANELS.includes(String(panelCode.value)))
const summaryPath = computed(() => recordSheetConfigs[panelCode.value]?.summaryPath)
/**
 * 产品文件列表(RD_PROD_DOCLIST)= **单单据 + 矩阵**面板:库里只有 1 张单据(PDL-0001),
 * 真正的内容是表格里的**产品行**(产品编号 × 4 个文件 × 状态)。
 * ⇒ 侧栏的「查询产品 / 模糊搜索 / 产品预览」三处在这面板一律改为**筛矩阵行**
 *   (2026-09-30 用户口径:原先对那 1 张单据做文档查询,用户看到的就是"搜索不可用")。
 */
const isProdDocMatrix = computed(() => String(panelCode.value) === 'RD_PROD_DOCLIST')
// 来料检验要求(品质资料 7 表):档案式特例面板——工具栏/单据卡片/明细表格/页脚全隐,QcInspReqSheet 整体接管
const isQcInspReq = computed(() => isQcInspReqPanel(panelCode.value))

/** 产品变更申请单:当前账号可填的纸面部门行(后端按 yj_user.dept_id → yj_change_dept 算,metadata 下发)。
 *  仅 RD_CHANGE 有该键;其它面板拿到空数组也无害(没有 lockKey 的表根本不看它)。 */
const changeDeptRows = computed(() => cfgCache.value?.metadata?.changeDepts || [])

/**
 * 已生效/已归档时的「会签人填本部门行」模式(2026-11-11 用户口径 B)。
 *
 * <p>用户原话：「后续归档之后，会签人可以根据自己的所属部门在对应的部门的行框里面进行填写，
 * 保存之后该单据可见内容，打印出来也是有数据的」；并确认会签流程**保留**(审批前先会签)。</p>
 *
 * <p>所以这不是"把归档打开"：只放行**部门评审意见**那一张按部门锁行的表，
 * 且只有本人部门那一行、只有 lockCols(变更后内容/备注)两列可编；
 * 服务端 ButtonService.allowChangeDeptFill 另有同口径判定 + 只写明细不写表头。</p>
 */
const changeDeptFillOpen = computed(() => String(panelCode.value) === 'RD_CHANGE'
  && ['已生效', '已归档'].includes(String(current.value?.['单据状态'] || ''))
  && user?.isAdmin !== true
  && (changeDeptRows.value || []).length > 0)

/**
 * 会签中「会签人填本部门那一行」模式(2026-11-24 用户口径)。
 *
 * <p>用户原话：「现在会签人只能点会签通过，但是不能填对应的部门评审意见」。
 * 与服务端 ButtonService.allowChangeSignoffFill 同口径：面板 + 会签中 + 本单待签会签人 +
 * 有部门映射。管理员不豁免（admin 若也是会签人，同样只填自己部门那一行；
 * 终审走「批准通过」，不靠这个口子）。</p>
 */
const changeSignoffFillOpen = computed(() => canFillOwnDeptRow({
  panelCode: panelCode.value,
  status: current.value?.['单据状态'],
  head: cur.value,
  account: user.account || user.userName,
  deptRows: changeDeptRows.value,
}))

/** 两种「只填本部门行」窄口子（会签中 / 已生效后）合成一个纸面行编辑开关 */
const changeRowEditOpen = computed(() => changeDeptFillOpen.value || changeSignoffFillOpen.value)

// ── 产品变更申请单:会签按钮组的身份判据(2026-09-21)──
// 会签人 = 头字段「会签人」里的账号(顿号/逗号分隔);发起人 = 纸面「申请人」= 当前用户姓名。
// 两者只决定**按钮显不显示**:服务端 ButtonService.requireSigner / requireChangeInitiator 才是门禁。
const isChangePanel = computed(() => String(panelCode.value) === 'RD_CHANGE')
const changeSigners = computed(() => splitChangeSigners(cur.value?.['会签人']))
const iAmChangeSigner = computed(() => isChangeSigner(cur.value, user.account || user.userName))
const isChangeInitiator = computed(() => user.isAdmin === true
  || (!!user.realName && String(cur.value?.['申请人'] ?? '') === String(user.realName)))
/** 会签全过后的「待批准」最终节点（只有 RD_CHANGE 有这个词，且只有 admin 能批/驳） */
const changeFinalStage = computed(() => isChangeFinalStageOf(panelCode.value, current.value?.['单据状态']))
const docSheetConfig = computed(() => {
  if (panelCode.value === 'RD_SAMPLE_ND') return sampleNdSheetCfg
  if (panelCode.value === 'RD_SAMPLE_EXT') return sampleExtSheetCfg
  return qcSheetCfgs[panelCode.value] || (panelCode.value === 'RD_PLAN' ? planSheetCfg : approvalSheetCfg)
})

const query = reactive({ keyword: '', pageNo: 1, pageSize: 20 })
const condition = reactive({})
const list = ref([])
const total = ref(0)
const loading = ref(false)
const current = ref(null)
const queryFields = ref([])
const gridTabs = ref([])
const groups = ref([])
const panelName = ref('')
const cfgCache = ref(null)
const queryRefVisible = ref(false)
const queryRefField = ref(null)
const queryRefContext = ref('page')
const queryDialogVisible = ref(false)
const queryDraft = reactive({})
const headerRefVisible = ref(false)
const headerRefField = ref(null)
const detailRefVisible = ref(false)
const detailRefPick = ref(null)
const detailRefSaving = ref(false)
const inlineSaving = ref(false)
// ---- 列头点击筛选(所有表格) ----
const colFilterText = reactive({})   // { [colProp]: 'filter text' }
const filterColProp = ref(null)      // 当前打开筛选输入的列 prop

function toggleColFilter(prop) {
  if (filterColProp.value === prop) {
    filterColProp.value = null
  } else {
    filterColProp.value = prop
    if (colFilterText[prop] === undefined) colFilterText[prop] = ''
  }
}

function clearColFilter(prop) {
  colFilterText[prop] = ''
  filterColProp.value = null
}

function hasColFilter(prop) {
  return !!(colFilterText[prop] && String(colFilterText[prop]).trim())
}

/** 对行数组应用列筛选 */
function applyColFilters(rows, cols) {
  let out = rows
  for (const c of cols) {
    const kw = colFilterText[c.prop]
    if (kw && String(kw).trim()) {
      const k = String(kw).toLowerCase()
      out = out.filter((row) => String(row[c.prop] ?? '').toLowerCase().includes(k))
    }
  }
  return out
}

// ---- 高级筛选(查询弹窗):字段 + 匹配运算符 + 值,前端过滤主表/明细行 ----
const ADV_OPS = [
  { value: 'contains', label: '包含' },
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'gt', label: '大于' },
  { value: 'lt', label: '小于' },
  { value: 'ge', label: '大于等于' },
  { value: 'le', label: '小于等于' },
  { value: 'empty', label: '为空' },
  { value: 'notEmpty', label: '不为空' },
]
const advFilters = ref([])
// 日期范围(2026-09-24 用户要求,对齐旧系统列表查询区):起/止 → 自动展开为 日期字段 ge/le 两条高级筛选,
// 随查询一起服务端过滤(单据/报表/档案面板皆可);不入 advFilters 可见行,避免出现"凭空多出的条件行"。
const dateFrom = ref('')
const dateTo = ref('')
/** 面板主日期字段:优先「单据日期」,否则取首个日期型查询字段 */
const dateFieldLabel = computed(() => {
  const qs = queryFields.value || []
  const byName = qs.find((f) => ['单据日期', '日期'].includes(headerFieldKey(f)))
  if (byName) return headerFieldKey(byName)
  const anyDate = qs.find((f) => String(f.dataType || f.type || '').includes('日期'))
  return anyDate ? headerFieldKey(anyDate) : ''
})
const dateAdvFilters = computed(() => {
  const lf = dateFieldLabel.value
  const out = []
  if (lf && dateFrom.value) out.push({ field: lf, op: 'ge', value: dateFrom.value })
  if (lf && dateTo.value) out.push({ field: lf, op: 'le', value: dateTo.value })
  return out
})
/** 生效条件 = 高级筛选行 + 日期范围展开行 */
const effectiveAdvFilters = computed(() => [...advFilters.value, ...dateAdvFilters.value])
function clearDateRange() { dateFrom.value = ''; dateTo.value = '' }

/** 可筛选字段:表头 + 查询字段 + 明细各页签字段(中文键去重,选项显示译名)。 */
const advFilterFields = computed(() => {
  const seen = new Set()
  const out = []
  const push = (label) => { if (label && !seen.has(label)) { seen.add(label); out.push(label) } }
  queryFields.value.forEach((f) => push(headerFieldKey(f)))
  headerEditFields.value.forEach((f) => push(headerFieldKey(f)))
  ;(cfgCache.value?.detail?.tabs || []).forEach((t) => (t.fields || []).forEach((f) => push(f.dataName)))
  return out
})

function addAdvFilter() {
  advFilters.value.push({ field: advFilterFields.value[0] || '', op: 'contains', value: '' })
}

function removeAdvFilter(i) {
  advFilters.value.splice(i, 1)
}

/** 单条条件匹配:数值可比较时按数值(忽略千分位),否则按字符串;包含不区分大小写。 */
function advMatch(row, f) {
  const str = row[f.field] === undefined || row[f.field] === null ? '' : String(row[f.field]).trim()
  const val = String(f.value ?? '').trim()
  if (f.op === 'empty') return str === ''
  if (f.op === 'notEmpty') return str !== ''
  if (!val) return true
  if (f.op === 'contains') return str.toLowerCase().includes(val.toLowerCase())
  if (f.op === 'eq') return str === val
  if (f.op === 'ne') return str !== val
  const a = parseFloat(str.replace(/,/g, ''))
  const b = parseFloat(val.replace(/,/g, ''))
  const [x, y] = Number.isFinite(a) && Number.isFinite(b) ? [a, b] : [str, val]
  if (f.op === 'gt') return x > y
  if (f.op === 'lt') return x < y
  if (f.op === 'ge') return x >= y
  if (f.op === 'le') return x <= y
  return true
}

/** 应用全部有效高级筛选条件(AND 组合);空条件(未填值)不参与过滤。 */
function applyAdvFilters(rows) {
  const active = effectiveAdvFilters.value.filter((f) => f.field && (f.op === 'empty' || f.op === 'notEmpty' || String(f.value ?? '').trim() !== ''))
  if (!active.length) return rows
  return rows.filter((row) => active.every((f) => advMatch(row, f)))
}

// ---- 表格列自定义(排序/栏名/显隐) ----
const colPrefVisible = ref(false)
// 字段管理(动态字段/备用列池):入口按该面板「自定义字段」权限显隐,
// 服务端 requireFieldConfig(该面板 field 词)把守写操作
const fieldMgrVisible = ref(false)
// 检验项目/检验方案(2026-10-09 合并口径):三类工序检验单工具栏「更多」组的**唯一**入口
// (服务端把守 QC_ASM_INSP 可见性);弹窗两用:勾选「带入明细」+ 就地维护标准本身。
const qcInspPlanVisible = ref(false)
/**
 * 弹窗里给出「出货检验计划」这个只读来源的面板(2026-10-17 组装成品检验单;2026-10-18 加制程检验单)。
 * 其余面板只给「检验标准库」——**必须在这里收口**:全系统共用一个 PanelxList 实例(keep-alive),
 * 少了这层门禁就会把上一个面板取到的计划行串到别的检验单弹窗里(见 QcInspPlanDialog.shipMode)。
 */
const SHIP_PLAN_SOURCE_PANELS = ['QC_ASM_INSP', 'QC_PROC_INSP']
// 选生产工单(2026-10-15 制程检验单 / 2026-10-16 首件检验单)—— 列生产工单行(plang:工单号+工单行号
// 唯一确定),选中即生成一张草稿(服务端各自幂等 + 按本面板可见性把守)。mode 决定建哪种单、走哪套接口。
const woPickerVisible = ref(false)
const woPickerMode = ref('proc')          // 'proc' = 制程检验单 / 'first' = 首件检验单
const colPrefSaving = ref(false)
const colPrefRows = ref([])
/**
 * 字段视图作用域(2026-11-13,两层:系统整体 → 角色):
 *   system = 原「表格调整 / 表头调整」——写 yj_field,**功能一字未改**(用户要求保留);
 *   role   = 本角色只调「显示 / 隐藏」,写 yj_field_view,同一角色所有账号生效。
 * 默认跟随「界面设置 → 字段视图」(localStorage mes_field_scope,缺省 role)。
 */
const colPrefScope = ref(scopeDefault())
const headPrefScope = ref(scopeDefault())
const fieldScopeRoleName = ref('')
const fieldScopeRoleCode = ref('')
const fieldScopePanelCount = ref(0)
/** 「套用到其他角色」只给管理员(后端同样按 is_admin 拦) */
const fieldScopeIsAdmin = ref(false)
const colPrefResetting = ref(false)
const headPrefResetting = ref(false)
// 角色模板 · 套用到其他角色(一次只服务一个对话框,place 记录是表头还是明细)
const applyRoleVisible = ref(false)
const applyRolePlace = ref('detail')
const applyRoleTarget = ref('')
const applyRoleOptions = ref([])
const applyRoleSaving = ref(false)
const fieldScopeRoleLabel = computed(() =>
  fieldScopeRoleName.value ? `${tt('本角色')}（${fieldScopeRoleName.value}）` : tt('本角色'))

/** 界面设置里的默认作用域(与 business/engine.js 读同一个键) */
function scopeDefault() {
  return localStorage.getItem('mes_field_scope') === 'system' ? 'system' : 'role'
}

/**
 * 拉本角色在该面板的表头/明细逐行显隐与序号。
 * 返回 {header, detail, roleCode, roleName, panelCount, isAdmin};无角色(或接口失败)返回 null。
 */
async function fetchRoleFieldRows() {
  try {
    const v = await engine.getFieldView(panelCode.value)
    fieldScopeRoleName.value = v.roleName || ''
    fieldScopeRoleCode.value = v.roleCode || ''
    fieldScopePanelCount.value = Number(v.panelCount || 0)
    fieldScopeIsAdmin.value = !!v.isAdmin
    if (!v.roleCode) return null
    return v
  } catch (e) {
    return null
  }
}

// ── 批量转ERP ──
const batchErpVisible = ref(false)
const batchErpList = ref([])
const batchErpSel = ref([])
const batchErpLoading = ref(false)
/** 查询可转单据进行中(防双击弹出两个弹窗 / 重复查询) */
const batchErpQuerying = ref(false)

/**
 * 转ERP 推送中(2026-11-12 客户报障「转ERP 反应好慢,有时点了两下就生成两个入库单,有重复入库的风险」)。
 *
 * 转ERP 要连金蝶取 token 再保存单据,慢的时候十几秒;按钮原来**点一下不灰**,
 * 用户看没反应就再点一次 ⇒ 两个请求几乎同时进服务端、都读到「是否已转ERP=否」⇒ 金蝶落两张入库单。
 * 这里挡住前端这一侧(推送期间按钮置灰 + 再点只弹提示),服务端 KingdeePushService.pushDocument
 * 另有**单号级互斥**兜住"两个标签页/两台电脑/超时后再点"这些前端管不到的情况。
 */
const erpPushing = ref(false)

async function openBatchErp() {
  if (batchErpQuerying.value) return
  batchErpQuerying.value = true
  try {
    const res = await engine.callButton({ panelCode: panelCode.value, buttonName: '查询可转ERP', formData: {}, buttonParam: {} })
    batchErpList.value = (res?.list || []).map((r) => ({ ...r, result: '' }))
    batchErpSel.value = []
    batchErpVisible.value = true
    if (!batchErpList.value.length) ElMessage.info('暂无已审核且未转ERP的单据')
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('查询失败'))
  } finally {
    batchErpQuerying.value = false
  }
}

async function doBatchErp() {
  if (!batchErpSel.value.length) return
  // 防重复开始:上一批没跑完时再点会**并行再推一遍**同样的单据(同样的重复入库风险)
  if (batchErpLoading.value) return ElMessage.warning(tt(ERP_BATCH_BUSY_KEY))
  batchErpLoading.value = true
  let ok = 0, skip = 0, fail = 0
  for (const row of batchErpSel.value) {
    try {
      const res = await engine.callButton({ panelCode: panelCode.value, buttonName: '转ERP', formData: { 编号: row.单据编号, 单据编号: row.单据编号 }, buttonParam: {}, timeoutMs: ERP_CALL_TIMEOUT_MS })
      // 已转判定统一走 erpOutcome(2026-11-09):弹窗列表是"查询可转ERP"的快照,
      // 用户在别处已转/或同一单被选了两次时,这里必须是「已转·跳过」而不是「成功」。
      const o = erpOutcome(res)
      if (o.already) { row.result = 'skip'; row.erpBillNo = o.erpNo; skip++ }
      else { row.result = 'ok'; row.erpBillNo = o.erpNo; ok++ }
    } catch { row.result = 'fail'; fail++ }
  }
  batchErpLoading.value = false
  // 有"已转跳过"时降级成 warning:别让整批报成功把"这几张其实没转"盖过去(同单张口径)
  ElMessage[skip ? 'warning' : 'success'](
    tt('批量转ERP完成：成功{ok}，已转跳过{skip}，失败{fail}')
      .replace('{ok}', String(ok)).replace('{skip}', String(skip)).replace('{fail}', String(fail))
  )
  await load()
}

// ── 销售出库单 → 生成出厂检验报告(2026-11-01)──
// 用户口径(原话):「同时当前实现方式不改变,让当前勾选对应的销售出库单时候能转跳到当前这个
// 出厂检验报告来进行操作这种实现我感觉会好一点。」
// 即:后端 2026-10-30 的「一份报告=一个产品」生成逻辑保留不动,这里只补前端入口 ——
//   销售出库单工具栏「生成出厂检验报告」→ /api/oqc/preview 拉本单明细 →
//   弹窗勾选(默认勾标准行数>0 的行) → /api/oqc/generate 建报告草稿 →
//   跳到 QC_OQC_REPORT 并打开第一张(同一个产品多行=多张,只开第一张)。
const oqcPickVisible = ref(false)
const oqcPickNo = ref('')          // 当前销售出库单号(预览/生成都按它取行)
const oqcRows = ref([])            // /api/oqc/preview 的 data.明细
const oqcSel = ref([])             // 勾选行(>0 才允许生成)
const oqcGenerating = ref(false)
const oqcTableRef = ref(null)
/** 标准行数=0 的行数(= 出货检验计划表里还没录这个产品,建出来会是空报告) */
const oqcNoPlanCount = computed(() => (oqcRows.value || []).filter((r) => !(Number(r.标准行数) > 0)).length)
/** 批次不可用的行数(出库批号为 PC0000/空 ⇒ 后端按该产品最近一张已审核成品检验单带入) */
const oqcBadBatchCount = computed(() => (oqcRows.value || []).filter((r) => String(r.批次可用 || '').startsWith('否')).length)

/**
 * 后端 OQC 专用接口的调用壳子(2026-11-01)。
 *
 * <p>服务端的业务失败是「HTTP 200 + body code != 200」(见 GlobalExceptionHandler 口径),
 * 直接 `request.post` 不会抛错,必须自己判 body.code —— 否则用户点了没反应、也无提示。</p>
 */
async function postOqc(url, payload) {
  const body = await request.post(url, payload)
  if (body && typeof body === 'object' && body.code != null && body.code !== 200) {
    throw new Error(body.message || '')
  }
  return body?.data || {}
}

/**
 * 「生成出厂检验报告」入口:拉预览 → 开勾选弹窗(2026-11-01)。
 *
 * <p>前置只有一条:当前必须选中一张销售出库单(取其「单据编号」)。后端 generate 不校验单据状态
 * (出库单草稿/已审核都能建报告),故这里也不按状态拦。</p>
 */
async function openOqcPicker() {
  const no = String(cur.value?.['单据编号'] || cur.value?.['编号'] || '').trim()
  if (!no) return ElMessage.warning(tt('请先选择销售出库单'))
  try {
    const data = await postOqc('/oqc/preview', { 出库单号: no })
    const rows = Array.isArray(data.明细) ? data.明细 : []
    if (!rows.length) return ElMessage.warning(tt('该出库单没有可生成报告的明细行'))
    // 一行都没有检验计划时,后端也会建出空报告 ⇒ 直接挡在入口,不让用户白点一次(与弹窗内
    // 「标准行数=0 置灰不可勾」同一口径)
    if (!rows.some((r) => Number(r.标准行数) > 0)) {
      return ElMessage.warning(tt('该出库单没有可生成报告的明细行'))
    }
    oqcPickNo.value = no
    oqcRows.value = rows
    oqcSel.value = []
    oqcPickVisible.value = true
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('读取销售出库单明细失败'))
  }
}

/** 弹窗打开动画结束后打默认勾:标准行数>0 的行(可直接确认) */
function applyOqcDefaultSelection() {
  const t = oqcTableRef.value
  if (!t) return
  t.clearSelection()
  for (const r of oqcRows.value) {
    if (Number(r.标准行数) > 0) t.toggleRowSelection(r, true)
  }
}

/**
 * 确认生成:POST /api/oqc/generate → 提示单号 → 跳 QC_OQC_REPORT 打开第一张(2026-11-01)。
 *
 * <p>跳转口径同既有 gotoPanel 分支(`tabs.close` → `router.push` → `tabs.open`);带 `?docNo=`
 * 定位第一张新单,由 PanelxList 的 applyDocNoQuery / panelCode watcher 消费(跨面板复用同一组件)。</p>
 */
async function doOqcGenerate() {
  if (oqcGenerating.value) return
  const ids = (oqcSel.value || []).map((r) => r.id).filter((v) => v != null)
  if (!ids.length) return ElMessage.warning(tt('请先勾选要生成报告的明细行'))
  oqcGenerating.value = true
  try {
    const data = await postOqc('/oqc/generate', { 出库单号: oqcPickNo.value, 明细id: ids })
    const nos = (Array.isArray(data.单据编号) ? data.单据编号 : []).filter(Boolean).map(String)
    if (!nos.length) return ElMessage.warning(tt('该出库单没有可生成报告的明细行'))
    oqcPickVisible.value = false
    if (nos.length > 1) {
      ElMessage.success(tt('已生成 {n} 张出厂检验报告（一份报告=一个产品）：{nos}，正在打开第一张')
        .replace('{n}', nos.length).replace('{nos}', nos.join('、')))
    } else {
      ElMessage.success(tt('已生成出厂检验报告：{no}').replace('{no}', nos[0]))
    }
    const targetPath = '/panelx/list/QC_OQC_REPORT'
    tabs.close(ownPath.value)                                  // 源面板页签被目标面板替换(同 gotoPanel 分支)
    router.push({ path: targetPath, query: { docNo: nos[0] } })
    tabs.open({ path: targetPath, title: tt('出厂检验报告') })
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('生成出厂检验报告失败'))
  } finally {
    oqcGenerating.value = false
  }
}

const colDragIdx = ref(-1)

/** 系统整体作用域的行(与原 openColPrefs 逐字同源:明细页签字段 + 可见列 + 栏名) */
function systemColPrefRows() {
  const gridTab = gridTabs.value?.[0]
  const aliases = gridTab?.columnAliases || {}
  const allFields = cfgCache.value?.detail?.tabs?.[0]?.fields || []
  const visibleCols = new Set(gridTab?.columns || [])
  return allFields.map((f) => {
    const label = f.dataName || f.name || f.code
    return { label, alias: aliases[label] || f.displayName || '', visible: visibleCols.has(label) }
  })
}

/** 本角色作用域的行:后端按数据键(label)给出 shown/seq/baseShown/overridden/required */
async function loadColPrefRowsByScope() {
  if (colPrefScope.value !== 'role') {
    colPrefRows.value = systemColPrefRows()
    return true
  }
  const v = await fetchRoleFieldRows()
  if (!v) return false
  // 与系统整体对话框显示同一批行、同一顺序(分页签面板只显示当前页签那批)
  const allowed = new Set(systemColPrefRows().map((r) => r.label))
  colPrefRows.value = (v.detail || [])
    .filter((r) => allowed.has(r.label))
    .map((r) => ({
      label: r.label, alias: '', visible: !!r.shown, seq: r.seq,
      required: !!r.required, overridden: !!r.overridden,
    }))
  return true
}

/**
 * 角色作用域的行序:勾选的按顺序编 1..n,没勾的挪到末尾且没有序号
 * —— 正是用户口径「只有勾选的字段才有序号」。
 */
function normalizeRoleRows(rows) {
  const vis = rows.filter((r) => r.visible)
  const hid = rows.filter((r) => !r.visible)
  vis.forEach((r, i) => { r.seq = i + 1 })
  hid.forEach((r) => { r.seq = null })
  return [...vis, ...hid]
}

/** 表头与明细共用:按「序号」把某一行挪到第 n 位 */
function moveRowToSeq(rows, label, n) {
  const vis = rows.filter((r) => r.visible)
  const idx = vis.findIndex((r) => r.label === label)
  if (idx < 0) return rows
  const item = vis.splice(idx, 1)[0]
  const at = Math.max(0, Math.min(vis.length, (Number(n) || 1) - 1))
  vis.splice(at, 0, item)
  return [...vis, ...rows.filter((r) => !r.visible)]
}

/** 角色模板 · 从系统整体一键复制:把整体的显隐与顺序落成本角色的显式视图 */
async function copyRoleFromSystem(place) {
  try {
    await ElMessageBox.confirm(
      tt('将用「系统整体」当前的字段显隐与顺序覆盖本角色在这个面板的设置，继续？'),
      tt('从系统整体复制'), { type: 'warning' },
    )
  } catch (e) {
    return   // 用户取消
  }
  try {
    const res = await engine.copyRoleFieldViewFromSystem({ panelCode: panelCode.value })
    ElMessage.success(tt('已从系统整体复制（{n} 个字段）').replace('{n}', res?.saved ?? 0))
    await (place === 'header' ? loadHeadPrefRowsByScope() : loadColPrefRowsByScope())
    cfgCache.value = null
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('复制失败'))
  }
}

/** 角色模板 · 套用到其他角色(仅管理员;非管理员按钮不显示,后端也会拦) */
async function openApplyRole(place) {
  applyRolePlace.value = place
  applyRoleTarget.value = ''
  try {
    const list = await engine.fieldViewRoles(panelCode.value)
    applyRoleOptions.value = (list || []).filter((r) => r.code !== fieldScopeRoleCode.value)
    applyRoleVisible.value = true
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('读取角色清单失败'))
  }
}

async function doApplyRole() {
  if (!applyRoleTarget.value) return
  applyRoleSaving.value = true
  try {
    await engine.copyRoleFieldViewToRole({ panelCode: panelCode.value, roleCode: applyRoleTarget.value })
    ElMessage.success(tt('已套用到所选角色'))
    applyRoleVisible.value = false
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('套用失败'))
  } finally {
    applyRoleSaving.value = false
  }
}

async function openColPrefs() {
  colPrefScope.value = scopeDefault()
  if (!(await loadColPrefRowsByScope())) {
    // 当前账号没有角色(或接口失败)⇒ 落回系统整体,不让用户看到一张空表
    colPrefScope.value = 'system'
    colPrefRows.value = systemColPrefRows()
    ElMessage.warning(tt('当前账号未分配角色或本角色视图不可用，已切到「系统整体」。'))
  }
  colPrefVisible.value = true
}

/** 对话框里切作用域:重算行(系统整体保留顺序/栏名,本角色只有显隐) */
async function onColPrefScopeChange() {
  if (!(await loadColPrefRowsByScope())) {
    colPrefScope.value = 'system'
    colPrefRows.value = systemColPrefRows()
    ElMessage.warning(tt('当前账号未分配角色或本角色视图不可用，已切到「系统整体」。'))
  }
}

/** 表头调整的同款入口 */
async function onHeadPrefScopeChange() {
  if (!(await loadHeadPrefRowsByScope())) {
    headPrefScope.value = 'system'
    headPrefRows.value = systemHeadPrefRows()
    ElMessage.warning(tt('当前账号未分配角色或本角色视图不可用，已切到「系统整体」。'))
  }
}

function moveCol(idx, dir) {
  const rows = colPrefRows.value
  const target = idx + dir
  if (target < 0 || target >= rows.length) return
  const tmp = rows[idx]
  rows[idx] = rows[target]
  rows[target] = tmp
  if (colPrefScope.value === 'role') colPrefRows.value = normalizeRoleRows(rows)
}

function onColDrop(idx) {
  const from = colDragIdx.value
  if (from < 0 || from === idx) return
  const rows = colPrefRows.value
  const item = rows.splice(from, 1)[0]
  rows.splice(idx, 0, item)
  colDragIdx.value = -1
  if (colPrefScope.value === 'role') colPrefRows.value = normalizeRoleRows(rows)
}

/** 勾选/取消勾选:角色作用域下没勾的字段没有序号、自动挪到底部 */
function onColToggle() {
  if (colPrefScope.value === 'role') colPrefRows.value = normalizeRoleRows(colPrefRows.value)
}

/** 直接输入序号:把该行挪到第 n 位 */
function onColSeqInput(label, n) {
  colPrefRows.value = moveRowToSeq(normalizeRoleRows(colPrefRows.value), label, n)
}

async function saveColPrefs() {
  colPrefSaving.value = true
  try {
    if (colPrefScope.value === 'role') {
      // 本角色:显隐 + 角色内序号(只有勾选的字段有号);没提交的字段 = 跟随系统整体
      const rows = normalizeRoleRows(colPrefRows.value)
      const res = await engine.saveRoleFieldView({
        panelCode: panelCode.value,
        place: 'detail',
        columns: rows.map((r) => ({ label: r.label, visible: !!r.visible, seq: r.visible ? r.seq : null })),
      })
      ElMessage.success(tt('本角色字段视图已保存'))
      if (res?.skippedRequired?.length) {
        ElMessage.warning(tt('必填字段不可隐藏，已跳过：') + res.skippedRequired.join('、'))
      }
    } else {
      await engine.saveColumnPrefs({
        panelCode: panelCode.value,
        columns: colPrefRows.value.map((r) => ({ label: r.label, alias: r.alias || '', visible: !!r.visible })),
      })
      ElMessage.success('表格调整已保存')
    }
    colPrefVisible.value = false
    cfgCache.value = null
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || '保存失败')
  } finally {
    colPrefSaving.value = false
  }
}

async function resetColPrefs() {
  if (colPrefScope.value === 'role') {
    // 本角色:清掉本面板的覆盖 = 回到系统整体
    try {
      await ElMessageBox.confirm(
        tt('将清除本角色在该面板的全部字段显示/隐藏设置，恢复为系统整体？'),
        tt('恢复继承'), { type: 'warning' },
      )
    } catch (e) {
      return   // 用户取消
    }
    colPrefResetting.value = true
    try {
      await engine.resetRoleFieldView({ panelCode: panelCode.value })
      ElMessage.success(tt('已恢复继承（系统整体）'))
      await loadColPrefRowsByScope()
      cfgCache.value = null
      await load()
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || tt('恢复失败'))
    } finally {
      colPrefResetting.value = false
    }
    return
  }
  // 系统整体:沿用原逻辑(改完还要点保存)
  colPrefRows.value.forEach((r) => { r.alias = ''; r.visible = true })
  ElMessage.info('已恢复默认(需保存生效)')
}

// ---- 表头字段自定义(表头调整:排序/栏名/显隐,与表格调整同款交互;显隐 hidden+visible 同开同关) ----
const headPrefVisible = ref(false)
const headPrefSaving = ref(false)
const headPrefRows = ref([])
const headDragIdx = ref(-1)

/** 系统整体作用域的表头行(与原 openHeadPrefs 逐字同源) */
function systemHeadPrefRows() {
  const fields = cfgCache.value?.dataSchema?.fields || []
  return fields.map((f) => ({
    label: f.dataName || f.name || f.code,
    alias: f.displayName || '',
    visible: f.hidden !== true && f.visible !== false,
  }))
}

async function loadHeadPrefRowsByScope() {
  if (headPrefScope.value !== 'role') {
    headPrefRows.value = systemHeadPrefRows()
    return headPrefRows.value.length > 0
  }
  const v = await fetchRoleFieldRows()
  if (!v) return false
  const allowed = new Set(systemHeadPrefRows().map((r) => r.label))
  headPrefRows.value = (v.header || [])
    .filter((r) => allowed.has(r.label))
    .map((r) => ({
      label: r.label, alias: '', visible: !!r.shown, seq: r.seq,
      required: !!r.required, overridden: !!r.overridden,
    }))
  return true
}

async function openHeadPrefs() {
  headPrefScope.value = scopeDefault()
  if (!(await loadHeadPrefRowsByScope())) {
    headPrefScope.value = 'system'
    headPrefRows.value = systemHeadPrefRows()
    if (!headPrefRows.value.length) return ElMessage.warning(tt('该面板没有可调整的表头字段'))
    ElMessage.warning(tt('当前账号未分配角色或本角色视图不可用，已切到「系统整体」。'))
  }
  headPrefVisible.value = true
}

function moveHead(idx, dir) {
  const rows = headPrefRows.value
  const target = idx + dir
  if (target < 0 || target >= rows.length) return
  const tmp = rows[idx]
  rows[idx] = rows[target]
  rows[target] = tmp
  if (headPrefScope.value === 'role') headPrefRows.value = normalizeRoleRows(rows)
}

function onHeadDrop(idx) {
  const from = headDragIdx.value
  if (from < 0 || from === idx) return
  const rows = headPrefRows.value
  const item = rows.splice(from, 1)[0]
  rows.splice(idx, 0, item)
  headDragIdx.value = -1
  if (headPrefScope.value === 'role') headPrefRows.value = normalizeRoleRows(rows)
}

function onHeadToggle() {
  if (headPrefScope.value === 'role') headPrefRows.value = normalizeRoleRows(headPrefRows.value)
}

function onHeadSeqInput(label, n) {
  headPrefRows.value = moveRowToSeq(normalizeRoleRows(headPrefRows.value), label, n)
}

async function saveHeadPrefs() {
  headPrefSaving.value = true
  try {
    if (headPrefScope.value === 'role') {
      const rows = normalizeRoleRows(headPrefRows.value)
      const res = await engine.saveRoleFieldView({
        panelCode: panelCode.value,
        place: 'header',
        columns: rows.map((r) => ({ label: r.label, visible: !!r.visible, seq: r.visible ? r.seq : null })),
      })
      ElMessage.success(tt('本角色字段视图已保存'))
      if (res?.skippedRequired?.length) {
        ElMessage.warning(tt('必填字段不可隐藏，已跳过：') + res.skippedRequired.join('、'))
      }
    } else {
      await engine.saveHeaderPrefs({
        panelCode: panelCode.value,
        columns: headPrefRows.value.map((r) => ({ label: r.label, alias: r.alias || '', visible: !!r.visible })),
      })
      ElMessage.success(tt('表头调整已保存'))
    }
    headPrefVisible.value = false
    cfgCache.value = null
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('保存失败'))
  } finally {
    headPrefSaving.value = false
  }
}

async function resetHeadPrefs() {
  if (headPrefScope.value === 'role') {
    try {
      await ElMessageBox.confirm(
        tt('将清除本角色在该面板的全部字段显示/隐藏设置，恢复为系统整体？'),
        tt('恢复继承'), { type: 'warning' },
      )
    } catch (e) {
      return
    }
    headPrefResetting.value = true
    try {
      await engine.resetRoleFieldView({ panelCode: panelCode.value })
      ElMessage.success(tt('已恢复继承（系统整体）'))
      await loadHeadPrefRowsByScope()
      cfgCache.value = null
      await load()
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || tt('恢复失败'))
    } finally {
      headPrefResetting.value = false
    }
    return
  }
  headPrefRows.value.forEach((r) => { r.alias = ''; r.visible = true })
  ElMessage.info(tt('已恢复默认(需保存生效)'))
}

/**
 * 界面设置里切「字段视图」时,已打开的面板页签要跟着换:
 * 清配置缓存 + 重载(否则要手动刷新才生效)。单实例(keep-alive)监听,卸载时摘掉。
 */
onMounted(() => window.addEventListener('mes:field-scope', onFieldScopeChanged))
onUnmounted(() => window.removeEventListener('mes:field-scope', onFieldScopeChanged))
async function onFieldScopeChanged() {
  cfgCache.value = null
  try {
    await load()
  } catch (e) {
    // 重载失败不弹错:面板下次进入还会再拉一次
  }
}

// ---- 参照字段动态模式(≤20 下拉 / >20 弹窗):缓存计数 + 下拉选项 ----
// 数据量跨越阈值时(增删档案后)由 refreshRefModes 重新判定,模式随之切换。
const refModeMap = reactive({})      // fieldKey -> 'dialog' | 'select'
const refSelectData = reactive({})   // fieldKey -> { options: [], loading: bool }
const REF_DROPDOWN_THRESHOLD = 20

async function checkRefMode(field, fieldKey) {
  if (refModeMap[fieldKey]) return refModeMap[fieldKey]
  refModeMap[fieldKey] = 'dialog' // 默认弹窗,异步判定后可能切下拉
  try {
    const count = await engine.refRowCount(field)
    // 少量数据(≤20)用下拉轻快;大量数据(>20)用弹窗带搜索定位(仅表头/查询区;明细单元格恒弹窗)
    refModeMap[fieldKey] = count > REF_DROPDOWN_THRESHOLD ? 'dialog' : 'select'
    if (refModeMap[fieldKey] === 'select') await loadRefSelectOptions(field, fieldKey, '')
  } catch (e) { /* 保持弹窗 */ }
  return refModeMap[fieldKey]
}

/** 数据变化后重新判定全部参照字段模式(清空缓存计数,按最新数据量切换下拉/弹窗)。 */
async function refreshRefModes() {
  const all = [...(queryFields.value || []), ...(headerFields.value || [])].filter(isReferenceField)
  const validKeys = new Set(all.map((f) => headerFieldKey(f)))
  Object.keys(refModeMap).forEach((k) => { if (!validKeys.has(k)) delete refModeMap[k] })
  await Promise.all(all.map((f) => {
    const key = headerFieldKey(f)
    delete refModeMap[key]
    return checkRefMode(f, key)
  }))
}

// ---- 下拉框字段双模(≤20 下拉 / >20 弹窗):options 内嵌于面板配置,按数量直接判定 ----
const dictModeMap = reactive({}) // fieldKey -> 'dialog' | 'select'

function dictModeOf(field, fieldKey) {
  if (!dictModeMap[fieldKey]) {
    dictModeMap[fieldKey] = fieldOptions(field).length > REF_DROPDOWN_THRESHOLD ? 'dialog' : 'select'
  }
  return dictModeMap[fieldKey]
}

/** 面板切换时清理上个面板的字典模式缓存(同名字段如「业务类型」在不同面板数量可能不同)。 */
function resetDictModes() {
  Object.keys(dictModeMap).forEach((k) => delete dictModeMap[k])
}

// 字典弹窗选择(>20 条):搜索 + 列表点击回填
const dictPickVisible = ref(false)
const dictPickField = ref(null)
const dictPickKeyword = ref('')
const dictPickOptions = computed(() => {
  const field = dictPickField.value
  if (!field) return []
  const kw = dictPickKeyword.value.trim().toLowerCase()
  const opts = fieldOptions(field)
  if (!kw) return opts
  return opts.filter((o) =>
    String(o.label).toLowerCase().includes(kw) || String(o.value).toLowerCase().includes(kw))
})

function openDictPick(field) {
  if (!draftEditable.value || headerFieldLocked(field)) return
  dictPickField.value = field
  dictPickKeyword.value = ''
  dictPickVisible.value = true
}

function onDictPick(option) {
  const field = dictPickField.value
  if (field) {
    cur.value[headerFieldKey(field)] = option.value
    markInlineDirty()
  }
  dictPickVisible.value = false
  dictPickField.value = null
}

function clearDictPick() {
  const field = dictPickField.value
  if (field) {
    cur.value[headerFieldKey(field)] = ''
    markInlineDirty()
  }
  dictPickVisible.value = false
  dictPickField.value = null
}

async function loadRefSelectOptions(field, fieldKey, keyword) {
  if (!refSelectData[fieldKey]) refSelectData[fieldKey] = reactive({ options: [], loading: false })
  refSelectData[fieldKey].loading = true
  try {
    refSelectData[fieldKey].options = await engine.refSelectOptions(field, keyword)
  } catch (e) {
    refSelectData[fieldKey].options = []
  } finally {
    refSelectData[fieldKey].loading = false
  }
}

function isRefSelect(field) {
  return isReferenceField(field) && refModeMap[headerFieldKey(field)] === 'select'
}

// ---- 查询区参照字段「输入即查」(2026-11-13 用户口径,仅报工记录 WO_REPORT_LIST)----
// 真源 = 后端 metadata.queryInputRef(来自 yj_panel.config);不下发 ⇒ 走原来的「只读+放大镜」分支。
// 只影响**内联查询区**里「弹窗模式」的参照字段(refModeMap==='dialog' 或尚未判定):
// ≤20 条的下拉模式仍走 el-select(那一支本来就支持 remote 搜索),弹窗/表头/明细单元格一概不动。
const queryInputRef = computed(() => cfgCache.value?.metadata?.queryInputRef === true)
/** 输入框显示文本(字段 label → 文本):**与 condition 分开维护**。
 *  用户正在打的片段未必已经生效(回车/选中候选才写进 condition),所以文本是本地的;
 *  键不存在 = 没在编辑 ⇒ 回显 condition 里的值(面板切回/查询方案应用/弹窗选完都能对上)。
 *  ⚠ condition 的值可能是**编码数组**(名称片段展开成「这些档案之一」),数组没有对应的文本表示
 *  ⇒ 返回空串,绝不 String(array)(否则框里会出现 "A,B" 甚至 [object Object])。 */
const queryInputText = reactive({})
/** 最近一次联想候选(字段 label → [{value(编码), label(名称), row, picked, text}])。
 *  回车时先在这里找「输入文本 == 某候选编码」的精确命中(用户打的本来就是编码/刚点过候选)。 */
const queryInputOptions = reactive({})
/** 每字段操作序号:回车后的"按片段解析编码集合"是**异步**的(档案搜索可能要一两秒),
 *  解析回来时若用户已经清空/改了别的输入,就只认最后一次操作的结果(否则清掉的框会自己填回去)。 */
const queryInputSeq = reactive({})
function nextQueryInputSeq(key) {
  queryInputSeq[key] = (queryInputSeq[key] || 0) + 1
  return queryInputSeq[key]
}
function queryInputTextOf(key) {
  if (queryInputText[key] !== undefined) return queryInputText[key]
  const cond = condition[key]
  return Array.isArray(cond) ? '' : String(cond ?? '')
}
function setQueryInputText(key, value) {
  queryInputText[key] = String(value ?? '')
}
/** 清掉输入框草稿文本与候选缓存:切面板 / reset() / 应用查询方案后重新按 condition 回显(优先 condition)。
 *  候选缓存必须一起清:上一个面板/上一轮条件的候选不能拿来判定"这个输入是不是编码"。 */
function syncQueryInputText() {
  Object.keys(queryInputText).forEach((k) => delete queryInputText[k])
  Object.keys(queryInputOptions).forEach((k) => delete queryInputOptions[k])
  Object.keys(queryInputSeq).forEach((k) => delete queryInputSeq[k])
}
/** 联想候选:engine.refSelectOptions 返回 [{label(名称), value(编码), row}]。
 *  **空关键字一个请求都不发**:服务端 keyword 是"本面板所有字段 LIKE %kw%",空关键字等于不过滤,
 *  而档案分支不吃 pageSize(几千行 × 上百列),白拉一次就要好几秒(同 RecordSheetPanels 的口径)。
 *  下拉项显示「编码 — 名称」两段(只报名称时重名分不清),写进条件的仍是编码。 */
async function fetchQueryInputSuggestions(field, keyword, cb) {
  const key = field.dataName
  const kw = String(keyword ?? '').trim()
  if (!kw) { cb([]); return }
  let options = []
  try {
    options = await engine.refSelectOptions(field, kw)
  } catch (e) {
    options = [] // 参照取数失败:退化成"手打片段直接回车模糊查",不弹错
  }
  const mapped = options.map((o) => {
    const code = String(o.value ?? '')
    const name = String(o.label ?? '')
    return { value: code, label: name, row: o.row, picked: true, text: name && name !== code ? `${code} — ${name}` : code }
  })
  queryInputOptions[key] = mapped // 回车时的"输入==编码"精确命中就查这份
  cb(mapped)
}
/** 按片段在参照档案里找编码集合(名称片段也能查到):
 *  engine.refSelectOptions(field, 片段) 返回最多 100 条匹配档案(服务端 keyword 模糊搜参照面板),
 *  取出各自的编码 → 去重/trim/上限 200。取不到(或接口报错)返回 [](调用方退化成 `_fuzzy` LIKE)。 */
async function resolveQueryInputCodes(field, keyword) {
  const kw = String(keyword ?? '').trim()
  if (!kw) return []
  try {
    const options = await engine.refSelectOptions(field, kw)
    return normalizeCodeList(options.map((o) => o.value))
  } catch (e) {
    return []
  }
}
/** 候选选中 / 未选候选回车 的统一入口(el-autocomplete 的 select 事件;
 *  select-when-unmatched 让"没有高亮候选时按回车"也走这里,那种 item 只有 value、没有 row):
 *   · 精确选中候选 ⇒ condition[字段] = 编码、摘 `_fuzzy`(后端等值);
 *   · 自由输入回车(2026-11-13 第二轮补强:名称片段也必须查得到)——
 *       ① 已加载候选里有 value 与输入完全相同的 ⇒ 按精确编码处理(同选中候选);
 *       ② 否则拿片段去参照档案里解析编码集合:非空 ⇒ condition[字段] = 编码数组(后端 IN)、摘 `_fuzzy`;
 *       ③ 一条都没解析到 ⇒ 退化:condition[字段] = 输入文本 + `_fuzzy`(后端对编码列 LIKE)。
 *  三种情形都把用户输入原样留在输入框里(queryInputText);数组形态没有文本表示,尤其不能覆盖显示。 */
async function onQueryInputCommit(field, item) {
  const key = field.dataName
  const text = String(item?.value ?? '').trim()
  if (item && item.picked) {
    applyPicked(condition, key, item.value)
    setQueryInputText(key, item.value)
    search()
    return
  }
  if (!text) { // 空输入回车 = 清空这一格
    clearField(condition, key)
    setQueryInputText(key, '')
    search()
    return
  }
  // ① 候选里"输入就是编码"的精确命中
  const exact = (queryInputOptions[key] || []).find((o) => String(o.value) === text)
  if (exact) {
    applyPicked(condition, key, exact.value)
    setQueryInputText(key, text)
    search()
    return
  }
  // ② 名称/编码片段 → 参照档案编码集合(数组 ⇒ 后端 IN)
  const seq = nextQueryInputSeq(key)
  const codes = await resolveQueryInputCodes(field, text)
  if (queryInputSeq[key] !== seq) return // 期间被清空/改过别的输入:丢弃这次迟到的解析结果
  if (codes.length) {
    applyCodes(condition, key, codes)
    setQueryInputText(key, text)
    search()
    return
  }
  // ③ 退化:按输入的编码片段 LIKE
  applyFuzzy(condition, key, text)
  setQueryInputText(key, text)
  search()
}
/** 清空(输入框 clearable 图标):删条件 + 摘 `_fuzzy` 标记 + 清掉候选缓存 + 重查 */
function onQueryInputClear(field) {
  const key = field.dataName
  nextQueryInputSeq(key) // 让还在飞的"按片段解析编码集合"作废(否则清掉的框会被迟到结果填回去)
  clearField(condition, key)
  delete queryInputText[key]
  delete queryInputOptions[key]
  search()
}

/** 草稿表头下拉选中带回:与表头参照弹窗同口径,按 refMap 把选中项源数据行的其他字段整串回填。
 *  allow-create 自由输入/清空时无源行,跳过映射只标记脏(不动已填字段,与弹窗取消一致)。 */
function onHeaderRefSelectChange(field, v) {
  const key = headerFieldKey(field)
  const opt = (refSelectData[key]?.options || []).find((o) => o.value === v)
  if (opt?.row) {
    applyRefCarry(cur.value, opt.row, refConfigOf(field), key)
  }
  markInlineDirty()
}

const reportMode = computed(() => cfgCache.value?.metadata?.report === true || cfgCache.value?.metadata?.panelCategory === '报表')
/**
 * 报工记录(WO_REPORT_LIST)专属:平表勾选行 + 导出 Excel(2026-11-24 用户口径)。
 * 只给它开勾选列/报表式导出弹窗,其它报表面板(库存台账/收发存汇总…)行为零变化。
 */
const reportListSelectable = computed(() => String(panelCode.value || '') === 'WO_REPORT_LIST')
const workSummary = ref(null)
const workRows = useWorkReportRows(p => engine.queryFormDataList(p), list, query, panelCode)
const workReportQuery = workRows.snapshot
const workExporting = ref(false)
// ── 报表查询弹窗(T+ 同款,收发存汇总/库存台账):与「查询」按钮共用同一个弹窗 ──
// 字段:单据日期(区间控件,必填) + 仓库/存货(参照;台账必填单一仓库+单一存货,汇总选填)
// 进入态差异:①未完成过查询就关闭(✕/取消)=退出页面 ②必填项校验(applyHeaderQuery)。
// ⚠ 2026-10-20:判定口径抽到 @core/report/reportQuery(纯函数 + 单测),本文件只保留"照着做"。
//   事故:「进入即弹」的门原先只按 `reportQueryDialog && !rqdDone` 判,而 load() 在一轮生命周期里
//   会被十几处调用(切面板双触发 / 刷新 / 弹窗关闭后…),弹窗**正开着**时没有任何拦截 ⇒
//   弹窗被重开一次(用户看到"重复弹窗"),且重开时 draft 已被清、条件看起来"丢了"。
//   现在:门 = shouldAutoOpenReportQuery(...)(含 dialogVisible);自动入口统一走
//   openReportQueryIfNeeded(只有 fresh=true 才重置条件,load/刷新只让弹窗"亮着",不碰用户填的东西)。
const reportQueryDialog = computed(() => reportQueryDialogOn(panelCode.value, cfgCache.value?.metadata?.reportQueryDialog))
// 级联查询面板(台账/库存状况):仓库/存货走基础资料参照(WH/INV,绑定编码)+「档案∩有流水」联动收窄;
// 台账 仓库/存货 必填(单一仓库的一种存货=仓库编码+存货编码唯一);库存状况表选填(快照,无日期)
const isCascadePanel = computed(() => ['STOCK_LEDGER', 'STOCK_BALANCE'].includes(panelCode.value))
/** 查询条件只进弹窗、无内联查询区的面板(台账/汇总=强制弹窗;状况表=级联)——「查询」按钮统一开弹窗 */
const queryInDialogOnly = computed(() => reportQueryDialog.value || isCascadePanel.value)
// 报表弹窗「模糊搜索」关键字(后端 keyword 全字段 OR LIKE;进弹窗回显上次值,点查询生效)
const reportKeyword = ref('')
// 高级筛选「生效中」快照:applyHeaderQuery 定格;报表面板随查询 POST 给后端全表过滤,
// 单据/档案面板不用它(仍走 mainRows/blockRows 的前端过滤)
const activeAdvFilters = ref([])
const rqdDone = ref(false) // 本面板本轮是否已通过弹窗查询(未过弹窗前拦截一切列表加载)
const rqdRange = ref([])   // 单据日期区间 [开始, 结束](YYYY-MM-DD)
// 弹窗门「正在自动开」重入闸:load() 可能与别的 load() 并发(切面板双触发),两个都过门时会弹两次。
const rqdOpening = ref(false)
/** 本面板本轮**是否已经自动弹过一次**(2026-10-20 第二轮):
 *  自动弹严格绑定「每次进入面板最多一次」,不随 load() 被调用多少次变化。
 *  专治一个竞态:点 ✕ 关闭 ⇒ onQueryDialogClose 里 router.push 还是异步的,在它落地前若有
 *  一次 load()(panelCode 仍是旧值、hasApplied 仍 false、dialogVisible 已 false)⇒ 门又放行,
 *  弹窗当场自己弹回来,随后随面板失活变成关不掉的「孤儿弹窗」。 */
const rqdAutoOpened = ref(false)
/** 本实例当前是否处于**激活**状态(keep-alive 语义:本页签就是前台)。
 *  为什么不用 `panelCode` 判:那是路由派生值,**所有缓存实例共享** —— 台账实例停在汇总页上时,
 *  它读到的也是 'STOCK_SUMMARY',拿它当"我在不在前台"必然错(第一版就是这么错的)。
 *  也不能在 setup 里快照路由参数:首次创建时参数还没就绪,快照会拿到空串 ⇒ 弹窗永远不渲染
 *  (实测首次进入 0 个弹窗)。⇒ 只能靠 onActivated/onDeactivated 维护的**实例私有**标志。 */
const instanceActive = ref(false)

/**
 * 本实例承载的路径(**挂载时快照**)——凡是要"改我这条页签 / 关我这条页签"的地方都必须用它。
 *
 * 为什么不能直接用 `route.path`(2026-11-30 用户报障):
 *   「打开单据多了以后,会出现名字乱跳的情况,一直在入库和暂收单之间跳动」
 *   `useRoute()` 返回的是**全局当前路由**,而 keep-alive 里同时活着好几个 PanelxList 实例。
 *   以前 `loadCrg()` 是「按全局路由找页签」+ 本实例的 `panelName`
 *   去改标题 ⇒ 后台实例一次 load 就把它**打开着的那张单**改成自己的名字(入库↔暂收单互相盖),
 *   页签栏看起来就是名字在跳。同理「按全局路由关页签」会关掉别人的页签。
 *   ⇒ 快照口径与 PanelxForm 的 ownPath 一致(那边 2026-11-11 就为此改过)。
 */
const ownPath = ref(String(route.path || ''))
/** 本实例承载的**面板码**(从 ownPath 解析)—— 取配置/取名字一律用它,别再用全局 `panelCode`。
 *
 *  为什么(2026-11-30 现场抓到的真凶):路由是 `<component :is="Component" :key="route.path">`,
 *  切面板会**销毁旧实例、建新实例**;但旧实例里还在飞的 `load()`/`loadCrg()` 断言不到自己已销毁,
 *  它们继续跑时读到的 `panelCode.value` 已经是**新面板**了 ⇒ 旧实例拿新面板的配置,
 *  把自己那条页签改成新面板的名字(页签栏「入库 ↔ 暂收单」互相改名)。
 *  用本实例快照后,迟到的请求只会拿自己的码、自己的名字,最坏也只是把名字写成同一个,
 *  不会再串到别的单上。 */
const ownPanelCode = computed(() => {
  if (routeProps.selfInspection) return 'QC_INSP'
  const m = String(ownPath.value || '').match(/\/panelx\/list\/([^/?#]+)/)
  return m ? m[1] : ''
})
/** 本实例是不是**前台页签**(= 当前路由就是本实例承载的页面)。只在前台时才允许动页签/浏览器标题 */
function isFrontPage() {
  return !ownPath.value || route.path === ownPath.value
}
/** 面板还活着(=本实例是前台页签)。查询弹窗用 v-if 绑它,配合"不 append 到 body":
 *  失活实例的弹窗 DOM 留在自己的子树里,随 keep-alive 一起被移走 ⇒ 不会压在别的页面上。 */
const panelAlive = computed(() => instanceActive.value)
/** 台账/汇总的「单据日期」区间为空时的默认值(本月初 → 今天):首次进弹窗自动带出,
 *  否则用户每次都要先点两次日期才能查(T+ 报表同款默认区间)。 */
function ensureReportRange() {
  if (!reportQueryDialog.value) return
  const [ds, de] = rqdRange.value || []
  if (!ds || !de) rqdRange.value = defaultReportRange()
}
/** 台账:仓库/存货必填(单选一个仓库的一种存货);汇总:仅单据日期必填 */
function rqdFieldRequired(field) {
  if (!reportQueryDialog.value) return false
  if (panelCode.value === 'STOCK_LEDGER' && ['仓库', '存货'].includes(headerFieldKey(field))) return true
  return false
}
// 台账联动选项:仓库/存货下拉互相约束(选项=后端 v_stock_ledger 真实组合,按编码匹配)
// 2026-09-28 起选项为码名对 [{仓库编码,仓库}] / [{存货编码,存货}]——编码是稳定键(名称会重名/
// 改名/带尾空格),联动收窄与查询条件都绑编码(_whCode/_itemCode),名称仅弹窗回显。
// 参照随之绑定编码(ref_field=仓库编码/存货编码,display 仍显示名称,见 migrate-ledger-code-filter.sql)
const ledgerWhOptions = ref([])    // [{code,name}] 该存货有流水的仓(或未选存货=全部有流水仓)
const ledgerItemOptions = ref([])  // [{code,name}] 该仓有流水的存货(或未选仓库=全部有流水的存货)
const ledgerOptsLoading = ref(false)
async function loadLedgerRefOptions({ keepWh = true, keepItem = true } = {}) {
  ledgerOptsLoading.value = true
  try {
    const res = await engine.callButton({
      panelCode: panelCode.value, buttonName: '台账联动选项',
      formData: {
        仓库编码: queryDraft['_whCode'] || '', 存货编码: queryDraft['_itemCode'] || '',
        仓库: queryDraft['仓库'] || '', 存货: queryDraft['存货'] || '',
      }, buttonParam: {},
    })
    const whPairs = (res?.仓库列表 || []).map((o) => ({ code: String(o.仓库编码 ?? '').trim(), name: String(o.仓库 ?? '').trim() }))
    const itemPairs = (res?.存货列表 || []).map((o) => ({ code: String(o.存货编码 ?? '').trim(), name: String(o.存货 ?? '').trim() }))
    ledgerWhOptions.value = whPairs
    ledgerItemOptions.value = itemPairs
    // 约束收紧后当前值可能不再合法:清掉无效侧(名称与编码成对清理,保持绑定一致)
    if (!keepWh && queryDraft['仓库'] && !whPairs.some((o) => o.name === queryDraft['仓库'] || o.code === queryDraft['_whCode'])) {
      delete queryDraft['仓库']; delete queryDraft['_whCode']
    }
    if (!keepItem && queryDraft['存货'] && !itemPairs.some((o) => o.name === queryDraft['存货'] || o.code === queryDraft['_itemCode'])) {
      delete queryDraft['存货']; delete queryDraft['_itemCode']
    }
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('查询失败'))
  } finally {
    ledgerOptsLoading.value = false
  }
}
/** 弹窗参照选中变化:台账/库存状况的「仓库」要重拉联动(存货可能因换仓失效被清)。其余参照不联动。
 *  v=仓库编码(参照绑定编码),其余参照不联动 */
async function onDialogRefSelectChange(field) {
  if (!isCascadePanel.value || headerFieldKey(field) !== '仓库') return
  // 编码随行:下拉选项携带档案行(含 仓库编码),选中即绑定编码;清空则码一起清
  const key = headerFieldKey(field)
  const opt = (refSelectData[key]?.options || []).find((o) => o.value === queryDraft[key])
  const rowCode = opt?.row?.['仓库编码']
  queryDraft['_whCode'] = rowCode ? String(rowCode).trim() : ''
  const hadItem = queryDraft['存货']
  await loadLedgerRefOptions({ keepWh: true, keepItem: false })
  if (hadItem && !queryDraft['存货']) ElMessage.info(tt('该仓无此存货流水，已清空存货'))
}
/** 仓库下拉选项置灰(选了存货后):该存货无流水的仓不可选 —— 按编码比对(选项行无编码时退回名称)。
 *  选项=档案(bs_wh) ∩ 有流水;ledgerWhOptions 是 [{code,name}] 码名对 */
function ledgerOptionDisabled(field, option) {
  if (!isCascadePanel.value || headerFieldKey(field) !== '仓库') return false
  if (!queryDraft['存货']) return false
  const code = option.row?.['仓库编码']
  if (code !== undefined && code !== null && String(code).trim() !== '') {
    return !ledgerWhOptions.value.some((o) => o.code === String(code).trim())
  }
  return !ledgerWhOptions.value.some((o) => o.name === option.label)
}
/** 弹窗字段下方的联动提示行:选仓后存货候选收窄计数 / 选存货后全仓无流水的说明 */
function dialogFieldHint(field) {
  if (!isCascadePanel.value) return ''
  const key = headerFieldKey(field)
  if (key === '存货' && queryDraft['仓库']) {
    return ledgerItemOptions.value.length
      ? `${tt('候选已按所选仓库收窄')} ${ledgerItemOptions.value.length} ${tt('项')}`
      : tt('该仓库在存货档案内无流水存货')
  }
  if (key === '仓库' && queryDraft['存货'] && !ledgerWhOptions.value.length) {
    return tt('该存货在各仓库均无流水')
  }
  return ''
}
/** 弹窗关闭:查询弹窗面板在未完成过一次查询时,关闭(✕/取消)即退出页面(对齐 T+ 报表交互) */
function onQueryDialogClose() {
  rqdOpening.value = false // 关掉即解除"正在自动开",否则退页后回来自动开会被自己的闸挡住
  if (isFrontPage() && reportQueryDialog.value && !rqdDone.value) router.push('/dashboard')
}
// YINJIA 适配:单单据面板(基础档案)只有一张虚拟单,隐藏单据切换按钮(◁◀ 第X/Y张 ▶▷)
const singleDocMode = computed(() => cfgCache.value?.metadata?.singleDoc === true)
/** 单据面板(头行/单表单据):既非报表平表、也非档案单单据 → 高级筛选走服务端(2026-09-24) */
const docPanel = computed(() => !reportMode.value && !singleDocMode.value)
/**
 * 档案「改动行提交」基线(2026-10-03 用户口径「修改提交改动行」+ 同日误删事故护栏)。
 *
 * 事故:档案面板保存语义曾是「整表 upsert,缺席行=已删除」,而列表查询带条件时后端只回**子集**
 * ⇒ 一次带筛选的保存把未加载的 3873/3874 行商品档案软删(yj_archive_change_log id=8 removedRows=3873)。
 * 现在:载入时给每行存一份 JSON 基线,保存**只提交与基线不同的行**(无 id 的新行必然提交),
 * 并声明 `只提交改动行=true` —— 后端据此逐行 upsert,**绝不做"缺席即删除"推断**;
 * 删除档案行走「删除」按钮的显式 `作废行id`(见 onButton 的删除分支)。
 * 判据只看行内容,不依赖"哪些事件算编辑"⇒ 手输/参照带回/粘贴/导入任何编辑路径都不会漏。
 */
const archiveBaseline = new Map() // 行 id -> 载入时的 JSON 快照
function archiveRowIdOf(row) {
  const id = row?.id ?? row?.__id
  return id === undefined || id === null || String(id).trim() === '' ? null : String(id)
}
/** 档案整档行(单单据面板:list[0].detail[tabKey] 就是全部行) */
function allArchiveRows() {
  const rows = []
  for (const v of Object.values(cur.value?.detail || {})) if (Array.isArray(v)) rows.push(...v)
  return rows
}
/** 载入/保存成功后重建基线(load 末尾调用) */
function snapshotArchiveBaseline() {
  archiveBaseline.clear()
  if (!singleDocMode.value) return
  for (const r of allArchiveRows()) {
    const id = archiveRowIdOf(r)
    if (id && !archiveBaseline.has(id)) archiveBaseline.set(id, JSON.stringify(r))
  }
}
/** 本次要提交的改动行 = 与基线不同 + 所有新行(无 id) */
function changedArchiveRows() {
  const out = []
  if (!singleDocMode.value) return out
  for (const r of allArchiveRows()) {
    const id = archiveRowIdOf(r)
    if (!id || archiveBaseline.get(id) !== JSON.stringify(r)) out.push(r)
  }
  return out
}
/** 档案保存的按钮声明:只提交改动行(未声明的老口径由后端保守处理 —— 只 upsert、绝不删行) */
function archiveSaveParam() {
  return { 只提交改动行: true }
}
/**
 * 报表内联查询区「单据日期」的**日期段**(2026-11-18 用户口径:
 * 「报工记录，要可以选择某个日期段的」)。
 *
 * 范围只放开报工记录(与 2026-11-13「输入即查」同一条口径:只改报工记录,其它面板不动)。
 * 其它报表面板仍是原来的单日选择;要开同款,把面板码加进本常量即可(控件/条件契约都已通用)。
 *
 * 条件口径(唯一真源 = @core/report/reportQuery 的 dateRangeToCondition):
 *   condition.开始日期 / condition.结束日期 —— 后端 QueryService.queryFlat 据此拼
 *   `单据日期 >= 开始 AND 单据日期 < 结束次日`(半开区间,结束日整天都算)。
 * 控件状态与 condition 分开维护:Element 选择过程中会给「只有一端」的中间值,
 * 直接绑 condition 会让后端按半截条件查一次(等于"某天以后"),所以只在 change(选完/清空)时落条件。
 */
const INLINE_DATE_RANGE_PANELS = ['WO_REPORT_LIST']
const inlineDateRangePanel = computed(() => INLINE_DATE_RANGE_PANELS.includes(String(panelCode.value || '')))
/** 日期段控件的显示值(YYYY-MM-DD × 2;空数组 = 没选,查全量) */
const pageDateRange = ref([])
/** 控件 update(选择过程中的中间值,可能只有一端):只更新显示,不落条件、不查 */
function onPageDateRangeInput(range) {
  pageDateRange.value = Array.isArray(range) ? range : []
}
/** 控件 change(选完两端或清空):规整(反序交换、两端齐全)后写入/删除 condition 的两个控制键 */
function onPageDateRange(range) {
  const next = normalizeDateRange(range)
  pageDateRange.value = next
  delete condition['开始日期']
  delete condition['结束日期']
  Object.assign(condition, dateRangeToCondition(next))
  search()
}
/** 按当前 condition 回显控件(切面板/reset/弹窗应用后调用,避免控件显示的区间与生效条件不一致) */
function syncPageDateRange() {
  pageDateRange.value = dateRangeFromCondition(condition)
}

const reportPageCount = computed(() => Math.max(1, Math.ceil(reportCount.value / query.pageSize)))
/**
 * 报表脚「整段合计」(2026-11-18 用户口径「报工数量下面要有一个合计数量」)。
 *
 * 服务端在平表查询响应里返回 `sums`(列 label → 合计值),按**同一条 WHERE** 算 ——
 * 覆盖整个日期段/筛选结果,而不是 el-table 页脚天然能拿到的"当前页 50 行"。
 * 只有面板含 dataType=数值 的数量列(报工数量/完成数量)时才有这个键;其余面板为 null,
 * 页脚继续走 sumMethod 的本页合计老口径(行为零变化)。
 */
const reportSums = ref(null)
const reportPeriod = computed(() => {
  const start = condition['开始日期']
  const end = condition['结束日期']
  if (start && end) return `${start} - ${end}`
  if (start) return `${start} 起`
  if (end) return `截至 ${end}`
  return tt('当前业务数据')
})
/** 「生效中」条件的一行人话:弹窗重开时给用户看清**当前列表到底按什么在查**
 *  (与正在编辑的草稿区分开 —— 取消弹窗不会改变任何已生效的条件)。 */
const activeQuerySummary = computed(() => {
  const parts = []
  const range = reportPeriod.value
  if (range) parts.push(`${tt('单据日期')} ${range}`)
  for (const key of ['仓库', '存货', '期次']) {
    const v = condition[key]
    if (v !== undefined && v !== null && String(v) !== '') parts.push(`${tt(key)} ${v}`)
  }
  if (activeAdvFilters.value.length) parts.push(`${tt('高级筛选')}×${activeAdvFilters.value.length}`)
  if (reportKeyword.value.trim()) parts.push(`${tt('模糊搜索')} ${reportKeyword.value.trim()}`)
  return parts.join(' · ') || '-'
})
const reportColumns = computed(() => gridTabs.value[0]?.columns || [])
// ── 报表表头筛选与排序补丁:栏目显隐 / 表头筛选 / 升降序 / 后端持久化 ──
const reportCols = useReportColumns(panelCode, reportColumns, workRows.rows)
const { page: reportList, count: reportCount, quantity: workQuantity, filtered: workFiltered } = workRows.paginate(reportCols, total)
/** 报工记录当前页勾选行(2026-11-24:导出报表 → 导出 Excel（勾选行）的数据源) */
const reportChecked = ref([])
/** 勾选行里仍属于当前结果的那些:切页/改筛选后 el-table 可能留着旧对象,导出与计数都以本列表为准 */
const reportCheckedRows = computed(() => checkedWorkRows(reportList.value, reportChecked.value))
const reportFilterVisible = ref(false)             // 筛选面板显示状态(本地驱动,配合 teleport 定位)
const reportFilterProp = ref('')                   // 当前筛选的字段名
const reportFilterX = ref(0)
const reportFilterY = ref(0)
const filterLoading = ref(false)
const filterSearch = ref('')
const filterOptions = computed(() => {
  const values = reportCols.distinctValues(reportFilterProp.value)
  const keyword = filterSearch.value.trim().toLowerCase()
  return keyword ? values.filter(v => String(v).toLowerCase().includes(keyword)) : values
})
const workFilterText = computed(() => Object.entries(reportCols.headerFilters)
  .filter(([, values]) => values.length)
  .map(([prop, values]) => tt(prop) + ' ' + values.map(v => v === '' ? tt('（空）') : v).join(', '))
  .join(' · '))
function workFilterPinned(prop) {
  return reportListSelectable.value && (prop === '生产线' || prop === '工序' || reportCols.isFiltered(prop))
}
function clearWorkFilters() {
  Object.keys(reportCols.headerFilters).forEach(reportCols.clearFilter)
}

function hasDistinctValues(prop) {
  // 其他列缩小候选范围后仍保留筛选入口，表头渲染也无需逐列去重排序。
  const first = list.value[0]?.[prop] ?? ''
  return reportCols.isFiltered(prop) || list.value.some(row => (row[prop] ?? '') !== first)
}

async function openFilterAt(prop, event) {
  if (reportListSelectable.value && (loading.value || filterLoading.value)) return
  const rect = event.currentTarget.getBoundingClientRect()
  reportFilterX.value = Math.max(4, Math.min(rect.left, window.innerWidth - 232))
  reportFilterY.value = Math.max(4, Math.min(rect.bottom + 4, window.innerHeight - 392))
  filterSearch.value = ''
  if (!Array.isArray(reportCols.headerFilters[prop])) reportCols.headerFilters[prop] = []
  reportFilterProp.value = prop
  reportFilterVisible.value = true
  if (!reportListSelectable.value) return
  filterLoading.value = true
  try {
    if (!await workRows.prepare()) reportFilterVisible.value = false
  } catch (error) {
    reportFilterVisible.value = false
    console.warn('[WO_REPORT_LIST]', error)
    ElMessage.error(tt('筛选失败，请重试'))
  } finally {
    filterLoading.value = false
  }
}

function closeFilterPanel(e) {
  if (!reportFilterVisible.value) return
  if (e.target.closest('.report-filter-panel')) return
  if (e.target.closest('.report-col-filter')) return
  reportFilterVisible.value = false
}

onMounted(() => document.addEventListener('click', closeFilterPanel))
onUnmounted(() => document.removeEventListener('click', closeFilterPanel))

const reportColumnTree = computed(() => {
  const groups = gridTabs.value[0]?.columnGroups || []
  const owner = new Map()
  for (const group of groups) for (const column of group.columns || []) owner.set(column, group)
  const emitted = new Set()
  const out = []
  for (const column of reportColumns.value
          .filter((name) => reportCols.visibleProps.value.includes(name))) {
    const group = owner.get(column)
    if (group) {
      if (emitted.has(group.label)) continue
      emitted.add(group.label)
      out.push({
        label: group.label,
        children: (group.columns || []).filter((name) => reportCols.visibleProps.value.includes(name)).map(reportLeaf),
      })
    } else {
      out.push(reportLeaf(column))
    }
  }
  return out
})
/**
 * 从「生单」组里**隐藏**的动作(2026-10-31 用户口径:「销售订单只用生销售出库单,不用生成生产工单」)。
 *
 * 只影响列表页工具栏的显示:后端 `PUSH_TARGETS` 与 `ManuScheduleHandler` 保留(订单结转、选单等
 * 其它入口仍在用这条链路),所以数据键与能力都不动 —— 销售订单的「生单」主按钮因此变成
 * 「生成销售出库单」,点下去走统一生单对话框。
 */
const GENERATE_HIDDEN = { SO_ORDER: ['生成生产工单'] }
const hiddenGenerateActions = computed(() => GENERATE_HIDDEN[String(panelCode.value)] || [])

// 「审核」= 一步到位(未提交审批的单据 → 已审核)。
// 🔴 2026-11-13 用户口径:「这个审批要有个审核按钮,否则对自填自审的角色来说,操作过于麻烦。
//   单据的按钮界面都需要加上这个按钮。然后只有有审核权限的角色,并且没有提交审批状态的单据才可以
//   点击这个按钮。如果已经提交审核了,就正常用审批通过来就行,不能点击审核按钮」。
// ⇒ 与「审批通过/驳回」同一条显隐规则(有该面板审批权才出现),并从「审批 ▼」下拉里**提出来**
//   单独成一颗工具栏按钮(见 hoistDirectAudit);2026-09-22 那版「仅管理员」的收权就此作废
//   (后端 ButtonService.audit 同批改口径)。
const DIRECT_AUDIT_ACTION = '审核'
/**
 * 「跳检审核」= 来料检验单的**加急审核**(2026-12-09 用户口径):
 *   「来料检验单加一个跳检审核按钮,可以不输入来料检验的合格数量,直接审核全部到采购入库单里面去。
 *     但是不影响后面的检验记录等,他们可以补检验但是已经不影响下面流程了。为了处理生产加急的问题」
 * ⇒ 不校验「合格数量」;整单所有明细行改成「是否全部入库=是」→ 按**送检数量**全量进采购入库,
 *   不生成暂收退回单。检验数据记录之后照常补,补完不再改下游(入库单已出)。
 * 动作名是数据键(ADR-0001),后端 ButtonService.callButton 同名 case;PanelConfigService 下发这颗按钮。
 */
const SKIP_INSPECT_ACTION = '跳检审核'
/**
 * 两级审批面板及审批时需要回填配方的外部开发样品单均不允许直审。
 */
const DIRECT_AUDIT_BLOCKED = [
  'QC_TC_IN', 'QC_BHG', 'QC_BHC', 'QC_BHCP', 'QC_BHZ', 'QC_JJF', 'QC_SCP', 'QC_LYB', 'QC_SCY', 'QC_OQC_REPORT',
  'RD_PROD_INFO', 'RD_SAMPLE_EXT',
]

// 自制入口只接受暂收生单，按入口和当前行共同限制操作。旧制程报告仅供查询。
function blockedSelfAction(action) {
  return blockInspectionAction(panelCode.value, current.value, action, routeProps.selfInspection)
}

const toolbarGroups = computed(() => (groups.value || []).map((group) => {
  // 2026-10-07 用户口径(提交 3dd7dbb0「删除整单卡片入口」):列表页不再提供「能打开整单卡片
  //   (VoucherFormDialog)」的入口 —— 「修改」动作唯一的作用就是弹那张卡片,卡片删除后它成了死按钮,
  //   故与 查询/查找 一样从工具栏摘掉。(档案面板本就内联可编辑:单据状态=启用/停用 ⇒ draftEditable
  //   为真,单元格直接点即可编辑,不依赖本动作。原文注释误记为 2026-10-15,2026-10-08 更正。)
  //
  // ⚠ 2026-10-25 修(供应商采购打印面板只有「查询+打印」两组时暴露的两个坑):
  //   ① 字段名是 **name**(不是 title):曾写成 g.title ⇒ 每一组都判"不在白名单" ⇒ 工具栏整条清空。
  //   ② 工具栏最左本来就有常驻「查询」按钮(.toolbar-query-btn),故「查询/查找」组的动作要剥掉,
  //      剥空后该组改名成剩余首个动作(通常是"刷新"),不能保留组名「查询」——否则界面上两颗查询。
  // ⚠ 2026-10-29:「修改」不再**无条件**摘掉 ——
  //   当年摘它是因为"唯一作用是弹整单卡片,卡片已删 ⇒ 死按钮";
  //   但物料清单(WLBOM)用的是**无侧栏的工具栏布局**,「修改」在那里是
  //   「已归档 → 退回草稿」的唯一入口(用户口径:加一个修改按钮,点了退回草稿再改)。
  //   故按面板放行:自助维护型保留「修改」,其余面板仍摘(检验目录走侧栏/行内,不吃工具栏)。
  const actions = actsOf(group).filter((action) => !['查询', '查找'].includes(action)
    && !(action === '修改' && !isSelfMaintainedPanel.value)
    && !blockedSelfAction(action)
    && !hiddenGenerateActions.value.includes(action))
  const name = ['查询', '查找'].includes(group.name) ? (actions[0] || group.name) : group.name
  // 「批量生单」是生单组的**下拉项**(2026-10-31 用户口径:「在生单下多写一个批量生单的功能」):
  // 追加在生单组动作末尾 —— 组里只有一个动作时也因此在主按钮右侧出现 ▼,下拉里就是它。
  // 判据用 railSelectable(面板要有左栏勾选列 + 有生单链路):没有左栏就没法勾单据,
  // 硬放一颗点了只会提示"请先勾选"的按钮,是死入口。
  // 一个生单动作一项(销售订单有 生成生产工单 / 生成销售出库单 两个去向,文案带动作名区分)。
  if (name === '生单' && railSelectable.value && !blockedSelfAction('生成采购入库单')) {
    const extra = batchGenerateItems.value.map((it) => it.label).filter((l) => !actions.includes(l))
    // 合单生单(2026-11-13):只有采购订单这一跳有,排在「批量生单」之后(下拉里两项并列)
    if (canMergeGenerate.value) extra.push(MERGE_GENERATE_ACTION)
    if (extra.length) return { ...group, name, actions: [...actions, ...extra] }
  }
  return { ...group, name, actions }
}).filter((group) => actsOf(group).length)
  // 2026-11-13:「审核」从「审批 ▼」下拉里提出来,单独成一颗工具栏按钮(紧挨在「审批」左边)
  .reduce(hoistDirectAudit, []))

/**
 * 把「审核」从所在动作组里**提出来**,单独成一颗工具栏按钮。
 *
 * 用户口径(2026-11-13):「这个审批要有个审核按钮,否则对自填自审的角色来说,操作过于麻烦」——
 * 此前「审核」是「审批 ▼」下拉里的最后一项(engine.normalizeApprovalGroups 把附加动作排在
 * 工作流固定动作之后),自填自审的角色要"展开下拉 → 找最后一项 → 点"三步才审一张单。
 *
 * 行为约定:
 *   · 位置 = 原「审批」组所在处之前 ⇒ 工具栏读作「… 删除 | 审核 | 审批 ▼ | 生单 …」;
 *   · 组内只留「审核」一个动作 ⇒ 主按钮点击直接执行 `审核`,不带 ▼;
 *   · 原组若还有其他动作(提交审批/审批通过/…)照旧保留,只是不再包含「审核」(避免重复入口);
 *   · 显隐/置灰**不在这里判**(filterGroups 管有没有审批权、isDisabled 管单据状态)。
 */
function hoistDirectAudit(out, group) {
  const actions = actsOf(group)
  if (!actions.includes(DIRECT_AUDIT_ACTION)) {
    out.push(group)
    return out
  }
  const rest = actions.filter((a) => a !== DIRECT_AUDIT_ACTION)
  if (!out.some((g) => actsOf(g).includes(DIRECT_AUDIT_ACTION))) {
    out.push({ name: DIRECT_AUDIT_ACTION, actions: [DIRECT_AUDIT_ACTION] })
  }
  if (rest.length) out.push({ ...group, actions: rest })
  return out
}
// 文书式面板右侧栏:过滤无意义动作(选单/生单/复制/表格调整 对无明细文书无作用;审批流程本面板不启用)
const APPROVAL_SIDE_EXCLUDE = ['选单', '生单', '复制', '表格调整', '表头调整', '审核', '提交审批', '审批通过', '审批驳回', '审批情况', '弃审', '刷新', '退出', '导出', '扫描填单'] // 刷新/退出在文书侧栏体验差(刷新整页重载/退出关闭页签),2026-09-14 移除；导出/扫描填单 2026-10-09 按用户口径移到侧栏末尾「文档输出」下(见模板里那两个显式按钮)

/**
 * 「④ 文档输出」里对某些面板**不出现**的按钮(2026-10-28 用户口径)。
 *
 * 用户口径原文:「隐藏特采单的导出报表和导出按钮」。
 *
 * 为什么要在面板级单独列,而不是改动的显示条件:
 *   · 「导出报表」是按「该面板登记了 JasperReports 模板 ∪ 管理员」出现的(见模板里 v-if)——
 *     特采单本来**没有**报表模板,普通用户看不到,但管理员恒可见 ⇒ 管理员会看到一颗点了没用的按钮;
 *   · 「导出」会把单据导成 Excel/PDF 明细台账,特采单是纸面申请单(YJ-QR-60),
 *     正式输出走「打印」(已定版式),导出没有实际用途。
 * 故这张表只登记「确实不该有这两个按钮」的面板;其余面板行为一字不动。
 */
const DOC_OUTPUT_HIDDEN = {
  // 特采申请单:纸面走打印,不做报表导出/明细导出
  QC_TC_IN: ['导出报表', '导出'],
}

/** 当前面板的「文档输出」里被隐藏的按钮 */
const docOutputHidden = computed(() => DOC_OUTPUT_HIDDEN[String(panelCode.value)] || [])
const docOutputHiddenSet = computed(() => new Set(docOutputHidden.value))
// 删除组单独渲染(带下拉:删除=整单删除;管理员含 删除审批通过/驳回)
const openDelMenu = ref(false)

// ---------- 修改组(文书归档面板):归档后申请修改(管理员审批进入修改态)+ 修改记录(滚动3条) ----------
// 面板集合真源 = 后端 ButtonService.DOC_ARCHIVE_PANELS,经面板配置 metadata.docArchive 下发;
// 2026-09-11 从产品文件 7 面板放开到全部保存即归档面板(实验室 4/数据记录表 8/立项申请/实施计划等),
// 前端不再维护清单——新文书面板在后端登记即自动获得修改闭环。

/** 审批权限:管理员,或角色对该面板勾了审批(approvePanels,后端 can_approve 口径) */
function canApproveHere() {
  const ap = user.approvePanels || []
  return user.isAdmin || ap.includes('*') || ap.includes(String(panelCode.value))
}

/**
 * 「审核」按钮的显隐(2026-11-13 用户口径「本人自审权限绑定审核按钮」)。
 *
 * <p>为什么不能只看审批权:角色只勾了「本人自审」(selfaudit)、没勾审批列时,
 * 原来按钮**整颗不渲染** —— 权限授了却点不到,等于没授。</p>
 *
 * <p><b>但也不能"有自审权就到处显示"</b>(用户 2026-11-13 追问确认):只有自审权、没有审批权的人,
 * 在**别人的单**上点审核必被服务端 403(「当前用户无审批权限」)。仓库既有口径是"不给点了必被拒的按钮",
 * 所以这里收紧成:有审批权 → 一直显示;只有自审权 → **只在自己的单上显示**。</p>
 *
 * <p>兜底:拿不到「发起人账号」(个别面板没这一格)时按<b>显示</b>处理 —— 入口不藏,交给后端裁决,
 * 免得把"本来能审"的人挡在门外。真闸门仍是 `ButtonService.audit()`
 * (`!hasApprove && !selfGranted` 才拒,selfGranted 要求 byAuthor)。</p>
 */
function canAuditHere() {
  if (canApproveHere()) return true
  if (!canSelfAuditHere()) return false
  return authoredByMe.value !== false   // true=我制的 / null=拿不到制单人(放行给后端判)
}

/**
 * 「编制与审批分离」前端闸门(2026-10-16 用户报障「用 cp 账号签核出错,还是显示选取二级审核人」)。
 *
 * 实测根因(测试账套 PI-2026-10-0021,提交人=cp 且 cp 有 RD_PROD_INFO 审批权):
 *   cp 点了「审批通过」→ 弹出「选取二级审核人」→ 确认 → 后端 403
 *   「审批人不能与提交人相同（编制与审批分离）」(ButtonService:1815),
 *   **一级审批没落地**(yj_form_approval 里只有 SUBMIT,没有 APPROVE_L1)⇒ 单据仍在「审批中」,
 *   cp 再点时弹的还是**一级**那个选人框;加上报错后弹窗不关闭 ⇒ 用户理解成"分发给 cp 成功了,
 *   还是弹这个框"。同一坑还有第二个:选人框里把提交人自己列成候选,后端必然拒(ButtonService:1826)。
 *
 * 本单提交人 = yj_doc_status.pending_by,后端在「审批中」的单据上下发成 `提交人` 键
 * (QueryService.loadDocs:508-510)。这里只做**展示层**拦截(置灰 + 说清原因 + 候选剔除),
 * 服务端门禁一条不改、仍是最终裁决。管理员豁免(与后端同款:保存即归档本就是等价权力)。
 */
const curSubmitter = computed(() => String(cur.value?.['提交人'] || '').trim())
/**
 * 本人自审(2026-10-28):该面板是否授了「本人自审」词(后端 AuthController 下发 selfAuditPanels)。
 * 授了 ⇒ 提交人本人的「审批通过」不再置灰(服务端同一条豁免 = ButtonService.canSelfAudit)。
 * ⚠ 与「审批」列是两个词:没有审批权的人即使勾了自审也仍然按钮不可见(canApproveHere 决定显隐)。
 */
function canSelfAuditHere() {
  const sp = user.selfAuditPanels || []
  return user.isAdmin || sp.includes('*') || sp.includes(String(panelCode.value))
}
const iAmCurSubmitter = computed(() => {
  const s = curSubmitter.value
  if (!s || user.isAdmin) return false
  if (canSelfAuditHere()) return false          // 授予自审 ⇒ 不按提交人自我排除(后端会记 self_audit='Y')
  return sameAccount(s, user.userName || user.account)
})
/**
 * 本面板必须先提交审批 ⇒ 直审「审核」恒置灰(与后端 ButtonService.audit 同口径)。
 * 只影响**置灰与提示**,显隐仍由 filterGroups(有没有审批权)决定 —— 用户口径是
 * 「单据的按钮界面都要有这颗按钮」,所以不给"凭空消失"而给"灰着 + 说清为什么"。
 */
const isDirectAuditBlocked = computed(() => DIRECT_AUDIT_BLOCKED.includes(String(panelCode.value)))
/**
 * 这张**还没提交审批**的单子是不是我填的(2026-11-13 直审闸门),判据与后端 authorOfDoc 对齐:
 *   后端 authorOfDoc 取表头 asp_user1(制单人账号);QueryService 把同一来源下发为
 *   「发起人账号」——草稿阶段 == 制单人/申请人,提交审批后被 pending_by 覆盖
 *   (所以只在草稿/修改中判断才有意义,那时它就是制单人)。
 * 拿不到这一格(个别面板没有 制单人/申请人 字段)时返回 false ⇒ 不拦,交给后端裁决,提示照旧清楚。
 */
/**
 * 「这张单是不是我制的」——**纯事实判断,不含任何权限**(2026-11-13 抽出)。
 * 判据与后端 authorOfDoc 同源:`发起人账号`(草稿阶段 = 表头 asp_user1 制单人;
 * 提交审批后被 pending_by 覆盖,故只对草稿/修改中有意义)。
 * 拿不到这一格(个别面板没有 制单人/申请人 字段)返回 null ⇒ 调用方自行决定放宽还是收紧。
 */
const authoredByMe = computed(() => {
  const me = String(user.userName || user.account || '')
  const who = String(cur.value?.['发起人账号'] || '').trim()
  if (!me || !who) return null
  return sameAccount(who, me)
})
const iAmDraftAuthor = computed(() => {
  if (user.isAdmin || canSelfAuditHere()) return false
  return authoredByMe.value === true
})
/** 这一次点「审批通过」会不会走自审(用于按钮旁提前说明;真正的裁决在后端 canSelfAudit) */
const selfAuditNow = computed(() => sameAccount(curSubmitter.value, user.userName || user.account)
  && canSelfAuditHere())

// ---------- 文件面板查询单据:编号模糊(单据编号/文档编号) + 首次归档时间区间 ----------
const docQueryVisible = ref(false)
const docQueryNo = ref('')
const docQueryRange = ref(null)
/**
 * ?docNo= 深链刚消费掉 = 下一次 load 要判「目标单是否被左栏状态页签挡住」并退回「全部」
 * (2026-11-23;判定与消费都在 load() 内同名块,来源 applyDocNoQuery)。
 * 声明放在这里(而不是 applyDocNoQuery 旁边):load() 在它之前定义也要能读,免得踩 TDZ。
 */
let docDeepPending = false
/** 该深链是给哪个面板的(面板码)—— 切走面板后残留的标记不许影响新面板 */
let docDeepPanel = ''

// ---------- 库存状况:仓库下拉(_ckdm 按仓库编码精确过滤;dm_ck 字典改名不影响绑定) ----------
const stockWh = ref('')
const warehouseOptions = ref([])
const isStockStatus = computed(() => String(panelCode.value) === 'STOCK_STATUS')
/**
 * 「本面板能不能配库存预警数量」(2026-10-15 用户改口径:只有**库存明细**用 warn 词)。
 * 判据 = 组织架构「角色与面板权限」勾的「预警配置」列(后端 AuthController 下发 warnPanels);
 * 服务端真闸门 = PanelPermissionService.requireWarnConfig(同一 warn 词,StockWarnController
 * 只在面板 = STOCK_DETAIL 时调用)。
 * ⚠ 用途**仅限库存明细**(按钮栏「统一预警」弹窗 + 展开区按批次设置);库存状况的行内编辑已恢复
 *   add/modify 口径,不受本判定约束(见模板里 isStockStatus 分支)。
 *   工具条那颗「统一预警」按钮本身由服务端配置驱动(有该面板可见权的人都能看到),
 *   所以判权放在**动作分支里**(见 onButton 的 action === '统一预警')。
 */
const canConfigWarnHere = computed(() => canConfigWarn(user, panelCode.value))
watch(isStockStatus, async (v) => {
  if (!v || warehouseOptions.value.length) return
  try {
    const res = await request.get('/base/warehouse/list')
    warehouseOptions.value = res?.data || []
  } catch {
    warehouseOptions.value = []
  }
}, { immediate: true })
function onStockWhChange(v) {
  if (v) condition['_ckdm'] = v
  else delete condition['_ckdm']
  search()
}

// ---------- 库存明细:分仓库选择(与采购入库单「选单」弹窗同款的勾选列表,数据源 = 仓库档案 bs_wh)----------
// 用户 2026-10-15 第五/七轮口径:① **勾选即查询**(没有查询按钮)② **只能勾一个**(单选)
// ③ 第七轮改成 **不勾选 = 显示全部**(此前是"不勾选为空",用户嫌每次都得先勾一次太麻烦)。
// 实现:单选值 whDockSelected(=仓库编码,'' 表示未选);过滤条件在 load() 里**请求时派生**,不写进共享 condition。
const isStockDetail = computed(() => String(panelCode.value) === 'STOCK_DETAIL')
const whDockSelected = ref('')
watch(isStockDetail, async (v) => {
  // 离开面板:清掉选中态(过滤条件本身不落在 condition 上,见 load() 里的「请求时派生」,不会串到别的面板)
  if (!v) { whDockSelected.value = ''; return }
  if (warehouseOptions.value.length) return
  try {
    const res = await request.get('/base/warehouse/list')
    warehouseOptions.value = res?.data || []
  } catch { warehouseOptions.value = [] }
}, { immediate: true })
const whDockRows = computed(() => warehouseOptions.value || [])
/** 勾选即查询(单选);再点同一个 = 取消选中(取消后回到空列表) */
function pickWhDock(code) {
  whDockSelected.value = whDockSelected.value === code ? '' : code
  search()
}

// ---------- 库存明细:顶部常驻提示(上月未月结/已取消时一直显示)----------
const mcStatus = ref(null)
const mcNotice = computed(() => (isStockDetail.value ? (mcStatus.value?.['提示'] || '') : ''))

async function loadMcStatus() {
  if (!isStockDetail.value) return
  try {
    const res = await request.get('/stock/monthClose/status')
    mcStatus.value = res?.data || null
  } catch { mcStatus.value = null }
}
watch(isStockDetail, (v) => { if (v) loadMcStatus() }, { immediate: true })

// ---------- 库存明细:行展开 → 该 (物料,仓库) 的月结明细;再按**批次号**二次展开看该批单据 ----------
const mcDetail = ref({})
const mcDetailLoading = ref({})

/**
 * 二次展开的数据源:把明细按**批次号**归组(用户 2026-10-15 第十五轮:
 *   「根据统一批次号不同单据做二次展开」)。
 *
 * 组内**保持后端返回的顺序** —— 后端已按「批次号 → 组内月结行第一 → 日期 → 单号」排好,
 * 所以外层每一行是一条批次号,点开就是「先月结、后当月单据」。
 * 每组给四个汇总数:月结数量 / 当月单据数 / 当月合计 / 余额(= 月结 + 当月,即该批当前余额)。
 */
/** 该批次已设的预警数量(展开区显示/编辑用) */
function mcWarn(id, lot) {
  return Number(mcDetail.value?.[id]?.['预警']?.[lot] ?? 0)
}

/** 保存预警数量(**单独设置**,库存明细里按批次设;落 kucun.[预警数量],出库审批据此拦截)。
 *  带 panel = 当前面板码:服务端按该面板的「预警配置」(warn)词校验(管理员恒过),
 *  见 StockWarnController.set → PanelPermissionService.requireWarnConfig。
 *  ⚠ 全量口径的「统一预警」已按用户 2026-10-15 当日改口径移到**按钮栏弹窗**
 *  (走 /api/stock/warn/setAllData,见 warnAllSubmit);本方法只做**按批次覆盖**。 */
async function saveMcWarn(row, lot, qty) {
  if (!canConfigWarnHere.value) return   // 无「预警配置」词 ⇒ 不提交(服务端同词闸门兜底)
  const id = row.id
  try {
    await request.post('/stock/warn/set', {
      wzdm: row['存货编码'] ?? '', ckdm: row['仓库编码'] ?? '', lot: lot || '', qty: Number(qty) || 0,
      panel: panelCode.value,
    })
    if (mcDetail.value[id]) {
      mcDetail.value[id]['预警'] = { ...(mcDetail.value[id]['预警'] || {}), [lot]: Number(qty) || 0 }
    }
    ElMessage.success(tt('预警数量已保存'))
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('保存预警数量失败'))
  }
}

// ---------- 按钮栏「统一预警」弹窗(用户 2026-10-15 当日改口径)----------
// 口径原话:「统一预警是对所有数据的,要放在按钮栏那里,点击给弹窗」。
// 作用域 = /api/stock/warn/setAllData:**不按物料过滤**;左栏勾了仓库 ⇒ 只刷该仓库,没勾 ⇒ 整张 kucun。
// 服务端闸门 = requireWarnConfig(warn 词;普通用户 403),本处先判一次只是为了少跑一趟请求。
const warnAllVisible = ref(false)
/** 弹窗里的「预警数量」输入值(null = 未填) */
const warnAllQty = ref(null)
const warnAllSaving = ref(false)

/** 打开弹窗(工具条动作分支调用):每次打开都清成未填,免得带入上次的值 */
function openWarnAll() {
  if (!canConfigWarnHere.value) { ElMessage.warning(tt('无「预警配置」权限')); return }
  warnAllQty.value = null
  warnAllVisible.value = true
}

/** 关闭弹窗(取消/右上角 ×):清输入值 */
function closeWarnAll() {
  warnAllVisible.value = false
  warnAllQty.value = null
}

/**
 * 提交全量统一预警 ⇒ POST /api/stock/warn/setAllData。
 * 左栏勾了仓库就带 ckdm(只作用该仓库),没勾就不带(= 所有数据)。
 * 成功后:提示带**更新行数** ⇒ 关弹窗 ⇒ load() 刷列表 ⇒ 清 mcDetail
 * (展开缓存里带着每批次的预警数字,必须重拉,否则展开看到的还是旧值)。
 */
async function warnAllSubmit() {
  if (!canConfigWarnHere.value) { ElMessage.warning(tt('无「预警配置」权限')); return }
  const v = warnAllQty.value
  if (v === null || v === undefined || v === '') { ElMessage.warning(tt('请填写预警数量')); return }
  const ck = String(whDockSelected.value || '')   // 空 = 全部数据
  warnAllSaving.value = true
  try {
    const res = await request.post('/stock/warn/setAllData', {
      warnQty: Number(v) || 0, ckdm: ck, panel: panelCode.value,
    })
    const n = res?.data?.['更新行数'] ?? 0
    ElMessage.success(`${tt('已统一设置预警数量')}(${tt('更新行数')} ${n})`)
    closeWarnAll()
    mcDetail.value = {}   // 展开缓存里的「预警」map 是旧值 ⇒ 丢掉重拉(下次展开即新值)
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('统一设置预警数量失败'))
  } finally {
    warnAllSaving.value = false
  }
}

function mcBatchGroups(id) {
  const rows = mcDetail.value?.[id]?.['单据明细'] || []
  const map = new Map()
  for (const r of rows) {
    const key = String(r['批号'] ?? '')
    if (!map.has(key)) map.set(key, { 批次号: key, 月结数量: 0, 当月单据数: 0, 当月合计: 0, 余额: 0, 单据: [] })
    const g = map.get(key)
    const qty = Number(r['数量'] || 0)
    g.单据.push(r)
    g.余额 += qty
    if (String(r['单据类型'] || '').includes('月结')) g.月结数量 += qty
    else { g.当月单据数 += 1; g.当月合计 += qty }
  }
  return [...map.values()].sort((a, b) => String(a.批次号).localeCompare(String(b.批次号), 'zh'))
}

async function onMcExpand(row, expanded) {
  if (!isStockDetail.value || !row) return
  const rows = Array.isArray(expanded) ? expanded : (expanded ? [row] : [])
  if (!rows.some((r) => r && r.id === row.id)) return   // 收起事件不拉数据
  await loadMcDetail(row)
}

/**
 * 拉/复用「某行 → 该 (物料,仓库) 的月结明细」:命中缓存即返回。
 * 需要强制刷新时由调用方先清缓存(`delete mcDetail.value[id]` / `mcDetail.value = {}`)——
 * 例如弹窗里的全量统一预警提交后(展开缓存里带旧预警数字,见 warnAllSubmit)。
 */
async function loadMcDetail(row) {
  if (!isStockDetail.value || !row) return
  if (mcDetail.value[row.id]) return          // 命中缓存
  mcDetailLoading.value[row.id] = true
  try {
    const res = await request.get('/stock/monthClose/detail', {
      params: {
        // 展开看**当前月**的单据(用户 2026-10-15 口径):
        //   月结后,当月列表里就会带着「2026-09月结」这样的结转单据(它就是当月期初);
        //   当月还没月结时,列出的就是当月正常单据。
        // ⚠ 不传 lot:报表一行 = 一个 (仓库编码, 存货编码)(批号已合并)⇒ 该物料该仓**所有批次**一起陈列,
        //   单据明细里带 `批号` 列(2026-10-15 第四轮口径)。
        period: mcStatus.value?.['当前期间'] || '',
        wzdm: row['存货编码'] ?? '',
        ckdm: row['仓库编码'] ?? '',
      },
    })
    mcDetail.value[row.id] = res?.data || {}
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('加载月结明细失败'))
    mcDetail.value[row.id] = { 期间: '-', 期间状态: '-', 入库明细: [], 出库明细: [], 结转行: [] }
  } finally {
    mcDetailLoading.value[row.id] = false
  }
}

// ---------- 新增库存(库存状况):存货/仓库按编码绑定基础档案,期初现存量+预警数量 ----------
const stockAddVisible = ref(false)
const stockAdding = ref(false)
const stockAddForm = reactive({ 存货编码: '', 仓库: '', 批号: '', 入库日期: '', 现存量: 0, 预警数量: null })
/**
 * 历史送货单打印(2026-12-15 第二轮用户口径「做成一个按钮跳转的形式」):
 * 「供应商采购打印」工具栏那颗按钮 → 跳到独立页 /scm/supplierDeliveryNotes
 * (按送货单查历史、勾一批一起打材料码)。不是新面板,所以直接用 router.push。
 */
function gotoSupplierDeliveryNotes() {
  router.push('/scm/supplierDeliveryNotes')
}
function openStockAdd() {
  stockAddForm['存货编码'] = ''
  stockAddForm['仓库'] = ''
  stockAddForm['批号'] = ''
  stockAddForm['入库日期'] = todayStr()
  stockAddForm['现存量'] = 0
  stockAddForm['预警数量'] = 50
  stockAddVisible.value = true
}
async function submitStockAdd() {
  stockAdding.value = true
  try {
    await engine.callButton({
      panelCode: 'STOCK_STATUS',
      buttonName: '新增库存',
      formData: { ...stockAddForm, 预警数量: stockAddForm['预警数量'] ?? '' },
      buttonParam: {},
    })
    ElMessage.success(tt('库存已新增'))
    stockAddVisible.value = false
    load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('新增失败'))
  } finally {
    stockAdding.value = false
  }
}

// ---------- 预警数量行内编辑(库存状况):点击变输入框,回车/失焦保存,Esc 取消 ----------
// 权限(2026-10-15 用户改口径):库存状况**不吃 warn 词**,恢复原样 —— 前端不做 warn 判定,
// 服务端按 add/modify 在 /px/callButton(ButtonService.updateStockWarn)侧校验。
const warnEdit = reactive({ id: null, value: null })
const warnEditRef = ref(null)
watch(() => warnEdit.id, async (v) => {
  if (v == null) return
  await nextTick()
  const el = warnEditRef.value
  if (el && typeof el.focus === 'function') el.focus()
})
function startWarnEdit(row) {
  warnEdit.id = row.id
  warnEdit.value = row['预警数量'] == null || row['预警数量'] === '' ? null : Number(row['预警数量'])
}
async function saveWarnEdit() {
  if (warnEdit.id == null) return
  const id = warnEdit.id
  const val = warnEdit.value
  warnEdit.id = null
  try {
    await engine.callButton({
      panelCode: 'STOCK_STATUS',
      buttonName: '更新预警数量',
      formData: { id, 预警数量: val == null ? '' : String(val) },
      buttonParam: {},
    })
    const row = (reportList.value || list.value).find((r) => r.id === id)
    if (row) row['预警数量'] = val == null ? null : val
    ElMessage.success(tt('预警数量已更新'))
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('更新失败'))
    load()
  }
}

async function applyDocQuery(confirmed = false) {
  if (isRdEditPanel(panelCode.value) && confirmed !== true && hasUnsavedChanges()) {
    docQueryVisible.value = false
    return guardPageAction(() => applyDocQuery(true))
  }
  // 产品文件列表(单单据 + 矩阵):「查询单据」改成**按产品编号筛矩阵行**(2026-09-30 用户口径)——
  // 该面板库里只有 1 张单据(PDL-0001),对单据做模糊/归档时间查询必然"查无可查"。
  if (isProdDocMatrix.value) {
    if (docQueryNo.value.trim()) setProdDocFilter([{ field: '产品编号', value: docQueryNo.value }])
    else clearProdDocFilter()
    docQueryVisible.value = false
    const n = prodDocFilteredRows.value.length
    if (n) ElMessage.success(`${tt('筛选到')} ${n} ${tt('个产品')}`)
    else ElMessage.warning(tt('未筛选到匹配的产品'))
    return
  }
  condition['_docNo'] = docQueryNo.value || ''
  const r = docQueryRange.value || []
  condition['_archFrom'] = r[0] || ''
  condition['_archTo'] = r[1] || ''
  docQueryVisible.value = false
  query.pageNo = 1
  curIdx.value = 0
  await load()
  if (!list.value.length) {
    // 零匹配:自动恢复全部单据,避免停留在空白视图
    delete condition['_docNo']
    delete condition['_archFrom']
    delete condition['_archTo']
    ElMessage.warning(tt('未查询到匹配单据，已恢复全部单据'))
    await load()
    return
  }
  const firstNo = list.value[0]?.['单据编号'] || list.value[0]?.['编号'] || ''
  ElMessage.success(`${tt('查询到')} ${total.value} ${tt('张')}，${tt('已跳转到')}：${firstNo}`)
}

function clearDocQuery() {
  docQueryNo.value = ''
  docQueryRange.value = null
  if (isProdDocMatrix.value) {
    clearProdDocFilter()
    docQueryVisible.value = false
    return
  }
  delete condition['_docNo']
  delete condition['_archFrom']
  delete condition['_archTo']
  docQueryVisible.value = false
  search()
}

// ---------- 产品文件列表(RD_PROD_DOCLIST)专用:侧栏搜索改为**筛矩阵行** ----------
// 该面板是「单单据 + 矩阵」:库里只有 1 张单据,内容是表格里的产品行。对单据做文档查询
// (模糊搜索/查询单据/单据预览)在这面板等于不可用 —— 2026-09-30 用户口径:三个入口都改成对
// **矩阵里的产品行**筛选;判定在 core/prod/prodDocSearch.js(纯函数 + 单测)。
const prodDocRows = ref([])
const prodDocCols = ref([])
/** 生效中的行筛选({conditions, valid});经 :filter 下发给 ProdDocListSheet */
const prodDocFilter = ref(null)
function onProdDocRows(rows, cols) {
  prodDocRows.value = Array.isArray(rows) ? rows : []
  prodDocCols.value = Array.isArray(cols) ? cols : []
}
function setProdDocFilter(rows) {
  const built = buildProdDocFilter(rows)
  prodDocFilter.value = built.valid ? built : null
  return built
}
function clearProdDocFilter() {
  prodDocFilter.value = null
}
const prodDocFilteredRows = computed(() => filterProdDocRows(prodDocRows.value, prodDocCols.value, prodDocFilter.value))

// ---------- 文书侧栏「模糊搜索」:字段+内容(可加多条件 AND) → 查找 → 单条跳转/多条出清单 ----------
// 复用现有查询:具体字段 → condition[字段](后端 LIKE '%值%';明细字段走 EXISTS 行匹配),
// 「全部字段」→ keyword(后端在表头+明细全部字段 OR 模糊)。零后端改动。
const fuzzyMode = ref(false)
const fuzzyRows = ref([{ field: '', value: '' }])
const fuzzySearched = ref(false)
const fuzzyApplied = ref(null) // 生效中的条件 {condition, keyword, valid}
let fuzzyPrevPageSize = null
const curDocNo = computed(() => String(cur.value?.['单据编号'] || cur.value?.['编号'] || ''))

/** 字段下拉:全部字段 / 表头字段 / 明细字段(值=字段中文标签,后端按标签映射列)
 *  ⚠ 产品文件列表(单单据 + 矩阵)走另一套:字段 = 矩阵列(产品编号/是否受控/受控日期/状态(任一文件)) */
const fuzzyFieldGroups = computed(() => {
  const cfg = cfgCache.value
  const header = (headerFields.value || []).map((f) => headerFieldKey(f)).filter(Boolean)
  const seen = new Set(header)
  const detail = []
  for (const tab of cfg?.detail?.tabs || []) {
    for (const f of tab.fields || []) {
      const key = f.dataName || f.code
      if (!key || seen.has(key) || f.hidden) continue
      seen.add(key)
      detail.push(key)
    }
  }
  const groups = [{ label: tt('全部字段'), options: [{ value: ALL_FIELDS, label: tt('任意字段') }] }]
  if (isProdDocMatrix.value) {
    // 矩阵面板:字段清单 = 表格自己的列(+「状态（任一文件）」这个横跨 4 个状态格的检索口径)
    groups.push({ label: tt('矩阵列'), options: PROD_DOC_FIELD_OPTIONS.map((k) => ({ value: k, label: tt(k) })) })
    return groups
  }
  if (header.length) groups.push({ label: tt('表头字段'), options: header.map((k) => ({ value: k, label: tt(k) })) })
  if (detail.length) groups.push({ label: tt('明细字段'), options: detail.map((k) => ({ value: k, label: tt(k) })) })
  return groups
})

/** 结果清单:直接取当前已加载列表(查找后列表本身就是命中集合)
 *  ⚠ 矩阵面板的结果 = **产品行**(不是单据行) */
const fuzzyResultRows = computed(() => {
  if (isProdDocMatrix.value) {
    return prodDocFilteredRows.value.map((row) => ({
      no: String(row['产品编号'] || ''),
      date: String(row['受控日期'] || ''),
      status: `${row['doneCount'] ?? 0}/${row['totalCount'] ?? prodDocCols.value.length}`,
      row,
    }))
  }
  return (list.value || []).map((row) => ({
    no: String(row['单据编号'] || row['编号'] || ''),
    date: String(row['单据日期'] || ''),
    status: String(row['单据状态'] || ''),
    row,
  }))
})

function openFuzzy() {
  fuzzyMode.value = true
  if (!fuzzyRows.value.length) fuzzyRows.value = [{ field: '', value: '' }]
}
function addFuzzyRow() {
  fuzzyRows.value.push({ field: '', value: '' })
}
function removeFuzzyRow(index) {
  fuzzyRows.value.splice(index, 1)
  if (!fuzzyRows.value.length) addFuzzyRow()
}
async function closeFuzzy(confirmed = false) {
  if (isRdEditPanel(panelCode.value) && confirmed !== true && hasUnsavedChanges()) {
    return guardPageAction(() => closeFuzzy(true))
  }
  fuzzyMode.value = false
  fuzzyRows.value = [{ field: '', value: '' }]
  fuzzySearched.value = false
  fuzzyApplied.value = null
  // 矩阵面板:关掉搜索面板 = 连行筛选一起清掉(回到全表)
  if (isProdDocMatrix.value) {
    clearProdDocFilter()
    return
  }
  if (fuzzyPrevPageSize) { query.pageSize = fuzzyPrevPageSize; fuzzyPrevPageSize = null }
  query.pageNo = 1
  curIdx.value = 0
  await load()
}
async function runFuzzySearch(confirmed = false) {
  if (isRdEditPanel(panelCode.value) && confirmed !== true && hasUnsavedChanges()) {
    return guardPageAction(() => runFuzzySearch(true))
  }
  // 产品文件列表:对**矩阵行**筛选(不跑单据查询 —— 该面板只有 1 张单,查单据必然"查无可查")
  if (isProdDocMatrix.value) {
    const built = setProdDocFilter(fuzzyRows.value)
    if (!built.valid) {
      ElMessage.warning(tt('请先填写字段和内容'))
      return
    }
    fuzzySearched.value = true
    const n = prodDocFilteredRows.value.length
    if (!n) ElMessage.warning(tt('未找到匹配的产品'))
    else ElMessage.success(`${tt('找到')} ${n} ${tt('个产品')}`)
    return
  }
  const built = buildFuzzyQuery(fuzzyRows.value)
  if (!built.valid) {
    ElMessage.warning(tt('请先填写字段和内容'))
    return
  }
  if (fuzzyPrevPageSize === null) fuzzyPrevPageSize = query.pageSize
  fuzzyApplied.value = built
  query.pageSize = 200 // 模糊搜索一次取够,结果清单要能列全
  query.pageNo = 1
  curIdx.value = 0
  await load()
  fuzzySearched.value = true
  if (!total.value) {
    ElMessage.warning(tt('未找到匹配单据'))
    return
  }
  if (total.value === 1) {
    ElMessage.success(`${tt('已跳转到')}：${fuzzyResultRows.value[0]?.no || ''}`)
    return
  }
  // 结果清单一次最多取 200 张(pageSize=200):命中更多时必须讲清"共命中 N 张、仅列前 M 张",
  // 否则「共 N 张」与清单实际条数不符(2026-09-20 修)
  const shown = list.value.length
  if (total.value > shown) ElMessage.warning(tt('找到 {n} 张单据，清单仅列出前 {m} 张').replace('{n}', total.value).replace('{m}', shown))
  else ElMessage.success(`${tt('找到')} ${total.value} ${tt('张单据')}，${tt('点清单切换查看')}`)
}
/** 点结果行 = 切换当前单据(走既有离开守卫:草稿未保存会提示)
 *  ⚠ 矩阵面板:结果是**产品行**,点它 = 把筛选收窄到该产品(表格随即只剩这一行) */
async function openFuzzyResult(r) {
  if (isProdDocMatrix.value) {
    setProdDocFilter([{ field: '产品编号', value: String(r.no || '') }])
    return
  }
  const index = list.value.indexOf(r.row)
  if (index >= 0) await guardDocSwitch(index)
}
// ---------- 文书侧栏「单据预览查找」:全量单据卡片(编号/状态/日期+前4个非空业务字段摘要) ----------
// 与模糊搜索同源取数(pageSize 拉到 200 一次取全),关键字客户端筛选;点卡片即跳转,文件档案查看效果。零后端改动。
const previewMode = ref(false)
const previewKw = ref('')
/**
 * 「单据预览」= **替换右侧操作栏**（2026-11-13 用户口径定稿）。
 *
 * <p>用户原话：「把侧边栏换成右边展开，使用的时候替换右边栏，要有返回按钮」。</p>
 *
 * <p>演进史（每一步都是用户纠正的，别再往回改）：
 * ① 窄侧栏卡片列表 —— 一列 3~4 张，扫得慢；
 * ② 弹窗浮层横向多列 —— 「应该是侧边栏展开的形式而不是弹窗」；
 * ③ 左侧 DocSelectRail 表格 —— 「把侧边栏换成右边展开」；
 * ④ **现在**：点「单据预览」→ 右侧操作栏整体换成预览面板（表格列表 + 「← 返回」），
 *    点返回或再点「单据预览」→ 恢复原来的操作按钮栏。两者**互斥替换**，不叠在一起。</p>
 */
const PREVIEW_SIDE_PANELS = new Set(['RD_PROD_INFO', 'RD_APPROVAL'])
/**
 * 走**全屏**单据预览的面板（2026-11-20 用户口径：研发管理**全部面板**统一）。
 *
 * <p>用户原话：「现在所有的研发模块的单据预览全部做成和立项申请和产品信息表类似的单据查询界面」。</p>
 *
 * <p>判定规则 = {@link isFullPreviewPanel}（core/panel/docPreview）：panelCode 以 RD_ 开头。
 * 为什么不用后端 yj_panel.module_group：它确实存在且研发管理 32 张全是 RD_ 前缀（2026-11-20 查库核对），
 * 但前端面板配置 metadata **不下发 moduleGroup**（只有 panelCode/panelName/panelCategory…），
 * 要用它得先改后端契约；RD_ 前缀在本库与 module_group 一一对应 ⇒ 取零后端改动、更可靠的那条。
 * 详细证据与唯一例外（RD_PROD_DOCLIST 是产品矩阵预览，不是单据）见 docPreview.js 同名函数注释。</p>
 */
const canFullPreview = computed(() => isFullPreviewPanel(panelCode.value))
/**
 * 右栏窄预览（2026-11-13 的形态）：只在**非全屏**面板上生效。
 *
 * <p>2026-11-20 起 RD_* 一律走全屏 —— RD_PROD_INFO/RD_APPROVAL 也包含在内，
 * 若这里不排除它们，同一颗按钮就会在"全屏 / 右栏"两套预览之间并存（用户口径要求避免）。
 * 其它模块（品质/供应链/WMS）本来就不在这个登记表里，行为一个字不动。</p>
 */
const canPreviewSide = computed(() => !canFullPreview.value && PREVIEW_SIDE_PANELS.has(String(panelCode.value)))
/** 样品模块两张单（侧边栏「单据预览」统一叫「样品查询」，2026-11-23） */
const SAMPLE_PANELS = new Set(['RD_SAMPLE_EXT', 'RD_SAMPLE_ND'])

/**
 * 「单据预览」按钮/浮层的**按面板命名**（2026-11-24 销售问题汇总）：
 *   产品信息表 P11「改为：产品搜索」、P12 预览页标题「改为：产品信息查询」；
 *   立项申请  P16/P17「改为：立项查询」（按钮与标题同名）。
 * 未登记的面板仍叫「单据预览」—— 其它 20 多个面板的文案一个字不动。
 */
const previewBtnLabel = computed(() => {
  const p = String(panelCode.value)
  if (p === 'RD_PROD_INFO') return '产品搜索'
  if (p === 'RD_APPROVAL') return '立项查询'
  // 2026-11-23 用户口径：「样品模块的侧边栏的单据预览改名为样品查询」
  //   样品模块两张单（外部开发 / 外部非开发）统一叫「样品查询」。
  if (SAMPLE_PANELS.has(p)) return '样品查询'
  return '单据预览'
})
/** 全屏预览浮层的标题（产品信息查询 / 立项查询 / 单据预览） */
const previewOverlayTitle = computed(() => {
  const p = String(panelCode.value)
  if (p === 'RD_PROD_INFO') return '产品信息查询'
  if (p === 'RD_APPROVAL') return '立项查询'
  // 与按钮同名（同 立项查询 的做法）：样品模块的浮层标题也叫「样品查询」。
  if (SAMPLE_PANELS.has(p)) return '样品查询'
  return '单据预览'
})
/** 全屏预览浮层是否打开 */
const approvalPreviewOpen = ref(false)
const previewBaseQuery = shallowRef({})
/** 当前登录人姓名（用于「只看我申请的」判据） */
const myApplicantName = computed(() => String(user.realName || '').trim())
/**
 * 全屏预览的「归属人」字段（2026-11-20 改为**按面板探测**，不再按面板写死）。
 *
 * <p>候选顺序见 core/panel/docPreview.PREVIEW_OWNER_CANDIDATES：立项=申请立项人、
 * 产品信息表=编辑人、样品单=申请、产品变更=申请人、实施计划=负责人、数据记录表=测试负责人、
 * 工艺清单=表单管理人…；一个都没有 ⇒ 创建人（列表行的「发起人」，见 PREVIEW_OWNER_FALLBACK）。</p>
 *
 * <p>字段来源 = 面板配置的 dataSchema.fields（后端按 yj_field 的**表头行**下发，含隐藏列）——
 * 不能用 list 行反推：行里只带非空值，某张单没填就探测不到那一步。</p>
 */
const previewOwnerKey = computed(() => resolvePreviewOwnerKey(cfgCache.value?.dataSchema?.fields || []))
/** 全屏预览副标题里的面板名 */
const previewSubject = computed(() => tt(String(panelName.value || '')))
/** 右栏是否处于「单据预览」态 */
const previewInSide = ref(false)
/**
 * 「单据预览」入口的**唯一分派**（2026-11-20）：
 *   全屏（RD_*）→ 右栏窄预览（历史形态，当前只有非 RD 面板会命中）→ 老卡片预览。
 *
 * <p>为什么全屏必须排在最前：RD_PROD_INFO/RD_APPROVAL 同时登记在 PREVIEW_SIDE_PANELS 里，
 * 不先判就会两套预览并存（用户口径「避免两套并存」）。</p>
 */
async function openPreviewEntry() {
  if (canFullPreview.value) { await openApprovalPreview(); return }
  if (canPreviewSide.value) { await openSidePreview(); return }
  await openDocPreview()
}
/**
 * 打开右栏预览。取数口径与 openDocPreview 一致（pageSize 拉到 200 一次取全、客户端筛选），
 * 但**不走 previewMode** —— previewMode 是"把左栏/整页切走"的老预览态，这里只替换右栏内容。
 */
async function openSidePreview() {
  if (canPreviewSide.value && previewInSide.value) { closeSidePreview(); return }
  previewKw.value = ''
  previewInSide.value = true
  sideCollapsed.value = false
  if (previewPrevPageSize === null) previewPrevPageSize = query.pageSize
  query.pageSize = 200
  query.pageNo = 1
  curIdx.value = 0
  await load()
}
// 预览独立分页。打开时只复制已生效的主列表条件，不切换当前纸面。
function openApprovalPreview() {
  const fuzzy = fuzzyApplied.value?.valid ? fuzzyApplied.value : null
  previewBaseQuery.value = {
    condition: { ...condition, ...fuzzy?.condition },
    keyword: query.keyword || fuzzy?.keyword || '',
    advFilters: activeAdvFilters.value.map(({ field, op, value }) => ({ field, op, value })),
  }
  approvalPreviewOpen.value = true
}

function closeApprovalPreview() {
  approvalPreviewOpen.value = false
}

// 预览和主列表排序、条件可能不同，不能用预览行号推算目标页。
async function jumpToApprovalDoc(row) {
  const no = docNoOf(row)
  const code = panelCode.value
  closeApprovalPreview()
  if (!no || no === docNoOf(cur.value)) return
  await guardPageAction(async () => {
    if (code !== panelCode.value || loading.value) return
    const index = findDocIndex(list.value, no)
    if (index >= 0) { curIdx.value = index; return }
    loading.value = true
    const prior = cur.value
    try {
      const target = await fetchPreviewTarget(engine.queryFormDataList, code, no)
      if (code !== panelCode.value || cur.value !== prior) return
      if (!target) return ElMessage.warning(tt('未找到该单据（可能已作废或没有查看权限）'))
      query.pageNo = 1
      curIdx.value = 0
      list.value = [target]
      total.value = 1
      refreshRefModes()
    } catch (e) { ElMessage.error(engine.errMsg(e) || tt('加载失败')) }
    finally { loading.value = false }
  })
}

/** 返回：恢复右侧操作栏（操作按钮原样回来） */
function closeSidePreview() {
  previewInSide.value = false
  previewKw.value = ''
}
let previewPrevPageSize = null
/**
 * 摘要内容 = 纯函数 core/panel/docPreview.js 的口径（2026-11-11 用户口径：
 * 「立项申请的单据预览做成和销售订单左侧栏类似，显示最主要的信息方便去查找对应单据」）：
 *   · 登记过摘要字段的面板（立项申请 = 客户名/项目等级）⇒ 只出这几个、不带标签、与日期同行；
 *   · 其余面板 ⇒ 前 4 个非空业务字段、带标签（与改前逐字一致）。
 * 口径与断言都在 docPreview.test.js，这里只负责把表头字段定义喂进去。
 */
function previewSummaryFor(row) {
  return previewSummaryOf({
    row,
    fields: headerFields.value || [],
    keyOf: (f) => headerFieldKey(f),
    panelCode: panelCode.value,
  })
}
const previewCards = computed(() => {
  // 产品文件列表:卡片 = **产品行**(编号 + 受控 + 4 个文件各自的状态),不是单据卡片
  if (isProdDocMatrix.value) {
    const kw = previewKw.value.trim().toLowerCase()
    return prodDocFilteredRows.value.map((row) => {
      // 卡片字段 = 4 个文件各自的状态:label 走 tt('文件N'),value = 文件名 + 状态(都过 tt(),
      // 面板名/状态值本身在翻译表里有词条;拼串不整串丢进 tt(),否则会机翻出无意义词条)
      const fields = prodDocCols.value.map((c, i) => ({
        label: `文件${i + 1}`,
        value: `${tt(c.panelName)}：${tt(String(row?.cells?.[c.panelCode] || '—'))}`,
      }))
      const no = String(row['产品编号'] || '')
      const hit = !kw || no.toLowerCase().includes(kw)
        || fields.some((x) => x.value.toLowerCase().includes(kw))
        || prodDocCols.value.some((c) => String(row?.cells?.[c.panelCode] || '').toLowerCase().includes(kw))
      return { no, date: String(row['受控日期'] || ''), status: String(row['是否受控'] || ''), fields, hit, row }
    }).filter((c) => c.hit)
  }
  return (list.value || []).map((row) => {
    const no = String(row['单据编号'] || row['编号'] || '')
    const sum = previewSummaryFor(row)
    const kw = previewKw.value.trim().toLowerCase()
    // 2026-11-24 销售问题汇总 P7：「搜索还是一样的问题，要跟产品信息和立项申请一样的搜索」——
    //   侧栏「单据预览查找」原来只匹配**单号 + 摘要里的几个字段**，样品单想按客户/规格找单就搜不到。
    //   改成整行字段一起匹配（与列表页模糊搜索、全屏预览搜索同一口径）。
    const rowHay = Object.keys(row || {})
      .filter((k) => k !== 'detail')
      .map((k) => { const v = row[k]; return v === null || v === undefined ? '' : String(v).toLowerCase() })
      .join(' ')
    const hit = !kw || no.toLowerCase().includes(kw) || rowHay.includes(kw)
    return {
      no,
      date: String(row['单据日期'] || ''),
      status: String(row['单据状态'] || ''),
      fields: sum.compact ? [] : sum.items,
      summary: sum.compact ? previewLineText(sum) : '',
      hit,
      row,
    }
  }).filter((c) => c.hit)
})
/** 打开「产品文件流程管控」独立页(2026-11-11):与 ProgressControlSheet.openDoc 同一套地址拼法 */
function openProductFlow() {
  const url = `${window.location.origin}${window.location.pathname}#/rd/productFlow`
  window.open(url, '_blank')
}

async function openDocPreview() {
  if (fuzzyMode.value) { // 与模糊搜索互斥:模糊条件失效,pageSize 直接接管
    fuzzyMode.value = false
    fuzzySearched.value = false
    fuzzyApplied.value = null
    fuzzyPrevPageSize = null
  }
  previewMode.value = true
  previewKw.value = ''
  // 矩阵面板:卡片来自矩阵行,不跑单据查询(该面板只有 1 张单)
  if (isProdDocMatrix.value) return
  if (previewPrevPageSize === null) previewPrevPageSize = query.pageSize
  query.pageSize = 200
  query.pageNo = 1
  curIdx.value = 0
  await load()
}
async function closeDocPreview() {
  previewMode.value = false
  previewKw.value = ''
  if (isProdDocMatrix.value) return
  if (previewPrevPageSize !== null) { query.pageSize = previewPrevPageSize; previewPrevPageSize = null }
  query.pageNo = 1
  curIdx.value = 0
  await load()
}
async function openPreviewCard(c) {
  // 矩阵面板:点产品卡 = 把筛选收窄到该产品
  if (isProdDocMatrix.value) {
    setProdDocFilter([{ field: '产品编号', value: String(c.no || '') }])
    return
  }
  const index = list.value.indexOf(c.row)
  if (index >= 0) await guardDocSwitch(index)
}
/** 文书归档面板(保存即归档):修改闭环按钮组的显隐开关,真源后端 metadata.docArchive */
const isDocArchivePanel = computed(() => !!cfgCache.value?.metadata?.docArchive)
/**
 * 自助维护型面板(物料清单 WLBOM):**保存即归档**,但归档后侧栏给一个「修改」按钮
 * 直接退回草稿(不走申请修改/审批)。
 * 真源 = 后端 ButtonService.SELF_MAINTAINED_PANELS,经 metadata.selfMaintained 下发。
 */
const isSelfMaintainedPanel = computed(() => !!cfgCache.value?.metadata?.selfMaintained)
/**
 * 侧栏是否放出「修改记录」按钮:文书归档面板一族(isDocArchivePanel)照旧;
 * 检验目录(QC_CATALOG)不是归档面板,但其「修改」动作会把「已完成检验」回弹并写 yj_doc_modify_log
 * (2026-09-22 用户口径:修改记录要放在按钮栏处),故一并放开。
 */
// 2026-11-06:外部开发样品申请单也要有「修改记录」——用户口径「有一个修改记录记录谁修改的什么时候」。
// 它不是 docArchive 一族(不走申请修改闭环),但直接修改这条路径同样写 yj_doc_modify_log,
// 后端 `修改记录` 动作(modifyHistory)对任何面板都可用,所以这里放开入口即可。
const isModLogPanel = computed(() => isDocArchivePanel.value
  || ['QC_CATALOG', 'QC_SELF_CATALOG'].includes(String(panelCode.value))
  || String(panelCode.value) === 'RD_SAMPLE_EXT')
/** 品质单据等标准流文书面板:非文件类(保存不自动提交审批),侧栏需显式审批动作组 */
const isStandardFlowSheet = computed(() => Object.prototype.hasOwnProperty.call(qcSheetCfgs, String(panelCode.value)))
/**
 * 侧栏是否放出「提交审批 / 审批通过 / 审批驳回 / 弃审 / 审批情况」按钮组:
 * 标准流文书面板(特采单等)照旧;检验数据记录(QC_INSP_REC)虽走归档一族(保存即归档),
 * 但用户口径要求有明确的审批与审批通过按钮,故一并放开。
 * 测试申请单(RD_DOM_TEST,2026-09-30 用户口径)同 QC_INSP_REC 口径:它也是归档一族
 * (保存=普通用户自动送审 / 管理员直接归档),此前审批动作只藏在「申请修改」组的下拉里,
 * 用户要求把动作组直接放出来 —— 归档闭环本身不动(「申请修改/修改记录」照旧保留)。
 * 出厂检验报告(QC_OQC_REPORT,2026-11-04 用户口径「检验员=编制 / 审核=一级审批人 / 批准=超级管理员」):
 * 并入质量单据两级审批(L2_DOC_PANELS)⇒ 侧栏必须放出「提交审批」与「弃审」(此前只有管理员直审,
 * 直审已按后端 ADMIN_L2_PANELS 撤掉)。它的纸面由 QcOqcSheet 接管、不在 qcSheetCfgs 里,故单独登记;
 * 这里只管**显示**,每个动作能不能点/能不能落地仍由 isDisabled + 后端 ButtonService 裁决。
 *
 * ⚠ 2026-11-06(承接用户口径「制程/首件检验单接入质量单据两级审批」):
 *   制程检验单(QC_PROC_INSP)/首件检验单(QC_FIRST_INSP)同批并入(L2_DOC_PANELS),纸面表尾
 *   由「检验人|审核人」扩成「检验人|审核人|批准」⇒ 侧栏必须给出「提交审批/审批通过/审批驳回/审批情况」
 *   (此前这两张单只有管理员直审入口,没有提交审批这一步)。后端权威清单 = ButtonService.QC_DOC_PREPARER
 *   (= ADMIN_L2_PANELS);**两处必须同步**,否则会出现"前端给了按钮、后端按直审/非两级审批拒掉"的错位。
 *
 * ⚠ 2026-11-24(取代上面 11-06 段):用户口径「没有二级审核,只需要审核人就行,去掉批准人」——
 *   首件检验单纸面表尾去掉 2026-11-06 补的第四格「批准」(QcFirstInspSheet.vue / firstInspExport.js /
 *   reports/qc_first_insp.jrxml 三处同步),表尾回到「检验结果|检验人|审核人」。
 *   审批形态本身 2026-11-09 起就是**单级**(SINGLE_LEVEL_INSP_PANELS:提交审批 → 审批通过 → 已审核),
 *   L2_DOC_PANELS 里早已不含这两张单 ⇒ 这里只改注释,按钮组不变。
 */
const hasApprovalBtns = computed(() => isStandardFlowSheet.value
  || String(panelCode.value) === 'QC_INSP_REC'
  // 自制报告与外购报告共用审批按钮，采购入库由来料检验单驱动。
  || (String(panelCode.value) === 'QC_SELF_INSP_REC' && !blockedSelfAction('审核'))
  || String(panelCode.value) === 'QC_OQC_REPORT'
  || String(panelCode.value) === 'QC_PROC_INSP'
  || String(panelCode.value) === 'QC_FIRST_INSP'
  // 出货检验表观(2026-11-13 用户口径「为当前的出货检验表观增加审批流程」):
  //   与出货检验功能同形(单级审批:提交审批 → 审批通过 = 已审核 → 弃审回草稿),后端
  //   ButtonService.SINGLE_LEVEL_INSP_PANELS 同批登记;这里只管显示,能否点由 isDisabled + 后端裁决。
  || String(panelCode.value) === 'QC_ASM_INSP'
  || String(panelCode.value) === 'RD_DOM_TEST'
  // 开发样品申请单（2026-11-06 用户口径「里面的对应流程已经给出了，把这个流程也跑通」）：
  //   外部单 提交 → 审核时回填配方 → 已审核。
  // 只放开**显示**：能不能点仍由 isDisabled(状态×身份) + 后端 ButtonService 裁决。
  || String(panelCode.value) === 'RD_SAMPLE_EXT'
  // 外部-非开发样品申请单（2026-11-18 用户口径「加上审批流，要有提交然后审批，一级审批就行」）：
  //   走**通用单级审批**（草稿 → 提交审批 → 审批中 → 审批通过 → 已审核 → 弃审回草稿），
  //   **不**登记进 TWO_LEVEL_PANELS；纸面只有「申请 / 审核」两格，
  //   提交写申请、单级通过写审核（后端 SAMPLE_SIGN_COLUMNS 的槽位映射）。
  || String(panelCode.value) === 'RD_SAMPLE_ND'
  // 检验委托单(INSP_COMMISSION,2026-11-15 用户口径「需要完成基础的审批流程」):
  //   走**通用单级审批**(草稿 → 提交审批 → 审批中 → 审批通过 → 已审核 → 弃审 → 草稿),
  //   不进 ADMIN_L2_PANELS(两级)/ 不进 SINGLE_LEVEL_INSP_PANELS(那两张的编制格是「检验员」),
  //   后端零改动;审批权 = yj_role_panel.can_approve(迁移里照 QC_INSP 授权,4 个质量角色可审批)。
  || String(panelCode.value) === 'INSP_COMMISSION'
  // 成型车间巡线记录表(2026-11-20 用户第 5 条「为当前页面增加一级审批流程」):
  //   与首件/制程/出货检验表观同形 —— 单级审批(提交审批 → 审批通过 = 已审核 → 弃审 → 草稿),
  //   后端已在 ButtonService.SINGLE_LEVEL_INSP_PANELS 登记(编制格 = 巡线人员)。
  //   ⚠ 2026-11-17 那次只登记了后端、前端名单漏了 ⇒ 侧栏压根没有「提交审批」按钮,
  //     用户看到的就是"没有审批流"。两处必须成对,别再只改一边。
  || String(panelCode.value) === 'QC_LINE_PATROL')
/**
 * 侧栏是否放出**直接「审核 / 弃审」**按钮(2026-10-17 用户口径「为当前制程检验单增加审核」)。
 *
 * 为什么单开一个名单,而不是加进 hasApprovalBtns:
 *   · hasApprovalBtns 那一组是「提交审批 / 审批通过 / 审批驳回 / 弃审 / 审批情况」——适用于**走审批流**的面板;
 *   · 工序检验单(制程/成型/切炭/组装/首件)既不在两级审批的质量单据一族(8 张质量单据 + 出厂检验报告,
 *     QC_DOC_PREPARER)里,也没有审批流配置 ⇒ 给它们一键直审才走得通(草稿 → 已审核)。
 * 权限:**仅管理员**。2026-09-22「直审收权」后,前端审批组不再给非管理员直审入口,后端
 * ButtonService.audit() 也硬拒非管理员(「其他角色请走提交审批」)——这里与后端同口径,
 * 否则非管理员点了只会拿到 403。要给某个检验单放开:把面板码加进本名单即可。
 *
 * ⚠ 2026-10-18(用户口径「为当前的首件检验单增加审核功能,审核功能实现参照当前的制程检验单」):
 *   首件检验单(QC_FIRST_INSP)与制程检验单同属工序检验单一族(同样是报工驱动的检验记录、
 *   既不进两级审批的质量单据一族(8 张质量单据 + 出厂检验报告)、也没有审批流)⇒ 同一口径放开。放开即同时获得:
 *   ① 侧栏「审核 / 弃审」(仅管理员);② 直审留痕(后端 ButtonService.audit() → yj_form_approval
 *   的 AUDIT/APPROVED 行)⇒ 侧栏「审批情况」查得到谁审的/什么时候/审核意见;
 *   ③ 审核后单据锁定(单据状态=已审核 ⇒ draftEditable 为假、纸面只读);
 *   ④ 纸面/列表/服务端报表的「审核人」格由 QueryService 虚拟字段(取 yj_doc_status.shr)自动显示。
 *   存量已直审单据的 AUDIT 行由 tools/migrate-first-insp-audit-trail-20261018.sql 补录。
 *
 * ⚠ 2026-11-01(用户口径「出厂检验报告实现和首件检验单相同的形式」):
 *   出厂检验报告(QC_OQC_REPORT)本轮改成 approval-layout 纸面后,和首件/制程同属「报工-检验」一族、
 *   当时既不属两级审批的质量单据一族(8 张质量单据 + 出厂检验报告,其中本单 2026-11-04 起并入)、
 *   也没有审批流 ⇒ 同一口径放开「审核 / 弃审」(仅管理员)。**[本段 2026-11-04 作废,见下段]**
 *   后端 ButtonService.audit() 是通用 doc 面板直审,**无需改后端**(仅 ADMIN_L2_PANELS 会被拒,
 *   QC_OQC_REPORT 不在其中);审核后 yj_doc_status.shr 有值 ⇒ 纸面「审核人」格与导出报表都带出留痕。
 * ⚠ 2026-11-04(用户口径「检验员=编制 / 审核=一级审批人 / 批准=超级管理员」,**取代** 11-01 段):
 *   出厂检验报告并入质量单据两级审批(见 L2_DOC_PANELS),**撤出本名单** —— 后端
 *   ButtonService.ADMIN_L2_PANELS 已含该面板 ⇒ 直审(audit)必被拒
 *   「走两级审批：请用「提交审批」→ 一级「审批通过」→ 超级管理员「批准」，不支持直接审核」;
 *   ⇒ 不再给「审核 / 弃审」直审入口,审批与弃审改由上面的统一审批组/危险操作段(按节点显隐)承担。
 *
 * ⚠ 2026-11-06(用户口径「制程检验单/首件检验单接入两级审批」,**取代** 2026-10-17/10-18 段):
 *   制程检验单(QC_PROC_INSP)/首件检验单(QC_FIRST_INSP)并入质量单据两级审批(见 L2_DOC_PANELS),
 *   后端 ButtonService.QC_DOC_PREPARER / ADMIN_L2_PANELS 同批登记 ⇒ 直审(audit)必被拒
 *   「走两级审批：请用「提交审批」→ 一级「审批通过」→ 超级管理员「批准」，不支持直接审核」;
 *   ⇒ 本名单清空,**不再给管理员直审入口**;提交审批/审批通过/审批驳回/弃审/审批情况
 *   全部由上面的统一审批组与危险操作段承担(弃审在⑤危险操作,仅已审核可点)。
 *   保留本常量与 canDirectAuditHere 计算:将来若某个工序检验单确要走直审,只把面板码加回来即可。
 *
 * ⚠ 2026-11-24(用户口径「没有二级审核,只需要审核人就行,去掉批准人」,**再次取代** 10-18 / 11-06 段):
 *   首件检验单纸面表尾的第四格「批准」删除(三处同源:QcFirstInspSheet.vue / firstInspExport.js /
 *   reports/qc_first_insp.jrxml);审批仍走 2026-11-09 起的**单级**形态(提交审批 → 审批通过 → 已审核),
 *   侧栏按钮组不变。保留本段只为记录历史,别再照 11-06 段把批准格加回来。
 *
 */
const DIRECT_AUDIT_PANELS = []
const canDirectAuditHere = computed(() => DIRECT_AUDIT_PANELS.includes(String(panelCode.value)) && user.isAdmin)
const openModMenu = ref(false)
const curDocStatus = computed(() => String(cur.value?.['单据状态'] || ''))
// 规格书两级分发(2026-09-12):已分配单仅 责任人∪总负责人∪管理员 可编辑,其他人可见只读
const specDocAssign = ref(null)
const specAssignBlocked = computed(() => !!(specDocAssign.value?.hasAssign)
  && !user.isAdmin
  && !sameAccount(user.account, specDocAssign.value?.owner)
  && !sameAccount(user.account, specDocAssign.value?.supervisor))
const canModifyReq = computed(() => ['已归档', '已审核'].includes(curDocStatus.value) && !specAssignBlocked.value)
/**
 * 侧栏「弃审」(反审核)是否放出 —— 用户口径 2026-10-16「加上可反审核的机制,方便申请修改」。
 * 文书归档面板 + 已审核/已归档 + 有审批权(∪管理员)。与后端 ButtonService.unaudit 同口径:
 * 它要求 requireApprover,且对归档一族先落快照 ⇒ 反审核后直接改、保存即重新归档,修改记录照样留痕。
 *
 * ⚠ 2026-10-16 放宽(同日用户报障「产品信息表分发下去的 4 类单据没有反审核,写错了改不了」):
 *   四文件面板(规格书/成型工艺清单/组装工艺清单/出货检验计划表)另放 **该文件责任人** ——
 *   判据直接用 `/px/rdDev/fileEdit` 下发的 canEdit(与保存门禁同一真源,责任人∪规格书被分发责任人∪
 *   总负责人∪管理员),后端 unaudit 同批放宽为 requireApproverOrDevFileOwner。其余面板一字不动。
 */
const devFileCanEditHere = computed(() => !!(devFileGate.value?.applicable && devFileGate.value?.canEdit === true))
// 2026-10-18:已归档也要放出(点它就是"先申请修改");「修改中」= 申请修改已获批,可直接弃审
const canUnauditHere = computed(() => isDocArchivePanel.value
  && ['已审核', '已归档', '修改中'].includes(curDocStatus.value)
  && (canApproveHere() || devFileCanEditHere.value))

// ── 四个受控文件的编辑门禁 → 前端置灰(2026-09-21 全流程走查补)──
// 服务端 ensureDevFileEditable 早就拦住了非责任人,但界面不置灰:用户能改、能点保存,点完才被拒。
// 现在判定经 /px/rdDev/fileEdit 下发(与保存门禁同一真源),非责任人打开就只读 + 看得到责任人是谁。
const DEV_FILE_PANELS = ['RD_MOLD_PROC', 'RD_X_SINTER', 'RD_ASM_PROC', 'RD_SPEC_DOC', 'RD_INSP_PLAN']
const devFileGate = ref(null)
/** 门禁不适用(非四文件面板/历史单/管理员)时为 false */
const devFileBlocked = computed(() => !!(devFileGate.value?.applicable && devFileGate.value?.canEdit === false))
async function loadDevFileGate() {
  if (!DEV_FILE_PANELS.includes(String(panelCode.value))) { devFileGate.value = null; return }
  const no = cur.value?.['单据编号'] || ''
  if (!no) { devFileGate.value = null; return }
  try {
    devFileGate.value = await engine.rdDevFileEdit(panelCode.value, no)
  } catch {
    // 取不到判定 ⇒ 不锁(宁可不置灰,也别把责任人自己锁在外面;保存时服务端仍会兜底)
    devFileGate.value = null
  }
}
const modifyLogVisible = ref(false)
const modifyLogRecords = ref([])
const modifyLogNo = ref('')

// ── 「本单引用的规格书变了」提示(2026-10-16 用户口径)──
// 用户原话:「有一些单据是引用的规格书的数据,要是规格书申请修改数据了,但是其他的引用数据的单据是
//   归档状态……应该有一个提示,提示说单据对应的规格书申请修改了数据,请及时核对,这些单据也可以
//   对应的反审核然后重新引用数据」。
// 只对**引用方**成立:成型工艺清单/组装工艺清单/出货检验计划表(规格书是数据源,方向相反,不入列)。
// 判定全在服务端 /px/rdDev/specDrift(规格书正在改 或 改完且比本单新),前端只负责显示与引导:
// 提示里直接告诉用户"点弃审退回草稿再重新引用"——四文件面板的弃审已同批放给责任人(canUnauditHere)。
const SPEC_REF_PANELS = ['RD_MOLD_PROC', 'RD_X_SINTER', 'RD_ASM_PROC', 'RD_INSP_PLAN']
const specDrift = ref(null)
async function loadSpecDrift() {
  if (!SPEC_REF_PANELS.includes(String(panelCode.value))) { specDrift.value = null; return }
  const no = cur.value?.['单据编号'] || ''
  if (!no) { specDrift.value = null; return }
  try {
    const r = await engine.rdSpecDrift(panelCode.value, no)
    // 竞态守卫:期间切了单据/面板就丢弃这次结果(与 loadDevFileGate 同款)
    if (String(cur.value?.['单据编号'] || '') !== no) return
    specDrift.value = r && r.applicable && r.needCheck ? r : null
  } catch {
    // 取不到就不提示(辅助信息,不打扰用户、不影响页面其它功能)
    specDrift.value = null
  }
}

// 产品信息表漂移(2026-10-16 用户口径:「产品信息表要是申请修改怎么办,那些引用产品信息表的怎么办?
//   应该也做一个提示通知」)—— 与上面规格书漂移同构,被引用方换成**产品信息表**:
//   产品信息表是四文件的数据源头(产品编号/尺寸/客户项目名称…),它一进修改流程或被人弃审,
//   已经归档的四文件里那份数据就可能过期 ⇒ 在单据靠上位置挂一条黄条,引导用户弃审后重新引用。
//   判定全在服务端 /px/rdDev/prodInfoDrift(正在改 / 被弃审退回草稿 / 改完且比本单新),前端只显示。
const PRODINFO_REF_PANELS = ['RD_SPEC_DOC', 'RD_MOLD_PROC', 'RD_X_SINTER', 'RD_ASM_PROC', 'RD_INSP_PLAN']
const prodDrift = ref(null)
async function loadProdDrift() {
  if (!PRODINFO_REF_PANELS.includes(String(panelCode.value))) { prodDrift.value = null; return }
  const no = cur.value?.['单据编号'] || ''
  if (!no) { prodDrift.value = null; return }
  try {
    const r = await engine.rdProdInfoDrift(panelCode.value, no)
    // 竞态守卫:期间切了单据/面板就丢弃这次结果(与 loadSpecDrift 同款)
    if (String(cur.value?.['单据编号'] || '') !== no) return
    prodDrift.value = r && r.applicable && r.needCheck ? r : null
  } catch {
    // 取不到就不提示(辅助信息,不打扰用户、不影响页面其它功能)
    prodDrift.value = null
  }
}

// ── 待开发单据(2026-10-10):四个下游面板侧的「我被分发了多少张产品信息表待开发」──// 真源 = 后端 /px/rdDev/pendingDocs(已按 rd_dev_task 的负责人过滤)⇒ 前端不自己判权限:
//   · 按钮显隐 判据 = rows.length > 0(我被分发到了这个面板)
//   · 红点数字 判据 = pendingCount(rows 里「未开发」的条数),为 0 时红点整块不渲染
// 请求失败静默降级(清空即可,不弹错误 —— 这个入口是辅助性的,不能打扰用户/影响页面其它功能)。
const isDevFilePanel = computed(() => DEV_FILE_PANELS.includes(String(panelCode.value)))
const pendingDocsVisible = ref(false)
const pendingDocs = reactive({ panelCode: '', pendingCount: 0, rows: [] })
function clearPendingDocs() {
  pendingDocs.panelCode = ''
  pendingDocs.pendingCount = 0
  pendingDocs.rows = []
}
async function loadPendingDocs() {
  const pc = String(panelCode.value || '')
  if (!DEV_FILE_PANELS.includes(pc)) { clearPendingDocs(); pendingDocsVisible.value = false; return }
  try {
    const r = await engine.rdPendingDocs(pc)
    // 竞态守卫:期间切了面板就丢弃这次结果(与 loadDevDispatchState 同款写法)
    if (String(panelCode.value || '') !== pc) return
    pendingDocs.panelCode = pc
    pendingDocs.pendingCount = Number(r?.pendingCount) || 0
    pendingDocs.rows = Array.isArray(r?.rows) ? r.rows : []
  } catch {
    clearPendingDocs()
  }
}
function openPendingDocs() {
  if (!pendingDocs.rows.length) return
  pendingDocsVisible.value = true
}
/** 点编号 = 跳到那张**产品信息表**单据(与批次浮层跳转同款:开页签 + 带 docNo) */
function openPendingDoc(row) {
  const no = row?.['单据编号']
  if (!no) return
  const base = '/panelx/list/RD_PROD_INFO'
  pendingDocsVisible.value = false
  tabs.open({ path: base, title: 'RD_PROD_INFO' })
  router.push({ path: base, query: { docNo: no } })
}

/**
 * 变更文件的跳转入口(2026-10-19 用户口径:「勾选哪些面板,保存审批之后就会根据选择的
 *  产品编号出现对应的文件跳转入口」)。
 *
 * 分工:RecordSheetPanels 在只读态(审批后)把勾选项渲染成入口,点击时用本单「产品编号」去
 *   该面板查出对应单据号 → emit('open-file') 到这里。这里只负责开页签并定位,写法照
 *   openPendingDoc(先 tabs.open 再 router.push 带 docNo,列表页据此把那张单滚到眼前)。
 */
function onOpenLinkedFile({ panel, docNo } = {}) {
  if (!panel) return
  const base = `/panelx/list/${panel}`
  if (recordPanelCodes.includes(panel)) {
    if (!docNo) return ElMessage.warning(tt('未找到该单据（可能已作废或没有查看权限）'))
    if (!canViewPanel(user, panel)) return ElMessage.warning(tt('没有查看该面板的权限'))
    if (tabDraftStash.has(panel) || unsavedGuard.apiOf(base)?.hasUnsaved?.()) {
      return ElMessage.info(tt('目标页有未保存的修改，请保存后再打开关联单据'))
    }
  }
  tabs.open({ path: base, title: panel })
  router.push({ path: base, query: docNo ? { docNo } : {} })
}

// ── 分发责任人(2026-09-20;原名「产品开发下发」2026-09-09)──
// 口径:已归档 + (二级审核人 ∪ 管理员)可分发;四个下游文件**各自**一个责任人,分发后随时可改。
const { devDispatch, loadDevDispatchState, refreshProductReview } = useProductReview({
  currentNo: () => panelCode.value === 'RD_PROD_INFO' ? docNoOf(cur.value) : '',
  readState: no => engine.rdDevButtonState(no),
  refresh: refreshRdPaper,
  warn: () => ElMessage.warning(tt('操作已完成，请刷新单据核对最新状态')),
})
const canDevDispatch = computed(() => panelCode.value === 'RD_PROD_INFO' && curDocStatus.value === '已归档' && devDispatch.canAssign)
async function onDevDispatch() {
  if (!canDevDispatch.value || devDispatch.busy) return
  await openDevAssign()
}

/**
 * 本单据一级选定的二级审核人 = 当前登录人(二级节点才由他审批;被选中即授权)。
 *
 * 已进入二级审批的历史外部开发样品单保留原处理人：
 *   RD_PROD_INFO 的真源是 /px/rdDev/buttonState（按产品编号算）；样品单没有产品编号，
 *   改读列表行的虚拟字段「二级审核人」（QueryService 从 yj_doc_status.l2_approver 下发）。
 *   判据与后端 approveSecond 一致：状态=待二级审批 且 l2_approver 是本账号。
 */
const l2ApproverNow = computed(() => {
  if (panelCode.value === 'RD_PROD_INFO') return !!devDispatch.isL2
  if (String(panelCode.value) === 'RD_SAMPLE_EXT') {
    const acct = String(user.account || user.userName || '')
    const picked = String(cur.value?.['二级审核人'] || '')
    return !!acct && !!picked && sameAccount(picked, acct) && cur.value?.['单据状态'] === '待二级审批'
  }
  return false
})

// ── 质量单据两级审批(2026-10-04 用户口径:品质管理·质量单据一族 + 来料品质·特采单)──
// 纸面(YJ-QR 体系)底部都是「编制 / 审核 / 批准」三格,系统口径与之一一对应:
//   编制 = 提交审批的人(提交时后端自动落值);审核 = 一级审批通过的人;批准 = 超级管理员。
// 一级 = 有该面板「审核反审核」权的角色 ∪ 管理员(yj_role_panel.can_approve,即 canApproveHere);
// 二级 = **超级管理员**(yj_user.is_admin='Y'),不选人、不是角色。
// ⚠ 两级**必须各点一次**(同一个人也要两次),故按钮分节点显隐,不给"一次动作跨两级"的入口。
// ⚠ 清单必须与后端 ButtonService.ADMIN_L2_PANELS 一致(那边是 QC_DOC_PREPARER 的键集)。
// 2026-11-04 起 9 张:8 张质量单据 + 出厂检验报告(QC_OQC_REPORT)。
//   QC_OQC_REPORT 原走「管理员直审」(见 DIRECT_AUDIT_PANELS 的 2026-11-01 段),用户 2026-11-04 口径
//   「检验员=编制 / 审核=一级审批人 / 批准=超级管理员」⇒ 并入质量单据两级审批,直审入口撤掉(后端会拒)。
// ⚠ 2026-11-06 起 11 张:再加 **制程检验单 QC_PROC_INSP / 首件检验单 QC_FIRST_INSP**(用户口径
//   「两张检验单接入质量单据两级审批,检验人=编制 / 审核=一级审批人 / 批准=超级管理员」)。
//   ⚠ 上面 2026-11-06「接入两级审批」的口径**已被 2026-11-09 取代**(见下方新注释)。 这两张原走管理员直审(DIRECT_AUDIT_PANELS 已清空),后端 ButtonService.QC_DOC_PREPARER 同批登记 ⇒
//   **本清单必须与后端 ButtonService.QC_DOC_PREPARER / ADMIN_L2_PANELS 的 key 集一致**,
//   否则前端按直审/非两级判显隐、后端按两级审批判节点,必错位(按钮点了被拒)。
// ⚠ 2026-11-09 用户口径:「首件 QC_FIRST_INSP、制程 QC_PROC_INSP …… 这两个只需要实现一级审批,
//   和当前的来料检验一样的审批形式即可」⇒ 两张单**退出**两级审批名单(后端同步移出
//   ButtonService.QC_DOC_PREPARER / ADMIN_L2_PANELS):提交审批 → 审批通过(一次) → 已审核 → 弃审 → 草稿。
//   它们仍保留侧栏审批组显示(hasApprovalBtns 名单),只是不再走「一级/二级/批准」节点;
//   本清单必须与后端 ADMIN_L2_PANELS 的 key 集一致,否则按钮点了被后端拒。
const L2_DOC_PANELS = ['QC_TC_IN', 'QC_BHG', 'QC_BHC', 'QC_BHCP', 'QC_BHZ', 'QC_JJF', 'QC_SCP', 'QC_LYB', 'QC_SCY', 'QC_OQC_REPORT']
const isQcL2Panel = computed(() => L2_DOC_PANELS.includes(String(panelCode.value)))
/** 一级审核节点(节点 1):状态还是「审批中」 */
const qcL2Node = computed(() => isQcL2Panel.value && curDocStatus.value === '待二级审批')
/** 本节点我能不能批:一级看面板审批权,二级只有超级管理员 */
const canApproveQcL2Here = computed(() => (qcL2Node.value ? user.isAdmin === true : canApproveHere()))
/** 侧栏点「审批通过/批准通过」都打到后端的「审批通过」按钮(节点由后端 approve_node 判,前端只管显隐与文案) */
function qcL2ApproveLabel() {
  return qcL2Node.value ? tt('批准通过') : tt('审批通过')
}
function qcL2RejectLabel() {
  return qcL2Node.value ? tt('批准驳回') : tt('审批驳回')
}

// ── 分发责任人弹窗(2026-09-20):四个下游文件各选一个责任人 ──
const devAssignVisible = ref(false)
const devAssignBusy = ref(false)
const devAssignUsers = ref([])
const devAssignRows = ref([])
const devAssignDocNo = ref('')
async function openDevAssign() {
  const no = cur.value?.['单据编号'] || ''
  if (!no) return ElMessage.warning('请先保存单据')
  devAssignBusy.value = true
  try {
    if (!devAssignUsers.value.length) devAssignUsers.value = (await engine.rdDevUsers()) || []
    const st = await engine.rdDevAssignState(no)
    if (panelCode.value !== 'RD_PROD_INFO' || docNoOf(cur.value) !== no) return
    devAssignRows.value = devAssignmentRows(st?.assigns, devDispatch.supervisor)
    devAssignDocNo.value = no
    devAssignVisible.value = true
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || '读取分发状态失败')
  } finally {
    devAssignBusy.value = false
  }
}
async function confirmDevAssign() {
  if (devAssignBusy.value) return
  devAssignBusy.value = true
  try {
    const 分发责任人 = {}
    for (const r of devAssignRows.value) if (r.owner) 分发责任人[r.panel] = r.owner
    const res = await engine.callButton({
      panelCode: 'RD_PROD_INFO', buttonName: '分发责任人',
      formData: { 编号: devAssignDocNo.value, 分发责任人 }, buttonParam: {},
    })
    const n = Object.keys(res?.assigns || {}).length
    // 2026-10-16 用户口径:分发责任人之后后端会**自动建一张规格书草稿**(第一页按产品信息表真实写入)。
    // 这里把单号说出来并给一个直达入口 —— 否则用户以为"分发完就没事了",回头还得自己找那张草稿。
    const sp = String(res?.specDraftNo || '')
    ElMessage.success(tt('已分发 {n} 个文件的责任人').replace('{n}', String(n))
      + (sp ? '；' + tt('已自动生成规格书草稿 {no}（数据已按产品信息表填好，可继续补充）').replace('{no}', sp) : ''))
    devAssignVisible.value = false
    await refreshProductReview(devAssignDocNo.value)
    if (sp && panelCode.value === 'RD_PROD_INFO' && docNoOf(cur.value) === devAssignDocNo.value) {
      try {
        await ElMessageBox.confirm(
          tt('已自动生成规格书草稿 {no}，是否现在打开继续补充？').replace('{no}', sp),
          tt('规格书草稿'), { confirmButtonText: tt('打开'), cancelButtonText: tt('稍后') })
        // 深链到规格书面板并定位这张草稿(该面板支持 ?docNo=,见 applyDocNoQuery)
        router.push({ path: '/panelx/list/RD_SPEC_DOC', query: { docNo: sp } })
      } catch { /* 选「稍后」:单子已在规格书列表里,自己开即可 */ }
    }
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || '分发失败')
  } finally {
    devAssignBusy.value = false
  }
}

// ── 规格书两级分发(2026-09-12):总负责人按 种类+责任人 批量建规格书草稿单 ──
const canSpecDispatch = computed(() => user.isAdmin || (!!devDispatch.supervisor && sameAccount(user.account, devDispatch.supervisor)))
const specAssignVisible = ref(false)
const specAssignStateData = ref(null)
const specAssignRows = ref([])
const specAssignUsers = ref([])
const specAssignBusy = ref(false)
/** 可分配候选单 = 服务端 docs(存活且未分配的单据) − 本弹窗各行已选(分发过的不再重复分发) */
const specDocsAvail = computed(() => {
  const picked = new Set(specAssignRows.value.map((r) => String(r['编号'] || '').trim()).filter(Boolean))
  return (specAssignStateData.value?.docs || []).filter((d) => !picked.has(d['单据编号']))
})
/** 候选单下拉展示:单据编号 · 种类(有则附) · 状态 */
const specDocLabel = (d) => {
  const kind = d['规格书种类'] ? ` · ${d['规格书种类']}` : ''
  return `${d['单据编号']}${kind} · ${tt(String(d.status))}`
}
/** 规格书单据编辑闸门:随面板/当前单据加载分配状态(无分配=历史单,不受封锁) */
async function loadSpecDocAssign() {
  if (panelCode.value !== 'RD_SPEC_DOC') { specDocAssign.value = null; return }
  const no = cur.value?.['单据编号'] || ''
  if (!no) { specDocAssign.value = null; return }
  try { specDocAssign.value = await engine.specAssignDoc(no) } catch { specDocAssign.value = null }
}
async function openSpecAssign() {
  if (!canSpecDispatch.value) return
  if (!devDispatch.productCode) await loadDevDispatchState()
  try {
    const [state, users] = await Promise.all([
      engine.specAssignState(devDispatch.productCode),
      request.get('/sys/user/list').then((r) => r?.data || []),
    ])
    specAssignStateData.value = state
    specAssignUsers.value = (Array.isArray(users) ? users : []).filter((u) => String(u.enabled) !== '0' && u.userName)
    specAssignRows.value = [{ '编号': '', '责任人': '' }]
    specAssignVisible.value = true
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('查询失败'))
  }
}
async function submitSpecAssign() {
  const assigns = specAssignRows.value
    .map((r) => ({ '编号': String(r['编号'] || '').trim(), '责任人': String(r['责任人'] || '').trim() }))
    .filter((r) => r['编号'] || r['责任人'])
  if (!assigns.length) return ElMessage.warning(tt('请选择规格书单据') + ' / ' + tt('请选择责任人'))
  if (assigns.some((r) => !r['编号'])) return ElMessage.warning(tt('请选择规格书单据'))
  if (assigns.some((r) => !r['责任人'])) return ElMessage.warning(tt('请选择责任人'))
  specAssignBusy.value = true
  try {
    const res = await engine.callButton({
      panelCode: 'RD_PROD_INFO',
      buttonName: '规格书分发',
      formData: { 编号: cur.value?.['单据编号'], assigns },
      buttonParam: {},
    })
    const n = (res?.assigned || assigns).length
    ElMessage.success(tt('分发成功，已分配 {n} 张规格书').replace('{n}', String(n)))
    specAssignVisible.value = false
    specAssignStateData.value = await engine.specAssignState(devDispatch.productCode)
    specAssignRows.value = []
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('操作失败'))
  } finally {
    specAssignBusy.value = false
  }
}

function pickModAction(action) {
  openModMenu.value = false
  onSideAction(action)
}

function safeParseJson(s) {
  try { return JSON.parse(s) } catch { return null }
}

async function openModifyLog() {
  if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
  const no = current.value['编号'] || current.value['单据编号'] || ''
  try {
    const res = await engine.callButton({ panelCode: panelCode.value, buttonName: '修改记录', formData: { 编号: no }, buttonParam: {} })
    modifyLogNo.value = no
    modifyLogRecords.value = (res?.records || []).map((r) => ({
      ...r,
      changes: typeof r.changes === 'string' ? (safeParseJson(r.changes) || []) : (r.changes || []),
      changeMeta: typeof r.changeMeta === 'string' ? (safeParseJson(r.changeMeta) || {}) : (r.changeMeta || {}),
    }))
    modifyLogVisible.value = true
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('查询失败'))
  }
}
const approvalSideGroups = computed(() => toolbarGroups.value
  .map((g) => ({
    ...g,
    actions: (g.actions || []).filter((a) => !APPROVAL_SIDE_EXCLUDE.includes(a)
      // 单单据面板(项目进度查询 RD_PROGRESS):全部数据都进同一张单据,不提供「新增」入口
      && !(singleDocMode.value && (a === '新增' || a === '新增流程' || a === '新建'))),
  }))
  .filter((g) => (g.actions || []).length && !(g.actions || []).includes('删除')))

// ══════════ 侧栏整理(2026-10-16 用户口径「侧边栏按钮放得有点乱,整理一下」)══════════
// 目标:①位置固定(每个状态在同一个格子里换主按钮,不用满侧栏找) ②审批提出来不再藏下拉
//   ③流程按钮独立成段并编号 ④危险动作沉底。**只重排与调主次,判据一条不改**(服务端门禁仍是唯一裁决)。
/** ② 本单操作:工具栏动作组去掉「字段管理」(配置类动作归 ④ 文档输出末尾),其余原样。
 *  另:单据不可编辑时(审批中/已归档…「保存/保存为草稿」必然是灰的)直接撤掉,腾出位置给本单的主按钮 ——
 *  这是纯展示层取舍,动作本身没被删:状态回到草稿/修改中时它们自动回来。 */
const sheetSideGroups = computed(() => approvalSideGroups.value
  .map((g) => ({ ...g, actions: actsOf(g).filter((a) => a !== '字段管理'
    && !(!draftEditable.value && !changeRowEditOpen.value && ['保存', '保存为草稿', '保存新增'].includes(a))) }))
  .filter((g) => (g.actions || []).length))
/** 「字段管理」是否可用(有才在 ④ 输出段末尾渲染,不再混在本单操作里)。
 *  ⚠ 2026-10-16 用户口径:「侧边栏的字段管理在研发管理不可用,可以去掉」——
 *    研发管理(RD_*)整块不放该入口(它的动态字段走正式迁移/纸面配置,不吃备用列池这条路);
 *    其它模块(品质/供应链/基础档案)保持原样。服务端能力与权限一行未动,只是研发区不放出按钮。 */
/**
 * 允许「字段管理」(自定义列/备用列池)的面板。
 *
 * <p>原判据是 `!panelCode.startsWith('RD_')` —— **整个研发命名空间一律不给入口**。
 * 那时是对的:RD_ 的纸面列全部写死在 recordSheetConfigs 里,加字段在纸面上根本不会出现,
 * 给了入口只会让用户白加一轮。2026-11-11 起 RecordSheetPanels 会把这 8 张表的动态字段
 * 并进纸面列(见 core/panel/extCols.js),纸面能显示了,入口才随之放开 —— **只放这 8 张**,
 * 其余 RD_ 面板仍不给(它们的纸面列依旧写死)。</p>
 *
 * <p>名单与 RecordSheetPanels.EXT_COL_PANELS、后端 PanelConfigService.EXT_FIELD_CAP 同一份,
 * 三处一起改。</p>
 */
const EXT_COL_ADMIN_PANELS = new Set([
  'RD_FILTER_EFF', 'RD_ALKALINE', 'RD_MINERAL', 'RD_ANTIBACT',
  'RD_SCALE', 'RD_RO_PROTECT', 'RD_SOAK', 'RD_DROP_PREC',
])
const hasFieldAdmin = computed(() => (!String(panelCode.value).startsWith('RD_')
    || EXT_COL_ADMIN_PANELS.has(String(panelCode.value)))
  && approvalSideGroups.value.some((g) => actsOf(g).includes('字段管理')))
/**
 * 审批按钮**显不显示**(2026-10-16 用户报障「产品信息表保存之后不见审批按钮」):
 *   ⚠ 口径修正 —— 上一版这里判的是"**能不能**真的批"(提交人自己、无审批权者一律不渲染),
 *   结果是**提交人自己**看到一片空白,以为流程坏了。既有口径(approvalSeparation.test.js)写得很清楚:
 *   「置灰 + 说清原因」,**不是藏起来**。故:
 *     · 显示 = 有没有**资格**(有审批权 ∪ 被一级选定的二级审核人;QC 两级仍走原口径);
 *     · 能不能点 = 交给 isDisabled(提交人自己的一级「审批通过」仍置灰,悬停给出那句话)。
 */
const productSecondStage = computed(() => panelCode.value === 'RD_PROD_INFO' && curDocStatus.value === '待二级审批')
const approvalBtnsVisible = computed(() => (
  changeFinalStage.value ? user.isAdmin === true
    : productSecondStage.value ? user.isAdmin === true || l2ApproverNow.value
    : isQcL2Panel.value ? canApproveQcL2Here.value
    : (canApproveHere() || l2ApproverNow.value)))
/** 轮不到我审批时的侧栏说明(宁可说"在等谁",也别让用户对着空侧栏猜是不是卡住了) */
const approvalWaitingTip = computed(() => (curDocStatus.value === '待二级审批'
  ? '本单在二级签核：由一级选定的二级审核人（或管理员）签核'
  : changeWaitingTip(curDocStatus.value)))
/** 审批通过按钮文案:产品变更「待批准」= 批准通过;QC 两级面板走原「审批通过/批准通过」;
 *  RD_PROD_INFO 二级节点明确叫「二级签核」 */
const approveBtnLabel = computed(() => (changeFinalStage.value
  ? changeApproveLabel(true)
  : (isQcL2Panel.value
    ? qcL2ApproveLabel()
    : (curDocStatus.value === '待二级审批' ? '二级签核' : '审批通过'))))
/** 审批驳回按钮文案:产品变更「待批准」= 批准驳回;QC 两级面板「一级驳回/二级驳回」;其余「审批驳回」 */
const rejectBtnLabel = computed(() => (changeFinalStage.value
  ? changeRejectLabel(true)
  : (isQcL2Panel.value ? qcL2RejectLabel() : '审批驳回')))
const headerFields = computed(() => {
  const fields = (cfgCache.value?.dataSchema?.fields || []).filter((field) => !field.hidden)
  const names = cfgCache.value?.metadata?.panelPageDto?.formPages?.[0]?.fieldNames
  if (!names) return fields
  const ordered = String(names).split(',').map((name) => name.trim()).filter(Boolean)
  const byName = new Map(fields.map((field) => [headerFieldKey(field), field]))
  return ordered.map((name) => byName.get(name)).filter(Boolean)
})
/** 附件类表头字段不进表头网格:单独「附件」区渲染,载入单据后常驻上传/查看 */
const attachFields = computed(() => (headerFields.value || []).filter((f) => f.dataType === '附件'))
const headerEditFields = computed(() => (headerFields.value || []).filter((f) => f.dataType !== '附件'))
/** 头表附件列位键(附件1..附件6):页面单格聚合,上传按序占第一个空余列位 */
const attachKeys = computed(() => attachFields.value.map((f) => headerFieldKey(f)))
const attachValues = computed(() => Object.fromEntries(attachKeys.value.map((k) => [k, cur.value[k] || ''])))
function applyAttachSlots(map) {
  Object.entries(map || {}).forEach(([k, v]) => { cur.value[k] = v })
}

// ═══ 标注笔 / 橡皮擦(2026-10-16 用户口径:研发管理面板侧栏「文档输出」下) ═══
// 交互:点「标注笔」→ 在纸面用鼠标选中要标注的文字 → 弹色盘选色(可叠加粗)→ 落库;
//       点「橡皮擦」→ 点已标注的字即擦掉那一段。
// 只在**只读纸面 + 打印**生效:可编辑态的值在 <input> 里,HTML 无法只给其中几个字上色。
// ⚠ 仅研发管理面板(RD_*)开放;且必须已载单据(标注按 panelCode+docNo 定位)。
const isRdPanel = computed(() => String(panelCode.value || '').startsWith('RD_'))
// 研发列表保留元数据原有的导出权限，统一移到工具栏的一个入口。
const hasListExport = computed(() => toolbarGroups.value.some(g => actsOf(g).includes('导出')))
const listToolbarGroups = computed(() => !isRdPanel.value ? toolbarGroups.value : toolbarGroups.value.flatMap(g => {
  const isExport = a => a === '导出' || a === '导出报表'
  const actions = actsOf(g).filter(a => !isExport(a))
  return actions.length ? [{ ...g, name: isExport(g.name) ? actions[0] : g.name, actions }] : []
}))
/** 当前单据的标注:{ [fieldKey]: [{start,end,color,bold}] } */
const annMap = ref({})
/** 当前模式:null=关 / 'pen'=标注笔 / 'eraser'=橡皮擦 */
const annMode = ref(null)
/** 待选色的标注(色盘锚点);null=没在选色 */
const annPending = ref(null)
const annBold = ref(false)
const annBusy = ref(false)
const annActive = computed(() => !!isRdPanel.value && !!curDocNo.value)
/**
 * 标注模式开着吗(标注笔或橡皮擦)。
 * 它同时是**纸面开关**:标注模式下把交给表组件的 `:editable` 关掉,整张纸切成只读 ——
 * 否则草稿单的值都在 <input>/<textarea> 里,HTML 无法只给其中几个字上色,
 * 划选也没有 AnnotatedText 去换算下标 ⇒ 用户点标注笔"没有反应"(2026-10-16 报障的真因)。
 * 退出模式即恢复可编辑;未保存的值在 cur 里,不因切渲染而丢。
 *
 * 🔴 2026-10-27(#11「字体颜色标注调出易误操作操作,需要简化」)改写:
 *   切只读这件事本身就是"误操作"的来源 —— 进了标注笔,整张草稿纸突然不能填了,
 *   而按钮还亮着,很容易以为系统坏了。
 *   现在按**纸张是否本来就只读**分流:
 *     · 纸张本来只读(已审核/已归档/无权限)⇒ **不需要开模式**:直接划字就出色盘
 *       (见 annPenReady)。少了"点标注笔"这一步,也就不存在"忘了退出"。
 *     · 纸张本来可编辑 ⇒ 仍必须先点「标注笔」才能划选:否则鼠标划选既可能是"选字准备改内容"
 *       也可能是"要标注",无法区分。这时按钮才是真正的模式开关。
 *   ⇒ 最常用的场景(看已审核的受控文件、给某几个字标色)从三步变两步。
 */
const annPenReady = computed(() => !!annActive.value && (!draftEditable.value || annMode.value === 'pen'))
const annOn = computed(() => !!isRdPanel.value && annMode.value !== null)
function setAnnList(list) {
  const m = {}
  for (const a of list || []) {
    const k = String(a.fieldKey || '')
    if (!k) continue
    ;(m[k] = m[k] || []).push(a)
  }
  annMap.value = m
}
async function loadAnns() {
  if (!annActive.value) { annMap.value = {}; annPending.value = null; return }
  try {
    const res = await request.get('/annotation/list', { params: { panelCode: panelCode.value, docNo: curDocNo.value } })
    setAnnList(res?.data)
  } catch { annMap.value = {} }   // 读取失败不阻塞纸面
}
/** 标注笔:纸面选好范围 → 弹色盘(真正落库在 pickAnnColor) */
function askAnn(fieldKey, start, end, at) {
  annPending.value = { fieldKey, start, end, x: at?.x ?? 420, y: at?.y ?? 260, bold: annBold.value }
}
/** 色盘选色 → 落库(后端会把相交的旧段软删 ⇒ 再标即覆盖) */
async function pickAnnColor(color) {
  const p = annPending.value
  if (!p || annBusy.value) return
  annBusy.value = true
  try {
    const res = await request.post('/annotation/save', {
      panelCode: panelCode.value, docNo: curDocNo.value,
      fieldKey: p.fieldKey, start: p.start, end: p.end, color, bold: p.bold,
    })
    setAnnList(res?.data)
    annPending.value = null
  } catch (e) {
    ElMessage.error(engine.errMsg?.(e) || tt('操作失败'))
  } finally { annBusy.value = false }
}
/** 橡皮擦:擦掉与 [start,end) 相交的标注段 */
async function eraseAnn(fieldKey, start, end) {
  if (annBusy.value) return
  annBusy.value = true
  try {
    const res = await request.post('/annotation/erase', {
      panelCode: panelCode.value, docNo: curDocNo.value, fieldKey, start, end,
    })
    setAnnList(res?.data)
  } catch (e) {
    ElMessage.error(engine.errMsg?.(e) || tt('操作失败'))
  } finally { annBusy.value = false }
}
function toggleAnnMode(m) {
  annPending.value = null
  annMode.value = annMode.value === m ? null : m
}

/**
 * 供应商门户的「只读场景」(2026-10-25 用户口径:「供应商打印面版的前端要与采购订单一致。
 * 只是显示和权限不一样」)。
 *
 * 页面**就是采购订单面板本身**(PanelxList + PU_ORDER 的版式、左栏、明细、纸张、打印版式一字不改),
 * 供应商账号进来只改两件事:
 *   ① **权限**:工具栏只留浏览动作(用 READONLY_PANELS 那一套过滤),编辑态不加载、写入口不给;
 *   ② **数据**:取数带 `condition['__supplierScope'] = 本供应商编码`,由 QueryService 解析成
 *      `供应商编码 LIKE 值` 并在服务端**强制**执行(与「查询」弹窗里选供应商同一口径)。
 * 判据取登录态里的 supplierCode(后端登录时下发,供应商会话必有;内部账号为空 ⇒ 不进只读场景)。
 * 与后端 SupplierPortalGuardFilter 同源:供应商会话除 /supplier/portal/* 之外的 /api 一律 403,
 * 故这里即便漏摘某个按钮,服务端也打不开写接口。
 * ⚠ 声明位置:`user` 与 `reportMode` 都已在其上初始化(放前面会命中 TDZ,见 READONLY_PANELS 注释)。
 */
/**
 * 供应商门户的「只读场景」(2026-10-25 用户口径:「是多做一个和采购订单一样的供应商面版,
 * 只有打印按钮和查询(查询必须只能查供应商关联的数据)按钮的」)。
 *
 * 供应商端 = **独立面板 SUPPLIER_PU_ORDER**(采购订单的元数据副本:同一张表、同样的字段/版式/纸张),
 * 它天生就只有「查询 + 打印」两组按钮(后端 PANDA_BUTTONS 里只登记这两组),编辑态本就不成立。
 *
 * 这里再补一层**兜底**,覆盖两种情况:
 *   ① 供应商账号(登录态带 supplierCode);
 *   ② 任何人在这个面板上(内部账号进来也一样)—— 面板名是只读面版,不给编辑/写入口。
 * ⚠ `user` / `reportMode` 都已在其上初始化(放前面会命中 TDZ,见 READONLY_PANELS 注释)。
 */
const READONLY_DOC_PANELS = ['SUPPLIER_PU_ORDER']
const supplierScope = computed(() => String(user.supplierCode || ''))
const supplierReadonly = computed(() =>
  (!!supplierScope.value && !reportMode.value) || READONLY_DOC_PANELS.includes(panelCode.value))
/**
 * 供应商会话在该面板上被授予的权限词(2026-10-25):后端登录时下发 `supplierPanelPerms`,
 * 当前恒为 `PU_ORDER: 'view,query,print'`。**按词判按钮**,而不是在组件里再写一份写死的按钮名清单 ——
 * 以后要给供应商放开某个动作(例如「导出」),只改后端下发的那串词即可,前端零改动。
 */
const supplierWords = computed(() => {
  const all = user.supplierPanelPerms || {}
  const csv = all[panelCode.value]
  if (!csv) return null
  return new Set(String(csv).split(',').map((s) => s.trim()).filter(Boolean))
})
provideAnnotations({
  anns: annMap,
  mode: annMode,
  active: annActive,
  // 2026-10-27(#11):纸面据此决定"划选即可标注"还是"必须先点标注笔"。
  // 与 annMode 分开传,是因为 annMode='pen' 在只读纸上本来就没必要开 ——
  // 纸面窗口 AnnotatedText 只认这个布尔值,不关心用户点没点按钮。
  penReady: annPenReady,
  ask: askAnn,
  erase: eraseAnn,
})
// 换单据/换面板即重载;退出研发面板自动关掉模式(免得状态串到别的面板)。
// ⚠ 必须放进 onMounted:watch(source, cb) **注册时就立即求值 source**,而 source 读的是
//   curDocNo → cur,而 cur 声明在本块**之后**(L3779 附近) ⇒ 直接写 watch(...) 会命中
//   `Cannot access 'cur' before initialization` 的 TDZ(2026-10-16 实测,page 整页白)。
//   放到 onMounted 里:此时 setup 已执行完,所有 const 都已初始化。
onMounted(() => {
  loadAnns()
  watch([() => curDocNo.value, () => panelCode.value], () => {
    loadAnns()
    if (!isRdPanel.value) annMode.value = null
  })
})
/** RecordSheetPanels 专用:表头字段 + 明细字段(数据表列的 alias 从明细字段元数据取) */
const sheetDetailFields = computed(() => cfgCache.value?.detail?.tabs?.[0]?.fields || [])
const sheetAllFields = computed(() => [...(headerFields.value || []), ...sheetDetailFields.value])
const queryDialogFields = computed(() => {
  // 档案/单单据面板(基础资料):表头只剩「备注」,查询条件取元数据登记的常规字段(queryFields,每面板 ≤6 个)
  const fields = (reportMode.value || singleDocMode.value) ? queryFields.value : headerEditFields.value
  return fields.filter((field) => headerFieldKey(field) !== '备注')
    // 台账/库存状况的 仓库/存货 也走通用渲染:参照双模(仓库 6 行下拉/存货 3838 行弹窗)+ 联动收窄提示
})
/**
 * 只读面板清单(与服务端 PanelPermissionService.READONLY_PANELS 同源)。
 * 新增只读面板时两处一起改;服务端是权威闸门(默认拒绝),这里漏改只会多显示几个按钮。
 *
 * 2026-10-18 合并修正:这对常量原先声明在文件后段(约第 8220 行),而 draftEditable(约 4259 行)
 * 与按钮过滤都引用它 ⇒ 任何 **setup 期提前求值**(watch immediate / HMR 重算)都会抛
 * Cannot access 'READONLY_PANELS' before initialization(合并后 dev 控制台连报 4 次,实测)。
 * 常量一律前置,消灭 TDZ。
 */
const READONLY_PANELS = ['ERPLG', 'ERPLG_ROW', 'RD_PROGRESS',
  // 待检验目录（自制）(2026-12-05):只读纸张目录,数据全由视图派生;服务端同名单
  // (PanelPermissionService.READONLY_PANELS)是权威闸门,这里只负责把写按钮摘掉。
  'QC_SELF_CATALOG',
  // 检验数据记录明细表（自制）(2026-12-05):平表只读报表,理由同上(来料那张 QC_INSP_REC_DETAIL 也是只读)。
  'QC_SELF_INSP_REC_DETAIL']
/**
 * 「查询 = 在本单的行里定位」的面板(2026-12-05):这类面板是 **singleDoc**,全部行都在同一张单据里,
 * 服务端按明细字段 EXISTS 过滤只会命中同一张单、返回全部行(用户观感=查询没反应)。
 * ⇒ 查询条件交给纸面组件在行里过滤(定位条 + 匹配 N 行 + 清除定位 + 落点闪一下),
 * 两张目录共用行定位与高亮。
 */
const ROW_LOCATE_PANELS = ['QC_CATALOG', 'QC_SELF_CATALOG']
const rowLocatePanel = computed(() => ROW_LOCATE_PANELS.includes(String(panelCode.value || '')))
/**
 * 侧栏「只读模式」:命中文书式只读面板(READONLY_PANELS)时,把**硬编码**的写入口一并摘掉
 * —— 顶部工具栏/本单操作组已按 READONLY_PANELS 过滤,但「扫描填单」「删除」在模板里是写死的,
 * 只靠服务端 403 会留一排"点了才报错"的按钮(2026-12-05 自制目录实测:侧栏出现 扫描填单/删除)。
 */
const sideReadonly = computed(() => READONLY_PANELS.includes(String(panelCode.value || '')) || productDraftReadOnly.value || blockedSelfAction('保存'))
/**
 * 写操作仅管理员的面板(与服务端 PanelPermissionService.ADMIN_ONLY_PANELS 同源)。
 * 2026-10-18:原先"连看都不给",用户追加"给非管理员开只读" ⇒ 非管理员进这两张面板时
 * 工具栏只留浏览动作、网格不进编辑态;写操作仍由服务端 requireAdminOnlyWritable 拦(403)。
 */
const ADMIN_ONLY_PANELS = ['FIELDMGR', 'ZDGL']
/**
 * 只读面板保留下来的动作(与后端 PanelPermissionService.READONLY_ALLOWED_BUTTONS 一致)。
 * 「同步进度」是**按源单据重算**(不是人工编数据),既是 RD_PROGRESS 的补数据入口,
 * 也是删除联动的触发点 ⇒ 只读面板上也保留(2026-10-19 用户口径「项目进度查询改为仅查询面板」)。
 */
const READONLY_ACTIONS = ['刷新', '查找', '查询', '导出', '打印', '导出报表', '表格调整', '表头调整', '审批情况', '修改记录', '同步进度']
/**
 * 供应商场景对查询条件注入的强制过滤键(2026-10-25)。
 * 以双下划线开头 = 与 _whCode/_itemCode 同族的「控制键」:不占用业务字段名,
 * 由后端 QueryService 认领并解析成 `供应商编码 LIKE 值`(供应商编码本系统按名称存,
 * 与采购订单「查询」弹窗选供应商完全同一口径)。不是字段标签 ⇒ 会被通用循环跳过,只被专门处理。
 */
const SUPPLIER_SCOPE_KEY = '__supplierScope'

const rdCanEdit = computed(() => ['add', 'modify'].some(word => canPanelDo(user, panelCode.value, word)))
const productDraftReadOnly = computed(() => rdEdit.blocked.value)
const draftEditable = computed(() => {
  if (blockedSelfAction('保存')) return false
  if (productDraftReadOnly.value) return false
  if (reportMode.value || panelCode.value === 'FINISH_BIN') return false
  // 供应商门户(2026-10-25):供应商账号看采购订单时**一律只读**,先于其它判定(连草稿也不给编辑)
  if (supplierReadonly.value) return false
  // ERP集成只读(2026-10-18 用户口径「不可以进行任何人为操作,不可以新增保存删除」):
  // 放在最前 —— 这两个面板的数据由金蝶接口同步写入,界面不给任何内联编辑/加行/粘贴的值入口。
  // 服务端同口径闸门 = PanelPermissionService.requireReadonlyAllowed(连管理员也不给写)。
  if (READONLY_PANELS.includes(panelCode.value)) return false
  // 管理员专属面板:非管理员只读(网格不进编辑态)
  if (ADMIN_ONLY_PANELS.includes(panelCode.value) && user.isAdmin !== true) return false
  // 规格书已分配:非 责任人∪总负责人∪管理员 只读(服务端三个入口同口径强制,这里提前置灰)
  if (specAssignBlocked.value) return false
  // 四个受控文件:非该文件责任人只读(判定来自服务端,与保存门禁同一真源)
  if (devFileBlocked.value) return false
  const st = cur.value?.['单据状态']
  if (st === '草稿') return true
  // 修改态(文件类:申请修改经管理员审批通过):可编辑,保存不再自动归档,走再审批
  if (st === '修改中') return true
  // 档案/单单据面板（存货档案、员工、部门、工艺路线等）：启用/停用状态列表页同样内联可编辑（2026-08-24）
  if ((cfgCache.value?.metadata?.singleDoc || cfgCache.value?.metadata?.panelCategory === '设置') && (st === '启用' || st === '停用')) return true
  return false
})

/** 附件上传闸门(2026-09-20):草稿/修改中照旧可传;**凡配了附件列位的单据,已审核/已完成也允许补附件**
 *  (合同/送货单/检验报告等佐证材料,只写附件列与 yj_attachment,不动业务字段;金蝶同步进来的订单
 *  本来就是已审核,沿用"审核即锁定"这些单永远传不了附件)。仅「已作废」单据禁止。
 *  名单 = 已配附件列位的单据:SALE/采购订单、生产工单、委外加工单、生产工单、客户订单
 *  + 采购链的送料暂收/来料检验/暂收退回/采购入库(见 migrate-order-attach / migrate-attach-restore)
 *  + 立项申请表 RD_APPROVAL(2026-10-16 用户口径「给立项申请表的备注栏加一个可以上传附件的功能」:
 *    该表只有一个附件列位 rd_approval.[附件1],纸面是文书式,佐证材料同属"审核后仍要补"的一类)。 */
const ATTACH_EDIT_PANELS = new Set([
  'PU_ORDER', 'SO_ORDER', 'OUTSOURCE_ORDER', 'WO_ORDER', 'KHDD',
  'QC_RECV', 'QC_INSP', 'QC_RETURN', 'PURCHASE_IN', 'SALE_OUT', 'RD_APPROVAL',
  // 2026-10-19 用户口径(10.19 问题第 4 条「特采单上面也要可以传附件」):
  // 特采单是文书式纸面(DocSheet),附件位由 qc_tc_in.附件1..6 + yj_field(dataType=附件) 驱动;
  // 这里放行"已审核也能补附件"(让步接收的评审资料常在各部会签后才补齐),与其余单据同口径。
  'QC_TC_IN',
])
const attachEditable = computed(() => {
  if (productDraftReadOnly.value) return false
  if (panelCode.value === 'RD_APPROVAL' && !draftEditable.value) return ['已审核', '已归档'].includes(curDocStatus.value)
  if (draftEditable.value) return true
  if (!ATTACH_EDIT_PANELS.has(panelCode.value)) return false
  if (!curDocNo.value) return false
  return String(cur.value?.['单据状态'] || '') !== '已作废'
})

// ══════════ 分批送料(2026-09-20 P0)══════════
// 目标面板配了「批次号」表头字段 = 分批链路;生单走分批对话框(逐行填本次数量),而不是整单一次性生成
const batchSendVisible = ref(false)
const batchSend = ref(null) // {sourcePanel, targetPanel, sourceNo}
const batchTargetCache = new Map()
/**
 * 本面板是否「分批链路单据」(表头配了「批次号」字段)—— 与后端
 * PanelConfigService.buildSelectConfig 的 batchFlow、PushGenerateHandler.isBatchTarget
 * 同一判据(同一个元数据事实:表头有批次号即链路单据)。
 */
const batchChainPanel = computed(() => (cfgCache.value?.dataSchema?.fields || [])
  .some((f) => (f.dataName || f.label) === '批次号'))
/**
 * 明细行「批次号」是否锁定(2026-10-04 批次号口径):
 * 批次号在**生单那一刻**由服务端定稿(2026-10-19 用户口径:**纯日期 yyyyMMdd**,如 20261019;
 * 改版前是"供应商编码去掉 YJ- 前缀 + `-` + 日期"),并沿 暂收 → 检验 → 入库 逐站继承;明细行一律**随单头一致**
 * (后端 BatchService.syncBatchNo 每次保存/审核都按单头覆盖写全部明细行)。
 * 因此明细格只读:可改的只有送料暂收单草稿态的**单头**批次号。
 *
 * 为什么按"列名 + 链路单据"判定、而不是直接用元数据 `editable=0` 下发的 `readonly`:
 * 明细单元格的内联编辑器只读 `field.computed`(全库从未被赋值),**不读 `readonly`**;
 * 若为此全局放开"明细列尊重 readonly",会连带锁死 MANU_SCHEDULE(21 列)、
 * PURCHASE_IN 的 送检数量/备注 等一批与本次需求无关的列 —— 影响面不可控,
 * 故这里只对本需求的批次号列做定向锁定(链路判定仍是元数据驱动的)。
 */
function detailBatchLocked(prop) {
  return prop === '批次号' && batchChainPanel.value
}

/** 面板是否配了「批次号」字段(= 分批链路上的单据) */
async function panelHasBatchField(panel) {
  if (!panel) return false
  if (batchTargetCache.has(panel)) return batchTargetCache.get(panel)
  let yes = false
  try {
    const cfg = await engine.getPanelConfig(panel)
    yes = (cfg?.dataSchema?.fields || []).some((f) => (f.dataName || f.label) === '批次号')
  } catch { yes = false }
  batchTargetCache.set(panel, yes)
  return yes
}
/**
 * 生单是否走「分批送料对话框」——**只在批次源头那一跳**(用户口径 2026-09-20):
 * 采购订单→送料暂收单:来源(订单)无批次号 → 弹框逐行填本次送料量,可多次分批;
 * 送料暂收→来料检验:来源已带批次号 → 走统一生单对话框(批次号继承),不弹分批框。
 */
async function needBatchDialog(target) {
  if (!target) return false
  if (!(await panelHasBatchField(target))) return false
  return !(await panelHasBatchField(panelCode.value))
}
// ══════════ 统一生单对话框 / 批量生单(2026-10-31 用户口径)══════════
/**
 * 用户口径:
 *   ① (10-31 第一轮)「在生单下多写一个**批量生单**的功能」——左侧单据选择栏勾多张来源单,
 *      点「生单 ▼ → 批量生单」,打开一个界面列出这些单据的明细行,再挑行/填量转单;
 *   ② 「**生单**也要变成可以勾选的和选择数量的(现在只有采购订单的生单做了特殊处理),
 *      非定制化的生单只要可以勾选和选择数量就可以」;
 *   ③ (10-31 第二轮,本段)「所有单据只要有生单和批量生单这个按钮的,都要实现 ——
 *      **送料暂收就不能批量,而且生单也没有勾选**」。
 *
 * 所以现在**没有"定制化例外"**:凡是 metadata.pushTargets 里登记的生单动作,点「生单」都开
 * {@link GenerateLinesDialog}(勾行 + 本次数量)。原先排除的两个动作由后端按动作分派自己算行
 * (见 PxController.generateByAction):
 *   · 送料暂收单 → 检验或入库单:仍按商品档案「来料检验」分流,只是行/数量由对话框给;
 *   · 销售订单 → 生产工单:按行 1:1 落 plang,数量取本次填的值(顺带修好它"未选择工艺路线"的死按钮)。
 * 采购订单 → 送料暂收单 这一跳仍是原来的分批送料对话框(材料码隔离行/超送比例/批次号那套口径不动),
 * 但它的「批量生单」走新对话框(N 张单各一段明细,同一套勾选+数量)。
 */
/** 后端 metadata.pushTargets:{ 生单动作 → 目标面板 } */
const pushTargets = computed(() => cfgCache.value?.metadata?.pushTargets || {})
/**
 * **保持原样的两条生单链路**(2026-10-31 用户口径:「销售订单 → 生产工单、生产工单 → 产成品入库单
 * 这两个保持原来的不变」)。
 *
 * 它们不进统一生单对话框、也不出「批量生单」下拉:
 *  · 销售订单→生产工单:仍走原来的调用(后端 ManuScheduleHandler 按订单行 1:1 落 plang + 工序台账,
 *    工艺路线由服务端按产品绑定/结转所选决定);
 *  · 生产工单→产成品入库单:仍是原来的一键整单(后端 generateBatch 按剩余量整单送出,批次号继承)。
 */
const GENERATE_KEEP_ORIGINAL = new Set(['SO_ORDER|生成生产工单', 'MANU_ORDER|生成产成品入库单'])
const keepOriginalGenerate = (action) => GENERATE_KEEP_ORIGINAL.has(String(panelCode.value) + '|' + action)
/** 可走「勾选明细 + 本次数量」的推式生单动作(= 全部已登记链路 − 保持原样的两条) */
const generatableActions = computed(() => Object.keys(pushTargets.value).filter((a) => !keepOriginalGenerate(a)))
/**
 * 「批量生单」下拉项:一个生单动作一项。
 *  • 只有一个动作 → 文案就是「批量生单」(绝大多数面板:采购订单/暂收单/生产工单);
 *  • 多个动作(销售订单:生成生产工单 / 生成销售出库单)→ 文案带动作名区分去向,否则两项同名没法选。
 */
const batchGenerateItems = computed(() => {
  const acts = generatableActions.value
  if (!acts.length) return []
  return acts.map((action) => ({
    action,
    label: acts.length === 1 ? '批量生单' : `批量生单·${tt(action)}`,
  }))
})
/** 左栏勾选框只在「有批量生单链路 + 有单据选择栏」时出现(报表/文书面板不显示) */
const railSelectable = computed(() => !!docRailCfg.value && batchGenerateItems.value.length > 0 && !reportMode.value)

/**
 * **合单生单**入口(2026-11-24 用户口径改版):不再靠左栏勾选,改成金蝶 ERP 式的「选单」窗口。
 *
 * 点「合单生单」→ 先弹 MergePickDocsDialog 选采购订单(只列已审核 + 还有未送量的、同一供应商)→
 * 确定后才打开合单页面;合单页面里还有一个「选择单据」按钮可以继续补单(见 GenerateLinesDialog)。
 * 后端仍是 /px/push/merge:行级「采购单号」= 合单前的订单号,占用用合单后的暂收行 id。
 */
const MERGE_GENERATE_ACTION = '合单生单'
const MERGE_GENERATE_PANELS = new Set(['PU_ORDER', 'SUPPLIER_PU_ORDER'])
const canMergeGenerate = computed(() => MERGE_GENERATE_PANELS.has(String(panelCode.value))
  && generatableActions.value.length > 0 && !!docRailCfg.value && !reportMode.value)
/** 合单走哪个生单动作(采购订单 → 生成送料暂收单;取第一个已登记链路) */
const genMergeAction = computed(() => generatableActions.value[0] || '')
/** 选单弹窗(合单第一步) */
const mergePickVisible = ref(false)
const mergePickAction = ref('')
/**
 * 选单确定 → 打开合单页面。
 * 少于两张不放到合单页面里(后端 generateMerged 同口径要求 ≥2):当场说清,别让用户填完才被拒。
 */
function onMergeDocsPicked({ nos, fromDelivery }) {
  const list = (nos || []).filter(Boolean)
  // 送货单带入(2026-12-15):一张送货单通常只对应一张采购订单,不再套「至少两张」的闸
  if (!fromDelivery && list.length < 2) {
    ElMessage.warning(`${tt('合单生单至少要两张采购订单，当前只有')} ${list.length} ${tt('张单据')}`)
    return
  }
  if (fromDelivery && !list.length) return
  openGenerateDialog(mergePickAction.value, list, true)
}

/* ── 合单送货单(2026-12-07):选单 → 合并打印一张送货单 ───────────────────────────
 * 用户口径:「采购订单的无金额打印(送货单)也需要有和合单生单一样的功能,也需要考虑赠品数量。
 * (并且可选择单据要考虑上一条的时间过滤、已完成过滤、供应商过滤【供应商过滤是必须的,
 *  不能够打开,每个供应商只能看自己的】)」
 * 选单窗与合单生单共用 MergePickDocsDialog(mode=delivery);这里只负责开窗 / 收勾选。 */
const deliveryPickVisible = ref(false)
const deliveryPrintVisible = ref(false)
const deliveryPickDocs = ref([])
const deliverySupplier = ref('')
const deliverySupplierCode = ref('')
/** 供应商会话:选单窗的供应商过滤锁死(不可打开)。真范围仍由服务端强制。 */
const deliverySupplierLocked = ref(false)

function openDeliveryPick() {
  const code = String(user.supplierCode || '')
  deliverySupplierCode.value = code
  // 供应商会话:锁死在自己这一家(过滤条件不可打开);内部账号不带锁,可在选单窗里按供应商收窄
  deliverySupplierLocked.value = !!code
  deliverySupplier.value = code ? String(user.supplierName || code) : ''
  deliveryPickDocs.value = []
  deliveryPickVisible.value = true
}
function onDeliveryDocsPicked(payload) {
  // 送货单分页「加入合单」(2026-12-15):走合单生单通道,不当作合并打印送货单
  if (payload && payload.fromDelivery) { openGenerateDialog(mergePickAction.value, (payload.nos || []).filter(Boolean), true); return }
  const rows = payload?.rows || []
  if (!rows.length) return
  deliveryPickDocs.value = rows
  if (payload?.supplier) deliverySupplier.value = String(payload.supplier)
  if (!deliverySupplierCode.value) deliverySupplierCode.value = String(rows[0]?.['供应商编码'] || '')
  deliveryPrintVisible.value = true
}
/** 左栏勾选(单号数组;PanelxList 是唯一真源,翻页/切换当前单都不丢) */
const railChecked = ref([])
/** 勾选归属的面板 —— 切面板必须清零:单号是上一个面板的,留着会拿错单去生单 */
let railPanelCode = ''
function onRailCheck({ no, checked }) {
  if (!no) return
  const set = new Set(railChecked.value)
  if (checked) set.add(no)
  else set.delete(no)
  railChecked.value = [...set]
}
function onRailCheckAll({ nos, checked }) {
  const set = new Set(railChecked.value)
  for (const no of nos || []) {
    if (!no) continue
    if (checked) set.add(no)
    else set.delete(no)
  }
  railChecked.value = [...set]
}
/** 统一生单对话框(单张=原「生单」/ 多张=「批量生单」/ 合单=「合单生单」共用) */
const genVisible = ref(false)
const genAction = ref('')
const genDocNos = ref([])
/** 合单模式(2026-11-13):N 张来源单的行并进**同一张**目标单(见 GenerateLinesDialog 的 merge 分支) */
const genMerge = ref(false)
/** 列表行 → 单号(与 DocSelectRail 的取值顺序一致:编号 → 单据编号 → 单号) */
const docNoOfRow = (r) => String(r?.['编号'] || r?.['单据编号'] || r?.['单号'] || '')
function openGenerateDialog(action, sourceNos, merge = false) {
  const nos = (sourceNos || []).filter(Boolean)
  if (!action || !nos.length) return
  genAction.value = action
  genDocNos.value = nos
  genMerge.value = !!merge
  genVisible.value = true
}
/**
 * 生单完成:
 * · 只生成 1 张 → 与推式生单同款(关源页签、开目标页签,新单按创建时间倒序在第一张);
 * · 生成多张(批量生单,或"一条动作两个去向"如 暂收单→检验单+入库单)→ 留在来源列表刷新
 *   (用户多半还要接着挑),勾选清零 —— 跳走反而看不到刚生成的那几张。
 */
function onGenerateDone({ panel, no, count, docs }) {
  railChecked.value = []
  if (count > 1) {
    ElMessage.info(tt('已生成新单据，可在目标面板查看'))
    load()
    return
  }
  onBatchGenerated({ panel, no, silent: true, self: docs?.[0]?.['自制采购'] })
}

/** 分批生单完成:按回执单号打开目标面板继续填写。 */
function onBatchGenerated({ panel, no, batchNo, silent, self }) {
  const targetPanel = panel || batchSend.value?.targetPanel || ''
  if (!targetPanel) return
  // 批次号在**生单那一刻**已由服务端定稿(2026-10-19 起 = 纯日期 yyyyMMdd),这里直接把真号回显给用户。
  // 分批送料对话框自己会把"生成了几张、各是什么号"说清(silent=true,含按批次号分组的多张情形),此处不重复。
  if (!silent) {
    ElMessage.success(batchNo
      ? `${tt('已生成')} ${targetPanel} ${no}（${tt('批次号')} ${batchNo}）`
      : `${tt('已生成')} ${targetPanel} ${no}，请在列表页继续填写`)
  }
  const targetPath = self ? SELF_PURCHASE_PATH : `/panelx/list/${targetPanel}`
  tabs.close(ownPath.value)
  router.push(generatedDocTarget(targetPath, no))
  tabs.open({ path: targetPath, title: targetPanel })
}
const newVisible = ref(false)
const approvalVisible = ref(false)
const approvalNo = ref('')
const selVisible = ref(false)
const impVisible = ref(false)
const impFields = ref([])
const impLabel = ref('明细')
// 物料清单(WLBOM)批量导入:一个产品一张单(2026-10-21,见 BomImportDialog.vue)
const bomImpVisible = ref(false)
/** 「导入商品数据」弹窗(2026-10-21):勾选商品档案(INV)多行 → 追加到当前单明细 */
const productImpVisible = ref(false)
const scanVisible = ref(false)
const selCfg = ref(null)
// 材料二维码标签(品检分流链:暂收单行 打印标签)
const qrVisible = ref(false)
/** 采购订单·打印材料码弹窗(2026-10-04):批次号在打印时登记,并预约该行数量 */
const materialLabelVisible = ref(false)
const materialLabelNo = ref('')
/**
 * 采购入库单「多仓库入库」弹窗(2026-11-17 用户口径:工具栏一颗按钮 → 和生单一样的界面,
 * 每行 ▾ 展开仓库子行)。列表页与表单页**两处**都要开:列表页打开的单据是内联表单,
 * 用户多半就在这一屏点 —— 只在 PanelxForm 接会漏(2026-11-17 实测报「未定义按钮规则:多仓库入库」)。
 */
const purInMultiWhVisible = ref(false)
const purInMultiWhNo = ref('')
const purInMultiWhRows = ref([])
/**
 * 「打印材料码」弹窗适用的面板族(2026-10-29 用户报障「供应商登录打印材料码时,直接就显示打印成功了,
 * 没有和采购订单一样有弹窗」)。
 *
 * 原来这个分支写死 `panelCode === 'PU_ORDER'`,而供应商采购打印是**另一个面板编码**
 * `SUPPLIER_PU_ORDER`(采购订单的只读副本,同一张 bd_pu_order、同一套按钮,见后端 PanelAliases)
 * ⇒ 供应商点「打印材料码」不进弹窗,落到后面的通用分支直接提示成功,**批次号根本没登记**。
 *
 * 凡是「采购订单这一族」的面板都必须走同一个弹窗:批次号要落库(bd_pu_label/bl_pu_label)、
 * 数量要预约,跳过的后果是标签没批号、订单余量也不扣。
 * ⚠ 以后再加采购订单的副本面板,把它加进这个集合(与后端 PanelAliases 登记保持一致)。
 */
const MATERIAL_LABEL_PANELS = ['PU_ORDER', 'SUPPLIER_PU_ORDER']
/** 打印登记完成后提示一句:内部采购订单=从订单数量隔离成独立一行;供应商按送货单打码=只留痕 */
function onMaterialLabelPrinted({ docNo, batchNo, count, fromDelivery }) {
  const tail = fromDelivery
    ? tt('已按送货单登记材料码')
    : tt('该批数量已从订单数量隔离出来，生单时在明细里直接勾选它')
  ElMessage.success(`${tt('已登记材料码')} ${docNo}（${tt('批次号')} ${batchNo}，${count} ${tt('张标签')}）——${tail}`)
}
/** 多仓库入库拆完:重载列表(明细行已按仓库拆开,必须重新取数才看得到) */
async function onPurInMultiWhSaved() {
  await load()
}
/**
 * 采购订单·打印弹窗(2026-11-07):勾选明细行 + 填本次打印数量(有金额/无金额两个版式共用)。
 * 与「打印材料码」弹窗同一套交互语言,但**不落库**(只影响这张报表,不改订单数据)。
 */
const puPrintVisible = ref(false)
const puPrintNo = ref('')
/** 打开时默认版式:true=有金额(打印采购订单),false=无金额(打印订单无金额) */
const puPrintAmount = ref(true)
/**
 * 走「可编辑打印弹窗」的采购订单面板族 —— 与 MATERIAL_LABEL_PANELS 同口径:
 * 供应商采购打印(SUPPLIER_PU_ORDER)与采购订单(PU_ORDER)是同一张 bd_pu_order 的两个面板编码,
 * 取数与版式完全一致 ⇒ 必须走同一个弹窗,否则供应商点「打印」又退回老的无编辑直接出纸。
 */
const PU_PRINT_PANELS = ['PU_ORDER', 'SUPPLIER_PU_ORDER']
const finishBinNo = ref('')
const finishLabelNo = ref('')
const qrLabels = ref([])

function openQrLabels() {
  const rows = current.value?.detail?.items || []
  const doc = current.value?.['单据编号'] || current.value?.['编号'] || ''
  qrLabels.value = rows
    .filter((r) => r['批号'])
    .map((r) => ({ code: r['物料编码'], name: r['物料名称'], lot: r['批号'], qty: r['暂收数量'], unit: r['单位'], doc, qr: '' }))
  if (!qrLabels.value.length) {
    ElMessage.warning(tt('当前单据明细行均无批号——请先保存(保存时自动取批号)后再打印'))
    return
  }
  qrVisible.value = true
}

/**
 * 条码管理三面板(材料/半成品/成品,2026-10-18)的「打印标签」:
 * 勾选行优先(跨页保留),没有勾选就打印**当前页** —— 三个面板都是 flat 只读报表,没有"当前单据"可挂,
 * 所以不能用暂收单那套 current.detail 取数。标签内容由 barcodeLabel.js 纯函数映射(单测钉住列名);
 * 出纸沿用 QrLabelDialog(二维码 + 卡面 + 浏览器打印),服务端只落**留痕**(谁/何时/哪个码/哪张单)。
 */
async function openBarcodeLabels() {
  // 报表(flat)面板:数据在 reportList(当前页);单据面板才走 blocks
  const b = blocks.value.find((x) => x.isMain) || blocks.value[0]
  const pageRows = reportMode.value ? reportList.value : (b ? qrVisibleRows(b) : [])
  const picked = qrSel.value.size ? pageRows.filter((r) => qrSel.value.has(qrRowKey(r))) : pageRows
  const labels = barcodeLabelsOf(panelCode.value, picked)
  if (!labels.length) {
    ElMessage.warning(tt('当前页没有可打印的条码行'))
    return
  }
  try {
    await request.post('/px/barcode/print', {
      panelCode: panelCode.value,
      items: labels.map((l) => ({ code: l.code, doc: l.doc, qty: l.qty })),
    })
  } catch (e) {
    // 留痕失败就不出纸:否则纸上有码、系统里查不到 —— 与"打印必须可追溯"的口径相反
    ElMessage.error(tt('打印留痕登记失败') + ':' + (e?.response?.data?.message || e?.message || ''))
    return
  }
  qrLabels.value = labels
  qrVisible.value = true
  ElMessage.success(tt('已登记打印 {n} 张').replace('{n}', labels.length))
}

function selectConfigFor(action = '选单') {
  const cfg = cfgCache.value || {}
  const configs = cfg.selectConfigs || {}
  if (configs[action]) return configs[action]
  // 后端目前只下发单来源的 selectConfig(不发 selectConfigs),所以「选XX」下拉项此前一律返回 null、
  // 点了只弹「演示环境暂未实现」—— 与「选单」同样回落到 selectConfig(不影响已能工作的路径)。
  if (action === '选单' || action.startsWith('选')) return cfg.selectConfig || Object.values(configs)[0]
  return null
}
const delMode = ref(false)
const delSel = ref([])

// 产成品→材料联动：当前选中产成品（列表页单据流览内点击产成品明细行）；材料明细按其 子件BOM 存储值过滤
const selectedProduct = ref(null)

// ---------- 明细维护弹窗（主表双击行打开：在弹窗内维护该单明细，新增/删除/保存） ----------
const maintainVisible = ref(false)
const maintainRow = ref(null)
function openMaintain(row) {
  if (!row || row._placeholder) return
  maintainRow.value = row
  maintainVisible.value = true
}
function onMaintainSaved() {
  load()
}

// ---------- 单据浏览器：翻页切单据 ----------
const curIdx = ref(0)
// -1 表示尚未取号的本地纸面，分页、查询和单据选择始终只计算真实单据。
const rdPaper = ref(null)
const localPaper = computed(() => curIdx.value === -1 && rdPaper.value && isRdEditPanel(panelCode.value))
const cur = computed(() => {
  if (localPaper.value) return rdPaper.value
  const l = list.value
  if (!l.length) return {}
  return l[Math.min(curIdx.value, l.length - 1)]
})
const rdEdit = useRdEdit({
  panelCode, cur, canEdit: rdCanEdit, active: instanceActive, saving: inlineSaving,
  dirty: hasUnsavedChanges, refresh: refreshRdPaper,
})
const editPhase = rdEdit.phase
const editHint = computed(() => {
  if (!rdCanEdit.value) return tt('没有编辑权限')
  if (editPhase.value === 'busy') return tt('{user} 正在编辑，当前为只读').replace('{user}', rdEdit.editor.value)
  if (editPhase.value === 'stale') return tt(editConflict)
  if (editPhase.value === 'offline') return tt('暂时无法确认编辑权，已暂停编辑')
  return tt('正在确认编辑权')
})
provide('rdEditAttachments', {
  headers: rdEdit.headers,
  saved: rdEdit.saved,
  async ensureDoc(code) {
    if (code !== panelCode.value || !localPaper.value) return ''
    const row = cur.value
    const saved = await saveInlineDraft('保存为草稿', { skipValidation: true, silent: true, attachment: true })
    return saved && row === cur.value ? docNoOf(row) : ''
  },
})
const { visible: showWithdraw, busy: withdrawing, withdraw: withdrawApproval } = useApprovalWithdrawal(
  panelCode, () => (reportMode.value || sideReadonly.value || supplierReadonly.value ? null : cur.value), openDocByNo,
)

// ---------- 页签级「未保存填写」暂存(2026-10-15 用户报障:切页签时未保存的数据被自动清理)----------
// 未保存的填写不另存一份,它就长在列表行对象上:`:head="cur"`、cur = list[curIdx],子组件
// 按引用直接改这一行。而切面板时下面那个 panelCode watcher 会 `list.value = []` 再重载 ⇒
// 行对象连同填写内容一起被丢掉,回来时是服务端的新行,看起来就是"自动清理"(活体实测:
// 顶部页签互切数据丢失且**不弹**未保存提示;同一面板内部页签互切则原样保留)。
// 于是:离开前把那张单(**含未保存填写**)按面板号暂存,回来时按单号找回同一行放回;
// **页签被 × 掉才丢**(用户口径:没×掉就应该保留)。纯逻辑见 @core/panel/tabDraft。
const tabDraftStash = new Map() // panelCode → { pageNo, row }

/** 深拷贝一行(含 detail.items):暂存后不能再被列表重载牵连 */
function cloneRow(row) {
  try { return structuredClone(row) } catch { /* 含函数等不可结构化值时退回 JSON 口径 */ }
  try { return JSON.parse(JSON.stringify(row)) } catch { return null }
}

/** 离开当前面板前:有未保存填写就把当前这张单暂存下来(干净单据不留副本) */
function stashCurrentPanelDraft(code) {
  const c = String(code || '')
  if (!c || !cur.value || !hasUnsavedChanges()) return
  if (!docKeyOf(cur.value) && !isRdEditPanel(c)) return
  const row = cloneRow(cur.value)
  if (row) tabDraftStash.set(c, { pageNo: query.pageNo, row })
}

/** 页签被 × 掉的暂存就地清掉(要进入的那个面板除外:此刻它的页签可能还没建上) */
function dropClosedTabDrafts(enteringCode) {
  const entering = String(enteringCode || '')
  const keys = [...tabDraftStash.keys()].filter((k) => k !== entering)
  for (const k of stashKeysToDrop(keys, (tabs.tabs || []).map((t) => t.path))) tabDraftStash.delete(k)
}

// 页签被 × 掉**即时**清掉那份暂存(用户口径的另一半:只有 × 掉才该丢)。
// 不等下一次切面板才清 —— 否则"关掉页签 → 再从菜单打开"会把旧填写复活。
watch(
  () => (tabs.tabs || []).map((t) => t.path).join('\n'),
  () => dropClosedTabDrafts(''),
)

/** 回到有暂存的面板:新载入的列表里按单号找回那一行,把未保存填写放回,光标停在那张单 */
function restorePanelDraft(code) {
  const c = String(code || '')
  const draft = tabDraftStash.get(c)
  if (!draft) return
  tabDraftStash.delete(c) // 只放回一次;找不回(单号不在本页)也如实丢弃,不留陈旧副本
  if (isRdEditPanel(c) && !docKeyOf(draft.row)) {
    setLocalRdPaper(draft.row, true)
    return
  }
  const hit = findStashedRow(list.value, draft.row)
  if (isRdEditPanel(c) && (!hit || hit.row.单据状态 !== draft.row.单据状态 ||
      hit.row.__editRevision !== draft.row.__editRevision)) {
    // 保留原始输入及其旧版本，让编辑锁检查冲突，不能把旧输入套用到新版本。
    list.value = [draft.row, ...list.value.filter(row => docKeyOf(row) !== docKeyOf(draft.row))]
    curIdx.value = 0
    inlineDirtyFlag.value = true
    return
  }
  if (!hit) return
  Object.assign(hit.row, draft.row)
  curIdx.value = hit.index
  inlineDirtyFlag.value = true // 放回来的就是未保存的修改(否则基线快照会把它当成"已保存")
}

// 当前单据在全量中的序号(不是页内序号!)——页脚「第 X/N 张」必须用全局序号,
// 否则数据量超过一页后永远显示 1..pageSize(2026-09-20 修:分页显示与实际不符)
const curNo = computed(() => {
  if (localPaper.value || !list.value.length) return 0
  const i = Math.min(curIdx.value, list.value.length - 1)
  return (query.pageNo - 1) * query.pageSize + i + 1
})
/** 总页数(单据面板分页用;与后端 OFFSET/FETCH 口径一致) */
const lastPage = computed(() => Math.max(1, Math.ceil(total.value / Math.max(1, query.pageSize))))

// 立项申请流程状态(rdFlow)—————————— 必须声明在下面那个 immediate watch 之前 ——————————
// ⚠ 2026-10-15 TDZ 修复:该 watch 带 immediate,setup 期间就会调 loadRdFlowState() → clearRdFlow() → 读 rdFlow。
//   而 rdFlow 原先声明在 4906 行(远在这个 watch 之后) ⇒ 每次进**任何**面板页都抛
//   `ReferenceError: Cannot access 'rdFlow' before initialization`(Vue 捕获后仍渲染,
//   所以面板看着正常,但立项流程状态永远加载不到、控制台每次报错)。
//   声明本身是纯字面量初始化,不含依赖,前移安全。
// 判据(能不能点)全部来自后端 rdApprovalFlowState —— 前端不自己重算,免得与门禁漂移。
const RD_FLOW_PANEL = 'RD_APPROVAL'
const rdFlow = reactive({
  status: '', level: '', liaison: '', liaisonName: '', owner: '', ownerName: '',
  // 2026-10-19 流程第 4 步:责任人确认收到(后端 rdApprovalFlowState 的唯一真源)
  ownerAck: '', ownerAckAt: '',
  canDispatchLiaison: false, canConfirmOwner: false, canConfirmReceipt: false, canGradeDispatch: false,
  // 2026-10-28 第二轮:定级分发按钮并入审批通过后,「已审批但无对接人」的历史单补救入口
  canRepairLiaison: false,
})
/** 状态已定形(已审核/已归档)才谈得上分发与确认;仅用于按钮提示文案的分支 */
const isRdSettled = computed(() => ['已审核', '已归档'].includes(rdFlow.status))
const rdFlowUsers = ref([])

// ⚠ 「面板/当前单据变化 → 刷新这几个研发态」的 immediate watcher **不能写在这里**(2026-10-15 修):
//   immediate 回调在 setup 期同步执行,而 loadRdFlowState → clearRdFlow 读的 rdFlow 定义在**后面**
//   (const,未初始化即访问 ⇒ TDZ),于是**每开一张单据都抛一次**
//   `ReferenceError: Cannot access 'rdFlow' before initialization`
//   (生产包里是 `Cannot access 'Rl' before initialization`,见 tools/archive/_probe-panel-runtime-errors.mjs)。
//   异常被 Vue 吞掉、页面照常渲染,所以一直没被业务发现,但它让**首次进入**研发面板时 rdFlow 状态为空
//   (切一次面板才对)。移到 loadRdFlowState 定义之后注册(见下方同名 watch),语义不变。
//   ⚠ 合并(2026-10-17):下方那条 watch 的加载清单里已含 loadSpecDrift()/loadProdDrift()
//     (规格书漂移 + 产品信息表漂移两条黄条),改动清单时两处注释一起看。

/* 批次号「材料码锁定」(2026-10-04 用户口径:凡**有关打印明细生成的单据**都不可以修改批次号)。
   判定在服务端:该单的来源链里有没有**隔离行键**(`{订单号}#{行id}@{打印行id}`)的 ACTIVE link ——
   有 ⇒ 它是由材料码(打印明细)生出来的,标签上已印那个号,草稿态也不许改。
   只对**批次链路单据**(表头有「批次号」字段)问,别的面板一次多余请求都不发。 */
const printBatchLock = ref({ 锁定: false, 批次号: '', 依据: '' })
watch(() => [panelCode.value, curDocNo.value], async () => {
  printBatchLock.value = { 锁定: false, 批次号: '', 依据: '' }
  const no = String(curDocNo.value || '')
  if (!no || !batchChainPanel.value) return
  try {
    const r = await engine.puLabelBatchLock(panelCode.value, no)
    if (r && String(curDocNo.value) === no) printBatchLock.value = r
  } catch { /* 端点不可用(旧后端)时按"不锁"处理,不阻断打开单据 */ }
}, { immediate: true })

// 文书默认值:文书面板的「新增」= directAdd 建一张空白草稿(库端 saved='N'),此时 draftEditable 为真,
// 本 watch 生效。锁定字段(申请立项人/负责人)只在「本次新增且尚未保存过」时带出——用 isFreshAddedDoc()
// 判定(跨刷新可靠),绝不在打开既有单据时改它,否则弃审后再打开会把申请人改成操作人(冒名)。
// 默认值真源见 core/panel/docDefaults.js
// 注意:watch getter 在 setup 时立即求值,必须位于 draftEditable/cur 定义之后
watch(
  () => [isApprovalDoc.value, draftEditable.value, cur.value?.['单据编号']],
  () => {
    if (!isApprovalDoc.value || !draftEditable.value || !cur.value) return
    applyDocDefaults(panelCode.value, cur.value, user, {
      isNew: !!localPaper.value || isFreshAddedDoc(),
      today: todayStr(),
      // 声明式默认值(yj_panel.config.headDefaults,后端 buildMeta 下发)。
      // 关键:后端「新增」建单时已把默认值写库,但前端新建后的本地草稿是空的 ——
      // 不在这里补,就会出现"库里是保密、屏幕上却空着"的错位(本轮实测)。
      headDefaults: cfgCache.value?.metadata?.headDefaults || null,
    })
  },
)

// 「编辑人 / 表单管理人」自动带入(2026-10-28 用户口径):
//   · 产品信息表:编辑人 = 当前编辑账号姓名;
//   · 组装工艺清单:表单管理人也 = 编辑人 ——「选择产品编号之后就自动带入,或者进行其他编辑也自动带入」。
// 只改**显示值与保存报文**(cur 是保存时回传的表头对象),不主动置脏:
//   用户没有别的改动就不该弹「未保存」提醒。落库权威仍在服务端(ButtonService 每次保存按登录人回写),
//   所以即使这一格没被前端改到,存下去也一定是当前登录人。
// 2026-11-17：RD_ASM_PROC 的「表单管理人」已改为**固定柴善银**（用户口径「是固定的」），
//   故从这里移除 —— 否则每次打开/编辑草稿都会把纸面值改写成当前登录人（生产实测：
//   库里已是柴善银，界面却被盖成「系统管理员」，就是这个监视器干的）。
//   产品信息表的「编辑人」= 当前编辑人，属于另一件事，保留。
const EDITOR_STAMP_FIELDS = { RD_PROD_INFO: '编辑人' }
watch(
  () => [panelCode.value, draftEditable.value, cur.value?.['单据编号'], JSON.stringify(cur.value || {})],
  () => {
    const key = EDITOR_STAMP_FIELDS[panelCode.value]
    if (!key || !cur.value || !draftEditable.value) return
    const name = String(user.realName || user.userName || '').trim()
    if (!name || cur.value[key] === name) return
    cur.value[key] = name
  },
)

// 采购入库单批次号(2026-10-04 口径变更):批次号不再由前端「按单据日期预设」——
// 它由**服务端在生单那一刻**定稿(2026-10-19 起 = **纯日期 yyyyMMdd**,如 20261019),
// 并沿 暂收 → 检验 → 入库 逐站继承;BatchService.syncBatchNo 在每次保存/审核时把单头值同步到全部明细行。
// 因此这里**不再需要**「单据日期 → 批次号」联动(旧的 applyDocDefaults/syncBatchNoWithDocDate 调用已删除):
// 前端再预设一个号,只会与生单继承来的号打架。

watch(cur, (v) => {
  current.value = v
  // 工序检验三单(首件/制程/组装成品,2026-10-21 用户口径「检验人员默认当前电脑端的用户,
  // 而不是 system(手机端报工吸收)」):后台吸收出单不再写检验员,PC 打开可编辑草稿时带出
  // **当前登录人姓名**。必须在 markSavedSnapshot 之前 —— 否则带出的值会被算成"未保存修改",
  // 离开单据时误弹守卫。口径真源见 @core/qc/qcInspector.js(后端保存时同一口径兜底)。
  if (draftEditable.value) applyInspectorDefault(panelCode.value, v, user)
  markSavedSnapshot() // 基线快照跟随当前单据:静默切单后不重打会快照错位,导致后续误判"有未保存修改"
  detailRefVisible.value = false
  detailRefPick.value = null
  // 产成品→材料联动：默认不选中（点击产成品明细行才过滤材料明细），切换单据时重置
  if (selectedProduct.value) selectedProduct.value = null
  // 检验单族:换单后把声明过的固定检验项补成真行(端盖两头/管身两侧…)⇒ 分区里直接可填。
  // 自动补的行若整行没填,保存时会被剔除(见 stripBlankAutoRows),故不会往库里留空行。
  autoFixedKeys.clear()
  ensureFixedRows()
})

/** 面板内切单守卫(翻页/点行):当前单有未保存修改时弹三态窗,干净则直切 */
async function guardDocSwitch(nextIdx) {
  if (nextIdx === curIdx.value) return
  if (guardAsking) return // 弹窗进行中:忽略后续切单动作,防绕过弹窗
  if (!hasUnsavedChanges()) { curIdx.value = nextIdx; return }
  guardAsking = true
  pendingLeave.value = null
  pendingAction = async () => { curIdx.value = Math.min(nextIdx, Math.max(0, list.value.length - 1)) }
  askUnsavedLeave()
}

/** 翻页动作守卫(含跨页):脏时弹三态窗,选择后执行原翻页逻辑 */
async function guardPageAction(run) {
  if (guardAsking) return // 弹窗进行中:忽略后续动作,防绕过弹窗
  if (!hasUnsavedChanges()) { await run(); return }
  guardAsking = true
  pendingLeave.value = null
  pendingAction = run
  askUnsavedLeave()
}

// ═══ 左侧「单据选择」栏(对齐 PANDA 暂收入库单选择):按面板启用,点行切换右侧当前单据 ═══
// 值=该单据左栏的中间列(重要字段);首列单号/次列日期/末列审核状态由下方组装兜底(键含各单据别名);
// 中间列支持字符串(行键)或列对象(derive 派生列,如采购入库的 ERP 状态)
/** 左栏「单据选择」每页条数(整页翻的步长;2026-09-20 按用户口径统一 50 条,
 *  原 QC_RECV/QC_INSP/QC_RETURN 面板配置是 20 条 → 带左栏的面板一律按此值分页) */
const RAIL_PAGE_SIZE = 50
/** 左栏「ERP单」派生列(采购入库/销售出库/材料出库/其他出库/其他入库 共用**同一判据**):
 *  行上没有现成字段,由 ERP单号/是否已转ERP 推出 —— 已转 = 转ERP成功才有
 *  (ERP单号成功回填、弃审清空;「是否已转ERP」是首选信号)。
 *  五个面板同款,故只此一处定义 —— 新增带左栏的转ERP单据直接引用,别再复制粘贴。 */
const ERP_TAG_COL = {
  label: 'ERP单', align: 'center', tag: true,
  derive: (row) => (String(row?.['是否已转ERP'] ?? '') === '是' || String(row?.['ERP单号'] ?? '').trim() !== '' ? '已转' : '未转'),
}
/**
 * 左栏「明细派生列」:有些定位单据的信息**只在明细行上**(来料检验单的 物料编码/物料名称 ——
 * qc_insp 头表根本没有这两列),而左栏的行 = 列表行(后端只下发头表字段 + detail.items)。
 * 取值口径收在 @core/panel/docRailDetail(纯函数 + 单测),这里只做引用,别再本地复制一份。
 */
const DOC_RAIL_PANELS = {
  // 送料暂收单(2026-09-20 面板编码由 SL_RECV 改;原「部门」列实测 12 单仅 1 单有值,按链路可见性换成采购订单号,再加批次号)
  // 「采购订单号」走 poRailColumn(2026-12-02 用户口径「只显示一个采购订单号,并且用...表示有多个订单号」):
  //   合单生单会把全部来源订单号用「、」写进表头 ⇒ 原来的裸字符串列把整格撑到几百 px,别的列全被挤走;
  //   现在只印第一个号 + `...`,完整串仍在本单纸面/明细行的「采购单号」上看。
  QC_RECV: ['供应商', poRailColumn(), '批次号'],
  // 来料检验单(2026-11-20 用户口径:「来料检验单左侧的栏目进行修改,供应商无需显示,显示物料编码物料名称」):
  //   供应商对本单不承载信息(同一供应商一天可能十几张单),品质在左栏要的是"这张单检的是哪个料"。
  //   ⚠ 物料编码/物料名称是**明细字段**(qc_insp 头表没有这两列)⇒ 用 derive 列从明细去重派生,
  //   别再往 DOC_RAIL_PANELS 里写裸字符串(裸字符串走 keys 取行键,永远取不到)。
  QC_INSP: [
    detailRailColumn('物料编码'),
    detailRailColumn('物料名称'),
    // 采购订单号同样只印一个号 + `...`(2026-12-02,与送料暂收单同一口径)
    poRailColumn(),
    '批次号',
  ],
  // 检验数据记录(QC_INSP_REC,2026-12-16 用户口径「检验数据记录单据做分页,待处理(未提交与待审批)/全部(已审核与待处理)」):
  //   原面板没有左栏,只能靠顶部 ◀ ▶ 一张张翻;补齐与来料检验单同款的「检验数据记录选择」栏
  //   (单号 | 日期 | 物料名称 | 物料批次 | 审核状态),后端分页 50 条/页、点行即切单。
  //   两段页签(待处理/全部)登记在 @/business/railStatusTabs.js;中间列只取表头真实有值的短字段
  //   (物料名称/物料批次都是 qc_insp_rec 的 header 字段,随列表行下发;规格型号太长不进左栏)。
  QC_INSP_REC: ['物料名称', '物料批次'],
  QC_SELF_INSP_REC: ['物料名称', '物料批次'],
  // 暂收退料单(2026-10-19 接入转ERP ⇒ 左栏补「ERP单」派生列,与其余五张出入库单同款):
  // ERP单号/是否已转ERP 两列由本批迁移给 qc_return 加上并登记 yj_field,随行下发 ⇒ 直接派生。
  QC_RETURN: ['供应商', '检验单号', '批次号', ERP_TAG_COL],
  PU_ORDER: ['供应商'],          // 采购订单(币种列 2026-09-16 按用户口径删)
  // 供应商采购打印(2026-10-25 用户口径「是多做一个和采购订单一样的供应商面版」):
  //   **与采购订单同一份左栏**(单号 | 日期 | 供应商 | 审核状态)—— 它是采购订单的元数据副本,
  //   不登记在这里就没有左栏,也就"和采购订单不一样"了。
  SUPPLIER_PU_ORDER: ['供应商'],
  SO_ORDER: ['客户'],            // 销售订单(对齐采购订单:中间列只留往来单位,采购=供应商/销售=客户)
  PURCHASE_IN: ['供应商', '批次号', ERP_TAG_COL], // 采购入库单(入库类别列 2026-09-16 按用户口径换成 ERP 转入状态;2026-09-20 加批次号)
  // 三张出库单(2026-10-15 用户口径:「为成品出库、销售出库与材料出库,都配置与销售订单一样的订单选择列」)
  // 左栏结构与销售订单**完全一致**(单号 | 日期 | 中间1列 | 审核状态,同一套 docRailCfg 组装),
  // 只把中间列按各自单据语义填「这张单归属于谁/走哪条线」——这三个面板都没有「客户」字段
  // (实测 yj_field:仅 SALE_OUT 有 客户),故硬填「客户」只会得到一列全空(列名对齐而数据对不齐),
  // 改按**实测有值率**挑列(HSDZ_MES 计数:nz/total —— 空列等于没配):
  //   SALE_OUT     → 客户      :销售出库对象,与销售订单同义(54/54 有值)
  //   MATERIAL_OUT → 生产线   :材料出库归属产线(2026-10-21 用户口径:原「生产车间」改名「生产线」,
  //                              值由生产领料按工单带入;左栏列必须跟着换,否则按旧键 生产车间 取不到值)
  //   FINISH_IN    → 加工单号  :产成品入库的来源工单(1/1 有值;其 生产车间/业务类型/仓库 均 0/1 恒空)
  // 🔴 2026-10-15 第二轮(用户口径):销售出库单还要显示「销售订单号」+「ERP单」——
  //   它是从销售订单生单/选单过来的,左栏要能一眼看到来源订单;生产领料单同样要 ERP单。
  //   列序 = 单号 | 日期 | 销售订单号 | 客户 | ERP单 | 审核状态(销售出库);
  //   ERP单 复用采购入库同款**派生列**(已转/未转 彩色标签),不是新字段 ——
  //   两张单的 ERP单号/是否已转ERP 实测都已在 yj_field 且可见,故直接可派生。
  SALE_OUT: [
    '销售订单号',
    '客户',
    ERP_TAG_COL,
  ],
  MATERIAL_OUT: ['生产线', ERP_TAG_COL],
  // 产成品入库(2026-10-16 用户口径:「产成品入库选择的左侧少了一个 ERP单号这个状态记录」):
  //   其余五张出入库单的左栏都带 ERP_TAG_COL(已转/未转 ERP 派生标签),唯独本单只有「加工单号」⇒ 补齐。
  //   ERP单号/是否已转ERP 两个字段实测均已在 yj_field(FINISH_IN)且随行下发,故可直接派生。
  FINISH_IN: ['加工单号', ERP_TAG_COL],
  // 其他入库单/其他出库单(2026-10-16 用户口径:同采购入库单配「XX单选择」左栏)——两张单都没有「客户」,
  // 中间列按**实测有值率**挑(HSDZ_MES 计数,空列等于没配;「业务类型」实测 14/14 与 78/79 恒为
  // 「其他入库 / 其他出库」,是常量列=不承载信息,故不入列):
  //   OTHER_IN  → 供应商 :14/14 有值(金蝶 supplier_number=GYS00014 / supplier_name=KG,是金蝶档案真名,
  //                        非映射错位),与采购入库单的中间列同义;部门/经手人实测 0/14 恒空。
  //   OTHER_OUT → 部门 | 经手人 :78/79 · 78/79 有值(其余候选:供应商该单无此字段)。
  // ERP单 复用上面 ERP_TAG_COL(两单的 ERP单号/是否已转ERP 均在 yj_field 且随行下发,实测均已转)。
  OTHER_IN: ['供应商', ERP_TAG_COL],
  OTHER_OUT: ['部门', '经手人', ERP_TAG_COL],
  // 调拨单/盘点单(2026-10-18 用户口径「功能和界面要和出入库单对齐,图片上的也要有」):
  // 与其余出入库单同款左「XX单选择」栏(单号 | 日期 | 中间列 | 审核状态),中间列按语义挑:
  //   TRANSFER  → 部门 | 经手人 :调出/调入仓与数量在明细上,左栏看不出归属,故给"哪个部门谁办的";
  //   STOCKTAKE → 盘点类型 | 盘点人 :全盘/抽盘 + 谁盘的(仓库在明细行上,不是单头)。
  // 两单的 ERP 留位列暂不进左栏:转ERP 未接(见 migrate-transfer-stocktake-align-20261018.sql §六),
  // 恒显示「未转」会误导用户以为同步失败。
  TRANSFER: ['部门', '经手人'],
  STOCKTAKE: ['盘点类型', '盘点人'],
  // ── 2026-10-19 用户口径(task 7 of 10.19问题单)──
  // 「带左侧选择单据目录(包括状态显示)。特采单与质量单据下面的单据都需要增加一个和来料检验单一样的选择。」
  // ⇒ 特采单(QC_TC_IN)与「品质管理·质量单据」一族补齐同款左栏(单号 | 日期 | 中间列 | 审核状态)。
  // 中间列一律挑**该面板表头里真实有值**的字段(这些面板都是文书式/纸面,表头字段少、空列等于没配):
  //   QC_TC_IN → 供应商 | 采购单号 :特采单就挂在某供应商某张采购订单进来料上;
  //   QC_BHG   → 客户名称 | 产品名称 :不合格报告(制程)是客户×产品的分析;
  //   QC_BHC   → 产品编码 :不合格品处理单(制程)同族;
  //              2026-11-23 用户口径「这个客户名称不显示，修改为产品编码」⇒ 左栏只留产品编码
  //              (客户名称对制程不合格单常为空/不是定位键；产品编码才是生产/品质对单的编号)。
  //   QC_BHZ   → 物料编码 | 物料批次 :不合格品处理单(自制物料)没有客户,按物料+批次定位;
  //   QC_JJF   → 物料编码 | 批次号   :紧急放行按物料批次放行;
  //   QC_SCP   → 物料编码 | 物料批次 :试产材料使用申请同族;
  //   QC_LYB   → 供应商   | 物料编码 :来料异常分析报告是供应商来料问题;
  //   QC_SCY   → 工单号 | 工单行号 | 产品/物料编码，区分同工单的不同行。
  QC_TC_IN: ['供应商', '采购单号'],
  QC_BHG: ['客户名称', '产品名称'],
  QC_BHC: ['产品编码'],
  // 不合格品处理单(成品)(2026-11-24):与制程单同族,左栏同样按产品编码定位
  QC_BHCP: ['产品编码'],
  QC_BHZ: ['物料编码', '物料批次'],
  QC_JJF: ['物料编码', '批次号'],
  QC_SCP: ['物料编码', '物料批次'],
  QC_LYB: ['供应商', '物料编码'],
  QC_SCY: ['工单号', '工单行号', '产品/物料编码'],
  // ── 2026-10-21 用户口径 ──
  // 「为当前的制程检验单、首件检验单,以及成品检验单增加目录。都添加在左侧部分。」
  // ⇒ 三张工序检验单补齐同款左「单据选择」栏(单号 | 日期 | 中间列 | 审核状态),点行即切单。
  //   中间列统一取 **工单号 + 产品编码**:
  //   · 三张单都是"一张检验记录对应一个生产工单行",而单号(ZC-/SJ-/ZJ-)本身看不出是哪张工单 ⇒ 工单号必给;
  //   · 产品编码用来肉眼定位(2026-11-20 用户口径:「出货检验(功能)不需要显示产品名称修改为产品编码」
  //     —— 产品名称多个编码同名(如 T401/T410 都叫「A级烧结炭棒/滤芯」),同名不同料时名称反而认错,
  //     生产/品质对单靠的是编码);qc_proc_insp_head 该列实测有值,故直接进中间列。
  //     ⚠ 历史手工单(如 SJ-2026-10-0064)只有 单号/日期 —— 全库口径 工单号 424/488(首件)、429/448(制程),
  //       这类行中间列留空是数据本身如此,不是没配列;
  //   · 工序/检验类别在三张单里是常量(成型/组装),批次号只有部分单有 ⇒ 都不进中间列(空列等于没配)。
  //   渲染分支:制程/首件走纸面 approval-layout(2026-10-19 已接入该栏),组装成品走单据卡片 doc-rail-layout,
  //   两处 v-bind 的是同一份 railBind,不用再各写一套。
  QC_PROC_INSP: ['工单号', '产品编码'],
  QC_FIRST_INSP: ['工单号', '产品名称'],
  QC_ASM_INSP: ['工单号', '产品编码'],   // 2026-11-24 用户口径「出货检验表观的侧边栏也把产品名称修改为产品编号」(与功能单同款)
  // 出厂检验报告(2026-11-01 用户口径「和首件检验单相同的形式」):
  //   面板改成纸面 approval-layout 后,左侧也补同款「单据选择」栏(单号 | 日期 | 中间两列 | 审核状态);
  //   中间列 = **工单号 + 产品名称**,与首件/制程检验单同款:
  //   2026-11-01 下午「生产批次锚」落地后,报告头已记 工单号/工单行号(qc_oqc_head.工单号),
  //   一个工单行 = 一个生产批次 ⇒ 左栏给工单号,业务能一眼对上生产批次;
  //   客户名称改由纸面抬头显示(报告按工单行/产品定位,不再以客户为索引)。
  QC_OQC_REPORT: ['工单号', '产品名称'],
  // 巡线检验(成型车间巡线记录表 QC_LINE_PATROL,2026-11-14):
  //   一张记录表 = 一个班次/一条线的巡线记录,现场会按天开多张 ⇒ 与首件/出厂检验报告同款左栏
  //   (单号 | 日期 | 中间列 | 审核状态),点行即切单。
  //   ⚠ 中间列只留空数组:左栏的列取的是**列表行(=表头字段)**的值,而本面板表头只有
  //     单据编号/单据日期/审核人/审核时间/单据状态 —— 「车间 / 巡线人员」是**明细块级列**,
  //     列表行上根本没有这两个键(实测配上去就是两列空白)。故左栏只给 单号|日期|审核状态,
  //     车间/巡线人员进纸面里看。
  QC_LINE_PATROL: [],
  // 检验委托单(INSP_COMMISSION,2026-11-15):一张委托单 = 一次委托检验,会按客户/样品开多张
  // ⇒ 与来料检验单/首件/出厂检验报告同款左栏(单号 | 日期 | 中间列 | 审核状态),点行即切单。
  //   中间列取表头里真实有值的三个业务键(全部是 yj_field 的 header 字段,随列表行下发):
  //   · 委托单位 —— 委托方(与「来料检验单」左栏的供应商同义,一眼看出是谁的委托);
  //   · 样品名称 —— 送检的是哪个样品;
  //   · 检验类别 —— 本单从送样登记表带入的检验项目摘要(纸面/列表同源),
  //     左栏能看到"这单测了哪些项",不用逐张点开。
  INSP_COMMISSION: ['委托单位', '样品名称', '检验类别'],
  // 长物料名限制在一列，给右侧测试记录留出空间。规格与供应商均在汇总页显示。
  QC_MATERIAL_TEST: [{ label: '物料名称', clampPx: 110 }],
  // 生产退料单(MATERIAL_RET,2026-11-18 用户口径「生产退料少了这一块」——
  //   截图里送料暂收单那张「XX选择」左栏,生产退料单没有,补成与其余出入库单同一栏):
  //   中间列按**实测有值率**挑(HSDZ_MES_TEST 12 张:工单号 6/12、领用人 9/12、ERP 状态 5/12),
  //   退料类别 / 来源单号 / 部门编码 / 生产车间 / 领料类型 / 金蝶单据状态 实测全 0 ⇒ 空列等于没配,一律不入列;
  //   业务类型 12/12 但恒为「生产退料」= 常量列,不承载信息,同样不入列。
  //   ERP 列复用 ERP_TAG_COL(本单 ERP单号/是否已转ERP 均已在 yj_field 且随列表行下发),
  //   与 MATERIAL_OUT/PURCHASE_IN 等同款;最后一张是本单唯一的单据级线索来源(工单号 = 加工单号)。
  MATERIAL_RET: ['工单号', '领用人', ERP_TAG_COL],
  // 销售退货单(SALE_IN,2026-11-18 用户口径「销售退货页补齐」—— 与生产退料单同批补齐的姊妹单,
  //   同样是 2026-11-13 新建、同样漏登记 ⇒ 页面没有左栏):
  //   中间列按**实测有值率**挑(HSDZ_MES_TEST 现有 3 张:客户 3/3、是否已转ERP 2/3、退货原因 1/3;
  //   销售订单号 0/3、退货类别 0/3、部门 0/3、经手人 0/3 —— 空列等于没配,故不进列)。
  //   ⚠ 销售订单号暂不进左栏 ≠ 以后也不进:现有 3 张单都还没挂订单(手工建单),
  //     等退货单真正从销售订单/出库单选单过来、该列有值了,在这里加一个字符串即可。
  //   ERP 列复用 ERP_TAG_COL(本单 ERP单号/是否已转ERP 均在 yj_field 且随列表行下发),
  //   与 SALE_OUT / MATERIAL_OUT 等出入库单同款。
  SALE_IN: ['客户', ERP_TAG_COL],
  // 工艺路线(ROUTE,2026-12-03 用户口径「工序路线中增加侧边栏目录」):
  //   原来只能靠顶部 ◀ ▶ 翻十几张,看不到"有哪些路线" ⇒ 补上与送料暂收单同款的单据选择栏
  //   (编号 | 生效日期 | 工艺路线名称 | 审核状态),点行直接切到该条路线。
  //   中间列只放工艺路线名称(编码已在首列、生效日期在次列;分组/工艺类型多为空,空列等于没配)。
  ROUTE: ['工艺路线名称'],
}
/**
 * 左栏「单据状态」页签(2026-11-10,出货检验单 = 制程检验单 QC_PROC_INSP)。
 * 【用户原话】「出货功能检验中在左侧的列表中增加对应的页签实现已审核的完成单据和未完成的分开显示,
 *   增加在当前列表处的部分,不要修改其他页面的这个组件我先确认查看」
 * 【范围】2026-11-12 用户口径「这个页签也为当前的出货检验表观增加」⇒ 出货检验表观(QC_ASM_INSP,
 *   原组装成品检验单)也登记一份;2026-11-13 用户口径「为当前的首件检验单也增加这三个页签」⇒
 *   首件检验单(QC_FIRST_INSP)再登记一份。三张工序检验单同一套左栏/状态口径,都按 未完成/已完成 分堆。
 *   2026-12-04:采购订单 / 销售订单 / 供应商采购打印也登记了**两段**页签(未完成 / 全部)。
 * 【为什么按面板登记】用户明说「不要修改其他页面的这个组件」⇒ 页签是**按面板登记**的能力:
 *   只有出现在登记表里的面板,左栏才会出现页签条;没登记的(其余 20+ 个带左栏的面板)左栏
 *   与改动前**完全一致**(DocSelectRail 收到 tabs=[] 就不渲染页签条)。
 * 【键值语义】检验单族三键 todo/done/all;订单族两键 todo/all(口径差别见下):
 *   · todo = 未完成 —— 检验单:done 的补集(草稿/审批中/未审核);订单:**已审核 且 金蝶未关单**;
 *   · done = 已审核的完成单据(仅检验单族)—— 口径与后端 QueryService 的 docStatus()/
 *            STATUS_TAB_KEY 逐条对齐:未作废、未中止、未删除申请,且(审核人 shr 非空
 *            或 archived='Y' 或 effective='Y' 或 erp_close_state='S');
 *   · all  = 全部(不加任何过滤,与改动前同一条 SQL)。
 * 【顺序与默认页签】2026-11-11 用户口径:「把未完成放在最左侧作为打开页面的默认选项」
 *   ⇒ **数组顺序即渲染顺序,且第一项就是默认页签**(railStatusTabDefault 取首项,见下)。
 * 【谁来过滤】过滤在**后端**(左栏是后端分页 50 条/页,前端只过滤当前页 = 骗人):
 *   前端只负责把当前页签键塞进 condition 控制键 `_statusTab`(见 load() 里的派生),
 *   后端 QueryService 按面板分档翻译成 WHERE(STATUS_TAB_PANELS / ORDER_TODO_PANELS)。
 * 【登记表在哪】已抽到 `@/business/railStatusTabs`(纯数据 + 单测);本文件只引用,别再往这里加。
 */
const RAIL_STATUS_TABS = railStatusTabsMap

/**
 * 「单据预览」右栏表格的中间列（2026-11-13）。
 *
 * <p>⚠ **不能登记进 DOC_RAIL_PANELS** —— 那张表是"这个面板有左侧单据选择栏"的开关，
 * `docRailCfg` 读它、两个左栏渲染点（网格分支 / 纸面分支）都 `v-if="docRailCfg"`。
 * 我图省事把 RD_PROD_INFO / RD_APPROVAL 加进去后，**左边平白多出一条左栏**
 * （用户 2026-11-13 报障：「把左边的删掉，现在多了」）。</p>
 *
 * <p>故预览的列配置独立放这里，只被 {@link previewRailBind} 使用，左栏完全不受影响。</p>
 */
const PREVIEW_COLUMNS = {
  // 中间列按"找单线索"挑，且是实测有值的短字段
  RD_PROD_INFO: ['产品编号', '产品名称', '客户名称'],
  RD_APPROVAL: ['客户名', '项目等级', '申请立项人'],
}
/** 左栏标题 =「面板名 + 选择」。分词语言(英/德/俄/越…)两词相接必须留空格,否则英文下显示成
 *  "Other inbound delivery notesSelect";中/日/韩/泰文直接相接才对。故按「两侧是否都是表音文字
 *  字母」判,不硬编码语言清单 —— 中文面板名照旧零间距。 */
function railTitle(name) {
  const base = String(name || '')
  const suffix = tt('选择')
  const wordish = (ch) => /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/.test(ch || '')
  return wordish(base.slice(-1)) && wordish(suffix[0]) ? base + ' ' + suffix : base + suffix
}
const hasGeneration = computed(() => Object.keys(pushTargets.value).length > 0)
const showGenerationStatus = computed(() => showsGenerationStatus(panelCode.value))
const generationColumns = computed(() => showGenerationStatus.value
  ? [{ label: '生单状态', keys: ['生单状态'], align: 'center', tag: true }]
  : [])
function openRailProgress(row) {
  const target = progressTarget(user, row)
  if (target) router.push(target)
  else ElMessage.warning(tt('无查看该面板的权限') + ' · ' + tt('生产工序进度看板'))
}
const docRailCfg = computed(() => {
  const middles = DOC_RAIL_PANELS[panelCode.value]
  if (!middles) return null
  const columns = [
    // 单号候选键(2026-12-03 补 工艺路线编码:ROUTE 面板的编号列不叫「编号」)
    { label: '单号', keys: ['编号', '单据编号', '单号', '工艺路线编码'], align: 'left', no: true },
    // 日期候选键(同上:ROUTE 的单据日期列是「生效日期」)
    { label: '日期', keys: ['日期', '单据日期', '生效日期'], align: 'left' },
    ...middles.map((m) => (typeof m === 'string' ? { label: m, keys: [m], align: 'left' } : m)),
    // 审核状态候选键(ROUTE 用「审核状态」,其余单据用「单据状态」)
    { label: '审核状态', keys: ['单据状态', '审核状态'], align: 'center', tag: true },
    ...generationColumns.value,
  ]
  if (['QC_PROC_INSP', 'QC_ASM_INSP'].includes(panelCode.value)) {
    const workOrder = columns.find(c => c.label === '工单号')
    if (workOrder) workOrder.onClick = openRailProgress
  }
  return { title: railTitle(panelName.value), columns }
})
/** 左栏状态页签(2026-11-10):只有登记在 railStatusTabs.js 里的面板才有,其余面板恒为 [](零影响) */
const railStatusTabs = computed(() => railTabsOf(panelCode.value))
/** 页签默认键 = 登记表的**第一项**(QC_PROC_INSP = todo 未完成,2026-11-11 用户口径
 *  「把未完成放在最左侧作为打开页面的默认选项」);未登记页签的面板恒 'all'(不过滤)。
 *  ⚠ 默认值由**数组顺序**决定,别在别处硬写 'todo':以后谁调了顺序或加了面板都以登记表为准。 */
const railStatusTabDefault = computed(() => railDefaultTab(panelCode.value))
/** 当前生效的状态页签键;初值只是首帧占位,进面板/切面板时由 load() 置成 railStatusTabDefault */
const railStatusTab = ref('all')
const railCollapsed = ref(false)
/**
 * 左栏「列表排序方式」(2026-12-03 用户口径「多一个可以设置的选项,就是可以选择未处理的先排序
 * 再按时间排序还是正常按时间顺序排序。每个列表都加上这个」)。
 *
 * · `time`    = 老口径:单据日期倒序(最新在上),后端 ORDER BY 不变;
 * · `pending` = **未处理优先**:未处理 = 不是已审核 **或** 未转ERP(二级审核等中间态不单独算),
 *              组内仍按单据日期倒序 —— 排序在**后端**做(SQL ORDER BY),不在前端排当前页
 *              (前端排 = 只把 50 行里的未处理挑到最上面,翻页后又乱,等于骗人)。
 *
 * 口径/记忆键/传参判据全在 @/business/railSort(纯函数 + 单测),这里只做状态与请求接线。
 * 作用域:只有 `metadata.pendingSort` 为真的面板才出这个下拉(= 参与转ERP链的单据:
 * 采购入库/销售出库/产成品入库/材料出库/其他出入库/暂收退料/采购订单/退料/调拨/盘点);
 * 不合格品处理单、各类检验单没有「是否已转ERP」列 ⇒ 不出,界面与改动前一模一样。
 */
const railSortMode = ref(RAIL_SORT_TIME)
/** 本面板是否给「未处理优先」下拉(能力位由后端下发,见 PanelConfigService#hasErpFlagColumn) */
const railSortOn = computed(() => railSortVisible(cfgCache.value?.metadata?.pendingSort))

/* ── 左栏「日期范围」(2026-12-07,供应商采购打印) ──────────────────────────────
 * 用户口径:「供应商打印:做个过滤,可以只看某个时间段的单据,并且固定下来,现在先固定下来为今年
 * 2026-1-1到现在。供应商配置那可以统一设置默认配置。每个供应商可以在这个基础上再单独修改,
 * 并且保存记忆。」
 * 口径:
 *   · 只有 SUPPLIER_PU_ORDER 画这一行(其余面板左栏与改动前完全一致);
 *   · 初值 = 后端「当前会话生效值」(供应商账号覆盖 → 全局默认 → 2026-01-01 至今);
 *   · 改了之后:供应商会话**立即存回自己账号**(保存记忆);内部账号只在本次会话生效;
 *   · 过滤在**后端**做(传 _dateFrom/_dateTo,见 QueryService.appendDateRangeFilter)。 */
const railDateFilter = computed(() => String(panelCode.value) === 'SUPPLIER_PU_ORDER')
const railDateFrom = ref('')
const railDateTo = ref('')
/** 已从后端取过初值(每个面板实例只取一次;切面板时归零) */
let railDateInited = false
let railDatePromise = null

/** 取当前会话生效的日期范围(只取一次;失败回落 2026-01-01 ~ 至今,与用户口径一致) */
async function ensureRailDateRange() {
  if (!railDateFilter.value || railDateInited) return
  if (railDatePromise) return railDatePromise
  railDatePromise = (async () => {
    try {
      const p = await engine.supplierPortalPref()
      railDateFrom.value = String(p?.dateFrom || '')
      railDateTo.value = String(p?.dateTo || '')
    } catch (e) {
      console.warn('[supplier-print] 日期范围加载失败:', e?.message || e)
      railDateFrom.value = '2026-01-01'
      railDateTo.value = ''
    }
    railDateInited = true
  })()
  try { await railDatePromise } finally { railDatePromise = null }
}

/** 左栏日期范围变化:换过滤 = 换一整套行序,走同一个未保存草稿守卫;供应商会话顺手保存记忆 */
function onRailDateRange(arr) {
  const from = String(arr?.[0] || '')
  const to = String(arr?.[1] || '')
  if (from === railDateFrom.value && to === railDateTo.value) return
  guardPageAction(async () => {
    railDateFrom.value = from
    railDateTo.value = to
    query.pageNo = 1
    await load()
    curIdx.value = 0
    if (supplierScope.value) {
      try {
        const p = await engine.supplierPortalSavePref(from, to)
        if (p) {
          railDateFrom.value = String(p.dateFrom || from)
          railDateTo.value = String(p.dateTo ?? to)
        }
      } catch (e) {
        console.warn('[supplier-print] 日期范围保存失败(本次仍按所选范围查看):', e?.message || e)
      }
    }
  })
}
/** 读某面板记住的排序方式(没存过/存坏了都按时间倒序) */
function readRailSort(code) {
  try {
    return normalizeRailSort(localStorage.getItem(railSortStorageKey(code)))
  } catch { return RAIL_SORT_TIME }
}
const railCurNo = computed(() => {
  const c = cur.value || {}
  return String(c['编号'] || c['单据编号'] || c['单号'] || c['工艺路线编码'] || '')
})
/**
 * 左栏的**绑定集合**(一处定义、两处渲染:网格单据卡片 / 文书式纸面 approval-layout)。
 * 2026-10-19(task 7):特采单与质量单据一族是**纸面(approval-layout)分支**,原来那里根本没有左栏 ——
 * 把 props 收敛成对象后两个分支 `v-bind` 同一份,避免复制一份 props 出来后两边漂移。
 */
const railBind = computed(() => ({
  title: docRailCfg.value ? docRailCfg.value.title : '',
  columns: docRailCfg.value ? docRailCfg.value.columns : null,
  rows: list.value,
  currentNo: railCurNo.value,
  collapsed: railCollapsed.value,
  total: total.value,
  pageNo: query.pageNo,
  pageSize: query.pageSize,
  keyword: query.keyword,
  // 批量生单(2026-10-31):勾选列 + 已勾单号(按单号保管,翻页不丢)
  selectable: railSelectable.value,
  checked: railChecked.value,
  // 状态页签(2026-11-10):只有 QC_PROC_INSP 这类登记了 RAIL_STATUS_TABS 的面板才有值,
  // 其余面板 tabs=[] ⇒ DocSelectRail 不渲染页签条,左栏与改动前完全一致
  tabs: railStatusTabs.value,
  activeTab: railStatusTab.value,
  // 列表排序(2026-12-03):能力位为真的面板才传选项 ⇒ 其余面板 DocSelectRail 不渲染那个下拉
  sortMode: railSortMode.value,
  sortOptions: railSortOn.value ? RAIL_SORT_OPTIONS : [],
  // 日期范围(2026-12-07):只有供应商采购打印传 dateFilter=true ⇒ 其余面板左栏不渲染这行
  dateFilter: railDateFilter.value,
  dateFrom: railDateFrom.value,
  dateTo: railDateTo.value,
}))
/**
 * 预览态专用的 rail 绑定：与 railBind 同一套字段，但
 * · `collapsed` 恒 false —— 预览态必须显示表格本体，不能是那个 « 把手；
 * · `title` 用「XX选择」，与左栏一致。
 * 数据源照样是 list / total / query，翻页与模糊搜索走上面同一批 handler。
 */
const previewRailBind = computed(() => {
  // 列从 PREVIEW_COLUMNS 自建，与左栏的 docRailCfg 完全解耦
  const middles = PREVIEW_COLUMNS[panelCode.value]
  const columns = middles
    ? [
        { label: '单号', keys: ['编号', '单据编号', '单号'], align: 'left', no: true },
        { label: '日期', keys: ['日期', '单据日期'], align: 'left' },
        ...middles.map((m) => (typeof m === 'string' ? { label: m, keys: [m], align: 'left' } : m)),
        { label: '审核状态', keys: ['单据状态'], align: 'center', tag: true },
        ...generationColumns.value,
      ]
    : null
  return {
  title: railTitle(panelName.value),
  columns,
  rows: list.value,
  currentNo: railCurNo.value,
  collapsed: false,
  total: total.value,
  pageNo: query.pageNo,
  pageSize: query.pageSize,
  keyword: query.keyword,
  selectable: false,
  checked: [],
  }
})

function onRailSelect(idx) {
  guardPageAction(async () => { curIdx.value = idx })
}

/** 左栏「单据选择」翻页条:整页翻(每页 RAIL_PAGE_SIZE 条),页号即后端分页页号。
 *  翻页后当前单据落到新页首张(与顶部「下一张」跨页行为一致),未保存草稿走同一离开守卫。 */
function onRailPage(target) {
  const t = Math.min(Math.max(1, Math.round(target) || 1), lastPage.value)
  if (t === query.pageNo) return
  guardPageAction(async () => { query.pageNo = t; await load(); curIdx.value = 0 })
}

/** 左栏「单据选择」模糊搜索:**全库跨页**(把关键字交给后端 keyword,对各字段列 LIKE),
 *  「共有数据」与总页数随之变成命中结果;清空关键字即回到全量。 */
function onRailSearch(kw) {
  const k = String(kw || '').trim()
  if (k === (query.keyword || '')) return
  guardPageAction(async () => { query.keyword = k; query.pageNo = 1; await load(); curIdx.value = 0 })
}

/** 左栏「单据状态」页签(2026-11-10,仅 QC_PROC_INSP):点页签 = 换一套服务端过滤再取数。
 *  - 走 guardPageAction(与翻页/切单/模糊搜索同一个未保存草稿守卫),不能绕过草稿丢失提示;
 *  - 页号归 1、当前单据落回本页首张 —— 换了过滤后旧页号/旧下标已无意义(否则会翻出空页);
 *  - 实际过滤键不在这里拼:railStatusTab 只是真源,load() 里派生 params.condition._statusTab。 */
function onRailTab(key) {
  const k = String(key || 'all')
  if (k === railStatusTab.value) return
  guardPageAction(async () => { railStatusTab.value = k; query.pageNo = 1; await load(); curIdx.value = 0 })
}

/**
 * 左栏「列表排序方式」下拉(2026-12-03):时间倒序 ↔ 未处理优先。
 * - 走 guardPageAction(与翻页/搜索/页签同一个未保存草稿守卫),换排序 = 换一整套行序,不能吞掉草稿;
 * - 页号归 1、当前单据落回本页首张(换了行序后旧下标已指向别的单);
 * - 选择按面板记进 localStorage,切面板/刷新都保留;
 * - 真正的排序在后端(load() 里派生 params.sortMode),这里只改真源 + 重取。
 */
function onRailSort(mode) {
  const k = normalizeRailSort(mode)
  if (k === railSortMode.value || !railSortOn.value) return
  guardPageAction(async () => {
    railSortMode.value = k
    try { localStorage.setItem(railSortStorageKey(panelCode.value), k) } catch { /* 隐私模式忽略 */ }
    query.pageNo = 1
    await load()
    curIdx.value = 0
  })
}

async function page(delta) {
  const l = list.value
  if (!l.length) return
  const nxt = curIdx.value + delta
  if (nxt >= 0 && nxt < l.length) {
    await guardDocSwitch(nxt)
    return
  }
  // 翻页判据必须用「全局位置」:l.length 只在末页才小于 total,
  // 旧写法 l.length < total 在任意非末页都成立 → 末页点「下一张」会翻出空白页(2026-09-20 修)
  const globalIdx = (query.pageNo - 1) * query.pageSize + Math.min(curIdx.value, l.length - 1)
  if (delta > 0 && globalIdx + 1 < total.value && query.pageNo < lastPage.value) {
    await guardPageAction(async () => { query.pageNo += 1; await load(); curIdx.value = 0 })
    return
  }
  if (delta < 0 && query.pageNo > 1) {
    await guardPageAction(async () => { query.pageNo -= 1; await load(); curIdx.value = list.value.length - 1 })
    return
  }
  // 边界翻页（第 1 张点上一张/末张点下一张/仅 1 张）:动作为空,但当前草稿未保存仍需弹守卫——
  // 否则「新增后落在第 1 张点翻页」永远不触发提示(规范 §6.2);干净单据保持原样无感直过
  await guardPageAction(async () => {})
}

async function pageFirst() {
  if (!list.value.length) return
  await guardPageAction(async () => { if (query.pageNo > 1) { query.pageNo = 1; await load() } curIdx.value = 0 })
}

async function pageLast() {
  if (!list.value.length) return
  await guardPageAction(async () => { if (query.pageNo < lastPage.value) { query.pageNo = lastPage.value; await load() } curIdx.value = list.value.length - 1 })
}

// ══════════ 明细区块模型（配置驱动，见 docs/frontend/前端面板设计.md）══════════
// 视图状态：view[blockId + ':tab'] = 当前页签 key；view[blockId + ':' + tabKey + ':view'] = 'detail' | 'summary'
const view = reactive({})
const blocks = computed(() => buildBlocks(cfgCache.value))

// ══════════ 主表预览表格（mainTable 配置，如工艺路线主表；点行切换当前单据，下方明细联动）══════════
const mainGrid = computed(() => {
  const tp = cfgCache.value?.metadata?.panelPageDto?.tablePages?.[0]
  return tp?.mainTable || null
})
const mainCols = computed(() => (mainGrid.value?.columns || []).filter((c) => c !== '序号'))
// ── 表头点击排序(2026-09-09 通用规则):每张表格自己一个排序状态,单键排序(点别的列覆盖前一列),升→降→取消 ──
// 明细块按 块id:页签 分别记状态;主表预览独立一份;报表沿用 reportCols.sort(后端持久化那套不动)。
const mainSort = reactive({ prop: '', order: '' })
const blockSorts = reactive({})
function blockSortOf(b) {
  const key = `${b.id}:${activeTab(b)?.key || ''}`
  if (!blockSorts[key]) blockSorts[key] = { prop: '', order: '' }
  return blockSorts[key]
}
/** 点击角标:升 → 降 → 取消(状态对象就地更新) */
function cycleSort(state, prop) {
  const next = nextSortState(state, prop)
  state.prop = next.prop
  state.order = next.order
}
/** 视图排序:占位行不参与;按字段类型选比较器;不改行数据、不改原数组 */
function sortViewRows(rows, state) {
  if (!state || !state.prop || !state.order) return rows
  return sortRows(rows.filter((r) => !r._placeholder), {
    prop: state.prop, order: state.order, field: fieldDefOf(state.prop),
  })
}
function sortCaret(state, prop) {
  if (!state || state.prop !== prop || !state.order) return '⇅'
  return state.order === 'asc' ? '▲' : '▼'
}
function isSortOn(state, prop) {
  return !!state && state.prop === prop && !!state.order
}
function resetTableSorts() {
  mainSort.prop = ''
  mainSort.order = ''
  Object.keys(blockSorts).forEach((key) => delete blockSorts[key])
}
// 报表表头沿用同一循环口径(底层仍是 reportCols.sort,栏目设置的后端持久化不变)
function cycleReportSort(prop) {
  const next = nextSortState(reportCols.sort, prop)
  reportCols.setSort(next.prop, next.order)
}
function reportSortCaret(prop) {
  if (reportCols.sort.prop !== prop || !reportCols.sort.order) return '⇅'
  return reportCols.sort.order === 'asc' ? '▲' : '▼'
}
function reportSortOn(prop) {
  return reportCols.sort.prop === prop && !!reportCols.sort.order
}
// 主表固定 5 行（不足补占位，与明细区一致）
const mainRows = computed(() => {
  const l = list.value
  if (!l.length) return []
  const filtered = applyAdvFilters(applyColFilters(l.map((r) => r), mainCols.value.map((c) => ({ prop: c }))))
  // 排序在取前 5 行之前:排序后看到的是"本页该字段前 5 条",而不是"前 5 条里再排"
  const LIMIT = 5
  const rows = sortViewRows(filtered, mainSort).slice(0, LIMIT)
  while (rows.length < LIMIT) rows.push({ _placeholder: true })
  return rows
})
async function onMainRowClick(row) {
  const i = list.value.indexOf(row)
  if (i >= 0) await guardDocSwitch(i)
}
function mainRowCls({ row }) {
  if (row._placeholder) return 'ph-row'
  return row === cur.value ? 'row-cur' : ''
}


// ═══ 采购订单表头「送料」只读摘要(2026-09-21;2026-12-18 改弹窗)═══════════════════
// 表头字段区末尾一行只读文字,点它打开**送料记录弹窗**:
//   第一层按去向单据分组(单据号/数量/状态),展开后看物料编码等明细行。
// 性能:仅「采购订单 + 已审批」的单据在**切换单据时**请求一次批次数据(按单号缓存);
//       打开弹窗时强制刷新一次(保证看的时候是最新);不点不看 = 不产生额外请求。
const APPROVED_STATUS_VALUES = ['已审批', '已通过'] // 审批判据统一:后端只产 '已通过',历史数据有 '已审批'
const BATCH_SUMMARY_TARGET = 'QC_RECV'
const batchTab = reactive({ doc: '', loading: false, rows: [], sum: { batches: 0, pending: 0, sent: 0, left: 0, ret: 0 } })
const batchDialogVisible = ref(false)
const batchGroups = computed(() => groupBatchRows(batchTab.rows))
const showBatchSummary = computed(() => panelCode.value === 'PU_ORDER' && !!curDocNo.value
  && APPROVED_STATUS_VALUES.includes(String(cur.value?.['审批状态'] || ''))
  && String(cur.value?.['单据状态'] || '') !== '已中止')
async function loadBatchTab(docNo, force = false) {
  if (!docNo || (batchTab.doc === docNo && !force)) return
  batchTab.doc = docNo
  batchTab.loading = true
  try {
    const res = await engine.batchFlowLines({ sourcePanel: panelCode.value, targetPanel: BATCH_SUMMARY_TARGET, sourceNo: docNo })
    batchTab.rows = res?.batches || []
    const lines = res?.lines || []
    // 弹窗按单据分组,摘要的「已送 N 批」也按首跳单(每次送料生成的暂收单)计数,
    // 不再按明细行数计(2026-12-18:同一张暂收单 4 行明细在旧口径下被显示成「已送 4 批」)。
    const docNosOf = (rows) => new Set(rows.map((r) => String(r?.firstTargetFormNo || r?.targetFormNo || '').trim()).filter(Boolean))
    const sentDocs = docNosOf(batchTab.rows)
    batchTab.sum = {
      batches: sentDocs.size || batchTab.rows.length,
      // 待编号批次数(台账 status='PENDING',批次号留空 —— 采购入库单审核时才取号)
      pending: docNosOf(batchTab.rows.filter((r) => r.status === 'PENDING')).size,
      // 明细行数量合计(位数跟明细走,见 @core/panel/sumTotals)
      sent: sumKeepScale(lines.map((l) => l.已送数量)) ?? 0,
      left: sumKeepScale(lines.map((l) => l.剩余数量)) ?? 0,
      ret: sumKeepScale(lines.map((l) => l.已退回数量)) ?? 0,
    }
  } catch { batchTab.rows = []; batchTab.sum = { batches: 0, pending: 0, sent: 0, left: 0, ret: 0 } } finally { batchTab.loading = false }
}
function openBatchDialog() { batchDialogVisible.value = true }
/** 弹窗里点单据行 = 跳到该去向单据(已走到下游则直达链路终点) */
function onBatchTabRow(row) {
  const no = row?.targetFormNo
  // 整链皆作废/单据不存在:后端已置空并标 targetInvalid,不跳(列表按状态过滤,跳过去是空白页)
  if (!no || row?.targetInvalid) return
  const panel = row.targetPanel || BATCH_SUMMARY_TARGET
  const base = `/panelx/list/${panel}`
  batchDialogVisible.value = false
  tabs.open({ path: base, title: panel })
  router.push({ path: base, query: { docNo: no } })
}
watch(
  () => [panelCode.value, curDocNo.value, String(cur.value?.['审批状态'] || '')],
  ([pc, no, st]) => {
    if (pc === 'PU_ORDER' && no && APPROVED_STATUS_VALUES.includes(st)) loadBatchTab(no)
  },
  { immediate: true }
)
watch(batchDialogVisible, (open) => { if (open && curDocNo.value) loadBatchTab(curDocNo.value, true) })
// 摘要行的落位:排在**所有表头字段之后**(DOM 顺序即最后一项)——表头字段怎么改(显隐/栏目设置/顺序),
// 摘要行始终跟在最后一个字段后面。弹窗不再依赖 DOM 锚点。
function buildBlocks(cfg) {
  if (!cfg) return []
  const tp = cfg.metadata?.panelPageDto?.tablePages?.[0]
  const gt = tp?.gridTabs || []
  const tabs = cfg.detail?.tabs || []
  const out = []
  const mkTab = (key, label, cols, summaryItems, sumLabel, hasSummary, columnAliases) => ({ key, label, cols, summaryItems, sumLabel, hasSummary, columnAliases })
  /** 从字段定义构造列别名(dataName→displayName),补 gridTabs 未覆盖的页签。 */
  const aliasesOfFields = (fields) => {
    const m = {}
    for (const f of fields || []) {
      if (f.displayName && f.dataName && f.displayName !== f.dataName) m[f.dataName] = f.displayName
    }
    return m
  }
  // A 区：优先 gridTabs[0]，其次 detail.tabs[0]（页签 = 明细 + 汇总）
  const first = tabs[0]
  const mainCols = gt[0]?.columns || (first ? (first.fields || []).filter((f) => !f.hidden).map((f) => f.dataName) : [])
  if (mainCols.length) {
    const sumItems = first?.summaryItems || []
    const label = gt[0]?.label || first?.label || '明细'
    const hasSummary = !!(gt.length > 1 && gt[1]?.summary) || sumItems.length > 0
    // 列别名:gridTabs.columnAliases(后端按 locale 供给)优先,detail 字段 displayName 兜底
    const mainAliases = { ...aliasesOfFields(first?.fields), ...(gt[0]?.columnAliases || {}) }
    out.push({
      id: 'A', isMain: true,
      tabs: [mkTab(first?.key || 'items', label, mainCols, sumItems, gt[1]?.label || (sumItems.length ? label + '汇总' : ''), hasSummary, mainAliases)],
    })
  }
  // B 区：detail.tabs[1..n] 合并为一个区块、页签内切换（同 T+：材料明细/工序明细共区块）
  const rest = tabs.slice(1).map((t) => {
    const cols = (t.fields || []).filter((f) => !f.hidden).map((f) => f.dataName)
    return cols.length ? mkTab(t.key, t.label, cols, t.summaryItems || [], t.summaryItems?.length ? t.label + '汇总' : '', !!(t.summaryItems?.length), aliasesOfFields(t.fields)) : null
  }).filter(Boolean)
  if (rest.length) out.push({ id: 'B', isMain: false, tabs: rest })
  return out
}

function activeTab(b) {
  const k = view[b.id + ':tab']
  return b.tabs.find((t) => t.key === k) || b.tabs[0]
}

function tabView(b, t) {
  return view[b.id + ':' + t.key + ':view'] === 'summary' ? 'summary' : 'detail'
}

// 页签头条目：明细页签 + 汇总页签 依次展开
function headItems(b) {
  const out = []
  for (const t of b.tabs) {
    out.push({ kind: 'tab', key: t.key, label: t.label })
    if (t.hasSummary) out.push({ kind: 'sum', key: t.key, label: t.sumLabel })
  }
  return out
}

function isOn(b, item) {
  const cur = activeTab(b)
  if (cur.key !== item.key) return false
  return item.kind === 'sum' ? tabView(b, cur) === 'summary' : tabView(b, cur) !== 'summary'
}

function switchTab(b, item) {
  view[b.id + ':tab'] = item.key
  view[b.id + ':' + item.key + ':view'] = item.kind === 'sum' ? 'summary' : 'detail'
}

// 明细数据：单据类取 cur.detail[block.key]；平铺类（档案/报表）把当前行当明细
function detailRows(b) {
  const d = cur.value.detail
  if (d && Array.isArray(d[b.key])) return d[b.key]
  if ((b.cols || []).some((c) => cur.value[c] !== undefined)) return [cur.value]
  return []
}

const KNOWN_NUM = ['数量', '实收数量', '报工数量', '合格数量', '不合格数量', '工价', '计时/计件金额', '金额', '含税金额', '含税单价', '单价', '税额', '现存量', '需用数量', '损耗数量', '计划数量', '累计领用数量', '齐套数量(主)', '累计汇报套数(工序单位)', '总重', '单重', '委外金额', '委外税额', '委外含税金额', '换算率', '可报工数量', '累计汇报数量']

function numericCols(rows, b) {
  const fromItems = (b.summaryItems || []).map((it) => it.field)
  const known = (b.cols || []).filter((c) => KNOWN_NUM.includes(c) && rows.every((r) => Number.isFinite(Number(r[c]))))
  return [...new Set([...fromItems, ...known])].filter((c) => (b.cols || []).includes(c))
}

function groupKeyOf(b) {
  return b.keyField || ['存货编码', '产品编码', '材料编码', '存货名称', '产品名称', '材料名称'].find((k) => (b.cols || []).includes(k)) || (b.cols || [])[0] || '编号'
}

// 汇总：按 编码/名称 分组 + 合计行（对齐 T+ 汇总页签）
// 位数口径(2026-10-03 用户报「明细与合计小数点后位数有差距」):分组小计与合计行都走
// sumKeepScale —— 位数跟本列明细走，顺带吃掉裸加的浮点尾差(1.1+2.2 曾显示 3.3000000000000003)
function summaryRows(rows, b) {
  if (!rows.length) return []
  const keyField = groupKeyOf(b)
  const numeric = numericCols(rows, b)
  const group = new Map()   // 组键 → 组基础行(已剔除汇总列，避免分组行把首行原值又累加一次)
  const cells = new Map()   // 组键 → { 列: [该组明细值...] }
  for (const r of rows) {
    const k = r[keyField] || '(空)'
    if (!group.has(k)) {
      const base = { ...r }
      for (const c of numeric) delete base[c]
      group.set(k, base)
      cells.set(k, Object.fromEntries(numeric.map((c) => [c, []])))
    }
    const bucket = cells.get(k)
    for (const c of numeric) bucket[c].push(r[c])
  }
  const out = []
  for (const [k, base] of group) {
    const bucket = cells.get(k)
    for (const c of numeric) base[c] = sumKeepScale(bucket[c]) ?? 0
    out.push(base)
  }
  const total = {}
  for (const c of numeric) total[c] = sumKeepScale(rows.map((r) => r[c])) ?? 0
  out.push({ [keyField]: '合计', ...total })
  return out
}

// 所有表格固定展示 5 行：不足补空占位行（{_placeholder:true}），超出 5 行鼠标滚动（见 docs/frontend/前端面板设计.md）
const MIN_ROWS = 5
const ROW_H = 31
const HEAD_H = 32
const FOOT_H = 32

function blockData(b) {
  const t = activeTab(b)
  let rows = detailRows(t)
  // 产成品→材料联动过滤：点产成品行后，材料明细只显示该产品的 BOM 子件（按材料行自身 子件BOM 存储值）
  if (t.key === 'materials' && selectedProduct.value) {
    const byBom = rows.filter((m) => m['子件BOM'] === selectedProduct.value)
    if (byBom.length) rows = byBom
  }
  return tabView(b, t) === 'summary' ? summaryRows(rows, t) : rows
}

function blockRows(b) {
  const source = blockData(b)
  const filtered = applyAdvFilters(applyColFilters(source.slice(), blockCols(b)))
  // 加模具时筛选只作用于已存档行。空白新行即使还没填车间，也要留在末页供录入。
  if (isProdMold.value && filtered.length < source.length) {
    for (const row of source) if (!archiveRowIdOf(row) && !filtered.includes(row)) filtered.push(row)
  }
  // 视图排序(不改行数据):占位行在排序之后补,不参与比较
  const out = sortViewRows(filtered, blockSortOf(b))
  // 工艺路线(ROUTE)口径(2026-10-06 用户口径「直接选工序就能带进来并新增一行,不必先点新增数据」):
  //   末行之后**恒留一个空占位行** —— 点它即 onRowClick → openBlankDetailRow(推一行 + 直接开「工序编码」参照),
  //   确认后新行带着工序落在末尾。原因是原规则(不足 MIN_ROWS 才补空行)在行数 ≥5 时一个空行都不补,
  //   用户眼里"没有可点的空行",只能先点「新增数据」再点新行的工序格 —— 正是被报的那条路径。
  //   占位行只是显示物(_placeholder):进出都不落库、不参与合计/校验,对其它面板零影响。
  const minRows = panelCode.value === 'ROUTE' ? Math.max(MIN_ROWS, out.length + 1) : MIN_ROWS
  while (out.length < minRows) out.push({ _placeholder: true })
  return out
}

/* ══════════════════════════════════════════════════════════════════════════════
   检验单「按类别分区」渲染(2026-10-16 恢复 + 扩展;2026-10-17 组装成品检验单退出)
   ------------------------------------------------------------------------------
   用户口径(成品检验单 QC_ASM_INSP,2026-10-16):
     ·「当前的外观 尺寸 出货重量 这些都是当前固定需要检测的内容」
     ·「不要实现使用按钮的形式进行操作,根据当前的实现方式使用组件形式完成对默认情况下增加三个检验」
     ·「按三区实现,没有数据的时候显示和当前截图形式相当即可」
   ⇒ 形态 = 截图那种**纵向分区**:`A.外观` / `B.尺寸` / `C.出货重量` 各一块,
     每块 = 区标题 + **该区自己的列头** + 该区的行(一行一个检验项目)。
   🔴 2026-10-17 用户口径把这条推翻了(截的就是这张三块分区):
     「去除当前这个实现方式,直接使用明细行实现进行吧……将当前的表区修改为检验类型更加直观明显,
      将检验类型放在明细行第一列,进行区分。」
     ⇒ QC_ASM_INSP 退出 SECTION_PANELS(见下),类别列正名为「检验类型」摆明细第一列,
       三类检验项由生单时按出货检验计划预铺;分区渲染只为成型/切炭保留。
   ⚠ 数据模型不变:仍是「一行 = 一个检验项目」(类别/检验项目/检验结果/测量值1..5/结果判断),
     分区只是**呈现**;报表(QcAsmInspReportSupport)与取数照旧按行读。
   本实现复用 2026-10-13 `fde804ba`(制程检验单纵向分区)的辅助函数,并加两点:
     ① 触发条件收敛到 SECTION_PANELS(免得影响其它带类别列的面板);
     ② **固定组**:`yj_panel.config.fixedItems` 声明过的组,哪怕本单一行都没有也铺出来
        (区内先给一个空行,点它/在其中录入即落成真行 —— 照「没有数据时显示截图形式」的口径)。
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * 走分区渲染的面板(检验单族):明细带类别列 ⇒ 按类别纵向分区。
 *
 * 🔴 2026-10-17 用户口径(截图 = 组装成品检验单的 A.外观 / B.尺寸 / C.出货重量 三块分区):
 *   「去除当前这个实现方式,直接使用明细行实现进行吧……将当前的表区修改为检验类型更加直观明显,
 *     将检验类型放在明细行第一列,进行区分。」
 *   ⇒ **组装成品检验单 QC_ASM_INSP 退出分区渲染**:它的类别列正名为「检验类型」(物理列同名,
 *     见 tools/migrate-asm-insp-type-rename-20261017.sql)、摆在明细**第一列**且可填;
 *     外观/尺寸/出货重量 三类的检验项改由**生单时按出货检验计划预铺**成普通明细行
 *     (后端 ButtonService.woInspGenerate → AsmInspItems),单上还有「取出货检验计划」按钮按需补。
 *   其余两张不动:制程(QC_PROC_INSP)/首件(QC_FIRST_INSP)本来就由各自的纸张表接管(见模板上方)。
 *   (2026-10-16:成型 QC_MOLD_INSP / 切炭 QC_CUT_INSP 两张已随面板整体下架,从本名单移除。)
 */
const SECTION_PANELS = ['QC_PROC_INSP', 'QC_FIRST_INSP']

/**
 * 本面板明细里承载「类别」的那一列(**数据键**):组装成品检验单 = 检验类型(2026-10-17 正名),
 * 其余检验单 = 表区。取不到(该页签根本没有类别列)返回空串。
 *
 * ⚠ 判据必须用**该页签全部明细字段**(含隐藏),不能用 activeTab(b).cols —— 后者只装 visible 列,
 *   而这一列在多数单上是 **hidden=1/visible=0**(2026-10-17 取证:QC_ASM_INSP 原 表区 hidden=1 seq=170,
 *   QC_FIRST_INSP 同款),用 cols 判会永远取不到 ⇒ 带入的行类别全空、打印分组随之丢失。
 *   (与下面 applyShipPlanItems / applyInspItems 里 hasArea() 那条注释是同一个坑。)
 */
function areaKeyOf(tabKey) {
  const fields = detailTabDefOf(tabKey)?.fields || []
  if (fields.some((f) => f.dataName === '检验类型')) return '检验类型'
  if (fields.some((f) => f.dataName === '表区')) return '表区'
  return ''
}

/**
 * 组装成品检验单的「检验类型」归一 —— 与后端 {@code AsmInspItems.typeOf} 是**同一条规则的两份实现**
 * (一边 Java 一边 JS),改动必须两处同改:
 *   含「外观」→ 外观;含「尺寸」→ 尺寸(重要尺寸/主要尺寸都算);含「重量」→ 出货重量(重量/净重都算);
 *   归不上(性能/功能性测试…)⇒ **原样返回** —— 手动「取出货检验计划」是全量带入,那一类不该被改写。
 * 生单预铺写的是归一后的「尺寸/出货重量」，手工带入时保持分组名称一致。
 */
function normInspType(v) {
  const s = String(v ?? '').trim()
  if (!s) return ''
  if (s.includes('外观')) return '外观'
  if (s.includes('尺寸')) return '尺寸'
  if (s.includes('重量')) return '出货重量'
  return s
}

/**
 * 本面板是否走分区渲染:是检验单族 **且** 明细里有类别列(表区 / 检验类型)。
 * ⚠ 判据必须用**该页签全部明细字段**(含隐藏),不能用 activeTab(b).cols ——
 *   后者只装 visible 列,而类别列在多数单上是 **hidden=1/visible=0**(2026-10-17 取证:
 *   QC_ASM_INSP 原 表区 hidden=1 seq=170),用 cols 判会永远为假 ⇒ 分区根本不触发。
 *   (与 applyShipPlanItems 里 hasArea() 那条注释是同一个坑。)
 */
function isSectioned(b) {
  if (!SECTION_PANELS.includes(String(panelCode.value))) return false
  const tabKey = b ? activeTab(b).key : 'items'
  return areaKeyOf(tabKey) !== ''
}

/** 固定组声明(yj_panel.config 的 fixedItems,后端 metadata 下发) */
function fixedGroups() {
  const list = cfgCache.value?.metadata?.fixedItems
  return Array.isArray(list) ? list : []
}

/** 该面板明细里类别列(表区 / 检验类型)的出现顺序(去重,跳过空值) */
function sectorOrder(b) {
  const key = areaKeyOf(b ? activeTab(b).key : 'items')
  const out = []
  for (const r of archRows(b)) {
    if (r._placeholder) continue
    const v = String(r[key] ?? '').trim()
    if (v && !out.includes(v)) out.push(v)
  }
  // 声明过的固定组补进顺序(没有数据的组也要排上)
  for (const g of fixedGroups()) {
    const v = String(g?.group ?? '').trim()
    if (v && !out.includes(v)) out.push(v)
  }
  return out
}

/** 类别 → 字母(A、B、C…):按该面板内类别首次出现顺序自动编 */
function sectorLetter(b, sector) {
  const order = sectorOrder(b)
  const i = order.indexOf(sector)
  if (i < 0) return ''
  // 0→A, 25→Z, 26→AA(超出 26 个类别的兜底)
  let n = i
  let s = ''
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1 } while (n >= 0)
  return s
}

/**
 * 某区的列 = **面板明细字段配置原样**(yj_field 里 visible 的列,按 seq 顺序)。
 *
 * ⚠ 口径(2026-10-16 用户拍板「**字段保留我原来修改好的字段实现**」):
 *   分区**只做"按表区切成块"这一件事**,不再对列做任何裁剪/重排 ——
 *   早先那版会按"该区有没有值"筛列、并按定性/定量拼一套列集,结果把用户在「字段管理」里
 *   调好的字段顺序打乱、还可能把某些字段藏掉(如 外观区不给测量值列)。现改为:
 *     · 列集与顺序 = 面板字段配置(与下面的「明细行」列表**完全一致**);
 *     · 只排除结构性隐藏列(表区=分区键、行号=区内自带序号);
 *     · 全部区、空区都一样(空区也把字段铺全,才谈得上"固定填写")。
 *
 * ⚠ 用 archCols(全量可见列 + 配置顺序)而不是 archGridCols —— 后者做列级虚拟化
 *   (只返回视口内列 + 插占位列),分区视图列少、不需要虚拟化,用它会漏列并把 spacer 当成列。
 */
function sectionCols(b) {
  const key = areaKeyOf(b ? activeTab(b).key : 'items')
  return (archCols(b) || []).filter((c) => c.prop && c.prop !== key && c.prop !== '行号')
}

/** 区标题下该区行内的序号(1、2、3…),用于「1.外径」这种显示 */
function sectionRowNo(rows, row) {
  return rows.indexOf(row) + 1
}

/**
 * 分区后的渲染单元:[{sector, letter, title, cols, rows}]。
 * **固定组哪怕没有数据也出一块**(rows 为空 ⇒ 给一个占位行,照"没有数据时显示截图形式")。
 */
function archSections(b) {
  if (!isSectioned(b)) return []
  const key = areaKeyOf(b ? activeTab(b).key : 'items')
  const all = pagedBlockRows(b)
  const order = sectorOrder(b)
  const byCat = new Map()
  const noCat = []
  for (const r of all) {
    if (r._placeholder) continue
    const v = String(r[key] ?? '').trim()
    if (!v) { noCat.push(r); continue }
    if (!byCat.has(v)) byCat.set(v, [])
    byCat.get(v).push(r)
  }
  // 顺序用 sectorOrder(先出现先排 + 固定组兜底),未在 order 里的(分页外)按 Map 顺序补
  const seq = [...order, ...[...byCat.keys()].filter((k) => !order.includes(k))]
  const out = []
  for (const s of seq) {
    const rows = byCat.get(s) || []
    const declared = fixedGroups().some((x) => String(x?.group ?? '').trim() === s)
    // 没有数据、也没声明过 ⇒ 不铺(只有固定组才"空着也显示")
    if (!rows.length && !declared) continue
    const cols = sectionCols(b)
    if (!cols.length) continue
    const letter = sectorLetter(b, s)
    const decl = fixedGroups().find((x) => String(x?.group ?? '').trim() === s)
    /**
     * 渲染行(2026-10-16 用户口径「**不需要增加除去非最底下的明细行的增加行的实现**」):
     * 分区**只显示已有数据行**,不再铺"可点击新增"的占位行、也不给任何加行入口 ——
     * 加行统一在下方「明细行」列表里做(「新增数据」按钮/带入计划)。
     * 本区没有数据时给一行**纯展示的空行**(把列头与空格撑出来,照截图),「检验项目」格写该区固定项名
     * (端盖两头/管身两侧)——固定项仍是"看得见的",但不可点、不落行。
     */
    let renderRows = rows
    if (!rows.length) {
      const items = (decl?.items || []).map((x) => String(x).trim()).filter(Boolean)
      renderRows = items.length
        ? items.map((it) => ({ _placeholder: true, [key]: s, 检验项目: it }))
        : [{ _placeholder: true, [key]: s, 检验项目: '' }]
    }
    out.push({
      sector: s,
      letter,
      title: letter ? `${letter}.${tt(s)}` : tt(s),
      cols,
      rows: renderRows,
      empty: !rows.length,
      // 空区指引里点出本区固定项(加行在下方「明细行」做,这里只做"要检什么"的提示)
      fixedHint: !rows.length ? (decl?.items || []).map((x) => String(x).trim()).filter(Boolean).join(' / ') : '',
    })
  }
  // 未填类别的行归到末尾一个「未分类」区(不丢数据)
  if (noCat.length) {
    const cols = sectionCols(b)
    if (cols.length) out.push({ sector: '', letter: '', title: tt('未分类'), cols, rows: noCat, empty: false })
  }
  return out
}

/** 分区视图里删除某行(与表格「删除」同语义:从当前单据明细移除并置脏) */
function removeSectionRow(b, row) {
  if (!detailEditable(b) || row?._placeholder) return
  const tabKey = activeTab(b).key
  const rows = cur.value.detail?.[tabKey]
  if (!Array.isArray(rows)) return
  const i = rows.indexOf(row)
  if (i < 0) return
  rows.splice(i, 1)
  markInlineDirty()
}

/* ══════════════════════════════════════════════════════════════════════════════
   固定检验项 = **真行**(2026-10-16 用户口径「当前这三行无法填写啊,如果当前实现存在问题
   有没有其他方法能够实现的?」)
   ------------------------------------------------------------------------------
   背景:上一步按「不要在分区里加行」把分区里的加行入口删了,结果固定项只以**空态展示行**出现 ——
   **填不进去**(没有对应真行,格子无处存值)。换法:
     ① 打开草稿时,按 yj_panel.config 的 fixedItems **自动把固定项补成明细真行**
        (表区=组名、检验项目=固定项名 ⇒ 端盖两头 / 管身两侧),它们就是普通数据行,分区里直接可填;
        **不新增任何加行按钮**(行来自声明,不来自用户点"加行");
     ② 自动补的行若**整行没填过**,保存时**剔除**(不落库)—— 保住 2026-10-15「不预铺脏数据」的口径。
   两张账都照顾到了:固定项"默认在、能填、读得到",库里又不会留下空行。
   ══════════════════════════════════════════════════════════════════════════════ */

/**
 * 自动补出来的固定项行 —— 用**键**(归一化 表区|检验项目)记,不用行对象:
 * ⚠ 2026-10-16 实测踩到:存行对象会失效 —— `cur.value` 是响应式的,组件里 push 的是原始对象、
 *   保存时遍历到的是它的 **Proxy**,`Set.has(proxy)` 恒为 false ⇒ "没填的行"照样落库。
 *   用键判定与对象身份无关,稳。
 */
const autoFixedKeys = new Set()

/** 行键(归一化 表区|检验项目) */
function fixedRowKey(sector, item) {
  const n = (v) => String(v ?? '').trim().replace(/\s+/g, '')
  return n(sector) + '|' + n(item)
}

/** 打开草稿时把声明过的固定项补成真行(已存在的不重复补;非草稿/非分区面板不动) */
function ensureFixedRows() {
  if (!SECTION_PANELS.includes(String(panelCode.value))) return
  if (!draftEditable.value) return                       // 已审核只读:不补(补了也存不了,还显得像有数据)
  const b = blocks.value[0]
  if (!b || !isSectioned(b)) return
  const groups = fixedGroups()
  if (!groups.length) return
  const tabKey = activeTab(b).key
  if (!cur.value.detail) cur.value.detail = {}
  const rows = cur.value.detail[tabKey] || (cur.value.detail[tabKey] = [])
  const areaKey = areaKeyOf(tabKey)          // 类别列(表区 / 检验类型):按本面板实际有的那一列写
  const norm = (v) => String(v ?? '').trim().replace(/\s+/g, '')
  let added = 0
  for (const g of groups) {
    const sector = String(g?.group ?? '').trim()
    if (!sector) continue
    // 固定组没有列出具体项目时，仍需要一条真实明细行承载录入值。
    // 组列名就是该行的检验项目：尺寸/出货重量可直接填写，也可由出货检验计划带入的
    // 同组项目继续追加到本区；空行保存时仍由 stripBlankAutoRows 过滤。
    const declaredItems = (g.items || []).map((it) => String(it).trim()).filter(Boolean)
    const names = declaredItems.length ? declaredItems : [String(g.label || '').trim() || `按照${sector}检验项目填充`]
    for (const name of names) {
      if (!name) continue
      if (rows.some((r) => norm(r[areaKey]) === norm(sector) && norm(r['检验项目']) === norm(name))) continue
      const row = newDetailRow(tabKey)
      if (areaKey) row[areaKey] = sector
      row['检验项目'] = name
      rows.push(row)
      autoFixedKeys.add(fixedRowKey(sector, name))
      added++
    }
  }
  if (added) markInlineDirty()   // 让"有未保存改动"状态与界面一致(空行保存时会被剔除,不会落库)
}

/** 这一行填过东西没有(类别/检验项目/行号 等结构值不算;数值列默认 0 不算;是否列默认 false 不算) */
function rowFilled(row) {
  for (const [k, v] of Object.entries(row || {})) {
    if (k.startsWith('__') || k === '表区' || k === '检验类型' || k === '检验项目' || k === '行号') continue
    if (v === undefined || v === null) continue
    const s = String(v).trim()
    if (s === '') continue
    if (/^-?0(\.0+)?$/.test(s)) continue          // 数值列默认 0 = 没填
    if (s === 'false') continue                    // 「是否」列默认 false = 没填
    return true
  }
  return false
}

/** 提交前剔除"自动补的固定项行里仍然全空"的行(2026-10-15 口径:不预铺脏数据) */
function stripBlankAutoRows(detail) {
  if (!autoFixedKeys.size) return detail
  const out = {}
  for (const [k, arr] of Object.entries(detail || {})) {
    out[k] = Array.isArray(arr)
      ? arr.filter((r) => !(autoFixedKeys.has(fixedRowKey(r['检验类型'] ?? r['表区'], r['检验项目'])) && !rowFilled(r)))
      : arr
  }
  return out
}


// ═══ 档案大表分页渲染(2026-09-16):数据全量驻留内存(保存语义"缺席行=已删除"不变),
// DOM 只渲染当前页 —— 商品等几千行×几十列的档案页全量渲染会把 DOM 撑到十几万格导致整页卡死;
// 全部 singleDoc 档案面板(INV/KHDA/GFDA/EMP/WH/PARTNER/DEPT/UOM/REGION/ZDGL…)走同一通道自动生效。
// 每页条数由面板配置提供，切换页容量后回到首页。
const archPageSize = ref(20)
const archPage = ref(1)
function onArchSizeChange() { archPage.value = 1 } // 换每页条数后回首页

// ═══ 档案二维码标签(勾选即打):工具栏「二维码标签」按行勾选 → 可选纸型的标识卡(print-formats 本地生成)。
// 勾选集自管(Set 换新触发响应式),跨页/跨筛选保留;行键 = 后端 metadata.qrLabelKey(INV=存货编码),
// 同码行勾一个即代表该码;WHLOC 仓位(2026-09-28;2026-10-08 库位→仓位)另带 qrLabelScopeKey=仓库 ⇒ 行键=仓库+仓位编码 复合
// (仓位编码按仓内唯一,同码多仓不串选;2026-10-18 库层过滤唯一索引兜底)。 ═══
const qrSel = ref(new Set())
/** 条码三面板的标签弹窗标题/提示(2026-10-18):组件默认是"材料二维码标签 + 物料编码|批号@数量",
 *  在成品/半成品页显示会误导 ⇒ 按面板给标题;非条码面板(暂收单等)留空走组件默认。 */
const qrDialogTitle = computed(() => {
  if (!BARCODE_PANELS.includes(panelCode.value)) return ''
  return tt(panelCode.value === 'BARCODE_FIN' ? '成品仓条码标签'
    : panelCode.value === 'BARCODE_WIP' ? '半成品仓条码标签' : '材料仓条码标签')
})
const qrDialogTip = computed(() => {
  if (!BARCODE_PANELS.includes(panelCode.value)) return ''
  // 2026-10-21 用户口径:材料仓二维码改「公司代码@物料编码@批号」(半成品/成品仍是码内容)
  return tt(panelCode.value === 'BARCODE_MAT'
    ? '二维码 = 公司代码@物料编码@批号(一批一码);勾选一行出一张标签,可多选'
    : '二维码 = 码内容(编码|批号,一批一码);勾选一行出一张标签,可多选')
})
const qrKey = computed(() => cfgCache.value?.metadata?.qrLabelKey || '')
const qrScopeKey = computed(() => cfgCache.value?.metadata?.qrLabelScopeKey || '')
function qrRowKey(row) {
  const k = String(row?.[qrKey.value] ?? '').trim()
  // ⚠ 必须先判「编码为空」再拼 scope(2026-10-08 修):
  //   原先直接 `scope ? scope+\u0001+k : k`,而 scope(仓库)非空 ⇒ 空编码行也会得到
  //   `'A仓\u0001'` 这种**非空键**,于是
  //     ① `:disabled="!qrRowKey(row)"` 的空码禁勾失效;
  //     ② 同一仓内所有行共用一个键 ⇒ 点任意一行 = 勾中整仓(当页恰好整仓时看着就是"全页全选")。
  //   触发场景:后端 metadata.qrLabelKey 指向了本面板不存在的列(如 8090 跑旧 jar 时仍返回
  //   `库位编码`,而库侧字段已正名为 `仓位编码`)⇒ k 恒为空。此处判空后,那种情况下所有行都
  //   正确地"禁勾",不再出现误勾;待后端元数据正确时每行各得其键。
  if (!k) return ''
  const scope = qrScopeKey.value ? String(row?.[qrScopeKey.value] ?? '').trim() : ''
  return scope ? `${scope}\u0001${k}` : k
}
/**
 * 条码三面板:点「单据编号/报工单号」→ 弹窗(复制编号 / 查看对应单据)。
 *
 * 为什么单独做:条码面板是只读报表,行上的编号只证明"码从哪来",用户要么复制去别处查,
 * 要么直接跳过去看那张单。跳转**必须过面板权限**(canViewPanel,与导航/桌面/产品文件列表同一口径):
 * 没该面板查看权的人,弹窗里「查看单据」置灰且不发路由,避免"用报表当跳板绕过授权"。
 */
const BARCODE_DOC_SRC = {
  BARCODE_MAT: { panel: 'PURCHASE_IN', prop: '单据编号', title: '采购入库单' },
  BARCODE_WIP: { panel: 'WO_REPORT', prop: '报工单号', title: '工序报工单' },
  BARCODE_FIN: { panel: 'FINISH_IN', prop: '单据编号', title: '产成品入库单' },
}
const barcodeDocSrc = computed(() => BARCODE_DOC_SRC[String(panelCode.value)] || null)
/** 该列是否渲染成可点的单号(只有码来源那一列) */
const barcodeDocProp = computed(() => barcodeDocSrc.value?.prop || '')
const docNoDlg = ref({ visible: false, no: '', panel: '', title: '', allowed: false })

function openDocNoDialog(row, prop) {
  const src = barcodeDocSrc.value
  if (!src || prop !== src.prop) return
  const no = String(row?.[prop] ?? '').trim()
  if (!no) return
  docNoDlg.value = {
    visible: true,
    no,
    panel: src.panel,
    title: src.title,
    allowed: canViewPanel({ isAdmin: user.isAdmin, visiblePanels: user.visiblePanels }, src.panel),
  }
}

/** 复制编号:优先 Clipboard API(headless/无权限时回退到 textarea + execCommand) */
async function copyDocNo() {
  const no = docNoDlg.value.no
  if (!no) return
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(no)
    } else {
      const ta = document.createElement('textarea')
      ta.value = no
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    ElMessage.success(tt('编号已复制'))
  } catch (e) {
    ElMessage.error(tt('复制失败') + ':' + (e?.message || ''))
  }
}

/** 查看单据:无权限只提示不跳;有权限带 ?focus=单号 直接定位到那张单 */
function gotoDocNo() {
  const { no, panel, title, allowed } = docNoDlg.value
  if (!allowed) {
    ElMessage.warning(tt('无查看该面板的权限') + ':' + tt(title))
    return
  }
  docNoDlg.value.visible = false
  router.push({ path: '/panelx/list/' + panel, query: no ? { focus: no } : {} })
}

/* ══════════ 检验数据记录明细表(QC_INSP_REC_DETAIL):单号跳转 + 行内「取消完成」 ══════════
 * 2026-11-11 用户口径:「每一条罗列的都要带来料检验单,也要带行号和检验数据记录。还有也要有采购订单,
 * 送料暂收单,采购入库单(这3个的单号和行号,但是这个不用跳转,只有上面两个才用)。」
 *   · 只有 来料检验单号 / 检验数据记录单号 渲染成可点跳转(与检验目录的 ↗ 同款:
 *     /panelx/list/<面板>?docNo=<单号> 定位);
 *   · 采购订单 / 送料暂收单 / 采购入库单 三组只显示单号+行号,不跳。
 * 跳转同样要过面板查看权(canViewPanel,与条码面板单号同一口径),没权限只提示不发路由。
 *
 * 行内「取消完成」:待检验目录只显示待检验行,已完成的行只剩本表看得到,而反审核挂靠单据的守卫
 * 要求先在目录行上「取消完成」⇒ 该动作跟着已完成的行搬到这里(后端仍是 QC_CATALOG 的「修改」)。
 * 字段/面板码见 @core/qc/qcInspRecDetail(唯一真源)。
 *
 * ⚠ 2026-11-24 修复:整段代码是 2026-11-11 就交付过的(commit 6cf9aea6c),但在
 *   **merge 9e8e5db2c(2026-11-13「合并 origin/main(LF 云端) 到本地分支」)里被整段丢掉**
 *   (该次合并后 PanelxList.vue 里 qcRecDetailReopen/qcRecLinkPanel 命中为 0) —— 与 AGENTS §5⑦
 *   「整文件覆盖抹掉并发提交」同一类事故。后果:明细表单号点不动、行内没有「取消完成」,
 *   而 QcCatalogService.assertLinkedRowNotCompleted 却让用户去这张表点那个不存在的按钮。
 *   本次按原实现恢复(会话文案沿用,en 词条早已在 en.js 里,不必新增)。 */
const qcRecDetailLinks = computed(() => {
  if (panelCode.value === QC_REC_DETAIL_PANEL) return QC_REC_DETAIL_LINKS
  return panelCode.value === QC_SELF_REC_DETAIL_PANEL ? QC_SELF_REC_DETAIL_LINKS : null
})
/** 该列是不是可跳转的单号列;是则返回目标面板编码 */
function qcRecLinkPanel(prop) {
  const map = qcRecDetailLinks.value
  return map ? (map[prop] || '') : ''
}
const qcRecDetailReopen = computed(() => [QC_REC_DETAIL_PANEL, QC_SELF_REC_DETAIL_PANEL].includes(String(panelCode.value)))
const qcRecReopenBusy = ref(false)

/** 点单号 → 定位到目标面板的那张单(无查看权只提示) */
function gotoLinkedDoc(no, targetPanel) {
  const v = String(no ?? '').trim()
  if (!v || !targetPanel) return
  if (!canViewPanel({ isAdmin: user.isAdmin, visiblePanels: user.visiblePanels }, targetPanel)) {
    ElMessage.warning(tt('无查看该面板的权限') + ':' + tt(targetPanel))
    return
  }
  const path = panelCode.value === QC_SELF_REC_DETAIL_PANEL && targetPanel === 'QC_INSP'
    ? SELF_PURCHASE_PATH : '/panelx/list/' + targetPanel
  router.push({ path, query: { docNo: v } })
}

/** 已完成检验的行 →「取消完成」:回弹为正在检验中,并写一条修改记录(后端 QC_CATALOG「修改」) */
async function reopenCatalogRow(row) {
  const cfg = panelCode.value === QC_SELF_REC_DETAIL_PANEL
    ? { ...QC_REC_DETAIL_REOPEN, catalogPanel: 'QC_SELF_CATALOG' } : QC_REC_DETAIL_REOPEN
  const docNo = String(row?.[cfg.docField] ?? '').trim()
  const rowId = row?.[cfg.rowIdField]
  if (!docNo || rowId == null || rowId === '') {
    ElMessage.warning(tt('该行没有关联的检验目录记录，无法取消完成'))
    return
  }
  try {
    await ElMessageBox.confirm(
      tt('取消完成后该目录行回到「正在检验中」（会重新出现在待检验目录里），之后才可反审核挂靠的检验单与检验数据记录。确定取消完成吗？'),
      tt('取消完成'),
      { confirmButtonText: tt('确定'), cancelButtonText: tt('取消'), type: 'warning' },
    )
  } catch { return }
  qcRecReopenBusy.value = true
  try {
    await engine.callButton({
      panelCode: cfg.catalogPanel,
      buttonName: cfg.buttonName,
      formData: { 编号: docNo, id: rowId },
      buttonParam: {},
    })
    ElMessage.success(tt('已取消完成（已写入修改记录）'))
    await load()          // 该行状态已变,重取当前页(不跳回第一页)
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('操作失败'))
  } finally {
    qcRecReopenBusy.value = false
  }
}

/** 报表模式(flat)的当前页勾选状态:与 blocks 那套同口径,只是数据源是 reportList */
const qrReportAllChecked = computed(() =>
  reportList.value.length > 0 && reportList.value.every((r) => qrSel.value.has(qrRowKey(r))))
const qrReportSomeChecked = computed(() =>
  !qrReportAllChecked.value && reportList.value.some((r) => qrSel.value.has(qrRowKey(r))))
function qrToggleReportPage(on) {
  const s = new Set(qrSel.value)
  for (const r of reportList.value) {
    const k = qrRowKey(r)
    if (!k) continue
    if (on) s.add(k)
    else s.delete(k)
  }
  qrSel.value = s
}

function qrToggleRow(row) {
  const k = qrRowKey(row)
  if (!k) return
  const s = new Set(qrSel.value)
  if (s.has(k)) s.delete(k)
  else s.add(k)
  qrSel.value = s
}
function qrVisibleRows(b) { return pagedBlockRows(b).filter((r) => !r._placeholder) }
function qrPageAllChecked(b) {
  const rows = qrVisibleRows(b)
  return rows.length > 0 && rows.every((r) => qrSel.value.has(qrRowKey(r)))
}
function qrPageSomeChecked(b) {
  const rows = qrVisibleRows(b)
  return !qrPageAllChecked(b) && rows.some((r) => qrSel.value.has(qrRowKey(r)))
}
function qrTogglePage(b, on) {
  const s = new Set(qrSel.value)
  for (const r of qrVisibleRows(b)) {
    const k = qrRowKey(r)
    if (!k) continue
    if (on) s.add(k)
    else s.delete(k)
  }
  qrSel.value = s
}
/** 预览二维码标签:确认 → POST /report/qr-label(blob)→ 新窗口内打开 PDF(浏览器查看器可直接打印/另存)。
 *  2026-09-17 由直接下载改为预览优先,对齐「导出报表→打印预览」形态;失败体是 JSON,须按文本解析 message(如重复编码明细) */
async function exportQrLabels() {
  const codes = [...qrSel.value]
  if (!codes.length) return ElMessage.warning(tt('请先勾选要导出的商品'))
  try {
    await ElMessageBox.confirm(
      tt('已选 {n} 个商品，预览二维码标签？').replace('{n}', codes.length),
      tt('二维码标签'),
      { type: 'info', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') },
    )
  } catch { return }
  const win = window.open('', '_blank') // 先开窗口:await 之后再开会被浏览器判弹窗拦截
  const loading = ElMessage({ message: tt('正在生成标签…'), duration: 0 })
  try {
    const blob = await request.post('/report/qr-label', { codes }, { responseType: 'blob' })
    const url = URL.createObjectURL(blob)
    if (win) win.location.href = url
    else ElMessage.warning(tt('浏览器拦截了新窗口，请允许弹出窗口'))
    ElMessage.success(tt('已打开标签预览，可直接打印或另存为 PDF'))
  } catch (e) {
    if (win) win.close()
    ElMessage.error(await qrBlobErrMsg(e) || tt('标签生成失败'))
  } finally {
    loading.close()
  }
}
/** blob 响应的错误体解析:失败时响应是 JSON(ApiResult),按 Blob.text() 读出 message 后展示 */
async function qrBlobErrMsg(e) {
  const data = e?.response?.data
  if (data instanceof Blob) {
    try { return JSON.parse(await data.text())?.message || '' } catch { /* 非 JSON 走兜底 */ }
  }
  return e?.response?.data?.message || e?.message || ''
}

/** 档案行非响应化(2026-09-16 四期,入口卡顿主因):几千行×几十列被 Vue 深度代理
 *  (首次全量过滤/排序/快照访问 ≈29 万属性走 proxy get)是"点进页面转圈"的最大开销源(实测单一 4.4s 长任务)。
 *  将档案明细数组与行 markRaw 后,读取零代理;写入(编辑/带回/新增)经 markInlineDirty
 *  统一 bump archVersion 驱动视图与计算刷新——所有写路径本就必须置脏(守卫语义),天然闭环。
 *  ⚠ markRaw 必须打在原始对象上:打在 reactive 代理上无效(标记不落 target)。
 *  load 侧在赋给 list.value 之前处理(对象必然是原始的);本函数兜底带 ref 替换/追加的场景,经 toRaw 取原件。 */
const archVersion = ref(0)
function normalizeArchRaw() {
  if (!singleDocMode.value) return
  const doc = toRaw(cur.value || {})
  const detail = doc?.detail
  if (!detail) return
  let touched = false
  for (const rows of Object.values(detail)) {
    if (!Array.isArray(rows)) continue
    if (!rows.__v_skip) { markRaw(rows); touched = true }
    for (const r of rows) if (r && typeof r === 'object' && !r.__v_skip) { markRaw(r); touched = true }
  }
  if (touched) archVersion.value++
}
/** 载入的档案文档在进入响应式系统前预打 raw 标记(load 赋值 list.value 之前调用) */
function markArchListRaw(docs) {
  if (!singleDocMode.value || !Array.isArray(docs)) return
  const doc = docs[0]
  const detail = doc?.detail
  if (!detail) return
  for (const rows of Object.values(detail)) {
    if (!Array.isArray(rows)) continue
    markRaw(rows)
    for (const r of rows) if (r && typeof r === 'object') markRaw(r)
  }
}
/** 档案行计算缓存:一次响应式变更只过滤+排序一遍 —— 此前 pagedBlockRows/sumMethodFor/
 *  分页器/表格高度各自调 blockRows,每次渲染对几千行重复跑 4~5 遍过滤+排序,交互卡顿主因之一 */
const archRowsMap = computed(() => {
  const m = {}
  if (!singleDocMode.value) return m
  void archVersion.value // 档案行 markRaw 后值变化无响应依赖,以版本号驱动重算(markInlineDirty/load 时 bump)
  const detail = cur.value?.detail
  if (detail) void Object.keys(detail).length
  for (const b of blocks.value) m[b.id] = blockRows(b)
  return m
})
function archRows(b) { return singleDocMode.value ? (archRowsMap.value[b.id] ?? blockRows(b)) : blockRows(b) }
/** 档案列/列宽计算缓存(2026-09-16 三期):blockCols 内含 fieldDefOf 线性扫描,此前每次渲染
 *  被调 1(v-for)+N(archColW 逐列)次,商品 75 列 ≈ 5800 次字段扫描;缓存后一次变更只构建一遍 */
const archColsMap = computed(() => {
  const m = {}
  if (!singleDocMode.value) return m
  for (const b of blocks.value) {
    const cols = blockCols(b)
    const widths = new Map()
    if (cols.length <= ARCH_FIT_MAX_COLS && detailW.value) {
      const avail = detailW.value - (delMode.value ? 47 : 0) - (cfgCache.value?.metadata?.showRowNumber ? 64 : 0)
      const sum = cols.reduce((a, x) => a + (Number(x.width) || 100), 0)
      const raw = cols.map((x) => Math.max(48, Math.round(((Number(x.width) || 100) / sum) * avail)))
      // 最小列宽钳制可能让合计偏离容器宽:差额多退少补全落到最宽列,保证恰好铺满
      const diff = avail - raw.reduce((a, v) => a + v, 0)
      if (diff !== 0) {
        const idx = raw.indexOf(Math.max(...raw))
        raw[idx] = Math.max(48, raw[idx] + diff)
      }
      cols.forEach((x, i) => widths.set(x.prop, raw[i]))
    }
    m[b.id] = { cols, widths }
  }
  return m
})
function archCols(b) { return singleDocMode.value ? (archColsMap.value[b.id]?.cols ?? blockCols(b)) : blockCols(b) }
/** 档案块可编辑性缓存:模板每格 v-if 原先调 detailEditable(b)(多层 computed 链)×3750 格;
 *  缓存后每块一次,状态变化经 computed 依赖自动刷新 */
const archEditableMap = computed(() => {
  const m = {}
  if (!singleDocMode.value) return m
  for (const b of blocks.value) m[b.id] = detailEditable(b)
  return m
})
function archEditable(b) { return singleDocMode.value ? (archEditableMap.value[b.id] ?? detailEditable(b)) : detailEditable(b) }
/** 列懒渲染(2026-09-16 五期 → 2026-09-28 升级为列级虚拟化):超宽档案(列>16 走横向滚动,
 *  如商品 55 列)视口外的列**整列不渲染**,以左右占位列撑住总宽(见 archGridCols)——
 *  五期只懒渲染单元格内容,56 个 el-table-column 组件与占位 td 仍在,CPU 剖面显示
 *  el-table 逐列/逐格更新机制(update/renderCell/getColumnElIndex)是宽表挂载长帧的主体。
 *  响应式行/列缓存与两段渲染(120ms 后扩窗)均在位;横向滚动按需进出列。 */
const archViewport = reactive({ left: -1, w: 1042, stage: 0 })
const COL_LAZY_MIN = ARCH_FIT_MAX_COLS + 1
// 三段渲染:首帧窄窗(视口+0.3屏)最快见内容 → 120ms 扩到 0.5+1.5 屏 → 再 300ms 扩到 0.5+2.75 屏
// (常驻缓冲)。把 55 列首渲染拆成三段短任务,页面更早可交互,单段长帧 <160ms(实测)。
let colExpandTimer = 0
function scheduleColExpand() {
  archViewport.stage = 0
  clearTimeout(colExpandTimer)
  colExpandTimer = setTimeout(() => {
    archViewport.stage = 1
    colExpandTimer = setTimeout(() => { archViewport.stage = 2 }, 300)
  }, 120)
}
watch(panelCode, scheduleColExpand)
// 查询弹窗面板(收发存/台账):切换面板重置(重新进入需再过条件弹窗)
watch(panelCode, () => {
  rqdDone.value = false
  rqdOpening.value = false // 切面板即取消"正在自动开":否则回来时会被上一轮的闸挡在弹窗外面
  rqdAutoOpened.value = false // 「每次进入自动弹一次」:换面板/回到本面板都重新允许
  rqdRange.value = []
  ledgerWhOptions.value = []
  ledgerItemOptions.value = []
})
onMounted(scheduleColExpand)
function archLazyOn(b) { return singleDocMode.value && archCols(b).length >= COL_LAZY_MIN }
let colLazyRaf = 0
/** 可见窗口头尾缓冲(屏为单位),三段扩窗:
 *  stage 0 = 首帧窄窗(0.3+0.3,最快见内容)→ 120ms 后 stage 1(0.5+1.5)→ 再 300ms stage 2(0.5+2.75 常驻缓冲)。
 *  tail 决定滚动补窗间隔:补窗发生在滚出 (tail-margin-1) 屏之后 ⇒ tail 2.75 时约每 1.5 屏一次;
 *  一次性扩到 2.75 会让挂载出现 ~220ms 长帧,分两段扩则每段 <160ms。 */
function archWin() {
  if (archViewport.stage === 2) return { head: 0.5, tail: 2.75 }
  if (archViewport.stage === 1) return { head: 0.5, tail: 1.5 }
  return { head: 0.3, tail: 0.3 }
}
function onArchScroll(e, b) {
  if (!archLazyOn(b)) return
  const el = e.target
  if (!el || el.scrollWidth <= el.clientWidth) return
  if (colLazyRaf) return
  colLazyRaf = requestAnimationFrame(() => {
    colLazyRaf = 0
    const L = el.scrollLeft, W = el.clientWidth || 1042
    const base = Math.max(0, archViewport.left)
    const win = archWin()
    // 列级虚拟化:不做逐帧窗口跟随 —— 每次窗口移动都会增删列组件,el-table 随之整表重排
    // (实测每 100px 一步就掉 ~130ms 帧)。改为「视口逼近已渲染边缘(0.25 屏内)才补窗」:
    // 补窗直接进 stage 2 常驻缓冲(前 0.5 后 2.75 屏)⇒ 连续快滚约每 1.5 屏重排一次,缓滚/停住零成本。
    if (L + W >= base + win.tail * W - 0.25 * W || L <= base - win.head * W + 0.25 * W) {
      archViewport.left = L
      archViewport.w = W
      if (archViewport.stage < 2) archViewport.stage = 2
    }
  })
}
/** 列级虚拟化(2026-09-28,取代五期的单元格级占位):返回 [左占位?, …可见列…, 右占位?]。
 *  占位宽度=被隐藏列宽之和 ⇒ 表格总宽与列位置和整列渲染完全一致(滚动条不跳),
 *  可见窗口沿用五期的头尾缓冲公式(含两段渲染 expand);窗口由 archViewport 驱动(滚动 rAF 节流)。
 *  单遍累计列宽,不做逐列 O(n) 重扫。 */
function archGridCols(b) {
  const cols = archCols(b)
  if (!archLazyOn(b)) return cols
  const widths = archColsMap.value[b.id]?.widths
  const base = Math.max(0, archViewport.left)
  const win = archWin()
  const lo = base - archViewport.w * win.head
  const hi = base + archViewport.w * win.tail
  const out = []
  let x = 0, leftW = 0, rightW = 0, seen = false
  for (const k of cols) {
    const w = widths?.get(k.prop) ?? Number(k.width) ?? 100
    if (x + w >= lo && x <= hi) { out.push(k); seen = true }
    else if (!seen) leftW += w
    else rightW += w
    x += w
  }
  if (leftW > 0) out.unshift({ spacer: 'L', width: Math.max(1, Math.round(leftW)) })
  if (rightW > 0) out.push({ spacer: 'R', width: Math.max(1, Math.round(rightW)) })
  return out
}
// 分页栏、序号、表高和当前页共用一次切片，编辑和合计仍使用全量档案行。
const archPages = computed(() => {
  const pages = {}
  if (singleDocMode.value) for (const b of blocks.value) {
    const grid = b.isMain && cfgCache.value?.metadata?.gridOnly === true
    pages[b.id] = archivePage(archRows(b), archPage.value, archPageSize.value, grid)
  }
  return pages
})
function pagedBlockRows(b) { return archPages.value[b.id]?.rows ?? archRows(b) }
function showArchiveBar(b) { return archPages.value[b.id]?.visible || (b.isMain && cfgCache.value?.metadata?.archiveHint) }
/** 档案分页时合计行仍按全量行计算,不随当前页截断;
 *  合计值走 archSums 缓存(全量行×数值列只算一遍)——此前每次翻页 el-table 重算合计,
 *  对 3850行×75列 做 ~28 万次 Number(),是翻页卡顿主因 */
const archSumsMap = computed(() => {
  const m = {}
  if (!singleDocMode.value) return m
  for (const b of blocks.value) {
    const sums = {}
    for (const c of archCols(b)) {
      const f = c.field
      if (f && (f.dataType === '小数' || f.dataType === '整数')) {
        const vals = []
        for (const r of archRows(b)) {
          if (r._placeholder) continue
          const v = Number(r[c.prop])
          if (Number.isFinite(v)) vals.push(v)
        }
        // 位数跟明细走(decimal(18,4) 不再被砍成 2 位),见 @core/panel/sumTotals
        sums[c.prop] = vals.length ? sumKeepScale(vals) : ''
      }
    }
    m[b.id] = sums
  }
  return m
})
function sumMethodFor(b, p) {
  const sums = singleDocMode.value ? archSumsMap.value[b.id] : null
  if (!sums) return sumMethod(p)
  const { columns } = p
  const out = []
  columns.forEach((col, i) => { out[i] = i === 0 ? tt('合计') : (sums[col.property] ?? '') })
  return out
}
/** 档案列铺满边框(2026-09-16):列数可容纳(≤ARCH_FIT_MAX_COLS)时按原列宽比例把容器宽度
 *  分配为像素列宽(EP 列宽不支持百分比,parseWidth 会吞掉 %),表格恒等于容器宽、无横向滚动;
 *  列过多(如商品 75 列)返回 undefined,保持像素宽+横向滚动。宽度随窗口缩放自动重算。 */
const ARCH_FIT_MAX_COLS = 16
const detailW = ref(0)
const bodyH = ref(0)
/**
 * 明细表「填满页面 + 行多则边框扩大」用的两个量(2026-10-15 用户口径:
 * 「明细表无法填充满页面进行修复,当行数和数据过多时当前明细表边框应该扩大」)。
 *
 *   bodyAvailH  = .body 内容区还能放下多少高(见 measureBodyAvailH)
 *   naturalTableH = 每个明细区块的**表格内容自然高**(表头 + 全部行 + 合计行),
 *                   下标与 blocks 一一对应(都是 `.body` 里 `.detail` 的 DOM 顺序)
 *
 * ⚠ 两个量都**不能依赖表格当前设定的高度**,否则就是自反馈:
 *   表格长高 ⇒ .panelx-list 长高 ⇒ 重测"可用高度"更大 ⇒ 表格再长高 …… 每测一次漂一点。
 *   所以:
 *     · bodyAvailH 从**高度确定**的祖先 `.portal-content`(flex:1 + overflow:auto)反推,
 *       而不是拿 `.body` 自己的 clientHeight(那个会被表格撑大);
 *     · naturalTableH 取 `.el-table__body-wrapper` 里层 table 的高 —— el-table 设了 height 时
 *       内层 table 仍是自然高、只有 body-wrapper 在滚,故它与 height 无关。
 */
const bodyAvailH = ref(0)
const naturalTableH = ref([])
/** 明细区块的非表格固定占高:上边框 1 + 区块头 33 + 下边框 1 + 区块下外边距 8 */
const DETAIL_CHROME_H = 43
/** 取 CSS 长度(如 '16px')的数值;解析不出来按 0 */
const pxOf = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }

/**
 * .body 的可用高度 = .portal-content 的可视内容高,逐层扣掉 .body 到 .panelx-list 之间
 *   **竖向占位**的兄弟(工具栏 / 单据抬头 / 表尾备注 / 审计行 + 各自外边距),
 *   再扣 .body 自身内边距与 .body 内的主表预览(main-grid)。
 *
 * 为什么从 .portal-content 反推、而不是直接读 .body 的 clientHeight:
 *   .body 是 flex:1 且 min-height:0,明细表长高会把 .body 一起撑高 ⇒ 用 .body 反推可用高度
 *   就成了自反馈(每测一次表格再长一点)。.portal-content 是 flex:1 + overflow:auto,
 *   高度由窗口决定、与内容无关,适合当基准。
 *
 * 为什么兄弟要判"与 .body 横向重叠"再扣:
 *   · 左「单据选择」栏(DocSelectRail)与 .doc-rail-main 是**横向并排**的兄弟,把它 935px
 *     的高度也扣掉,可用高度直接变成负数 ⇒ 横向不重叠的兄弟不占高度、不扣;
 *   · 表尾 .footer 是 position:sticky(常驻可视区底部),一旦页面被撑出滚动条,它的 rect
 *     会与 .body 的 rect 交叠 —— 若按"纵向上下分开"判,它会漏扣 75px,可用高度就虚高
 *     (2026-10-15 实测:成型/切炭检验单多填了 75px,把表尾顶出可视区)。
 */
function measureBodyAvailH(body) {
  const content = document.querySelector('.portal-content')
  const list = document.querySelector('.panelx-list')
  if (!body || !content || !list) return 0
  const cs = getComputedStyle(content)
  let avail = content.clientHeight - pxOf(cs.paddingTop) - pxOf(cs.paddingBottom)
  // 从 .body 逐层往上走到 .panelx-list:每层扣掉"与本层同行(横向重叠)"的兄弟 + 本层自己的内边距
  let node = body
  while (node && node !== list && node.parentElement) {
    const parent = node.parentElement
    const nodeRect = node.getBoundingClientRect()
    for (const sib of parent.children) {
      if (sib === node) continue
      const r = sib.getBoundingClientRect()
      const sameColumn = r.right > nodeRect.left + 0.5 && r.left < nodeRect.right - 0.5
      if (!sameColumn) continue   // 横向并排(左单据栏等)不占高度
      const st = getComputedStyle(sib)
      avail -= r.height + pxOf(st.marginTop) + pxOf(st.marginBottom)
    }
    const ns = getComputedStyle(node)
    avail -= pxOf(ns.paddingTop) + pxOf(ns.paddingBottom)
    node = parent
  }
  // 主表预览(mainTable 面板)是 .body 的另一个孩子,占掉的高度同样要扣(它自身高与明细表无关)
  for (const mg of body.children) {
    if (!mg.classList || !mg.classList.contains('main-grid')) continue
    const st = getComputedStyle(mg)
    avail -= mg.offsetHeight + pxOf(st.marginTop) + pxOf(st.marginBottom)
  }
  return Math.max(0, Math.round(avail))
}

/** 逐块量「表格内容自然高」(见 naturalTableH 注释)。值没变就不写 ref —— 内层 RO 每次
 *  量完都赋一个新数组会白白触发一轮重渲染,而重渲染本身又会惊动 RO */
function measureNaturalTableH() {
  const out = []
  for (const d of document.querySelectorAll('.panelx-list .body .detail')) {
    const head = d.querySelector('.el-table__header-wrapper')
    const bodyTbl = d.querySelector('.el-table__body-wrapper table')
    const foot = d.querySelector('.el-table__footer-wrapper')
    out.push((head?.offsetHeight || 0) + (bodyTbl?.offsetHeight || 0) + (foot?.offsetHeight || 0))
  }
  const prev = naturalTableH.value
  if (prev.length !== out.length || out.some((v, i) => v !== prev[i])) naturalTableH.value = out
}

function measureDetailW() {
  const el = document.querySelector('.panelx-list .detail')
  detailW.value = el ? el.clientWidth - 2 /*左右边框*/ : 0
  const body = document.querySelector('.panelx-list .body')
  bodyH.value = body ? body.clientHeight : 0
  bodyAvailH.value = measureBodyAvailH(body)
  measureNaturalTableH()
  observeNaturalTables()
}
let detailRO = null
/** 内层明细表的 ResizeObserver:行数增减 / 多行文本撑高时,内容自然高变了要立刻重算 ——
 *  这两种变化都**不会**改变 .panelx-list 的尺寸,根容器上的 RO 抓不到。
 *  ⚠ 明细表是**后到**的(载入单据才有 DOM):observe 的实例集合变了要重新挂,
 *    否则首次挂载时表还没渲染 ⇒ 一直没人观察,多行文本把行撑到 185px 也没人知道
 *    (2026-10-15 实测踩到:400px 矮窗口下仍按 5 行高算,边框不扩大)。 */
let naturalRO = null
let naturalObserved = []
function observeNaturalTables() {
  if (!window.ResizeObserver) return
  const els = [...document.querySelectorAll('.panelx-list .body .detail .el-table__body-wrapper table')]
  if (els.length === naturalObserved.length && els.every((el, i) => el === naturalObserved[i])) return
  naturalRO?.disconnect()
  naturalRO = new ResizeObserver(() => measureNaturalTableH())
  for (const t of els) naturalRO.observe(t)
  naturalObserved = els
}
onMounted(() => {
  nextTick(() => { measureDetailW(); observeNaturalTables() })
  // ResizeObserver 监听根容器:窗口缩放/侧栏拖拽等一切布局变化都触发重测(比 window.resize 可靠)
  const root = document.querySelector('.panelx-list')
  if (root && window.ResizeObserver) {
    detailRO = new ResizeObserver(() => measureDetailW())
    detailRO.observe(root)
  }
  window.addEventListener('resize', measureDetailW)
})
onUnmounted(() => {
  detailRO?.disconnect()
  naturalRO?.disconnect()
  window.removeEventListener('resize', measureDetailW)
})
watch(loading, () => !loading.value && nextTick(measureDetailW))
// 区块集合/行数变化(载入单据、新增数据、带入检验项目、切换明细页签)后重测:
// 自然高变了、根容器尺寸没变 ⇒ 只有这里能唤醒重算
watch(
  () => blocks.value.map((b) => `${b.id}:${archRows(b).length}:${activeTab(b).key}:${tabView(b, activeTab(b))}`).join('|'),
  () => nextTick(() => { measureDetailW(); observeNaturalTables() })
)
function archColW(b, c) {
  if (!singleDocMode.value) return undefined
  return archColsMap.value[b.id]?.widths.get(c.prop) // 列宽缓存一次构建(含铺满/多退少补),逐列读取 O(1)
}

function tableH(b) {
  const hasFooter = tabView(b, activeTab(b)) !== 'summary'
  const minH = HEAD_H + MIN_ROWS * ROW_H + (hasFooter ? FOOT_H : 0)
  const pagerH = showArchiveBar(b) ? 40 : 0
  // 档案页(2026-09-16):表格高度填充 .body 可用高度(到表尾备注区为止,不越过)——
  // 固定 5 行高在小数据时下方大片空白,大数据时又只有 5 行视口
  if (singleDocMode.value && bodyH.value) {
    return Math.max(minH, bodyH.value - 8 - 2 - 33 - pagerH - 10)
  }
  // 单据明细(2026-10-15):高度取三者最大 ——
  //   ① 5 行保底(空单据也有格可点);② 区块内**全部行**的自然高(行多就长高,不再只有 5 行视口,
  //      边框随之扩大、页面滚动);③ 可用高度均分给各区块(行少时把边框填到页面底部,不留大片空白)
  const idx = blocks.value.indexOf(b)
  const natural = idx >= 0 ? (naturalTableH.value[idx] || 0) : 0
  // 可用高度还没量到(=0)时 fillH 为负,自然被前两项压过 —— 不必单独兜底
  const share = (bodyAvailH.value || 0) / Math.max(1, blocks.value.length)
  const fillH = share - DETAIL_CHROME_H - pagerH
  return Math.max(minH, natural, fillH)
}

function blockCols(b) {
  const t = activeTab(b)
  const aliases = t.columnAliases || {}
  // 明细列宽「按内容自适应」(2026-11-30 用户口径「不要出现图一那样格子内信息被省略的情况」)。
  // 以前只按**列名**给宽(colW:2 字以上中文一律 96px)⇒ 单号被截成 `SL-2026-11-...`、
  // 采购订单行号左边的数字被切。口径与报表同一套(core/report/colWidth,2026-11-23 那次):
  //   宽 = max(列名宽, yj_field.width, 当前页真实内容宽 + 内边距),上限 360;
  //   撞上限的长段落(物料描述/备注…)由 needsWrap 标出,单元格换行全文显示(见样式里的反省略段)。
  // ⚠ 档案页(singleDocMode)不在这里算:它的列宽由 archColsMap 按「铺满容器」统一分配,
  //   且可能有几千行 —— 按内容逐格量又慢又会被铺满逻辑覆盖。
  const rows = singleDocMode.value ? null : blockData(b).slice(0, 200).filter((r) => r && !r._placeholder)
  return (t.cols || []).map((c) => {
    const f = fieldDefOf(c)
    const base = labelColWidth(f)
    const w = rows ? fitColWidth(base, f.width, rows.map((r) => r[c])) : detailColWidth(f)
    return {
      prop: c,
      label: aliases[c] || tt(c),
      field: f,
      width: w,
      wrap: needsWrap(w),
      align: f.dataType === '小数' || f.dataType === '整数' ? 'right' : 'left',
    }
  })
}

const showFooter = computed(() => {
  if (cfgCache.value?.metadata?.gridOnly) return false
  // 文书式面板(立项申请):不按表头/表中/表尾三段式,页脚(备注+审核行)整体隐藏
  if (isApprovalDoc.value) return false
  // 来料检验要求(档案特例):整表 Excel 复刻面板,无备注/审核行
  if (isQcInspReq.value) return false
  const cfg = cfgCache.value
  return cfg?.metadata?.panelCategory === '单据' || (cfg?.detail?.tabs || []).length > 0
})

function num(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function sumMethod({ columns, data }) {
  const sums = []
  // 占位行不参与合计
  const real = (data || []).filter((r) => !r._placeholder)
  columns.forEach((col, i) => {
    if (i === 0) {
      sums[i] = tt('合计')
      return
    }
    // 服务端「整段合计」优先(2026-11-18,见 reportSums 注释):报工数量/完成数量这类数值列,
    // 合计覆盖**整个查询段**(日期段/筛选后全部行),不是当前页 50 行 —— 这是用户要的"日期段合计"。
    // 服务端没返回该列(其它面板/没有数量列)⇒ 继续下面的本页合计老口径。
    if (col.property === '报工数量' && workQuantity.value != null) {
      sums[i] = sumKeepScale([workQuantity.value])
      return
    }
    const serverSum = reportSums.value && Object.prototype.hasOwnProperty.call(reportSums.value, col.property)
      ? reportSums.value[col.property]
      : undefined
    if (serverSum !== undefined && serverSum !== null) {
      sums[i] = sumKeepScale([serverSum])
      return
    }
    // 只对「小数/整数/数值」类型的字段求和：纯数字文本（身份证号/手机号/编码）不参与合计。
    // 「数值」口径(2026-11-18 用户口径「报工数量下面要有一个合计数量」):yj_field 里
    // 报工记录/完工明细的数量列登记的就是「数值」(不是小数/整数),旧判据把它当文本 ⇒
    // 合计行在报工数量格永远是空的。数值型列参与求和(本方法只服务报表页脚,不动单据明细)。
    const f = fieldDefOf(col.property)
    const isNumeric = f && ['小数', '整数', '数值'].includes(f.dataType)
    // NaN 过滤:三段式台账的期初/期末合成行大量缺键(Number(undefined)=NaN),
    // 旧行为 every(isFinite) 会因一行的缺失清空整列合计(合计消失的根因)
    const vals = real.map((r) => Number(r[col.property])).filter((v) => Number.isFinite(v))
    if (!isNumeric || !vals.length) { sums[i] = ''; return }
    // 台账三段式:期初列合计=首值(期初),期末列合计=末值(期末结存);累计值求和无意义
    if (panelCode.value === 'STOCK_LEDGER' && String(col.property || '').startsWith('期初')) {
      sums[i] = vals[0]
      return
    }
    if (panelCode.value === 'STOCK_LEDGER' && String(col.property || '').startsWith('期末')) {
      sums[i] = vals[vals.length - 1]
      return
    }
    // 位数跟本列明细走(2026-10-03:合计原先恒 2 位,明细是 decimal(18,4) ⇒ 1.2345 被显示成 1.23)
    sums[i] = sumKeepScale(vals)
  })
  return sums
}

// 审批流：当前单据已审批 → 表格左上角「已审批」角标；已审批明细行浅绿底色
// 判据统一(2026-09-11):后端 QueryService 只产 '已通过'(shr 非空)/'审批中',历史数据里也有 '已审批',
// 两值都认;禁止各处再手写单值比较(口径见 CONTEXT.md「已审批判据」;常量见上方表头送料摘要块)。
const isApproved = computed(() => cur.value && APPROVED_STATUS_VALUES.includes(cur.value['审批状态']))

function finishStockRow({ row }) {
  return panelCode.value === 'FINISH_STOCK' && row.仓位 !== '备货仓' && Number(row.现存量) < 0 ? 'stock-short' : ''
}
function rowCls({ row }, b) {
  if (row._placeholder) return 'ph-row'
  // 缺必填的行整行描边(2026-11-17):用户口径「没高亮提示是那个数据行」——
  // 单元格闪色之外再给整行一个红边,长表格里一眼能扫到是第几行
  if (isMissingHintRow(row)) return 'row-missing-hint'
  if (b && b.id === 'A' && row['产品编码'] && row['产品编码'] === selectedProduct.value) return 'prod-selected'
  if (APPROVED_STATUS_VALUES.includes(row['审批状态'])) return 'row-approved'
  return ['产品编码', '材料编码', '存货编码', '存货名称', '产品名称', '材料名称'].some((k) => row[k] === '合计') ? 'sum-row' : ''
}

// ---------- 明细表格列宽（按字段类型推算，横向滚动同 T+） ----------
// 口径已抽到 core/panel/detailColWidth.js(纯函数 + 单测):普通列仍按标签宽,
// **只有「多行文本」列认 yj_field.width** —— 否则长段落被挤成细条(送样登记表 19 字折 5 行)。
// 报表列宽仍走 fitColWidth(colW→labelColWidth, …),两处口径互不影响。

/**
 * 报表列宽(2026-11-23 用户口径:基础列的内容要**默认完全展开**,不能显示成省略号)。
 *
 * 旧口径 colW 只按**列名**的字数算宽 ⇒ 2 字以上中文列一律 96px,于是
 * 单据编号/工单号/产品名称/规格型号/批次号 全被截断(2026-11-23 在 .report-table 实测:
 * 单据编号 100/100 行、工单号 97/100、产品名称 91/100、规格型号 70/100 行带省略号)。
 * 现在交给 core/report/colWidth.js:宽 = max(列名宽, yj_field.width, 当前页真实内容宽),
 * 撞上限的长段落由 reportLeaf 标 wrap ⇒ 单元格换行、全文显示。
 */
function reportColW(field, prop) {
  const values = []
  for (const row of list.value || []) {
    if (!row || row._placeholder) continue
    values.push(row[prop])
  }
  return fitColWidth(labelColWidth(field), field.width, values)
}

// 选择文字、右键和 Ctrl+C 交给浏览器。导出和库存提取仍按明细区块操作。
const iconA = ['另存为EXCEL模板']
const iconB = ['现存量提取', '另存为EXCEL模板']

function closeToolbarMenus() {
  openGroup.value = -1
  openDelMenu.value = false
}

// ---------- 审批按钮权限（提交审批/审批情况公开；审核/审批通过/驳回需角色审批权限） ----------
// 判据见文件上方「DIRECT_AUDIT_ACTION / DIRECT_AUDIT_BLOCKED」的注释(2026-11-13 用户口径)。
const APPROVE_ACTIONS = ['审批通过', '审批驳回']
const checkedApproval = (target) => approvalIdentity(target, panelCode.value, cur.value)

/** 处于审批流程中的状态(2026-09-20 两级审批:一级「审批中」/二级「待二级审批」) */
// 2026-11-24：产品变更申请表会签全过后进入「待批准」（admin 终审），同样属于审批在途状态。
const IN_APPROVAL = ['审批中', '待二级审批', '待批准']

// ---------- 二级审核人选取(2026-09-20 两级审批:一级通过时必须选人) ----------
const l2PickVisible = ref(false)
const l2PickBusy = ref(false)
const l2PickUser = ref('')
const l2PickOpinion = ref('')
const l2PickUsers = ref([])
const l2PickTarget = ref(null)
/** 弹窗内联报错:失败时把后端原话留在框里(此前只弹 toast,框不关,用户以为"又让我选人") */
const l2PickError = ref('')
/** 被排除的提交人账号(非管理员时提交人不能当二级审核人,后端 ButtonService:1826 必拒) */
const l2PickHiddenSubmitter = ref('')
const l2PickHiddenName = computed(() => {
  const u = l2PickUsers.value.find((x) => sameAccount(x.username, l2PickHiddenSubmitter.value))
  return u ? `${u.realName || ''}（${u.username}）` : l2PickHiddenSubmitter.value
})
/** 候选 = 全部启用账号 − 提交人(管理员不剔:后端对管理员豁免) */
const l2PickOptions = computed(() => {
  const hide = l2PickHiddenSubmitter.value
  return hide ? l2PickUsers.value.filter((u) => !sameAccount(u.username, hide)) : l2PickUsers.value
})
/** 一级审批通过入口:产品信息表的一级节点必须先选二级审核人,其余面板/二级节点走原确认框 */
async function openL2Pick(target) {
  l2PickTarget.value = target
  l2PickUser.value = ''
  l2PickOpinion.value = ''
  l2PickError.value = ''
  if (!l2PickUsers.value.length) {
    try {
      l2PickUsers.value = (await engine.rdDevUsers()) || []
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || '读取账号列表失败')
      return
    }
  }
  l2PickHiddenSubmitter.value = (!user.isAdmin && curSubmitter.value) ? curSubmitter.value : ''
  l2PickVisible.value = true
}
// 外部开发样品单使用单级审核，旧单已进入二级时仍由原审批人完成签核。
const sampleL1Visible = ref(false)
const sampleL1Busy = ref(false)
const sampleL1Error = ref('')
const sampleL1Target = ref(null)
const sampleL1Opinion = ref('')
const sampleL1Rows = ref([])
/** 回填节点:1=一级(申请→审核) / 2=二级(审核→确认)。决定弹窗标题与提交后的状态迁移。 */
const sampleL1Node = ref(1)
/** 弹窗标题按节点切换(2026-11-11:二级签核人看到"一级"字样会以为自己点错了) */
const sampleBackfillTitle = computed(() => (sampleL1Node.value === 2
  ? '二级签核 · 回填配方及工艺要求'
  : '回填配方及工艺要求'))

/** 打开一级审批回填弹窗:把当前明细行(产品整体规格/炭棒规格/样品数量/配方及工艺要求…)抄一份进来 */
async function openSampleL1(target, node = 1) {
  sampleL1Target.value = target
  sampleL1Node.value = node
  sampleL1Opinion.value = ''
  sampleL1Error.value = ''
  sampleL1Visible.value = true
  const rows = cur.value?.detail?.items || []
  sampleL1Rows.value = rows.map((r, i) => ({
    id: r.id,
    产品整体规格: r['产品整体规格'] || '',
    炭棒规格: r['炭棒规格'] || '',
    样品数量: r['样品数量'] || '',
    组装要求: r['组装要求'] || '',
    性能要求: r['性能要求'] || '',
    配方及工艺要求: r['配方及工艺要求'] || '',
    __idx: i + 1,
  }))
}

async function confirmSampleL1() {
  const missing = sampleL1Rows.value.filter((r) => !String(r.配方及工艺要求 || '').trim())
  if (missing.length) {
    return ElMessage.warning(tt('配方及工艺要求不能为空（第 {n} 行）').replace('{n}', missing.map((r) => r.__idx).join('、')))
  }
  if (sampleL1Busy.value) return
  sampleL1Busy.value = true
  sampleL1Error.value = ''
  try {
    await engine.callButton({
      panelCode: 'RD_SAMPLE_EXT',
      buttonName: '审批通过',
      formData: {
        ...checkedApproval(sampleL1Target.value),
        ...(sampleL1Opinion.value ? { 审批意见: sampleL1Opinion.value } : {}),
        明细回填: sampleL1Rows.value.map((r) => ({
          id: r.id, 组装要求: r.组装要求, 性能要求: r.性能要求, 配方及工艺要求: r.配方及工艺要求,
        })),
      },
      buttonParam: {},
    })
    ElMessage.success(tt('审批通过'))
    sampleL1Visible.value = false
    await load()
  } catch (e) {
    sampleL1Error.value = approvalError(engine.errMsg(e), tt) || tt('审批失败')
    ElMessage.error(sampleL1Error.value)
  } finally {
    sampleL1Busy.value = false
  }
}

/* ── 归档单据「修改单据」:一级审批人 ∪ 管理员(2026-11-06) ──
   前端只做**显示预判**:管理员 ∪ 纸面「审核」格署名者 = 本人。真正的门禁在后端
   canDirectModify(本单一级审批留痕 / 审核格署名 / 管理员),前端判错也只是"看不到按钮",不会误放行。 */
/** 身份判据(与状态无关):管理员 ∪ 纸面「审核」格署名者 = 本单一级审批人 */
const isSampleExtDirectEditor = computed(() => {
  if (String(panelCode.value) !== 'RD_SAMPLE_EXT') return false
  if (user.isAdmin) return true
  const sign = String(cur.value?.['审核'] || '')
  const who = sign.includes('/') ? sign.split('/')[0].trim() : sign.trim()
  return !!who && !!user.realName && who === String(user.realName)
})
/** 侧栏「修改单据」按钮的显示条件 = 身份命中 + 当前是归档态 */
const canDirectModifyDoc = computed(() => isSampleExtDirectEditor.value
  && ['已归档', '已审核'].includes(String(curDocStatus.value || '')))

async function confirmL2Pick() {
  if (!l2PickUser.value) return ElMessage.warning(tt('请选取二级审核人'))
  if (l2PickBusy.value) return
  l2PickBusy.value = true
  l2PickError.value = ''
  try {
    await engine.callButton({
      panelCode: l2PickTarget.value.panel, buttonName: '审批通过',
      formData: { ...checkedApproval(l2PickTarget.value), 二级审批人: l2PickUser.value, ...(l2PickOpinion.value ? { 审批意见: l2PickOpinion.value } : {}) },
      buttonParam: {},
    })
    ElMessage.success(tt('已转交二级审核人'))
    l2PickVisible.value = false
    await refreshProductReview(l2PickTarget.value.no)
  } catch (e) {
    // 框**不关**(用户可改选重试),但把原因留在框里 —— 之前只有 3 秒 toast,框还在原地,
    // 用户看到的就是"还是弹这个选取二级审核人的框"
    l2PickError.value = approvalError(engine.errMsg(e), tt) || tt('审批失败')
    ElMessage.error(l2PickError.value)
  } finally {
    l2PickBusy.value = false
  }
}

// ---------- 立项申请:审批通过即定级(2026-10-08 研发流程图②) ----------
// 用户口径(m01625 逐句):②「冯总审核及定级 ← 红字批注(这个就是对立项申请进行审批与定级)」
// ⇒ 「审核」与「定级」是**同一步骤的两个动作**,不是先审完再去侧栏点「项目定级」。
// 后端 approveApproval 的 RD_APPROVAL 分支会读 formData['项目等级'] 顺带落级(applyGrade);
// 载荷不带等级则跳过 —— 兼容老单:仍可用侧栏「项目定级」补定/改定。
const apvVisible = ref(false)
const apvBusy = ref(false)
const apvLevel = ref('')
const apvOpinion = ref('')
const apvTarget = ref(null)
/** 2026-10-28:审批定级时一并分发对接人(用户口径「后续也默认是这个对接人」) */
/** 立项申请审批后自动分发的对接人（2026-11-17 1117问题 #3：冯总审核后直接到秀丽分发） */
const RD_DEFAULT_LIAISON = 'chenxiuli'
const apvLiaison = ref('')

// ── 测试申请单:审批通过 + 分发测试负责人(2026-10-29) ──
const domApvVisible = ref(false)
const domApvBusy = ref(false)
const domApvTester = ref('')
const domApvOpinion = ref('')
const domApvTarget = ref(null)
async function openDomApprove(target) {
  domApvTarget.value = target
  await ensureRdFlowUsers()
  // 默认带出已分发的负责人(改人场景);新单为空,由用户自行选或不选
  domApvTester.value = String(current.value?.['测试负责人'] || '')
  domApvOpinion.value = ''
  domApvVisible.value = true
}
async function confirmDomApprove() {
  if (domApvBusy.value) return
  domApvBusy.value = true
  try {
    await engine.callButton({
      panelCode: 'RD_DOM_TEST', buttonName: '审批通过',
      formData: {
        ...checkedApproval(domApvTarget.value),
        // 空串不发:后端按"没带负责人"处理(与旧前端/老单兼容),不会误清已分发的人
        ...(domApvTester.value ? { 测试负责人: domApvTester.value } : {}),
        ...(domApvOpinion.value ? { 审批意见: domApvOpinion.value } : {}),
      },
      buttonParam: {},
    })
    ElMessage.success(tt('审批通过'))
    domApvVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(approvalError(engine.errMsg(e), tt) || tt('审批失败'))
  } finally {
    domApvBusy.value = false
  }
}
/* ── 产品变更申请表：审批通过 / 管理员最终批准（2026-11-11 建立，2026-11-24 改口径）──
 * 2026-11-11 用户口径：「审批的时候弹出弹窗，审批人可以进行批准，还有签字，把信息回填进这里面，
 *   还有日期」——那时弹窗可手填签字/日期。
 * 2026-11-24 用户口径更新：「点批准时自动写入 admin 的姓名（系统管理员）+ 当天日期」⇒
 *   弹窗只展示"将回填的姓名/日期"（不可改）+ 可填审批意见；服务端 writeChangeApprovalSign
 *   也不再接受「批准签字/批准日期」载荷，三格只有服务端一个真源。
 * 「待批准」节点只有 admin 能看到该按钮（见 approvalBtnsVisible / canFinalApprove）。 */
const chgApvVisible = ref(false)
const chgApvBusy = ref(false)
const chgApvTarget = ref(null)
const chgApvOpinion = ref('')
function openChangeApprove(target) {
  chgApvTarget.value = target
  chgApvOpinion.value = ''
  chgApvVisible.value = true
}
async function confirmChangeApprove() {
  if (chgApvBusy.value) return
  chgApvBusy.value = true
  try {
    await engine.callButton({
      panelCode: 'RD_CHANGE', buttonName: '审批通过',
      formData: {
        ...checkedApproval(chgApvTarget.value),
        // 签字/日期由服务端固定写入，这里不再传（传了也会被忽略）
        ...(chgApvOpinion.value ? { 审批意见: chgApvOpinion.value } : {}),
      },
      buttonParam: {},
    })
    ElMessage.success(tt(changeFinalStage.value ? '批准通过' : '审批通过'))
    chgApvVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(approvalError(engine.errMsg(e), tt) || tt('审批失败'))
  } finally {
    chgApvBusy.value = false
  }
}
async function openRdApprove(target) {
  apvTarget.value = target
  // 已定过级的单据默认选中当前等级(改级场景);新单默认空,必须选(与用户口径「审批与定级同一步」一致)
  apvLevel.value = String(current.value?.['项目等级'] || '')
  // 对接人下拉的候选来自账号清单(与「定级分发」同一份);不预取 ⇒ 打开弹窗时拉一次
  await ensureRdFlowUsers()
  // 2026-11-17（1117问题 #3）：对接人固定陈秀丽 —— 已分发过的沿用原值，新单直接默认 chenxiuli。
  // 弹窗里已不再给下拉（见模板），这里仍赋值是为了把值提交给后端（后端另有一道兜底默认）。
  apvLiaison.value = String(rdFlow.liaison || RD_DEFAULT_LIAISON)
  apvOpinion.value = ''
  apvVisible.value = true
}
async function confirmRdApprove() {
  if (!apvLevel.value) return ElMessage.warning(tt('请选择项目等级'))
  if (apvBusy.value) return
  apvBusy.value = true
  try {
    await engine.callButton({
      panelCode: RD_FLOW_PANEL, buttonName: '审批通过',
      formData: {
        ...checkedApproval(apvTarget.value),
        项目等级: apvLevel.value,
        // 空串不发:后端按"没带对接人"处理(与旧前端/老单兼容),不会误清已分发的人
        ...(apvLiaison.value ? { 对接人: apvLiaison.value } : {}),
        ...(apvOpinion.value ? { 审批意见: apvOpinion.value } : {}),
      },
      buttonParam: {},
    })
    ElMessage.success(tt('审批通过并定级：') + apvLevel.value)
    apvVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(approvalError(engine.errMsg(e), tt) || tt('审批失败'))
  } finally {
    apvBusy.value = false
  }
}

function filterGroups(raw) {
  const canApprove = user.isAdmin || user.approvePanels.includes(panelCode.value)
  return (raw || [])
    .map((g) => {
      let actions = g.actions || g.items || []
      if (actions.includes('撤销作业') && !canReverseFinish(user, panelCode.value))
        actions = actions.filter((a) => a !== '撤销作业')
      // 2026-11-13:直审「审核」不再仅管理员 —— 与「审批通过/驳回」同一条显隐规则:
      // 有该面板审批权(∪管理员)才出现;没审批权的人连"可以点但会被拒"的死入口都不给。
      // 2026-12-09:跳检审核同属审核权动作(后端 PanelPermissionService 映射 audit),同一条显隐规则。
      if (!canApprove) actions = actions.filter((a) => a !== DIRECT_AUDIT_ACTION
        && a !== SKIP_INSPECT_ACTION && !APPROVE_ACTIONS.includes(a))
      return { ...g, actions }
    })
    .filter((g) => (g.actions || []).length > 0)
}

// ---------- 项目定级(2026-09-21):立项申请表审核通过后,由审核人给项目定级 ----------
// 等级(一/二/三/四级)是后续立项(实施计划)与进度流程的属性:计划按「文档编号」参照本单时
// 由 REF_SYNONYMS(项目等级 → 项目定级)自动带回;进度查询再从计划同步。
const GRADE_PANEL = 'RD_APPROVAL'
const canGradeProject = computed(() => panelCode.value === GRADE_PANEL
  && ['已审核', '已归档'].includes(curDocStatus.value)
  && (user.isAdmin || user.approvePanels.includes(GRADE_PANEL)))
const gradeVisible = ref(false)
const gradeBusy = ref(false)
const gradeLevel = ref('')
const gradeOpinion = ref('')
/** 等级候选:取本面板「项目等级」字段的字典(一/二/三/四级,与下游同字典) */
const gradeOptions = computed(() => {
  const f = (cfgCache.value?.dataSchema?.fields || []).find((x) => (x.dataName || x.code) === '项目等级')
  return (f?.options || []).map((o) => (typeof o === 'string' ? o : (o.value ?? o.label)))
})
function openGrade() {
  if (!canGradeProject.value) return
  gradeLevel.value = String(cur.value?.['项目等级'] || '')
  gradeOpinion.value = ''
  gradeVisible.value = true
}
async function confirmGrade() {
  if (!gradeLevel.value) return ElMessage.warning(tt('请选择项目等级'))
  if (gradeBusy.value) return
  gradeBusy.value = true
  try {
    const no = cur.value?.['编号'] || cur.value?.['单据编号'] || ''
    await engine.callButton({
      panelCode: GRADE_PANEL, buttonName: '项目定级',
      formData: { 编号: no, 项目等级: gradeLevel.value, ...(gradeOpinion.value ? { 审批意见: gradeOpinion.value } : {}) },
      buttonParam: {},
    })
    ElMessage.success(tt('项目已定级：') + gradeLevel.value)
    gradeVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('项目定级失败'))
  } finally {
    gradeBusy.value = false
  }
}

// ---------- 补发对接人(2026-10-28 第二轮:定级分发按钮已并入「审批通过」) ----------
// 用户口径:「把定级分发这个按钮去掉，就是把定级分发的功能合并到审批通过里面」。
// 常规路径 = 审批通过弹窗(apvLevel + apvLiaison)。这里只剩**补救**:
// 审批弹窗里对接人是选填,历史单审批时还没有这个字段 ⇒ 正式账套实测 2 张已审批无对接人
// (LXA-2026-10-0013 / LXA-2026-10-0018,均无下游实施计划)。没有这条,它们永久卡死。
// 显隐判据来自后端 rdFlow.canRepairLiaison(已定形 ∧ 无对接人 ∧ 有审批权)⇒ 正常单据恒 false。
const repairLiaisonVisible = ref(false)
const repairLiaisonBusy = ref(false)
/** 等级只读沿用(改级仍只能弃审);这里只补对接人 */
const repairLiaisonTip = computed(() => {
  if (rdFlow.canRepairLiaison) return tt('本单已审批但没有对接人：补一个对接人后，他才能签核并确认项目责任人')
  if (!isRdSettled) return tt('仅已审核或已归档的立项申请可补发对接人')
  if (rdFlow.liaison) return tt('本单已有对接人，无需补发')
  return tt('仅审批人（或管理员）可补发对接人')
})

async function openRepairLiaison() {
  if (!rdFlow.canRepairLiaison) return
  if (!(await ensureRdFlowUsers())) return
  liaisonUser.value = rdFlow.liaison || ''
  repairLiaisonVisible.value = true
}

async function confirmRepairLiaison() {
  if (!liaisonUser.value) return ElMessage.warning(tt('请选择对接人账号'))
  if (repairLiaisonBusy.value) return
  repairLiaisonBusy.value = true
  try {
    const no = cur.value?.['编号'] || cur.value?.['单据编号'] || ''
    // 走后端同一个按钮名(定级分发)—— 服务端只有这一条写 备用1 的路径,
    // 等级已存在时它会沿用库内值;不做"前端另起一个 API"的第二套口径。
    await engine.callButton({
      panelCode: RD_FLOW_PANEL, buttonName: '定级分发',
      formData: { 编号: no, 项目等级: rdFlow.level || '', 对接人: liaisonUser.value }, buttonParam: {},
    })
    ElMessage.success(tt('已补发对接人'))
    repairLiaisonVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('补发对接人失败'))
  } finally {
    repairLiaisonBusy.value = false
  }
}

// ---------- 分发对接人 / 确认责任人(2026-10-08 研发流程图③④) ----------
// 用户口径(逐句):
//   ③「定级完之后就要分发对接人,这个对接人可以自己选择是哪一个账号」;
//   ④「分发之后对应对接人账号可以进行签核然后分发下去,就是确认责任人,也可以选择账号,
//      确认责任人之后就可以在项目实施计划里面进行对应单据的填写」。
// ⇒ 两步都挂在**立项申请 RD_APPROVAL** 上,由定级完成触发,都不是新建面板。
// ⚠ 两字段存**账号**(username)而非姓名(与 rd_dev_task.file_owner 同款口径);显示时拼「姓名（账号）」。
// ⚠ RD_FLOW_PANEL / rdFlow / isRdSettled / rdFlowUsers 已**前移到 3733 行附近**的 immediate watch 之前
//   (2026-10-15 TDZ 修复,原因见那处的注释)。
const liaisonVisible = ref(false)
const liaisonBusy = ref(false)
const liaisonUser = ref('')
const ownerVisible = ref(false)
const ownerBusy = ref(false)
const ownerUser = ref('')

function clearRdFlow() {
  Object.assign(rdFlow, {
    status: '', level: '', liaison: '', liaisonName: '', owner: '', ownerName: '',
    ownerAck: '', ownerAckAt: '',
    canDispatchLiaison: false, canConfirmOwner: false, canConfirmReceipt: false, canGradeDispatch: false,
    canRepairLiaison: false,
  })
}

/** 拉立项流程状态(面板/当前单据变化时刷新;非立项面板直接清零,一个请求都不发) */
async function loadRdFlowState() {
  if (panelCode.value !== RD_FLOW_PANEL) return clearRdFlow()
  const no = cur.value?.['单据编号'] || ''
  if (!no) return clearRdFlow()
  try {
    const r = await engine.rdFlowState(no)
    Object.assign(rdFlow, {
      status: r?.status || '', level: r?.level || '',
      liaison: r?.liaison || '', liaisonName: r?.liaisonName || '',
      owner: r?.owner || '', ownerName: r?.ownerName || '',
      ownerAck: r?.ownerAck || '', ownerAckAt: r?.ownerAckAt || '',
      canDispatchLiaison: !!r?.canDispatchLiaison, canConfirmOwner: !!r?.canConfirmOwner,
      canConfirmReceipt: !!r?.canConfirmReceipt, canGradeDispatch: !!r?.canGradeDispatch,
      canRepairLiaison: !!r?.canRepairLiaison,
    })
  } catch (e) {
    // 端点不可用(旧后端)或网络失败 ⇒ 全部置灰,不阻断打开单据(保存/审批仍走各自门禁)
    clearRdFlow()
  }
}

/**
 * 产品开发下发按钮状态 / 规格书分配状态(编辑闸门)/ 研发文件闸门 / 立项流程状态 /
 * 待开发单据(侧栏红点)/ 规格书漂移黄条 / 产品信息表漂移黄条
 * —— 面板或当前单据一变就刷新。
 *
 * ⚠ 注册点必须在 `loadRdFlowState`(及其读的 `rdFlow`)定义**之后**:本 watch 是 immediate,
 *   setup 期同步执行回调;放在前面会让首次进入时抛
 *   `ReferenceError: Cannot access 'rdFlow' before initialization`(见 3485 行处的说明)。
 * ⚠ 合并 2026-10-17:远端把本 watch 整体搬到这里时,清单里还没有本地的三条
 *   (loadPendingDocs / loadSpecDrift / loadProdDrift)—— 合并后必须补回,
 *   否则「待开发单据」红点与两条漂移黄条**再也不会加载**(页面看着没事,功能静默失效)。
 */
watch(() => [panelCode.value, cur.value?.['单据编号']],
  () => { loadDevDispatchState(); loadSpecDocAssign(); loadDevFileGate(); loadRdFlowState(); loadPendingDocs(); loadSpecDrift(); loadProdDrift() },
  { immediate: true })

/** 懒加载启用账号清单(两个弹窗共用;接口挂 RD_APPROVAL 查看权,与 /rdDev/users 的 RD_PROD_INFO 权分开) */
async function ensureRdFlowUsers() {
  if (rdFlowUsers.value.length) return true
  try {
    rdFlowUsers.value = (await engine.rdFlowUsers()) || []
    return true
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || '读取账号列表失败')
    return false
  }
}

async function openLiaison() {
  if (!rdFlow.canDispatchLiaison) return
  if (!(await ensureRdFlowUsers())) return
  liaisonUser.value = rdFlow.liaison || ''
  liaisonVisible.value = true
}
async function confirmLiaison() {
  if (!liaisonUser.value) return ElMessage.warning(tt('请选择对接人账号'))
  if (liaisonBusy.value) return
  liaisonBusy.value = true
  try {
    const no = cur.value?.['编号'] || cur.value?.['单据编号'] || ''
    await engine.callButton({
      panelCode: RD_FLOW_PANEL, buttonName: '分发对接人',
      formData: { 编号: no, 对接人: liaisonUser.value }, buttonParam: {},
    })
    ElMessage.success(tt('已分发对接人'))
    liaisonVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('分发对接人失败'))
  } finally {
    liaisonBusy.value = false
  }
}

async function openOwner() {
  if (!rdFlow.canConfirmOwner) return
  if (!(await ensureRdFlowUsers())) return
  ownerUser.value = rdFlow.owner || ''
  ownerVisible.value = true
}
async function confirmOwner() {
  if (!ownerUser.value) return ElMessage.warning(tt('请选择项目责任人账号'))
  if (ownerBusy.value) return
  ownerBusy.value = true
  try {
    const no = cur.value?.['编号'] || cur.value?.['单据编号'] || ''
    await engine.callButton({
      panelCode: RD_FLOW_PANEL, buttonName: '确认责任人',
      formData: { 编号: no, 项目责任人: ownerUser.value }, buttonParam: {},
    })
    ElMessage.success(tt('已确认项目责任人'))
    ownerVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('确认项目责任人失败'))
  } finally {
    ownerBusy.value = false
  }
}

// ---------- 责任人确认收到(2026-10-19 流程第 4 步) ----------
const receiptVisible = ref(false)
const receiptBusy = ref(false)

/** 第 2 步「对接人签核」的提示 */
const ownerSignTip = computed(() => {
  if (rdFlow.canConfirmOwner) return tt('对接人签核：签核并选择本项目的责任人（项目负责人）')
  if (!isRdSettled) return tt('仅已审核或已归档的立项申请可签核')
  if (!rdFlow.liaison) return tt('请先完成定级分发，再由对接人签核并选择责任人')
  return tt('仅本单对接人或管理员可签核')
})

/** 第 4 步按钮的提示文案(嵌套三元塞在模板里会撑爆解析,统一在这里算) */
const receiptTip = computed(() => {
  if (rdFlow.canConfirmReceipt) return tt('责任人确认收到后，即可到「项目实施计划」填写单据')
  if (rdFlow.ownerAck) return tt('责任人已确认收到')
  if (!isRdSettled) return tt('仅已审核或已归档的立项申请可确认收到')
  if (!rdFlow.owner) return tt('请先确认项目责任人，再由责任人确认收到')
  return tt('仅本单项目责任人或管理员可确认收到')
})

function openReceipt() {
  if (!rdFlow.canConfirmReceipt) return
  receiptVisible.value = true
}

async function confirmReceipt() {
  if (receiptBusy.value) return
  receiptBusy.value = true
  try {
    const no = cur.value?.['编号'] || cur.value?.['单据编号'] || ''
    const res = await engine.callButton({
      panelCode: RD_FLOW_PANEL, buttonName: '责任人确认收到',
      formData: { 编号: no }, buttonParam: {},
    })
    // 2026-10-19:确认收到后后端会自动按立项编号建一张项目实施计划草稿
    const planNo = res?.实施计划编号 || ''
    ElMessage.success(planNo
      ? tt('已确认收到，已自动建立项目实施计划：') + planNo
      : tt('已确认收到'))
    receiptVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('确认收到失败'))
  } finally {
    receiptBusy.value = false
  }
}

// ---------- 工具栏分组（配置 {name, actions}：主按钮=第一个 action，actions>1 显示 ▼ 下拉） ----------
const openGroup = ref(-1)
function actsOf(g) {
  return g.actions || g.items || []
}
// 下拉项 = 除主按钮（第一个 action）外的其余动作（2026-08-20：避免下拉与组按钮重复）
function dropItems(g) {
  return actsOf(g).slice(1)
}
function btnName(g) {
  return actsOf(g)[0] || g.name
}
function toggleGroup(gi) {
  openGroup.value = openGroup.value === gi ? -1 : gi
}
function onGroupAction(a) {
  openGroup.value = -1
  // 2026-08-25：灰按钮（如草稿态「生成XX」）点击不执行；
  // 2026-10-13：改为「不执行 + 说清为什么点不动」（原来静默 return，用户以为按钮坏了）
  if (isDisabled(a)) { warnDisabled(a); return }
  onButton(a)
}

// 文书面板右侧操作栏:默认展开,可收纳(收起为窄条,点击标题切换)
const sideCollapsed = ref(false)
// ══════════ 文书式面板:导出 = 整张文书打印/存PDF(浏览器原生,所见即所得) ══════════
const approvalSheetRef = ref(null)
const bomApprovalRef = ref(null)

/* ── 纸面缩放(2026-11-24) ────────────────────────────────────────────────
 * 用户报障:「面板看起来有点小，其他人都没有就他有，也调不大」。
 * 根因:定死纸宽的面板(立项申请 1242px)在窄窗被**自动**等比缩小(下限 0.6),
 * 而自动缩放封顶 1 且没有手动入口 ⇒ 窄屏用户只能看着纸面变小。
 * 处置:保「适应宽度」为默认,另给 缩小/放大(10% 一档,最大 150%),按面板记在 localStorage。
 * 口径(纯函数)见 sheetZoom.js;屏幕专用 —— 导出/打印会把 zoom 归 1。 */
const sheetZoomUser = ref(null)      // null = 适应宽度
const sheetZoomEffective = ref(1)    // DocSheet 算出来的实际值(自动模式下显示成百分比)
const sheetZoomPaperW = computed(() => fixedSheetWidth(panelCode.value))
/** 只有定死纸宽的面板才有「缩放」这回事(自适应宽的纸本来就不缩放) */
const sheetZoomEnabled = computed(() => sheetZoomPaperW.value > 0)
const sheetZoomBase = computed(() => (sheetZoomUser.value === null ? sheetZoomEffective.value : sheetZoomUser.value))
/** 始终显示实际百分比:自动模式也报数(灰字),不然会与右侧「适应宽度」按钮重复 */
const sheetZoomLabel = computed(() => Math.round((sheetZoomEffective.value || 1) * 100) + '%')
const canSheetZoomIn = computed(() => sheetZoomBase.value < MAX_SHEET_ZOOM - 0.001)
const canSheetZoomOut = computed(() => sheetZoomBase.value > MIN_SHEET_ZOOM + 0.001)
function onSheetZoomChange(v) {
  sheetZoomEffective.value = Number(v) || 1
}
function sheetZoomIn() {
  sheetZoomUser.value = clampZoom(sheetZoomBase.value + ZOOM_STEP)
}
function sheetZoomOut() {
  sheetZoomUser.value = clampZoom(sheetZoomBase.value - ZOOM_STEP)
}
/** 回到「适应宽度」:清掉记住的值 */
function sheetZoomFit() {
  sheetZoomUser.value = null
}
// 换面板就换成那张纸记住的值(各面板互不影响)
watch(panelCode, (code) => { sheetZoomUser.value = loadStoredZoom(code) }, { immediate: true })
// 用户改了就记住;回到适应宽度则清除
watch(sheetZoomUser, (v) => {
  if (v === null) clearStoredZoom(panelCode.value)
  else saveStoredZoom(panelCode.value, v)
})
/** 删除组下拉动作:收起菜单后走统一入口(删除带整单确认) */
function pickDelAction(a) {
  openDelMenu.value = false
  onSideAction(a)
}
function onSideAction(a) {
  // 文书面板选择 PDF 或 Excel，打印按钮独立。
  if (isApprovalDoc.value && a === '导出') {
    exportFmtVisible.value = true
    return
  }
  // 删除确认与整单语义统一在 onButton(isApprovalDoc 分支)处理
  if (isDisabled(a)) { warnDisabled(a); return }
  onButton(a)
}

// ── 文书面板导出:格式选择(打印预览 / PDF / Excel);打印为独立按钮不经过这里 ──
const exportFmtVisible = ref(false)
/** 出厂检验报告(QC_OQC_REPORT):面板是 approval-layout 纸面,但导出 PDF/Excel **不走截图**,
 *  统一切到服务端受控表单报表(reports/qc_oqc.jrxml,与「导出报表」同一份模板)。
 *  判据只此一处:导出三件套(previewSheetPdf / exportSheetPdf / exportSheetExcel)与弹窗文案共用。 */
const OQC_REPORT_CODE = 'qc_oqc'
const isOqcSheetPanel = computed(() => String(panelCode.value) === 'QC_OQC_REPORT')
/**
 * 文书面板按各自的 Excel 输出方式说明。
 *   · 纸面版式   : 研发单据、制程检验单、首件检验单；
 *   · 控制列表版式: QC_CATALOG，按纸面列定义导全部行；
 *   · 服务端受控表单: 出厂检验报告(QC_OQC_REPORT),与「导出报表」同一份 .jrxml;
 *   · 头字段+全明细: 其余文书面板(exportSheetExcel 的通用分支)。
 */
const sheetExcelDesc = computed(() => {
  const code = String(panelCode.value)
  if (isRdPanel.value || code === 'QC_PROC_INSP' || code === 'QC_FIRST_INSP') return tt('导出当前这张纸，版式与纸面一致')
  if (code === 'QC_CATALOG' || code === 'QC_SELF_CATALOG') return tt('按纸面列定义导出全部行')
  // 出厂检验报告:面板上的纸是**连续 HTML**,PDF/Excel 都改走服务端受控表单报表(见 downloadOqcReport),
  // 与「导出报表」同一份模板 ⇒ 文案要说清楚,别让人以为导的是屏幕这张截图。
  if (code === 'QC_OQC_REPORT') return tt('服务端受控表单版式（与「导出报表」同一份模板，按 A4 分页）')
  return tt('头字段键值 + 各明细页签全字段全数据，不受纸张限制')
})
/** 「导出」弹窗里「打印预览」的说明文字:出厂检验报告打开的是服务端受控表单 PDF,不是屏幕截图 */
const sheetPdfPreviewDesc = computed(() => (isOqcSheetPanel.value
  ? tt('在浏览器新窗口打开服务端受控表单 PDF，可直接打印')
  : tt('在新窗口内打开这张纸的 PDF，可直接打印或另存为 PDF')))
/** 「导出」弹窗里「导出 PDF」的说明文字:同上,出厂检验报告不再"按纸张实际尺寸单页生成" */
const sheetPdfDesc = computed(() => (isOqcSheetPanel.value
  ? tt('服务端受控表单 PDF（与「导出报表」同一份模板，按 A4 分页）')
  : tt('按纸张实际尺寸单页生成，直接下载，无需打印机')))
/**
 * 把当前文书纸面截成 PDF(返回 blob + 文件名)—— **导出 PDF 与打印预览共用这一份实现**。
 *
 * 页面尺寸=纸张实际尺寸(不套 A4)。截图用 modern-screenshot(SVG foreignObject,
 * 无 iframe 克隆)——根治 html2canvas 的 "Unable to find element in cloned iframe"。
 * 宽表(压降/精度等 ~1300px)整张不截的关键:**离屏克隆 + 按纸宽强制布局**——
 * 根节点 max-width:100% 在窄窗下 computed width 被压缩,直接截原元素时 foreignObject
 * 里的克隆树仍按窄宽排版(画布再宽也只排半张);克隆体显式定宽+去 max-width 再截,一次到位。
 *
 * 🔴 2026-10-28 用户口径:「导出需要能将当前的规格书所有内容导出,当前只能导出当前的对应页面」——
 *   规格书/组装工艺清单这类**多页签文书**(pages 2~4 页)现在整份导出:逐页切页签各截一张,
 *   合成**一个多页 PDF**(每页仍是纸张实际尺寸)。单页文书(立项申请/DocSheet 等)路径不变。
 *   页签条(.rsp-pages)是编辑控件,截图前从克隆体里摘掉(与打印口径 body.approval-printing 一致)。
 *
 * ⚠ $el 在 dev 下可能是 fragment **注释锚点**(模板顶部的注释块、组件内的 append-to-body 弹窗
 *   都会把单根变多根,§5.5 B1)⇒ 判不出元素时按纸张根**类名**兜底;
 *   兜底名单必须把**每种纸张的根类名**都列全 —— 2026-10-17 实测漏了 `.fi-sheet`,
 *   于是首件检验单点「导出 PDF」直接报「未找到可导出的单据」。
 */
/**
 * 检验单纸张(首件检验单 `.fi-sheet` / 巡线记录表 `.lp-sheet`)整页截图的预处理 —— 2026-11-15。
 *
 * 🔴 用户报障:「这个报表的打出预览会打印出滚动条无法查看到全部内容」。
 *   这两张纸在屏上是「内层横向滚动容器(`.fi-grid-scroll` / `.lp-grid-scroll`)+ 表格 min-width」:
 *     · 侧栏「打印」走 window.print(),有 `@media print` 把表格收回纸宽 ⇒ 正常;
 *     · 「导出 PDF / 打印预览」走本文件的离屏克隆 + 截图,`@media print` **不生效** ⇒
 *         ① 根元素 scrollWidth 量不到内层溢出宽度,右侧列被直接裁掉(用户截图裁在「挤压强度」);
 *         ② 横向滚动条被一起截进 PDF(用户说的"打印出滚动条");
 *         ③ 编辑控件(改列名输入框 / 分组下拉 / 行高拖动下标 / 操作列 / 标准行 textarea 滚动条)也上纸。
 *   修法:截图前在**克隆体**上做三件事(不动线上 DOM、不改屏幕版式):
 *     a) 摘掉编辑控件、把只读文字版列头显形(与 @media print 的隐藏/显形名单同口径),
 *        并隐藏「请选择」占位词与下拉箭头(纸面不印控件提示);
 *     b) 内层滚动容器**从深到浅**撑到内容宽 + overflow:visible ⇒ 整表宽可量、滚动条消失;
 *     c) textarea/input 一律 overflow:hidden(值已写进文本节点,高度后面按内容撑开)。
 *   随后 snapSheetPage 按实测整表宽放宽克隆体;出纸方向这两类纸用 **A4 横向**(见 buildSheetPdfBlob)。
 */
/** 截图用的一次性样式(只管克隆体里的纸面,克隆体一删即无宿主;不去删它也不影响线上 DOM) */
const QC_SNAP_STYLE_ID = 'qc-sheet-snap-style'
function ensureQcSnapStyle() {
  if (document.getElementById(QC_SNAP_STYLE_ID)) return
  const st = document.createElement('style')
  st.id = QC_SNAP_STYLE_ID
  st.textContent = `
    .qc-sheet-snap input::placeholder, .qc-sheet-snap textarea::placeholder { color: transparent !important; }
    .qc-sheet-snap .el-select__placeholder.is-transparent { visibility: hidden !important; }
    .qc-sheet-snap .el-select__caret { display: none !important; }
  `
  document.head.appendChild(st)
}
function prepareQcSheetSnapshot(clone) {
  clone.classList.add('qc-sheet-snap')
  ensureQcSnapStyle()
  // a) 编辑控件不上纸
  clone.querySelectorAll('.fi-colname, .fi-colgroup, .fi-coldel, .fi-addcol, .fi-rowgrip, .col-op, .no-print')
    .forEach((n) => n.remove())
  // 列头文字版屏上是 display:none(打印媒体才显形),截图里要手动显形
  clone.querySelectorAll('.fi-colhead-text').forEach((n) => { n.style.display = 'inline' })
  // c) 文本域/输入框不要滚动条
  clone.querySelectorAll('textarea, input').forEach((n) => { n.style.overflow = 'hidden' })
  // b) 内层滚动容器撑到内容宽(从最深的一层开始,外层才量得到整表宽)
  const scrollers = [...clone.querySelectorAll('*')]
    .filter((n) => n.scrollWidth > n.clientWidth + 2)
    .filter((n) => {
      const cs = getComputedStyle(n)
      return cs.overflowX !== 'visible' || cs.overflowY !== 'visible'
    })
    .reverse()
  for (const n of scrollers) {
    n.style.overflowX = 'visible'
    n.style.overflowY = 'visible'
    n.style.width = `${n.scrollWidth}px`
  }
}
/**
 * 出货检验单功能 / 出货检验表观(`.qr-sheet`)整页截图的预处理 —— 2026-11-16「打印不全」修版。
 *
 * 用户 2026-11-16 口径:「主要是修复打印不全的问题」「组件使用原来的吧」。
 * 该纸面是**竖向受控表单(YJ-QR-154)**,但宽度是弹性的(width:100%)、内层 `.qr-grid-scroll`
 * 又带横向滚动 ⇒ 「导出 PDF / 打印预览」的截图只有左半边:右侧列根本不在图里,还带着滚动条和
 * 「暂无检验项…」「请选择」等编辑提示。打印(原生)那条路有 @media print 会把表格收回纸宽,截图拿不到。
 * 这里在**克隆体**上按 @media print 的同一口径处理(不动线上 DOM、不改纸面组件):
 *   a) 摘编辑控件(no-print)、清占位提示/下拉箭头;
 *   b) `.qr-grid-scroll` 退回可见、`.qr-grid` 按纸宽重排(min-width:0 / width:100% / table-layout:fixed)。
 * 克隆体本身宽已在 snapSheetPage 里固定为 A4 内容宽(733px),故重排后正好一页纸宽。
 */
function prepareQrSheetSnapshot(clone) {
  clone.classList.add('qc-sheet-snap')
  ensureQcSnapStyle()
  clone.querySelectorAll('.no-print').forEach((n) => n.remove())
  clone.querySelectorAll('input, textarea').forEach((n) => n.setAttribute('placeholder', ''))
  clone.querySelectorAll('.el-input__suffix, .el-input__prefix').forEach((n) => n.remove())
  clone.querySelectorAll('.qr-grid-scroll').forEach((n) => {
    n.style.overflow = 'visible'
    n.style.overflowX = 'visible'
    n.style.overflowY = 'visible'
  })
  clone.querySelectorAll('.qr-grid').forEach((n) => {
    n.style.minWidth = '0'
    n.style.width = '100%'
    n.style.tableLayout = 'fixed'
  })
  clone.querySelectorAll('textarea, input').forEach((n) => { n.style.overflow = 'hidden' })
}
/**
 * 检验委托单纸张(`.ic-sheet`)整页截图的预处理 —— 2026-11-16。
 *
 * 🔴 用户报障(两张截图):「打印的格式存在问题,字的格式会挤压」「按钮实现不应该被打印出来」。
 *   根因:「导出 → 打印预览 / 导出 PDF」走的是**离屏克隆 + 截图**(`@media print` 对截图不生效),
 *   而 `ic-sheet` 的打印态清理(隐藏「选择检验项目」按钮 / 日期控件 / 占位提示)全写在
 *   `@media print` 里 ⇒ 截图上原样带着这些编辑控件;同时克隆体被压到 A4 宽(733px)重排,
 *   纸面上的 880px 版式被挤窄 ⇒ 打出来文字挤在一起。屏幕「打印」按钮走 window.print() 那条路是对的。
 *
 * 修法(只动克隆体,不碰线上 DOM):按 papar 打印口径把控件/占位摘掉,并让日期回到「年 月 日」文字态。
 * 与 `@media print` 的隐藏名单保持同一口径(见 InspCommissionSheet.vue 的 @media print 块)。
 */
function prepareInspSheetSnapshot(clone) {
  // a) 编辑控件不上纸:选择检验项目按钮 / 明细行「×」/ 字段管理或其它 no-print 装饰
  clone.querySelectorAll('.ic-pick-btn, .ic-items-op, .no-print').forEach((n) => n.remove())
  // b) 日期控件换成纸面「年 月 日」文字(只读态本来就是文字;编辑态被 .is-edit-hide 藏起来了)
  clone.querySelectorAll('.ic-date-pick').forEach((n) => n.remove())
  clone.querySelectorAll('.ic-date-text').forEach((n) => {
    n.classList.remove('is-edit-hide')
    n.style.display = 'inline'
  })
  // c) 输入框占位提示、日历/清除图标不是纸面内容(输入值本身照常留在 value 里)
  clone.querySelectorAll('input, textarea').forEach((n) => n.setAttribute('placeholder', ''))
  clone.querySelectorAll('.el-input__suffix, .el-input__prefix').forEach((n) => n.remove())
  // d) 克隆体里输入框按纸面观感去掉控件边框阴影(屏幕态已是无边框,这里兜底)
  clone.querySelectorAll('.el-input__wrapper, .el-textarea__inner').forEach((n) => {
    n.style.boxShadow = 'none'
    n.style.background = 'transparent'
  })
}
/**
 * 检验委托单(.ic-sheet)整页截图 —— **单独走 html2canvas**(2026-11-16)。
 *
 * 为什么不用 modern-screenshot:它用 SVG `<foreignObject>` 光栅化,对中文衬线字体(纸面是宋体
 * `font-family: SimSun`)会以默认 sans 度量渲染 ⇒ 排版按宋体、出图按黑体,行宽不一致,
 * 文字换行错位、行与行叠在一起(用户报障的「字的格式会挤压」;实测 SimSun/NSimSun/serif 都重叠,
 * 仿宋/雅黑才正常,但换字体会改变受控表单的字体)。html2canvas 直接在页面上按实测文本排版绘制,
 * 字体度量与屏幕一致 ⇒ 宋体也能完整出字(实测填值/空表都正常)。
 *
 * 截图前用 {@link prepareInspSheetSnapshot} 在**克隆件**上摘掉编辑控件(按钮/日期控件/占位提示),
 * 与 `@media print` 的隐藏名单同一口径;不动线上 DOM、不改屏幕版式。
 */
async function snapInspSheetPage(el, w0) {
  const h0 = Math.max(el.scrollHeight, el.offsetHeight)
  const mod = await import('html2canvas')
  const html2canvas = mod.default || mod
  const canvas = await html2canvas(el, {
    backgroundColor: '#ffffff',
    scale: 2,
    logging: false,
    width: w0,
    height: h0,
    windowWidth: Math.max(w0, 1600),
    onclone: (doc, clonedEl) => prepareInspSheetSnapshot(clonedEl),
  })
  return { dataUrl: canvas.toDataURL('image/png'), w0, h0, rowBreaks: [], qcSheet: false }
}
/** 截一张纸:离屏克隆(定宽) → domToPng;返回 { dataUrl, w0, h0, rowBreaks, qcSheet } */
async function snapSheetPage(el, domToPng) {
  let holder = null
  try {
    // 纸宽=scrollWidth(max-width:100% 压缩 offsetWidth 时,内容横向溢出,scrollWidth 才是整张纸)
    const paperW = Math.max(el.scrollWidth, el.offsetWidth)
    // 检验委托单:中文衬线字体在 modern-screenshot 的 foreignObject 里会重叠 ⇒ 改走 html2canvas
    const isInspSheet = !!(el.matches?.('.ic-sheet') || el.querySelector?.('.ic-sheet'))
    if (isInspSheet) return await snapInspSheetPage(el, paperW)
    /**
     * A4 内容宽(px)：194mm @96dpi ≈ 733px。
     *
     * 🔴 2026-11-13 用户口径：「在导出 PDF 拉长一点，现在就缩在一半，把整个面板进行排版重新设计，
     *   拉长一点，宽度不够填写数据自动换行，适配 A4 纸」。
     *
     * 【为什么要"重排"而不是"缩小"】立项申请的纸按**固定 1242px** 设计（FIXED_SHEET_W），
     *   而 A4 竖向只有 733px 内容宽 ⇒ 只能整体缩到 0.59。缩小是全比例的：
     *     · 宽：1242 × 0.59 → 正好铺满 194mm（看起来"横向满了"）；
     *     · 高：纸张本身只有 928px 高（行高是设计写死的 min-height），
     *           928 × 0.59 ≈ 145mm，而 A4 内容高 272mm ⇒ **纵向只占一半**（用户实测 49%）。
     *   所以"缩在一半"不是缩放系数算错，而是**为了塞下过宽的纸把高度一起缩掉了**。
     *
     * 【现在的做法】导出/打印截图时，把克隆体**压到 A4 内容宽重新排版**：
     *   值区变窄 ⇒ 长文本按既有规则换行（DocSheet 的 textarea pre-wrap + break-word）⇒
     *   行高随内容撑开（模板用 min-height）⇒ 版面自然"拉长"，纵向填满 A4。
     *   只有**比 A4 宽**的纸才压；本来就窄的（组装/BOM 表等）保持原宽，行为不变。
     */
    const A4_CONTENT_PX = Math.floor((SHEET_PAGE_W - SHEET_MARGIN * 2) / SHEET_MM)
    /**
     * 只对**文书式**纸面重排；表格式纸面（`layout:'grid'`，样品两张申请单）**不压**。
     *
     * 为什么：表格式纸面的列宽是写死的 px（`<colgroup>` 的 `col w`，见 DocSheet 的 sg-table），
     * 压窄外层容器**表格不会跟着缩**（实测：1188 → 733 时表宽仍是 1189，直接横向溢出被裁）。
     * 那类纸本来就按 A4 设计过（1188/1220/1365 三档，planSheetPages 已按宽度铺满或纵向切张），
     * 硬压只会裁掉右边几列。判据用纸面自己的结构类名，不写死面板码。
     */
    const isTableStyleSheet = !!(el.querySelector && el.querySelector('.sg-table'))
    /**
     * 检验单纸张(首件检验单 .fi-sheet / 巡线记录表 .lp-sheet,2026-11-15):
     * **不压 A4 重排**,改为「按屏幕版式截全宽」—— 见函数 {@link prepareQcSheetSnapshot} 的注释。
     * 这两类是内层横向滚动容器 + 表格 min-width 的宽表:压窄只会把右列裁掉,
     * 而截图宽又量不到内层溢出内容 ⇒ 用户看到「打印预览只到挤压强度、还带着滚动条」。
     */
    const isQcSheet = !!(el.matches?.('.fi-sheet, .lp-sheet') || el.querySelector?.('.fi-sheet, .lp-sheet'))
    /**
     * 出货检验单功能 / 出货检验表观(`.qr-sheet`,2026-11-16 用户口径「主要是修复打印不全的问题」):
     * 纸面宽度是**弹性的**(width:100%),窄窗/左栏展开时只有 300 多 px;内层 `.qr-grid-scroll`
     * 又带横向滚动 ⇒ 截图只有左半边、右侧列被裁,还带着滚动条和「暂无检验项…」「请选择」提示。
     * 修法:截图克隆**固定按 A4 内容宽(733px)重排**,并摘控件/清占位(见 prepareQrSheetSnapshot)。
     */
    const isQrSheet = !!(el.matches?.('.qr-sheet') || el.querySelector?.('.qr-sheet'))
    const reflow = !isTableStyleSheet && !isQcSheet && (isQrSheet || paperW > A4_CONTENT_PX)
    const w0 = reflow ? A4_CONTENT_PX : paperW
    holder = document.createElement('div')
    holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${w0}px;background:#ffffff;`
    const clone = el.cloneNode(true)
    clone.style.width = w0 + 'px'
    clone.style.maxWidth = 'none'
    clone.style.overflow = 'visible'
    // 🔴 2026-11-13 用户报障「立项申请表的 PDF 导出有问题，应该是完整的页面才是」——
    //   导出的 PDF 里单据只占纸张左上角一块（内容约 2/3 宽，右侧大片空白）。
    //   根因：DocSheet 为「窄窗口别撑出横向滚动条」给纸面根节点写了**内联 zoom**
    //   （sheetZoom = 容器内宽 ÷ 纸宽，见 DocSheet.vue 注释），而 cloneNode 会把它一起复制。
    //   这里随后只覆盖了 width/maxWidth/overflow，zoom 留着 ⇒ 截图宽按**未缩放的纸宽**定，
    //   克隆体内部却按 zoom 排版，右边就成了空白。
    //   （浏览器实测：原元素 zoom=0.6 ⇒ 克隆体 zoom=0.6 ⇒ 内容只占截图宽 60%。）
    //   导出件要的是**完整纸面**：屏幕上的窄窗适配与纸面尺寸无关，必须清掉。
    //   ⚠ 单页面板走 window.print() 不受影响 —— 那条路按 CSS 变量 --print-zoom 另算。
    clone.style.zoom = '1'
    // 页签条是编辑控件,不进导出件(打印时由 body.approval-printing 隐藏;导出走同一口径)
    clone.querySelectorAll('.rsp-pages').forEach((n) => n.remove())
    // 行操作列(＋插入/×删除)只在编辑态存在;从"编辑中的单据"直接打印时它会连 60px 一起上纸
    // (2026-10-30 打印体检:成型配方页纸宽 781、scrollWidth 817,多出来的就是这两颗按钮)。
    clone.querySelectorAll('.rs-td-op, .rs-op-pad').forEach((n) => n.remove())
    // 标准库入口(⌄ 标准库 / ⧉ 标准库维护)是编辑控件,纸张上不许出现「标准库」字样
    // (2026-11-11 用户报「打印错误……不要显示标准库字样」)。
    // ⚠ 光靠 CSS 不够:本函数走的是**截图**,CSS 的 @media print / body.approval-printing 都不生效
    //   (只有 filter 里认的 .no-print 才生效),而 .rsp-lib-pick 身上并没有 no-print。
    clone.querySelectorAll('.rsp-lib-pick, .rs-lib-btn').forEach((n) => n.remove())
    // 出货检验单:按 A4 纸宽重排 + 摘控件/清占位(截图路径拿不到 @media print 的那套规则)
    if (isQrSheet) prepareQrSheetSnapshot(clone)
    // ⚠ textarea 的值必须**写进克隆体的文本节点**(2026-11-11 用户报「配方表打印无数据」的根因):
    //   modern-screenshot 的 copyInputValue 只 setAttribute('value', ...),而 <textarea> 在
    //   foreignObject 里显示的是**子文本节点** ⇒ 整格是 textarea 的配方表会印成一片空白
    //   (成型配方 7 列 × 10 行全是 el-input type=textarea)。原元素与克隆体同序,按同序配对写回。
    const liveArea = [...el.querySelectorAll('textarea')]
    const cloneArea = [...clone.querySelectorAll('textarea')]
    liveArea.forEach((t, i) => {
      const c = cloneArea[i]
      if (c && t.value !== undefined) c.textContent = t.value
    })
    holder.appendChild(clone)
    document.body.appendChild(holder)
    // 双 raf:等克隆体按全宽完成重排再量高(窄窗换行多,原元素高度偏大;全宽布局高度才是纸高)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    /**
     * 检验单纸张(首件/巡线,2026-11-15 用户报障「打印预览会打印出滚动条、看不到全部内容」):
     * 把内层滚动容器撑开、按实测整表宽放宽克隆体 ⇒ 右侧列不再被裁、滚动条也不会上纸。
     * ⚠ 必须在量 h0/realW 之前做,而且放宽后要重新等布局。
     */
    if (isQcSheet) {
      prepareQcSheetSnapshot(clone)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const fullW = Math.max(
        clone.scrollWidth || 0,
        Math.ceil(clone.getBoundingClientRect().width) || 0,
        w0,
      )
      if (fullW > w0) {
        clone.style.width = `${fullW}px`
        holder.style.width = `${fullW}px`
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      }
    }
    /**
     * 🔴 textarea 的**高度要按克隆体的新宽度重算**（2026-11-13 实测踩到）。
     *
     * 现象：填了 175 字的「立项背景」，屏幕 1242px 宽时 3 行就够（框高 143px），
     *   压到 733px 后需要 7 行 —— 但克隆体里 `height` 还是从原元素带过来的 143px，
     *   于是后 4 行**直接看不见**（导出的 PDF 里文字显示到"流量不低于每"就断了）。
     * 原因：Element Plus 的 autosize 是**组件在响应式里监听 input 才重算**的，
     *   克隆出来的裸 <textarea> 没人给它算高度 ⇒ 必须在这里手动按 scrollHeight 撑开。
     * 顺序：value 已经写进文本节点（上面那段），此时 scrollHeight 才是真实内容高。
     * 只增不减（Math.max）：原本更高的框（用户手动拉过）不该被压回去。
     */
    clone.querySelectorAll('textarea').forEach((c) => {
      try {
        const cs = getComputedStyle(c)
        const extra = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
          + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0)
        const need = c.scrollHeight + extra
        const cur = parseFloat(c.style.height) || parseFloat(cs.height) || 0
        if (need > cur) {
          c.style.height = need + 'px'
          c.style.overflowY = 'hidden'
          // 行容器的 min-height 也要跟着抬，否则 flex 行会压回去
          const row = c.closest('.as-row, .q-pairs, .q-section, .q-dept')
          if (row) {
            const rowCur = parseFloat(getComputedStyle(row).minHeight) || 0
            const rowNeed = row.scrollHeight
            if (rowNeed > rowCur) row.style.minHeight = rowNeed + 'px'
          }
        }
      } catch (e) { /* 量不出来就保持原样，不影响出图 */ }
    })
    // 撑高后再等一帧，让承载它的行/表按新高度完成布局
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const h0 = Math.max(clone.scrollHeight, clone.offsetHeight, el.scrollHeight)
    /**
     * 🔴 截图宽度必须取**重排后的真实内容宽**，不能用写死的 `w0`（2026-11-13 用户报障
     *   「这些 PDF 都有缺失」——规格书/产品信息表右缘被切掉一截）。
     *
     * 【根因（生产实测数据）】为了让 PDF 纵向填满 A4，上面会把克隆体压到
     *   `A4_CONTENT_PX`(733px) 重新排版。但这两张纸的**列宽是写死的 px**
     *   （`<colgroup>` 的 `col w` / 各段固定列宽），压窄容器它们**不会跟着缩**：
     *     · 规格书      纸宽 794 → 压到 733 后 `scrollWidth` 仍是 794 ⇒ 溢出 61px
     *     · 产品信息表  纸宽 781 → 压到 733 后 `scrollWidth` 仍是 781 ⇒ 溢出 48px
     *     · 立项申请    纸宽 1242 → 压到 733 后 `scrollWidth` 731 ⇒ 正常（它本来就按比例重排）
     *   而 `domToPng({ width: w0 })` 是按 `w0=733` 去裁图的 ⇒ 超出的 61/48px **被直接切掉**。
     *   （立项申请不缺，正是因为它压得下去；所以只有这两张报"缺失"。）
     *
     * 【改法】用克隆体实测的 `scrollWidth` 兜底（取与 `w0` 的较大者）：
     *   压窄重排仍然保留（纵向填满 A4 的效果不变），只是**不再把溢出部分裁掉**；
     *   多出来的宽度由 PDF 侧按 `k = min(contentW/iw, contentH/ih)` 等比缩放吸收，
     *   宁可整张略窄一点也不丢内容。本来就是 733 的页面行为完全不变（取 max 后仍是 733）。
     */
    const realW = Math.max(
      clone.scrollWidth || 0,
      clone.offsetWidth || 0,
      Math.ceil(clone.getBoundingClientRect().width) || 0,
      w0,
    )
    /**
     * 行边界（2026-11-13）：`shotsForPages` 纵向切张时要**避开行中间**，
     * 否则一张单会被切成"上半行在第 1 页、下半行在第 2 页"，读起来是断的。
     * 这里把每个可切块（.as-row / .sg-table 的 tr / 明细表 tr）的**底边**记下来，
     * 切分点就近吸附到最近的块边界。元素相对克隆体顶部的偏移 = rect.top - cloneRect.top。
     */
    let rowBreaks = []
    try {
      const baseTop = clone.getBoundingClientRect().top
      const blocks = clone.querySelectorAll('.as-row, .sg-table > tbody > tr, .rs-row, table > tbody > tr')
      rowBreaks = [...blocks]
        .map((n) => Math.round(n.getBoundingClientRect().bottom - baseTop))
        .filter((y) => y > 0 && y < h0)
      // 去重 + 升序（嵌套结构会重复报同一个底边）
      rowBreaks = [...new Set(rowBreaks)].sort((a, b) => a - b)
    } catch (e) {
      rowBreaks = []
    }
    const dataUrl = await domToPng(clone, {
      scale: 2,
      backgroundColor: '#ffffff',
      width: realW,
      height: h0,
      // 隐藏编辑态元素(字段编辑/标准库/终止横幅/拖动下标等),与打印口径一致
      filter: (node) => !(node instanceof HTMLElement && node.classList?.contains?.('no-print')),
    })
    return { dataUrl, w0: realW, h0, rowBreaks, qcSheet: isQcSheet }
  } finally {
    if (holder) holder.remove()
  }
}
/**
 * 长页切张：把一张过高的截图按「按宽度铺满」的比例切成几张，避免整份纸被缩成糊字。
 * 判据与切法全在 core/panel/sheetPrintHtml.js 的 planSheetPages（纯算术，有单测）；
 * 这里只做浏览器侧的图像切分（canvas）。
 *
 * 2026-10-30 用户口径：「规格书这一页有点窄了，可以加宽一点」「最后一页字体还乱了」——
 * 根因是这两页内容远高于一张 A4，旧逻辑硬塞进一张 ⇒ 整体缩到很窄、字挤在一起。
 * 现在按宽度铺满、纵向多切几张；正常页（差得不多）仍是一页，不改变既有面板的出纸。
 */
async function shotsForPages(shots) {
  const plan = planSheetPages(shots)
  const out = []
  let i = 0
  while (i < plan.length) {
    const first = plan[i]
    const shot = shots[first.index]
    const same = []
    while (i < plan.length && plan[i].index === first.index) { same.push(plan[i]); i += 1 }
    // 整张就是一张纸 ⇒ 原样用，不做 canvas 往返（避免质量损失）
    if (same.length === 1 && same[0].y === 0 && same[0].h === shot.h0) { out.push(shot); continue }
    const img = new Image()
    img.src = shot.dataUrl
    await img.decode()
    const scale = img.naturalWidth / shot.w0          // 截图倍率(domToPng scale:2)
    for (const p of same) {
      const sy = Math.max(0, Math.round(p.y * scale))
      const sh = Math.max(1, Math.min(Math.round(p.h * scale), img.naturalHeight - sy))
      const cv = document.createElement('canvas')
      cv.width = img.naturalWidth
      cv.height = sh
      cv.getContext('2d').drawImage(img, 0, sy, img.naturalWidth, sh, 0, 0, img.naturalWidth, sh)
      out.push({ dataUrl: cv.toDataURL('image/png'), w0: shot.w0, h0: sh / scale })
    }
  }
  return out
}
/**
 * 采集「页 × 组」的纸张截图 —— 打印与导出**共用同一份走纸逻辑**。
 * 版式只有一处实现：改一处两条路一起变，不会出现「导出的对、打印的不对」。
 * @returns {{shots: Array<{dataUrl,w0,h0}>, name: string, pageCount: number, groupCount: number}|null}
 */
async function collectSheetShots(readPage = null) {
  const comp = approvalSheetRef.value
  const el0 = comp?.$el
  const scope = readPage ? el0?.parentElement?.closest('.approval-layout') : document
  const el = el0 instanceof HTMLElement && el0.offsetWidth > 0 ? el0 : scope?.querySelector(
    '.approval-layout .record-sheet, .approval-layout .approval-sheet, .approval-layout .progress-sheet, '
    + '.approval-layout .prod-doc-sheet, .approval-layout .catalog-sheet, .approval-layout .qc-rec-sheet, .approval-layout .fi-sheet, '
    + '.approval-layout .oqc-sheet, .approval-layout .qr-sheet, .approval-layout .lp-sheet, .approval-layout .ic-sheet')
  if (!el || !(el instanceof HTMLElement)) return null
  const domToPng = readPage ? null : (await import('modern-screenshot')).domToPng
  await nextTick()
  // 多页签文书的页数由 RecordSheetPanels 暴露(单页/非记录纸组件恒为 1)
  const pageCount = Math.max(1, Number(comp?.pageCount) || 1)
  const startPage = typeof comp?.activePage === 'number' ? comp.activePage : 0
  // 分组面板(设备使用/仪器使用/加标水):每个有数据的下拉值 = 一张纸(2026-10-29 用户口径
  //「有多少个下拉切换就打印对应页面的多少张」)。组与页签是**两层**循环:一份文书有多页,
  // 每一页对每组都要各出一张 —— 故按「页 → 组」的顺序出纸,页序稳定、组序按单据里的出现顺序。
  const groups = Array.isArray(comp?.groupPages) ? comp.groupPages.slice() : []
  const startGroup = typeof comp?.getViewGroup === 'function' ? comp.getViewGroup() : ''
  const shots = []
  try {
    for (let i = 0; i < pageCount; i++) {
      if (pageCount > 1 && typeof comp?.setActivePage === 'function') {
        comp.setActivePage(i)
        await nextTick()
        // 页签切换会换网格/列宽/报告头(见 RecordSheetPanels 的 effGrid/effHead 按 activePage 解析)
        // ⇒ 必须等浏览器完成一次布局再截图,否则截到的是**上一页**的排版(2026-10-29 补)。
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      }
      const perGroup = groups.length ? groups : [null]
      for (const gv of perGroup) {
        if (gv !== null && typeof comp?.setViewGroup === 'function') {
          comp.setViewGroup(gv)
          await nextTick()
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        }
        if (readPage) {
          const title = comp.pageTitles?.[i] || (pageCount > 1 ? String(i + 1) : '')
          const name = [title, gv].filter(Boolean).join('-') || panelName.value
          shots.push(await readPage(el, name))
        } else {
          shots.push(await snapSheetPage(el, domToPng))
        }
      }
    }
  } finally {
    // 切回导出前的页签/分组,别把用户的界面停在最后一页或别的设备上
    if (groups.length && typeof comp?.setViewGroup === 'function') comp.setViewGroup(startGroup)
    if (pageCount > 1 && typeof comp?.setActivePage === 'function') comp.setActivePage(startPage)
    await nextTick()
  }
  if (!shots.length) return null
  const no = cur.value?.['单据编号'] || cur.value?.['编号'] || ''
  return {
    shots: readPage ? shots : await shotsForPages(shots),
    name: `${panelName.value}-${no || '导出'}`,
    pageCount,
    groupCount: Math.max(1, groups.length),
  }
}
async function buildSheetPdfBlob() {
  const r = await collectSheetShots()
  if (!r) return null
  const { jsPDF } = await import('jspdf')
  const shots = r.shots
  // 页面尺寸用 mm + 自算 96dpi 换算(1px=25.4/96mm):jsPDF 的 px 单位换算因子与 CSS 不一致,
  // 会标出 598×980mm 巨页、内容只占一部分(边框缩成发丝看不见)——mm 直算保证物理尺寸可预期。
  // （纸张/边距/换算三个常量与打印页 HTML 共用 core/panel/sheetPrintHtml.js，别各写一份）
  const MM = SHEET_MM
  /**
   * 纸张统一为 **A4 竖向**(210×297mm),不再按每张截图的实际尺寸出纸。
   *
   * 🔴 2026-10-29 用户口径:「组装工艺清单的 BOM 表打印出来是横向的,和组装工艺清单的竖向不一样」。
   *   实测(AP-2026-10-0003)三页纸张元素宽**完全相同**(1041px),高 260/471/468 ——
   *   几何上没有区别;真正的原因是旧实现把**内容尺寸**当页面尺寸:
   *     format: [first.w0 * MM, first.h0 * MM]  +  addPage([pw, ph], pw > ph ? 'l' : 'p')
   *   内容矮的一页(w>h)就被判成横向 ⇒ 同一份打印件里三种页面尺寸、全部 275mm 扁横条,
   *   阅读器/打印机再按各页比例自行旋转,看起来就是「一个横一个竖」。
   *
   *   固定 A4 竖向后:① 每页方向尺寸完全一致;② 与单页面板走 window.print() 的观感一致
   *   (浏览器默认也是 A4 竖向、按纸宽缩放);③ 内容**等比**缩放居中,列宽比例不变(不拉伸)。
   */
  /**
   * 检验单纸张(首件检验单 / 巡线记录表,2026-11-15):**A4 横向**出纸。
   *
   * 这两张是 10 / 12 列的宽表(屏幕版式按列宽 120px/96px 设计);竖向 A4 只有 194mm 可用宽,
   * 等比缩下来字会小到看不清。横向 A4 可用宽 281mm ⇒ 缩放后字号还保得住,一张纸也放得下。
   * 判据:本次导出的**所有**截图都来自这两类纸才切横向(多页签文书等其它面板行为不变)。
   */
  const qcWide = shots.length > 0 && shots.every((s) => !!s.qcSheet)
  const PAGE_W = qcWide ? SHEET_PAGE_H : SHEET_PAGE_W
  const PAGE_H = qcWide ? SHEET_PAGE_W : SHEET_PAGE_H
  const MARGIN = SHEET_MARGIN
  const contentW = PAGE_W - MARGIN * 2
  const contentH = PAGE_H - MARGIN * 2
  const pdf = new jsPDF({
    orientation: qcWide ? 'l' : 'p',
    unit: 'mm',
    format: [PAGE_W, PAGE_H],
    compress: true,
  })
  shots.forEach((s, i) => {
    if (i > 0) pdf.addPage([PAGE_W, PAGE_H], qcWide ? 'l' : 'p')
    // 截图原始尺寸(px) → mm
    const iw = s.w0 * MM
    const ih = s.h0 * MM
    // 等比缩放到内容区:取较小的那个比例,宽高都不越界
    const k = Math.min(contentW / iw, contentH / ih)
    const w = iw * k
    const h = ih * k
    // 水平居中、垂直顶对齐(纸张是从上往下读的,顶部留白由 MARGIN 统一)
    const x = MARGIN + (contentW - w) / 2
    pdf.addImage(s.dataUrl, 'PNG', x, MARGIN, w, h)
  })
  return { blob: pdf.output('blob'), name: `${r.name}.pdf` }
}

/* ══════════ 打印 / 打印预览：页面内打印层，**不开窗**（2026-11-04 三次修正）══════════
 *
 * 【一修】新窗口打开 PDF blob ⇒ 用户机器「下载 PDF 而不是打开」策略把预览变下载，标签停在 about:blank。
 * 【二修】改成同步开窗 + document.write(HTML) + win.print() ⇒ 绕过了 PDF 阅读器。
 * 【三修·2026-11-04 客户现场】客户把站点加进「设置 → 网站权限 → 弹出窗口和重定向 →
 *   允许发送弹出窗口」后，tap 页打印**仍然**弹「浏览器拦截了新窗口，请允许弹出窗口」
 *   ⇒ 同步开窗 + 白名单这条组合在客户环境根本走不通：广告拦截插件、企业策略
 *   (DefaultPopupsSetting)、内嵌 WebView 都能挡 `window.open`，白名单只管"站点弹窗"，管不到这些。
 *   ⇒ 干脆**不开窗**：改用全系统唯一出纸通道 `printInPage`（页面内打印层 + window.print()），
 *     与《开发与质量》M1「全系统只有一条出纸通道 = printInPage，不许再新写 window.open 打印」对齐。
 *     M1 记的正是"子窗口打印把主页面一起拖死"的三次事故，这条路径本来就该收编。
 *
 * 【分页算术】在 core/panel/sheetPrintHtml.js（纯函数 + 单测）：纸张/边距/96dpi 三个常量
 *   也在那里，导出 PDF 的 jsPDF 布局直接复用；`sheetPrintBody` 产出打印正文片段。
 */
/**
 * 打印全部页签/分组：逐页截图 → 页面内打印层 → 原生打印预览。
 * @param {string} loadingText 生成中的提示文案（走 tt()）
 */
async function openSheetPrint(loadingText) {
  const loadingMsg = ElMessage({ message: tt(loadingText), duration: 0 })
  try {
    const r = await collectSheetShots()
    if (!r) {
      ElMessage.warning(tt('未找到可导出的单据'))
      return
    }
    // printInPage 自己会等图片解码完再唤 window.print()（见 printChannel.js），这里不再重复等
    const ok = printInPage(r.name, sheetPrintBody(r.shots), {
      onDone: () => ElMessage.success(
        tt('已生成打印页（共 {n} 张），在打印对话框里直接打印即可').replace('{n}', String(r.shots.length)),
      ),
    })
    if (!ok) {
      // 连打印对话框都拉不起来（极少数内嵌 WebView）：如实说，别装作成功
      ElMessage.warning(tt('打印失败：浏览器阻止了打印对话框，请改用「导出 PDF」'))
    }
  } catch (e) {
    console.error('sheet-print failed', e)
    ElMessage.error(tt('打印失败') + ':' + (e?.message || ''))
  } finally {
    loadingMsg.close()
  }
}
// ══════════ 出厂检验报告(QC_OQC_REPORT):「导出」弹窗的 PDF/Excel 走**服务端受控表单报表** ══════════
// 面板页本身已是纸面(approval-layout + QcOqcSheet),但这张纸是**连续 HTML**:
//   · buildSheetPdfBlob 的截图路径只按「一张纸 = 一页」拼,15 行主表会被压成一页/裁掉;
//   · 而服务端模板 reports/qc_oqc.jrxml 就是按 c-95-12 受控表单做的 A4 分页版式(与「导出报表」同源),
//     logo 页眉/页脚/页码齐全 ⇒ 导出件才是受控表单该有的样子。
// 故本面板的「导出 PDF / 打印预览 / 导出 Excel」三个入口**不走截图**,统一请求 /report/export。
// (判据 OQC_REPORT_CODE / isOqcSheetPanel 定义在 sheetExcelDesc 上方,弹窗文案与导出实现共用。)
/** 报表文件名(后端 Content-Disposition 也会给,但浏览器 a[download] 用这里的更稳) */
function oqcReportName(fmt) {
  return `${panelName.value}-${curDocNo.value || '导出'}.${fmt === 'xlsx' ? 'xlsx' : 'pdf'}`
}
/** 取服务端受控表单报表字节(PDF/Excel);靠 request 的 blob 响应,失败抛给调用方提示 */
function fetchOqcReportBlob(fmt) {
  return request.get('/report/export', {
    params: {
      code: OQC_REPORT_CODE,
      panelCode: panelCode.value,
      docNo: curDocNo.value,
      format: fmt,
    },
    responseType: 'blob',
  })
}
/** 卫生安全 15 项结果列键(与 qc_oqc_head 的 15 个 `卫生_*` 列、QcOqcSheet.HYGIENE_ROWS 同源) */
const OQC_HYGIENE_KEYS = [
  '卫生_浑浊度', '卫生_臭和味', '卫生_肉眼可见物', '卫生_PH', '卫生_溶解性总固体',
  '卫生_耗氧量', '卫生_砷', '卫生_铬', '卫生_铝', '卫生_铅',
  '卫生_汞', '卫生_铁', '卫生_锰', '卫生_铜', '卫生_锌',
]
/**
 * 卫生安全 15 项结果补存(2026-11-01 用户口径「这些红框内容要能填写」)。
 *
 * <p>为什么通用「保存」不够:后端 ButtonService.labelsToCols 把**空串归一成 null 并跳过**
 * (历史口径「空值不清列」)⇒ 已填过的结果改回空白时清不掉,刷新又变回旧值。
 * 这里在通用保存成功之后,把 15 列原样(含空串)交给专用接口 `/api/oqc/hygieneResults`,
 * 由它按白名单显式写(空串→NULL)。<b>必须在 load() 之前调用</b> —— load 会把库里的值读回来。</p>
 */
async function saveOqcHygieneResults(no, head) {
  if (!no || !head) return
  const 结果 = {}
  for (const k of OQC_HYGIENE_KEYS) 结果[k] = String(head[k] ?? '')
  try {
    const body = await request.post('/oqc/hygieneResults', { 单据编号: no, 结果 })
    if (body && typeof body === 'object' && body.code != null && body.code !== 200) {
      throw new Error(body.message || '')
    }
  } catch (e) {
    // 通用保存已成功(表头/明细) —— 这里失败只提示,不回滚、不把整次保存报成失败
    ElMessage.warning(tt('卫生安全结果保存失败，请重试') + (engine.errMsg(e) ? '：' + engine.errMsg(e) : ''))
  }
}
/** 下载服务端受控表单(PDF/Excel) */
async function downloadOqcReport(fmt) {  if (!curDocNo.value) { ElMessage.warning(tt('未找到可导出的单据')); return }
  const loading = ElMessage({ message: tt(fmt === 'xlsx' ? '正在生成 Excel…' : '正在生成 PDF…'), duration: 0 })
  try {
    const blob = await fetchOqcReportBlob(fmt)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = oqcReportName(fmt)
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    ElMessage.success(tt('已导出') + ' ' + (fmt === 'xlsx' ? 'Excel' : 'PDF'))
  } catch (e) {
    console.error('oqc-report-export failed', e)
    ElMessage.error(tt('导出失败'))
  } finally {
    loading.close()
  }
}
/** 打印预览服务端受控表单:先同步开窗占位,拿到 blob 再把窗口指过去(否则会被当弹窗拦截) */
async function previewOqcReport() {
  if (!curDocNo.value) { ElMessage.warning(tt('未找到可导出的单据')); return }
  const win = window.open('', '_blank')
  const loading = ElMessage({ message: tt('正在生成打印预览…'), duration: 0 })
  try {
    const blob = await fetchOqcReportBlob('pdf')
    const url = URL.createObjectURL(blob)
    if (win) win.location.href = url
    else ElMessage.warning(tt('浏览器拦截了新窗口，请允许弹出窗口'))
    setTimeout(() => URL.revokeObjectURL(url), 120000)
  } catch (e) {
    if (win) win.close()
    console.error('oqc-report-preview failed', e)
    ElMessage.error(tt('导出失败'))
  } finally {
    loading.close()
  }
}
/** 导出 PDF:浏览器内直接生成 .pdf 下载,不弹打印对话框/无需打印机 */
async function exportSheetPdf() {
  exportFmtVisible.value = false
  // 出厂检验报告:走服务端受控表单报表(见上方注释),不截图
  if (isOqcSheetPanel.value) { await downloadOqcReport('pdf'); return }
  const loadingMsg = ElMessage({ message: tt('正在生成 PDF…'), duration: 0 })
  try {
    const r = await buildSheetPdfBlob()
    if (!r) { ElMessage.warning(tt('未找到可导出的单据')); return }
    const url = URL.createObjectURL(r.blob)
    const a = document.createElement('a')
    a.href = url
    a.download = r.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    ElMessage.success(tt('已导出') + ' PDF')
  } catch (e) {
    console.error('pdf-export failed', e)
    ElMessage.error(tt('导出失败'))
  } finally {
    loadingMsg.close()
  }
}
/**
 * 打印预览:生成**与导出 PDF 同一份**纸张 PDF,在新窗口打开 —— 浏览器 PDF 阅读器自带
 * 打印/缩放/另存为,所见即所得(用户口径「打印预览也需要实现」)。
 * ⚠ 窗口必须**同步**先开(否则 await 之后被浏览器当弹窗拦截),拿到 blob 再指向它。
 */
/**
 * 打印预览(导出菜单里的「打印预览」):与「打印」按钮**同一个窗口、同一份版面**。
 *
 * 2026-10-30 第二次修正:原先是把 PDF blob 塞进新标签页,指望浏览器自带 PDF 阅读器来预览。
 *   用户机器上浏览器把 blob PDF 当下载处理(设置/策略),于是预览变成下载、标签页停在 about:blank
 *   ⇒ 改成写 HTML 页面 + 原生打印预览(见 openSheetPrint 注释)。
 */
async function previewSheetPdf() {
  exportFmtVisible.value = false
  // 出厂检验报告:预览服务端受控表单 PDF(与「导出报表 → 打印预览」同一份)
  //   通用面板走页内打印层(2026-10-31 打印通道统一:打印页 HTML + 原生打印预览,不再把 blob PDF 交给浏览器)
  if (isOqcSheetPanel.value) { await previewOqcReport(); return }
  /**
   * 2026-11-16 用户口径:「主要是修复打印不全的问题」「组件使用原来的吧」。
   * ≥ 单页纸面(首件检验单 / 出货检验单功能 / 出货检验表观 / 巡线检验 / 检验委托单):
   * 打印预览**不再走「截图 → A4 纸」的位图通道**(那条路会把宽表裁掉/整体缩小/带上编辑控件),
   * 直接复用侧栏「打印」的**原生打印通道**——用的就是组件原样渲染 + 各自 @media print 规则,
   * 纸面方向由 printApprovalSheet 按纸种注入(首件/巡线横版、出货/委托单竖版)。
   * 多页签文书/分组面板仍走截图打印层(它们必须逐页/逐组出纸)。
   */
  const sheetEl = approvalSheetRef.value?.$el
  const paperEl = sheetEl instanceof HTMLElement && sheetEl.offsetWidth > 0
    ? sheetEl
    : document.querySelector('.approval-layout .ic-sheet, .approval-layout .fi-sheet, .approval-layout .lp-sheet, .approval-layout .qr-sheet')
  if (paperEl && (paperEl.matches?.('.ic-sheet, .fi-sheet, .lp-sheet, .qr-sheet')
    || paperEl.querySelector?.('.ic-sheet, .fi-sheet, .lp-sheet, .qr-sheet'))) {
    await printApprovalSheet()
    return
  }
  await openSheetPrint('正在生成打印预览…')
}
/** 多页导出期间会切换纸面，避免重复点击造成两次翻页交叉。 */
const paperExcelBusy = ref(false)
async function exportSheetExcel() {
  exportFmtVisible.value = false
  if (SAMPLE_PANELS.has(panelCode.value)) {
    const head = cur.value
    const config = docSheetConfig.value
    const name = panelName.value
    if (!head || !Object.keys(head).length) return ElMessage.warning(tt('请先选择一张单据'))
    try {
      const { downloadSample } = await import('./sampleExcel')
      downloadSample(config, head, name, tt)
      ElMessage.success(tt('已导出') + ' Excel')
    } catch (e) {
      console.error('sample-excel-export failed', e)
      ElMessage.error(tt('导出失败'))
    }
    return
  }
  // 仅文书侧栏走纸面，汇总查询各自的列表导出保持原样。
  if (isRdPanel.value && isApprovalDoc.value) {
    if (paperExcelBusy.value) return
    paperExcelBusy.value = true
    const sheet = approvalSheetRef.value
    const head = cur.value
    const progress = ElMessage({ message: tt('正在生成 Excel…'), duration: 0 })
    try {
      const { exportPaperExcel } = await import('./paperExcel')
      await exportPaperExcel(collectSheetShots, () => sheet === approvalSheetRef.value && head === cur.value)
      ElMessage.success(tt('已导出') + ' Excel')
    } catch (e) {
      console.error('paper-excel-export failed', e)
      ElMessage.error(tt('导出失败'))
    } finally {
      progress.close()
      paperExcelBusy.value = false
    }
    return
  }
  // 出厂检验报告:Excel 也走服务端受控表单报表(.jrxml 的 XLSX 输出与 PDF 同一份版式),
  // 避免落在下面的「头字段键值 + 17 列明细」通用导出上(那正是本次被替换掉的数据页口径)。
  if (isOqcSheetPanel.value) { await downloadOqcReport('xlsx'); return }
  // 品质管理的检验目录、制程检验单、首件检验单沿用各自的导出。
  const catalogExporter = {
    QC_CATALOG: 'exportCatalogExcel',
    QC_SELF_CATALOG: 'exportCatalogExcel',
    QC_PROC_INSP: 'exportProcInspExcel',
    QC_ASM_INSP: 'exportProcInspExcel',
    QC_FIRST_INSP: 'exportFirstInspExcel',
  }[panelCode.value]
  if (catalogExporter) {
    const sheet = approvalSheetRef.value
    if (sheet && typeof sheet[catalogExporter] === 'function') {
      try {
        // await：配方表导出要动态 import('xlsx')，是异步的（同步导出器 await 也无副作用）
        // 返回 false = 本面板其实没有配方表（如 RD_MOLD_PROC 的老变体）⇒ 落到下面的通用导出
        const done = await sheet[catalogExporter]()
        if (done !== false) {
          ElMessage.success(tt('已导出') + ' Excel')
          return
        }
      } catch (e) {
        console.error('sheet-excel-export failed', e)
        ElMessage.error(tt('导出失败'))
        return
      }
    }
  }
  try {
    const XLSX = await import('xlsx')
    const head = cur.value || {}
    const no = head['单据编号'] || head['编号'] || ''
    const name = String(panelName.value || panelCode.value)
    const aoa = [
      [`${name}${no ? '　' + no : ''}`],
      [`惠州市银嘉环保科技有限公司　　单据编号：${no || ''}　　单据状态：${tt(String(head['单据状态'] || ''))}`],
      [],
    ]
    // 头字段键值(显示名=别名优先)
    const sysKeys = new Set(['编号', '单据状态', 'saved', 'detail', '审核人', '审核时间', '审批状态', '审批版本', '提交人', '提交时间'])
    for (const f of headerFields.value || []) {
      const k = headerFieldKey(f)
      if (sysKeys.has(k)) continue
      aoa.push([headerFieldLabel(f) || k, String(head[k] ?? '')])
    }
    aoa.push([])
    // 各明细页签(全字段全数据;隐藏列略)
    const tabs = cfgCache.value?.detail?.tabs || []
    for (const t of tabs) {
      const rows = (head?.detail?.[t.key]) || []
      if (!Array.isArray(rows) || !rows.length) continue
      const cols = (t.fields || []).filter((f) => !f.hidden && (f.dataName || f.code))
      aoa.push([`${t.label || t.key}（${rows.length} ${tt('行')}）`])
      const panel = panelCode.value
      const meta = cfgCache.value?.metadata
      aoa.push(EXT_COL_ADMIN_PANELS.has(panel)
        ? recordExportHeaders(panel, recordSheetConfigs[panel]?.dataTables, cols, meta, tt)
        : cols.map((f) => f.displayName || f.dataName || f.code))
      for (const r of rows) aoa.push(cols.map((f) => {
        const key = f.dataName || f.code
        const value = String(r[key] ?? '')
        return panel === 'RD_MINERAL' && key === '指标' ? groupTitle(meta, value, tt) : value
      }))
      aoa.push([])
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!cols'] = [{ wch: 24 }, { wch: 36 }, { wch: 18 }, { wch: 18 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, (name || '单据').slice(0, 28))
    XLSX.writeFile(wb, `${name}-${no || '导出'}.xlsx`)
    ElMessage.success(tt('已导出') + ' Excel')
  } catch (e) {
    ElMessage.error(tt('导出失败'))
  }
}
/**
 * 打印当前文书。
 *
 * 两条路径,**判据只此一处**:
 *   ① 多页签(pages ≥ 2)**或**分组面板有多个下拉值 ⇒ 先按「页 × 组」逐张截图拼成一份多页 PDF,
 *      在新窗口打开让用户直接打印;
 *   ② 单页面板 ⇒ 老路径:加打印样式后 window.print()。
 *
 * 【为什么多页签不能走 window.print()】浏览器 window.print() 只认**当前 DOM**,而纸张内容是按
 *   `pageOf(x) === activePage` 用 v-show 显隐的 ⇒ 纸面只出当前页签那一张,其余页签的内容
 *   虽然在 DOM 里但 display:none,打印预览里看不到。2026-10-29 用户口径:
 *   「研发管理有 tap 页的面板…只能是一个 tap 页打印完再切 tap 页,看看有没有什么办法可以
 *    全部 tap 页打印出来」。
 *   buildSheetPdfBlob 本来就是逐页切页签各截一张再拼多页 PDF(2026-10-28 为「导出 PDF 要
 *   全部内容」实现,2026-10-29 扩到分组),打印复用它 ⇒ 版式与导出**零差异**。
 *
 * 分组面板(设备使用/仪器使用/加标水)口径不变:「有多少个下拉切换就打印对应页面的多少张」。
 */
async function printApprovalSheet() {
  const comp = approvalSheetRef.value
  const groups = Array.isArray(comp?.groupPages) ? comp.groupPages : []
  const pageCount = Math.max(1, Number(comp?.pageCount) || 1)
  // 多页签 或 多组 ⇒ 当前 DOM 只看得见一个页签/一组,必须逐页截图再排成多张纸
  if (pageCount > 1 || groups.length > 1) {
    // 走 openSheetPrint:同步开窗 → 逐页截图 → 写 HTML → 原生打印预览。
    // 两次踩坑记录见 openSheetPrint 上方注释（① await 后开窗被当弹窗；② blob PDF 被浏览器当下载）。
    await openSheetPrint('正在生成打印件…')
    return
  }
  if (!approvalSheetRef.value) return
  // 打印样式(approval-printing):只打印文书纸张,隐藏侧栏/其它页面元素
  document.body.classList.add('approval-printing')
  /**
   * 按纸宽**等比缩放**后再打印 —— 2026-10-29 用户口径「给原生打印也加等比缩放」。
   *
   * 为什么必须算:那张纸的内层表格宽度是**行内 px**(secW(sec) = 网格列宽之和),
   *   而 A4 竖向在 8mm 边距下只能容 ≈733px。旧样式写死 `zoom:0.92`,宽表面板照样溢出:
   *   实测纸宽 1510px 的面板 ×0.92 后仍 1389px,**右侧 656px 被切掉**;
   *   最宽的测试申请单 1708px 溢出 838px(半个表消失)。
   *
   * 算法:zoom = 纸宽 ÷ A4 内容宽,上限 1(窄表不放大),下限 0.32(约 5px 字,再小就没意义)。
   *   结果写到 <html> 的 CSS 变量上,样式侧用 var(--print-zoom) 取值 ⇒ 一处算、一处用。
   */
  let A4_CONTENT_PX = Math.round((210 - 16) / 25.4 * 96)   // 194mm @96dpi ≈ 733px
  // 表格式纸面（2026-11-06 样品申请单）：两张纸 1188 / 1220px，竖向 A4 只能装 733px ⇒ 缩到 0.5，
  // 字小到看不清。改走**横向 A4**（297-16=281mm ≈ 1062px），zoom ≈ 0.73~0.89，字号才保得住。
  // @page 不认类选择器 ⇒ 只能动态注入一条规则；收尾时按 id 移除（与 prepareDocPrint 同款做法）。
  let sgPageStyle = null
  const paperEl = document.querySelector(
    '.approval-layout .record-sheet, .approval-layout .approval-sheet, .approval-layout .progress-sheet, '
    + '.approval-layout .catalog-sheet, .approval-layout .qc-rec-sheet, .approval-layout .fi-sheet, '
    + '.approval-layout .oqc-sheet, .approval-layout .qr-sheet, .approval-layout .lp-sheet, .approval-layout .ic-sheet, .record-sheet')
  if (paperEl && paperEl.querySelector('.sg-table')) {
    A4_CONTENT_PX = Math.round((297 - 16) / 25.4 * 96)    // 281mm @96dpi ≈ 1062px
    sgPageStyle = document.createElement('style')
    sgPageStyle.id = 'sg-print-page'
    sgPageStyle.textContent = '@page { size: A4 landscape; margin: 8mm; }'
    document.head.appendChild(sgPageStyle)
  } else if (paperEl && (paperEl.classList.contains('fi-sheet') || paperEl.classList.contains('lp-sheet'))) {
    // 首件检验单 / 巡线记录表(2026-11-16「打印不全」修版):这两张是**A4 横版**宽表纸样。
    // 全局 @page 恰好是 landscape(见 QcLinePatrolSheet),但那条规则靠 CSS 顺序,换构建顺序就翻车;
    // 这里显式注入,保证「打印 / 打印预览」两处方向一致、宽表不被竖版裁掉。
    // ⚠ 不要顺手改上面的 A4_CONTENT_PX(2026-11-16 审查确认):这两张纸在 @media print 里是
    //   `width:100% + 表格 min-width:0` 自适应纸宽,**不读 --print-zoom**(该变量只被 .rsp-sheet
    //   与 record-sheet 消费),这里算出的 zoom 对它们不生效 —— 改常量是空转,别被"纸型"骗了。
    sgPageStyle = document.createElement('style')
    sgPageStyle.id = 'qc-wide-print-page'
    sgPageStyle.textContent = '@page { size: A4 landscape; margin: 8mm; }'
    document.head.appendChild(sgPageStyle)
  } else if (paperEl && paperEl.classList.contains('qr-sheet')) {
    // 出货检验单功能 / 出货检验表观(2026-11-16「打印不全」修版):竖版受控表单(YJ-QR-154)。
    // 之前自己没有注入 @page,被 QcLinePatrolSheet 的全局 landscape 规则带走 ⇒ 竖版表被铺到横版纸上。
    sgPageStyle = document.createElement('style')
    sgPageStyle.id = 'qr-print-page'
    sgPageStyle.textContent = '@page { size: A4 portrait; margin: 8mm; }'
    document.head.appendChild(sgPageStyle)
  } else if (paperEl && paperEl.classList.contains('ic-sheet')) {
    // 检验委托单(INSP_COMMISSION,2026-11-15):委托检验合同是**A4 竖版**单页纸(照 .doc 原件)。
    // 必须动态注入 @page —— QcLinePatrolSheet 在全局声明了 `@page { size: A4 landscape }`,
    // @page 又不认类选择器、无法按面板条件化;不注入就会被铺到横版纸上(实测裁半张 + 空白第 2 页)。
    // 注入的 style 在组件样式之后 ⇒ 覆盖全局 landscape;afterprint 时连同 body 样式一起移除,
    // 不影响之后再打别的纸(与上面 sg-table 分支同一套收尾)。
    sgPageStyle = document.createElement('style')
    sgPageStyle.id = 'ic-print-page'
    sgPageStyle.textContent = '@page { size: A4 portrait; margin: 8mm; }'
    document.head.appendChild(sgPageStyle)
  } else if (paperEl && paperEl.classList.contains('approval-sheet')
    && paperEl.querySelector('.q-pairs, .q-vrows')) {
    // 质量单据 8 张 + 来料/自制不合格品处理单(DocSheet,2026-12-07):
    // 同样是 A4 竖版纸。之前没注入 @page,被 QcLinePatrolSheet 的全局 landscape 带走 ⇒
    // 可打印高只有 733px,签名行/最后一节被挤到第 2 页(试产申请单、异常分析、来料处理单实测)。
    // 注入竖版后 1062px 高,0.74/0.78 的缩放才真正按"一页 A4"生效。
    sgPageStyle = document.createElement('style')
    sgPageStyle.id = 'qc-doc-sheet-print-page'
    sgPageStyle.textContent = '@page { size: A4 portrait; margin: 8mm; }'
    document.head.appendChild(sgPageStyle)
  }
  const paperW = paperEl ? Math.max(paperEl.scrollWidth, paperEl.offsetWidth) : 0
  const printZoom = paperW > 0
    ? Math.max(0.32, Math.min(1, A4_CONTENT_PX / paperW))
    : 1
  document.documentElement.style.setProperty('--print-zoom', String(printZoom))
  /**
   * 打印标题 = 「面板名-单号」—— 2026-11-16 用户报障「原来打印的带有单号,现在打印的不带」。
   *
   * 原先「打印预览」走 openSheetPrint → printInPage(title) 会把 document.title 设成
   * 「面板名-单号」(即导出文件名);浏览器「另存为 PDF」的默认文件名、以及打印页眉页脚都用它。
   * 2026-11-16 改为复用原生打印通道后没人设标题 ⇒ 另存出来的 PDF 只剩页面标题、单号丢了。
   * 这里在打印期间设同样的标题,afterprint 恢复标签页原标题(与 printInPage 同一口径)。
   */
  const docNo = curDocNo.value.trim()   // 取数口径唯一真源见 4800 行 curDocNo(不要另写一份)
  const prevTitle = document.title
  document.title = `${panelName.value || panelCode.value}${docNo ? '-' + docNo : ''}`
  const restore = () => {
    document.body.classList.remove('approval-printing')
    document.documentElement.style.removeProperty('--print-zoom')
    document.title = prevTitle
    if (sgPageStyle) { sgPageStyle.remove(); sgPageStyle = null }
    window.removeEventListener('afterprint', restore)
  }
  window.addEventListener('afterprint', restore)
  // 等样式生效后调打印预览(用户可另存为 PDF 或打印)
  setTimeout(() => window.print(), 150)
}

// ══════════ 单据打印版式(2026-09-15):宽明细表 A4 纸面优化 ══════════
// 标准单据面板打印不再直出屏幕 DOM(el-table 固定列宽,字段一多打印必然横向截断),
// 改走 .doc-print 纯表格打印层:数据与 A 区同源(同 tab/同过滤排序),仅版式为打印优化。
const docPrintEnabled = computed(() => {
  if (isApprovalDoc.value || reportMode.value) return false
  return (cfgCache.value?.detail?.tabs || []).length > 0
})
const docPrintBlock = computed(() => blocks.value.find((b) => b.isMain) || blocks.value[0] || null)
const docPrintHead = computed(() => (headerEditFields.value || []).filter((f) => !f.hidden))
const docPrintRows = computed(() => {
  const b = docPrintBlock.value
  if (!b) return []
  return blockRows(b).filter((r) => !r._placeholder)
})
// 宽表列合并对(两列同时存在才合并;如 来料检验单 物料名称/型号、合格数量/不合格数量)// ⚠ 按**字段标签**匹配,而「不良数量」2026-09-20 起叫「不合格数量」且该标签全库无面板注册 ⇒ 旧写法永不生效
const DOC_PRINT_MERGE_PAIRS = [['物料名称', '型号'], ['合格数量', '不合格数量']]
/** 列宽基准(按中文列名关键词,与界面语言无关);打印前归一化为百分比 */
function dpBaseW(prop) {
  if (/序号/.test(prop)) return 4
  if (/描述|备注/.test(prop)) return 12
  if (/编码|代码|单号/.test(prop)) return 8
  if (/名称/.test(prop)) return 10
  if (/型号|规格/.test(prop)) return 7
  if (/日期/.test(prop)) return 7
  if (/金额|税额|总额/.test(prop)) return 6
  if (/数量|箱数|合格|不良/.test(prop)) return 5.5
  if (/单价|折扣|税率/.test(prop)) return 5
  return 6
}
const docPrintCols = computed(() => {
  const b = docPrintBlock.value
  if (!b) return []
  const cols = blockCols(b)
  const props = cols.map((c) => c.prop)
  const consumed = new Set()
  const out = [{ title: tt('序号'), base: 4, text: (_r, i) => String(i + 1) }]
  for (const c of cols) {
    if (consumed.has(c.prop)) continue
    const pair = DOC_PRINT_MERGE_PAIRS.find(([x, y]) => x === c.prop && props.includes(y))
    if (pair) {
      const cy = cols.find((z) => z.prop === pair[1])
      consumed.add(pair[1])
      out.push({
        title: c.label + ' / ' + cy.label,
        base: dpBaseW(c.prop) + dpBaseW(cy.prop),
        text: (r) => [r[c.prop], r[cy.prop]]
          .map((v) => (v ?? '') === '' ? '' : String(v))
          .filter((s) => s !== '')
          .join(' / '),
      })
      continue
    }
    out.push({ title: c.label, base: dpBaseW(c.prop), text: (r) => formatFieldValue(c.field, r[c.prop], r) })
  }
  const total = out.reduce((s, c) => s + c.base, 0) || 1
  for (const c of out) c.pct = Math.round((c.base / total) * 1000) / 10
  return out
})
/**
 * 打印层**按需渲染**(2026-10-16 性能专项,用户口径「商品这个页面打开也会卡一下」)。
 *
 * 病根:`.doc-print` 是"屏幕恒隐藏、打印时才显示"的 A4 版式层,但它**一直**在 DOM 里。
 * 商品档案(INV)是存档面板,`blockRows` = 全部 3,917 行 ⇒ 一打开就白建
 * 3,942 行 × 59 列 ≈ **23.1 万个 DOM 节点**(实测主线程长任务 667 ms / 最长 485 ms,
 * 打开到出数据 2.4 s;而 el-table 自己只渲染 25 行)。打印时那 23 万个节点才有用。
 *
 * 改法:**按行数分流**——
 *   · 行数 ≤ {@link DOC_PRINT_EAGER_MAX}(普通单据面板,几行到几十行):照旧常驻渲染,
 *     Ctrl+P / 浏览器菜单打印 / 按钮打印**三条路径的行为一个字节都不变**;
 *   · 行数超过阈值(档案面板,动辄几千行):默认不渲染,由打印入口先 `await` 渲染好再打印
 *     (见 ensureDocPrintLayer + 打印按钮 + Ctrl+P 拦截),打印输出的行/列**逐字一致**。
 */
const DOC_PRINT_EAGER_MAX = 300
const docPrintReady = ref(false)
const docPrintLazy = computed(() => docPrintRows.value.length > DOC_PRINT_EAGER_MAX)
const docPrintRendered = computed(() => docPrintEnabled.value && (!docPrintLazy.value || docPrintReady.value))
/** 打印前确保打印层已在 DOM 里(懒渲染面板);等了 nextTick 才算真的挂上 */
async function ensureDocPrintLayer() {
  if (!docPrintEnabled.value || docPrintRendered.value) return
  docPrintReady.value = true
  await nextTick()
}
/** 打印前置:挂 body 样式 + 注入 @page 规则(列数≥8 横向,否则纵向;@page 不响应类选择器,只能动态注入) */
function prepareDocPrint() {
  document.body.classList.add('doc-printing')
  const wide = docPrintCols.value.length >= 8
  let st = document.getElementById('doc-print-page')
  if (!st) {
    st = document.createElement('style')
    st.id = 'doc-print-page'
    document.head.appendChild(st)
  }
  st.textContent = wide
    ? '@page { size: A4 landscape; margin: 9mm 8mm; }'
    : '@page { size: A4 portrait; margin: 12mm 10mm; }'
}
/** 打印收尾:卸掉 body 样式,并把懒渲染的打印层收回去(避免它一直挂在 DOM 里占内存) */
function onAfterPrintDoc() {
  document.body.classList.remove('doc-printing')
  if (docPrintLazy.value) docPrintReady.value = false
  // 2026-10-20:@page(纸向/页边距)只对**本次**打印有效,打完即摘。
  //   原实现让这条 A4 @page 常驻 <head>;之后再打 75×100mm 的标识卡/二维码标签
  //   (页面内打印层,见 @core/panel/printChannel)时,两条 @page 同时存在,
  //   一旦层叠顺序变化(或浏览器取第一条)标签就会按 A4 出纸、一张纸只印半张卡。
  //   Ctrl+P / 浏览器菜单打印都会在 beforeprint 里重新注入(onBeforePrintDoc),故摘掉不影响单据打印。
  document.getElementById('doc-print-page')?.remove()
}
/**
 * Ctrl/Cmd+P 拦截:懒渲染面板要先把打印层挂上再交回给浏览器。
 * 打印层已就绪(普通单据面板)时不拦截 —— 原样走浏览器原生 Ctrl+P → beforeprint 里 prepareDocPrint。
 */
function onDocPrintKey(e) {
  if (!(e.ctrlKey || e.metaKey) || String(e.key || '').toLowerCase() !== 'p') return
  if (!docPrintLazy.value || docPrintReady.value) return
  e.preventDefault()
  ensureDocPrintLayer().then(() => { prepareDocPrint(); window.print() })
}
function onBeforePrintDoc() {
  // Ctrl+P 直打印也要走打印版式(beforeprint 在快照前同步触发);
  // 懒渲染面板若走到这里(例如浏览器菜单打印),尽力把层挂上 —— 挂不上时打印的是屏幕版式,
  // 不丢数据、只是版式退化,且下面的 keydown 拦截已覆盖常规 Ctrl+P 路径。
  if (docPrintEnabled.value && docPrintLazy.value && !docPrintReady.value) docPrintReady.value = true
  if (docPrintEnabled.value) prepareDocPrint()
}

// ══════════ 对外正式报表(后端 JasperReports 模板;IT 做版式,业务只选单据/格式) ══════════
// 与上面的「导出」不是一回事:上面是浏览器内基于当前屏幕纸张生成(所见即所得),
// 这里是后端按 IT 维护的 .jrxml 重新排版(A4 + 公司抬头 + 页眉页脚 + 页码),用于对外正式文件。
const reportTemplates = ref([])
const reportVisible = ref(false)

/** 该面板有没有服务端报表模板(模板表 reports/report-templates.properties 决定)——有才显示入口 */
async function loadReportTemplates() {
  try {
    const res = await request.get('/report/templates', { params: { panelCode: panelCode.value } })
    reportTemplates.value = Array.isArray(res?.data) ? res.data : []
  } catch (e) {
    reportTemplates.value = [] // 报表是增量能力,取不到就当没有,不影响面板本身
  }
}

// ══════════ 模板选择 + 报表模板管理(仅管理员;ADR-0002) ══════════
const selectedReportCode = ref('')
watch(reportTemplates, (list) => {
  if (!list?.length) { selectedReportCode.value = ''; return }
  if (!list.some((t) => t.code === selectedReportCode.value)) selectedReportCode.value = list[0].code
}, { immediate: true })

const manageVisible = ref(false)
const manageList = ref([])
const uploadFormVisible = ref(false)
const uploading = ref(false)
const uploadForm = ref({ templateCode: '', name: '', panelCode: '', remark: '' })
const rptFileRef = ref(null)

function startTemplateUpload() {
  uploadForm.value = { templateCode: '', name: '', panelCode: panelCode.value, remark: '' }
  if (rptFileRef.value) rptFileRef.value.value = ''
  uploadFormVisible.value = true
}

function openManage() {
  manageVisible.value = true
  loadManageList()
}
async function loadManageList() {
  try {
    const res = await request.get('/report/templates', { params: { all: true } })
    manageList.value = Array.isArray(res?.data) ? res.data : []
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('加载模板列表失败'))
  }
}
function onRptFile(e) {
  const file = e.target.files && e.target.files[0]
  if (!file) return
  const base = file.name.replace(/\.(jrxml|xml)$/i, '')
  uploadForm.value.templateCode = base.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+|_+$/g, '')
  uploadForm.value.name = base
}
async function submitUpload() {
  const f = uploadForm.value
  const file = rptFileRef.value?.files?.[0]
  if (!file) return ElMessage.warning(tt('请先选择 .jrxml 模板文件'))
  if (!f.templateCode || !f.name || !f.panelCode) return ElMessage.warning(tt('编码/名称/绑定面板不能为空'))
  uploading.value = true
  try {
    await request.post('/report/templates', { ...f, jrxml: await file.text() })
    ElMessage.success(tt('模板已上传并启用'))
    uploadFormVisible.value = false
    uploadForm.value = { templateCode: '', name: '', panelCode: panelCode.value, remark: '' }
    await loadManageList()
    await loadReportTemplates()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('上传失败'))
  } finally {
    uploading.value = false
  }
}
async function toggleTpl(row) {
  try {
    await request.put(`/report/templates/${row.id}/enabled`, null, { params: { enabled: row.enabled ? 'N' : 'Y' } })
    await loadManageList()
    await loadReportTemplates()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('操作失败'))
  }
}
async function removeTpl(row) {
  try {
    await ElMessageBox.confirm(tt('确认删除模板「{name}」？删除后不可恢复。').replace('{name}', row.name), tt('删除确认'), { type: 'warning' })
  } catch { return }
  try {
    await request.delete(`/report/templates/${row.id}`)
    ElMessage.success(tt('已删除'))
    await loadManageList()
    await loadReportTemplates()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('删除失败'))
  }
}
function previewTpl(row) {
  const no = curDocNo.value
  if (!no) return ElMessage.warning(tt('请先在列表勾选一张单据（预览用其数据渲染）'))
  request.get('/report/export', {
    params: { code: row.code, panelCode: row.panelCode, docNo: no, format: 'pdf', disposition: 'inline' },
    responseType: 'blob',
  }).then((blob) => {
    const url = URL.createObjectURL(blob)
    window.open(url, '_blank')
  }).catch((e) => ElMessage.error(engine.errMsg(e) || tt('预览失败')))
}

// ⚠ 2026-11-01 第三轮已删除 printOqcReport():出厂检验报告改成 approval-layout 纸面后,
//   工具栏整条不再渲染(上面 if (action === '打印'||'预览') 的 QC_OQC_REPORT 分支随之删除),
//   侧栏「打印」统一走 printApprovalSheet(浏览器打印 QcOqcSheet 这张纸),
//   「导出」弹窗的 PDF/Excel 走服务端受控表单报表(downloadOqcReport)。
//   原函数留着只会是"看着像入口、实际没人调"的死代码(且它打的是服务端旧版式,与屏幕纸面对不上)。

/** 取报表字节(Blob);失败由调用方提示 */
function fetchReportBlob(fmt) {
  return request.get('/report/export', {
    params: {
      code: selectedReportCode.value || reportTemplates.value[0]?.code,
      panelCode: panelCode.value,
      docNo: curDocNo.value,
      format: fmt,
    },
    responseType: 'blob',
  })
}

/** 下载报表:PDF / Excel(.xlsx),文件名由后端 Content-Disposition 给,这里按同口径命名。
 *
 *  🔴 2026-10-21:检验单类(QC_PROC_INSP / QC_FIRST_INSP)的 **PDF 也走纸张**
 *    —— 不然同一个弹窗里「打印预览」是纸张、「导出 PDF」是旧的 .jrxml,
 *    用户拿到两个版式(用户报障的原话就是"打印处的格式应该和当前单据对应")。
 *    Excel 不动:它本来就是"报表数据行 + 页眉信息",和纸张版式不是一件事。 */
async function downloadReport(fmt) {
  const no = curDocNo.value
  if (!no) return ElMessage.warning(tt('未找到可导出的单据'))
  reportVisible.value = false
  if (fmt === 'pdf' && sheetPreviewUsesPaper.value) {
    const loading = ElMessage({ message: tt('正在生成 PDF…'), duration: 0 })
    try {
      const r = await buildSheetPdfBlob()
      if (!r) { ElMessage.warning(tt('未找到可导出的单据')); return }
      const url = URL.createObjectURL(r.blob)
      const a = document.createElement('a')
      a.href = url
      a.download = r.name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      ElMessage.success(tt('已导出') + ' PDF')
    } catch (e) {
      console.error('sheet-pdf-export failed', e)
      ElMessage.error(tt('导出失败'))
    } finally {
      loading.close()
    }
    return
  }
  const loading = ElMessage({ message: tt('正在生成报表…'), duration: 0 })
  try {
    const blob = await fetchReportBlob(fmt)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${reportTemplates.value.find((t) => t.code === selectedReportCode.value)?.name || '报表'}-${no}.${fmt === 'xlsx' ? 'xlsx' : 'pdf'}`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    ElMessage.success(tt('已导出') + ' ' + (fmt === 'xlsx' ? 'Excel' : 'PDF'))
  } catch (e) {
    ElMessage.error(tt('报表生成失败'))
  } finally {
    loading.close()
  }
}

/**
 * 报工记录「导出报表 → 导出 Excel」(2026-11-24 用户口径;2026-11-20 加表格样式)。
 *
 * <p>用户口径 2026-11-24:「报工记录需要可以选择出所选行导出 Excel,就是当前的导出报表需要实现,
 * 但是需要增加勾选行。」⇒ 平表没有 .jrxml 模板,导出走前端 xlsx:</p>
 * <ul>
 *   <li>列 = **当前列设置后的可见列**(reportColumnTree 的叶子,与屏幕表头同源);</li>
 *   <li>行 = 当前排序/筛选后的 reportList(勾选行模式只取勾中的行,且必须仍在本页结果里);</li>
 *   <li>勾 0 行走「全部当前结果」入口;勾选行入口勾 0 行时给提示,不静默导全部。</li>
 * </ul>
 * <p>2026-11-20 用户口径:「表头列需要做出区分,不同行之间应该存在斑马条做出区分,当前单文字按
 * 表格排列过于简陋,或许是框线没有整体的表格框线的原因。」⇒ 改用 `xlsx-js-style` 写带样式的
 * xlsx:标题/抬头合并居中、深蓝表头白字加粗、整表细框线、数据行隔行浅蓝斑马纹、数字右对齐 +
 * 千分位、列宽按内容自适应、表头行冻结/筛选。文字仍与屏幕列设置/查询结果一致。</p>
 *
 * @param {boolean} onlyChecked true=只导勾选行;false=导出当前查询结果全部行
 */
async function exportReportExcel(onlyChecked) {
  if (workExporting.value) return
  workExporting.value = true
  try {
    const source = onlyChecked ? reportCheckedRows.value : await workRows.exportRows(reportCols)
    if (!source) return
    const rows = source.filter((r) => r && !r._placeholder)
    if (!rows.length) {
      ElMessage.warning(onlyChecked ? tt('请先勾选要导出的行') : tt('没有可导出的数据'))
      return
    }
    const leaves = []
    for (const c of reportColumnTree.value || []) {
      if (Array.isArray(c.children)) leaves.push(...c.children)
      else leaves.push(c)
    }
    if (!leaves.length) { ElMessage.warning(tt('没有可导出的列')); return }
    // 🔴 必须用 xlsx-js-style(SheetJS 社区版忽略 cell.s 样式):表头/斑马纹/框线靠它才写进文件
    const mod = await import('xlsx-js-style')
    const XLSX = mod.default || mod
    // 列宽:中文按 2 字宽估算,取「表头 / 全部数据」最大宽度,夹在 10~44
    const wideLen = (v) => [...String(v ?? '')].reduce((n, ch) => n + (/[\u4e00-\u9fff]/.test(ch) ? 2 : 1), 0)
    const colWidths = leaves.map((c) => {
      const label = String(tt(c.label || c.prop))
      const maxData = rows.reduce((m, r) => Math.max(m, wideLen(r[c.prop])), 0)
      return Math.min(Math.max(Math.max(wideLen(label), maxData) + 2, 10), 44)
    })
    const aoa = [
      [String(panelName.value || '报工记录')],
      [`惠州市银嘉环保科技有限公司　　${tt('单据日期')} ${reportPeriod.value}`],
      [],
      leaves.map((c) => tt(c.label || c.prop)),
    ]
    for (const r of rows) {
      aoa.push(leaves.map((c) => {
        const v = r[c.prop]
        if (v === null || v === undefined || v === '') return ''
        // 数值列保留数字类型(导出后能直接求和/排序);其它一律文本
        const n = Number(v)
        return c.align === 'right' && Number.isFinite(n) ? n : String(v)
      }))
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    const lastCol = Math.max(leaves.length - 1, 0)
    // 整表细框线(表头 + 数据行;标题/抬头不画框,免得像两行表格)
    const thin = { style: 'thin', color: { rgb: 'B7C3D0' } }
    const border = { top: thin, bottom: thin, left: thin, right: thin }
    const headerStyle = {
      font: { bold: true, sz: 11, color: { rgb: 'FFFFFF' }, name: '微软雅黑' },
      fill: { patternType: 'solid', fgColor: { rgb: '1E6FB8' } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border,
    }
    const titleStyle = {
      font: { bold: true, sz: 16, color: { rgb: '1F2937' }, name: '微软雅黑' },
      alignment: { horizontal: 'center', vertical: 'center' },
    }
    const infoStyle = {
      font: { sz: 10, color: { rgb: '4B5563' }, name: '微软雅黑' },
      alignment: { horizontal: 'left', vertical: 'center' },
    }
    const title = ws['A1']
    if (title) title.s = titleStyle
    const info = ws['A2']
    if (info) info.s = infoStyle
    // 表头行(第 4 行,r=3):深蓝底白字 + 居中 + 细框
    for (let c = 0; c <= lastCol; c++) {
      const addr = XLSX.utils.encode_cell({ r: 3, c })
      if (ws[addr]) ws[addr].s = headerStyle
    }
    // 数据行(r=4 起):隔行浅蓝斑马纹 + 细框;数字右对齐 + 千分位
    for (let i = 0; i < rows.length; i++) {
      const fill = { patternType: 'solid', fgColor: { rgb: i % 2 === 1 ? 'F2F7FF' : 'FFFFFF' } }
      for (let c = 0; c <= lastCol; c++) {
        const addr = XLSX.utils.encode_cell({ r: 4 + i, c })
        const cell = ws[addr] || (ws[addr] = { t: 's', v: '' })
        cell.s = {
          font: { sz: 10, name: '微软雅黑', color: { rgb: '303133' } },
          fill,
          alignment: { horizontal: leaves[c].align === 'right' ? 'right' : 'left', vertical: 'center' },
          border,
        }
        if (leaves[c].align === 'right' && typeof cell.v === 'number') cell.z = '#,##0.####'
      }
    }
    // 标题/抬头跨列合并;列宽/行高;表头行自动筛选(导出后直接筛/排序)
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
    ]
    ws['!cols'] = colWidths.map((wch) => ({ wch }))
    ws['!rows'] = [{ hpt: 30 }, { hpt: 20 }, { hpt: 8 }, { hpt: 28 }, ...rows.map(() => ({ hpt: 20 }))]
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 3, c: 0 }, e: { r: 3 + rows.length, c: lastCol } }) }
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, String(panelName.value || '报工记录').slice(0, 28))
    const d = new Date()
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
    XLSX.writeFile(wb, `${panelName.value || '报工记录'}-${onlyChecked ? '勾选行' : '全部'}-${stamp}.xlsx`)
    ElMessage.success(tt('已导出') + ' Excel')
    reportVisible.value = false
  } catch (error) {
    console.error('report-list-excel-export failed', error)
    ElMessage.error(tt('导出失败'))
  } finally {
    workExporting.value = false
  }
}

/**
 * 「导出报表 → 打印预览」:在浏览器新窗口打开 PDF。
 *
 * 🔴 2026-10-21 修(用户口径「打印处的格式应该和当前单据对应,修改当前打印预览的渲染方式,
 *   第一张图为打印预览的格式,第二张为原来的系统内实现的报表」):
 *   检验单类(QC_PROC_INSP / QC_FIRST_INSP)**不再走服务端 .jrxml** ——
 *   JRXML 是 2026-10-17 手工重画的第二份版式,与面板纸张表(QcProcInspSheet / QcFirstInspSheet)
 *   会各改各的:纸张加了「检验结果」分区带、抽检总量位置调整、结论区加了检验人/审核人,
 *   JRXML 没跟上 ⇒ 同一张单**打印预览与系统内长得不一样**(用户报障正是这个)。
 *   ⇒ 这两张单的「打印预览」改为**与「打印」同一个渲染源**(buildSheetPdfBlob:把当前纸张
 *     元素截成 PDF),所见即所得;服务端报表仍保留给「导出报表 → 导出 PDF / Excel」,
 *     以及其它面板(销售订单/送料暂收单/出厂检验报告)。
 */
const SHEET_PREVIEW_PANELS = ['QC_PROC_INSP', 'QC_FIRST_INSP',
  // 巡线检验(成型车间巡线记录表 QC_LINE_PATROL,2026-11-14):没有服务端 .jrxml 模板
  // ⇒ 若不加进来,「导出报表 → 打印预览」会去 fetchReportBlob('pdf') 拿**通用字段流水报表**,
  // 打出来不是这张纸(与首件/制程当初踩的坑同源)。加进来 = 预览与「打印」同一个渲染源
  // (buildSheetPdfBlob 把当前纸张元素截成 PDF),所见即所得。
  'QC_LINE_PATROL']
/** 「导出报表 → 打印预览」在本面板是否走纸张(= 与「打印」同一份渲染);弹窗文案据此换话术 */
const sheetPreviewUsesPaper = computed(() => SHEET_PREVIEW_PANELS.includes(String(panelCode.value)))
async function previewServerReport() {
  const no = curDocNo.value
  if (!no) return ElMessage.warning(tt('未找到可导出的单据'))
  reportVisible.value = false
  // 检验单:纸张即预览(与「打印」同一份渲染源),先同步开窗占位再生成
  if (SHEET_PREVIEW_PANELS.includes(String(panelCode.value))) {
    const win = window.open('', '_blank')
    const loading = ElMessage({ message: tt('正在生成打印预览…'), duration: 0 })
    try {
      const r = await buildSheetPdfBlob()
      if (!r) { if (win) win.close(); ElMessage.warning(tt('未找到可导出的单据')); return }
      const url = URL.createObjectURL(r.blob)
      if (win) win.location.href = url
      else ElMessage.warning(tt('浏览器拦截了新窗口，请允许弹出窗口'))
      setTimeout(() => URL.revokeObjectURL(url), 120000)
    } catch (e) {
      if (win) win.close()
      console.error('sheet-preview failed', e)
      ElMessage.error(tt('导出失败'))
    } finally {
      loading.close()
    }
    return
  }
  const win = window.open('', '_blank')
  const loading = ElMessage({ message: tt('正在生成报表…'), duration: 0 })
  try {
    const blob = await fetchReportBlob('pdf')
    const url = URL.createObjectURL(blob)
    if (win) win.location.href = url
    else ElMessage.warning(tt('浏览器拦截了新窗口，请允许弹出窗口'))
  } catch (e) {
    if (win) win.close()
    ElMessage.error(tt('报表生成失败'))
  } finally {
    loading.close()
  }
}

function detailExportValue(row, prop) {
  return isMixSubstitute.value && prop === '可替代产品'
    ? scopeText(row.可替代产品, row.不可替代产品, tt) : row[prop]
}

function exportDetailBlock(b) {
  const cols = blockCols(b)
  const rows = (blockData(b) || []).filter((r) => !r._placeholder)
  const esc = (v) => {
    const s = String(v ?? '')
    return /[",\n\t]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  const csv = '\ufeff' + cols.map((c) => esc(c.label)).join(',') + '\n' + rows.map((r) => cols.map((c) => esc(detailExportValue(r, c.prop))).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${panelCode.value}-${b.id || 'list'}.csv`
  a.click()
  URL.revokeObjectURL(url)
  ElMessage.success('已导出 ' + a.download)
}

async function onIcon(it, b) {
  if (it === '另存为EXCEL模板') {
    exportDetailBlock(b)
    return
  }
  if (it === '现存量提取') {
    try {
      const count = await engine.fillCurrentStock(blockData(b))
      ElMessage.success(`已按库存状况表刷新 ${count} 行现存量`)
    } catch (error) {
      ElMessage.error(engine.errMsg(error) || '现存量提取失败')
    }
    return
  }
  // 2026-10-28:未实现的动作**不再出现在工具条上**(见 iconA/iconB 注释),正常路径到不了这里。
  // 留着这句只为"清单与实现脱节时"能被单测/控制台发现 —— 早先它是静静地弹一句提示,
  // 用户以为功能在、只是坏了。现在开发期会明显看到它。
  if (import.meta.env?.DEV) console.warn('[未实现] 工具条动作:', it)
}

// ---------- 查询区 ----------
function fieldDefOf(col) {
  const cfg = cfgCache.value
  // ⚠ 明细列**先取明细页签的登记**:表头与明细可能同名字段,而两条的 dataType/参照源可以不同 ——
  //   表头那条是 header 位,只有明细那条才是本列的渲染依据。
  //   2026-10-09 实测踩到:采购入库单表头有一条历史遗留的隐藏字段也叫「仓位」(文本),
  //   而明细「仓位」是参照(WHLOC) —— 按旧顺序(先查 dataSchema=表头)取到表头那条文本元数据,
  //   于是该格不被认作参照格、渲染成普通「懒激活格」,点一下只激活不弹选择器(用户报「仓位选不了」)。
  for (const tab of cfg?.detail?.tabs || []) {
    const dr = (tab.fields || []).find((x) => x.dataName === col)
    if (dr) return dr
  }
  const r = (cfg?.dataSchema?.fields || []).find((x) => x.dataName === col)
  if (r) return r
  return { dataName: col, dataType: '文本', options: [] }
}

function headerFieldKey(field) {
  return field.code || field.dataName
}

function headerFieldLabel(field) {
  // 显示层翻译(tt):en 时按中文原文查 biz 词典;数据键(headerFieldKey)不受影响
  return tt(field.name || field.label || field.displayName || field.dataName || field.code)
}

function fieldType(field) {
  return field?.dataType || '文本'
}

function isReferenceField(field) {
  return fieldType(field) === '参照' && !!(field?.refPanel || field?.ref?.panel)
}

function isSelectField(field) {
  return fieldType(field) === '下拉框'
}

function isDateField(field) {
  return ['日期', '日期时间', '时间', 'DATE', 'DateTime', 'Date'].includes(fieldType(field))
}

function isNumberField(field) {
  return ['小数', '整数', 'Decimal', 'Long', 'Integer', 'Double'].includes(fieldType(field))
}

function isBooleanField(field) {
  return ['是否', 'Boolean', 'BOOL'].includes(fieldType(field))
}

/**
 * 「多行文本」字段类型(yj_field.data_type = 多行文本):激活后的编辑器用可自撑高的多行框,
 * 文字过长时折行显示。**由元数据驱动**(认字段类型,不认面板/字段名单);
 * 与表单页 PanelxForm.vue 的 isMultiline 同口径 —— 两个组件各有一套控件分支,必须同时支持,
 * 否则用户从菜单进的列表页(默认入口)看不到效果(2026-10-15 实测踩到)。
 */
function isMultilineField(field) {
  return fieldType(field) === '多行文本'
}

/** 生产线档案「停用」列按钮化:仅 PROD_LINE 面板的 停用 列走行内切换按钮(2026-09-24 随生产域下拉) */
function isLineToggleCol(prop) {
  return panelCode.value === 'PROD_LINE' && prop === '停用'
}

/** 生产线档案「停用」列:开关切换——@change 给出的新值**同步乐观翻转**(点击立即出动画),
 *  POST 落库以服务端结果校准,失败回滚。⚠ 档案行是 markRaw 的(去响应式优化),
 *  改 row 属性不触发重渲染——每次写值后按平台约定 bump archVersion 驱动刷新 */
async function toggleLineDisable(row, next) {
  if (row._toggling) return
  const old = row['停用']
  row['停用'] = next ? 1 : 0                 // 乐观更新
  archVersion.value++                        // 档案行 markRaw:bump 版本号 → 重渲染 → 动画立即播放
  row._toggling = true
  try {
    const res = await request.post('/px/prodLine/toggle', { 生产线: row.生产线 })
    row['停用'] = res.data?.['停用'] ?? row['停用']   // 以服务端翻转结果为准
    archVersion.value++
    ElMessage.success(row['停用'] === 1
      ? tt('已停用') + '：' + row.生产线 + tt('（快速排产已不可选）')
      : tt('已启用') + '：' + row.生产线)
  } catch (e) {
    row['停用'] = old                      // 失败回滚(反向动画退回)
    archVersion.value++
    ElMessage.error(e?.response?.data?.message || tt('操作失败'))
  } finally {
    row._toggling = false
  }
}

/** 布尔归一化:后端 bit 经行映射可能为 boolean/1/'1'/'true'/'是'(字符串 '0' 在 JS 为真值,必须显式归一) */
function toBool(v) {
  return v === true || v === 1 || v === '1' || v === 'true' || v === 'True' || v === '是'
}

function fieldOptions(field) {
  return (field?.options || engine.fieldOptions(field || {}) || []).map((option) => (
    typeof option === 'object'
      ? { value: option.value ?? option.label, label: ttOption(field, option.label ?? option.value) }
      : { value: option, label: ttOption(field, option) }
  ))
}

/**
 * 数量类字段的小数位数(2026-11-09:数量按计量单位精度)。
 * 精度表由后端随面板配置下发(`cfg.unitDecimals`);纯逻辑见 @core/panel/unitPrecision。
 */
function qtyDecimals(field, row) {
  return qtyDecimalsOf(field?.label ?? field?.dataName ?? field?.name, row, cfgCache.value?.unitDecimals || {})
}

function formatFieldValue(field, value, row) {
  if (value === undefined || value === null || value === '') return ''
  if (isSelectField(field)) return String(ttOption(field, value))
  if (isBooleanField(field)) return toBool(value) ? tt('是') : tt('否')
  // 2026-11-09:数量类字段按该行计量单位精度显示(计件不带小数、kg/米最多 3 位,去掉尾随 0)
  const nd = qtyDecimals(field, row)
  if (nd != null) return formatQtyByUnit(value, nd)
  return String(value)
}

function headerFieldLocked(field) {
  const key = headerFieldKey(field)
  // 材料码打印明细生成的单据:**批次号锁死**(草稿态也不给改)——
  // 用户口径「只要有关打印明细生成的单据都不可以修改批次号」。依据见 printBatchLock。
  if (key === '批次号' && printBatchLock.value?.锁定) return true
  // readonly:元数据 editable=0 → buildMeta 下发 readonly(文书锁定字段 申请立项人/负责人 在此列)
  return !!field.computed || !!field.autoCode || !!field.readonly
    || ['编号', '单据状态', '创建时间', '更新时间', '发起人编号'].includes(key)
}

/** 批次号被"材料码"锁定的原因(没锁则空串;给只读格当 title 用) */
function printBatchLockReason(field) {
  return headerFieldKey(field) === '批次号' && printBatchLock.value?.锁定
    ? String(printBatchLock.value?.依据 || tt('已按材料码批次号锁定'))
    : ''
}

function headerRefText(field) {
  return formatFieldValue(field, cur.value[headerFieldKey(field)])
}

function openHeaderRef(field) {
  if (!draftEditable.value || headerFieldLocked(field)) return
  headerRefField.value = field
  headerRefVisible.value = true
}

function onHeaderRefConfirm(rows) {
  const field = headerRefField.value
  const source = rows?.[0]
  if (!field || !source || !draftEditable.value) return
  const key = headerFieldKey(field)
  const ref = refConfigOf(field)
  const refField = ref.field || ref.refField || key
  cur.value[key] = source[refField] ?? ''
  applyRefCarry(cur.value, source, ref, key)
  headerRefVisible.value = false
  headerRefField.value = null
  markInlineDirty() // 表头参照带回 = 未保存修改
}

function detailTabDefOf(key) {
  return (cfgCache.value?.detail?.tabs || []).find((tab) => tab.key === key) || null
}

function detailEditable(b) {
  return draftEditable.value && !!b && tabView(b, activeTab(b)) !== 'summary'
}

/**
 * 明细「新增数据」闸门(2026-11-24 用户口径)。
 *
 * 需求原话:「送样登记表明细页签工具栏的绿色『+ 新增数据』按钮,其『新增』要能在
 * 组织架构 → 角色与面板权限里去掉:取消该面板的『新增保存』(add 词)后,按钮应消失;
 * 后端也不能靠直调接口绕过」。
 *
 * 判据 = 单据状态可编辑(**原有**) ∧ 当前角色在该面板持有 add 词(**新增**):
 *   · 原实现两个分支都只看 detailEditable(草稿/修改中即可加行),与 yj_role_panel.perms 无关;
 *   · 现在走 canPanelDo(user, panelCode, 'add') —— 与后端权威闸门
 *     ButtonService.saveArchive(新增行校验 add)同一份 yj_role_panel.perms,显示层不再自成一派。
 * 只作用于**加行**:保存/删除/行内编辑一律不经过这里(它们的词表见后端 BUTTON_PERMS)。
 */
const canAddRowsHere = computed(() => canPanelDo(user, panelCode.value, 'add'))
const isProdMold = computed(() => ownPanelCode.value === 'PROD_MOLD')
const isMixSubstitute = computed(() => ownPanelCode.value === 'MIX_SUBSTITUTE')
function canEditSubstitute(row) {
  return archiveRowIdOf(row) ? canPanelDo(user, panelCode.value, 'modify') : canAddRowsHere.value
}
function updateSubstituteScope(row, b, patch) {
  if (!isFrontPage() || annOn.value || !detailEditable(b) || !canEditSubstitute(row) || !allArchiveRows().includes(row)) return
  Object.assign(row, patch)
  onInlineDetailChange(activeTab(b).key, row, fieldDefOf('不可替代产品'))
}

/** 本明细区块此刻能否加行(= detailEditable ∧ 面板 add 词);绿色「新增数据」与加行函数共用 */
function canAddDetailRow(b) {
  return detailEditable(b) && canAddRowsHere.value
}

function detailRefTrigger(field) {
  return field?.refTrigger || field?.trigger || 'click'
}

function isActiveDetailRefRow(row, b, prop) {
  const pick = detailRefPick.value
  return detailRefVisible.value && !!pick && pick.row === row && pick.tabKey === activeTab(b).key && pick.field?.dataName === prop
}

// ---------- 明细单元格编辑器懒渲染(2026-09-08) ----------
// 只给「当前激活的单元格」挂载编辑控件,其余单元格渲染纯文本。
// 动因:数据字典 210 行 × 6 列 = 1260 个常驻编辑器(含 el-select 全部选项 3165 个 option 节点),
// DOM 达 1.85 万节点、首屏 2.1s,表现为点击后面板长时间白屏。
const activeCell = ref(null)
/** 激活格本地回显值(2026-09-28,修"打的字立刻消失"):档案行 markRaw(大表性能优化)后
 *  v-model 写行属性是静默的——不触发重渲染,el-input 的 modelValue prop 停在旧值;
 *  而 Element Plus el-input 在 emit 后 nextTick 强制把原生值拨回 props.modelValue
 *  (input.vue setNativeInputValue),于是每敲一个字都被立刻清掉——仓位档案 仓位编码/仓位地址
 *  「无法填写」即此(参照列走选择器写入+bump 版本刷新,不受影响)。
 *  解法:文本/数值激活编辑器改绑本响应式回显——输入即时更新回显(prop 跟上,EP 不再回拨),
 *  同时把值落进 raw 行(保存/失焦回显用),零表格级重渲染。 */
const activeCellEcho = ref('')
function isActiveCell(row, b, prop) {
  const a = activeCell.value
  return !!a && a.row === row && a.tabKey === activeTab(b).key && a.prop === prop
}
function syncActiveCellEcho(row, prop) {
  const v = row?.[prop]
  activeCellEcho.value = v === undefined || v === null ? '' : v
}
function onActiveCellEchoInput(row, prop, v) {
  activeCellEcho.value = v ?? ''
  row[prop] = activeCellEcho.value
}
function activateCell(row, b, prop) {
  if (!detailEditable(b) || row?._placeholder) return
  if (detailBatchLocked(prop)) return    // 批次号(链路单据):行随单头,明细格不进入编辑(2026-10-04 口径)
  const a = activeCell.value
  if (a && a.row === row && a.tabKey === activeTab(b).key && a.prop === prop) return
  activeCell.value = { row, tabKey: activeTab(b).key, prop }
  syncActiveCellEcho(row, prop)
}
function deactivateCell() {
  activeCell.value = null
  activeCellEcho.value = ''
}
/** 激活格编辑器挂载即聚焦(v-cell-focus,2026-09-28):懒激活单元格此前只挂编辑器不聚焦,
 *  一击后键盘输入落在页面而非输入框,用户表现为「无法填写」(仓位档案 仓位编码/仓位地址;
 *  对照组=参照列常驻编辑器一击即选,落差感更强)。挂载即 focus ⇒ 一击=可打字;
 *  el-switch 无 input 聚焦自身(空格可切换),指令挂在组件根元素上取内层 input。 */
const vCellFocus = {
  mounted(el) {
    const target = el.querySelector?.('input') || (el.querySelector?.('[tabindex]') ?? (el.getAttribute?.('role') === 'switch' ? el : null))
    if (!target || typeof target.focus !== 'function') return
    // 挂载发生在激活点击的同帧,浏览器默认焦点动作在 click 后已结束;直接聚焦即可稳定生效
    target.focus()
  },
}

function openDetailReference(field, row, b) {
  if (!detailEditable(b) || !isReferenceField(field) || field.computed || row?._placeholder) return
  if (isMixSubstitute.value) {
    if (!canEditSubstitute(row) || field.joinCodes) return
    if (field.dataName === '替代物料编号' && !row.原物料编号) return ElMessage.warning(tt('请先选择原物料'))
  }
  detailRefPick.value = {
    field,
    row,
    tabKey: activeTab(b).key,
    documentNo: cur.value['编号'],
    created: false,
  }
  detailRefVisible.value = true
}

function openClickDetailRef(field, row, b) {
  if (detailRefTrigger(field) === 'click') openDetailReference(field, row, b)
}

function onDetailCellDblclick(row, column, event, b) {
  const field = fieldDefOf(column?.property)
  // 明细行双击**只**服务「参照触发=双击」的字段(如存货:双击弹参照选择器);其余情况什么都不做。
  // 🔴 2026-10-15 用户口径:原实现在非草稿态还会 `openForm(cur.value)` —— 即双击明细行弹出整单卡片
  //    (VoucherFormDialog),采购入库单/生产领料单…所有单据面板都一样,用户明确要求双击不要再弹。
  //    随后用户进一步确认「不需要能打开这个卡片」⇒ 卡片与工具栏「修改」入口**全部删除**(见 openForm 处注释)。
  if (detailEditable(b) && isReferenceField(field) && detailRefTrigger(field) === 'dblclick') {
    event?.stopPropagation?.()
    if (!row?._placeholder) openDetailReference(field, row, b)
  }
}

function newDetailRow(tabKey) {
  // 新行默认值统一走 blankRowOf(2026-11-17 用户口径「只有不合格数量可以出现自动填 0 的情况」):
  // 必填的数量字段留空、非必填的才预填 0 —— 来料检验单「合格数量」原来被预填成 0,
  // 而 0 又算"已填",必填校验与审核闸门都被它绕过(审完一行都进不了采购入库)。
  return blankRowOf(detailTabDefOf(tabKey)?.fields || [])
}

// 生产模具表只有一份档案。顶部、快捷入口与明细工具栏共用加行逻辑和 add 权限。
function addMoldRow() {
  if (!canAddRowsHere.value) return ElMessage.warning(tt('没有新增权限'))
  const block = blocks.value.find(b => b.isMain)
  if (!canAddDetailRow(block)) return ElMessage.warning(tt('没有编辑权限'))
  addInlineDetailRow(block)
}

function addInlineDetailRow(b) {
  // 加行闸门(2026-11-24):不只隐藏按钮,函数自身也拦 —— 占位行点击/下拉命令等其它入口
  // 都汇到这里;判据见 canAddDetailRow(面板「新增保存」add 词)。
  if (!canAddDetailRow(b)) return
  const tabKey = activeTab(b).key
  if (!cur.value.detail) cur.value.detail = {}
  const rows = cur.value.detail[tabKey] || (cur.value.detail[tabKey] = [])
  // 排序激活时先清排序:新行落在数据末尾,避免"插到已排好的中间"的错觉
  const state = blockSortOf(b)
  if (state.order) { state.prop = ''; state.order = '' }
  const row = newDetailRow(tabKey)
  rows.push(row)
  markInlineDirty() // 先刷新档案行缓存，再按筛选后的行数定位新行
  const count = isProdMold.value ? archRows(b).filter(r => !r._placeholder).length : rows.length
  archPage.value = Math.ceil(count / archPageSize.value)
  // 新行首个可编辑格直接激活并聚焦(2026-09-28):「新增数据」后懒激活格子只显示空文本、
  // 无任何编辑器视觉痕迹,用户不知道要点它(仓位档案 仓位编码/仓位地址 因此被报"无法填写")。
  // 这里替用户完成那第一击:跳过参照列(常驻编辑器,一击即选不需要预激活)、图片列、
  // 以及参照带回目标字段(如 仓库编码=选仓库时自动带入,不该让光标落进去手敲),
  // 找第一个常规可编辑字段(如 仓位编码)激活,v-cell-focus 挂载即聚焦 → 点完按钮直接打字。
  const carriedNames = new Set()
  for (const f of detailTabDefOf(tabKey)?.fields || []) {
    for (const m of f.refMap || f.map || []) if (m?.to) carriedNames.add(m.to)
  }
  const firstEditable = (detailTabDefOf(tabKey)?.fields || []).find((f) => (
    !f.hidden && !f.computed && !isReferenceField(f) && f.dataType !== '图片' && !carriedNames.has(f.dataName)
  ))
  if (firstEditable) {
    activeCell.value = { row, tabKey, prop: firstEditable.dataName }
    syncActiveCellEcho(row, firstEditable.dataName)
  }
}

/* ══════════════════════════════════════════════════════════════════════════════
   「导入商品数据」(2026-10-21) — 勾选商品档案(INV)多行批量追加到明细
   ------------------------------------------------------------------------------
   用户原话:「把填写物料清单的内容可以通过点击新增数据的下拉栏:导入商品数据,
             然后勾选商品里面的数据进行一个批量导入」。
   口径(与既有 ImportDialog / 「选检验项目带入」一致,别自己另生一套):
     · 只**追加**行,不动已有行;不自动保存,保存仍由用户点「保存」;
     · 行由 newDetailRow(tabKey) 构造 ⇒ 带齐该页签各字段默认值,与「新增数据」完全同构,
       保存链路(labelsToCols/行表 upsert)一行都不用改;
     · 同一次勾选里已在明细中的子件直接跳过并告知,不静默少加。
   面板白名单:目前只有物料清单(WLBOM)有这套字段映射,别的面板加进来要先核对它的明细键。
   ══════════════════════════════════════════════════════════════════════════════ */
const PRODUCT_IMPORT_PANELS = new Set(['WLBOM'])
/** 触发「导入商品数据」的明细区块 id(弹窗确认时才回头找区块,避免把 block 对象存进 ref) */
const productImpBlockId = ref('')

/** 本明细区块是否给「导入商品数据」入口(白名单面板 + 明细可编辑) */
function canImportProducts(b) {
  return !!b && PRODUCT_IMPORT_PANELS.has(panelCode.value) && detailEditable(b)
}

/** 「新增数据」下拉的命令分发:加一行 / 打开商品导入弹窗(两个命令都属"加行",同一 add 词闸门) */
function onAddDetailCommand(cmd, b) {
  // 2026-11-24:下拉在模板层已由 canAddDetailRow 控制显隐,这里再挡一次 ——
  // 命令分发是"加行"的唯一入口(含「导入商品数据」批量追加行),不能只靠按钮 v-if。
  if (!canAddDetailRow(b)) return
  if (cmd === 'importProduct') {
    if (!canImportProducts(b)) return
    productImpBlockId.value = b.id
    productImpVisible.value = true
    return
  }
  addInlineDetailRow(b)
}

/**
 * 商品档案行 → 当前明细追加行。
 *
 * 字段映射(左 = 商品档案 INV 列,右 = WLBOM 明细中文数据键;标签已按库里
 * `SELECT label FROM yj_field WHERE panel_code='WLBOM'` 逐个核对,不是猜的):
 *   存货编码 → 子件代码 / 存货名称 → 子件名称 / 规格型号 → 规格型号 / 计量单位 → 子件单位
 *   标准用量 = 1(用户导入后自己改) / 行序 = 接已有行递增
 * 只写**本页签真有的列**(has 判定),换面板复用这份映射时不会凭空多出键。
 */
function applyProductRows(items) {
  const b = blocks.value.find((x) => x.id === productImpBlockId.value) || blocks.value[0]
  if (!b || !detailEditable(b)) return 0
  const tabKey = activeTab(b).key
  // 列集取**该页签全部明细字段**(含隐藏列):报表分组键/内部列也要写值,不能用 activeTab().cols(只有可见列)
  const cols = new Set((detailTabDefOf(tabKey)?.fields || []).map((f) => f.dataName))
  const has = (k) => cols.has(k)
  if (!cur.value.detail) cur.value.detail = {}
  const rows = cur.value.detail[tabKey] || (cur.value.detail[tabKey] = [])
  // 排序激活时先清排序:新行落在数据末尾,避免"插到已排好的中间"的错觉(与 addInlineDetailRow 同)
  const state = blockSortOf(b)
  if (state.order) { state.prop = ''; state.order = '' }
  const norm = (v) => String(v ?? '').trim()
  // 已在明细里的子件(判重用):同一子件重复挂在一个 BOM 上没有业务意义
  const seen = new Set(rows.map((r) => norm(r['子件代码'])).filter(Boolean))
  // 行序接在已有行之后:既有行可能被删过(行数 ≠ 最大行序),取两者较大值再往上数,避免撞号
  let seq = Math.max(rows.length, rows.reduce((m, r) => Math.max(m, Number(r['行序']) || 0), 0))
  let n = 0
  const dupes = []
  for (const it of items || []) {
    const code = norm(it['存货编码'])
    if (!code) continue                                   // 无编码的档案行带进明细只会是空行
    if (seen.has(code)) { dupes.push(code); continue }
    seen.add(code)
    const row = newDetailRow(tabKey)
    if (has('行序')) row['行序'] = ++seq                   // 只在真要写这一列时才推进行序
    if (has('子件代码')) row['子件代码'] = code
    if (has('子件名称')) row['子件名称'] = norm(it['存货名称'])
    if (has('规格型号')) row['规格型号'] = norm(it['规格型号'])
    if (has('子件单位')) row['子件单位'] = norm(it['计量单位'])
    if (has('标准用量')) row['标准用量'] = 1               // 默认 1,导入后由用户按实际用量改
    rows.push(row)
    n++
  }
  if (!n) {
    // 勾的全是明细里已有的 ⇒ 一条不加,明确告知(与「带入检验项目」同话术)
    if (dupes.length) ElMessage.warning(tt('勾选的商品已在明细中，不重复添加'))
    return 0
  }
  archPage.value = Math.ceil(rows.length / archPageSize.value) // 新行在末尾,跳末页立即可见
  markInlineDirty()                                            // 未保存修改(不自动保存)
  const dupTip = dupes.length ? `，${tt('跳过已在明细中的')}${dupes.length}${tt('行')}` : ''
  ElMessage.success(`${tt('已带入')} ${n} ${tt('行')}${dupTip} —— ${tt('导入后不自动保存，请点「保存」后生效')}`)
  return n
}

/**
 * 「选生产工单」弹窗的回执 → 提示并跳到新单(2026-10-15 制程检验单 / 2026-10-16 首件检验单 /
 * 2026-11-12 出货检验表观)。
 *
 * 草稿已由服务端建好(表头带 工单号/工单行号/产品/批次/产线;首件按工艺清单预铺、功能和
 * 表观按出货检验计划预铺),这里只做两件事:说清结果 + 让用户看到那张单。幂等命中时服务端回
 * `已存在=true` 并给**原来那张**单号,故提示用「已有」而不是「已生成」,避免用户以为又建了一张。
 * 目标面板与本面板相同时(本入口就是同面板自建)不关页签,直接刷新列表即可,免得关了又开。
 */
async function openPickedProcInsp(res) {
  const no = String(res?.['编号'] || '')
  const target = String(res?.['gotoPanel'] || 'QC_PROC_INSP')
  // 三张单共用同一个弹窗与回执:话术按目标面板分(首件/表观/制程)
  const kind = target === 'QC_FIRST_INSP' ? 'first' : (target === 'QC_ASM_INSP' ? 'asm' : 'proc')
  if (!no) {
    return ElMessage.warning(kind === 'first' ? tt('未生成首件检验单')
      : (kind === 'asm' ? tt('未生成出货检验（表观）') : tt('未生成出货检验（功能）')))
  }
  const existed = res?.['已存在'] === true
  const existedText = kind === 'first' ? tt('该工单行今天已有首件检验单')
    : (kind === 'asm' ? tt('该工单行已有出货检验（表观）') : tt('该工单行已有出货检验（功能）'))
  const createdText = kind === 'first' ? tt('已生成首件检验单')
    : (kind === 'asm' ? tt('已生成出货检验（表观）') : tt('已生成出货检验（功能）'))
  ElMessage.success(`${existed ? existedText : createdText}：${no}`)
  if (target === panelCode.value) {
    // 🔴 2026-10-18 审查补:切单前必须过「未保存修改」守卫 —— openDocByNo 会直接 load() 换掉当前单,
    //   不守卫就会把用户正在填的明细静默冲掉(与翻页/点行走 guardPageAction 同一口径)。
    //   脏单时 guardPageAction 只弹三态窗并返回,真正的切单在 onLeaveChoice 里执行。
    await guardPageAction(async () => {
      if (target !== panelCode.value) return
      await openDocByNo(no)
      if (target !== panelCode.value || docNoOf(cur.value) !== no) return
      // 命中已审核的旧单时表单是只读的(用户会以为"填不进去"),明确提示先弃审
      if (String(cur.value?.['单据状态'] || '') === '已审核') {
        ElMessage.info(tt('该检验单已审核，如需修改请先点「弃审」退回草稿'))
      }
    })
    return
  }
  const targetPath = `/panelx/list/${target}`
  tabs.close(ownPath.value)
  tabs.open({ path: targetPath, title: target })
  // 跨面板同样要**打开那张单**(不是只落到列表):目标页用 ?docNo= 定位(applyDocNoQuery 既有机制)
  router.push({ path: targetPath, query: { docNo: no } })
}

/**
 * 在同一面板内把当前单据切到指定单号(2026-10-18)。
 *
 * <p>先按当前筛选刷新并找;找不到(被关键字/条件挡掉)再按 `_docNo` 定位一次,
 * 定位完**立刻撤掉该条件**,避免筛选粘住后续的查询/刷新。</p>
 */
async function openDocByNo(no) {
  const code = panelCode.value
  const shipping = SHIP_PLAN_SOURCE_PANELS.includes(code)
  // 例如从已删除的检验单深链重选工单，旧定位不能继续挡住新单。
  if (shipping && condition._docNo && condition._docNo !== no) {
    delete condition._docNo
    docQueryNo.value = ''
  }
  if (docNoOf(cur.value) !== String(no)) {
    query.pageNo = 1
    curIdx.value = 0
  }
  await load()
  if (panelCode.value !== code) return
  let i = findDocIndex(list.value, no)
  if (shipping && i < 0) {
    // 已完成页签、关键字或高级筛选会拦住新草稿。只取回执指定的检验单，避免误开列表首行。
    const prior = cur.value
    try {
      const row = await fetchPreviewTarget(engine.queryFormDataList, code, no)
      if (panelCode.value !== code || cur.value !== prior || hasUnsavedChanges()) return
      if (!row) return ElMessage.warning(await missingDocHint(no))
      railStatusTab.value = 'all'
      query.pageNo = 1
      curIdx.value = 0
      list.value = [row]
      total.value = 1
      refreshRefModes()
    } catch (e) { ElMessage.error(engine.errMsg(e) || tt('加载失败')) }
    return
  }
  if (i < 0) {
    query.pageNo = 1
    const previous = condition._docNo
    try {
      condition._docNo = String(no)
      await load()
    } finally {
      if (previous == null) delete condition._docNo
      else condition._docNo = previous
    }
    i = findDocIndex(list.value, no)
  }
  curIdx.value = i >= 0 ? i : 0
}

/**
 * 取出货检验计划 → 带入当前单据明细(2026-10-13 用户口径:「当前出货检验计划的内容能被当前
 * 制程检验单取到 —— 实现对应的产品编码就能获取到对应的检验内容进行填入」)。
 *
 * 与 applyInspItems 的差别:来源是**研发受控计划单 RD_INSP_PLAN**(不是 QC_ITEM 标准库),
 * 由后端 /qc/inspPlan/fromShipPlan 按产品编码取回、并已映射成制程检验单的字段名,
 * 比标准库多带一个「检查频率」。同样**追加**到明细行尾、不自动保存;
 * 只对有值的键赋值(空值不写,避免把空串覆盖上去)。
 */
function applyShipPlanItems(items, planNo, total) {
  if (!SHIP_PLAN_SOURCE_PANELS.includes(panelCode.value)) return
  if (!cur.value || !draftEditable.value || inlineSaving.value) return ElMessage.warning(disabledReason('保存'))
  const b = blocks.value[0]
  const tabKey = b ? activeTab(b).key : 'items'
  if (!cur.value.detail) cur.value.detail = {}
  const rows = cur.value.detail[tabKey] || (cur.value.detail[tabKey] = [])
  // 纸面和报表会读取列表隐藏列。按全部明细元数据写入，避免用户隐藏列后丢失要求或方法。
  const areaKey = areaKeyOf(tabKey)
  const dataCols = new Set((detailTabDefOf(tabKey)?.fields || []).map((f) => f.dataName))
  const has = (k) => dataCols.size === 0 || dataCols.has(k)
  // 计划行 → 本单的类别值:组装成品检验单按三类(外观/尺寸/出货重量)归一(否则与生单预铺写出的值
  // 对不上,判重会失效),其余面板原样;本面板没有类别列 ⇒ 空串(不写这一格)。
  // 2026-10-30:计划明细的「检验内容」列普遍为空(实测全 NULL)⇒ 回退按检验项目名判
  // (shipRowType),否则成品明细第一列「检验类型」会是空值/占位值。
  // ⚠ 2026-11-22 起「带哪几行」由**检查频率**决定(表观=1%、功能=1PCS,见 defaultShipRows),
  //   这里只负责给带进来的行补一个分组文字,与取数无关。
  const catOf = (it) => {
    if (!areaKey) return ''
    if (areaKey === '检验类型') return normInspType(it['检验类型'] || it['表区'] || shipRowType(it))
    return String(it['表区'] || shipRowType(it) || '')
  }
  // 后端已用这些键名下发(与 yj_field.label 对齐);本面板没有的列自动跳过(类别列单独处理)
  const KEYS = ['检验项目', '检验要求', '检验方法', '检查频率', '检验仪器', '不合格应对措施', '备注']
  const candidates = items.map((it) => {
    const row = {}
    const cat = catOf(it)
    if (areaKey && cat && has(areaKey)) row[areaKey] = cat
    for (const k of KEYS) {
      if (!has(k)) continue
      const v = String(it[k] ?? '').trim()
      if (v) row[k] = v
    }
    return row
  })
  const fresh = missingInspections(rows, candidates)
  for (const item of fresh) rows.push(Object.assign(newDetailRow(tabKey), item))
  const n = fresh.length
  if (n) {
    archPage.value = Math.ceil(rows.length / archPageSize.value) // 新行在末尾,跳末页立即可见
    markInlineDirty()
  }
  const skipped = items.length - n
  if (!n) return ElMessage.warning(`${tt('勾选的检验项目已全部带入')}(${skipped})${tt('，不重复添加')}`)
  const dupTip = skipped ? `，${tt('跳过已带入')}${skipped}${tt('项(带入结果)')}` : ''
  ElMessage.success(`${tt('已按出货检验计划')} ${planNo} ${tt('带入')} ${n}/${total} ${tt('行(带入结果)')}${dupTip}${tt('，请填写实测数值与判定')}`)
}

/* 2026-10-16 注:原先的「带入固定检验项」动作与 applyFixedItems/normItemName 已删 —— 用户口径
   「不要实现使用按钮的形式进行操作」,固定组/固定项改由明细区分区渲染(isSectioned/archSections)
   默认铺出(固定项=预置空行,点行即落真行),故不再需要"点按钮补行"这条链路。
   2026-10-17 补充:QC_ASM_INSP 已退出分区渲染(SECTION_PANELS),它的三类检验项改为**生单时按出货
   检验计划预铺**(后端 AsmInspItems)。下面的固定行机制仍为"声明过 fixedItems 且走分区的面板"保留
   —— 当前库内只有 QC_ASM_INSP 声明过 fixedItems(报表仍按它永远铺三组:见 QcAsmInspReportSupport),
   故这条自动补行链路现在是**空转**的;哪天给成型/切炭声明固定项,它照旧生效。 */
/**
 * 选检验项目 → 带入当前单据明细(2026-10-09 用户口径:「在组装成品检验处看到对应的检验项目,
 * 选择填写检验单的数据」)。
 *
 * 行为:把勾选的检验项目**追加**到当前明细页签行尾,每行只填 类别(=检验类型/表区) + 项目/检验要求/检验方法,
 * 实测数值与判定留空,由品质按**现有模板**逐格填;不自动保存(保存仍由用户点「保存」)。
 * 行由 newDetailRow(tabKey) 构造(带齐该页签各字段默认值),与「新增数据」完全同构
 * ⇒ 保存链路(labelsToCols/行表 upsert)一行都不用改。
 *
 * 2026-10-16 改口径(用户拍板「一个方案 = 一类项目:作为项目归属 + 带入横表时的类别名」):
 *   · 类别优先取**方案的「检验类型」**(弹窗带入时贴到每行上,见 QcInspPlanDialog.confirmPick),
 *     方案没填才回退项目自己的「检验内容」;
 *   · 项目的「检验数量」= 该项目在制程检验单横表里的**格数**,同时落成列头「＋」的上限
 *     (qc_proc_insp_detail.格数 / 格数上限 两个内部列,hidden 字段,值照存照取)。
 */
function applyInspItems(items) {
  const b = blocks.value[0]
  const tabKey = b ? activeTab(b).key : 'items'
  if (!cur.value.detail) cur.value.detail = {}
  const rows = cur.value.detail[tabKey] || (cur.value.detail[tabKey] = [])
  // 明细列名(用于判断本面板是否支持「检验要求」这类别名字段 —— 制程检验单用别名)
  const cols = new Set(b ? (activeTab(b).cols || []) : [])
  const has = (k) => cols.size === 0 || cols.has(k)
  // 类别列:本面板实际有的那一列(组装成品检验单 = 检验类型;其余四张 = 表区,见 areaKeyOf)
  const areaKey = areaKeyOf(tabKey)
  // ⚠ 这一列多数单上是**隐藏列**(2026-10-17 取证:QC_ASM_INSP 原 表区 hidden=1 seq=170;
  //   QC_FIRST_INSP 同款),而 activeTab(b).cols 只装 visible 的列 ⇒ 走 has() 判断时它永远为假,
  //   带入的行类别全空,打印时「外观 / 尺寸 / 重量」分组随之丢失(组装成品检验单报表按它归组,
  //   见 QcAsmInspReportSupport)。故它单独按**该页签全部明细字段**(含隐藏)判断:
  //   它是报表分组键 / 明细第一列的区分列,不一定是给人看的列。
  const dataCols = new Set((detailTabDefOf(tabKey)?.fields || []).map((f) => f.dataName))
  const hasArea = (k) => dataCols.size === 0 || dataCols.has(k)
  // 制程检验单是纸张横表(一个检验项目 = 一列):格数/格数上限 两个内部列不进列表列集,
  // 故按面板代号判断(与 QcProcInspSheet 的挂载条件一致)。
  const isProcSheet = panelCode.value === 'QC_PROC_INSP'
  // 2026-10-12 用户口径:「不同检验项目类别就能自动分格开来实现」
  //   项目的「检验内容」= 类别(A/B/C/D/E 那种);带入明细时把类别写进类别列,
  //   报表/明细即可按类别分格显示。没有类别时回退旧口径 '检验项目'。
  // 2026-10-17:组装成品检验单的类别列正名为「检验类型」,值按三类归一(与生单预铺同一套值,
  //   否则同一条计划项会被判成两条重复带入)—— 见 normInspType。
  let n = 0
  const norm = (v) => String(v ?? '').trim().replace(/\s+/g, '')
  // 类别取值:项目自己的「检验内容」优先(2026-10-21:一个方案可以带多类项目,如置顶方案
  // 外观、尺寸、重量下三条项目各带类别),没填才回退弹窗贴上的方案「检验类型」。
  const catOf = (it) => {
    const raw = String(it['检验内容'] || it['检验类型'] || '').trim()
    return areaKey === '检验类型' ? normInspType(raw) : raw
  }
  // 明细已有项目(判重复用):键 = 类别 + 检验项目。同名的两个项目分属不同类别时互不干扰
  const seen = new Set(rows.map((r) => norm(r[areaKey]) + '|' + norm(r['检验项目'])).filter((k) => k !== '|'))
  const dupes = []
  const fresh = items || []
  for (const it of fresh) {
    const category = catOf(it)
    const k = norm(category || '检验项目') + '|' + norm(it['项目名称'])
    if (seen.has(k)) { dupes.push(it['项目名称'] || ''); continue }   // 已带入过 ⇒ 跳过不重复加
    seen.add(k)
    const row = newDetailRow(tabKey)
    if (areaKey && hasArea(areaKey)) row[areaKey] = category || '检验项目'
    if (has('检验项目')) row['检验项目'] = it['项目名称'] || ''
    // 2026-10-16:四张检验单的列名已统一为「检验要求」——三张工序检验单原叫「标准要求」,
    // 已由 migrate-insp-req-align-20261016.sql 正名对齐出货检验计划表的用词(控制标准及要求),
    // 故此处只写 检验要求 一个键(旧的 标准要求 分支已随之删除)。
    if (has('检验要求')) row['检验要求'] = it['检验标准'] || ''
    if (it['检验方法'] && has('检验方法')) row['检验方法'] = it['检验方法']
    // 检查频率(2026-10-17):出货检验计划来源带的「检测频率」,四张检验单的明细都有这一列
    // (migrate-insp-req-align-20261016.sql 补的 检查频率),标准库来源没有就跳过。
    if (it['检查频率'] && has('检查频率')) row['检查频率'] = it['检查频率']
    // 备注(2026-10-15):计划表那一列照原样带过来(本单有备注列才写)。
    if (it['备注'] && has('备注')) row['备注'] = it['备注']
    // 不合格应对措施(2026-10-18):计划表那一列也照原样带过来 —— 原注释写「只有计划表/制程检验单有」,
    // 但这里一直漏写 ⇒ 制程检验单从弹窗「出货检验计划」来源带入时这一格是空的(走「取出货检验计划」
    // 按钮那条路 applyShipPlanItems 有写)。组装成品检验单没有这一列 ⇒ 按 has() 自动跳过。
    if (it['不合格应对措施'] && has('不合格应对措施')) row['不合格应对措施'] = it['不合格应对措施']
    // 取样要求是标准库里的**自由文本**(「称取100g」「每批5件」「全检」),而抽检量是 **decimal 数值列**:
    // 原文直写会让保存 500(2026-11-13 用户报 `error code [8114]; Error converting data type nvarchar to numeric`)。
    // ⇒ 只写能明确解析成数量的写法(纯数字 / nPCS / n件…),其余留空;解析口径见 core/insp/samplingQty.js。
    if (it['取样要求'] && has('抽检量')) {
      const qty = parseSamplingQty(it['取样要求'])
      if (qty != null) row['抽检量'] = qty
    }
    if (it['计量单位'] && has('单位')) row['单位'] = it['计量单位']
    // 检验数量 → 横表格数 + 上限(只对制程检验单这张横表;其它检验单是纵向明细,没有格的概念)
    if (isProcSheet) {
      const qty = Number(it['检验数量'])
      if (Number.isFinite(qty) && qty > 0) {
        const q = Math.round(qty)
        row['格数上限'] = q
        row['格数'] = Math.min(q, 10)   // 测量值列预置 10 个(用到几格激活几格),再多也没列可放
      }
    }
    // 顺序:按类别分组后同类相邻(便于人工核对),类别内保持接口返回的 序号 次序
    rows.push(row)
    n++
  }
  if (n) {
    archPage.value = Math.ceil(rows.length / archPageSize.value)
    markInlineDirty()
    const cats = [...new Set(rows.map((r) => r[areaKey]).filter(Boolean))]
    const dupTip = dupes.length ? `，${tt('跳过已带入')}${dupes.length}${tt('项(带入结果)')}` : ''
    ElMessage.success(cats.length > 1
      ? `${tt('已带入')} ${n} ${tt('行检验项目，按')} ${cats.length} ${tt('个类别分格')}${dupTip}`
      : `${tt('已带入')} ${n} ${tt('行检验项目')}${dupTip}`)
  } else if (dupes.length) {
    // 勾的都已在明细里 ⇒ 一条不加,明确告知
    ElMessage.warning(`${tt('勾选的检验项目已全部带入')}(${dupes.length})${tt('，不重复添加')}`)
  }
  return n
}

function primaryDetailRefField(b) {
  if (!detailEditable(b)) return null
  const columns = new Set(activeTab(b).cols || [])
  const fields = (detailTabDefOf(activeTab(b).key)?.fields || []).filter((field) => (
    columns.has(field.dataName) && isReferenceField(field) && !field.computed
  ))
  return fields.find((field) => ['产品编码', '存货编码', '材料编码'].includes(field.dataName)) || fields[0] || null
}

function openBlankDetailRow(b) {
  if (isMixSubstitute.value && !canAddDetailRow(b)) return
  const field = primaryDetailRefField(b)
  if (!field) return
  const tabKey = activeTab(b).key
  if (!cur.value.detail) cur.value.detail = {}
  const rows = cur.value.detail[tabKey] || (cur.value.detail[tabKey] = [])
  const row = newDetailRow(tabKey)
  // 替代档案的数组为 markRaw。参照弹窗必须持有同一行，避免确认时另起一行丢掉原物料。
  if (isMixSubstitute.value) markRaw(row)
  rows.push(row)
  detailRefPick.value = {
    field,
    row,
    tabKey,
    documentNo: cur.value['编号'],
    created: true,
  }
  detailRefVisible.value = true
}

function discardCreatedDetailRefRow(pick) {
  if (!pick?.created) return
  const rows = cur.value.detail?.[pick.tabKey]
  if (!Array.isArray(rows)) return
  const index = rows.indexOf(pick.row)
  if (index >= 0) rows.splice(index, 1)
}

async function onInlineDetailChange(tabKey, row, field) {
  markInlineDirty() // 明细单元格任何值变更 → 未保存离开守卫置脏
  // 2026-11-09:数量类字段按该行计量单位**向下取整**(个/卷=整数、kg/米=3 位)——
  // 与后端保存/过账同一口径(用户口径:计件单位取整、与超送一致);取整后同步编辑格回显,
  // 并放在 calculateDetailRow 之前,保证「金额=数量×单价」用的是取整后的数量。
  const nd = qtyDecimals(field, row)
  if (nd != null) {
    const key = field?.label ?? field?.dataName
    if (key && row && row[key] !== undefined && row[key] !== null && row[key] !== '') {
      const before = row[key]
      const after = floorTo(before, nd)
      if (Number(after) !== Number(before)) {
        row[key] = after
        if (activeCell.value && activeCell.value.row === row && activeCell.value.prop === key) {
          activeCellEcho.value = after
        }
      }
    }
  }
  // ⚠ 档案行是 markRaw 的(去响应式优化,见 normalizeArchRaw):明细里的
  //   el-select / el-date-picker / el-switch 都用 `v-model="row[c.prop]"` 直写行对象,
  //   而 markRaw 行的写入**不产生响应依赖** ⇒ 控件自身的 modelValue 不更新,
  //   表现就是「点完没反应 / 选中项弹回」,但值其实已经写进行对象、并会被保存提交
  //   (2026-10-08 用户报障:仓库/仓位面板的「停用」开关点击后无视觉反馈,实际已改)。
  //   markInlineDirty → normalizeArchRaw 只在「新行/新数组需要打 raw 标记」时才 bump,
  //   已 raw 的行永远不触发 ⇒ 这里在**提交点**(@change / update:model-value)显式补一次版本号,
  //   驱动重渲染让控件回显跟上。文本/数值编辑器走 activeCellEcho 回显,刻意不在每次击键 bump
  //   (以免打断输入),故本行只影响选择器/日期/开关三类。
  archVersion.value++
  calculateDetailRow(tabKey, row)
  // 来料检验明细「不合格率」自动算(2026-12-09 用户口径:「加一个不合格率,带到采购入库单那边过去」):
  //   不合格数量 ÷ 送检数量 → 百分比文本('20%');与后端 ButtonService.inspNgRateText 同一份口径。
  //   算不出(送检空/0)就留空 —— 不写 '0%',免得"没检验"看起来像"全合格"。
  //   列不存在(迁移没跑)时该键本来就不在行上,这里也不会凭空造字段(只在已有该键时写)。
  if (panelCode.value === 'QC_INSP' && row && Object.prototype.hasOwnProperty.call(row, '不合格率')) {
    const changedInsp = field?.dataName || field?.label
    if (changedInsp === '不合格数量' || changedInsp === '送检数量') {
      const rate = ratioPercentText(row['不合格数量'], row['送检数量'])
      if (row['不合格率'] !== rate) {
        row['不合格率'] = rate
        if (activeCell.value && activeCell.value.row === row && activeCell.value.prop === '不合格率') {
          activeCellEcho.value = rate
        }
      }
    }
  }
  // 2026-11-24 用户口径「当前产成品入库填写的不合格数量没有影响实收数量」:
  //   产成品入库明细的「实收数量」= 生产数量 − 不合格数量,改任一格都**即时**重算(后端保存时还会再算一次)。
  //   生产数量为空的老行(金蝶同步/历史单)不动,保持手工填写。
  if (panelCode.value === 'FINISH_IN' && row) {
    const changed = field?.dataName || field?.label
    if (changed === '生产数量' || changed === '不合格数量') {
      const prod = row['生产数量']
      if (prod !== undefined && prod !== null && prod !== '') {
        const ng = Number(row['不合格数量'] ?? 0) || 0
        const next = Math.max(0, Math.round(((Number(prod) || 0) - ng) * 10000) / 10000)
        row['实收数量'] = next
        if (activeCell.value && activeCell.value.row === row && activeCell.value.prop === '实收数量') {
          activeCellEcho.value = next
        }
      }
    }
  }
  if (['存货编码', '存货名称', '产品编码', '产品名称', '材料编码', '材料名称', '仓库', '预出仓库', '出库仓库'].includes(field?.dataName)) {
    try { await engine.fillCurrentStock(row) } catch (error) { ElMessage.error(engine.errMsg(error) || '现存量刷新失败') }
  }
}

/** 档案「是否」行内开关的受控写入口(2026-10-08):不能用 v-model 直绑 markRaw 的 row ——
 *  见 onInlineDetailChange 的说明;写值后交由它统一置脏 + bump 版本号驱动回显。 */
function onInlineBoolInput(tabKey, row, field, next) {
  row[field.dataName] = !!next
  onInlineDetailChange(tabKey, row, field)
}

/**
 * 分区选择(2026-10-08,字段 data_type='分区选择'):
 * 单元格点击**直接开**「仓位分区」弹窗,候选 = 本面板已加载的仓位行里 (大区,存储分区) 的去重并集,
 * **不落任何存储** ⇒ 分区随仓位存在(用户口径:「没有这个仓位就没有这个分区…仓位删除完后
 * 分区也一起没了」)。因此弹窗里的「删除」是**带保护的指引**,任何操作都不触碰仓位数据。
 * 元数据驱动:不在前端硬编码面板名/列名,只认 data_type。
 * ⚠ 回填口径(2026-10-08 追加「让当前大区和存储分区被选择的时候一起填入」):
 *   「大区 + 存储分区」是一个组合 ⇒ 选中后**两列一起写**,不留"只填了一半"的中间状态。
 *   所以这里定义一次列名、同时传给弹窗(弹窗只管展示与发值,不各自硬编码)。
 */
const ZONE_PAIR = { area: '大区', zone: '存储分区' }
function isZonePickField(field) {
  return fieldType(field) === '分区选择'
}
const zonePickVisible = ref(false)
const zonePickRows = ref([])
let zonePickCtx = null
function openZonePick(row, b, field) {
  if (!row || row._placeholder) return
  zonePickCtx = { row, b, field }
  zonePickRows.value = archRows(b)
  zonePickVisible.value = true
}
/** 回填:两列一起写,再走既有 onInlineDetailChange —— markRaw 行的 archVersion bump 在其中,不会"选完弹回" */
function onZonePick(pair) {
  const ctx = zonePickCtx
  zonePickVisible.value = false
  zonePickCtx = null
  if (!ctx) return
  const { row, b } = ctx
  const a = String(pair?.[ZONE_PAIR.area] ?? '').trim()
  const z = String(pair?.[ZONE_PAIR.zone] ?? '').trim()
  if (String(row[ZONE_PAIR.area] ?? '').trim() === a && String(row[ZONE_PAIR.zone] ?? '').trim() === z) return
  row[ZONE_PAIR.area] = a
  row[ZONE_PAIR.zone] = z
  onInlineDetailChange(activeTab(b).key, row, { dataName: ZONE_PAIR.zone })
}

function applyDetailReference(target, field, source) {
  const refField = field.refField || field.field
  target[field.dataName] = source[refField]
  for (const map of field.refMap || field.map || []) {
    if (map && source[map.from] !== undefined) target[map.to || map.from] = source[map.from]
  }
}

function calculateDetailRow(tabKey, row) {
  const tab = detailTabDefOf(tabKey)
  if (!tab?.calc?.length) return
  // 求值口径统一在 @core/panel/calcRules(与后端 CalcRuleService 同一份规则、同一个守卫):
  // 入参全空则不写入,避免"单价/数量都没填"的行因改别的格子把手工金额抹成 0。
  applyCalcRules(tab.calc, row)
}

function currentFormData(detail) {
  const head = { ...cur.value }
  delete head.__editRevision
  delete head.detail
  delete head['编号']
  delete head['单据状态']
  delete head['创建时间']
  delete head['更新时间']
  delete head['发起人编号']
  return { ...head, 编号: cur.value['编号'], detail }
}

function emptyFieldValue(value) {
  return value === undefined || value === null || String(value).trim() === ''
}

/**
 * 校验失败时「跳到缺失字段所在页签 + 高亮该格」(用户报障 2026-10-13:规格书在第 4 页点保存、
 * 提示「名称不能为空」,而字段在第 1 页,用户不知道该回哪一页填)。
 *
 * 只有文书面板(RecordSheetPanels)暴露了 focusField;基础资料/普通表格面板没有,
 * 故**全部可选链 + try**:拿不到就静默跳过 —— 定位纯属锦上添花,绝不能改变校验结果、
 * 提示文案或保存流程。
 * @param {string} key 字段数据键(中文 dataName = 模板里 head[key] 的那个 key)
 */
function focusMissingField(key) {
  if (!key) return
  try { approvalSheetRef.value?.focusField?.(key) } catch { /* 定位失败不影响校验 */ }
  // 无纸面 sheet 的布局(单据卡片/网格)自己点亮(2026-11-17)——
  // 后端拒收时也会走到这里(ButtonService「X不能为空」),同样要能看出是哪一格
  if (!approvalSheetRef.value) applyHintByFieldName(key)
}

/**
 * 只拿得到一个**字段名**时(典型:后端报错文案里反解出来的键)尽量点亮:
 * 表头字段直接亮那一栏;明细字段则把该列**空着的行**全亮出来。
 * @returns {boolean} 是否点亮了任何东西
 */
function applyHintByFieldName(key) {
  if (!key) return false
  if ((headerFields.value || []).some((f) => headerFieldKey(f) === key)) {
    applyMissingHint([{ key }])
    return true
  }
  const hits = []
  for (const tab of cfgCache.value?.detail?.tabs || []) {
    if (!(tab.fields || []).some((f) => f.dataName === key)) continue
    for (const row of cur.value?.detail?.[tab.key] || []) {
      if (row && emptyFieldValue(row[key])) hits.push({ key, tabKey: tab.key, row })
    }
  }
  if (!hits.length) return false
  applyMissingHint(hits)
  return true
}

/**
 * 一次高亮**多个**缺必填的格(2026-11-06 用户口径:「所有的必填项在保存提交审批的时候要有高亮
 * 提示哪一个还没有填写」)。原先只定位第一个缺失项 —— 用户补完一个又冒下一个,来回试好几轮。
 * 与 focusMissingField 同款:可选链 + try,定位失败绝不改变校验结果。
 * @param {Array<{key:string,tabKey?:string,row?:object}>|string[]} items 缺必填项(顺序即提示顺序)
 */
function focusMissingFields(items) {
  const list = (items || []).filter(Boolean)
  if (!list.length) return
  const keys = list.map((it) => (typeof it === 'string' ? it : it.key)).filter(Boolean)
  if (!keys.length) return
  // ① 文书面板(RecordSheetPanels / DocSheet / 各纸面 sheet)自带 focusFields/focusField
  try {
    const sheet = approvalSheetRef.value
    if (sheet?.focusFields) sheet.focusFields(keys)
    else sheet?.focusField?.(keys[0])
  } catch { /* 定位失败不影响校验 */ }
  // ② 单据卡片 / 网格布局(工艺路线等基础资料与绝大多数单据)没有纸面 sheet 组件 ⇒ 本组件自己点亮。
  //    2026-11-17 用户报障:「必填项没有体现为必填,且点击保存后并没高亮提示是那个数据行」——
  //    弹窗里写着"已用高亮标出",而这套布局一条高亮都没有(高亮只实现在纸面组件里)。
  applyMissingHint(list)
}

/* ═══ 缺必填的「本组件自绘高亮」(2026-11-17)═════════════════════════════════════
   两处落点:
     · 表头字段条 `.field`          → class `field-blink`(键 = 表头字段数据键)
     · 明细表格单元格 / 整行         → `cell-blink` / `row-missing-hint`(键 = 行对象 + 字段数据键)
   用**行对象身份**(WeakMap)而不是行号:表里还混着 `_placeholder` 空行(工艺路线末行恒有一个),
   行号与 cur.detail 的下标并不一一对应;排序/筛选后行号更不可靠。
   高亮是**持续**的(补齐前一直亮,配合弹窗「已用高亮标出,请补齐后再提交」的口径),
   校验通过或换单据时清掉。 */
const missingHintHead = shallowRef(null)   // Set<string> 表头缺必填的数据键
// 明细行是 markRaw 过的对象 ⇒ 必须用 WeakMap 按**对象身份**记,且用 shallowRef 保持它是原生
// WeakMap(ref 会把集合包成 Proxy,代理后的 get 用原始对象做键容易落空)
const missingHintRows = shallowRef(null)   // WeakMap<明细行对象, Set<string>> 缺必填的格
// 整表级「请至少添加一行」:键是页签键 —— 没有具体格子可亮,改成闪该页签的「新增数据」按钮
const missingHintTabs = shallowRef(null)   // Set<string> 缺行的页签键

function isMissingHintTab(b) {
  const key = b ? activeTab(b).key : ''
  return !!key && !!missingHintTabs.value && missingHintTabs.value.has(key)
}

function isMissingHintHead(key) {
  return !!key && !!missingHintHead.value && missingHintHead.value.has(key)
}

function missingCellCls({ row, column }) {
  const set = row ? missingHintRows.value?.get?.(row) : null
  if (!set) return ''
  const prop = column?.property
  return prop && set.has(prop) ? 'cell-blink' : ''
}

function isMissingHintRow(row) {
  return !!row && !!missingHintRows.value?.get?.(row)
}

function clearMissingHint() {
  missingHintHead.value = null
  missingHintRows.value = null
  missingHintTabs.value = null
}

/** 把缺失清单落成高亮状态,并把第一个高亮点滚到视野中央(翻页后目标常在视野外)。 */
function applyMissingHint(items) {
  const head = new Set()
  const tabs = new Set()
  const rows = new WeakMap()
  for (const it of items || []) {
    if (!it || !it.key) continue
    if (it.row) {
      const set = rows.get(it.row) || new Set()
      set.add(it.key)
      rows.set(it.row, set)
    } else if (it.tabKey) {
      // 「请至少添加一行明细」:没有格子可亮,闪该页签的「新增数据」按钮
      tabs.add(it.tabKey)
    } else {
      head.add(it.key)
    }
  }
  missingHintHead.value = head.size ? head : null
  missingHintTabs.value = tabs.size ? tabs : null
  missingHintRows.value = rows
  nextTick(() => {
    try {
      // 明细优先(表头字段条总在最上面,明细行才可能被翻页/滚动甩出视野)
      const el = document.querySelector('.cell-blink') || document.querySelector('.field-blink')
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    } catch { /* 滚动失败不影响校验 */ }
  })
}

// 换单据就清高亮:表头数据键(如「工艺路线名称」)各张单同名,不清会把高亮亮到另一张单上
watch(curDocNo, () => clearMissingHint())

/**
 * 唯一键查重(2026-10-16,起点需求:工序档案「相同工序编码不允许出现重复」)。
 *
 * 声明来源 = 面板配置 `metadata.uniqueKeys`(后端由 `yj_panel.config` 下发,与 ButtonService
 * `ensureArchiveUniqueKeys` 同一份声明):形如 `[['工序编码']]` 或 `[['仓库','仓位编码']]`,
 * 组内列的组合取值不得在**存活行**里重复出现。
 *
 * 判据 = 已载入的全量行(档案是"一张虚拟单承载整档",行都在 cur.value.detail 里),
 * 所以"把 A 行的编码改成和 B 行一样"当场就能拦下,不用等后端报错;
 * 空值不参与(与后端同口径 —— 空值不算重复,必填由字段级 required 管)。
 */
function validateArchiveUniqueKeys() {
  const keySets = cfgCache.value?.metadata?.uniqueKeys
  if (!Array.isArray(keySets) || !keySets.length) return ''
  const rows = allArchiveRows().filter((r) => String(r?.asp_cancel || 'N') !== 'Y')
  for (const keys of keySets) {
    if (!Array.isArray(keys) || !keys.length) continue
    const seen = new Map()
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || {}
      const tuple = keys.map((k) => (row[k] === undefined || row[k] === null ? '' : String(row[k]).trim()))
      if (tuple.some((v) => v === '')) continue
      const key = tuple.join('\u0001')
      if (seen.has(key)) {
        return tt('{f}「{v}」重复（第 {a} 行与第 {b} 行），不允许重复')
          .replace('{f}', keys.join('+'))
          .replace('{v}', tuple.join(' / '))
          .replace('{a}', String(seen.get(key) + 1))
          .replace('{b}', String(i + 1))
      }
      seen.set(key, i)
    }
  }
  return ''
}

/**
 * 最近一次必填校验的**结构化**缺失清单（2026-11-12 用户口径「弹窗提示一次，并高亮显示未填写内容」）。
 * validateInlineDraft 原来只返回一句合并文案，弹窗要逐条列出来，所以把明细存在这里。
 */
let lastMissingRequired = []

/**
 * 必填缺失的**弹窗**提示（2026-11-12 用户口径）。
 *
 * <p>用户原话：「在没有填写完就提交审批的情况下，弹窗提示一次，并高亮显示未填写内容」。</p>
 *
 * <p>与旧行为的差别：原来只 `ElMessage.warning` 弹一条合并文案（"还有 N 项必填没填：A、B…"），
 * 十几项时后半截被截断、看不全。现在改成**一次弹窗 + 逐条清单**，
 * 高亮仍由 validateInlineDraft 内部对每个缺失点调 focusMissingFields 完成（会翻到对应页并闪烁）。</p>
 *
 * <p>⚠ 用 `ElMessageBox.alert` 而不是 warning：这是"要用户回去补"的阻塞式反馈；
 * 且必须 `.catch(() => {})` —— 用户点右上角关闭会 reject，否则控制台报未处理异常。</p>
 */
function promptMissingRequired(pre, fallbackText) {
  const items = (lastMissingRequired || []).map((m) => String(m.text || '')).filter(Boolean)
  if (!items.length) {
    ElMessage.warning(pre + fallbackText)
    return
  }
  const shown = items.slice(0, 20)
  const more = items.length - shown.length
  const html = `<div style="line-height:22px">`
    + `<div style="margin-bottom:8px;color:rgba(0,0,0,.65)">`
    + tt('以下内容还没填写完，已用高亮标出，请补齐后再提交：')
    + `</div><ol style="margin:0;padding-left:20px">`
    + shown.map((t) => `<li>${t.replace(/</g, '&lt;')}</li>`).join('')
    + `</ol>`
    + (more > 0 ? `<div style="margin-top:6px;color:rgba(0,0,0,.45)">${tt('还有 {n} 项…').replace('{n}', String(more))}</div>` : '')
    + `</div>`
  ElMessageBox.alert(html, (pre || '') + tt('还有 {n} 项必填未填写').replace('{n}', String(items.length)), {
    confirmButtonText: tt('去填写'),
    type: 'warning',
    dangerouslyUseHTMLString: true,
  }).catch(() => { /* 关闭弹窗不算错误 */ })
}

function validateInlineDraft() {
  /** 缺失项:{key(数据键), text(人话), tabKey/row(明细行所在页签与行对象,供高亮定位)} */
  const missing = []
  lastMissingRequired = missing
  // 每次校验先清旧高亮:补掉的格子要灭,换单据后不留上一条单据的残留高亮
  clearMissingHint()
  for (const field of headerFields.value) {
    const key = headerFieldKey(field)
    if (field.isRequired && emptyFieldValue(cur.value[key])) {
      // 系统字段:单据日期默认今天、单据编号由后端自动生成、规格书种类为页签分类(旧草稿可能为空)
      if (key === '单据日期') {
        cur.value[key] = todayStr()
        continue
      }
      // 2026-11-23：申请立项人由系统写入（新增带当前人、提交审批按提交人回写），不拦必填
      if (panelCode.value === 'RD_APPROVAL' && key === '文档编号') continue
      if (key === '单据编号' || key === '规格书种类' || key === '申请立项人') continue
      missing.push({ key, text: headerFieldLabel(field) + '不能为空' })
    }
  }
  for (const tab of cfgCache.value?.detail?.tabs || []) {
    const rows = cur.value.detail?.[tab.key] || []
    const tabName = tab.label || '明细'
    let nonEmpty = 0
    let rowMissing = false
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index] || {}
      // 空行判定(2026-10-05):预置空行的布尔/0/null 不算"有数据的行",不参与必填校验
      const rowEmpty = (tab.fields || []).every((f) => {
        const v = row[f.dataName]
        if (emptyFieldValue(v)) return true
        if (typeof v === 'boolean') return true
        const s = String(v).trim().toLowerCase()
        return s === 'false' || s === 'true' || s === '0' || s === 'y' || s === 'n' || s === '是' || s === '否'
      })
      if (rowEmpty) continue
      nonEmpty++
      for (const field of tab.fields || []) {
        if (field.isRequired && emptyFieldValue(row[field.dataName])) {
          // 2026-12-09:来料检验行「是否全部入库=是」时合格数量允许留空 —— 该行按送检数量全量进
          //   采购入库(与后端 ButtonService.ensureInspOkQtyPresent / ensureDocRequiredFilled 同口径),
          //   跳检审核/让步全收都会落到这里。其它面板/字段的必填一座不放松。
          if (String(panelCode.value) === 'QC_INSP' && field.dataName === '合格数量'
            && String(row['是否全部入库'] || '') === '是') continue
          // tabKey + row 让高亮能精确落到「第几行的哪一格」,而不是只报一个字段名
          missing.push({ key: field.dataName, tabKey: tab.key, row, text: `${tabName}第 ${index + 1} 行${field.dataName}不能为空` })
          rowMissing = true
        }
      }
    }
    if (tab.isRequired && nonEmpty === 0 && !rowMissing) {
      missing.push({ key: tab.key, tabKey: tab.key, text: `请至少添加一行${tabName}` })
    }
  }
  if (!missing.length) return ''
  // 一次把**所有**缺失格点亮(翻到第一个缺失项所在页;其它页的格回到那页时仍在高亮期)
  focusMissingFields(missing)
  // 提示文案:一项直说;多项列前 5 条 + 总数 —— 弹窗窄,不铺整串
  if (missing.length === 1) return missing[0].text
  const shown = missing.slice(0, 5).map((m) => m.text).join('、')
  return `还有 ${missing.length} 项必填没填：${shown}${missing.length > 5 ? ' 等' : ''}`
}

/**
 * 内联草稿落库。
 *
 * @param buttonName 后端按钮名(保存 / 保存为草稿)
 * @param opts.silent 成功时不弹提示
 * @param opts.skipValidation 「保存为草稿」用:不做必填校验(可以存一半)
 * @param opts.reason 审批类动作(审核/提交审批/提交会签)的代称 —— 它会把失败提示改成
 *   「{reason}前需先保存：<原因>」。**为什么需要**(2026-10-17 用户报障「未保存可以直接审核,出现错误」):
 *   点审核时本函数会先静默保存一次(审核必须基于库里的数据),保存没过必填校验时只弹一句
 *   「请至少添加一行明细」,用户根本不知道自己点的是审核、也不知道要先补什么 —— 加上归因后
 *   用户一眼能看懂「审核前得先把这单存下来,缺的是明细行」。
 */
async function saveInlineDraft(buttonName = '保存', { silent = false, skipValidation = false, reason = '', attachment = false, patrol } = {}) {
  // changeRowEditOpen：会签中 / 已生效后由会签人填本部门行，也要能走保存（服务端只写明细）
  if ((!draftEditable.value && !changeRowEditOpen.value) || inlineSaving.value) return false
  // 输入产品编号后直接点保存，先等失焦查询和覆盖确认完成，避免旧物料跟着新编号落库。
  if (localPaper.value && !attachment && !hasUnsavedChanges()) {
    ElMessage.info(tt('请先填写单据内容'))
    return false
  }
  if (panelCode.value === 'RD_PROD_INFO' && approvalSheetRef.value?.commitAssembly) {
    const editing = cur.value
    if (!await approvalSheetRef.value.commitAssembly() || editing !== cur.value || inlineSaving.value) return false
  }
  // 归档单据「修改单据」后的保存 = 保存修改(2026-11-06 用户口径「修改完成点击保存回到归档状态」):
  //   后端 saveDirectModify 落库后立刻做 修改记录 diff 收尾并把状态拨回 已归档 —— 不能走普通「保存」,
  //   那样只会停在 修改中。
  if (buttonName === '保存' && String(panelCode.value) === 'RD_SAMPLE_EXT'
      && String(cur.value?.['单据状态'] || '') === '修改中' && isSampleExtDirectEditor.value) {
    buttonName = '保存修改'
  }
  const pre = reason ? tt('{a}前需先保存：').replace('{a}', tt(reason)) : ''
  // 不合格品处理单(制程 QC_BHC / 成品 QC_BHCP)数量口径(2026-12-03 用户口径):
  //   「不合格数量需要小于等于生产量需要实现校验。不合格品比例自动计算。」
  //   ① 比例不由用户填:纸面派生格只显示「不合格品数量 ÷ 生产量」,落库值由后端按同一公式重算;
  //   ② 数量矛盾**不是"填了一半"**,「保存为草稿」同样拦 —— 存进去会让产成品入库实收
  //      按超限数量下调、比例也失真(下游 ButtonService 用它算实收/统计),所以放在 skipValidation 之前。
  //   ③ 判据/文案与纸面描红同源(qcNgRatio.js),提示语带具体数字,用户一眼能改。
  const ngQtyPanel = String(panelCode.value) === 'QC_BHC' || String(panelCode.value) === 'QC_BHCP'
  const ngQtyProblem = ngQtyPanel
    ? ngQtyIssueText(ngQtyIssue(cur.value?.['生产量'], cur.value?.['不合格品数量']), tt)
    : ''
  if (ngQtyProblem) {
    ElMessage.warning(pre + ngQtyProblem)
    return false
  }
  // 检验数据记录（自制）QC_SELF_INSP_REC 三数量口径(2026-12-04 用户口径:
  //   「这个需要强制校验而不是作为单独一个提示」)——
  //   合格/不合格/送检 相互矛盾不是"填了一半",所以**保存与保存为草稿都拦**(放在 skipValidation 之前,
  //   与上面 QC_BHC 的不合格数量口径同款)。判据/文案与纸面描红同源(qcSelfInspQty.js),
  //   提示带具体数字(合格 1 + 不合格 111 > 送检 1),并把焦点打到违规格上。
  //   后端 ButtonService.ensureSelfmadeInspQtyOk 同一套规则再拦一道(接口直连也写不进)。
  if (String(panelCode.value) === 'QC_SELF_INSP_REC' && !isSelfPurchaseSource(cur.value?.['来源单号'])) {
    const qtyIssue = selfInspQtyIssue({
      send: cur.value?.['送检数量'], pass: cur.value?.['合格数量'], fail: cur.value?.['不合格数量'],
    })
    if (qtyIssue) {
      ElMessage.error(pre + selfInspQtyIssueText(qtyIssue, tt))
      focusMissingField(qtyIssue.fields?.[0] || '合格数量')
      return false
    }
  }
  // 唯一键查重(2026-10-16):「相同编码不允许重复」是**数据正确性**规则,不是"填没填全"——
  // 所以它不受 skipValidation 影响,"保存为草稿"同样不放行(否则草稿先把重复码存进去,
  // 数据库侧的过滤唯一索引会把整笔保存打回,报错还是 SQL 原文,用户看不懂)。
  const dupUnique = validateArchiveUniqueKeys()
  if (dupUnique) {
    ElMessage.warning(pre + dupUnique)
    return false
  }
  // ⚠ skipValidation 必须在这里真正生效(2026-09-20 修):
  //   参数早就声明了、调用方也传了(「保存为草稿」传 true),但函数体里**从来没读过它** ——
  //   于是草稿路径照样跑全量必填校验 ⇒ "保存为草稿"做不到"存一半"。
  //   用户口径:保存为草稿不做必填限制;保存/提交才做。
  // 会签中填本部门意见：表头/其他行都不落库，也不该被"提交级"必填挡（历史单据可能本来就有漏填）。
  const narrowDeptFill = changeSignoffFillOpen.value && !draftEditable.value
  const validation = (skipValidation || narrowDeptFill) ? '' : validateInlineDraft()
  if (validation) {
    // 2026-11-12 用户口径：未填完就提交审批时**弹窗提示一次**，并高亮未填写内容。
    // 高亮已由 validateInlineDraft 内部对每个缺失点调用 focusMissingFields 完成（翻页 + 闪烁）；
    // 这里负责"一次说清"：把全部缺失项列成一个清单，而不是像原来那样只弹一条 toast。
    promptMissingRequired(pre, validation)
    // 定位(翻页/滚动/高亮)已改为在 validateInlineDraft 的**每个失败点**就地调用
    // focusMissingField(精确的数据键,含明细行字段)。此处不再从提示文案反推字段名:
    // 反推出来的常是「明细工序控制」这类不存在的键,还会把已生效的高亮覆盖掉。
    return false
  }
  for (const tab of cfgCache.value?.detail?.tabs || []) {
    for (const row of cur.value.detail?.[tab.key] || []) calculateDetailRow(tab.key, row)
  }
  inlineSaving.value = true
  const documentNo = cur.value['编号']
  const savingPanel = panelCode.value
  const savingRow = cur.value
  try {
    // 档案面板:只提交**改动行**(用户口径 2026-10-03「修改提交改动行」)——
    // 商品这类几千行的档案不再整表提交,后端也据此不做"缺席即删除"推断(误删护栏)。
    let payload
    if (singleDocMode.value) {
      const changed = changedArchiveRows()
      if (!changed.length) {
        inlineDirtyFlag.value = false
        markSavedSnapshot()
        if (!silent) ElMessage.success(tt('没有需要保存的改动'))
        return true
      }
      const detail = {}
      for (const key of Object.keys(cur.value.detail || {})) detail[key] = changed
      payload = currentFormData(detail)
    } else {
      // 检验单族:提交前把"自动补的固定项行里仍全空"的行剔除(用户 2026-10-15 口径:不预铺脏数据)
      payload = currentFormData(stripBlankAutoRows(stripBlankSampleRows(panelCode.value, { ...cur.value.detail })))
    }
    const res = await engine.callButton({
      panelCode: panelCode.value,
      buttonName,
      formData: payload,
      buttonParam: archiveSaveParam(),
      editHeaders: rdEdit.headers(savingPanel, documentNo),
    })
    if (res?.code != null && res.code !== 200) throw new Error(res.message || tt('保存失败'))
    patrol?.capture(res)
    if (isRdEditPanel(savingPanel)) {
      const no = String(res?.编号 || res?.formNo || '')
      if (!no || (documentNo && no !== documentNo)) throw new Error(tt('未返回单据编号'))
      if (savingPanel !== panelCode.value || savingRow !== cur.value) {
        rdEdit.saved(savingPanel, no, res)
        return false
      }
      Object.assign(savingRow, { 编号: no, 单据编号: no, 单据状态: res.单据状态, __editRevision: res.__editRevision })
      rdEdit.saved(savingPanel, no, res)
      if (!await refreshRdPaper({ panelCode: savingPanel, docNo: no }, true)) return false
      if (!silent) ElMessage.success(tt('保存成功') + ' ' + no)
      return true
    }
    // 旧客户端口径的兜底提示:后端在"既没声明改动行、也没声明整档"时会跳过缺席行软删
    if (res && Number(res['未全量跳过软删']) > 0) {
      ElMessage.warning(tt('当前列表带筛选，本次保存只更新已加载的行，未显示的行不会被删除'))
    }
    // 出厂检验报告(QC_OQC_REPORT):卫生安全 15 项结果**补存**(通用保存跳过空串 ⇒ 改回空白清不掉;
    // 见 saveOqcHygieneResults 注释)。必须在 load() 之前 —— load 会重新拉库,把刚清空的值读回来。
    if (String(panelCode.value) === 'QC_OQC_REPORT') {
      await saveOqcHygieneResults(documentNo, cur.value)
    }
    // 数据记录表可能从跨页预览、条件查询进入。保存后整页重查可能换到另一张单，
    // 必须在同一张纸面上按单号核实结论，回读异常也不能清掉刚才的输入。
    const conclusionKey = savingPanel === 'RD_FILTER_EFF' ? '数据结论' : recordSheetConfigs[savingPanel]?.conclusion?.key
    if (conclusionKey) {
      if (!documentNo || docNoOf(res) !== documentNo) throw new Error(tt('未返回单据编号'))
      // 保存已应答，即使随后回读失败，也不能在离开时把这张单当作空白新单撤掉。
      if (savingPanel !== panelCode.value || savingRow !== cur.value) return false
      clearFreshDraft(documentNo)
      freshAdded.value = false
      freshAddedNo.value = ''
      const saved = { panelCode: savingPanel, docNo: documentNo, conclusionKey, submitted: payload }
      if (!await refreshRdPaper(saved, true)) return false
      if (!silent) ElMessage.success(tt('保存成功') + ' ' + documentNo)
      return true
    }
    const renamed = !singleDocMode.value && followSavedNumber(documentNo, res, condition)
    if (renamed) {
      if (condition._docNo) docQueryNo.value = renamed
      await openDocByNo(renamed)
    } else {
      await load()
      const index = list.value.findIndex((item) => item['编号'] === documentNo)
      if (index >= 0) curIdx.value = index
    }
    inlineDirtyFlag.value = false
    freshAdded.value = false
    freshAddedNo.value = ''
    clearFreshDraft(documentNo)
    // 保存成功但筛选或网络使新号不可见时，绝不能把后续审批发到列表第一张。
    if (renamed && docNoOf(cur.value) !== renamed) {
      ElMessage.warning(tt('改号已保存，未能重新打开单据，请按新编号查询') + ' ' + renamed)
      return false
    }
    if (!silent) ElMessage.success(`「${buttonName}」成功`)
    return true
  } catch (error) {
    const msg = engine.errMsg(error) || '保存失败'
    if (isRdEditPanel(savingPanel) && cur.value === savingRow) {
      inlineDirtyFlag.value = true
      if (msg === editConflict) {
        rdEdit.conflict()
        ElMessage.error(tt(msg))
        return false
      }
    }
    // 后端拒绝也要跳(ButtonService「X不能为空」/「X、Y不能为空」/「明细第 N 行X不能为空」):
    // 用户可能根本没走到前端校验(页面刚载入就点保存、或字段由服务端二次判定)
    focusMissingField(missingKeyFromMessage(msg))
    ElMessage.error(pre + (savingPanel === patrolPanel ? patrolError(msg, tt) : draftError(msg, tt)))
    return false
  } finally {
    inlineSaving.value = false
  }
}

async function onDetailRefConfirm(selectedRows, scope) {
  const pick = detailRefPick.value
  if (!pick || !selectedRows || (!selectedRows.length && !pick.field?.joinCodes) || detailRefSaving.value) return
  // 草稿判定仅适用于单据式面板(有 单据状态=草稿 语义);
  // singleDoc 档案长表格面板(如 项目/基础档案)状态为 启用/停用,行始终可编辑,不做该判定。
  if (cfgCache.value?.metadata?.singleDoc !== true
      && (cur.value['编号'] !== pick.documentNo || cur.value['单据状态'] !== '草稿')) {
    detailRefVisible.value = false
    ElMessage.warning('当前单据已切换或不再是草稿，请重新选择')
    return
  }

  // ⚠ 2026-10-06 根因(修「直接点空行选工序 → 一行都没多出来」):下面 `await engine.fillCurrentStock(...)`
  //   之前**不**置位 detailRefSaving 时,存在一个丢行的竞态 —— RefPickDialog.confirm() 在 emit('confirm')
  //   之后立刻 emit('update:modelValue', false) 关弹窗,而 watch(detailRefVisible)(见文件下方)看到
  //   「已关闭 && !detailRefSaving」就判定为"用户取消",把 openBlankDetailRow 刚推的 pick.created 行
  //   **原地 splice 掉**;本函数此刻正停在那个 await 上,恢复后照样把带入值写进**已被摘掉的行对象**、
  //   照样弹绿色提示 ⇒ 用户看到「已带入 1 条工序」却一行都没多(浏览器实测:点空行后行数 2→3,
  //   确认后立刻回到 2,期间 0 个 /api 请求 —— 纯客户端摘行,不是保存失败/回滚)。
  //   2026-10-06 只给 ROUTE 提前置位(其它面板当时还走「顺带保存整单 + load() 重取」,服务端数据会把
  //   那一行取回来,那摘只是瞬时闪烁);2026-10-14 起**所有面板**都不再落库、不 load,行只活在前端,
  //   摘掉就再也回不来 ⇒ 置位推广到全部面板(取舍见 docs/development/明细参照确认与必填校验-成因与处理方案.md)。
  //   置位点仍在本函数第一个 await 之前、且在所有早退分支之后(早退不动它,避免卡住后续参照确认);
  //   本函数末尾的 finally 负责复位,取消(不确认)路径不经过这里 ⇒ 取消仍会正确撤掉那行空行。
  detailRefSaving.value = true

  // ── 带入值写**活行**(cur.value.detail[pick.tabKey],就是表格渲染的那批对象) ──
  // 2026-10-14 口径(方案 A,用户拍板「全都按方案 A 实现」):参照确认 = 只写本地草稿 + 标脏,
  //   **不再顺带保存整单**。原实现的三个后果(用户报障「选商品就报 明细第 1 行批号不能为空」
  //   「填明细却提示表头未填写」):
  //     ① 那次隐式「保存」走后端全量必填校验(ButtonService ensureRequiredFilled +
  //        ensureDetailRequiredFilled)⇒ 录明细中途必然缺必填,必然弹错;
  //     ② 带入值只写进 cur.value.detail 的深拷贝快照,失败时快照整份丢弃 ⇒ 界面上那一行始终是空的
  //        (像"选了商品没反应"),新推的空行还会被摘掉;
  //     ③ 文书类面板「保存即归档/自动送审」会被这种隐式保存触发(ButtonService DOC_ARCHIVE_PANELS)。
  //   必填校验因此只剩显式「保存 / 保存新增 / 提交审批 / 审核」两处(前端 validateInlineDraft +
  //   后端 ensureRequiredFilled/ensureDetailRequiredFilled),与工艺路线 2026-10-06 口径一致。
  let targetRows = null
  const pushedRows = []
  try {
    if (!cur.value.detail) cur.value.detail = {}
    targetRows = Array.isArray(cur.value.detail[pick.tabKey])
      ? cur.value.detail[pick.tabKey]
      : (cur.value.detail[pick.tabKey] = [])
    const targetIndex = pick.row ? targetRows.indexOf(pick.row) : -1
    if (isMixSubstitute.value && pick.field.dataName === '替代物料编号') {
      if (!isFrontPage() || !canEditSubstitute(pick.row)) return
      importSubstitutes({ rows: targetRows, target: pick.row, selected: selectedRows, scope,
        canAdd: canAddRowsHere.value, blank: () => newDetailRow(pick.tabKey) })
      markInlineDirty()
      archVersion.value++
      ElMessage.success(tt('已带入 {n} 行，请点「保存」提交').replace('{n}', String(selectedRows.length)))
      return
    }
    if (pick.field.joinCodes) {
      if (targetIndex < 0) throw new Error(tt('请重新选择明细行'))
      const key = pick.field.refField || pick.field.field
      targetRows[targetIndex][pick.field.dataName] = [...new Set(selectedRows.map(r => r[key]).filter(Boolean))].join(',')
      markInlineDirty()
      detailRefVisible.value = false
      return
    }
    const changedRows = []
    let offset = 0
    if (targetIndex >= 0) {
      applyDetailReference(targetRows[targetIndex], pick.field, selectedRows[0])
      calculateDetailRow(pick.tabKey, targetRows[targetIndex])
      changedRows.push(targetRows[targetIndex])
      offset = 1
    }
    for (let index = offset; index < selectedRows.length; index++) {
      const row = newDetailRow(pick.tabKey)
      applyDetailReference(row, pick.field, selectedRows[index])
      calculateDetailRow(pick.tabKey, row)
      targetRows.push(row)
      pushedRows.push(row)
      changedRows.push(row)
    }
    // 现存量仍是本地刷新(按库存状况表口径算),失败不拦带入
    try { await engine.fillCurrentStock(changedRows) } catch (error) { ElMessage.error(engine.errMsg(error) || '现存量刷新失败') }
    markInlineDirty() // 未保存离开守卫;档案行(markRaw)靠它 bump archVersion 驱动重渲染
    if (isMixSubstitute.value) archVersion.value++
    detailRefVisible.value = false
    ElMessage.success(tt('已带入 {n} 行，请点「保存」提交').replace('{n}', String(selectedRows.length)))
  } catch (error) {
    // 带入过程本身出错(非必填拦截——那个已不在本路径):撤掉本次推入的行,不留半截行
    for (const row of pushedRows) {
      const index = targetRows ? targetRows.indexOf(row) : -1
      if (index >= 0) targetRows.splice(index, 1)
    }
    discardCreatedDetailRefRow(pick)
    ElMessage.error(isMixSubstitute.value ? tt(error.message) : engine.errMsg(error) || '参照带入失败')
  } finally {
    detailRefSaving.value = false
    detailRefPick.value = null
  }
}

/** 页码文案(语序适配:中文 第x/y张;英文 No. x of y) */
function pageText(cur, total, unit) {
  const zh = String(localStorage.getItem("mes_locale") || "zh-CN").startsWith("zh")
  return zh ? `第 ${cur}/${total} ${unit}` : `${unit === "张" ? "No." : "Page"} ${cur} / ${total}`
}

function qType(qr) {
  const t = qr.dataType || fieldDefOf(qr.dataName).dataType || '文本'
  if (t === '参照') return 'ref'
  if (t === '下拉框') return 'select'
  if (t === '日期' || t === '日期时间') return 'date'
  return 'input'
}

/** 用户主动开弹窗(工具栏「查询」按钮 + 页脚「查询」):条件回填 + 区间回填 + 联动选项重拉 */
function openQueryDialog() {
  Object.keys(queryDraft).forEach((key) => delete queryDraft[key])
  Object.assign(queryDraft, condition)
  // 弹窗面板:单据日期区间从当前条件回填(重开弹窗保留上次区间);级联面板加载联动选项
  if (reportQueryDialog.value) {
    rqdRange.value = condition['开始日期'] && condition['结束日期'] ? [condition['开始日期'], condition['结束日期']] : []
  }
  if (isCascadePanel.value) loadLedgerRefOptions()
  queryDialogVisible.value = true
}

/**
 * 弹窗门(唯一自动入口:首次进入面板 / 切换回来)。判据全部来自 @core/report/reportQuery,
 * **本文件不许再写第二处 if**(2026-10-20 事故就是这么来的)。
 *
 * 与 openQueryDialog 的分工:
 *   · load() / 刷新 / 后台重登只调本函数让弹窗"亮着",**绝不碰用户已填的条件** ——
 *     重复弹窗的直观感受就是"弹窗关了又弹、刚才填的仓库存货没了";
 *   · 只有用户主动点「查询」按钮或首次进入本面板,才重置条件并带默认日期区间。
 *
 * @param {boolean} fresh true = 首次进入本面板(重置条件草稿 + 默认区间);false = 仅仅补弹窗
 * @returns {boolean} 是否真的开了弹窗(调用方据此跳过列表取数)
 */
function openReportQueryIfNeeded(fresh = false) {
  if (!shouldAutoOpenReportQuery({
    enabled: reportQueryDialog.value,
    panelCode: String(panelCode.value || ''),
    hasApplied: rqdDone.value,
    dialogVisible: queryDialogVisible.value,
    alreadyAutoOpened: rqdAutoOpened.value,
  }) || rqdOpening.value) return false
  rqdOpening.value = true
  rqdAutoOpened.value = true // 每次进入面板最多自动弹一次(见 ref 注释:防"关了又弹"的竞态)
  if (fresh) openQueryDialog()
  // 日期段必填:没填过就给「本月初 → 今天」,否则用户得先点两次日期才查得动(T+ 报表同款)
  ensureReportRange()
  // 级联面板(台账/状况表):联动选项还没拉过就补一次(供弹窗里 仓库↔存货 互相收窄/置灰)。
  // ⚠ 2026-10-20 修:这里原写成 `ledgerRefOptions`(不存在的名字)⇒ 台账一进面板就抛
  //   ReferenceError: ledgerRefOptions is not defined,整页渲染中断(实测弹窗与列表全空)。
  //   两个选项 ref 的真名是 ledgerWhOptions / ledgerItemOptions;任一为空即视为"没拉过"。
  if (isCascadePanel.value && !ledgerWhOptions.value.length && !ledgerItemOptions.value.length) loadLedgerRefOptions()
  queryDialogVisible.value = true
  return true
}

function openQueryRef(qr, context = 'page') {
  // 台账/库存状况(2026-09-28):弹窗里选「存货」且已选仓库 → 候选按「该仓有流水」收窄。
  // 注入数组型 filter{存货编码:[…]}(engine.queryRefRows 对数组 filter 在展平后的档案行上逐行精确匹配,
  // 不会误发给后端当查询条件);按编码收窄(名称重名/改名不影响);该仓无任何有流水的档案存货时不收窄(不给空清单)。
  // 按**编码**而非名称:存货档案重名严重(「端盖」24 码、「PP棉」18 码),按名称会把
  // 同名异码整批放进候选,用户分不清哪个有流水 —— 编码唯一,收窄后一码一物(单一性)。
  if (context === 'dialog' && isCascadePanel.value && headerFieldKey(qr) === '存货' && queryDraft['仓库']) {
    const codes = ledgerItemOptions.value.map((o) => o.code).filter(Boolean)
    if (codes.length) qr = { ...qr, filter: { ...(qr.filter || {}), 存货编码: codes } }
  }
  queryRefField.value = qr
  queryRefContext.value = context
  queryRefVisible.value = true
}

function clearQueryRef(qr, context = 'page') {
  const key = headerFieldKey(qr)
  if (context === 'dialog') {
    delete queryDraft[key]
    // 编码与名称成对清理(台账/状况表绑码)
    if (isCascadePanel.value && key === '仓库') delete queryDraft['_whCode']
    if (isCascadePanel.value && key === '存货') delete queryDraft['_itemCode']
    return
  }
  // 「输入即查」现场(2026-11-13):清空 = 删条件 + 摘 `_fuzzy` 标记 + 同步清掉输入框草稿文本
  if (queryInputRef.value) {
    clearField(condition, key)
    delete queryInputText[key]
  } else {
    delete condition[key]
  }
  search()
}

function onQueryRefConfirm(rows) {
  const field = queryRefField.value
  const row = rows?.[0]
  if (!field || !row) return
  const ref = field.ref && typeof field.ref === 'object' ? field.ref : field
  const valueField = ref.field || ref.refField || ref.display || ref.displayField || headerFieldKey(field)
  const target = queryRefContext.value === 'dialog' ? queryDraft : condition
  const fieldKey = headerFieldKey(field)
  const pickedValue = row[valueField] ?? ''
  target[fieldKey] = pickedValue
  // 「输入即查」现场(2026-11-13):放大镜里精确选中 = 选的是一个实体 ⇒ 写编码、摘掉该字段的 `_fuzzy`
  // (后端回到等值匹配),并把编码回显到输入框(输入框文本与 condition 分开维护)。
  if (queryRefContext.value === 'page' && queryInputRef.value) {
    applyPicked(condition, fieldKey, pickedValue)
    setQueryInputText(fieldKey, pickedValue)
  }
  // 台账/状况表:参照行携带编码,选中即绑码(_whCode/_itemCode)——查询条件按编码过滤,名称仅回显
  if (queryRefContext.value === 'dialog' && isCascadePanel.value) {
    const key = headerFieldKey(field)
    if (key === '仓库') {
      const c = row['仓库编码']
      queryDraft['_whCode'] = c ? String(c).trim() : ''
    }
    if (key === '存货') {
      const c = row['存货编码']
      queryDraft['_itemCode'] = c ? String(c).trim() : ''
    }
  }
  queryRefVisible.value = false
  queryRefField.value = null
  // 台账/库存状况:弹窗选了 仓库 或 存货 都重拉联动——选仓后存货候选按新仓收窄(旧存货失效被清);
  // 选存货后该存货无流水的仓置灰(当前仓无此存货流水则清仓)。补上了旧版「参照弹窗选仓不联动」的缺口。
  if (queryRefContext.value === 'dialog' && isCascadePanel.value && ['仓库', '存货'].includes(headerFieldKey(field))) {
    const isWh = headerFieldKey(field) === '仓库'
    loadLedgerRefOptions(isWh ? { keepWh: true, keepItem: false } : { keepWh: false, keepItem: true })
  }
  if (queryRefContext.value === 'page') search()
}

function applyHeaderQuery() {
  // 待检验目录（自制）(2026-12-05):singleDoc 纸张目录 —— 查询条件不进服务端(只会命中原单、返回全部行),
  // 而是交给纸面在**本单的行里定位**。必须先 await:上一版(来料 2026-11-12)漏 await 拿到 Promise,
  // 命中数恒判为 0、永远弹「没有匹配的行」(当时实测踩过)。
  return applyHeaderQueryAsync()
}

async function applyHeaderQueryAsync() {
  // 查询弹窗面板:单据日期(区间)必填;台账加验 仓库/存货 必填(单一仓库的一种存货)
  // 判据在 @core/report/reportQuery.validateReportQuery(单测钉死),这里只映射提示文案。
  if (reportQueryDialog.value) {
    const v = validateReportQuery({
      panelCode: panelCode.value,
      range: rqdRange.value,
      wh: queryDraft['仓库'],
      item: queryDraft['存货'],
    })
    if (!v.ok) {
      ElMessage.warning(v.reason === 'whItem'
        ? tt('库存台账需选择一个仓库和一种存货')
        : tt('请填写单据日期'))
      return
    }
    // 区间落到条件上:后端按 期次(汇总)/单据日期(台账) 闭区间过滤,见 QueryService
    const [ds, de] = rqdRange.value
    queryDraft['开始日期'] = ds
    queryDraft['结束日期'] = de
  }
  Object.keys(condition).forEach((key) => delete condition[key])
  // 控制键(`_whCode`/`_itemCode`/`_whCodes`…)必须原样带上:它们是台账按**编码**精确过滤的唯一来源,
  // 而 cleanCondition 只负责去空值(不再顺手丢掉 `_` 开头 —— 否则台账查出来永远是"期初+期末两行")。
  for (const [key, value] of Object.entries(cleanReportCondition(queryDraft))) condition[key] = value
  // 「输入即查」现场(2026-11-13):条件被整套替换(应用查询方案/弹窗查询)⇒ 输入框按新条件重新回显
  syncQueryInputText()
  // 内联查询区日期段跟着新条件回显(2026-11-18;非日期段面板/无区间时 = 清空)
  syncPageDateRange()
  // 高级筛选定格为「生效中」:报表/单据面板随本次查询 POST 给后端全表过滤(分页/导出口径一致;
  // 单据面板 2026-09-24 起同样服务端化);档案面板仍是前端过滤。
  // 日期范围(起/止)在此并入(ge/le 两条),不占可见条件行。
  const act = (list) => list.filter((f) => f.field && (f.op === 'empty' || f.op === 'notEmpty' || String(f.value ?? '').trim() !== ''))
  activeAdvFilters.value = act(effectiveAdvFilters.value)
  rqdDone.value = true // 已通过弹窗查询(此后关闭弹窗不再退页;后台 load 也不再自动弹窗)
  rqdOpening.value = false
  queryDialogVisible.value = false
  if (rowLocatePanel.value && approvalSheetRef.value?.applyLocate) {
    let n = 0
    try {
      n = await approvalSheetRef.value.applyLocate(condition)
    } catch { n = 0 }
    if (n > 0) ElMessage.success(tt('已定位') + ' ' + n + ' ' + tt('行'))
    else ElMessage.warning(tt('没有匹配的行，点上面的「清除定位」看全部待检验行'))
    return
  }
  search()
}

// ---- 查询方案:保存当前条件(表头+高级筛选)为命名方案,供下次调用/维护 ----
const planManageVisible = ref(false)
const selectedPlan = ref('')
const queryPlans = ref([])

function plansKey() {
  return `mes_query_plans_${panelCode.value}`
}
function loadPlans() {
  try {
    queryPlans.value = JSON.parse(localStorage.getItem(plansKey()) || '[]')
  } catch { queryPlans.value = [] }
}
function persistPlans() {
  try { localStorage.setItem(plansKey(), JSON.stringify(queryPlans.value)) } catch { /* ignore */ }
}

/** 将当前弹窗条件(表头草稿 + 高级筛选)存为方案。 */
async function saveCurrentPlan() {
  const adv = advFilters.value.filter((f) => f.field && (f.op === 'empty' || f.op === 'notEmpty' || String(f.value ?? '').trim() !== ''))
  const cond = {}
  for (const [k, v] of Object.entries(queryDraft)) {
    if (v !== undefined && v !== null && String(v) !== '') cond[k] = v
  }
  if (!adv.length && !Object.keys(cond).length) {
    ElMessage.warning(tt('当前没有可保存的查询条件'))
    return
  }
  try {
    const { value } = await ElMessageBox.prompt(tt('请输入方案名称'), tt('保存查询方案'), {
      confirmButtonText: tt('保存'), cancelButtonText: tt('取消'),
      inputValidator: (v) => (v && v.trim() ? true : tt('方案名称不能为空')),
    })
    const name = String(value).trim()
    const exists = queryPlans.value.find((p) => p.name === name)
    const plan = { name, condition: { ...cond }, advFilters: JSON.parse(JSON.stringify(adv)), dateFrom: dateFrom.value, dateTo: dateTo.value, updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') }
    if (exists) Object.assign(exists, plan)
    else queryPlans.value.push(plan)
    persistPlans()
    selectedPlan.value = name
    ElMessage.success(tt('查询方案已保存'))
  } catch { /* 取消 */ }
}

/** 调用方案:填充表头草稿与高级筛选(不自动执行,由用户点击查询)。 */
function applyPlan(name) {
  const plan = queryPlans.value.find((p) => p.name === name)
  if (!plan) return
  Object.keys(queryDraft).forEach((k) => delete queryDraft[k])
  Object.assign(queryDraft, plan.condition || {})
  advFilters.value = JSON.parse(JSON.stringify(plan.advFilters || []))
  dateFrom.value = plan.dateFrom || ''
  dateTo.value = plan.dateTo || ''
}

/** 维护操作:更新(以当前弹窗条件覆盖同名方案)/重命名/删除。 */
function updatePlan(name) {
  const plan = queryPlans.value.find((p) => p.name === name)
  if (!plan) return
  const adv = advFilters.value.filter((f) => f.field && (f.op === 'empty' || f.op === 'notEmpty' || String(f.value ?? '').trim() !== ''))
  const cond = {}
  for (const [k, v] of Object.entries(queryDraft)) {
    if (v !== undefined && v !== null && String(v) !== '') cond[k] = v
  }
  plan.condition = cond
  plan.advFilters = JSON.parse(JSON.stringify(adv))
  plan.updatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ')
  persistPlans()
  ElMessage.success(tt('查询方案已更新'))
}
async function renamePlan(name) {
  const plan = queryPlans.value.find((p) => p.name === name)
  if (!plan) return
  try {
    const { value } = await ElMessageBox.prompt(tt('请输入方案名称'), tt('重命名方案'), {
      confirmButtonText: tt('确定'), cancelButtonText: tt('取消'),
      inputValue: plan.name,
      inputValidator: (v) => (v && v.trim() ? true : tt('方案名称不能为空')),
    })
    plan.name = String(value).trim()
    if (selectedPlan.value === name) selectedPlan.value = plan.name
    persistPlans()
  } catch { /* 取消 */ }
}
function deletePlan(name) {
  const idx = queryPlans.value.findIndex((p) => p.name === name)
  if (idx >= 0) queryPlans.value.splice(idx, 1)
  if (selectedPlan.value === name) selectedPlan.value = ''
  persistPlans()
}
function planSummary(plan) {
  const parts = []
  const condKeys = Object.keys(plan.condition || {})
  if (condKeys.length) parts.push(condKeys.slice(0, 3).join('、') + (condKeys.length > 3 ? ` …×${condKeys.length}` : ''))
  if ((plan.advFilters || []).length) parts.push(`${tt('高级筛选')}×${plan.advFilters.length}`)
  if (plan.dateFrom || plan.dateTo) parts.push(`${tt('日期范围')} ${plan.dateFrom || ''}~${plan.dateTo || ''}`)
  return parts.join(' + ') || '-'
}

function clearQueryConditions() {
  Object.keys(queryDraft).forEach((key) => delete queryDraft[key])
  Object.keys(condition).forEach((key) => delete condition[key])
  syncQueryInputText() // 「输入即查」输入框草稿一并清空(condition 已空 ⇒ 回显为空)
  syncPageDateRange() // 内联查询区日期段跟着清空(2026-11-18)
  rqdRange.value = [] // 弹窗面板:单据日期区间一并重置
  advFilters.value = []
  dateFrom.value = ''
  dateTo.value = ''
  activeAdvFilters.value = []
  reportKeyword.value = ''
  query.keyword = ''
  queryDialogVisible.value = false
  rqdOpening.value = false
}

function resetHeaderQuery() {
  clearQueryConditions()
  search()
}

// 仅在明确换单或新增时移除挡住目标单据的旧条件。账套、供应商和检验范围仍由 load 派生。
function clearDocFilters() {
  clearQueryConditions()
  docQueryNo.value = ''
  docQueryRange.value = null
  fuzzyRows.value = [{ field: '', value: '' }]
  fuzzyApplied.value = null
  fuzzySearched.value = false
  fuzzyMode.value = false
  if (fuzzyPrevPageSize !== null) query.pageSize = fuzzyPrevPageSize
  fuzzyPrevPageSize = null
  query.pageNo = 1
}

const qOptCache = new Map()
function qOptions(qr) {
  const key = panelCode.value + '|' + qr.dataName
  if (!qOptCache.has(key)) qOptCache.set(key, (qr.options || engine.fieldOptions(qr)).map((o) => typeof o === 'object' ? o : ({ value: o, label: o })))
  return qOptCache.get(key)
}

/* ══════════ 出货检验明细表(QC_*_INSP_DETAIL):单号列可点跳转 ══════════
 * 用户口径(2026-11-23):「实现点击对应的单号可以转到对应的单据」(红框圈住「工单号」列)。
 *   · 单据编号 → 该行所属的出货检验单(/panelx/list/<面板>?docNo=<单号>,与检验数据记录明细表同款);
 *   · 工单号   → 生产工单页(/prod/plan/workOrderList?keyword=<工单号>&focus=<工单行id>),
 *                与「生产工序进度看板」点整行同款:定位该工单行 + 打开追溯。
 * 哪些列算链接、跳去哪、权限够不够,全在 @core/qc/qcInspDetailLinks(纯函数,有单测);
 * 这里只做「判定 → 提示 → 发路由」。没权限/空单号一律只提示,不发路由(免得多跑一趟必然被拒的跳转)。
 */
/** 该列要不要渲染成链接('' = 普通单元格) */
function reportLinkKind(prop) {
  return detailLinkKind(panelCode.value, prop)
}

/** 点单号 → 打开对应单据(出货检验单 / 生产工单行) */
function openReportLink(row, prop) {
  const kind = reportLinkKind(prop)
  if (!kind) return
  const no = String(row?.[prop] ?? '').trim()
  if (!no) return
  // 面板权限判定用 isAdmin + visiblePanels;页面权限用 isAdmin + pagePerms(两个判据各取所需,
  // 与导航/看板/生产工序进度看板跳转同一真源,见 @core/auth/panelAccess)。
  const permUser = {
    isAdmin: user.isAdmin,
    visiblePanels: user.visiblePanels,
    pagePerms: user.pagePerms,
  }
  const target = kind === 'workOrder'
    ? workOrderJumpTarget(permUser, no, row?.[LINK_WO_LINE_COL])
    : docJumpTarget(permUser, panelCode.value, no)
  if (!target.ok) {
    if (target.reason === 'no-permission') {
      ElMessage.warning(tt('无查看该面板的权限') + ':' + tt(kind === 'workOrder' ? '生产工单' : target.title))
    }
    return
  }
  router.push({ path: target.path, query: target.query })
}

function reportLeaf(column) {
  const field = fieldDefOf(column)
  // 「数值」也要按数值列处理(2026-11-20):报工数量在 yj_field 里 data_type=数值,
  // 旧判据只认 小数/整数 ⇒ 报表列左对齐、导出 Excel 也当文本(不能直接求和/右对齐)。
  const numeric = ['小数', '整数', '数值'].includes(field.dataType)
  const width = reportColW(field, column)
  // 撞到上限 ⇒ 内容比列还长(长段落):关掉省略号,让单元格换行把全文显示出来
  return { prop: column, label: column, width, align: numeric ? 'right' : 'left', wrap: needsWrap(width) }
}

async function reportPage(pageNo) {
  const target = Math.max(1, Math.min(pageNo, reportPageCount.value))
  if (target === query.pageNo) return
  query.pageNo = target
  if (workRows.all.value) return
  await load()
}

function exportReport() {
  const columns = reportColumns.value
  const esc = (value) => {
    const text = String(value ?? '')
    return /[",\n\t]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
  }
  const csv = '\ufeff' + columns.map(esc).join(',') + '\n' + list.value.map((row) => columns.map((column) => esc(row[column])).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${panelName.value}-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
  ElMessage.success('已导出当前页 ' + list.value.length + ' 条数据')
}

/** 单据明细导出:当前 A 区活动页签(明细/汇总视图均可)导出 CSV(PANDA 打印组·导出) */
function exportDetail() {
  const blk = blocks.value.find((b) => b.id === 'A')
  if (!blk) return ElMessage.warning('该面板无可导出的明细')
  const cols = blockCols(blk)
  const rows = blockData(blk)
  if (!rows.length) return ElMessage.warning('当前单据无明细可导出')
  const esc = (value) => {
    const text = String(value ?? '')
    return /[",\n\t]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
  }
  const csv = '﻿' + cols.map(col => esc(col.label)).join(',') + '\n'
    + rows.map((row) => cols.map((col) => esc(detailExportValue(row, col.prop))).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${panelName.value}-${current.value?.['编号'] || current.value?.['单据编号'] || ''}-${tab.label || '明细'}.csv`
  link.click()
  URL.revokeObjectURL(url)
  ElMessage.success('已导出明细 ' + rows.length + ' 行')
}

// 底部备注（可编辑，绑定当前单据）
const remarkText = computed({
  get: () => cur.value['备注'] ?? '',
  set: (v) => {
    if (cur.value && Object.keys(cur.value).length) cur.value['备注'] = v
  },
})

// ---------- 配置与按钮 ----------
async function loadCrg() {
  if (cfgCache.value) return cfgCache.value
  // ⚠ 用**本实例**的面板码取配置:旧实例里迟到的请求若读全局 panelCode,会拿到新面板的配置
  //   ⇒ 把自己那条页签改成新面板的名字(页签栏 入库↔暂收单 互相改名,2026-11-30 现场)
  const code = ownPanelCode.value || panelCode.value
  const cfg = await engine.getPanelConfig(code)
  if (!cfg) return cfg
  cfgCache.value = cfg
  const tp = cfg?.metadata?.panelPageDto?.tablePages?.[0]
  panelName.value = code === 'QC_INSP'
    ? (routeProps.selfInspection ? tt('来料检验单（自制）') : tt('来料检验单（外部来料）'))
    : cfg?.metadata?.panelName || code
  // 页面标题 = 真实面板名（路由 meta.title 是通用占位，配置加载后覆盖）
  // ⚠ 只在前台时改:后台实例改 document.title 会把浏览器标签页也带去别的面板名(2026-11-30)
  if (isFrontPage()) document.title = panelName.value + ' · YINJIA-MES'
  // 页签标题同步（生单直接跳转/页签替换后显示真实面板名）——**只改本实例那条页签**:
  //   按 route.path 找会把"当前打开的那张单"改成自己的名字(页签名在 入库/暂收单 之间跳)
  if (isFrontPage()) {
    const curTab = tabs.tabs.find((x) => x.path === ownPath.value)
    if (curTab) curTab.title = panelName.value
  }
  queryFields.value = tp?.queryFields || []
  // 参照字段动态模式检查(≤20 弹窗,>20 下拉):并行判定全部参照字段
  const allRefFields = [...(queryFields.value || []), ...(headerFields.value || [])].filter(isReferenceField)
  for (const rf of allRefFields) checkRefMode(rf, headerFieldKey(rf))
  // 面板可配置每页条数（如档案类大列表 pageSize=100），未配置时保持默认 20；
  // 带左栏「单据选择」的面板一律 RAIL_PAGE_SIZE(50):左栏翻页条按"整页 50 条"翻
  const wantSize = DOC_RAIL_PANELS[panelCode.value] ? RAIL_PAGE_SIZE : (tp?.pageSize || 0)
  if (wantSize && query.pageSize !== wantSize) {
    query.pageSize = wantSize
    query.pageNo = 1
  }
  // 档案面板的显示分页(pagedBlockRows/archSlice)同样取面板配置 —— 2026-09-28 修:
  //   此前 archPageSize 硬编码 50,而 yj_panel.page_size 对档案面板**完全无效**
  //   (queryArchive 忽略 pageSize 全量返回,显示走 archPageSize)⇒ 元数据误导,
  //   且宽表(如商品 55 列 × 50 行 = 2800 单元格 / 1.7 万 DOM)没有"少渲染"的旋钮。
  //   现在按配置走:宽表把 yj_panel.page_size 调到 25,单页渲染量与切换耗时直接减半。
  if (singleDocMode.value) {
    const archWant = Number(tp?.pageSize) || 50
    if (archPageSize.value !== archWant) {
      archPageSize.value = archWant
      archPage.value = 1
    }
  }
  gridTabs.value = tp?.gridTabs || []
  groups.value = filterGroups(ensureScanFillAction(
    cfg?.metadata?.buttonGroups,
    cfg?.metadata,
  ))
  // 字段管理(动态字段):没有该面板「自定义字段」权限的角色隐藏入口。
  // 2026-10-09 用户口径:不再是「仅管理员」——权限来自组织架构 →「角色与面板权限」勾的
  // 「自定义字段」列(管理员恒可);服务端真闸门 = PanelPermissionService.requireFieldConfig。
  // (flat 面板后端不注入该入口)
  if (!canConfigFields(user, panelCode.value)) {
    groups.value = groups.value.map((g) => ({ ...g, actions: (g.actions || []).filter((a) => a !== '字段管理') }))
  }
  // ERP集成只读(2026-10-18 用户口径「不可以进行任何人为操作,不可以新增保存删除」):
  // 这些面板的数据由金蝶接口同步写入,界面只留纯浏览动作。服务端同口径闸门 =
  // PanelPermissionService.requireReadonlyAllowed(连管理员也不给写),这里只是把按钮摘掉,不留"点了才报错"。
  if (READONLY_PANELS.includes(panelCode.value)) {
    groups.value = groups.value
      .map((g) => ({ ...g, actions: (g.actions || []).filter((a) => READONLY_ACTIONS.includes(a)) }))
      .filter((g) => (g.actions || []).length > 0)
  }
  // 管理员专属面板(字段管理/数据字典):非管理员只剩浏览动作,避免"点了才报 403"
  if (ADMIN_ONLY_PANELS.includes(panelCode.value) && user.isAdmin !== true) {
    groups.value = groups.value
      .map((g) => ({ ...g, actions: (g.actions || []).filter((a) => READONLY_ACTIONS.includes(a)) }))
      .filter((g) => (g.actions || []).length > 0)
  }
  // 供应商门户(2026-10-25 用户口径「前端要与采购订单一致,只是显示和权限不一样」):
  // 同一份采购订单面板,供应商账号进来只留**浏览动作**——
  // 新增/保存/删除/审核/生单/转ERP/导入 等写动作全部摘掉。
  //
  // ⚠ 三个坑(2026-10-25 实测踩过,改这里前必读):
  //   ① 按钮组对象的字段名是 **`name`**(不是 title)—— 写成 g.title 会让每一组都判定"不在白名单",
  //      工具栏整条被清空。
  //   ② 工具栏**按组名渲染**(「打印 ▼」),组内动作才是真正执行的东西:采购订单/供应商采购打印的
  //      「打印」组里是 打印采购订单 / 预览 / 导出 / 打印订单无金额 / 打印材料码 —— **没有字面量「打印」**。
  //      若按 READONLY_ACTIONS 过滤动作,这组会被剥成空组 ⇒ 主按钮变成组名、点了什么也不发生
  //      (实测:点「打印」无窗口、无请求、无报错)。
  //   ③ 故这里按**动作语义**判:打印/预览/导出族一律放行,其余只留 READONLY_ACTIONS 白名单。
  //      合单送货单(2026-12-07)同属打印族 —— 漏登记 ⇒ 供应商/只读副本面板的「打印 ▼」里
  //      看不到这颗新入口(服务端已下发,前端自己筛掉了)。
  const PRINT_FAMILY = ['打印采购订单', '打印订单无金额', '合单送货单', '打印材料码', '打印', '预览', '导出', '导出报表']
  const isReadonlyAction = (a) => READONLY_ACTIONS.includes(a) || PRINT_FAMILY.includes(a)
  if (supplierReadonly.value) {
    groups.value = groups.value
      .map((g) => {
        const groupOk = READONLY_ACTIONS.includes(g.name || '') || g.name === '打印'
        const actions = (g.actions || []).filter(isReadonlyAction)
        if (!groupOk && actions.length === 0) return null
        return { ...g, actions }
      })
      .filter(Boolean)
  }
  return cfg
}



function isDisabled(action) {
  if (isProdMold.value && ['新增', '新增流程', '新建', '保存新增'].includes(action)) {
    return !canAddRowsHere.value || loading.value || inlineSaving.value || !draftEditable.value
  }
  if (blockedSelfAction(action)) return true
  if (localPaper.value && ['删除', '删除单据', '复制单据'].includes(action)) return true
  if (productDraftReadOnly.value && ['删除', '删除单据', '审核', '提交审批', '扫描填单', '保存', '保存为草稿', '保存新增'].includes(action)) return true
  const st = current.value?.['单据状态']
  // 转ERP 正在推送中(连金蝶,十几秒很常见):这一次没结束前不许再点 —— 重复点击 = 重复入库
  if (erpClickBlocked(action, erpPushing.value)) return true
  const map = {
    新增: false, // 单单据面板新增按钮不置灰
    删除: !current.value,
    审核: !current.value || !['草稿', '修改中'].includes(st) || isDirectAuditBlocked.value,
    // 跳检审核(2026-12-09):与直审同一状态口径(草稿/修改中),另要求面板是来料检验单。
    跳检审核: !current.value || String(panelCode.value) !== 'QC_INSP'
      || !['草稿', '修改中'].includes(st) || isDirectAuditBlocked.value,
    // 反审核(弃审):后端 ButtonService.unaudit 接受「已审核/已归档」(变更单另接受「已生效」),
    // 前端置灰口径必须与之一致 —— 否则文书归档面板归档后按钮永远点不动(用户口径 2026-10-16)
    弃审: !current.value || !['已审核', '已归档', '已生效'].includes(st),
    中止执行: !current.value || !['已审核', '生产中', '已完工'].includes(st),
    整单中止: !current.value || !['已审核', '生产中', '已完工'].includes(st),
    草稿: !current.value || st !== '已中止',
    取消中止: !current.value || st !== '已中止',
    // 「修改」两套语义,按面板分流(与后端 ButtonService 的 case "修改" 同源):
    //   · 自助维护型(物料清单 WLBOM):已归档/已审核 → 退回草稿(2026-10-29 用户口径)
    //   · 检验目录(QC_CATALOG):已审核/生产中/已完工 → 回弹「正在检验中」
    修改: isSelfMaintainedPanel.value
      ? (!current.value || !['已归档', '已审核'].includes(st))
      : (!current.value || !['已审核', '生产中', '已完工'].includes(st)),
    审批情况: false,
    撤回审批: !showWithdraw.value || withdrawing.value,
    提交审批: !current.value || (st !== '草稿' && st !== '修改中'),
    审批通过: !current.value || !IN_APPROVAL.includes(st)
      // 编制与审批分离:提交人不能点**一级**审批通过(后端必拒)。只管「审批中」这一档 ——
      // 「待二级审批」时如果被一级选成了二级审核人,本人签核是允许的(后端 approveSecond 只认 l2_approver)。
      || (st === '审批中' && iAmCurSubmitter.value)
      // 产品变更申请表「待批准」节点：只有 admin（按钮本身对非 admin 不渲染，这里再兜一道）。
      || (changeFinalStage.value && user.isAdmin !== true),
    审批驳回: !current.value || !IN_APPROVAL.includes(st),
   驳回审批: !current.value || !IN_APPROVAL.includes(st),
    // 卡死单据出口(2026-09-11):撤回删除/修改申请仅在对应申请态可点
    撤回删除申请: !current.value || st !== '删除申请中',
    撤回修改申请: !current.value || st !== '修改申请中',
    // 2026-11-11：已生效/已归档时，会签人仍可「填本部门那一行」并保存（changeDeptFillOpen）
    // 2026-11-24：会签中同样放开（changeSignoffFillOpen）—— 只放「保存」这一个动作，
    //   保存为草稿/保存新增仍按原口径（草稿才有意义）。
    保存: (!draftEditable.value && !changeRowEditOpen.value) || inlineSaving.value,
    保存为草稿: !draftEditable.value || inlineSaving.value,
    保存新增: !draftEditable.value || inlineSaving.value,
    扫描填单: reportMode.value,
    // 多仓库入库(2026-11-17 用户口径:工具栏一颗按钮 → 和生单一样的界面,每行 ▾ 展开仓库子行):
    // 只有"已保存的草稿"可拆 —— 拆行按行 id 动库,未保存的修改会让界面与库不一致
    仓位分单: !current.value || !['已审核','已归档','已生效'].includes(st) ||
      String(current.value['是否已转ERP'] || '') !== '是' || !current.value['ERP单号'],
    多仓库入库: !current.value || st !== '草稿' || !draftEditable.value || inlineSaving.value,
    // PANDA 工具栏动作(列表页语义)
    复制: !current.value,            // 整单复制=另存为一张新草稿
    // 复制单据(2026-11-23,只有 4 张单据):只要有选中单就能点 —— **任何状态都可复制**
    // (已归档正是主要场景),不按单据状态/是否可编辑置灰;真闸门在服务端(存在性 + 未作废 + 新增权限)。
    复制单据: !current.value,
    放弃: false,                     // 丢弃内联草稿修改,恢复最近一次保存
    打印: false, 预览: false, 导出: false,
    发送邮件: false, 退出: false, 表格调整: false, 分类管理: false, 表头调整: false,
    二维码标签: false, // 档案工具栏动作:是否可点由前端勾选数提示兜底,不按单据状态置灰
    // 生成出厂检验报告(2026-11-01,销售出库单):**不是 T+ 生单**——它只按勾选的出库明细建报告草稿,
    // 后端 generate 不校验出库单状态(草稿/已审核都能建),故必须在此显式登记,否则会落进下面
    // 「所有『生成XX』仅已审核可用」的兜底而被错误置灰(出库单还是草稿时用户就点不动了)。
    // 只要选中一张单据即可点(单号判空见 openOqcPicker)。
    生成出厂检验报告: !current.value,
  }
  // 灰色占位动作(后端 metadata.disabledActions:选单无流转来源/生单无实现链路)恒置灰,点击忽略
  if (map[action] === undefined && (cfgCache.value?.metadata?.disabledActions || []).includes(action)) {
    return true
  }
  // 2026-08-25：所有「生成XX」生单按钮统一仅已审核可用（对齐 T+：已审核才能选择生单）
  // 2026-09-20：去掉残留的「生产中」档 —— 状态推导里不存在该档(全库无此值),
  // 而后端 PushGenerateHandler 只认「已审核」,留着会让 UI 亮着却被后端拒(口径:选单/生单只能已审核)
  if (map[action] === undefined && action.startsWith('生成')) {
    return !current.value || st !== '已审核'
  }
  return map[action] === true
}

/** 保存类动作:禁用原因由 draftEditable(见 :3363)逐档解释 */
const EDIT_ACTIONS = ['保存', '保存为草稿', '保存新增']

/**
 * 灰按钮「为什么不能点」的唯一文案来源(2026-10-13 用户报障「点的是『保存为草稿』,
 * 但也不能编辑」——原来 isDisabled 命中就静默 return,界面上毫无反馈,用户只能理解成
 * "保存了草稿也不给编辑")。
 *
 * ⚠ 纯解释:判据全部读既有 computed / 当前单据状态,**既不新增也不放松任何门禁**——
 *   能不能编辑仍由 draftEditable 置灰、由服务端兜底,这里只把既有判定翻译成人话。
 *   文案口径与侧栏 :310-320 完全一致(受控文件/规格书分发两句直接复用),不另起一套说法。
 */
function disabledReason(action) {
  if (isProdMold.value && !canAddRowsHere.value && ['新增', '新增流程', '新建', '保存新增'].includes(action)) return tt('没有新增权限')
  if (localPaper.value && ['删除', '删除单据', '复制单据'].includes(action)) return tt('请先保存当前单据的修改')
  if (productDraftReadOnly.value) return editHint.value
  const st = current.value?.['单据状态']
  const stText = st ? tt(String(st)) : tt('未知')
  if (inlineSaving.value) return tt('正在保存，请稍候')
  // 转ERP 推送中:说清"正在推,别重复点"(否则只是灰着,用户以为按钮坏了)
  if (erpClickBlocked(action, erpPushing.value)) return tt(ERP_BUSY_KEY)
  if (action === '扫描填单' && reportMode.value) return tt('报表为只读，不可编辑')
  if (!current.value) return tt('请先选择一张单据')
  // 保存类:draftEditable 为假的四种成因,按优先级逐档说清
  if (EDIT_ACTIONS.includes(action)) {
    if (reportMode.value) return tt('报表为只读，不可编辑')
    if (specAssignBlocked.value) {
      const owner = specDocAssign.value?.ownerName || specDocAssign.value?.owner || ''
      return tt('该规格书已分发：仅责任人、总负责人或管理员可保存/申请修改/删除')
        + (owner ? '（' + tt('责任人') + '：' + owner + '）' : '')
    }
    if (devFileBlocked.value) {
      const owner = devFileGate.value?.ownerName
      return owner
        ? tt('本文件责任人') + '：' + owner + '（' + tt('除表单负责人之外只读') + '）'
        : tt('尚未分发责任人') + '：' + tt('请先在产品信息表点「分发责任人」')
    }
    return tt('单据状态') + '：' + stText + '，' + tt('仅草稿可编辑')
  }
  // 灰色占位动作(后端 metadata.disabledActions:选单无流转来源/生单无实现链路),与状态无关
  if ((cfgCache.value?.metadata?.disabledActions || []).includes(action)) return tt('该动作当前没有可用的来源单据')
  // 直接「审核」(2026-11-13):三种点不动的原因逐个说清,别让用户对着灰按钮猜
  if (action === DIRECT_AUDIT_ACTION) {
    if (panelCode.value === 'RD_SAMPLE_EXT') return tt('请先提交审批，在审批通过时回填配方及工艺要求')
    if (isDirectAuditBlocked.value) return tt('该单走两级审批：请用「提交审批」→「审批通过」逐级签核，不能直接审核')
    if (IN_APPROVAL.includes(st)) return tt('该单已提交审批：请用「审批通过」完成审批，不能再点「审核」')
    if (iAmDraftAuthor.value) return tt('本单由你填写：按「编制与审批分离」不能自己审核（未授「本人自审」），请用「提交审批」→「审批通过」由他人审批')
    return tt('单据状态') + '：' + stText + '，' + tt('仅草稿可审核')
  }
  // 跳检审核(2026-12-09):状态口径与直审一致,把原因翻成同款人话
  if (action === SKIP_INSPECT_ACTION) {
    if (isDirectAuditBlocked.value) return tt('该单走两级审批：请用「提交审批」→「审批通过」逐级签核，不能跳检审核')
    if (IN_APPROVAL.includes(st)) return tt('该单已提交审批：请用「审批通过」完成审批，不能再跳检审核')
    if (iAmDraftAuthor.value) return tt('本单由你填写：按「编制与审批分离」不能自己审核（未授「本人自审」），请用「提交审批」→「审批通过」由他人审批')
    return tt('单据状态') + '：' + stText + '，' + tt('仅草稿可跳检审核')
  }
  // 产品变更申请表「待批准」：最终批准/驳回只有 admin
  if (action === '审批通过' && changeFinalStage.value && user.isAdmin !== true) {
    return tt('仅管理员可执行最终批准')
  }
  // 编制与审批分离:提交人自己点一级「审批通过」= 后端必拒(实测 403),这里把原因说在他点之前
  if (action === '审批通过' && st === '审批中' && iAmCurSubmitter.value) {
    return tt('本单由你提交：按「编制与审批分离」不能审批自己提交的单，请由他人完成一级审批')
  }
  // 生单按钮统一仅已审核可用(与上面「生成XX」同一句口径)
  if (action.startsWith('生成')) return tt('单据状态') + '：' + stText + '，' + tt('仅已审核可生单')
  return tt('单据状态') + '：' + stText + '，' + '「' + tt(action) + '」' + tt('不可用')
}

/** 防刷屏:同一句话 2s 内只弹一次(连点/手抖),ElMessage 再按内容合并成一条带计数 */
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

// 2026-10-15 用户口径:列表页**不再有**任何打开「整单卡片」的入口 ——
//   双击明细行(见 onDetailCellDblclick)与工具栏「修改」都曾走这里的 openForm() 弹 VoucherFormDialog,
//   两者连同 VoucherFormDialog 组件一并删除;单据数据一律在列表页原地内联编辑(草稿态)。

// 研发两张表的空白纸只存在于当前页签。首次保存或选定附件后才分配单号。
let rdEntry = ''
function setLocalRdPaper(row, dirty = false) {
  rdEntry = panelCode.value
  applyDocDefaults(panelCode.value, row, user, {
    isNew: true, today: todayStr(), headDefaults: cfgCache.value?.metadata?.headDefaults || null,
  })
  rdPaper.value = row
  curIdx.value = -1
  inlineDirtyFlag.value = dirty
  freshAdded.value = false
  freshAddedNo.value = ''
  markSavedSnapshot()
}
function newRdPaper() {
  setLocalRdPaper(localRdDraft(todayStr(), cfgCache.value?.detail?.tabs))
}
function copyUnsavedRd() {
  if (!productDraftReadOnly.value || !hasUnsavedChanges()) return
  const blank = localRdDraft(todayStr(), cfgCache.value?.detail?.tabs)
  setLocalRdPaper(copyRdInputs(cloneRow(cur.value), blank, attachKeys.value), true)
  ElMessage.info(tt('已复制填写内容，请核对编号并重新添加附件'))
}

// 按单号刷新，避免因排序或筛选改变而把另一张单的版本和输入混在一起。
async function refreshRdPaper({ panelCode: code, docNo: no, conclusionKey, submitted }, afterSave = false) {
  const original = cur.value
  const row = await fetchPreviewTarget(engine.queryFormDataList, code, no)
  if (panelCode.value !== code || cur.value !== original || docNoOf(original) !== no) return false
  if (!row) {
    if (isRdEditPanel(code)) rdEdit.conflict()
    ElMessage.warning(tt('未找到该单据（可能已作废或没有查看权限）'))
    return false
  }
  if (conclusionKey) {
    // SQL 把空白文本归一为空值，查询省略 NULL 键。保留非空结论的换行及首尾空格。
    const text = v => String(v ?? '').trim() ? String(v) : ''
    const expected = text(submitted[conclusionKey])
    if (expected !== text(original[conclusionKey]) || (Object.hasOwn(submitted, conclusionKey) && expected !== text(row[conclusionKey]))) {
      inlineDirtyFlag.value = true
      ElMessage.warning(tt('结论与保存结果不一致，已保留当前输入，请核对单据') + ' ' + no)
      return false
    }
  }
  if (!afterSave && hasUnsavedChanges()) return false
  if (curIdx.value === -1) {
    list.value = [original, ...list.value.filter(item => docNoOf(item) !== no)]
    curIdx.value = 0
    rdPaper.value = null
    total.value += 1
  }
  // 附件首次取号时保持组件绑定的行对象，上传结束仍能回写到同一张单。
  Object.assign(original, row)
  inlineDirtyFlag.value = false
  await nextTick()
  if (cur.value !== original) return false
  markSavedSnapshot()
  return true
}

async function directAdd() {
  if (isProdMold.value) return addMoldRow()
  const code = panelCode.value
  if (isRdEditPanel(code)) {
    if (!rdCanEdit.value) return ElMessage.warning(tt('没有编辑权限'))
    return guardPageAction(newRdPaper)
  }
  try {
    const formData = {}
    const res = await engine.callButton({ panelCode: panelCode.value, buttonName: '保存', formData, buttonParam: {} })
    if (code !== panelCode.value) return
    // ⚠ 先识别"HTTP 200 + body code≠200"这类错误体：engine.callButton 用的 unwrap() 不会抛，
    //   而是把整个 body 原样返回（服务端刻意不用 4xx，否则 axios 拦截器会当成登录失效把人踢下线，
    //   见 core/panel-engine.js unwrapStrict 的注释）。旧写法直接取 res['编号'] ⇒ undefined
    //   ⇒ 统一报成「新增失败：未返回单据编号」，把**无权限 / 必填缺失**等真实原因全吞掉了
    //   （2026-11-11 用户报「功能性滤效新增报错、其它面板也有新增不了」，实际原因被这句话掩盖）。
    if (res && typeof res === 'object' && res.code != null && res.code !== 200) {
      throw new Error(res.message || ('新增失败（code=' + res.code + '）'))
    }
    const no = res && (res['编号'] || res.formNo)
    if (!no) return ElMessage.error('新增失败：后端未返回单据编号（响应=' + JSON.stringify(res).slice(0, 120) + '）')
    // 标记必须先立:下面的 load() 刷新列表时 cur 就可能切到这张新草稿,文书默认值 watch 在
    // await 期间就会跑;标记晚设会被 isFreshAddedDoc() 判成 false,锁定字段(申请立项人/负责人)就带不出来
    if (code === patrolPanel && res.已存在) {
      // 已有日单不能沿用占位草稿标记，否则离开时可能撤掉其他人的记录。
      freshAdded.value = false
      freshAddedNo.value = ''
      clearFreshDraft(no)
      await openDocByNo(no)
      if (docNoOf(cur.value) !== no) return ElMessage.warning(tt('未找到单据') + ' ' + no)
      markSavedSnapshot()
      return ElMessage.info(tt('已打开当天巡线单') + ' ' + no)
    }
    freshAdded.value = true // 本次新增尚未成功保存过：离开守卫「不保存」时据此撤回整单
    freshAddedNo.value = no // 撤回只允许命中这张新建单
    markFreshDraft(no) // 持久化标记：刷新/重进后守卫仍能识别并撤回这张草稿
    // 旧筛选、分页和排序都可能让新单不在首行，按回执号定位。
    clearDocFilters()
    await openDocByNo(no)
    if (docNoOf(cur.value) !== no) return ElMessage.warning(tt('未找到单据') + ' ' + no)
    markSavedSnapshot()
    if (code === 'RD_SAMPLE_EXT') return ElMessage.success(tt('新增') + ' ' + panelName.value + ' ' + no)
    ElMessage.success(`已新增 ${panelName.value}-${no}，请在列表页填写并保存`)
  } catch (e) {
    const msg = engine.errMsg(e)
    ElMessage.error((code === patrolPanel ? patrolError(msg, tt) : draftError(msg, tt)) || tt('新增失败'))
  }
}

function openInitialPaper(code, focused) {
  if (!isRdEditPanel(code) || rdEntry === code) return
  rdEntry = code
  if (focused || docQueryNo.value || condition._docNo || tabDraftStash.has(code) || !rdCanEdit.value) return
  if (isFrontPage() && route.query.new) consumeNewQuery()
  newRdPaper()
}

// ============ 未保存离开守卫（开发规范 2026-09-01） ============
// 草稿态内联编辑存在未保存修改时离开本页（菜单切换/页签关闭/后退）弹窗三态：
// - 保存 → 走「保存」按钮路径(saveInlineDraft)落库后放行
// - 不保存 → 新增未保存过的撤回整单（走「删除」按钮路径：软删作废，
//   yj_doc_status.cancel_by/cancel_at 留痕 + form_flow_link 占用释放）；
//   修改既有草稿的仅放弃修改（不删单）
// - 取消(关闭弹窗) → 留在本页
// 实现：路由守卫【同步】return false 拦截，弹窗在守卫之外(普通交互流程)弹出，
// 选择完成后置 leaveConfirmed 再发起导航放行——避开在导航守卫内 await 弹窗的
// 竞态(hash 已改/页签已关导致体验异常)。另挂 beforeunload 兜底刷新/关窗提醒。

const savedSnapshot = ref('')
const freshAdded = ref(false)
const freshAddedNo = ref('') // freshAdded 绑定的单据编号:撤回只允许命中这张单,防止 cur 漂移后误撤既有单据
/** 当前单据是否为「本次新增且尚未成功保存过」的草稿(freshAdded 且编号匹配,防 cur 漂移误判) */
function isFreshAddedDoc() {
  if (isRdEditPanel(panelCode.value) || !freshAdded.value) return false
  if (!freshAddedNo.value) return true
  if (cur.value?.['编号'] === freshAddedNo.value) return true
  // 库端标记(directAdd 占位=库存 saved=N;保存/保存为草稿后=Y):跨刷新/跨会话/跨浏览器可靠
  return cur.value?.['saved'] === 'N'
}
// ---- 新增草稿标记的持久化(2026-09-09 补齐):刷新/重进后离开守卫仍能识别并撤回这张草稿 ----
const FRESH_DRAFT_KEY = 'mes_fresh_draft'
function markFreshDraft(documentNo) {
  try {
    sessionStorage.setItem(FRESH_DRAFT_KEY, JSON.stringify({ panel: panelCode.value, no: String(documentNo || '') }))
  } catch { /* 存储不可用则退化为仅内存标记 */ }
}
function clearFreshDraft(documentNo) {
  try {
    const raw = sessionStorage.getItem(FRESH_DRAFT_KEY)
    if (!raw) return
    let saved = null
    try { saved = JSON.parse(raw) } catch { saved = null }
    if (!documentNo || !saved || String(saved.no || '') === String(documentNo)) {
      sessionStorage.removeItem(FRESH_DRAFT_KEY)
    }
  } catch { /* ignore */ }
}
function restoreFreshDraft() {
  try {
    const raw = sessionStorage.getItem(FRESH_DRAFT_KEY)
    if (!raw) return
    const saved = JSON.parse(raw)
    if (saved && saved.panel === panelCode.value && saved.no) {
      freshAdded.value = true
      freshAddedNo.value = String(saved.no)
    }
  } catch { /* ignore */ }
}
/** 变更钩子置脏(表头/明细控件 @change;对真实交互可靠)——快照对比作兜底 */
const inlineDirtyFlag = ref(false)
const { actions: sampleActions, ready: sampleReady, busy: sampleBusy, generate: generateSampleStock } = useSampleStock({
  user, engine, router, panel: panelCode, no: curDocNo, status: curDocStatus, dirty: inlineDirtyFlag, isFrontPage,
  targetDirty: (code, path) => tabDraftStash.has(code) || unsavedGuard.apiOf(path)?.hasUnsaved?.(),
})
function markInlineDirty() {
  if (draftEditable.value) inlineDirtyFlag.value = true
  normalizeArchRaw() // 档案行 raw 写入不触发响应式:统一在此 markRaw 新行/新数组并 bump 版本驱动视图刷新
}

/** 终止审批动作后(申请终止/审批/撤回):重载列表刷新单据状态(终止审批中/已终止) */
async function onTermChanged() {
  await load()
}

// ── 项目进度查询:点项目编号 → 该项目的数据记录表单据(8 面板按文档编号关联;弹窗内就地只读渲染,不跳转) ──
const dataSheetsVisible = ref(false)
const dataSheetsLoading = ref(false)
const dataSheetsRows = ref([])
const dataSheetsCode = ref('')
const dsActive = ref(null) // 当前展示的单据 {panelCode,panelName,docNo,doc,headerFields,allFields,loading}
const dsCfgCache = new Map() // panelCode → 面板配置(字段元数据;会话内缓存)
async function openDataSheets(row) {
  const K = Object.fromEntries(PROGRESS_COLUMNS.map((c) => [c.label, c.key]))
  const code = String(row?.[K['项目编号']] || '').trim()
  if (!code) return ElMessage.warning(tt('该行未填项目编号，无法关联数据记录表'))
  dataSheetsCode.value = code
  dataSheetsVisible.value = true
  dataSheetsLoading.value = true
  dataSheetsRows.value = []
  dsActive.value = null
  try {
    const res = await request.get('/px/progress/dataSheets', { params: { code } })
    dataSheetsRows.value = res?.data || []
    // 单张:直接进入查看;多张:先出选取列表,选中后再查看
    if (dataSheetsRows.value.length === 1) await selectDataSheet(dataSheetsRows.value[0])
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('查询失败'))
  } finally {
    dataSheetsLoading.value = false
  }
}
/** 载入一张单据到弹窗(面板配置缓存 + getFormDescriptor 头明细拼回行模型) */
async function selectDataSheet(r) {
  if (!r?.panelCode || !r?.docNo) return
  dsActive.value = { ...r, loading: true, doc: null, headerFields: [], allFields: [] }
  try {
    let cfg = dsCfgCache.get(r.panelCode)
    if (!cfg) {
      const c = await request.get('/px/getPanelConfig', { params: { panelCode: r.panelCode } })
      cfg = c?.data || {}
      dsCfgCache.set(r.panelCode, cfg)
    }
    const d = await request.get('/px/getFormDescriptor', { params: { panelCode: r.panelCode, code: r.docNo } })
    // 响应体 data → {data: 头字段labels, detailData: {items}, ...};拼回行模型(head + detail.items)
    const payload = d?.data || {}
    const doc = { ...(payload.data || {}), detail: payload.detailData || {} }
    const headerFields = cfg?.dataSchema?.fields || []
    const detailFields = cfg?.detail?.tabs?.[0]?.fields || []
    const allFields = [...headerFields, ...detailFields]
    dsActive.value = { ...r, loading: false, doc, headerFields, detailFields, allFields, metadata: cfg.metadata }
  } catch (e) {
    dsActive.value = { ...r, loading: false, doc: null, headerFields: [], allFields: [] }
    ElMessage.error(engine.errMsg(e) || tt('查询失败'))
  }
}
/**
 * 字段编辑 / 标准库维护 后刷新面板配置(yj_field 别名、标准库下拉候选随配置接口重新下发)。
 *
 * ⚠ 2026-12-10 修（用户报障「产品信息表填着填着内容自己清空」；测试账套已复现）：
 *   原实现是 `cfgCache = null; await load()` —— **连列表一起重拉**。而"未保存的填写"就长在
 *   列表行对象上（本文件的 `cur = list[curIdx]`，子组件按引用直接往这一行里写），
 *   重拉时 `list.value = res.list` 把整行换成服务端数据 ⇒ 表头各格 + 明细行同时变空；
 *   重载末尾 `markSavedSnapshot()` 又把"已保存基线"重置成刚取回的数据 ⇒ **连"未保存"提示都不弹**。
 *   实测（RD_PROD_INFO）：填 立项编号 + BOM 明细「尺寸规格」→ 在「⧉ 标准库维护」里加入一条条目
 *   → 两处同时变空，单号与页码都不变（还是同一张单）。
 *
 *   这些动作**只改"下拉候选 / 字段别名"，不碰单据数据** ⇒ 只需重拉配置，列表一行都不用动：
 *   `headerFields` / `sheetAllFields` 都是 cfgCache 派生的 computed，配置一换，下拉候选照样立刻刷新。
 *   ⚠ 别改回 `load()`：四条 `@refresh-config` 接线（RecordSheetPanels / QcInspRecSheet /
 *   DataRecordSheet / QcInspReqSheet）传的都是"配置变了"，没有一条需要重取单据列表。
 */
async function onFieldEditRefresh() {
  cfgCache.value = null
  try {
    await loadCrg() // 只重拉配置（下拉候选/字段别名），不重拉列表 = 不动正在填的内容
  } catch (e) {
    // 配置拉不到不弹错：面板下次进入/下一轮 load() 还会再拉一次
  }
}

/** 记录"已保存"基线快照（load 完成/保存成功后调用） */
function markSavedSnapshot() {
  try {
    savedSnapshot.value = cur.value ? JSON.stringify(guardFormData()) : ''
  } catch {
    savedSnapshot.value = ''
  }
}

/** 守卫对比数据:在表单数据上剔除附件列位键——附件格挂载后异步回写头列位
 *  (AttachmentService 聚合值落表单,晚于载入快照),属服务端值同步而非用户编辑,
 *  不剔除会把带附件面板(QC_INSP/QC_RECV 等)的载入误判成未保存,守卫永远误弹。 */
function guardFormData() {
  const data = currentFormData(cur.value.detail || {})
  for (const k of attachKeys.value) delete data[k]
  if (panelCode.value === 'RD_PROD_INFO') delete data.编辑人
  return data
}

/** 当前是否存在未保存修改（草稿态且 变更钩子置脏/新增未保存/基线为空白草稿 或 相对基线有变化）。
 * directAdd 新建且尚未保存过的草稿即使零修改也算未保存：否则「新增后未填写直接离开」
 * 不触发守卫弹窗，空草稿永久残留（规范 §6.2「不保存→撤回整单」依赖本判定）。 */
function hasUnsavedChanges() {
  if (!cur.value) return false
  // 租约失效后仍须保护已输入的内容，不能因纸面只读而丢失离开提醒。
  if (!draftEditable.value && !(isRdEditPanel(panelCode.value) && isDraftState(cur.value.单据状态))) return false
  if (inlineDirtyFlag.value || isFreshAddedDoc()) return true
  try {
    return JSON.stringify(guardFormData()) !== savedSnapshot.value
  } catch { return false }
}

/** 取消离开时页签可能已被 TabsBar 关闭，补回当前页签。
 *  ⚠ 用本实例快照 ownPath,不能用 route.fullPath:keep-alive 下路由可能已经飘到别的面板,
 *  那样会把**别人的页签**改名成自己的名字(2026-11-30 页签名乱跳)。 */
function restoreCurrentTab() {
  try { tabs.open({ path: ownPath.value, title: panelName.value }) } catch { /* 页签兜底失败不阻断 */ }
}

// ---- 离开守卫：同步拦截 → 守卫外弹窗 → 选择后放行 ----
const pendingLeave = ref(null)   // 被拦截的目标路由(选择后跳转)
let pendingAction = null          // 被拦截的面板内动作(翻页/点行切单,选择后执行)
const leaveConfirmed = ref(false) // 弹窗已决：放行下一次(由本组件发起的)导航
let guardAsking = false          // 弹窗进行中防重入

onBeforeRouteLeave((to) => {
  if (leaveConfirmed.value) { leaveConfirmed.value = false; return true }
  if (guardAsking) return false // 弹窗进行中:拦截一切导航(三态选择后由 onLeaveChoice 放行)
  // 「切到别的页签」不算离开(2026-10-16 用户口径:「填写的表格数据,无论是在切换 tab 页还是面板在
  // 未×掉之前都是保留的,叉掉时还应该弹窗提示是否保存」):
  //   本面板页签仍在页签栏里 + 目标是**别的路径** ⇒ 只是切页签,实例留在 keep-alive 里、内容原样保留,
  //   不该弹三态框(尤其"不保存"会把新建草稿整单撤回 —— 切个页签就丢数据就是这么发生的)。
  //   页签被 × 掉(tabs 里已经没有了)或同路径换单据(?code=)仍走下面的守卫弹窗。
  //   ⚠ 这里同样用本实例快照 ownPath,不读全局 route(keep-alive 下两者可能已经不是一回事)
  if (to && to.path !== ownPath.value && tabs.tabs.some((t) => t.path === ownPath.value)) {
    pendingLeave.value = null
    return true
  }
  if (!hasUnsavedChanges()) { pendingLeave.value = null; return true }
  pendingLeave.value = to
  guardAsking = true
  nextTick(() => askUnsavedLeave()) // 守卫拦截后弹模板确认框
  return false
})

const leaveVisible = ref(false)
let leaveChoiceHandled = false    // onLeaveChoice 已处理置 false 的弹窗,@close 兜底跳过

/** 弹窗问句:新建未保存/基线为空白草稿走「尚未保存」文案(提示不保存将撤回),有修改的走「有修改」 */
const leaveQuestion = computed(() => (
  isFreshAddedDoc() && !inlineDirtyFlag.value
    ? tt('当前草稿尚未保存，是否保存？（不保存将撤回该单）')
    : tt('当前单据有未保存的修改，是否保存？')
))

/** 守卫拦截后弹出模板确认框(命令式 ElMessageBox 在导航守卫上下文中不渲染,改用模板弹窗) */
function askUnsavedLeave() {
  leaveChoiceHandled = false
  leaveVisible.value = true
}

/** ESC/右上角 × 关闭弹窗(未做三态选择)= 留在本页:必须复位守卫状态,否则后续导航/切单被永久拦截 */
function onLeaveDialogClose() {
  if (leaveChoiceHandled) { leaveChoiceHandled = false; return }
  if (!guardAsking) return
  guardAsking = false
  pendingLeave.value = null
  pendingAction = null
  restoreCurrentTab()
}

/** 放弃未保存内容(离开守卫「不保存」与页签 × 「不保存」共用一条路):
 *  · 本次新增且没保存过的草稿 → 撤回整单(走「删除」按钮路径:留痕 + 释放占用);
 *  · 改既有草稿 → 只放弃修改,单据保留(避免误删已填写内容)。
 *  返回是否处理成功(失败时调用方不得放行关闭)。 */
async function discardUnsavedChanges() {
  if (isFreshAddedDoc()) {
    const withdrawNo = cur.value['编号']
    try {
      const formData = { 编号: withdrawNo }
      if (panelCode.value === patrolPanel) formData.仅撤空白草稿 = true
      const result = await engine.callButton({ panelCode: panelCode.value, buttonName: '删除', formData, buttonParam: {} })
      if (result?.已保留) ElMessage.info(tt('巡线单已有记录，已保留') + ' ' + withdrawNo)
      else ElMessage.success(`已撤回新增：${withdrawNo}`)
      clearFreshDraft(withdrawNo)
      await load()
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || '撤回新增失败，请手动删除草稿')
      return false
    }
  }
  freshAdded.value = false
  freshAddedNo.value = ''
  inlineDirtyFlag.value = false
  return true
}

/** 离开守卫三态选择:save=按保存按钮落库;discard=撤回新增/放弃修改;stay=留在本页 */
async function onLeaveChoice(choice) {
  leaveChoiceHandled = true
  leaveVisible.value = false
  const to = pendingLeave.value
  if (choice === 'stay') {
    guardAsking = false
    pendingLeave.value = null
    restoreCurrentTab()
    return
  }
  if (choice === 'save') {
    const saved = await saveInlineDraft('保存', { silent: true })
    if (!saved) { guardAsking = false; pendingLeave.value = null; restoreCurrentTab(); return }
  } else if (!(await discardUnsavedChanges())) {
    guardAsking = false
    pendingLeave.value = null
    restoreCurrentTab()
    return
  }
  guardAsking = false
  pendingLeave.value = null
  const action = pendingAction
  pendingAction = null
  if (action) {
    // 面板内动作(翻页/点行切单):load 时的快照对应切换前的单据,切换后必须重打
    // 基线快照,否则快照错位导致恒脏(误弹守卫/beforeunload 卡死)
    await action()
    markSavedSnapshot()
    return
  }
  leaveConfirmed.value = true
  if (to) router.push(typeof to === 'string' ? to : (to.fullPath || to.path))
}

// 刷新/关闭浏览器兜底：未保存时浏览器原生确认
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (hasUnsavedChanges()) { e.preventDefault(); e.returnValue = '' }
  })
}

/**
 * **跳检审核**(2026-12-09 用户口径,只用来料检验单)。
 *
 * <p>用户原话:「来料检验单加一个跳检审核按钮,可以不输入来料检验的合格数量,直接审核全部到采购入库单
 * 里面去。但是不影响后面的检验记录等,他们可以补检验但是已经不影响下面流程了。为了处理生产加急的问题」。
 *
 * <p>三件事:
 * <ol>
 *   <li>确认弹窗把后果说全(按送检数量全量入库、不生暂收退回单、之后补检验不改下游);</li>
 *   <li>界面上的改动先按**草稿口径**存一次(跳检审核不要求合格数量必填 —— 走「保存」会被必填拦下);</li>
 *   <li>调后端 `跳检审核`(它把整单所有行改成「是否全部入库=是」,再走普通审核)。</li>
 * </ol>
 */
async function doSkipInspectAudit() {
  if (!current.value) return ElMessage.warning(tt('请先选择一张单据'))
  const no = current.value['编号'] || current.value['单据编号'] || ''
  if (!no) return ElMessage.warning(tt('请先选择一张单据'))
  try {
    await ElMessageBox.confirm(
      tt('跳检审核：不校验「合格数量」，整单所有明细按「送检数量」全部生成采购入库单，不生成暂收退回单。')
        + '\n' + tt('之后的检验数据记录仍可照常补填、审批，补填不会再影响已生成的入库单。')
        + '\n' + tt('确认按跳检审核把这批料全部入库吗？'),
      tt('跳检审核确认'),
      { confirmButtonText: tt('确认跳检审核'), cancelButtonText: tt('取消'), type: 'warning' },
    )
  } catch (e) {
    return
  }
  // 先把界面改动落库(草稿口径:不做必填校验,合格数量留空也能存)
  if (draftEditable.value) {
    const saved = await saveInlineDraft('保存为草稿', { silent: true, skipValidation: true })
    if (!saved) return
  }
  try {
    await engine.callButton({
      panelCode: panelCode.value,
      buttonName: SKIP_INSPECT_ACTION,
      formData: { 编号: no },
      buttonParam: {},
    })
    ElMessage.success(tt('已跳检审核，全部按送检数量生成采购入库单'))
    // 审完是"已审核",与「审核」同款收尾:切到已完成页签并精确定位这张单
    await focusDocAfterApprove(no)
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('跳检审核失败'))
  }
}

/**
 * 审批通过/审核后的「当前单据保持」。
 *
 * <p>用户 2026-11-30 口径：从「审批中」完成审批后，单据会进入左栏「已完成」页签；
 * 原实现只 `await load()` 再按单号找 curIdx，单据被当前「未完成」页签过滤掉 ⇒
 * `findIndex` 返回 -1，`curIdx` 留在 0，纸面直接跳到未完成的第一张。</p>
 *
 * <p>这里做两件事：① 若左栏有状态页签且当前不是「全部」，切到「已完成」；
 * ② 用 `_docNo` 控制键精确取这一张（它可能不在已完成第一页），取到后清掉控制键。</p>
 */
async function focusDocAfterApprove(docNo) {
  const no = String(docNo || '').trim()
  if (!no) { await load(); return }
  const tabs = railStatusTabs.value
  if (tabs.length && railStatusTab.value !== 'all') {
    // 有三段页签的(工序检验单)切「已完成」;只有「待处理 / 全部」两段的(检验数据记录,2026-12-16)
    //   审核通过后单据已离开「待处理」,切「全部」继续显示刚审完的这张 —— 否则纸面会跳到别的单。
    if (tabs.some((t) => t.key === 'done')) {
      railStatusTab.value = 'done'
    } else {
      railStatusTab.value = 'all'
    }
  }
  query.pageNo = 1
  await load()
  const idxOf = () => list.value.findIndex((item) => (
    String(item['编号'] || item['单据编号'] || item['锭号'] || '') === no
  ))
  let idx = idxOf()
  if (idx < 0) {
    // 与 openDocByNo 同款：_docNo 是后端控制键，不写进用户可见条件，取完即删
    condition._docNo = no
    await load()
    delete condition._docNo
    idx = idxOf()
  }
  curIdx.value = idx >= 0 ? idx : 0
}

async function onButton(action) {
  if (isRdEditPanel(panelCode.value) && inlineSaving.value) return
  if (productDraftReadOnly.value && isDisabled(action)) return ElMessage.warning(editHint.value)
  // 2026-08-25：灰按钮（disabled）点击不执行；
  // 2026-10-13 用户报障「点了『保存为草稿』没反应，以为保存了草稿也不给编辑」⇒ 补一次原因提示
  if (isDisabled(action)) { warnDisabled(action); return }
  if (action === '撤回审批') return withdrawApproval()
  const target = isApprovalDecision(action) ? approvalTarget(panelCode.value, cur.value) : null
  // 转ERP 未结束前再点一律拦下(2026-11-12 客户报障「点两下生成两个入库单」)。
  // isDisabled 已经把按钮置灰,这里再拦一道是防"置灰样式还没刷新出来就被连点"的竞态。
  if (erpClickBlocked(action, erpPushing.value)) { ElMessage.warning(tt(ERP_BUSY_KEY)); return }
  if (APPROVE_ACTIONS.includes(action) && (productSecondStage.value
    ? !approvalBtnsVisible.value : !canApproveHere())) {
    return ElMessage.warning(tt(approvalWaitingTip.value))
  }
  if (action === '扫描填单') {
    scanVisible.value = true
    return
  }
  // 跳检审核(2026-12-09 用户口径):不校验合格数量,整单按送检数量全量进采购入库。
  //   ① 先确认(说清"之后补检验不影响下游");
  //   ② 界面有改动先按**草稿口径**落库(跳检审核不要求合格数量必填);
  //   ③ 调后端(它把整单改成 是否全部入库=是 再走普通审核)。
  if (action === SKIP_INSPECT_ACTION) {
    await doSkipInspectAudit()
    return
  }
  // 多仓库入库(2026-11-17 用户口径):工具栏按钮 → 和生单一样的界面(整单明细 + 每行 ▾ 展开仓库子行)。
  // 列表页这一屏打开的就是内联表单,所以这里也必须接;否则按钮会落到通用 callButton,
  // 后端回一句「未定义按钮规则:多仓库入库」(2026-11-17 实测)。
  if (action === '多仓库入库') {
    const c = current.value || {}
    const no = c['单据编号'] || c['编号'] || ''
    if (!no) return ElMessage.warning(tt('请先选择一张单据'))
    if (String(c['单据状态'] || '') !== '草稿') return ElMessage.warning(tt('只有草稿状态的采购入库单可以拆分'))
    if (hasUnsavedChanges()) return ElMessage.warning(tt('单据有未保存的修改，请先保存再拆分'))
    const d = (cur.value && cur.value.detail) || {}
    const key = Object.keys(d).find((k) => Array.isArray(d[k]))
    purInMultiWhNo.value = no
    purInMultiWhRows.value = key ? d[key] : []
    purInMultiWhVisible.value = true
    return
  }
  // **合单生单**(2026-11-24 用户口径改版:「合单生单添加一个弹窗选择,不再是勾选了,而是点击合单生单
  //   弹出一个窗口,这个窗口可以选择单据,选择单据后,加入到现在的合单生单页面……参考金蝶erp选单的设计逻辑」):
  //   ① 点「合单生单」→ **选单弹窗**(MergePickDocsDialog,金蝶式:只列已审核 + 还有未送量的采购订单);
  //   ② 勾单 → 确定 → 打开合单页面(GenerateLinesDialog,merge),行并进**一张**送料暂收单;
  //   ③ 合单页面里还能再点「选择单据」补单,已加入的明细只补没有的行;行/单都能删。
  //   左栏勾选不再参与这条链路(它只服务「批量生单」)。
  if (action === MERGE_GENERATE_ACTION) {
    if (!genMergeAction.value) return ElMessage.warning(tt('该面板没有可合单生单的下游链路'))
    mergePickAction.value = genMergeAction.value
    mergePickVisible.value = true
    return
  }
  // 批量生单(2026-10-31 用户口径):左栏勾多张来源单 → 统一生单对话框(勾行 + 本次数量)
  // 一个生单动作一个下拉项(多动作面板文案带动作名),按文案回找对应动作。
  if (action === '批量生单' || action.startsWith('批量生单·')) {
    const item = batchGenerateItems.value.find((it) => it.label === action)
    if (!item) return ElMessage.warning(tt('该面板没有可批量生单的下游链路'))
    if (!railChecked.value.length) return ElMessage.warning(tt('请先在左侧单据列表勾选要生单的单据'))
    // 后端只认「已审核」可生单(与单张生单同一句话)。勾选里混了草稿就跳过并说清,
    // 不要让他们在对话框里看到一片灰行才明白(2026-10-31 实测:第一张就是草稿)。
    const rows = list.value.filter((r) => railChecked.value.includes(docNoOfRow(r)))
    const audited = rows.filter((r) => String(r['单据状态'] || '') === '已审核')
    if (!audited.length) return ElMessage.warning(tt('勾选的单据都不是「已审核」状态：生单只能已审核单据'))
    const skipped = rows.length - audited.length
    if (skipped > 0) ElMessage.warning(`${tt('已跳过')} ${skipped} ${tt('张非已审核单据')}`)
    openGenerateDialog(item.action, audited.map(docNoOfRow))
    return
  }
  // 批量转ERP:弹窗显示已审核+未转的单据,勾选后批量推送
  if (action === '批量转ERP') {
    openBatchErp()
    return
  }
  if (action === '批次仓位') return router.push('/panelx/list/FINISH_STOCK')
  if (action === '撤销作业') {
    const kind = { FINISH_BIN: 'allocate', FINISH_PICK_LOG: 'pick', FINISH_MOVE_LOG: 'move' }[panelCode.value]
    if (!kind || !canReverseFinish(user, panelCode.value)) return
    const original = await ElMessageBox.prompt(tt('请输入要撤销的作业单号'), tt('撤销作业'),
      { inputValue: curDocNo.value || '', inputPattern: /^FB-[0-9A-F]{32}$/, inputErrorMessage: tt('请核对单据编号') }).catch(() => null)
    if (!original) return
    const picking = kind === 'pick'
    const reason = await ElMessageBox.prompt(
      picking ? tt('撤销将恢复货架库存并重新挂账。已发货请走退货或纠错流程。') : original.value,
      tt('撤销作业'), {
        type: 'warning', inputPlaceholder: tt('请填写撤销原因（最多32字）'),
        inputValidator: (v) => (!!v?.trim() && v.trim().length <= 32) || tt('请填写撤销原因（最多32字）'),
        confirmButtonText: picking ? tt('确认未发货并撤销') : tt('撤销作业'),
      }).catch(() => null)
    if (!reason) return
    try {
      const result = await engine.reverseFinishBin(kind, original.value, reason.value.trim(), picking)
      ElMessage.success(tt('已撤销') + ' · ' + result.单据编号)
      await load()
    } catch (e) { ElMessage.error(tt(engine.errMsg(e))) }
    return
  }
  if (action === '仓位分单' && panelCode.value === 'FINISH_IN') {
    if (!curDocNo.value || hasUnsavedChanges()) return ElMessage.warning(tt('请先保存并选择产成品入库单'))
    finishBinNo.value = curDocNo.value
    return
  }
  if (action === '成品打码' && panelCode.value === 'FINISH_IN') {
    if (!curDocNo.value || hasUnsavedChanges()) return ElMessage.warning(tt('请先保存并选择产成品入库单'))
    finishLabelNo.value = curDocNo.value
    return
  }
  // 打印标签:条码管理三面板(flat 报表)走 barcode 分支;其余(暂收单)仍是材料码标签
  if (action === '打印标签') {
    if (BARCODE_PANELS.includes(panelCode.value)) {
      await openBarcodeLabels()
      return
    }
    openQrLabels()
    return
  }
      // ═══ 分批送料(2026-09-20):仅"批次源头那一跳"(采购订单→送料暂收单)弹分批对话框 ═══
      // 逐行填本次送料数量、可多次分批;下游(暂收→检验)来源已带批次号 → 一键整单生单,不弹框
      //
      // ⚠ 2026-10-25 修:这一段原本是**游离代码块**(缺外层 if 守卫),又位于所有打印分支之前 ⇒
      //   任何动作都会先落到这里。判据直接看 metadata.pushTargets 里有没有这个动作:
      //   打印类动作没有 pushTarget ⇒ 直接跳过本段,继续往下走打印分支。
      //   (曾误写成不存在的 pushTargetLike(action) ⇒ 点击时抛 ReferenceError,
      //    表现为"点打印完全没反应、无请求无提示",2026-10-25 实测踩到。)
      const actionPushTarget = cfgCache.value?.metadata?.pushTargets?.[action]
      if (actionPushTarget && await needBatchDialog(actionPushTarget)) {
        const no = current.value?.['单据编号'] || current.value?.['编号'] || ''
        if (!no) return ElMessage.warning('请先选择一张单据')
        batchSend.value = { sourcePanel: panelCode.value, targetPanel: actionPushTarget, sourceNo: no }
        batchSendVisible.value = true
        return
      }
      // 推式生单(2026-10-31 用户口径「所有单据只要有生单和批量生单这个按钮的,都要实现」):
      // 一律先开统一生单对话框 —— 勾明细行 + 填本次数量(默认全选有剩余的行)。
      // 例外是上面 GENERATE_KEEP_ORIGINAL 那两条(销售订单→生产工单 / 生产工单→产成品入库单),
      // 用户明确要求保持原样 ⇒ 落到函数末尾原来的 callButton 调用。
      if (actionPushTarget && !keepOriginalGenerate(action)) {
        const no = current.value?.['单据编号'] || current.value?.['编号'] || ''
        if (!no) return ElMessage.warning(tt('请先选择一张单据'))
        openGenerateDialog(action, [no])
        return
      }
  // 工单二维码(计划层):单产品工单一张标签,二维码=公司代码@工单号@1000+工单行号(woQrText,2026-10-09 规则改版,扫码报工/领料入口);
  // 2026-09-22 面板化:适配生产工单(MANU_ORDER)字段(合同号/排产数量/生产单位/工序交期/生产线)
  // 生产工单:打印工单(生产任务单版式)/排产(本单快捷排线) —— 仅 MANU_ORDER 面板(2026-09-24 用户要求)
  if (action === '打印工单' && panelCode.value === 'MANU_ORDER') {
    await openPanelPrintWorkOrder()
    return
  }
  if (action === '排产' && panelCode.value === 'MANU_ORDER') {
    await openPanelSchedule()
    return
  }  if (action === '打印工单二维码') {
    const cur = current.value || {}
    const no = cur['单据编号'] || cur['编号'] || cur['合同号'] || cur['加工单号'] || ''
    if (!no) return ElMessage.warning('请先选择一张工单')
    const qty = cur['排产数量'] ?? cur['订单数量'] ?? cur['数量'] ?? ''
    const unit = cur['生产单位'] || cur['单位'] || ''
    const due = cur['工序交期'] || cur['预完工日'] || cur['交期'] || '-'
    qrLabels.value = [{
      code: no, name: cur['产品名称'] || cur['品名'] || '', lot: cur['批号'] || '', qty, unit,
      doc: `交期 ${due}` + (cur['生产线'] ? ` · ${cur['生产线']}` : ''),
      qrText: woQrText(cur), qr: '',
    }]
    qrVisible.value = true
    return
  }
  // 采购订单·打印材料码(2026-10-04 用户口径:供应商自己打码):
  // 由"直接出纸"改为**打开打印弹窗** —— 打印时才能确定批次号(它原本要到生单那一刻才有),
  // 弹窗里按公式预填、可改、勾行填量,确认后**先落库登记**(bd_pu_label/bl_pu_label)再出纸,
  // 并**预约**该行数量(未生单的预约量从余量里扣减)。该预约随后在生单对话框的
  // 作为**独立的一行**被消费。方案:docs/plans/2026-10-04-采购订单材料码批次号方案.md
  // 入口分工不变:没批号→商品档案「二维码标签」;自己打带批号→本弹窗(采购入库单另有「打印标识卡」)。
  // ⚠ 判据用**面板族** MATERIAL_LABEL_PANELS,不能写死 'PU_ORDER' ——
  //   供应商采购打印(SUPPLIER_PU_ORDER)也要弹这个窗(2026-10-29 用户报障修)。
  if (action === '打印材料码' && MATERIAL_LABEL_PANELS.includes(String(panelCode.value))) {
    const cur = current.value || {}
    const no = cur['单据编号'] || cur['编号'] || ''
    if (!no) return ElMessage.warning(tt('请先选择一张单据'))
    materialLabelNo.value = no
    materialLabelVisible.value = true
    return
  }
  // 采购入库单·打印标识卡(2026-09-28 用户需求):当前单据明细行 → 商品档案同款产品标识卡
  // (printProductCards 一行一卡);订单编号/供应商名称/数量/批次/生产日期取单据事实填充,缺值留横线手填。
  // 取数走 getFormDescriptor(已保存的最新行,同 打印采购订单 先例),不读编辑中的草稿。
  // 批次兜底(2026-09-28 用户反馈"标识卡没有批次号"):批次号口径上线前的老单 头/行批次号均空
  // (如 PI-2026-09-0013),打印层按既有口径兜底 行批次号→头批次号→单据日期推导(docNoFromDate,
  // 纯展示出参,不写库;空值才推导,不会覆盖任何人工值);二维码(公司代码@编码@批次)随之带出批号段。
  if (action === '打印标识卡' && panelCode.value === 'PURCHASE_IN') {
    const cur = current.value || {}
    const no = cur['单据编号'] || cur['编号'] || ''
    if (!no) return ElMessage.warning(tt('请先选择一张单据'))
    try {
      const res = await engine.getFormDescriptor({ panelCode: panelCode.value, code: no })
      const doc = res?.data || {}
      const lines = Object.values(res?.detailData || {})[0] || []
      const headBatch = doc['批次号'] || docNoFromDate(doc['单据日期']) || ''
      const rows = (lines || [])
        .filter((l) => l && l['存货编码'])
        .map((l) => ({
          编码: l['存货编码'],
          规格: l['规格型号'] || '',
          数量: l['实收数量'] ?? l['数量'] ?? '',
          批次: l['批次号'] || l['批号'] || headBatch,
          订单编号: doc['采购订单号'] || doc['单据编号'] || no,
          供应商名称: doc['供应商'] || '',
          生产日期: l['生产日期'] || '',
        }))
      if (!rows.length) return ElMessage.warning(tt('当前单据没有可打印的明细行'))
      const paper = await chooseLabelPaper()
      if (paper) await printProductCards(rows, { paper })
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || tt('打印失败'))
    }
    return
  }
  // 出货单(2026-11-28 用户口径:「分批次号的明细,根据同一物料成一行来打印」)——
  //   销售出库单的**对外联单**:明细在库里按批次分行,纸上同一物料合成一行、批号进「备注」。
  //   取数走 getFormDescriptor(已保存的最新行,与本文件其它「打印XX」先例同源);
  //   明细要用到隐藏列「源单编号」(= 销售订单号),它虽不在表格里显示,描述符照样按 label 带出来。
  //   版式/合并规则在 business/shipNote.js(纯函数 + 单测),出纸仍是全系统唯一通道 printInPage。
  if (action === '出货单' && String(panelCode.value) === 'SALE_OUT') {
    const cur0 = current.value || {}
    const no = cur0['单据编号'] || cur0['编号'] || ''
    if (!no) return ElMessage.warning(tt('请先选择一张单据'))
    try {
      const res = await engine.getFormDescriptor({ panelCode: panelCode.value, code: no })
      const doc = res?.data || {}
      const lines = Object.values(res?.detailData || {})[0] || []
      if (!(lines || []).length) return ElMessage.warning(tt('当前单据没有可打印的明细行'))
      // 2026-12-17 修正:照片那张“缩在纸中间、两侧大片留白”的错打,其实是把 140mm 宽×241mm 高的
      // 纵向页印到了 241mm 宽的联单纸上(用户确认“图片是打印错误的”)⇒ 必须用 **241×140 联单·横向**。
      // 再修「没打印全」:针式机可打印宽约 203mm,页面内容必须缩进左右各 21mm(见 SHIP_NOTE_PAGE);
      // 所以**不传 opts.paper**(printProfile 的 ROLL241 会把 margin 覆盖回 4mm,左右列会被切掉)。
      printShipNote(doc, lines)
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || tt('打印失败'))
    }
    return
  }
  // 银嘉固定版式纸质单打印(2026-09-23):采购订单/暂收退料单 → print-formats.js;
  // 列表选中单 → getFormDescriptor 取头+明细行(§5.5 D3:头=data,明细=detailData 首页签),
  // 出纸 = 页面内打印层(2026-10-20 起不再开子窗口,见 @core/panel/printChannel)
  // (无后端处理器,同 打印工单二维码 本地拦截先例)
  // 打印订单无金额(2026-09-28 用户澄清):采购订单的另一种报表,版式同款仅去 单价/小计/总计金额
  //
  // 🔴 2026-11-07 用户口径「采购订单的打印(两个报表一个有金额,一个没有金额),需要能够在打印报表的
  //    时候编辑(像打印材料码的编辑一样),要可以勾选打印和填写数量」⇒ 采购订单两版**先开可编辑弹窗**
  //    (PurchaseOrderPrintDialog:勾明细行 + 填本次打印数量,确认后才出纸),不再直接出纸。
  //    判据用面板族 PU_PRINT_PANELS(供应商采购打印 SUPPLIER_PU_ORDER 是同一张单的另一个面板编码)。
  //    下面的直接出纸分支保留给「打印退货单」以及万一别的面板也配了这两个动作的兜底。
  // 合单送货单(2026-12-07 用户口径):先选多张同供应商采购订单,再打一张合并送货单。
  // 与单张「打印订单无金额」并列在「打印 ▼」组里;供应商会话的供应商过滤在选单窗内锁死。
  if (action === '合单送货单' && PU_PRINT_PANELS.includes(String(panelCode.value))) {
    openDeliveryPick()
    return
  }
  if ((action === '打印采购订单' || action === '打印订单无金额')
      && PU_PRINT_PANELS.includes(String(panelCode.value))) {
    const cur = current.value || {}
    const no = cur['单据编号'] || cur['编号'] || ''
    if (!no) return ElMessage.warning(tt('请先选择一张单据'))
    puPrintNo.value = no
    puPrintAmount.value = action === '打印采购订单'
    puPrintVisible.value = true
    return
  }
  if (action === '打印采购订单' || action === '打印退货单' || action === '打印订单无金额') {
    const cur = current.value || {}
    const no = cur['单据编号'] || cur['编号'] || ''
    if (!no) return ElMessage.warning(tt('请先选择一张单据'))
    try {
      const res = await engine.getFormDescriptor({ panelCode: panelCode.value, code: no })
      const doc = res?.data || {}
      const lines = Object.values(res?.detailData || {})[0] || []
      // 头单号键随面板而异(PU_ORDER=单据编号,QC_RETURN=单号/编号,见 PxController 纸张右上角注释)
      if (!doc['单据编号'] && !doc['单号'] && !doc['编号']) return ElMessage.warning(tt('未取到单据数据'))
      if (action === '打印采购订单') printPuOrder(doc, lines)
      // 无金额版 = 送货单，等待页头二维码生成。
      else if (action === '打印订单无金额') {
        if (!await printPuOrderNoAmount(doc, lines)) ElMessage.error(tt('打印失败'))
      }
      else printQcReturn(doc, lines)
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || tt('打印失败'))
    }
    return
  }
  // 产品二维码(成型后):二维码=产品编码|产品批号;批号由后端按需取号(一次生成终身复用)
  if (action === '打印产品二维码') {
    const cur = current.value || {}
    const no = cur['单据编号'] || cur['编号'] || ''
    if (!no) return ElMessage.warning('请先选择一张工单')
    try {
      const res = await engine.callButton({ panelCode: panelCode.value, buttonName: '生成产品批号', formData: { 编号: no }, buttonParam: {} })
      const lot = res?.['产品批号']
      if (!lot) throw new Error('未返回产品批号')
      await load()
      const fresh = list.value.find((r) => (r['单据编号'] || r['编号']) === no) || cur
      qrLabels.value = [{
        code: fresh['产品编码'] || cur['产品编码'] || '', name: fresh['产品名称'] || cur['产品名称'] || '',
        lot, qty: fresh['订单数量'] ?? cur['订单数量'], unit: fresh['单位'] || cur['单位'] || '',
        doc: `工单 ${no} · 交期 ${fresh['交期'] || cur['交期'] || '-'}`, qr: '',
      }]
      qrVisible.value = true
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || '生成产品批号失败')
    }
    return
  }
  if (action === '查询' || action === '查找') {
    // 查询弹窗面板(T+ 收发存/台账 + 库存状况):查询按钮重开条件弹窗,而非直接刷新。
    // 台账/汇总(2026-10-20):弹窗**正开着** = 用户就在用它,不重开(重复弹窗);否则一律开条件弹窗 ——
    //   这是用户主动要的,不受"已查过一次"的票限制(票只挡自动弹窗,不挡按钮)。
    if (reportQueryDialog.value) {
      if (queryDialogVisible.value) return
      if (openReportQueryIfNeeded(true)) return
      openQueryDialog()
      ensureReportRange()
      return
    }
    if (queryInDialogOnly.value) { openQueryDialog(); return }
    search()
    return
  }
  // 库存明细「统一预警」按钮(2026-10-15 当日改口径:「统一预警是对所有数据的,要放在按钮栏那里,
  //   点击给弹窗」):按钮本身由服务端 buttonGroups 下发(单动作组),这里只负责开弹窗。
  //   权限在**动作分支里**判(无 warn 词 ⇒ 提示并 return;服务端 requireWarnConfig 是权威闸门,会 403)。
  if (action === '统一预警') {
    openWarnAll()
    return
  }
  // 库存明细「库存月结」两按钮(2026-10-15 用户口径):上月月结 / 取消月结
  //   · 只有这两个(「重新月结」按钮已按要求撤掉;引擎里仍保留 reclose,运维走 /api/stock/monthClose/run);
  //   · 期间:上月月结恒为**上月**(服务端再校验);取消月结不带参数,服务端取「最近一次已月结期间」;
  //   · 口径:结转行写进 inh 但**不进**累计视图(三张报表/成本口径不变);kucun 是幂等重算(不是累加)。
  if (action === '上月月结' || action === '取消月结' || action === '取消上月月结') {
    if (action !== '上月月结') {
      try {
        await ElMessageBox.confirm(
          `${tt(action)}${tt('会删除该期间的结转行,确定继续吗?')}`,
          tt(action), { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') },
        )
      } catch { return }
    }
    const loading = ElMessage({ message: `${tt(action)}…`, duration: 0 })
    try {
      const res = await engine.callButton({
        panelCode: panelCode.value, buttonName: action, formData: {}, buttonParam: {},
        // 月结要按流水重算上千个库存键(正式库实测 2~3 s,数据还会长)⇒ 单次请求给足 120 s,
        // 别让前端 15 s 线先报超时(服务端其实会跑完,用户看到的却是"报错")。
        timeoutMs: 120000,
      })
      loading.close()
      const d = res || {}
      ElMessage.success(
        `${tt(d['动作'] || action)}${tt('完成')}(${tt('期间')} ${d['期间'] ?? '-'} · ${tt('键数')} ${d['键数'] ?? '-'} · `
        + `${tt('结转行')} ${d['结转行数'] ?? d['删除结转行'] ?? '-'} · ${tt('结存')} ${d['结存合计'] ?? '-'})`,
      )
      await load()
      mcDetail.value = {}   // 月结/取消月结都会改结转行与余量 ⇒ 丢掉展开明细缓存
      await loadMcStatus()  // 顶部提示随月结状态变(取消后要一直显示「还没上月月结」)
    } catch (e) {
      loading.close()
      ElMessage.error(engine.errMsg(e) || tt('按钮执行失败'))
      await loadMcStatus()
    }
    return
  }
  // 库存三报表「重算成本」:全量重算移动加权物化表(审核钩子之外的兜底 —— 金蝶同步等旁路写入)
  if (action === '重算成本') {
    try {
      const res = await engine.callButton({ panelCode: panelCode.value, buttonName: action, formData: {}, buttonParam: {} })
      ElMessage.success(`${tt('重算成本')}${tt('完成')}(${res?.['重算行数'] ?? '?'} ${tt('行')})`)
      await load()
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || tt('按钮执行失败'))
    }
    return
  }
  if (action === '导出') {
    // 报表=整表 CSV;单据=当前明细页签 CSV(PANDA 打印组/委外更多 的导出)
    if (reportMode.value) exportReport()
    else exportDetail()
    return
  }
  if (action === '打印' || action === '预览') {
    // 出厂检验报告(QC_OQC_REPORT):面板已改成 approval-layout 纸面 ⇒ 工具栏整条不渲染,
    // 本分支正常走不到;侧栏「打印」走 printApprovalSheet(打印 QcOqcSheet 这张纸),
    // 「导出」弹窗的 PDF/Excel 走服务端受控表单报表(downloadOqcReport)。
    // ⚠ 兜底:后端配置若还是旧版(给本面板多了「打印|预览」按钮,例如换 jar 之前/缓存),
    //   点到的仍是本分支 —— 文书式面板一律走纸张打印,别让它退化成 window.print() 印整个界面。
    if (isApprovalDoc.value) {
      await printApprovalSheet()
      return
    }
    if (docPrintEnabled.value) {
      // 档案面板的打印层是懒渲染的:先等它挂进 DOM 再调打印(否则打出来是屏幕版式)
      await ensureDocPrintLayer()
      prepareDocPrint()
    }
    window.print()
    return
  }
  if (action === '恢复') {
    await load()
    ElMessage.success('已恢复为最近一次保存的数据')
    return
  }
  if (reportMode.value && action === '发送邮件') {
    ElMessage.info('报表邮件发送需先配置企业邮箱服务')
    return
  }
  if (action === '退出') {
    router.push('/dashboard')
    return
  }
  // 放弃(列表页):丢弃内联草稿修改,恢复最近一次保存的数据
  if (action === '放弃') {
    if (draftEditable.value) {
      await load()
      ElMessage.success('已放弃未保存的修改')
    } else {
      ElMessage.info('当前没有未保存的修改')
    }
    return
  }
  // 复制单据(2026-11-23 用户口径):4 张单据各一颗侧栏按钮 —— 把**当前这张单**整单复制成新草稿。
  //   与下面那颗通用的「复制」(PANDA 工具栏整单复制)不是同一件事,必须排在它之前分派:
  //     · 服务端实现 ButtonService.copyDocToDraft:新单号按新规则取(绝不照搬源单号)、
  //       签核/审批留痕 + 唯一键 + 附件列一律清空、只留可复用的业务内容;
  //     · 复制出的新单 = **草稿**且已落库(saved='N'),不进审批;
  //     · 成功后刷新列表并**定位到新单**(openDocByNo = load + 按单号找,找不到再用 _docNo 精确取一次),
  //       用户不用自己去列表里翻。
  if (action === '复制单据') {
    if (isRdEditPanel(panelCode.value) && hasUnsavedChanges()) {
      return ElMessage.warning(tt('请先保存当前单据的修改'))
    }
    if (!current.value) return ElMessage.warning(tt('请先选择一张单据'))
    const srcNo = current.value['编号'] || current.value['单据编号'] || ''
    if (!srcNo) return ElMessage.warning(tt('请先选择一张单据'))
    try {
      const res = await engine.callButton({
        panelCode: panelCode.value, buttonName: '复制单据', formData: { 编号: srcNo }, buttonParam: {},
      })
      // ⚠ 与 directAdd 同一口径:200 + body code≠200 的错误体不会抛,必须自己认
      if (res && typeof res === 'object' && res.code != null && res.code !== 200) {
        throw new Error(res.message || ('复制失败（code=' + res.code + '）'))
      }
      const newNo = res && (res['编号'] || res.formNo)
      if (!newNo) return ElMessage.error(tt('复制失败') + '：' + JSON.stringify(res).slice(0, 120))
      ElMessage.success(tt('已复制为新草稿：') + newNo)
      await openDocByNo(newNo)
    } catch (e) {
      ElMessage.error(draftError(engine.errMsg(e), tt) || tt('复制失败'))
    }
    return
  }
  // 复制(列表页):整单复制为一张新草稿(表头+明细,去掉编号/状态/行 id)
  if (action === '复制') {
    if (panelCode.value === patrolPanel) return ElMessage.warning(tt('该日期已有巡线单，请打开原单核对'))
    if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
    if (cfgCache.value?.metadata?.singleDoc) return ElMessage.info('档案面板不支持整单复制')
    const srcNo = current.value['编号'] || current.value['单据编号']
    try {
      const fd = await engine.getFormDescriptor({ panelCode: panelCode.value, code: srcNo })
      const head = { ...(fd.data || {}) }
      delete head['编号']; delete head['单据状态']
      const detail = {}
      for (const [key, rows] of Object.entries(fd.detailData || {})) {
        if (!Array.isArray(rows)) continue
        detail[key] = rows.map((row) => {
          const copy = { ...row }
          delete copy.id; delete copy.__id; delete copy.__no
          return copy
        })
      }
      const res = await engine.callButton({
        panelCode: panelCode.value, buttonName: '保存', formData: { ...head, detail }, buttonParam: {},
      })
      ElMessage.success('已复制为新草稿：' + (res['编号'] || ''))
      await load()
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || '复制失败')
    }
    return
  }
  if (action === '导入') {
    // 物料清单(WLBOM)= 一个产品一张单的批量导入(2026-10-21),不能走通用「追加到当前单」:
    // Excel 里每行都带物料编码,要按产品**分组建单**,故走专用对话框 BomImportDialog。
    if (panelCode.value === 'WLBOM') {
      bomImpVisible.value = true
      return
    }
    // Excel 导入：识别 A 区主明细字段，导入后追加行并自动保存
    const blk = blocks.value.find((x) => x.id === 'A')
    const tab = blk ? activeTab(blk) : null
    if (!tab) return ElMessage.warning('该面板无明细可导入')
    // 字段定义取自面板配置 detail.tabs（blocks 的 tab 只有列名 cols）；档案面板无明细 tab → 用 dataSchema.fields
    const tabDef = (cfgCache.value?.detail?.tabs || []).find((t) => t.key === tab.key)
    const fields = (tabDef && tabDef.fields && tabDef.fields.length)
      ? tabDef.fields
      : (cfgCache.value?.dataSchema?.fields || [])
    impFields.value = (fields || []).filter((f) => !f.hidden)
    impLabel.value = tab.label || '明细'
    impVisible.value = true
    return
  }
  // 检验项目/检验方案(2026-10-09 **合并口径**):选项目带入 + 就地维护合并成同一个弹窗。
  // ⚠ 「选检验项目」这个旧动作名以「选」开头,必须排在下面「选X」通用分支(catch-all)之前 ——
  //   它取 `action.startsWith('选')`,会把本动作截走并提示「演示环境暂未实现选单」(2026-10-09 实测踩到)。
  //   三个名字都收(旧按钮名保留兼容:已配可见性的库/缓存里可能还留着)。
  if (['检验项目/检验方案', '检验项目维护', '选检验项目'].includes(action)) {
    const needDoc = action === '选检验项目'
    if (needDoc && (!cur.value || !(cur.value['单据编号'] || cur.value['编号'] || cur.value['合同号']))) {
      return ElMessage.warning(tt('请先打开一张检验单，再选检验项目'))
    }
    qcInspPlanVisible.value = true
    return
  }
  // 选生产工单(2026-10-15 制程检验单 / 2026-10-16 首件检验单 / 2026-11-12 出货检验表观):
  // 用户口径「选择生产工单加工单行号唯一确定当前的生产工单」+「让当前的首件检验单也可以选择到
  // 生产工单,参照制程检验单的实现方式」+「同时增加当前出货表观可选生产工单,实现方式和出货功能
  // 检验的选择工单一致」。弹窗列生产工单行(plang),选中一行 → 服务端按面板各自生成草稿
  // (幂等:同一工单行已有存活单则返回那张)→ 这里按既有 gotoPanel 惯例跳过去。
  // 生成是**新建一张单**,故与当前单据无关,不需要先打开单据。
  if (action === '选生产工单') {
    woPickerMode.value = panelCode.value === 'QC_FIRST_INSP' ? 'first'
      : (panelCode.value === 'QC_ASM_INSP' ? 'asm' : 'proc')
    woPickerVisible.value = true
    return
  }
  // 取成型工艺清单(2026-10-15):**首件检验单专用** —— 按本单「产品编码」从《成型工艺清单》
  // (RD_MOLD_PROC)取回该产品的检验项目(本单:一个检验项目 = 一列)带入明细。
  // 用户口径:「检验方式参考成型工艺清单内的检验要求进行编写」。
  // ⚠ 2026-10-16 第三轮(用户口径「让当前取成型工艺清单的按钮实现的时候能够带入当前其对应列内
  //   填写的数据内容」):带入改成**按列合并**(firstInspCols.mergeFetchedColumns)——
  //   已有列只刷新「标准」、**保留已填的实测数值/结果判断/备注**,缺的列才整列新增。
  //   原来的 applyShipPlanItems 是给"一行一个检验项目"的四张工序检验单用的**平表**追加器:
  //   喂给首件检验单(「样品序号 × 检验列」长表)时行里没有 行类型/样品序号/检验列 ⇒
  //   纸上会长出一列没有标准行、没有样品格的怪列,已填数据也带不过去。故这里换成列模型自己的实现。
  if (action === '取成型工艺清单') {
    const code = String(cur.value?.['产品编码'] || '').trim()
    if (!code) return ElMessage.warning(tt('请先填写产品编码'))
    try {
      const target = cur.value
      const res = await request.get('/qc/firstInsp/fromMoldProc', { params: { productCode: code, moldProcNo: target.工艺清单单号 || undefined } })
      if (target !== cur.value || code !== String(target.产品编码 || '').trim()) return
      const data = res.data || {}
      const rows = data.rows || []
      if (!data.moldProcNo) {
        return ElMessage.warning(`${tt('该产品没有成型工艺清单')}：${code}`)
      }
      const b = blocks.value[0]
      const tabKey = b ? activeTab(b).key : 'items'
      if (!cur.value.detail) cur.value.detail = {}
      const detail = cur.value.detail[tabKey] || (cur.value.detail[tabKey] = [])
      if (!mergeMoldHead(target, { ...data.head, 工艺清单单号:data.moldProcNo })) return ElMessage.warning(tt('工艺清单版本已变化，请重新核对'))
      const r = mergeFetchedColumns({ detail: { items: detail } }, rows)
      markInlineDirty()
      ElMessage.success(tt('已按成型工艺清单 {a}：新增 {b} 列、刷新标准 {c} 列、保留已填数据 {d} 格')
        .replace('{a}', data.moldProcNo).replace('{b}', r.added).replace('{c}', r.updated).replace('{d}', r.kept))
    } catch (error) {
      ElMessage.error(engine.errMsg(error) || tt('取成型工艺清单失败'))
    }
    return
  }
  // 取出货检验计划(2026-10-13):按本单的「产品编码」从出货检验计划表
  // (RD_INSP_PLAN,文档编号 YJ-RD001)取回该产品的检验项目,追加到明细。
  // 用户口径:「实现对应的产品编码就能获取到对应的检验内容进行填入」。
  // 追加不覆盖(可重复点、可手工删多余行);查不到计划不算错,由这里给业务话术。
  // 2026-10-14 口径:「获得项目后应存校验、查看是否已获取,不能无限添加」——
  //   ⇒ 带入前先与明细已有项目对账:已带的跳过不重复加,重复项在结果里报出来。
  // 🔴 2026-11-22 用户口径(取代 2026-10-30 的三类口径):「表观抓取 1%/一个生产批次,
  //   功能是抓取 1PCS 字眼来区分」⇒ 本动作只带**检查频率命中本面板口径**的行
  //   (表观 QC_ASM_INSP = 含「1%」;功能 QC_PROC_INSP = 含「1PCS」),
  //   规则本体见 core/qc/shipPlanDefaults.js(与弹窗里「出货检验计划」页签的默认勾选同源;
  //   型式检验这类两边都不命中的行要带,请走「检验项目/检验方案」弹窗手动勾)。
  if (action === '取出货检验计划') {
    const original = cur.value
    const code = String(cur.value?.['产品编码'] || '').trim()
    if (!code) return ElMessage.warning(tt('请先填写产品编码'))
    try {
      const res = await request.get('/qc/inspPlan/fromShipPlan', { params: { productCode: code } })
      if (cur.value !== original || String(cur.value?.['产品编码'] || '').trim() !== code) return
      const data = res.data || {}
      const planRows = data.rows || []
      if (!planRows.length) {
        return ElMessage.warning(data.planNo
          ? tt('该出货检验计划没有明细')
          : `${tt('该产品没有出货检验计划')}：${code}`)
      }
      const pickedRows = defaultShipRows(panelCode.value, planRows)
      if (!pickedRows.length) {
        // 计划里没有本面板默认要带的行(如成品检验的计划没有任何 外观/尺寸/重量 项):
        // 直接打开弹窗让用户自己勾(弹窗默认也停在「出货检验计划」页签),不给「没有计划」这种误导话术
        qcInspPlanVisible.value = true
        return
      }
      applyShipPlanItems(pickedRows, data.planNo, planRows.length)
    } catch (error) {
      ElMessage.error(engine.errMsg(error) || tt('取出货检验计划失败'))
    }
    return
  }
  // 生成出厂检验报告(2026-11-01,销售出库单专用入口):用户口径「当前实现方式不改变,让当前勾选
  // 对应的销售出库单时候能转跳到当前这个出厂检验报告来进行操作」。
  // 后端 2026-10-30 的 /api/oqc/preview + /api/oqc/generate(一份报告=一个产品)原样复用:
  // 这里只负责拉明细 → 弹窗勾选 → 生成 → 跳到 QC_OQC_REPORT 打开第一张。
  // ⚠ 动作名是中文数据键(ADR-0001 永不翻译),按原样比较;判空/提示见 openOqcPicker。
  if (action === '生成出厂检验报告') {
    await openOqcPicker()
    return
  }
  // 2026-10-16 注:固定组/固定项(外观·端盖两头/管身两侧、尺寸、出货重量)**不再用按钮带入** ——
  //   用户口径「不要实现使用按钮的形式进行操作…默认情况下增加三个检验」⇒ 改为**明细区分区渲染**
  //   (isSectioned / archSections):三区默认铺出、固定项以"预置空行"常在、点行即落成真行。
  // 选单通用化：任意 选X 动作且配置有 selectConfig 即走选单（对齐 PanelxForm 的通用分支）
  // 自制新增也从已审暂收行起单，保留分批占用及报告关联。
  const addSelf = routeProps.selfInspection && ['新增', '新建', '新增流程'].includes(action)
  if (addSelf || action === '选单' || action.startsWith('选')) {
    const sc = selectConfigFor(addSelf ? '选单' : action)
    if (sc) {
      // 选单通用化：列表页内嵌小弹窗勾选已审核源单据，确定后生成目标单据并打开表单（对齐 T+ 选单生单语义，不再跳转「新增」页面）
      if (routeProps.selfInspection && !cfgCache.value?.metadata?.inspectionReceiptScope) {
        ElMessage.warning(tt('当前服务尚未启用自制采购检验，请先更新后端'))
        return
      }
      selCfg.value = routeProps.selfInspection ? {
        ...sc, purchaseFlow: true, batchFlow: true,
        sourceCondition: { ...sc.sourceCondition, _inspectionScope: 'self' },
      } : sc
      selVisible.value = true
      return
    }
    ElMessage.info('演示环境暂未实现「选单」，界面与 T+ 保持一致')
    return
  }
  if (action === '新增' || action === '新建' || action === '新增流程') {
    if (isProdMold.value) return addMoldRow()
    if (cfgCache.value?.metadata?.singleDoc && current.value && current.value['编号']) {
      // 档案/单单据面板（存货档案、员工、部门等）：直接在当前单据页填写（列表页已内联可编辑），不弹新增弹窗
      ElMessage.info('请在下方列表页直接填写并保存')
      return
    }
    // 统一直接新增（2026-08-24 全量生效）：后端创建一张最新草稿单（autoCode 编号 + 单据日期=当天填入表头），
    // 刷新列表并定位到新单，在列表页内联填写（不再弹新增弹窗、不跳转表单页）。
    // 流程规范：新增时当前未保存内容直接剔除,不弹确认(directAdd 内部静默撤回占位单)
    await directAdd()
    return
  }
  // 2026-10-15:「修改」原=打开整单卡片(VoucherFormDialog),卡片已按用户口径删除,
  //   该动作也一并从工具栏摘掉(toolbarGroups 过滤),此处不再处理。
  if (['保存', '保存为草稿', '保存新增'].includes(action) && draftEditable.value) {
    if (action === '保存为草稿') {
      // 暂存:不校验(未完成的数据也可落库)
      await saveInlineDraft(action, { skipValidation: true })
      return
    }
    if (action === '保存新增') {
      // 保存当前单据(执行校验) → 成功后自动新增一页
      if (await saveInlineDraft('保存')) await directAdd()
      return
    }
    await saveInlineDraft(action)
    return
  }
  if (action === '刷新') {
    if (isRdEditPanel(panelCode.value)) return guardPageAction(() => load())
    load()
    return
  }
  if (action === '表格调整') {
    openColPrefs()
    return
  }
  if (action === '表头调整') {
    openHeadPrefs()
    return
  }
  if (action === '字段管理') {
    fieldMgrVisible.value = true
    return
  }
  // 「检验项目维护」分支已并入上面的合并分支(2026-10-09):三个动作名走同一个弹窗,此处不再重复处理。
  if (action === '分类管理') {
    // 客户/供应商档案 → 对应分类面板(金蝶同款:分类不占导航,从档案工具栏进)
    const target = cfgCache.value?.metadata?.classifyPanel
    const title = cfgCache.value?.metadata?.classifyTitle || target
    if (!target) return ElMessage.warning(tt('该面板没有可管理的分类'))
    const targetPath = `/panelx/list/${target}`
    router.push(targetPath)
    tabs.open({ path: targetPath, title: tt(title) })
    return
  }
  if (action === '二维码标签') {
    // 二维码标签(INV,2026-09-24 改版,用户拍板):勾行 → 选择纸型 → 七字段标签
    // (订单编号/供应商名称/物料编码/物料规格/数量/批次/生产日期,编码·规格取行,其余手填);
    // 二维码=公司代码@物料编码[@批号](print-formats.printProductCards 本地生成;旧 /report/qr-label 暂留可回滚)
    // WHLOC 仓位(2026-09-28;2026-10-08 库位→仓位术语统一):同款勾选即打,
    // 卡面=仓库/仓位地址/仓位编码(printLocationCards),二维码=仓库编码@仓位编码(2026-10-18 去地址段);
    // 勾选行键=仓库+仓位编码 复合(后端 qrLabelKind/qrLabelScopeKey 分发)
    const whloc = cfgCache.value?.metadata?.qrLabelKind === 'whloc'
    const sel = qrSel.value
    const rows = []
    for (const b of blocks.value) {
      for (const r of archRows(b)) {
        const k = qrRowKey(r)
        if (!k || !sel.has(k)) continue
        if (whloc) rows.push({ 仓库: r['仓库'], 仓库编码: r['仓库编码'], 仓位地址: r['仓位地址'], 仓位编码: r['仓位编码'] })
        else rows.push({ 编码: k, 规格: r['规格型号'] || r['型号'] || '' })
      }
    }
    if (!rows.length) return ElMessage.warning(tt(whloc ? '请先勾选要打印的仓位' : '请先勾选要导出的商品'))
    const paper = await chooseLabelPaper()
    if (paper) await (whloc ? printLocationCards(rows, { paper }) : printProductCards(rows, { paper }))
    return
  }
  // 文件类面板(文书式):「删除」= 整单删除(草稿直接作废;已归档提交删除申请,管理员审批)
  if (isApprovalDoc.value && (action === '删除' || action === '删除单据')) {
    if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
    const no = current.value['编号'] || current.value['单据编号'] || ''
    try {
      await ElMessageBox.confirm(
        `${tt('确定删除整张单据？')}（${tt('草稿')}${tt('直接作废')}；${tt('已归档')}${tt('需管理员审批通过后删除')}）`,
        tt('删除确认'),
        { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') },
      )
    } catch (e) {
      return
    }
    try {
      if (docNoOf(cur.value) !== no || !no) return
      const res = await engine.callButton({ panelCode: panelCode.value, buttonName: '删除',
        formData: { 编号: no }, buttonParam: {}, editHeaders: rdEdit.headers(panelCode.value, no) })
      ElMessage.success(res?.['单据状态'] === '删除申请中' ? `${no} 删除申请已提交，待管理员审核` : `${no} 已删除`)
      delMode.value = false
      delSel.value = []
      load()
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || '删除失败')
    }
    return
  }
  if (action === '删除单据') {
    if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
    const no = current.value['编号'] || current.value['单据编号'] || ''
    try {
      await ElMessageBox.confirm(tt('确认删除整张单据 {no}？该操作不可恢复。').replace('{no}', no), tt('删除单据确认'), { type: 'warning' })
    } catch (e) {
      return
    }
    try {
      await engine.deleteForms({ panelCode: panelCode.value, rowCodes: [no] })
      ElMessage.success('单据已删除：' + no)
      delMode.value = false
      delSel.value = []
      load()
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || '删除失败')
    }
    return
  }
  if (action === '删除') {
    if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
    if (!delMode.value) {
      delMode.value = true
      ElMessage.info('已进入删除模式：勾选要删除的行，再点「删除」确认；点「刷新」或翻页取消')
      return
    }
    if (!delSel.value.length) return ElMessage.warning(tt('请先勾选要删除的行'))
    try {
      await ElMessageBox.confirm(tt('确认删除勾选的 {n} 行明细？').replace('{n}', delSel.value.length), tt('删除确认'), { type: 'warning' })
    } catch (e) {
      return
    }
    try {
      // 勾选删除：从当前单据对应明细中移除所选行（按对象引用匹配）
      const blk = blocks.value.find((x) => x.isMain)
      const tab = blk ? activeTab(blk) : null
      const key = tab ? tab.key : 'items'
      const items = cur.value.detail && Array.isArray(cur.value.detail[key]) ? cur.value.detail[key] : []
      // 档案面板:删除走**显式作废行id**(不再靠"缺席即删除"推断)——先取 id 再摘行,
      // 提交内容仍是"只提交改动行"(其余行原样不动)
      const removedIds = singleDocMode.value
        ? delSel.value.map((r) => archiveRowIdOf(r)).filter(Boolean) : []
      const remain = items.filter((it) => !delSel.value.includes(it))
      // 2026-12-05:最后一行不能靠「删除」清空。这条路直接发保存、**不经过 saveInlineDraft 的
      // 「请至少添加一行明细」校验**,删到 0 行时载荷就是 detail.items=[];后端 upsertLineRows 的
      // 「缺席行=已删除」会把这行软删 ⇒ 单据变成"有表头没明细"的空单(2026-12-02/12-03 两张
      // 来料检验单 IJ-2026-11-0005 / IJ-2026-12-0002 就是这么来的,取证见
      // tools/archive/_qcinsp-empty-20261205/)。要作废整张单请用「删除单据」。
      if (!singleDocMode.value && !remain.length) {
        ElMessage.warning(tt('这是最后一行明细：删掉会让整张单据没有明细，如要作废整张单据请用「删除单据」'))
        return
      }
      const head = { ...cur.value }
      delete head.detail
      delete head['编号']
      delete head['单据状态']
      delete head['创建时间']
      delete head['更新时间']
      delete head['发起人编号']
      const detailPayload = singleDocMode.value
        ? Object.fromEntries(Object.keys(cur.value.detail || {}).map((k) => [k, changedArchiveRows()]))
        : { ...(cur.value.detail || {}), [key]: remain }
      await engine.callButton({
        panelCode: panelCode.value,
        buttonName: '保存',
        formData: {
          ...head, 编号: cur.value['编号'], detail: detailPayload,
          ...(removedIds.length ? { 作废行id: removedIds } : {}),
        },
        buttonParam: archiveSaveParam(),
      })
      ElMessage.success('已删除 ' + delSel.value.length + ' 行')
      delMode.value = false
      delSel.value = []
      load()
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || '删除失败')
    }
    return
  }
  if (['中止执行', '整单中止', '草稿', '取消中止', '提交审批', '审批通过', '驳回审批'].includes(action)) {
    if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
  }
  // 人工审核：确认弹窗 + 审核意见（选填）；审核人取当前登录人（后端从 JWT 取）
  let auditOpinion = ''
  // 「申请修改」的修改原因(2026-09-30);2026-10-18 起「弃审」在归档态也会写它(融合后由弃审发起申请)
  let modifyReason = ''
  if (action === DIRECT_AUDIT_ACTION) {
    if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
    // 2026-11-13:直审只服务「没提交审批」的单据(草稿 / 修改中);
    // 已提交的在审批流里走「审批通过」—— 这里提前拦住并把该走哪条路说清(后端同口径拒绝)。
    const stNow = String(current.value['单据状态'] || '')
    if (!['草稿', '修改中'].includes(stNow)) {
      return ElMessage.warning(IN_APPROVAL.includes(stNow)
        ? tt('该单已提交审批：请用「审批通过」完成审批')
        : tt('仅草稿状态可审核，已审核单据不允许再次审核'))
    }
    const no = current.value['编号'] || current.value['单据编号'] || ''
    try {
      const { value } = await ElMessageBox.prompt(
        tt('单据：{no}（当前状态：{st}）').replace('{no}', no).replace('{st}', tt(stNow || '')),
        tt('人工审核确认'),
        {
          confirmButtonText: tt('确认审核'),
          cancelButtonText: tt('取消'),
          inputType: 'textarea',
          inputPlaceholder: tt('审核意见（选填）'),
        }
      )
      auditOpinion = value || ''
    } catch (e) {
      return
    }
  } else if (action === '弃审') {
    // 2026-10-18 用户口径:把「弃审」与「申请修改」融合成一个「弃审」按钮 ——
    //   · 已审核 / 修改中:直接弃审(修改中 = 申请修改已获批);
    //   · 已归档:不允许直接弃审,先让用户填「修改原因」发起申请修改,管理员批到「修改中」后再点弃审。
    //   (此前前端写死 !===='已审核' 直接弹「仅已审核状态可弃审」,把归档单挡在门外,与后端不一致)
    if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
    const st = String(current.value['单据状态'] || '')
    if (st === '已归档') {
      const noMod = current.value['编号'] || current.value['单据编号'] || ''
      try {
        const { value } = await ElMessageBox.prompt(
          tt('单据：{no} 已归档。归档单据需先「申请修改」并经管理员审批(进入修改中)后才能弃审。\n请填写修改原因，现在就发起申请：').replace('{no}', noMod),
          tt('申请修改'),
          {
            confirmButtonText: tt('提交修改申请'),
            cancelButtonText: tt('取消'),
            inputType: 'textarea',
            inputPlaceholder: tt('修改原因（必填）'),
            inputValidator: (v) => (v && v.trim() ? true : tt('修改原因不能为空')),
          }
        )
        modifyReason = (value || '').trim()
        if (!modifyReason) return
        action = '申请修改'
      } catch (e) {
        return
      }
    } else if (!['已审核', '修改中', '已生效'].includes(st)) {
      return ElMessage.warning(tt('仅已审核或修改中状态可弃审'))
    } else {
      // 已转过 ERP 的单据弃审:确认框里必须把"先去金蝶删掉那张"说清(2026-11-12 用户口径:
      // 弃审→审核→重推是正常流程,MES 改错就靠它;但旧单不清就会在金蝶留两张)
      const erpNo = String(current.value['ERP单号'] || '').trim()
      const pushed = String(current.value['是否已转ERP'] || '') === '是' || erpNo !== ''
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
  }
  try {
    // 审批流：提交审批/审批通过（确认+意见）、审批驳回（意见必填）、审批情况（历史弹窗）
    let approvalOpinion = ''
    // (modifyReason 已在函数上方统一声明 —— 2026-10-18 弃审在归档态会先发起申请修改)
    if (action === '提交审批' || action === '审批通过') {
      if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
      // 提交审批:草稿或修改态(文件类申请修改经审批)可提交;审批通过:审批中(一级)/待二级审批(二级)
      if (action === '提交审批') {
        if (!['草稿', '修改中'].includes(current.value['单据状态'])) return ElMessage.warning('仅草稿或修改中状态可提交审批')
      } else if (!IN_APPROVAL.includes(current.value['单据状态'])) {
        return ElMessage.warning('仅审批中、待二级审批或待批准状态可审批通过')
      }
      // 产品信息表一级节点(状态=审批中):走「选取二级审核人」弹窗(二级签核人由一级指定)
      // 外部开发样品申请单单独走配方回填弹窗
      if (action === '审批通过' && (
        (target.panel === 'RD_PROD_INFO' && target.status === '审批中')
        || (target.panel === 'RD_SAMPLE_EXT' && ['审批中', '待二级审批'].includes(target.status))
      )) {
        if (draftEditable.value) {
          const saved = await saveInlineDraft('保存', { silent: true })
          if (!saved) return
        }
        // 只有已进入二级的旧单沿用原节点。
        if (String(panelCode.value) === 'RD_SAMPLE_EXT') {
          return openSampleL1(target, target.status === '待二级审批' ? 2 : 1)
        }
        return openL2Pick(target)
      }
      // 立项申请表(2026-10-08 流程图②):审批通过与项目定级是同一步骤的两个动作 ⇒ 走「审批通过 + 定级」弹窗。
      // 其余面板保持原样(意见确认框)。
      if (action === '审批通过' && panelCode.value === 'RD_APPROVAL') {
        if (draftEditable.value) {
          const saved = await saveInlineDraft('保存', { silent: true })
          if (!saved) return
        }
        return openRdApprove(target)
      }
      // 测试申请单(2026-10-29 用户口径「借鉴前面的立项申请的流程,现在也加上在审批的时候可以
      // 分发对应的负责人去测试之后填写数据记录表」):审批通过与分发测试负责人同一步骤 ⇒ 专用弹窗。
      if (action === '审批通过' && panelCode.value === 'RD_DOM_TEST') {
        if (draftEditable.value) {
          const saved = await saveInlineDraft('保存', { silent: true })
          if (!saved) return
        }
        return openDomApprove(target)
      }
      // 产品变更申请表(2026-11-11):审批通过要**同时落签字与日期**到纸面「批准/签字/日期」三格
      //   ⇒ 专用弹窗（通用 prompt 只有一个意见框，收不到签字/日期）。
      if (action === '审批通过' && panelCode.value === 'RD_CHANGE') {
        if (draftEditable.value) {
          const saved = await saveInlineDraft('保存', { silent: true })
          if (!saved) return
        }
        return openChangeApprove(target)
      }
      const no = current.value['编号'] || current.value['单据编号'] || ''
      const caption = productSecondStage.value ? approveBtnLabel.value : actionCaption(panelCode.value, action)
      try {
        const { value } = await ElMessageBox.prompt(
          tt('单据：{no}（当前状态：{st}）').replace('{no}', no).replace('{st}', current.value['单据状态'] || ''),
          tt('{action}确认').replace('{action}', tt(caption)),
          { confirmButtonText: tt('确认{n}').replace('{n}', tt(caption)), cancelButtonText: tt('取消'), inputType: 'textarea', inputPlaceholder: tt(action === '审批通过' ? '审批意见（选填）' : '提交说明（选填）') }
        )
        approvalOpinion = value || ''
      } catch (e) {
        return
      }
    } else if (action === '申请修改') {
      // 2026-09-30 需求(《产品开发系统需求汇总.xlsx》sheet「数据记录表」第 2 条:
      //   「修改:不需要反审核,只需填写修改原因」):申请修改**必须填原因**。
      // 用户口径「改完需要再审核」⇒ 本处只补这一格,后面的
      //   「申请修改 → 管理员批 → 改 → 提交审批 → 管理员批 → 再归档」闭环原样不动。
      // 原因随 formData 的「修改原因」键发到后端(PanelxList 此前对申请修改**没有任何输入框**,
      // 后端 modifyRequest 拿到的原因因此恒为空串)。
      //
      // ⚠ 2026-10-19 修「点击弃审会弹两次窗」:已归档单据点「弃审」时,上面那段弃审分支
      //   已经弹过一次「申请修改」并收集到 modifyReason(然后把 action 改成 '申请修改') ——
      //   这里若再弹一次,用户就得填两遍、且第一遍白填。所以**原因已有时直接跳过弹窗**。
      if (!modifyReason) {
        if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
        const noMod = current.value['编号'] || current.value['单据编号'] || ''
        try {
          const { value } = await ElMessageBox.prompt(
            tt('单据：{no}（当前状态：{st}）\n请写明本次要修改什么、为什么改').replace('{no}', noMod).replace('{st}', current.value['单据状态'] || ''),
            tt('申请修改确认'),
            {
              confirmButtonText: tt('提交修改申请'),
              cancelButtonText: tt('取消'),
              inputType: 'textarea',
              inputPlaceholder: tt('修改原因（必填）'),
              inputValidator: (v) => (v && v.trim() ? true : tt('修改原因不能为空')),
            }
          )
          modifyReason = value || ''
        } catch (e) {
          return
        }
      }
    } else if (action === '审批驳回') {
      if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
      if (!IN_APPROVAL.includes(current.value['单据状态'])) return ElMessage.warning(tt('仅审批中、待二级审批或待批准状态可审批驳回'))
      const no = current.value['编号'] || current.value['单据编号'] || ''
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
      if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
      approvalNo.value = current.value['编号'] || current.value['单据编号'] || ''
      approvalVisible.value = true
      return
    } else if (['提交会签', '会签通过', '会签驳回', '撤回会签'].includes(action)) {
      // 产品变更申请单会签组(2026-09-21):驳回必须填意见;其余给一次确认(会签=对别人负责的动作)
      if (!current.value) return ElMessage.warning(tt('请先选择一行数据'))
      const no2 = current.value['编号'] || current.value['单据编号'] || ''
      try {
        if (action === '会签驳回') {
          const { value } = await ElMessageBox.prompt(
            tt('单据：{no}（当前状态：会签中）\n驳回必须填写意见').replace('{no}', no2),
            tt('会签驳回确认'),
            { confirmButtonText: '确认驳回', cancelButtonText: '取消', inputType: 'textarea',
              inputPlaceholder: tt('驳回意见（必填）'), inputValidator: (v) => (v && v.trim() ? true : tt('会签驳回必须填写意见')) }
          )
          approvalOpinion = value || ''
        } else {
          await ElMessageBox.confirm(
            tt('单据：{no}（当前状态：{st}）').replace('{no}', no2).replace('{st}', current.value['单据状态'] || ''),
            action + '确认',
            { confirmButtonText: '确认' + action, cancelButtonText: '取消', type: 'warning' }
          )
          if (action === '会签通过') approvalOpinion = ''
        }
      } catch (e) {
        return
      }
    }
    let actionDocumentNo = current.value?.['编号'] || current.value?.['单据编号'] || ''
    const patrol = patrolSubmission(panelCode.value, action, actionDocumentNo)
    // 列表页草稿是前端内联编辑态；审核/提交审批前必须先落库，否则状态刷新后会显示数据库中的旧空明细。
    // (提交会签同此:需会签/会签人 是头字段,刚填的必须先生效,否则后端按库里的旧值判"没填会签人")
    // 2026-10-17 用户报障「未保存可以直接审核,出现错误」:保存没过必填校验时,提示必须**归因到这次审批动作**
    // (reason=action ⇒「审核前需先保存：请至少添加一行明细」),否则用户只看到一句与审核无关的校验错误。
    // 会签通过(2026-11-24):会签人刚在纸面填的本部门意见必须先落库，否则服务端盖章时读到的还是旧内容。
    const needsSaveBefore = ['审核', '提交审批', '提交会签'].includes(action)
      ? draftEditable.value
      : (action === '会签通过' && (draftEditable.value || changeSignoffFillOpen.value))
    if (needsSaveBefore) {
      const saved = await saveInlineDraft('保存', { silent: true, reason: action, patrol })
      if (!saved) return
      actionDocumentNo = docNoOf(current.value)
      // 文件类正常保存已送审，不能再次对同一张单发起提交。
      if (isRdEditPanel(panelCode.value) && !isDraftState(cur.value.单据状态)) {
        ElMessage.success(tt(cur.value.单据状态))
        return
      }
    }
    // 转ERP 推送期间置"进行中":按钮随即置灰(见 isDisabled/disabledReason),连点不会发第二次请求
    // ── 来料检验单数量差异**软确认**(2026-12-04 用户口径:「合格数量与不合格数量总和不等于送料数量,
    //   在提交审核的时候要弹窗提示,点确认才可以提交,审核也是一样」):
    //   ① 先按**界面上的当前行**算一遍(即时,不用等一次往返;判定/文案是纯函数,见 business/inspQtyCheck.js);
    //   ② 有差额 ⇒ 弹「仍然提交 / 返回核对」,确认后带 确认数量差异='Y' 重发(后端据此放行并写备注);
    //   ③ 服务端还会按**库里的行**再算一遍(不点保存直接提交、别人刚改过库都能拦住)——
    //      它拒的时候这里捕获那句话再问一次,用户确认后带标志重发:不让"弹窗没弹"变成静默提交。
    let inspQtyConfirmed = false
    const inspQtyGate = String(panelCode.value) === INSP_QTY_PANEL && INSP_QTY_ACTIONS.includes(action)
    if (inspQtyGate) {
      const d0 = (cur.value && cur.value.detail) || {}
      const dk0 = Object.keys(d0).find((k) => Array.isArray(d0[k]))
      const rows0 = dk0 ? d0[dk0] : []
      const diffs = hasInspQtyGrid(rows0) ? inspQtyDiffs(rows0) : []
      if (diffs.length) {
        try {
          await ElMessageBox.confirm(inspQtyText(diffs), tt('检验数量不一致'), {
            confirmButtonText: tt('仍然提交'), cancelButtonText: tt('返回核对'), type: 'warning',
          })
          inspQtyConfirmed = true
        } catch (e) {
          return
        }
      }
    }
    // 载荷构造抽成函数:确认后要**重发**同一份(第二次必须带上 确认数量差异)
    const actionPayload = () => (target || current.value
      ? {
        ...(target ? checkedApproval(target) : { 编号: current.value['编号'] }),
        ...patrol?.fields(panelCode.value, docNoOf(current.value)),
        ...(auditOpinion !== '' ? { 审核意见: auditOpinion } : {}),
        ...(approvalOpinion !== '' ? { 审批意见: approvalOpinion } : {}),
        ...(modifyReason !== '' ? { 修改原因: modifyReason } : {}),
        ...(inspQtyConfirmed ? { [INSP_QTY_CONFIRM_KEY]: 'Y' } : {}),
      }
      : {})
    // 转ERP 推送期间置"进行中":按钮随即置灰(见 isDisabled/disabledReason),连点不会发第二次请求
    if (action === '转ERP') erpPushing.value = true
    let res
    try {
      res = await engine.callButton({
        panelCode: panelCode.value,
        buttonName: action,
        formData: actionPayload(),
        editHeaders: rdEdit.headers(panelCode.value, actionDocumentNo),
        buttonParam: {},
        // 转ERP 要连金蝶(取 token + 保存),15 s 默认值会把"推送成功但慢"错报成失败(见 erpOutcome.js)
        ...(action === '转ERP' ? { timeoutMs: ERP_CALL_TIMEOUT_MS } : {}),
      })
    } catch (e) {
      const emsg = engine.errMsg(e) || ''
      if (inspQtyGate && !inspQtyConfirmed && emsg.includes(INSP_QTY_MSG_PREFIX)) {
        await ElMessageBox.confirm(emsg, tt('检验数量不一致'), {
          confirmButtonText: tt('仍然提交'), cancelButtonText: tt('返回核对'), type: 'warning',
        })
        inspQtyConfirmed = true
        res = await engine.callButton({
          panelCode: panelCode.value, buttonName: action, formData: actionPayload(), buttonParam: {},
        })
      } else {
        throw e
      }
    }
    if (target?.panel === 'RD_PROD_INFO') {
      ElMessage.success(tt('操作成功'))
      await refreshProductReview(target.no)
      return
    }
    // 2026-12-04 用户口径「弃审后下游还有单据要通知,用弹窗提示,不写备注」:
    //   弃审时下游**草稿**不再作废(只释放占用),重新生单才会把它们覆盖成改过的数据;
    //   不重新生单直接去审核下游,用的还是旧数据。这里一次说清单号,避免现场踩空。
    if (action === '弃审' && Array.isArray(res?.['下游草稿待覆盖']) && res['下游草稿待覆盖'].length) {
      ElMessageBox.alert(
        tt('本单生成的下游草稿单仍保留：{nos}。\n请重新生单覆盖它们（单号不变，数据会按本次修改重写）；若跳过重新生单直接审核下游，用的仍是旧数据。')
          .replace('{nos}', res['下游草稿待覆盖'].join('、')),
        tt('下游草稿待重新生单'),
        { type: 'warning', confirmButtonText: tt('知道了') },
      ).catch(() => {})
    }
    // 产品信息表提交审批后:**跳到「产品文件列表 · 流程全览」**并把该产品展开(2026-11-06 用户口径:
    //   「产品信息表在提交审批之后跳转到产品文件列表，可以查看流程信息」)。
    // 为什么带 flow=1 + product=<编号>:产品文件列表默认是矩阵视图,流程全览才是这个动作想要的落点;
    //   带产品编号过去会高亮那一行并自动展开它的五个节点,不用再找。
    if (action === '提交审批' && String(panelCode.value) === 'RD_PROD_INFO') {
      const prod = String(current.value?.['产品编号'] || '').trim()
      ElMessage.success(tt('已提交审批，正在打开产品文件列表的流程全览'))
      tabs.close(ownPath.value)
      const target = { path: '/panelx/list/RD_PROD_DOCLIST', query: prod ? { product: prod, flow: '1' } : { flow: '1' } }
      router.push(target)
      tabs.open({ path: target.path, title: tt('产品文件列表') })
      return
    }
    // 送料暂收单「生单」按商品基本档案「来料检验」**逐行分流**(2026-10-05 用户口径):
    // 一张暂收单可能同时产出 来料检验单 + 采购入库单,后端把实际生成的清单放在 res['生成清单'] —— 这里逐张说清,
    // 再跳到第一张(通用 gotoPanel 分支只会报一张,会把"其实还生成了另一张"瞒掉)。
    if (Array.isArray(res?.['生成清单']) && res['生成清单'].length) {
      const made = res['生成清单']
      const parts = made.map((m) => `${tt(m['面板名称'])} ${m['编号']}（${m['行数']} ${tt('行')}）`).join('、')
      ElMessage.success(`${tt('已生成')} ${parts}，${tt('请在列表页继续填写')}`)
      const missing = res['未登记商品']
      if (Array.isArray(missing) && missing.length) {
        ElMessage.warning(`${tt('商品档案未登记的商品按免检（否）处理')}：${missing.join('、')}`)
      }
      const targetPanel = made[0]['面板']
      const targetPath = made[0]['自制采购'] ? SELF_PURCHASE_PATH : `/panelx/list/${targetPanel}`
      tabs.close(ownPath.value)
      const docNo = made[0]['编号']
      router.push(generatedDocTarget(targetPath, docNo))
      tabs.open({ path: targetPath, title: targetPanel })
      return
    }
      if (res?.gotoPanel) {
      if (res.gotoPanel === 'WORK_ORDER_LIST') {
        // 单轨(2026-09-26):生产工单落 plang,前往生产工单列表页(独立路由,非 panelx 面板)
        ElMessage.success(`已生成生产工单：${(res['编号清单'] || [res['编号']]).join('、')}`)
        tabs.close(ownPath.value)
        router.push('/prod/plan/workOrderList')
        tabs.open({ path: '/prod/plan/workOrderList', title: '生产工单' })
        return
      }
      // 推式生单：即使目标页签已经打开，也要定位到本次生成的单据。
      ElMessage.success(`已生成${res.gotoPanel}：${res['编号']}，请在列表页继续填写`)
      const targetPath = `/panelx/list/${res.gotoPanel}`
      tabs.close(ownPath.value) // 关闭当前源面板页签（页签被目标面板替换）
      router.push(generatedDocTarget(targetPath, res['编号']))
      tabs.open({ path: targetPath, title: res.gotoPanel })
      return
    }
    // 2026-11-09 用户报障「已转的没弃审也能再转,而且一直显示转ERP执行成功」:
    //   服务端对已转单据**不重复推送**,只在 data.message 里回一句「该单据已转入ERP」;
    //   这里原来无条件弹「执行成功」⇒ 用户以为又转成功了。口径见 core/views/erpOutcome.js(有单测)。
    if (action === '转ERP') {
      const o = erpOutcome(res)
      if (o.already) ElMessage.warning(erpOutcomeText(o, tt))
      else ElMessage.success(panelCode.value === 'WO_REPORT' && action === '提交审批' ? tt('报工已提交并生效') : `「${action}」执行成功`)
    } else {
      ElMessage.success(panelCode.value === 'WO_REPORT' && action === '提交审批' ? tt('报工已提交并生效') : `「${action}」执行成功`)
    }
    // 2026-11-30 用户口径：审批通过/审核完成后，当前纸面必须还是**这张刚审完的单**，
    // 不能因为单据从「未完成」挪到「已完成」、当前页签被过滤掉就跳去另一张。
    // ⇒ 先切到「已完成」页签，再用 _docNo 精确把它捞回来（不只是碰运气看它是否在第一页）。
    if (action === '审批通过' || action === '审核') {
      await focusDocAfterApprove(actionDocumentNo)
      if (panelCode.value === 'QC_SELF_INSP_REC' && res?.['试产材料使用申请单号']) {
        gotoLinkedDoc(res['试产材料使用申请单号'], 'QC_SCP')
      }
    } else {
      await load()
    }
    // 立项申请表：提交审批成功后自动跳「项目流程管控」（2026-11-06 用户口径
    //   「填写提交之后自动跳转到项目流程管控」）。
    // 跳转带上该立项单号 —— 流程页按 ?docNo= 直接定位到这张项目的 10 步时间轴，
    // 不用用户再搜一次。关掉当前页签再开流程页，与既有 gotoPanel 分支同一做法。
    if (action === '提交审批' && panelCode.value === 'RD_APPROVAL') {
      const flowNo = actionDocumentNo || ''
      const targetPath = '/rd/projectFlow'
      tabs.close(ownPath.value)
      router.push({ path: targetPath, query: flowNo ? { docNo: flowNo } : {} })
      tabs.open({ path: targetPath, title: tt('项目流程管控') })
      return
    }
    if (action !== '审批通过' && action !== '审核') {
      const actionIndex = list.value.findIndex((item) => (
        (item['编号'] || item['单据编号'] || item['锭号']) === actionDocumentNo
      ))
      if (actionIndex >= 0) curIdx.value = actionIndex
    }
  } catch (e) {
    // 转ERP 超时不等于失败:服务端可能还在推(金蝶慢),提示"先刷新确认"而不是英文的 timeout 报错
    const erpFail = action === '转ERP' ? erpFailureOutcome(e) : { key: '' }
    if (erpFail.key) { ElMessage.warning(tt(erpFail.key)); return }
    const msg = patrolError(approvalError(engine.errMsg(e), tt, action, e?.code), tt) || '按钮执行失败'
    // 按钮(保存/提交)被服务端必填拦下时,同样翻到缺失字段所在页并高亮
    focusMissingField(missingKeyFromMessage(msg))
    if (msg.includes('演示环境暂未实现')) ElMessage.info(msg)
    else ElMessage.error(msg)
  } finally {
    // 无论成败都要放开:卡在 true 会让这张单的转ERP 按钮永久点不动
    if (action === '转ERP') erpPushing.value = false
  }
}

async function onScanApply(payload) {
  if (isRdEditPanel(panelCode.value) && !draftEditable.value) {
    if (!rdCanEdit.value || productDraftReadOnly.value) return ElMessage.warning(editHint.value)
    newRdPaper()
  }
  if (!draftEditable.value) {
    try {
      const created = await engine.callButton({ panelCode: panelCode.value, buttonName: '保存', formData: {}, buttonParam: {} })
      const documentNo = created?.['编号'] || created?.formNo
      if (!documentNo) throw new Error('未返回单据编号')
      await load()
      const index = list.value.findIndex((row) => row['编号'] === documentNo)
      curIdx.value = index >= 0 ? index : 0
    } catch (error) {
      ElMessage.error(engine.errMsg(error) || '新建草稿失败')
      return
    }
  }

  const fields = new Map(headerFields.value.map((field) => [headerFieldKey(field), field]))
  for (const [key, value] of Object.entries(payload?.header || {})) {
    const field = fields.get(key)
    if (!field || field.hidden || field.computed || field.autoCode || headerFieldLocked(field)) continue
    cur.value[key] = value
  }

  if (!cur.value.detail) cur.value.detail = {}
  const tabMap = new Map((cfgCache.value?.detail?.tabs || []).map((tab) => [tab.key, tab]))
  for (const [tabKey, rows] of Object.entries(payload?.detail || {})) {
    const tab = tabMap.get(tabKey)
    if (!tab || !Array.isArray(rows)) continue
    const writable = new Set((tab.fields || []).filter((field) => !field.hidden && !field.computed).map((field) => field.dataName))
    const recognizedRows = rows.map((row) => Object.fromEntries(
      Object.entries(row || {}).filter(([key]) => writable.has(key)),
    ))
    cur.value.detail[tabKey] = payload?.detailMode === 'append'
      ? [...(cur.value.detail[tabKey] || []), ...recognizedRows]
      : recognizedRows
    for (const row of cur.value.detail[tabKey]) calculateDetailRow(tabKey, row)
  }
  ElMessage.success('识别数据已填入草稿，请核对后保存')
}

/** 当前 list 属于哪个面板（load 成功时落账；切面板清空 list 时归零）。见 consumeFocusQuery 的时序闸门 */
let loadedPanelCode = ''
let listRequestId = 0

async function load(clamping = false, retainNo = '') {
  const requestId = ++listRequestId
  // 本次取数对应的面板码：响应回来时若已切走面板，不能把"新面板的 list 已就绪"记错
  const loadCode = String(panelCode.value)
  delMode.value = false
  delSel.value = []
  archPage.value = 1 // 档案分页随每次载入回到首页
  // 切面板:左栏勾选(批量生单)清零(同一面板的刷新/翻页保留勾选,方便翻页挑单)
  if (railPanelCode !== String(panelCode.value)) {
    railPanelCode = String(panelCode.value)
    railChecked.value = []
    // 状态页签随面板复位:默认键见 RAIL_STATUS_TABS 的**第一项**(QC_PROC_INSP = 未完成,
    // 2026-11-11 用户口径「打开页面的默认选项」);别把上一张单的页签带到下一张单。
    railStatusTab.value = railStatusTabDefault.value
    // 左栏排序方式随面板复位:读该面板自己记住的值(2026-12-03)。同一面板内翻页/查询保留。
    railSortMode.value = readRailSort(railPanelCode)
    // 左栏日期范围随面板复位:切面板后重新从后端取「当前会话生效值」(2026-12-07 供应商采购打印)
    railDateInited = false
    railDatePromise = null
    railDateFrom.value = ''
    railDateTo.value = ''
  }
  if (invalidPanel.value) {
    // 路由已离开面板列表(跳到 /rd/selfmadeEntry 等自定义页)时不再提示:
    // keep-alive 里失活实例收到全局路由变化会走到这里,旧写法会在别人的页面上弹「面板编号无效」。
    if (isFrontPage() && String(route.path || '').startsWith('/panelx/list/')) {
      ElMessage.error('面板编号无效，请从菜单重新进入')
    }
    return
  }
  await loadCrg() // 配置先行(弹窗门依赖 metadata.reportQueryDialog)
  // 左栏日期范围(2026-12-07 供应商采购打印):初值来自后端「当前会话生效值」,只取一次
  await ensureRailDateRange()
  if (requestId !== listRequestId || String(panelCode.value) !== loadCode) return
  // 库存报表弹窗门(台账/收发存汇总):没查过就先把条件弹窗亮着,并跳过列表取数。
  // ⚠ 2026-10-20 重写:原判据 `reportQueryDialog && !rqdDone` 不认"弹窗已经开着" ——
  //   load() 在一轮里会被十几处调用(切面板双触发 / 刷新 / 弹窗关闭后…),于是弹窗会被重开,
  //   表现为「重复弹窗」,且重开时条件草稿已被清掉(用户观感=查询条件丢了)。
  //   现在只认 openReportQueryIfNeeded():它已含 dialogVisible + 重入闸,且**不重置**用户已填条件。
  if (openReportQueryIfNeeded(false)) {
    loading.value = false
    list.value = []
    total.value = 0
    return
  }
  loading.value = true
  try {
    loadReportTemplates() // 服务端报表入口(该面板有模板才显示;不阻塞列表)
    const params = { panelCode: loadCode, condition: { ...condition }, pageNo: query.pageNo, pageSize: query.pageSize }
    // 老后端会忽略分栏条件。分批更新时不能把外购单误列在自制入口。
    if (routeProps.selfInspection && !cfgCache.value?.metadata?.inspectionScope) {
      list.value = []
      total.value = 0
      ElMessage.warning(tt('当前服务尚未启用自制采购检验，请先更新后端'))
      return
    }
    if (loadCode === 'QC_INSP') params.condition._inspectionScope = routeProps.selfInspection ? 'self' : 'external'
    // 列表排序方式(2026-12-03):只在「未处理优先」且本面板有该能力位时才发;其余情况一个字节都不多发,
    // 后端缺省口径 = 单据日期倒序(与改动前完全一致)。
    // ⚠ 能力位由**后端**下发(metadata.pendingSort = 单据表上有 是否已转ERP 列),前端不自己猜面板名单。
    // ⚠ 判据收在 @/business/railSort.railSortParam(纯函数 + 单测),两处各写一份必然漂移。
    const sortParam = railSortParam({ enabled: railSortOn.value, mode: railSortMode.value })
    if (sortParam) params.sortMode = sortParam
    // 供应商门户(2026-10-25):供应商账号看采购订单时,取数**强制**带本供应商编码。
    // 服务端 QueryService 把它解析成 `供应商编码 LIKE 值` 并 AND 进 WHERE(与「查询」弹窗里
    // 选供应商同一口径),页面版式/交互与采购订单面板完全一致,只有数据范围不同。
    // ⚠ 键名以双下划线开头:与 _whCode/_itemCode 同族的「控制键」,不占用业务字段名,
    //   也不会被写进 condition(切面板/reset 都不影响它 —— 它在请求时现取登录态)。
    if (supplierScope.value) params.condition[SUPPLIER_SCOPE_KEY] = supplierScope.value
    // 库存明细左栏「分仓库」的过滤条件**在请求时派生**,不写进共用的 condition ——
    //   condition 由各面板共享、切面板时会被 reset 清空(顺序一变就互相影响);
    //   2026-10-15 用户报「库存明细的查询会影响到库存状况表」就是这类跨面板串味。
    //   用户 2026-10-15(第七轮):**不勾选 = 显示全部**(勾一次仓只是为了收窄,别让人每次都得先勾),
    //   所以这里只在真选了仓库时才加条件;勾选即查询、单选由左栏控制。
    if (isStockDetail.value && whDockSelected.value) params.condition._whCodes = whDockSelected.value
    // 左栏「单据状态」页签(2026-11-10,仅 QC_PROC_INSP):与上面 _whCodes 同款「请求时派生」控制键 ——
    //   不写进共用 condition(切面板会被 reset 清掉、还会串到别的面板);
    //   控制键以 _ 开头,后端只对登记在 STATUS_TAB_PANELS 的面板认这个键(其余面板收到即忽略);
    //   'all' 不传键 = 与改动前同一条 SQL(零影响),done/todo 由后端按 docStatus() 同一口径拼 WHERE。
    if (railStatusTabs.value.length && railStatusTab.value !== 'all') params.condition._statusTab = railStatusTab.value
    // 左栏「日期范围」(2026-12-07,供应商采购打印):与 _statusTab 同款请求时派生控制键,
    // 后端只对登记在 DATE_RANGE_PANELS 的面板认;空 = 该端不设边界(截止空 = 至今)。
    if (railDateFilter.value) {
      if (railDateFrom.value) params.condition._dateFrom = railDateFrom.value
      if (railDateTo.value) params.condition._dateTo = railDateTo.value
    }
    // 模糊搜索生效中:叠加字段条件(后端 AND)与「全部字段」关键字
    if (fuzzyApplied.value?.valid) {
      Object.assign(params.condition, fuzzyApplied.value.condition || {})
      if (!query.keyword && fuzzyApplied.value.keyword) params.keyword = fuzzyApplied.value.keyword
    }
    if (query.keyword) params.keyword = query.keyword
    // 高级筛选服务端化:报表(平表)与单据(2026-09-24 起)都随查询 POST advFilters,后端逐条 AND 并入
    // WHERE → 全表过滤,分页 totalSize 与导出一致;单据面板只认头表字段(行级字段后端剔除)。
    // 台账期初/期末合成行按 仓库+存货+日期段 另算,不受影响。弹窗「模糊搜索」仅报表同批发。
    if (reportMode.value || docPanel.value) {
      if (activeAdvFilters.value.length) {
        params.advFilters = activeAdvFilters.value.map((f) => ({ field: f.field, op: f.op, value: String(f.value ?? '').trim() }))
      }
      if (reportMode.value && reportKeyword.value.trim()) params.keyword = reportKeyword.value.trim()
    }
    // 固定在已执行的条件上，避免把查询栏尚未提交的修改混入汇总。
    const snapshot = loadCode === 'WO_REPORT_LIST' ? JSON.parse(JSON.stringify(params)) : null
    // 记录表深链只读点选的单据，忽略该页签上次的页码和各类筛选。手工查询仍沿用模糊匹配。
    const recordNo = docDeepPending && docDeepPanel === loadCode && recordPanelCodes.includes(loadCode)
      ? String(condition._docNo || '').trim() : ''
    let res
    if (recordNo) {
      const row = await fetchPreviewTarget(engine.queryFormDataList, loadCode, recordNo)
      if (requestId !== listRequestId || String(panelCode.value) !== loadCode || recordNo !== String(condition._docNo || '').trim()) return
      query.pageNo = 1
      curIdx.value = 0
      res = { list: row ? [row] : [], totalSize: row ? 1 : 0 }
    } else if (snapshot) {
      reportFilterVisible.value = false
      res = await workRows.load(snapshot, workFiltered.value)
      if (!res) return
    } else {
      res = await engine.queryFormDataList(params)
    }
    if (requestId !== listRequestId || String(panelCode.value) !== loadCode) return
    // 生单来源回切需要刷新状态。请求期间已换单或开始编辑，不能用旧响应覆盖纸面。
    if (retainNo && (docNoOf(cur.value) !== retainNo || hasUnsavedChanges())) return
    markArchListRaw(res.list) // 档案:进入响应式系统前 markRaw 明细行(赋值后打在代理上无效)
    // 整段合计(见 reportSums 注释):只对报表取,非对象/空 = 没有服务端合计 ⇒ 页脚落回本页合计
    reportSums.value = reportMode.value && res && res.sums && typeof res.sums === 'object' ? res.sums : null
    list.value = res.list || []
    if (retainNo) {
      const index = findDocIndex(list.value, retainNo)
      if (index >= 0) curIdx.value = index
    }
    total.value = res.totalSize || 0
    // focus 消费的时序闸门：只有"当前 list 确实属于当前面板"时才让 watch 抢跑消费；
    // 切面板的深链继续由 panelCode watcher 那趟 load() 消费（详见 consumeFocusQuery 注释）
    if (String(panelCode.value) === loadCode) loadedPanelCode = loadCode
    // 档案「改动行提交」基线:载入即快照,保存只发改动行(见 archiveBaseline 注释)
    snapshotArchiveBaseline()
    // 页码越界自愈(末页删单/换每页条数/筛选后页码残留):回落到最后一页重取,避免空白页与页码错乱
    const lp = Math.max(1, Math.ceil(reportCount.value / Math.max(1, query.pageSize)))
    if (!clamping && query.pageNo > lp) {
      query.pageNo = lp
      if (!workRows.all.value) await load(true)
      return
    }
    if (curIdx.value >= list.value.length || curIdx.value < 0) curIdx.value = 0
    // 2026-08-25：?focus=单号 定位（选单/生单从表单页跳转过来时直接显示目标单据）
    // 2026-11-11：默认页签改成「未完成」后，深链要定位的单据可能**不在当前页签里**
    //   （典型：「查看单据」打开一张已审核的检验单，URL 带 ?focus=ZC-…，但它落在「已完成」页签）。
    //   此时退回「全部」再取一次，deep link 优先于页签 —— 否则点「查看单据」只会停在第一张，
    //   用户以为单子丢了。只回退一次（第二趟 railStatusTab 已是 all，不会来回跳）。
    const focus = isFrontPage() ? route.query.focus : undefined
    if (focus && !docDeepPending) {
      // 单号键序统一走 core/panel/docFocus（编号 → 单据编号 → 锭号），
      // 与「预览点跳转」的 focus 消费同一套，避免两处各写一份慢慢漂移。
      const fi = findDocIndex(list.value, String(focus))
      if (fi < 0 && railStatusTabs.value.length && railStatusTab.value !== 'all') {
        railStatusTab.value = 'all'
        query.pageNo = 1
        await load(true) // clamping=true:与上面「页码越界自愈」同一套防递归口径
        return
      }
      if (fi < 0) return await consumeFocusQuery(focus)
      curIdx.value = fi
      router.replace({ path: route.path, query: { ...route.query, focus: undefined, new: undefined } })
    }
    // ?docNo= 深链的页签兜底(2026-11-23):与上面的 ?focus= 同一口径 —— **深链优先于页签**。
    // 左栏「未完成/已完成/全部」默认停在「未完成」(RAIL_STATUS_TABS 首项),而明细表里点
    // 「单据编号」要看的往往是一张**已审核**的单(实测 ZJ-2026-11-0009:shr=admin ⇒ 落在已完成)
    // ⇒ 不退回「全部」就只会看到一张空白纸面 + 左栏「共有数据 0 条」,用户以为单子丢了。
    // 只认「发给本面板」的那一次(docDeepPanel 相同),用完即清:切走面板后残留的标记不许影响新面板,
    // 之后用户自己切页签也不能被这条兜底抢回来。
    if (docDeepPending && docDeepPanel === String(panelCode.value || '')) {
      const deepNo = String(docQueryNo.value || '').trim()
      const targetIndex = findDocIndex(list.value, deepNo)
      if (deepNo && targetIndex < 0 && railStatusTabs.value.length && railStatusTab.value !== 'all') {
        railStatusTab.value = 'all'
        query.pageNo = 1
        await load(true) // clamping=true:同一套防递归口径
        return
      }
      docDeepPending = false
      if (targetIndex >= 0) curIdx.value = targetIndex
    }
    // 参照字段模式跟随最新数据量(增删档案跨越 20 条阈值时下拉↔弹窗自动切换)
    refreshRefModes()
    markSavedSnapshot() // 未保存离开守卫的基线快照（载入即干净；保存成功也会经此刷新）
    inlineDirtyFlag.value = false
    restoreFreshDraft() // 刷新/重进后恢复「本次新增未保存草稿」标记,守卫仍可撤回
    openInitialPaper(loadCode, focus)
    if (isFrontPage() && route.query.new && !focus) handleNewQuery()
  } catch (e) {
    if (requestId !== listRequestId || !isFrontPage()) return
    const msg = engine.errMsg(e) || '加载失败'
    ElMessage.error(msg)
  } finally {
    if (requestId === listRequestId) loading.value = false
  }
}

function search() {
  // 「查询 = 行里定位」的面板:刷新/重置回到全部行(定位只是纸面上的过滤,不是取数条件)
  if (rowLocatePanel.value) { try { approvalSheetRef.value?.clearLocate?.() } catch { /* 忽略 */ } }
  query.pageNo = 1
  curIdx.value = 0
  load()
}

function reset() {
  if (reportListSelectable.value) clearWorkFilters()
  Object.keys(condition).forEach((k) => delete condition[k])
  syncQueryInputText() // 「输入即查」输入框随条件一起清空(否则框里还留着上一轮的片段)
  syncPageDateRange() // 内联查询区日期段一并清空(2026-11-18)
  query.keyword = ''
  if (isStockStatus.value) stockWh.value = ''
  search()
}

function onNewSaved() {
  load()
}

function onSelGenerated(generated) {
  const first = generated && generated[0]
  const finish = () => {
    if (first) {
      // 2026-08-25：选单生成后不再弹窗，直接定位到列表页新选入单据（一屏一单流览）
      const idx = list.value.findIndex((r) => (r['编号'] || r['单据编号'] || r['锭号']) === first.no)
      curIdx.value = idx >= 0 ? idx : 0
    }
  }
  load().then(finish)
}

// 物料清单(WLBOM)批量导入完成:每个产品各是一张新单,故整页刷新列表即可(2026-10-21)
function onBomImported() {
  load()
}

// Excel 导入完成：单据面板追加到当前单明细并保存；档案面板（无明细 tab）逐行新建档案
async function onImported(rows) {
  const hasDetailTabs = (cfgCache.value?.detail?.tabs || []).length > 0
  if (!hasDetailTabs) {
    // 档案类（EMP/DEPT/WH…）：Excel 每行 = 一条新档案
    ElMessage.success('已解析 ' + rows.length + ' 行，正在逐条建档…')
    let ok = 0
    try {
      for (const r of rows) {
        await engine.callButton({ panelCode: panelCode.value, buttonName: '保存', formData: { ...r }, buttonParam: {} })
        ok++
      }
      ElMessage.success('已导入 ' + ok + ' 条档案')
    } catch (e) {
      ElMessage.error(engine.errMsg(e) || '第 ' + (ok + 1) + ' 条导入失败')
    }
    load()
    return
  }
  const blk = blocks.value.find((x) => x.id === 'A')
  const tab = blk ? activeTab(blk) : null
  const key = tab ? tab.key : 'items'
  if (!cur.value.detail || !Array.isArray(cur.value.detail[key])) {
    if (!cur.value.detail) cur.value.detail = {}
    cur.value.detail[key] = []
  }
  for (const r of rows) cur.value.detail[key].push(r)
  ElMessage.success('已导入 ' + rows.length + ' 行，正在保存…')
  try {
    const head = { ...cur.value }
    delete head.detail
    delete head['编号']
    delete head['单据状态']
    delete head['创建时间']
    delete head['更新时间']
    delete head['发起人编号']
    await engine.callButton({
      panelCode: panelCode.value,
      buttonName: '保存',
      formData: { ...head, 编号: cur.value['编号'], detail: { ...cur.value.detail } },
      buttonParam: {},
    })
    ElMessage.success('导入并保存成功')
    load()
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || '保存失败')
  }
}

// 明细行单击：占位行 → 新增行；产成品明细行 → 联动过滤材料明细（存货 INV 面板为纯存货管理,行点击不做额外处理）
function onRowClick(row, b) {
  if (row?._placeholder && detailEditable(b)) {
    // 分区视图(检验单族)里的占位行只用于**撑出列头与空格**(2026-10-16 用户口径「不需要增加除去
    // 最底下的明细行的增加行的实现」),点它**不加行** —— 加行统一走下方「明细行」列表。
    if (isSectioned(b)) return
    openBlankDetailRow(b)
    return
  }
  // 产成品→材料联动：单据点产成品明细行 → 材料明细只显示其 BOM 子件
  if (b && b.id === 'A' && row && row['产品编码'] && row['产品编码'] !== selectedProduct.value) {
    selectProduct(row['产品编码'])
    return
  }
  // 存货（INV）面板为纯存货管理,存货行点击不再做任何额外处理
  if (panelCode.value === 'INV') return
}

// 捕获阶段监听：点产成品明细行任意单元格（含固定列/控件）都触发联动
async function onTableClick(b, e) {
  if (!b || !e || !e.target || !e.target.closest) return
  // 拖选结束也会产生 click。保留选区，避免切换到编辑器、弹出参照或联动换行。
  const cell = e.target.closest('td')
  if (cell && e.detail > 0) {
    const input = e.target.closest('input[readonly], textarea[readonly]')
    const selection = window.getSelection()
    if ((input && input.selectionEnd > input.selectionStart) ||
        (selection && !selection.isCollapsed && cell.contains(selection.anchorNode) && cell.contains(selection.focusNode))) {
      e.stopPropagation()
      return
    }
  }
  const t = activeTab(b)
  if (b.id !== 'A') return
  if (t.key !== 'products') return
  const tr = e.target.closest('tr')
  if (!tr) return
  const body = tr.closest('.el-table__body-wrapper') || tr.closest('.el-table__fixed-body-wrapper')
  const rows = body ? [...body.querySelectorAll('tbody tr')] : []
  const idx = rows.indexOf(tr)
  const row = detailRows(t)[idx]
  if (!row || !row['产品编码']) return
  selectProduct(row['产品编码'])
}

// 选中产成品：行高亮 + 材料明细联动（材料行按自身 子件BOM=产品编码 的存储值过滤，纯本地数据，无外部取数）
function selectProduct(code) {
  selectedProduct.value = code
}

// 切面板拆装分帧(2026-09-28):清空 cfgCache/gridTabs 会同步拆掉旧表格,而参照记忆化后
// getPanelConfig 瞬时命中缓存(微任务边界)⇒ 拆旧+装新挤进同一个 patch —— 宽表面板实测
// 233ms 单帧长任务。让出一帧(浏览器先提交"移除旧 DOM")再装新面板,长帧减半;
// 连续快速切换用 token 只认最后一次,避免过期装载。
let switchFrameToken = 0
let switchingRecord = false
watch(
  [panelCode, operationName],
  async (now, prev) => {
    scanVisible.value = false
    const code = String(now?.[0] ?? '')
    const prevCode = String(prev?.[0] ?? '')
    // 切面板页签:①把**正要离开**那个面板的未保存填写暂存起来;②清掉已被 × 掉的页签的暂存。
    // 都在清空之前做(此刻 cur/query 还是上一个面板的状态)。顺序不可颠倒。
    if (prevCode && prevCode !== 'undefined') stashCurrentPanelDraft(prevCode)
    dropClosedTabDrafts(code)
    // 2026-08-20：关闭页签/切走时 panelCode 变 undefined——不触发加载（避免「面板编号无效」误报）
    if (!code || code === 'undefined') return
    // 拆除顺序(2026-09-28):先清行、再清配置 —— 若在仍挂着旧行数据时清 gridTabs,
    // el-table 每删一列都会对全部行重渲染一次(O(列×行),宽表拆除的主长帧来源之一)。
    list.value = []
    // list 已经不属于这个面板了：focus watcher 的闸门先关掉，深链交给下面这趟 load() 消费
    // （否则它会抢在"清空之后、重载之前"用旧/空列表消费掉 ?focus=，目标单据就丢了）
    loadedPanelCode = ''
    rdEntry = ''
    rdPaper.value = null
    closeApprovalPreview()
    total.value = 0
    reportSums.value = null // 整段合计属于上一个面板的查询条件,切面板先清掉(防串味)
    cfgCache.value = null
    // 弹窗门随面板重置(2026-10-20):台账/汇总「进入即弹条件弹窗」的口径是**每个面板各一次**。
    // 见下方「查询弹窗面板(收发存/台账):切换面板重置」那条 watch —— 两处必须同步
    // (那边只挂 panelCode,本 watch 还含 operationName,故这里补一份,避免"换面板了票还在")。
    rqdDone.value = false
    rqdOpening.value = false
    rqdAutoOpened.value = false
    // ⚠ 离开面板(code 为空)在上面就 return 了 —— 这是**故意的**:rqdAutoOpened 保持 true,
    //   于是 router.push('/dashboard') 落地前那次晚到的 load() 不会再把弹窗顶回来(见 ref 注释)。
    qrSel.value = new Set() // 二维码标签勾选集随面板清空(行键属于上一个档案)
    resetDictModes()
    resetTableSorts() // 切面板清排序(同一面板内保留:切单据/翻页/查询都在)
    qOptCache.clear()
    clearDocFilters()
    queryFields.value = []
    gridTabs.value = []
    queryRefVisible.value = false
    queryRefField.value = null
    queryDialogVisible.value = false
    headerRefVisible.value = false
    headerRefField.value = null
    detailRefVisible.value = false
    detailRefPick.value = null
    curIdx.value = 0
    // 跨面板跳转(采购订单「送料批次」→暂收单、左栏链路跳转等):同一路由记录换面板时组件被复用,
    // onMounted 不再执行 —— 这里同样消费 ?docNo=,否则会退回「列表第一张」而定位不到目标单据
    const tok = ++switchFrameToken
    // 已缓存的记录表切回时两个 watcher 都会触发。单号交给下方切面板逻辑消费一次，
    // 避免精确取数先返回，随后双 rAF 的普通 search 又把同前缀的其他单据带回来。
    switchingRecord = true
    // 双 rAF:任务里注册的 rAF 在**同一帧**绘制前执行,拆装之间并不会发生绘制;
    // 嵌套一层才真正等到"旧 DOM 已提交绘制"之后的下一帧(实测单层时 INV→SO_ORDER 仍有 200ms 同帧)。
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    if (tok === switchFrameToken) switchingRecord = false
    if (!isFrontPage() || tok !== switchFrameToken || !panelCode.value || panelCode.value === 'undefined') return
    // 回到「离开时暂存过的」面板:按暂存里的页码取数(否则会退回第 1 页,"那一张单"根本不在这页,
    // 找不回就等于还是丢了),取完再把未保存的填写放回那一行。
    const draft = tabDraftStash.get(String(panelCode.value))
    if (draft && draft.pageNo) query.pageNo = draft.pageNo
    if (applyDocNoQuery()) await loadDocNoTarget()
    else if (draft) { curIdx.value = 0; await load() }
    else search()
    // 期间又切了面板就别放回了(否则会把上一个面板的行按到当前面板的列表上)
    if (tok === switchFrameToken && String(panelCode.value) === code) restorePanelDraft(code)
  }
)

function setDocTarget(no) {
  clearDocFilters()
  docQueryNo.value = String(no)
  condition['_docNo'] = String(no)
  docDeepPending = true
  docDeepPanel = String(panelCode.value || '')
}
/** 消费 URL 上的 ?docNo=(定位到指定单据);消费后从地址栏摘除,避免污染后续切换。挂载与路由变化共用 */
function applyDocNoQuery() {
  // 只让目标页签消费单号，避免缓存中的其他表单也启动查询并在新页弹出误报。
  if (!isFrontPage()) return false
  // 🔴 只消费「发给面板列表页」的 ?docNo(2026-12-04 现场):点检验数据记录右上角「制程记录」跳到
  //   `/rd/selfmadeEntry?docNo=…` 时,keep-alive 里失活的 PanelxList 实例也会收到这条全局路由变化,
  //   旧实现不判路由归属就直接 replace 摘掉 docNo ⇒ 目标页拿不到单号、停在空白新单。
  //   判据只认面板列表前缀;别的页面(自制料录入/自定义页)的 docNo 不归本实例管。
  if (!String(route.path || '').startsWith('/panelx/list/')) return false
  const no = route.query.docNo
  if (!no) return false
  router.replace({ path: route.path, query: { ...route.query, docNo: undefined, focus: undefined, new: undefined } })
  if (loadedPanelCode === panelCode.value && hasUnsavedChanges()) {
    if (docNoOf(cur.value) !== String(no)) guardPageAction(async () => {
      setDocTarget(no)
      await loadDocNoTarget()
    })
    return false
  }
  setDocTarget(no)
  return true
}
/**
 * 消费 `?docNo=单号` 的定向取数（2026-11-20：样品进度页报障的兜底）。
 *
 * <p>docNo 是「按单号打开一张单」的深链（列表先按 `_docNo` 过滤再显示那张单，不受分页/页签影响）。
 * 但目标如果在当前账号的可见范围外（别人的单 / 已作废 / 不存在 / 前后端版本不一致），
 * 过滤结果就是 0 行 —— 旧写法会停在一个 0/0 的空白列表页，用户看到的仍然不是所点的那张单。
 * 这里明确提示并恢复列表，**绝不**静默留在空白页或别的单上。</p>
 */
async function loadDocNoTarget() {
  const no = String(condition['_docNo'] || '').trim()
  await load()
  if (!isFrontPage() || no !== String(condition['_docNo'] || '').trim()) return
  if (!shouldRestoreAfterDocNo(no, list.value)) return
  // 原待办和单据追溯只携带真实面板 QC_INSP，按精确单号找回自制页签，避免跨栏展示。
  if (panelCode.value === 'QC_INSP' && !routeProps.selfInspection && cfgCache.value?.metadata?.inspectionScope) {
    const match = await engine.queryFormDataList({
      panelCode: 'QC_INSP', condition: { _docNo: no, _inspectionScope: 'self' }, pageNo: 1, pageSize: 1,
    })
    if (!isFrontPage() || no !== String(condition['_docNo'] || '').trim()) return
    if (match?.list?.some(row => docNoOf(row) === no)) {
      delete condition['_docNo']
      docQueryNo.value = ''
      await router.replace({ path: SELF_PURCHASE_PATH, query: { docNo: no } })
      return
    }
  }
  delete condition['_docNo']
  docQueryNo.value = ''
  ElMessage.warning(await missingDocHint(no))
  await load()
}

/**
 * 「按单号打开」落空时给一句**能照着办**的提示（2026-11-24 用户报障）。
 *
 * <p>用户原话：「索引无法查找到对应的单据，当前转跳为空表」。实测（待检验目录的 ↗ →
 * 来料检验单 IJ-2026-11-0002）根因是**那张单已被作废**：作废走的是
 * yj_doc_status.canceled='Y'，单据行仍在库里，但列表按其口径过滤掉 ⇒ 深链 0 行。
 * 旧文案把「已作废 / 已删除 / 无权限 / 版本不一致」混成一句「可能已作废或没有查看权限」，
 * 用户不知道该找谁、也不知道该改什么。</p>
 *
 * <p>这里回查一次单据抬头（{@code getFormDescriptor} 对**作废单仍返回抬头**，2026-11-24
 * 在生产实测：IJ-2026-11-0002 → 单据状态=已作废）：
 * ① 抬头只是「空壳」（只有 编号 / 单据状态 / saved 这些壳字段，没有任何业务字段有值）⇒ 说明接口
 *    对**不存在的单号**合成了一张新单默认抬头（实测 `IJ-2099-01-9999` 返回「草稿」）⇒ 不采信它的
 *    状态，直接走通用兜底文案；
 * ② 有业务字段且状态含「作废」⇒ 直接说已作废、作废单不进列表（这是绝大多数情形）；
 * ③ 有业务字段、其它非空状态 ⇒ 带出真实状态，便于判断是不是被页签/范围挡住。</p>
 */
async function missingDocHint(no) {
  const label = `${tt('单据')} ${no}`
  const generic = tt('未找到该单据（可能已作废或没有查看权限）') + `：${no}`
  /** 空抬头的壳字段:出现它们**不**代表单据存在(见上面 ①) */
  const SHELL_KEYS = ['编号', 'saved', '单据状态', '状态', '二级审核人']
  try {
    const fd = await engine.getFormDescriptor({ panelCode: panelCode.value, code: no })
    const head = (fd && fd.data) || {}
    const hasBizField = Object.keys(head).some((k) => !SHELL_KEYS.includes(k)
      && head[k] !== null && head[k] !== undefined && String(head[k]).trim() !== '')
    if (!hasBizField) return generic
    const status = String(head['单据状态'] || head['状态'] || '').trim()
    if (status.includes('作废')) return `${label} ${tt('该单据已作废,作废单不进入列表')}`
    if (status) return `${label} ${tt('当前状态为')}「${status}」`
  } catch (e) {
    /* 取不到抬头(不存在/无权限):走下面的兜底文案 */
  }
  return generic
}
// 同一面板内跳另一张单据(panelCode 不变,上面的 watcher 不触发)
watch(
  () => isFrontPage() ? route.query.docNo : undefined,
  (v) => {
    if (!v || switchingRecord) return
    // 只认「发给面板列表页」的 docNo:路由已经切到 /rd/selfmadeEntry 等自定义页时,
    // 后台/失活实例不许把别人的单号从地址栏摘掉(2026-12-04 制程记录链接踩到)。
    if (!String(route.path || '').startsWith('/panelx/list/')) return
    if (applyDocNoQuery()) loadDocNoTarget()
  }
)

// 当前页找不到时直接按单号取数，避免旧筛选或分页把目标挡住。
async function consumeFocusQuery(no) {
  const key = String(no || '').trim()
  if (!key || !isFrontPage()) return
  if (route.query.focus === no) router.replace({ path: route.path, query: { ...route.query, focus: undefined, new: undefined } })
  const fi = findDocIndex(list.value, key)
  if (fi >= 0) { curIdx.value = fi; return }
  if (railStatusTabs.value.length && railStatusTab.value !== 'all') railStatusTab.value = 'all'
  setDocTarget(key)
  await loadDocNoTarget()
}
watch(
  () => isFrontPage() ? route.query.focus : undefined,
  (v) => {
    if (!v || !isFrontPage() || route.query.docNo) return
    // 切面板的深链由 panelCode watcher 的 load() 消费（它已把 list 清空并归零 loadedPanelCode）；
    // 这里抢跑只会在旧/空列表上白找一趟，所以让路。
    if (loadedPanelCode !== String(panelCode.value)) return
    if (hasUnsavedChanges()) {
      router.replace({ path: route.path, query: { ...route.query, focus: undefined, new: undefined } })
      if (String(v) !== docNoOf(cur.value)) guardPageAction(() => consumeFocusQuery(v))
    } else consumeFocusQuery(v)
  }
)

watch(detailRefVisible, (visible) => {
  if (!visible && !detailRefSaving.value) {
    discardCreatedDetailRefRow(detailRefPick.value)
    detailRefPick.value = null
  }
})

watch(headerRefVisible, (visible) => {
  if (!visible) headerRefField.value = null
})

watch(queryRefVisible, (visible) => {
  if (!visible) queryRefField.value = null
})

// 快捷入口「新增单据」（?new=1）统一走直接新增（不弹窗）；singleDoc 无单据时兜底弹窗新建
const consumeNewQuery = useNewEntry(route, router)
async function handleNewQuery() {
  if (loadedPanelCode !== panelCode.value || !consumeNewQuery()) return
  if (isProdMold.value) return addMoldRow()
  if (cfgCache.value?.metadata?.singleDoc && current.value && current.value['编号']) {
    ElMessage.info('请在下方列表页直接填写并保存')
    return
  }
  if (cfgCache.value?.metadata?.singleDoc) {
    newVisible.value = true
    return
  }
  if (isRdEditPanel(panelCode.value)) return directAdd()
  await guardPageAction(directAdd)
}
watch(
  () => isFrontPage() ? route.query.new : undefined,
  (v) => {
    if (v && !loading.value) handleNewQuery()
  }
)

onMounted(() => {
  document.addEventListener('click', closeToolbarMenus)
  // 单据打印版式:Ctrl+P 直打印同样走 .doc-print 层;打印结束还原屏幕
  window.addEventListener('beforeprint', onBeforePrintDoc)
  window.addEventListener('afterprint', onAfterPrintDoc)
  // 懒渲染打印层的 Ctrl+P 拦截(见 onDocPrintKey:已就绪时不拦截)
  window.addEventListener('keydown', onDocPrintKey)
  if (invalidPanel.value) {
    // 2026-10-28:原先兜底跳旧生产加工单面板(该面板已下架),改为回工作台
    router.replace('/dashboard')
    return
  }
  // 本实例是当前前台页签(keep-alive 下 onActivated 也会置一次;这里兜住"不在 keep-alive 里"的场景)
  instanceActive.value = true
  // 从「我的桌面 · 产品开发」矩阵/样品进度页跳转:带 ?docNo= 直接定位到该单据
  if (applyDocNoQuery()) loadDocNoTarget()
  else load()
  // 把"未保存状态 + 保存/放弃"登记给页签栏:× 关闭时由它弹三态问句
  // (2026-10-16 用户口径「叉掉时还应该弹窗提示是否保存」;守卫只覆盖"导航离开",覆盖不到点 × 关后台页签)
  unsavedGuard.register(ownPath.value, {
    hasUnsaved: () => hasUnsavedChanges(),
    save: () => saveInlineDraft('保存', { silent: true }),
    discard: () => discardUnsavedChanges(),
    // 已经问过并处理完:放行随后那次导航,避免 TabsBar 问一遍、路由守卫又问一遍
    confirmLeave: () => { leaveConfirmed.value = true },
  })
})

onUnmounted(() => {
  unsavedGuard.unregister(ownPath.value)
})

onDeactivated(() => {
  // keep-alive 切离时关闭弹窗（防止 append-to-body 弹窗残留）
  closeApprovalPreview()
  newVisible.value = false
  queryDialogVisible.value = false
  queryRefVisible.value = false
  queryRefField.value = null
  headerRefVisible.value = false
  headerRefField.value = null
  detailRefVisible.value = false
  detailRefPick.value = null
  impVisible.value = false
  scanVisible.value = false
  maintainVisible.value = false
  selVisible.value = false
  // 切离期间把「自动弹窗」彻底封住(2026-10-20 第二轮):
  //   此刻 onQueryDialogClose 里的 router.push 可能还没落地,panelCode 仍是旧值、
  //   hasApplied 仍是 false —— 若这段时间来一次 load(),门就会放行,弹窗当场弹回来,
  //   然后随本实例失活变成压在别的页面上的孤儿弹窗。rqdAutoOpened=true 让它绝对不开。
  rqdOpening.value = false
  rqdAutoOpened.value = true
  instanceActive.value = false // 实例私有:本页签已不是前台(查询弹窗 v-if 靠它)
})

/** keep-alive 切回本页签:重新允许「进入自动弹一次」。
 *  为什么必须有它:切离时上面把 rqdAutoOpened 置了 true,而 panelCode 引用的是同一个
 *  路由参数(回到同一路径时值可能没变),`watch(panelCode)` 未必触发 ⇒ 不重置就再也弹不出来
 *  (实测 step C:重新进入台账 dialogs=0)。
 *  ⚠ 还必须在**确保配置就绪之后**再判(`await loadCrg()`):激活时 cfgCache 常已被切面板的
 *  watcher 清成 null,直接调门会因为 metadata.reportQueryDialog 读不到而静默不开。 */
onActivated(async () => {
  // 下游草稿可能在另一个页签删除或作废。回到已加载的来源页时重查，保护未保存编辑。
  if (!instanceActive.value && loadedPanelCode === panelCode.value && hasGeneration.value
      && !loading.value && !delMode.value && !hasUnsavedChanges() && !route.query.focus && !route.query.docNo
      && !route.query.new && !localPaper.value) {
    load(false, docNoOf(cur.value))
  }
  instanceActive.value = true // 先立"我回到前台"——弹窗 v-if 才能渲染出来
  rqdOpening.value = false
  rqdAutoOpened.value = false
  try { await loadCrg() } catch { /* 配置拉不到就不弹,load() 稍后仍会走同一条门 */ }
  openReportQueryIfNeeded(false)
})

onUnmounted(() => {
  document.removeEventListener('click', closeToolbarMenus)
  window.removeEventListener('beforeprint', onBeforePrintDoc)
  window.removeEventListener('afterprint', onAfterPrintDoc)
  window.removeEventListener('keydown', onDocPrintKey)
  document.body.classList.remove('doc-printing')
})
</script>

<style scoped>
/* 「多行文本」字段类型的激活编辑器:保持单行输入框的原样观感(默认边框/底色/聚焦高亮不动),
   只把高度/行高/内边距调成和能力一致,内容超长时自动撑高折行。
   ⚠ 别写 border:0 / background:transparent / box-shadow:none —— 会变成"没有框的纯文字格",
     用户直接反馈「我没看到修改」(2026-10-15 表单页踩过同一个坑)。
   `class` 落在 el-input 的外层 div 上,真正的 <textarea> 在里面,故要 :deep 下去改。 */
.arch-hint { margin-right: auto; padding: 3px 4px; font-size: 12px; line-height: 1.5; color: var(--el-color-primary) }
.multi-text :deep(.el-textarea__inner) {
  min-height: 32px !important;
  padding: 5px 11px;
  line-height: 22px;
  resize: none;
  font-family: inherit;
}

.panelx-list {
  font-size: 13px;
  color: #333;
  min-height: 100%;
  display: flex;
  flex-direction: column;
}

/* ═══════ ① 顶部工具栏（T+ 灰条）═══════ */
.tools {
  background: #f5f7fa;
  border-bottom: 1px solid #d0d7e3;
  padding: 8px 12px;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
/* 单号链(条码面板):看起来是链接,但只开弹窗 —— 真跳转要过面板权限,不在这里直连 */
.doc-no-link { color: var(--el-color-primary); cursor: pointer; text-decoration: underline dotted; }
.doc-no-link:hover { color: var(--el-color-primary-light-3); }
/* 检验数据记录明细表「取消完成」提交中:整列置灰,防连点 */
.doc-no-link.disabled { opacity: 0.45; cursor: not-allowed; }
/* 非「已完成检验」行的操作格占位(保持列宽一致) */
.qc-reopen-na { color: var(--el-text-color-placeholder); }
.doc-no-dlg-row { display: flex; gap: 12px; padding: 6px 0; border-bottom: 1px dashed var(--el-border-color-lighter); }
.doc-no-dlg-label { width: 48px; color: var(--el-text-color-secondary); flex: none; }
.doc-no-dlg-value { word-break: break-all; }
.doc-no-dlg-tip { margin-top: 10px; color: var(--el-color-warning); font-size: 12px; }
.toolbar-query-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: stretch;
  min-width: 64px;
  padding: 0 12px;
  border: 0;
  border-right: 1px solid #c8ced8;
  background: transparent;
  color: #263548;
  font: inherit;
  cursor: pointer;
}
/* 库存状况:仓库下拉(工具栏内嵌) */
.wh-filter {
  width: 190px;
  align-self: stretch;
  margin: 3px 8px;
}
/* 预警数量行内编辑 */
.warn-editable {
  cursor: pointer;
  padding: 2px 8px;
  border-radius: 3px;
}
.warn-editable:hover {
  background: #eff6ff;
  color: #1d4ed8;
}
.warn-input {
  width: 90px;
}
.toolbar-query-btn:hover {
  background: #e7eef8;
  color: #2f4d75;
}
.tb-group {
  display: inline-flex;
  align-items: center;
  position: relative;
  border: 1px solid #c9cfdb;
  border-radius: 3px;
  overflow: visible;
  margin-right: 4px;
  background: #fff;
}
.tb-menu {
  position: absolute;
  top: 100%;
  left: 0;
  z-index: 3000;
  min-width: 160px;
  background: #fff;
  border: 1px solid #d0d7e3;
  border-radius: 4px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14);
  padding: 4px 0;
  max-height: 360px;
  overflow: auto;
}
.tb-main {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  font-size: 13px;
  color: #333;
  cursor: pointer;
  user-select: none;
}
.tb-main:hover {
  color: #2f4d75;
  background: #f0f5ff;
}
.tb-main.disabled {
  color: #b3b9c4;
  cursor: not-allowed;
}
.tb-caret {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  font-size: 12px;
  border-left: 1px solid #c9cfdb;
  color: #555;
  cursor: pointer;
}
.act-sc {
  margin-left: 8px;
  font-size: 12px;
  color: #999;
}
.tools-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 4px;
}
/* 采购订单表头「送料」只读摘要(方案 A 轻量版):一行 chip,点击弹批次浮层 */
.batch-sum-line {
  display: inline-flex;
  align-items: center;
  gap: 6px;
/* 纸面缩放条(2026-11-24):贴纸面区左上角,不参与纸张排版、不进导出件。
   横向随纸面区一起滚动(absolute 定在容器内),纵向吸顶,长纸翻看时也点得到。 */
.sheet-zoom-bar {
  position: sticky;
  top: 0;
  left: 0;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin: 6px 0 4px;
  padding: 2px 6px;
  border: 1px solid var(--t-border, #e4e7ed);
  border-radius: 6px;
  background: var(--t-bg-1, #fff);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  font-size: 12px;
  color: var(--t-text-3, #909399);
  user-select: none;
}
.sheet-zoom-bar .szb-title { margin-right: 2px; }
.sheet-zoom-bar .szb-btn {
  min-width: 24px;
  height: 24px;
  padding: 0 4px;
  font-size: 13px;
  line-height: 1;
}
.sheet-zoom-bar .szb-val {
  min-width: 52px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: var(--t-text-1, #303133);
}
.sheet-zoom-bar .szb-val.is-auto { color: var(--t-text-3, #909399); }
.sheet-zoom-bar .szb-fit { margin-left: 2px; font-size: 12px; }
  height: 26px;
  padding: 0 10px;
  margin: 0 0 6px 0;
  border: 1px dashed #c7d2fe;
  border-radius: 13px;
  background: #eef2ff;
  color: #4338ca;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  align-self: flex-end;
}
.batch-sum-line:hover {
  background: #e0e7ff;
  border-color: #818cf8;
}
.batch-sum-line .bsl-tag {
  font-weight: 600;
}
.batch-sum-line .bsl-sep {
  color: #a5b4fc;
}
.batch-sum-line .bsl-pending {
  color: #b45309;
}
.batch-sum-line .bsl-caret {
  font-size: 10px;
  color: #6366f1;
}
.batch-dialog-body {
  min-height: 80px;
}
/* 单据展开后的物料明细:缩进,与单据行区分 */
.batch-group-detail {
  padding: 4px 12px 6px 42px;
}
/* 去向单号=已作废(整链皆作废/单据不存在):灰字提示,与正常单号区分 */
.batch-dialog-body .bpb-void {
  color: #c0c4cc;
}
.doc-batch {
  font-size: 12px;
  padding: 1px 8px;
  border-radius: 8px;
  margin-right: 6px;
  color: #4338ca;
  background: #eef2ff;
  border: 1px solid #c7d2fe;
}
.doc-chip {
  font-size: 12px;
  color: #46586e;
  font-weight: 600;
  margin-right: 6px;
}
.doc-status {
  font-size: 12px;
  padding: 1px 8px;
  border-radius: 8px;
  margin-right: 6px;
}
.doc-cat {
  font-size: 12px;
  padding: 1px 8px;
  border-radius: 8px;
  margin-right: 6px;
  color: #7c3aed;
  border: 1px solid #ddd6fe;
  background: #f5f3ff;
}
.doc-status.未生单 {
  color: #606976;
  border: 1px solid #d8dee6;
  background: #f6f7f9;
}
.doc-status.已生单,
.doc-status.已审核,
.doc-status.已完工 {
  color: #16a34a;
  border: 1px solid #bbe6c4;
  background: #f0fdf4;
}
/* 已完成(金蝶自动关单):靛蓝 —— 与「已审核」的绿明确区分 */
.doc-status.已完成 {
  color: #4338ca;
  border: 1px solid #c7d2fe;
  background: #eef2ff;
}
/* 金蝶侧已删除/已作废(2026-11-16 在册核对):红/橙 —— 状态不是「已审核」,生单/分批送料会被拒,
   这里红得显眼,免得现场反复点按钮(提示里会让他刷新页面等下一轮同步) */
.doc-status.金蝶已删除 {
  color: #b91c1c;
  border: 1px solid #fecaca;
  background: #fef2f2;
}
.doc-status.金蝶已作废 {
  color: #b45309;
  border: 1px solid #fed7aa;
  background: #fff7ed;
}
.doc-status.生产中,
.doc-status.审批中,
.doc-status.待批准 {
  color: #2f4d75;
  border: 1px solid #bcd2f5;
  background: #f0f6ff;
}
.doc-status.部分生单,
.doc-status.草稿 {
  color: #d97706;
  border: 1px solid #f3d9a6;
  background: #fffaf0;
}
.doc-status.已归档 {
  color: #6b7280;
  border: 1px solid #d1d5db;
  background: #f3f4f6;
}
.doc-status.删除申请中 {
  color: #b91c1c;
  border: 1px solid #f3c1c1;
  background: #fef2f2;
}
.doc-status.已终止 {
  color: #b91c1c;
  border: 1px solid #f3c1c1;
  background: #fef2f2;
  font-weight: 600;
}
.doc-status.终止审批中（立项人）,
.doc-status.终止审批中（管理员） {
  color: #2f4d75;
  border: 1px solid #bcd2f5;
  background: #f0f6ff;
}
.doc-status.修改申请中 {
  color: #b45309;
  border: 1px solid #f3d9a6;
  background: #fffbeb;
}
.doc-status.修改中 {
  color: #1d4ed8;
  border: 1px solid #bfdbfe;
  background: #eff6ff;
}
/* 修改记录弹窗 */
.mod-log-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 60vh;
  overflow: auto;
}
.mod-log-card {
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 10px 12px;
}
.mod-log-head {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  color: #6b7280;
  margin-bottom: 8px;
}
.mod-log-seq {
  font-weight: 600;
  color: #374151;
}
.mod-log-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
.mod-log-table th,
.mod-log-table td {
  border: 1px solid #e5e7eb;
  padding: 4px 8px;
  text-align: left;
  vertical-align: top;
  word-break: break-all;
}
.mod-log-table th {
  background: #f3f4f6;
  font-weight: 500;
}
.mod-old {
  color: #9ca3af;
}
.mod-new {
  color: #111827;
}
.mod-kind {
  display: inline-block;
  padding: 0 6px;
  border-radius: 3px;
  font-size: 11px;
  line-height: 18px;
}
.mod-kind.变化 {
  color: #1d4ed8;
  background: #eff6ff;
}
.mod-kind.补充 {
  color: #047857;
  background: #ecfdf5;
}
.mod-kind.清空 {
  color: #b45309;
  background: #fffbeb;
}
.mod-log-empty,
.mod-log-nodata {
  color: #9ca3af;
  font-size: 13px;
  padding: 8px 0;
}
/* 数据记录表单据弹窗:选取列表(行可点) + 查看视图顶栏(返回列表/胶囊快捷切换) + 纸张滚动区 */
/* 导出格式选择弹窗 */
.efmt-list { display: flex; flex-direction: column; gap: 8px; }
.efmt-item {
  display: flex; align-items: center; gap: 12px;
  border: 1px solid #d4e4f1; border-radius: 6px; padding: 10px 14px;
  cursor: pointer; background: #fff;
}
.efmt-item:hover { background: #f0f7ff; border-color: #8fb4e0; }
.efmt-ico { font-size: 22px; }
.efmt-name { font-size: 14px; font-weight: 600; color: #1e5a8a; }
.efmt-desc { font-size: 12px; color: #8ba6bd; margin-top: 2px; }
.ds-back {
  color: #2f4d75;
  cursor: pointer;
  font-size: 13px;
  flex: none;
}
.ds-back:hover { text-decoration: underline; }
.ds-viewbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}
.ds-switch {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.ds-pill {
  border: 1px solid #bcd2f5;
  background: #f0f6ff;
  color: #46586e;
  border-radius: 12px;
  padding: 2px 12px;
  font-size: 12.5px;
  cursor: pointer;
  user-select: none;
}
.ds-pill:hover { background: #e2efff; }
.ds-pill.on {
  background: #1c4f8a;
  color: #fff;
  border-color: #1c4f8a;
}
.ds-jump {
  color: #2f4d75;
  font-size: 12.5px;
  cursor: pointer;
}
:deep(.el-table .ds-sel-row) { cursor: pointer; }
.ds-doc-wrap {
  max-height: 68vh;
  overflow: auto;
  border: 1px solid #e4edf5;
  border-radius: 4px;
  padding: 8px 8px 16px;
  background: #f6f8fa;
}
.mod-log-meta {
  margin-top: 6px;
  font-size: 12px;
  color: #6b7280;
}
.mod-log-open {
  margin-bottom: 8px;
  padding: 4px 10px;
  border-radius: 4px;
  font-size: 12px;
  color: #1d4ed8;
  background: #eff6ff;
}
/* 查询单据弹窗 */
/* 一级审批回填弹窗(外部样品单,2026-11-06):每个样品一行,配方及工艺要求必填 */
.sl1-row {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  padding: 8px 10px;
  margin-bottom: 10px;
  background: #fafbfc;
}
.sl1-row-head { display: flex; gap: 12px; align-items: baseline; margin-bottom: 6px; }
.sl1-idx { font-weight: 700; color: #1668dc; }
.sl1-spec { font-size: 12px; color: #5b6472; font-variant-numeric: tabular-nums; }
.sl1-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 6px; }
.sl1-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.sl1-req { color: #f56c6c; font-style: normal; margin-left: 2px; }

.dq-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
/* 弹窗内联报错(2026-10-16):审批类弹窗失败时把后端原话留在框里 —— 只弹 toast 的话,
   框还在屏幕上,用户会以为"又弹了一次让我选人" */
.dq-error {
  padding: 6px 10px;
  border: 1px solid #f3c1c1;
  border-radius: 4px;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 12.5px;
  line-height: 1.6;
  word-break: break-all;
}
.dq-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.dq-label {
  flex: none;
  width: 64px;
  font-size: 13px;
  color: #374151;
  text-align: right;
}
.dq-tip {
  font-size: 12px;
  color: #9ca3af;
  padding-left: 74px;
}
.page-btn {
  width: 24px;
  height: 24px;
  line-height: 22px;
  text-align: center;
  border: 1px solid #c9cfdb;
  background: #fff;
  cursor: pointer;
  user-select: none;
  font-size: 12px;
  color: #333;
}
.page-btn:hover {
  border-color: #0d5bd3;
  color: #2f4d75;
}
.page-no {
  padding: 0 6px;
  font-size: 12px;
  color: #555;
}
.report-count {
  color: #64748b;
  font-size: 12px;
  padding-right: 6px;
}

/* ═══════ 文书式面板:纸张自适应 + 右侧收纳式操作栏(系统风格,与单据头对齐) ═══════ */
.approval-layout {
  display: flex;
  align-items: flex-start;
  min-height: 560px;
  padding-right: 0;
}
/* 文书式纸面上的左「单据选择」栏(2026-10-19,task 7):
   DocSelectRail 自带定宽(width 内联 px)与右侧拖拽调宽条 ⇒ 这里只声明"不参与伸缩",
   免得 flex 把 320px 的栏压扁;纸面区仍是 flex:1(见下方 .approval-layout > .sheet-scroll),
   右侧操作栏(.approval-side)位置不变。 */
.approval-layout > .doc-select-rail {
  flex: none;
  margin-right: 8px;
}
/* 纸面滚动容器(2026-10-16):只包 DocSheet 一系(它的纸宽可能被定死 1242px)。
   定宽纸在窄窗会宽过容器 ⇒ 让**纸面区自己**横向滚动,右侧 176px 操作栏照常贴在最右,
   不跟着纸一起被推出视口。弹性宽的纸(其余面板)永远不溢出,这个容器对它们等于没加。 */
.approval-layout > .sheet-scroll {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
}
/* 「本单引用的规格书变了」黄条(2026-10-16 用户口径):挂在纸面上方,不遮挡纸面。
   文案里直接给出下一步(弃审 → 重新引用),用户不用猜。 */
.spec-drift-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 12px 0 0;
  padding: 8px 12px;
  border: 1px solid #f0d9a0;
  border-left: 3px solid #e6a23c;
  border-radius: 4px;
  background: #fdf6e3;
  font-size: 13px;
  line-height: 1.7;
  color: #7a5b16;
}
.spec-drift-banner .sdb-tag {
  flex: none;
  padding: 1px 8px;
  border-radius: 3px;
  background: #e6a23c;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
}
.spec-drift-banner .sdb-txt { min-width: 0; }
.spec-drift-banner .sdb-hint { display: block; color: #9a7b2e; }
.approval-layout :deep(.approval-sheet),
.approval-layout :deep(.progress-sheet),
.approval-layout :deep(.catalog-sheet),
.approval-layout :deep(.qc-rec-sheet),
/* 产品文件列表(2026-11-11)：本面板根节点是普通 div，此前不在这一组里 ⇒ 按 min-content 撑开
   （4 文件×状态矩阵最小列宽和 1216 + padding），1440 窗口实测把 176px 操作栏整条顶出视口
   （rail.right=1604 > vw=1440）并让正文多出 180px 横向溢出。
   入组后 width 由 flex 分配，矩阵自身的横向滚动交给组件里的 .pds-scroll{overflow:auto}。 */
.approval-layout :deep(.prod-doc-sheet) {
  flex: 1;
  min-width: 0;
}
.approval-side {
  position: sticky;
  top: 16px;
  flex: none;
  width: 176px;
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  overflow-x: hidden;
  background: #fff;
  border: 1px solid #e2e6ec;
  border-radius: 4px;
  box-shadow: 0 1px 2px rgba(52, 64, 84, 0.04), 0 4px 14px rgba(52, 64, 84, 0.06);
  padding: 0;
  display: flex;
  flex-direction: column;
  z-index: 20;
  transition: width 0.2s ease;
}
.approval-side.collapsed {
  width: 34px;
}
.as-side-title {
  background: #f5f6f8;
  color: #3d4756;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 1px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  cursor: pointer;
  border-bottom: 1px solid #e2e6ec;
  user-select: none;
}
.approval-side.collapsed .as-side-title {
  padding: 9px 0;
  justify-content: center;
}
.as-side-toggle {
  font-size: 10px;
  color: #7a869c;
}
.approval-side.collapsed .as-side-title .as-side-toggle {
  font-size: 11px;
}
.as-side-status-row {
  display: flex;
  justify-content: center;
  padding: 9px 12px 4px;
}
.as-side-pager {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px 12px 11px;
  border-bottom: 1px solid #e5ecf5;
}
.approval-side .page-btn {
  border-radius: 6px;
  border-color: #cfdced;
  background: #fff;
  color: #44608a;
}
.approval-side .page-btn:hover {
  border-color: #b9c9dc;
  background: #f2f6fa;
}
.as-side-btns {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 12px;
}
.as-side-btn {
  display: block;
  width: 100%;
  padding: 7px 10px;
  border: 1px solid #e2e6ec;
  border-radius: 4px;
  background: #fff;
  color: #46586e;
  font-size: 12.5px;
  font-weight: 600;
  text-align: center;
  cursor: pointer;
  user-select: none;
  /* 项目红线：禁 transition: all（hover 时把所有属性都纳入补间，包括会触发回流的那些） */
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}
.as-side-btn:hover {
  background: #f2f6fa;
  border-color: #b9c9dc;
  color: #2f4d75;
}
/* 标注模式的操作提示(开着才显示):「点了标注笔之后要干什么」是第一次用最容易卡住的地方 */
.as-side-hint {
  margin-top: 6px;
  padding: 6px 8px;
  border-left: 3px solid #116a5b;
  background: #f3f8f6;
  color: #46605a;
  font-size: 11.5px;
  line-height: 1.6;
  border-radius: 0 3px 3px 0;
}
.as-side-btn.sub {
  background: transparent;
  border: none;
  color: #6b7a8d;
  font-size: 12px;
  font-weight: 500;
  padding: 4px 10px;
}
.as-side-btn.sub:hover {
  background: #f2f6fa;
}
/* 「字段管理」= 配置类次级动作，但仍要一眼看出是可点的框(2026-11-11)。
   取值全部来自 antd 设计库 token：colorBorder #d9d9d9 / colorBgContainer #fff /
   colorText rgba(0,0,0,.88) / colorPrimary #1677ff / controlHeight 32 / borderRadius 6。
   ⚠ 只改 .boxed 这一个，另外 3 个 .sub(审批情况/撤回会签)保持原样。 */
.as-side-btn.sub.boxed {
  height: 32px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #d9d9d9;
  border-radius: 6px;
  background: #fff;
  color: rgba(0, 0, 0, 0.88);
  font-size: 13px;
  font-weight: 500;
  transition: border-color 0.15s ease, color 0.15s ease;
}
.as-side-btn.sub.boxed:hover {
  border-color: #1677ff;
  color: #1677ff;
  background: #fff;
}
.as-side-btn.sub.boxed.disabled {
  border-color: #d9d9d9;
  color: rgba(0, 0, 0, 0.25);
  background: rgba(0, 0, 0, 0.04);
  cursor: not-allowed;
}
.as-side-btn.disabled {
  color: #b9c2ce;
  border-color: #e4ebf3;
  background: #f4f6f9;
  cursor: not-allowed;
}
.as-side-btn.disabled:hover {
  color: #b9c2ce;
  border-color: #e4ebf3;
  background: #f4f6f9;
}
/* 待开发单据:按钮右上角红色数字(未开发张数;为 0 时整个 span 不渲染)。
   ⚠ 只做自身定位与描边,不引入全属性过渡(项目红线)。 */
.as-side-btn.has-badge {
  position: relative;
}
.pending-docs-badge {
  position: absolute;
  top: -6px;
  right: -6px;
  box-sizing: border-box;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: #f56c6c;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  text-align: center;
}
.pending-docs-link {
  color: #2f6fd0;
  cursor: pointer;
}
.pending-docs-link:hover {
  text-decoration: underline;
}
/* 删除组 + 下拉 */
.as-side-del {
  position: relative;
}
.as-side-btn-row {
  display: flex;
  gap: 5px;
  align-items: stretch;
}
.as-side-caret {
  width: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #dfe3ea;
  border-radius: 6px;
  background: #fff;
  color: #46586e;
  cursor: pointer;
  user-select: none;
  font-size: 9px;
  box-shadow: 0 1px 3px rgba(28, 79, 138, 0.1);
  /* 项目红线：禁 transition: all。只列真正会变的三个属性（颜色类，不影响回流） */
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}
.as-side-caret:hover {
  border-color: #b9c9dc;
  color: #2f4d75;
  background: #f2f6fa;
}
.as-side-menu {
  position: absolute;
  top: calc(100% + 5px);
  left: 0;
  min-width: 156px;
  background: #fff;
  border: 1px solid #e2e6ec;
  border-radius: 8px;
  box-shadow: 0 6px 20px rgba(52, 64, 84, 0.12);
  z-index: 30;
  padding: 5px;
}
.as-side-menu-item {
  padding: 8px 12px;
  font-size: 12.5px;
  color: #46586e;
  cursor: pointer;
  border-radius: 6px;
  white-space: nowrap;
  transition: background 0.12s ease;
}
.as-side-menu-item:hover {
  background: #f2f6fa;
}

/**
 * 研发管理（RD_*）侧边栏的**设计库口径**样式（2026-11-23 用户口径：
 *   「我觉得这个研发管理的侧边栏样式不好看，尝试使用设计库进行优化一下」）。
 *
 * 取值全部来自 antd 设计库 token（`kit.mjs token`，light 模式）：
 *   colorBorder #d9d9d9 / colorBorderSecondary #f0f0f0 / colorText rgba(0,0,0,.88)
 *   colorTextSecondary rgba(0,0,0,.65) / colorTextTertiary rgba(0,0,0,.45)
 *   colorBgContainer #fff / colorPrimary #1677ff / colorError #ff4d4f
 *   controlHeight 32 / borderRadius 6 / colorFillTertiary rgba(0,0,0,.04)
 *
 * 设计口径（与 DESIGN-GUIDE 对齐）：8pt 间距、控件高 32、圆角 6、正文 13/20；
 *   卡片 0 层用边框不用重阴影；分组标题弱化为 12px 三级文字 + 8px 上间距；
 *   区段之间用一条 colorBorderSecondary 细线分隔，不再用虚线段落。
 * 范围：只作用于 .approval-side.is-rd —— 其它模块（品质/供应链/WMS）观感保持不变。
 */
.approval-side.is-rd {
  width: 184px;
  border-color: #d9d9d9;
  border-radius: 6px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
}
.approval-side.is-rd .as-side-btns {
  gap: 8px;
  padding: 12px;
}
/* 分组标题：12px 三级灰 + 上下留白，替代原来的 11px 字距 2px 虚线 */
.approval-side.is-rd .as-side-section {
  font-size: 12px;
  line-height: 20px;
  letter-spacing: 0;
  color: rgba(0, 0, 0, 0.45);
  padding: 8px 0 4px;
  margin-bottom: 4px;
  border-bottom: 1px solid #f0f0f0;
}
.approval-side.is-rd .as-side-section:first-child { padding-top: 0; }
/* 常规按钮：32px 高、6px 圆角、1px 边框 */
.approval-side.is-rd .as-side-btn {
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 12px;
  border: 1px solid #d9d9d9;
  border-radius: 6px;
  background: #fff;
  color: rgba(0, 0, 0, 0.88);
  font-size: 13px;
  font-weight: 400;
  line-height: 1;
}
.approval-side.is-rd .as-side-btn:hover {
  border-color: #1677ff;
  color: #1677ff;
  background: #fff;
}
.approval-side.is-rd .as-side-btn.sample-stock {
  height: auto;
  min-height: 32px;
  padding: 5px 6px;
  line-height: 1.35;
  white-space: normal;
}
/* 主按钮：设计库主色实心（原来是自定义深蓝 #3d5a80） */
.approval-side.is-rd .as-side-btn.primary {
  background: #1677ff;
  border-color: #1677ff;
  color: #fff;
  font-weight: 500;
}
.approval-side.is-rd .as-side-btn.primary:hover {
  background: #4096ff;
  border-color: #4096ff;
  color: #fff;
}
/* 次级动作（下拉项）：无边框、悬停浅灰底 */
.approval-side.is-rd .as-side-btn.sub {
  height: 28px;
  border: none;
  background: transparent;
  color: rgba(0, 0, 0, 0.65);
  font-size: 13px;
  font-weight: 400;
}
.approval-side.is-rd .as-side-btn.sub:hover {
  background: rgba(0, 0, 0, 0.04);
  color: rgba(0, 0, 0, 0.88);
}
/* 置灰：统一到设计库的禁用观感 */
.approval-side.is-rd .as-side-btn.disabled,
.approval-side.is-rd .as-side-btn.disabled:hover {
  color: rgba(0, 0, 0, 0.25);
  border-color: #d9d9d9;
  background: rgba(0, 0, 0, 0.04);
  cursor: not-allowed;
}
.approval-side.is-rd .as-side-btn.primary.disabled,
.approval-side.is-rd .as-side-btn.primary.disabled:hover {
  color: rgba(0, 0, 0, 0.25);
  border-color: #d9d9d9;
  background: rgba(0, 0, 0, 0.04);
}
/* 危险操作：设计库 error 色系（原来是暗红 #a85c5c） */
.approval-side.is-rd .as-side-del.danger .as-side-btn {
  color: #ff4d4f;
  border-color: #ffccc7;
}
.approval-side.is-rd .as-side-del.danger .as-side-btn:hover {
  color: #ff7875;
  border-color: #ff4d4f;
  background: #fff2f0;
}
.approval-side.is-rd .as-side-del.danger .as-side-caret {
  color: #ff4d4f;
  border-color: #ffccc7;
  box-shadow: none;
}
/* 下拉箭头按钮与弹出菜单 */
.approval-side.is-rd .as-side-caret {
  border-color: #d9d9d9;
  border-radius: 6px;
  box-shadow: none;
  color: rgba(0, 0, 0, 0.65);
}
.approval-side.is-rd .as-side-caret:hover {
  border-color: #1677ff;
  color: #1677ff;
  background: #fff;
}
.approval-side.is-rd .as-side-menu {
  border-color: #f0f0f0;
  border-radius: 6px;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.08);
  padding: 4px;
}
.approval-side.is-rd .as-side-menu-item {
  font-size: 13px;
  color: rgba(0, 0, 0, 0.88);
  border-radius: 4px;
  padding: 6px 10px;
}
.approval-side.is-rd .as-side-menu-item:hover { background: rgba(0, 0, 0, 0.04); }
.approval-side.is-rd .as-side-menu-item.danger { color: #ff4d4f; }
.approval-side.is-rd .as-side-menu-item.danger:hover { background: #fff2f0; }
/* 步骤徽标 / 提示条：统一到 6px 圆角与设计库灰阶 */
.approval-side.is-rd .as-side-step {
  background: rgba(0, 0, 0, 0.04);
  color: rgba(0, 0, 0, 0.65);
  border-radius: 4px;
}
.approval-side.is-rd .as-side-hint {
  border-left: 3px solid #1677ff;
  background: #f5f9ff;
  color: rgba(0, 0, 0, 0.65);
  font-size: 12px;
  line-height: 18px;
  border-radius: 0 6px 6px 0;
}

/* ═══════ ② 表头字段区（label 在上、输入在下）═══════ */
.fields {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  padding: 10px 12px 8px;
  border-bottom: 1px solid #e5e9f0;
  background: #fff;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.field label {
  font-size: 12px;
  color: #444;
  white-space: nowrap;
}
/* 必填标识(2026-11-17 用户报障「必填项在原来的工艺路线中没有体现为必填」)。
   沿革:2026-11-06 给必填项打了红星 → 2026-11-13 用户口径「把必填项的红点标识去掉,保留必填项的
   属性就行」把**全系统 7 处**红星一起清掉了 —— 但那条口径是针对**弹窗**(参照选择/客户名称那几个)
   说的,连单据卡片表头与明细列头一起清,结果是用户看不出哪些格必填,只有点保存时被弹窗拦下。
   ⇒ 现在只在**单据卡片表头 label + 明细列头**这两处恢复红星;各弹窗组件里没有下面这两条规则,
     弹窗内的红星仍然保持去掉。
   要再全部去掉:删掉下面两个 `::before` 块即可 —— `.req` 类名与 required 必填判据不受影响。 */
.field label.req::before {
  content: '*';
  color: #ff0033;
  margin-right: 2px;
}
.col-hdr-text.req::before {
  content: '*';
  color: #ff0033;
  margin-right: 2px;
  font-weight: bold;
}
/* 保存时缺必填的表头字段闪烁(2026-11-17):与 PanelxForm / DocSheet / RecordSheetPanels 的
   .field-blink 同一观感(scoped 样式不跨组件继承,这里必须单独定义)。 */
.field-blink {
  animation: pxlFieldBlink 1.1s ease-in-out 2;
  border-radius: 4px;
}
@keyframes pxlFieldBlink {
  0%, 100% { background: transparent; }
  50% { background: var(--el-color-warning-light-7, #fdf6ec); box-shadow: 0 0 0 2px var(--el-color-warning-light-5, #f5dab1); }
}
/* 「请至少添加一行明细」时闪该页签的「新增数据」按钮(没有格子可亮,给个明确的落点) */
.btn-blink {
  animation: pxlBtnBlink 1.1s ease-in-out 2;
}
@keyframes pxlBtnBlink {
  0%, 100% { box-shadow: none; }
  50% { box-shadow: 0 0 0 3px rgba(255, 0, 51, 0.45); }
}
.field :deep(.el-input),
.field :deep(.el-select),
.field :deep(.el-date-editor),
.field :deep(.el-input-number) {
  width: 160px;
}
.field :deep(.el-input__wrapper),
.field :deep(.el-select__wrapper) {
  min-height: 26px;
  padding: 1px 8px;
}
.field :deep(.el-input__inner) {
  height: 24px;
  line-height: 24px;
  font-size: 13px;
}
.query-ref {
  display: flex;
  width: 192px;
  gap: 4px;
}
.query-ref :deep(.el-input) {
  width: 160px;
}
.query-ref :deep(.el-button) {
  width: 28px;
  min-height: 26px;
  padding: 0;
}
/* 查询区「输入即查」参照(el-autocomplete):与 .query-ref 同宽,输入框占满按钮以外的空间 */
.query-ref-input :deep(.el-autocomplete) {
  flex: 1;
  width: 160px;
}
/* placeholder 必须**完整显示**(2026-11-13 用户口径:提示文字被截成「输入编码或名称,回…」不行):
   160px 输入框减内边距约 152px 可用,13px 字号放不下 12 个中文字 ⇒ 提示语已缩短为
   「编码/名称，回车查询」并把 placeholder 字号收到 12px(英文译名同样按此宽度选词)。
   完整说明仍挂在 title(悬停可见),不影响点击后下拉的候选显示。 */
.query-ref-input :deep(.el-input__inner::placeholder) {
  font-size: 12px;
}
.query-input-opt {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
.dict-pick-item:last-child {
  border-bottom: none;
}
.dict-pick-item:hover {
  background: var(--el-color-primary-light-9, #ecf5ff);
}
.field-readonly {
  width: 160px;
  min-height: 26px;
  padding: 4px 8px;
  border: 1px solid #d8dde6;
  background: #f7f8fa;
  color: #3f4b5c;
  font-size: 13px;
  line-height: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.header-fields.is-draft {
  background: #fbfdff;
}
/* 附件区:表头下方独立一行,附件格常驻上传/查看(锁定单据只读) */
.attach-strip {
  display: flex;
  align-items: flex-start;
  gap: 6px 14px;
  flex-wrap: wrap;
  padding: 6px 14px 4px;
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
.query-dialog-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 20px;
  max-height: 520px;
  overflow-y: auto;
  padding: 2px 4px 4px;
}
/* 高级筛选(查询弹窗):条件构建器 */
/* 生效中条件(台账/汇总弹窗重开时):和正在编辑的草稿区分开,避免"条件丢了"的错觉 */
.query-active-cond {
  grid-column: 1 / -1;
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 6px;
  background: rgba(17, 106, 91, 0.06);
  border-left: 3px solid #116a5b;
  font-size: 12px;
  color: #4b5563;
  word-break: break-all;
}
.query-active-label {
  flex: none;
  font-weight: 600;
  color: #116a5b;
}
.query-active-text {
  line-height: 1.6;
}
/* 查询对话框(2026-11-23 鼠标实测发现):弹窗内容(12 个条件 + 高级筛选 + 日期范围)比
   视口还高时，页脚「重置/取消/查询」被顶到视口外，按钮点不到(elementFromPoint 命中 null)。
   修法 = 弹窗限高 + 内容区滚动 + 页脚固定可见；宽屏观感不变(限高只有在内容超高时才生效)。 */
:global(.header-query-dialog) {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 32px);
  margin-top: 16px !important;
  margin-bottom: 16px !important;
}
:global(.header-query-dialog .el-dialog__body) {
  overflow-y: auto;
  flex: 1 1 auto;
  min-height: 0;
}
:global(.header-query-dialog .el-dialog__footer) {
  flex: none;
}
.query-plan-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(17, 106, 91, 0.06);
}
.plan-label {
  font-size: 13px;
  font-weight: 600;
  color: #4b5563;
  flex: none;
}
.plan-select {
  width: 220px;
}
.plan-option-name {
  margin-right: 8px;
}
.plan-option-meta {
  color: #9ca3af;
  font-size: 12px;
}
.plan-empty {
  color: #9ca3af;
  text-align: center;
  padding: 28px 0;
}
.plan-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 4px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}
.plan-row:last-child {
  border-bottom: none;
}
.plan-name {
  font-size: 13px;
  font-weight: 600;
  color: #374151;
}
.plan-meta {
  font-size: 12px;
  color: #9ca3af;
  margin-top: 2px;
}
.plan-ops {
  flex: none;
  display: flex;
  gap: 2px;
}
.dark .query-plan-bar { background: rgba(255, 255, 255, 0.05); }
.dark .plan-name { color: #ddd; }
.adv-filter-section {
  margin-top: 14px;
  border-top: 1px dashed var(--t-border-light, #e5e7eb);
  padding-top: 10px;
}
.adv-filter-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.adv-filter-title {
  font-size: 13px;
  font-weight: 600;
  color: #4b5563;
}
.adv-filter-row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) 110px minmax(0, 1.2fr) 28px;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.adv-no-value {
  height: 24px;
  border-bottom: 1px dashed #d1d5db;
}
/* 日期范围行(2026-09-24):起 - 止 + 清空,与高级筛选行区分(独立 flex 布局) */
.adv-range-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.adv-filter-dash { color: #909399; }
.adv-filter-dim { font-size: 12px; color: #909399; margin-left: 8px; }
.dark .adv-filter-section { border-color: #3a3b42; }
.dark .adv-filter-title { color: #bbb; }
.query-dialog-field {
  display: grid;
  grid-template-columns: 100px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.query-dialog-field > label {
  overflow: hidden;
  color: #4b5563;
  font-size: 13px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 查询弹窗必填标记(单据日期/台账仓库存货) */
.query-dialog-field > label .req-star {
  color: #ff0033;
  margin-left: 2px;
  font-weight: bold;
}
.query-dialog-field :deep(.el-input),
.query-dialog-field :deep(.el-select),
.query-dialog-field :deep(.el-date-editor),
.query-dialog-field :deep(.el-input-number),
.query-dialog-field .query-ref {
  width: 100%;
}
.query-dialog-field .query-ref :deep(.el-input) {
  width: auto;
  flex: 1;
}
/* 台账/库存状况「档案∩有流水」联动提示行(选仓后存货收窄计数 / 全仓无流水说明) */
.query-dialog-field .query-field-hint {
  grid-column: 2;
  color: #9ca3af;
  font-size: 12px;
  line-height: 1.4;
}

/* ═══════ ③ 明细区块 ═══════ */
.body {
  flex: 1;
  padding: 8px 10px 0;
  min-height: 0;
}
/* ═══ 左侧「单据选择」栏布局(送料暂收单等;rail 未启用时为透明直通容器) ═══
   2:8 严格分栏:grid 定列,minmax 保极窄屏下左栏最低 200px 仍可见 */
.doc-rail-layout {
  flex: 1;
  min-height: 0;
  /* flex 行:左栏按自身宽度(可拖拽,flex-shrink:0)占位,右栏 flex:1 自适应 ——
     不能用 grid 百分比列:左栏元素宽度与列宽不一致时右栏内容会压进左栏(交叉),且百分比列违背"不按比例缩放" */
  display: flex;
  align-items: stretch;
}
.doc-rail-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.report-body {
  flex: 1;
  min-height: 420px;
  padding: 0 10px 10px;
  display: flex;
  flex-direction: column;
  background: #f7f8fa;
}
.report-heading {
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 4px;
  color: #1f2937;
}
.report-heading strong {
  font-size: 16px;
  font-weight: 600;
}
.report-heading span {
  color: #64748b;
  font-size: 12px;
}
.report-heading .work-conditions {
  color: var(--t-primary);
  max-width: 55%;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
/* ── 库存明细:左侧「分仓库」列表(2026-10-15) ──────────────────────────────
   形态对齐采购入库单「选单」弹窗的勾选列表(查找框 + 共 N 条 + 勾选行),只是数据源 = 仓库档案。
   用浮层定位而不是改 report-body 的 flex 方向:标题条要留在最上方,表格仍占满剩余高度。 */
.report-body.has-dock { position: relative; padding-left: 226px; }
.wh-dock {
  position: absolute; left: 6px; top: 50px; bottom: 10px; width: 208px;
  display: flex; flex-direction: column; gap: 6px;
  padding: 8px; border: 1px solid #e5e7eb; border-radius: 6px; background: #fff;
}
.wh-dock-head { font-size: 13px; font-weight: 600; color: #1f2937; }
.wh-dock-meta { font-size: 12px; color: #64748b; }
.wh-dock-list { flex: 1; overflow: auto; display: flex; flex-direction: column; }
.wh-dock-item { height: 26px; margin-right: 0; }
.wh-dock-name { font-size: 13px; }
.wh-dock-code { margin-left: 6px; color: #94a3b8; font-size: 11px; }
.wh-dock-actions { display: flex; justify-content: flex-end; gap: 6px; }
.wh-dock-tip { font-size: 11px; color: #94a3b8; line-height: 1.4; }
/* ── 顶部常驻提示(上月未月结 / 已取消) ── */
.mc-notice {
  display: flex; align-items: center; gap: 8px;
  margin: 0 4px 6px; padding: 6px 10px;
  border: 1px solid #fde68a; border-radius: 6px;
  background: #fffbeb; color: #92400e; font-size: 13px;
}
/* ── 月结明细展开区(一张表:单据类型区分,不再分入库/出库/结转) ── */
.mc-detail { padding: 6px 10px 10px 46px; background: #fbfcfe; }
.mc-detail-loading { color: #94a3b8; font-size: 12px; padding: 6px 0; }
.mc-detail-title { font-size: 13px; font-weight: 600; color: #1f2937; margin-bottom: 6px; }
.mc-detail-snap { display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 8px; font-size: 12px; color: #334155; }
.mc-detail-snap.mc-dim { color: #94a3b8; }
/* 口径提示行(库存明细展开区,2026-10-20):比数字行更轻、不抢眼,单独一行 */
.mc-detail-snap.mc-dim-tip { margin-top: -4px; margin-bottom: 8px; font-size: 11.5px; }
.mc-warn-hit { color: #dc2626; font-size: 11px; margin-left: 6px; }
.mc-snap-note { font-style: normal; color: #94a3b8; font-size: 11px; }
.mc-snap-item b { color: #64748b; font-weight: 500; margin-right: 4px; }
.mc-detail-tables { display: flex; flex-wrap: wrap; gap: 12px; }
.mc-detail-block { flex: 1 1 320px; min-width: 300px; }
.mc-detail-block-title { font-size: 12px; color: #475569; margin-bottom: 4px; }
.report-table {
  flex: 1;
  min-height: 360px;
  background: #fff;
}
:deep(.report-table .stock-short td.el-table__cell .cell) {
  color: var(--el-color-danger);
  font-weight: 600;
}
:deep(.report-table th.el-table__cell) {
  background: #f3f6fa;
  color: #27364a;
  font-weight: 600;
  padding: 7px 0;
}
:deep(.report-table td.el-table__cell) {
  padding: 5px 0;
}
:deep(.report-table .el-table__footer-wrapper td) {
  background: #f8fafc;
  color: #1f2937;
}
.detail {
  border: 1px solid #d7dce5;
  margin-bottom: 8px;
  background: #fff;
  position: relative;
}
/* ═══ 分区渲染(检验单族):区标题条 + 区内小表(照旧系统截图的分段观感) ═══ */
.arch-section {
  margin: 0 0 10px;
}
/* 明细行列表带(分区下面那条:通用明细表)—— 只要标题条,表体由通用 el-table 出 */
.arch-detail-band {
  margin: 12px 0 4px;
}
.arch-section-title {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 10px;
  background: #e8f1fa;
  border-left: 4px solid #2f6fb0;
  font-weight: 600;
  color: #1f4e79;
  font-size: 13px;
}
.arch-section-hint {
  font-weight: 400;
  font-size: 12px;
  color: #8a9bb0;
}
.arch-row-del {
  cursor: pointer;
  color: #c45656;
}
/* 空态行里显示的固定项名(端盖两头 / 管身两侧)—— 纯展示:分区不提供加行入口 */
.cell-preset {
  color: #2f6fb0;
  font-weight: 600;
}
/* 档案大表分页器:右对齐贴在明细表头上沿 */
.arch-pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  padding: 3px 8px 5px;
  border-bottom: 1px solid var(--t-border-light, #edf1ef);
}
.approved-stamp {
  position: absolute;
  top: 3px;
  left: 6px;
  z-index: 9;
  transform: rotate(-12deg);
  color: #16a34a;
  border: 2px solid #16a34a;
  border-radius: 4px;
  padding: 0 10px;
  font-size: 14px;
  font-weight: 700;
  background: rgba(240, 253, 244, 0.92);
  pointer-events: none;
  letter-spacing: 3px;
  box-shadow: 0 1px 3px rgba(22, 163, 74, 0.25);
}
.dt-head {
  display: flex;
  align-items: center;
  background: #f5f7fa;
  border-bottom: 1px solid #d0d7e3;
  min-height: 30px;
  padding: 0 6px;
}
.dt-tab {
  padding: 6px 14px;
  font-size: 13px;
  cursor: pointer;
  color: #333;
  border-right: 1px solid #d0d7e3;
  user-select: none;
  position: relative;
}
.dt-tab:hover {
  color: #2f4d75;
}
.dt-tab.on {
  background: #fff;
  color: #2f4d75;
  font-weight: 700;
  border: 1px solid #ccc;
  border-bottom-color: #fff;
  top: 1px;
}
.dt-ics {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 12px;
  padding-right: 4px;
}
.dt-ic {
  font-size: 12px;
  color: #555;
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}
.dt-ic:hover {
  color: #2f4d75;
}
.inline-ref-editor {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
}
.inline-ref-editor :deep(.el-input) {
  width: 100%;
}
.inline-computed-value {
  display: block;
  min-height: 30px;
  padding: 6px 8px;
  overflow: hidden;
  color: #556171;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 只读明细格(批次号:行随单头一致,不可手改)—— 与 inline-computed-value 同款纯文本呈现,
   底色略灰以示"这格不由你填",避免用户点了没反应以为坏了 */
.cell-locked {
  display: block;
  min-height: 30px;
  padding: 6px 8px;
  overflow: hidden;
  color: #556171;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: #f7f9fb;
  cursor: not-allowed;
}
/* 单头「批次号」被材料码锁定时的小角标(2026-10-04:来自打印明细生成的单据,批次号不可改) */
.field-lock-badge { margin-left: 6px; font-size: 11.5px; color: #b88230; }
.inline-ref-editor.active :deep(.el-input__wrapper) {
  padding-right: 24px;
  box-shadow: 0 0 0 1px #4b74a6 inset;
}
/* 懒渲染单元格:未激活时显示纯文本,点击后挂载编辑控件 */
.detail :deep(.el-table td .cell-lazy) {
  display: block;
  min-height: 24px;
  padding: 3px 6px;
  overflow: hidden;
  border-radius: 3px;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: text;
}
.detail :deep(.el-table td .cell-lazy:hover) {
  background: #f2f6ff;
  box-shadow: inset 0 0 0 1px #c7d8f5;
}
/* 「多行文本」字段:未激活时的纯文本也**整段换行显示**,不再截成一行加省略号
   (用户口径 2026-10-15:「当前需要点击后才能显示多行,不点击就不能」)。
   行高随内容增长 ⇒ 该行变高,整段文字都看得见。
   ⚠ 必须同时清掉 nowrap/ellipsis,只改 white-space 不够(el-table 的 .cell 也带截断)。 */
.detail :deep(.el-table td .cell-lazy.cell-multiline) {
  overflow: visible;
  text-overflow: clip;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.detail :deep(.el-table td .cell.cell-multiline) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  text-overflow: clip;
}
.detail :deep(.el-table td:has(.cell-multiline)) .cell {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}
/* ── 明细/档案网格:格子里的信息**一律不省略**(2026-11-30 用户口径
      「不要出现图一那样格子内信息被省略的情况」)────────────────────────────────
   由来:el-table 的 `.cell` 本来就会换行,是 `show-overflow-tooltip` 给它挂了
   `.cell.el-tooltip{white-space:nowrap}` 才出省略号;列上已改成 false(见模板 2026-11-30 注释)。
   但本项目自己的懒渲染/只读 span(`.cell-lazy` / `.cell-locked` / `.inline-computed-value`)
   还各自带 `white-space:nowrap + overflow:hidden + text-overflow:ellipsis` —— 这里统一清掉,
   让它们跟着换行;行高自然变高,整段文字都看得见。
   ⚠ 只清 nowrap/ellipsis 不够:`.cell` 自带 `overflow:hidden`,一格超宽时仍会切,所以 overflow 也放成 visible。 */
.detail :deep(.el-table td .cell-lazy),
.detail :deep(.el-table td .cell-locked),
.detail :deep(.el-table td .inline-computed-value) {
  overflow: visible;
  max-width: none;
  white-space: normal;
  overflow-wrap: anywhere;
  word-break: break-word;
  text-overflow: clip;
  line-height: 1.4;
}
/* 分区选择格(2026-10-08):点击开弹窗而非行内输入 —— 用 pointer + 虚线下划线把"可点选"显出来,
   与参照列(readonly input + 点击选择)的观感区分开 */
.detail :deep(.el-table td .cell-lazy.zone-pick-cell) {
  cursor: pointer;
  border-bottom: 1px dashed #c7d8f5;
  border-radius: 0;
}
.list-ref-icon {
  position: absolute;
  right: 7px;
  top: 50%;
  z-index: 2;
  width: 12px;
  height: 12px;
  transform: translateY(-50%);
  font-size: 12px;
  color: #4b74a6;
  pointer-events: none;
}
.detail :deep(.el-table td .el-input),
.detail :deep(.el-table td .el-select),
.detail :deep(.el-table td .el-date-editor),
.detail :deep(.el-table td .el-input-number) {
  width: 100%;
}
.detail :deep(.el-table td .el-input__wrapper),
.detail :deep(.el-table td .el-select__wrapper) {
  min-height: 30px;
  border-radius: 0;
  box-shadow: 0 1px 2px rgba(52, 64, 84, 0.04), 0 4px 14px rgba(52, 64, 84, 0.06);
  background: transparent;
}
.detail :deep(.el-table td .el-input.is-disabled .el-input__wrapper),
.detail :deep(.el-table td .el-input-number.is-disabled .el-input__wrapper),
.detail :deep(.el-table td .el-select__wrapper.is-disabled),
.detail :deep(.el-table td .el-textarea.is-disabled .el-textarea__inner) {
  --el-disabled-bg-color: transparent;
  background: transparent !important;
  background-color: transparent !important;
  box-shadow: none !important;
}
.detail :deep(.el-table td .el-input.is-disabled .el-input__inner),
.detail :deep(.el-table td .el-input-number.is-disabled .el-input__inner) {
  color: #556171;
  -webkit-text-fill-color: #556171;
}
:global(.panelx-list .draft-body .detail .el-input.is-disabled .el-input__wrapper),
:global(.panelx-list .draft-body .detail .el-input-number.is-disabled .el-input__wrapper),
:global(.panelx-list .draft-body .detail .el-select__wrapper.is-disabled),
:global(.panelx-list .draft-body .detail .el-textarea.is-disabled .el-textarea__inner) {
  --el-disabled-bg-color: transparent;
  background: transparent !important;
  background-color: transparent !important;
  box-shadow: none !important;
}
.detail :deep(.el-table td .el-input__wrapper:hover),
.detail :deep(.el-table td .el-select__wrapper:hover) {
  box-shadow: 0 0 0 1px #aab8ca inset;
}
.detail :deep(.el-table td .el-input-number .el-input__wrapper) {
  padding: 1px 8px;
}
.detail :deep(.el-table td .el-switch) {
  margin-left: 8px;
}
.filter-hint {
  font-size: 12px;
  color: #2f4d75;
  margin-right: 8px;
}
:deep(.prod-selected > td.el-table__cell) {
  background: #fff !important;
}
:deep(.prod-selected > td.el-table__cell:first-child) {
  box-shadow: inset 3px 0 #7a9abe;
}
:deep(.el-table th.el-table__cell) {
  background: #f7f9fc;
  color: #333;
  font-weight: 600;
}
:deep(.el-table th .cell) {
  white-space: nowrap;
}
/* 固定 5 行：所有数据行统一 31px 高（含空占位行，占位行不渲染成矮行） */
:deep(.el-table .el-table__body td) {
  height: 31px;
  padding: 0;
  vertical-align: middle;
}
:deep(.el-table .el-table__footer-wrapper .cell) {
  font-weight: 600;
}
:deep(.el-table .sum-row td) {
  background: #f7f9fc;
  font-weight: 600;
}

/* ═══════ ④ 表尾固定条（sticky 底部：滚动明细时始终可见）═══════ */
.footer {
  position: sticky;
  bottom: 0;
  z-index: 20;
  background: #fff;
  border-top: 1px solid #d0d7e3;
  box-shadow: 0 -2px 6px rgba(0, 0, 0, 0.06);
  flex-shrink: 0;
}

/* ═══════ 表尾：备注 + 分隔线 + 审核行 ═══════ */
.remark {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: #fff;
}
.remark label {
  font-size: 12px;
  color: #444;
  white-space: nowrap;
}
.remark :deep(.el-input) {
  flex: 1;
  max-width: 620px;
}
.footer-hr {
  border-top: 1px solid #ccc;
  margin: 0 12px;
  background: #fff;
}
.audit-line {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 28px;
  padding: 8px 12px 12px;
  font-size: 12px;
  color: #555;
  background: #fff;
}

/* 顶部工具条的下拉项 */
.ctx-item {
  padding: 6px 14px;
  font-size: 13px;
  color: #333;
  cursor: pointer;
  user-select: none;
}
.ctx-item:hover {
  background: #f0f5ff;
  color: #2f4d75;
}
/* 2026-08-25：灰按钮下拉项（如草稿态「生成XX」）视觉置灰 */
.ctx-item.disabled {
  color: #c0c4cc;
  cursor: not-allowed;
}
.ctx-item.disabled:hover {
  background: transparent;
  color: #c0c4cc;
}
:deep(.el-table .row-approved td) { background: #f0fdf4 !important; }
/* 缺必填的明细行/格(2026-11-17 用户报障「点击保存后并没高亮提示是那个数据行」)。
   整行淡红底 + 左起红边(扫一眼就知道是第几行),具体缺的那一格再闪烁两次。
   ⚠ el-table 的 tr/td 由子组件渲染、拿不到本组件的 scoped 属性 ⇒ 必须走 :deep。 */
:deep(.el-table .row-missing-hint > td.el-table__cell) {
  background: #fff5f5 !important;
}
:deep(.el-table .row-missing-hint > td.el-table__cell:first-child) {
  box-shadow: inset 3px 0 0 #ff0033;
}
:deep(.el-table .cell-blink) {
  animation: pxlCellBlink 1.1s ease-in-out 2;
}
@keyframes pxlCellBlink {
  0%, 100% { background: transparent; }
  50% { background: #ffe9ec; box-shadow: inset 0 0 0 2px #ff0033; }
}
.main-grid { margin-bottom: 10px; }
.main-grid .dt-head { margin-bottom: 4px; }
.main-grid .dt-head .dt-tab.on { cursor: default; }
:deep(.main-grid .el-table .row-cur td) { background: #eaf4fe !important; }
:deep(.main-grid .el-table .ph-row td) { height: 31px; }

@media print {
  .tools,
  .fields,
  .footer {
    display: none !important;
  }
  .panelx-list,
  .report-body {
    display: block;
    min-height: 0;
    padding: 0;
    background: #fff;
  }
  .report-table {
    height: auto !important;
  }
}

/* ═══════ 单据打印版式(2026-09-15):宽明细表 A4 纸面优化 ═══════
   屏幕上 .doc-print 恒隐藏;打印时 body.doc-printing 激活并隐藏 A 区表单。
   策略:表头四列网格(替代一列多行) / table-layout:fixed + colgroup 百分比列宽 /
   长文本 word-break 换行 / thead table-header-group 跨页重复 / tr break-inside 禁拆。 */
.doc-print {
  display: none;
}
@media print {
  body.doc-printing .doc-print {
    display: block !important;
  }
  body.doc-printing .body,
  body.doc-printing .attach-strip,
  body.doc-printing .approval-side {
    display: none !important;
  }
  /* 2026-12-07:标准单据(来料检验单/送料暂收单/采购入库单)打印时应用外壳仍在纸上
     —— doc-printing 只藏了 .body/.approval-side,顶栏/左导航/页签/左选择栏没藏。
     只留 doc-print 纸面,并让右栏铺满整页。 */
  body.doc-printing .topbar,
  body.doc-printing .leftnav,
  body.doc-printing .func-zone,
  body.doc-printing .tabsbar,
  body.doc-printing .help-panel,
  body.doc-printing .nav-mask,
  body.doc-printing .doc-select-rail,
  body.doc-printing .portal-rail {
    display: none !important;
  }
  body.doc-printing .doc-rail-layout,
  body.doc-printing .doc-rail-main {
    display: block !important;
    width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
  }
  body.doc-printing .portal-body,
  body.doc-printing .portal-main,
  body.doc-printing .portal-content {
    display: block !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
    padding: 0 !important;
    margin: 0 !important;
  }
  body.doc-printing .panelx-list {
    display: block;
    min-height: 0;
    padding: 0;
    background: #fff;
  }
}
.doc-print .dp-title {
  text-align: center;
  font: bold 17px/1.5 'SimHei', 'Microsoft YaHei', sans-serif;
  letter-spacing: 2px;
  margin: 1mm 0 2.5mm;
}
/* 表头:紧凑四列网格(标签:值 成对),替代屏幕上一字段一行 */
.doc-print .dp-head {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.8mm 5mm;
  border: 1.2px solid #000;
  padding: 1.6mm 2.5mm;
  margin-bottom: 2.5mm;
}
.doc-print .dp-pair {
  display: flex;
  min-width: 0;
  font: 11px/1.6 'SimSun', 'NSimSun', serif;
}
.doc-print .dp-label {
  flex: none;
}
.doc-print .dp-value {
  font-weight: 600;
  word-break: break-all;
}
/* 明细表:固定布局+百分比列宽(colgroup);长文本自动换行 */
.doc-print .dp-table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font: 10.5px/1.45 'SimSun', 'NSimSun', serif;
}
.doc-print .dp-table th,
.doc-print .dp-table td {
  border: 1px solid #333;
  padding: 1mm 1.4mm;
  vertical-align: top;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.doc-print .dp-table th {
  background: #eee;
  text-align: center;
  font-weight: bold;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
/* 分页:表头每页重复;行不跨页截断 */
.doc-print .dp-table thead {
  display: table-header-group;
}
.doc-print .dp-table tbody tr {
  break-inside: avoid;
  page-break-inside: avoid;
}

@media (max-width: 780px) {
  .query-dialog-fields {
    grid-template-columns: 1fr;
  }
}

/* ═══════ 移动端适配（≤768px）：触控尺寸 / 单列查询 / 表格横向滚动 ═══════ */
@media (max-width: 768px) {
  /* ① 顶部工具栏：允许换行、触控高度 ≥32px、按钮文字不溢出 */
  .tools {
    row-gap: 6px;
    padding: 6px 8px;
  }
  .toolbar-query-btn {
    min-height: 32px;
    padding: 0 10px;
  }
  .tb-group {
    min-height: 32px;
  }
  .tb-main {
    min-height: 32px;
    padding: 6px 10px;
    max-width: 132px;
  }
  .tb-main .act-name {
    display: block;
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tb-caret {
    min-height: 32px;
  }
  .tb-menu {
    min-width: 140px;
    max-height: 300px;
  }

  /* ② 右上分页区：独占一行、可换行、字号 12px 防挤压 */
  .tools-right {
    flex: 1 1 100%;
    margin-left: 0;
    flex-wrap: wrap;
    justify-content: flex-end;
    row-gap: 4px;
    font-size: 12px;
  }
  .page-btn {
    width: 30px;
    height: 30px;
    line-height: 28px;
  }

  /* ③ 查询弹窗字段：多列变单列、label 在上控件在下、间距 10px */
  .query-dialog-fields {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .query-dialog-field {
    grid-template-columns: 1fr;
    align-items: stretch;
    gap: 10px;
  }
  .query-dialog-field > label {
    text-align: left;
  }

  /* ④ 表格容器：不裁剪、不压缩，列宽溢出交给 el-table 内部横向滚动 */
  .report-body,
  .main-grid,
  .detail {
    min-width: 0;
    max-width: 100%;
  }
  .dt-head {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  :deep(.el-table .el-table__body td) {
    height: 38px;
  }
  .detail :deep(.el-table td .el-input__wrapper),
  .detail :deep(.el-table td .el-select__wrapper) {
    min-height: 34px;
  }

  /* ⑤ 表尾审计信息区：字号 12px、允许换行 */
  .footer {
    font-size: 12px;
  }
  .remark {
    flex-wrap: wrap;
  }
  .remark :deep(.el-input) {
    min-width: 160px;
  }
  .audit-line {
    gap: 6px 12px;
    padding: 8px 10px 10px;
  }

  /* ⑥ 工具条下拉项适配触屏 */
  .ctx-item {
    padding: 8px 12px;
    font-size: 13px;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
/* 模糊搜索态(文书侧栏) */
.fuzzy-panel { display: flex; flex-direction: column; gap: 6px; padding: 4px 0 4px 2px; }
.fuzzy-head {
  display: flex; align-items: center; justify-content: space-between;
  font-size: 12px; font-weight: 600; color: #303133; padding: 0 2px 2px;
}
.fuzzy-back { cursor: pointer; color: #909399; font-size: 13px; }
.fuzzy-back:hover { color: #409eff; }
.fuzzy-row { display: flex; align-items: center; gap: 4px; }
.fuzzy-field { width: 92px; flex: none; }
.fuzzy-value { flex: 1; min-width: 0; }
.fuzzy-del {
  flex: none; width: 16px; text-align: center; cursor: pointer;
  color: #c0c4cc; font-size: 14px; line-height: 1;
}
.fuzzy-del:hover { color: #f56c6c; }
.fuzzy-btns { display: flex; gap: 6px; }
.fuzzy-btns .as-side-btn { flex: 1; }
.fuzzy-btns .as-side-btn.primary { background: #409eff; color: #fff; border-color: #409eff; }
.fuzzy-result { margin-top: 4px; border-top: 1px dashed #e4e7ed; padding-top: 6px; }
.fuzzy-result-head { font-size: 12px; color: #606266; margin-bottom: 4px; }
.fuzzy-result-row {
  display: flex; align-items: baseline; justify-content: space-between; gap: 6px;
  padding: 3px 4px; border-radius: 3px; cursor: pointer; font-size: 12px;
}
.fuzzy-result-row:hover { background: #f0f6ff; }
.fuzzy-result-row.on { background: #eaf4fe; font-weight: 600; }
.fz-no { color: #303133; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fz-meta { color: #909399; font-size: 11px; white-space: nowrap; }
.fuzzy-empty { font-size: 12px; color: #909399; padding: 4px; }
/* 列头点击筛选 */
.col-hdr {
  display: inline-flex; align-items: center; gap: 3px;
  cursor: pointer; user-select: none; font-size: 12px;
}
.col-hdr:hover .col-hdr-ic { color: #409eff; }
.col-hdr.filtering { color: #409eff; font-weight: 600; }
.col-hdr-ic { font-size: 12px; color: #c0c4cc; transition: color 0.15s; }
/* 列头点击排序角标:⇅ 未排序(淡) / ▲ 升序 / ▼ 降序 */
.col-hdr-sort {
  font-size: 10px; line-height: 1; color: #c8ccd4;
  cursor: pointer; padding: 0 1px; transition: color 0.15s;
}
.col-hdr:hover .col-hdr-sort { color: #9aa3af; }
.col-hdr-sort:hover { color: #409eff; }
.col-hdr-sort.on { color: #409eff; font-weight: 700; }
.col-hdr-tag {
  font-size: 10px; color: #fff; background: #409eff;
  border-radius: 8px; padding: 0 5px; line-height: 16px;
  white-space: nowrap; max-width: 60px; overflow: hidden; text-overflow: ellipsis;
}
.col-filter-inp { margin-top: 2px; width: 100%; }
.col-filter-inp .el-input__inner { font-size: 12px; padding: 0 6px; height: 24px; }

/* 表格列自定义对话框 */
.col-pref-scope { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.col-pref-tip { font-size: 12px; color: #888; margin-bottom: 10px; }
.col-pref-count { margin-left: 8px; padding: 1px 8px; border-radius: 8px; background: #e8f4ff; color: #409eff; font-weight: 500; }
.col-pref-list { max-height: 400px; overflow-y: auto; border: 1px solid #e8ecf1; border-radius: 4px; }
.col-pref-row {
  display: flex; align-items: center; gap: 6px;
  padding: 6px 10px; border-bottom: 1px solid #f0f0f0; cursor: grab;
}
.col-pref-row:last-child { border-bottom: none; }
.col-pref-row:hover { background: #f7f9fc; }
.cp-drag { cursor: grab; color: #ccc; font-size: 14px; user-select: none; }
.cp-drag:active { cursor: grabbing; }
.cp-order { display: flex; flex-direction: column; gap: 0; }
.cp-order .el-button { padding: 0; height: 16px; font-size: 10px; }
.cp-vis { margin-right: 2px; }
.cp-label { flex: 1; font-size: 13px; color: #333; min-width: 80px; }
.cp-alias { width: 140px; }
.cp-alias .el-input__inner { font-size: 12px; }
/* 字段视图(2026-11-13):必填不可隐藏 / 本角色已改过 / 角色内序号 / 模板按钮 */
.cp-flag { margin-left: 6px; padding: 0 6px; border-radius: 8px; font-size: 11px; background: #f4f4f5; color: #909399; }
.cp-flag-own { background: #ecf5ff; color: #409eff; }
.col-pref-tpl { display: flex; gap: 12px; margin: -2px 0 8px; }
.cp-seq { width: 46px; flex: none; text-align: center; }
.cp-seq-input { width: 44px; }
.cp-seq-input .el-input__inner { padding: 0 4px; text-align: center; }
.cp-seq-dash { color: #c0c4cc; font-size: 12px; }

/* 生成出厂检验报告弹窗(2026-11-01,销售出库单):标准行数=0 / 批次不可用的醒目提示 */
.oqc-warn {
  font-size: 12px; color: #b88230; background: #fdf6ec;
  border: 1px solid #faecd8; border-radius: 4px;
  padding: 4px 8px; margin-bottom: 8px;
}

/* ══════════ 报表表头筛选与排序补丁 ══════════ */
/* ---- 表头排序和筛选图标 ---- */
.report-col-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 24px;
  position: relative;
}
.report-col-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}
.report-col-operator {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  flex: none;
  margin-left: 4px;
  opacity: 0;
  transition: opacity .15s;
}
.report-col-container:hover .report-col-operator {
  opacity: 1;
}
/* 排序生效时角标常显(否则父级 opacity:0 会把已排序标记也一起藏掉) */
.report-col-operator.has-sort {
  opacity: 1;
}
.report-col-operator.work-filter { opacity: 1; }
.work-filter .report-col-filter { color: var(--t-text-2); padding: 3px; border-radius: 3px; }
.work-filter .report-col-filter.on { background: var(--t-primary); color: white; }
.work-filter .report-col-filter .el-icon { font-size: 14px; }
.report-col-operator .on {
  opacity: 1;
}
.report-col-sorter {
  font-size: 9px;
  color: #bfbfbf;
  cursor: pointer;
  line-height: 1;
  padding: 0 1px;
}
.report-col-sorter:hover {
  color: #1677ff;
}
.report-col-sorter.on {
  color: #1677ff;
}
.report-col-filter {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 12px;
  color: #bfbfbf;
  cursor: pointer;
  margin-left: 2px;
  display: inline-flex;
  align-items: center;
}
.report-col-filter .el-icon {
  font-size: 12px;
}
.report-col-filter:hover {
  color: #1677ff;
}
.report-col-filter.on {
  color: #1677ff;
}
/* ---- 筛选面板 ---- */
.report-filter-panel {
  position: fixed;
  z-index: 9999;
  background: #fff;
  border: 1px solid #e4e7ed;
  border-radius: 4px;
  box-shadow: 0 6px 16px rgba(0,0,0,.08);
  min-width: 160px;
  max-width: 220px;
}
.filter-panel-header {
  padding: 8px 12px 6px;
  font-size: 12px;
  font-weight: 600;
  color: #606266;
  border-bottom: 1px solid #f0f0f0;
}
.filter-panel-body {
  min-height: 40px;
  max-height: 240px;
  overflow-y: auto;
  padding: 6px 12px;
}
.report-filter-panel > .el-input { margin: 8px 10px 0; width: calc(100% - 20px); }
.filter-panel-item {
  display: flex !important;
  margin-left: 0 !important;
  height: 26px;
}
.filter-panel-text {
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 140px;
}
.filter-panel-footer {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  padding: 8px 12px;
  border-top: 1px solid #f0f0f0;
}
/* ── 侧栏高级灰调新增块(导航合并/分组标题/危险警示/菜单防溢出) ── */
.as-side-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 8px 10px 6px;
}
.as-side-nav .doc-status.none { color: #c2cad3; }
.as-side-section {
  font-size: 11px;
  letter-spacing: 2px;
  color: #9aa5b3;
  padding: 8px 2px 1px;
  border-bottom: 1px dashed #e6eaef;
  margin-bottom: 5px;
  user-select: none;
}
.as-side-btn.primary {
  background: #3d5a80;
  border-color: #3d5a80;
  color: #fff;
}
.as-side-btn.primary:hover {
  background: #46688f;
  border-color: #46688f;
  color: #fff;
}
/* 主按钮 + 置灰同时命中时,以置灰为准(否则 main 样式后定义会盖掉 disabled 的观感) */
.as-side-btn.primary.disabled,
.as-side-btn.primary.disabled:hover {
  background: #f2f4f7;
  border-color: #e6eaef;
  color: #b8bfc9;
}
/* ③ 流程段:步骤序号徽标(1/2/3 = 业务顺序,见侧栏「③ 流程」) */
.as-side-step {
  display: inline-block;
  width: 14px;
  height: 14px;
  line-height: 14px;
  margin-right: 5px;
  border-radius: 50%;
  background: #eef3fa;
  color: #3d5a80;
  font-size: 10px;
  font-weight: 700;
  text-align: center;
  vertical-align: 1px;
}
.as-side-del.danger .as-side-btn {
  color: #a85c5c;
  border-color: #e2cdcd;
}
.as-side-del.danger .as-side-btn:hover {
  background: #faf3f3;
  border-color: #cf9f9f;
  color: #934b4b;
}
.as-side-del.danger .as-side-caret {
  color: #a85c5c;
  border-color: #e2cdcd;
}
.as-side-menu-item.danger {
  color: #934b4b;
}
.as-side-menu-item.danger:hover {
  background: #faf3f3;
}
.as-side-del .as-side-menu.flip-up {
  top: auto;
  bottom: calc(100% + 5px);
}
/* 侧栏导航一行五键:紧凑尺寸 */
.as-side-nav { padding: 8px 8px 6px; gap: 3px; }
.as-side-nav .doc-status { flex: 1; min-width: 0; max-width: 52px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; justify-content: center; }
.as-side-nav .as-side-pager { display: flex; align-items: center; gap: 2px; flex: none; }
.as-side-nav .page-btn { width: 17px; min-width: 17px; height: 20px; line-height: 18px; padding: 0; font-size: 9px; border-radius: 4px; }
.as-side-nav .page-no { min-width: 26px; text-align: center; font-size: 11px; color: #46586e; }
/* 侧栏状态栏独立居中 + 翻页器居中(2026-09-14) */
.as-side-status-row { display: flex; justify-content: center; padding: 9px 12px 2px; }
.as-side-status-row .doc-status.none { color: #c2cad3; }
.as-side-pager { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 4px 10px 10px; border-bottom: none; }
/* 暗色主题跟随 */
.dark .approval-side { background: #26282e; border-color: #3a3b42; box-shadow: none; }
.dark .as-side-title { background: #2c2e34; color: #d6d9de; border-bottom-color: #3a3b42; }
.dark .as-side-btn { background: transparent; border-color: #4a4c55; color: #c8cdd6; }
.dark .as-side-btn:hover { background: #33363e; border-color: #6b7280; color: #e6e9ee; }
.dark .as-side-btn.primary { background: #3d5a80; border-color: #3d5a80; color: #fff; }
.dark .as-side-btn.primary:hover { background: #46688f; }
.dark .as-side-btn.sub { color: #9aa3af; }
.dark .as-side-section { color: #77808c; border-bottom-color: #3a3b42; }
.dark .as-side-caret { background: transparent; border-color: #4a4c55; color: #c8cdd6; }
.dark .as-side-menu { background: #2c2e34; border-color: #3a3b42; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4); }
.dark .as-side-menu-item { color: #c8cdd6; }
.dark .as-side-menu-item:hover { background: #33363e; }
.dark .preview-card { background: #26282e; border-color: #3a3b42; }
.dark .preview-card.on { background: #2c3440; border-color: #5b8bc4; }
.dark .pc-no { color: #9ec3e8; }
.dark .pc-date { color: #6f7a86; }
.dark .pc-value { color: #c8cdd6; }
.dark .pc-label { color: #77808c; }
.dark .fuzzy-panel { background: #26282e; border-color: #3a3b42; }
.dark .fuzzy-head { color: #c8cdd6; }
.dark .fuzzy-result-row .fz-no { color: #9ec3e8; }

/* ── 导出报表:模板选择 + 模板管理(ADR-0002) ── */
.rpt-tpl-row { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.rpt-tpl-label { flex: none; font-size: 13px; color: #5a7a99; }
.rpt-tpl-empty { font-size: 12px; color: #b0b8c1; background: #f7f9fb; border: 1px dashed #d9e2ea; border-radius: 4px; padding: 8px 12px; margin-bottom: 10px; }
.rpt-mg-toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
.rpt-mg-tip { font-size: 12px; color: #9aa8b5; }
.rpt-up-row { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.rpt-up-label { flex: none; width: 70px; text-align: right; font-size: 13px; color: #5a7a99; }
/* ── 单据预览查找(文书侧栏,文件档案查看效果) ── */
/* ── 右栏「单据预览」态（2026-11-13）──────────────────────────────────────
   用户口径：「我要左边栏的展示效果在右边展示，而不是换成右边之前的样式」
   ⇒ 右栏里直接放 DocSelectRail 本体（与表格单据左栏同一组件、同一套表格/翻页/搜索）。
   这里只做三件事：① 造一个"返回"条；② 让 rail 在右栏里铺满（它默认带 border-right，
   挂到右边要改成 border-left）；③ 去掉它自己的宽度（交给右栏宽度决定）。 */
/* 预览态右栏加宽：左栏那套表格有 6 列（单号/日期/中间3列/审核状态），
   176px 的常规宽度放不下（实测只露出"单号+日期"，其余列溢出不可见）。
   ⚠ 382px 仍不够：实测产品信息表那张表格 **scrollWidth=416px**，
      `.dsr-grid` 是 `overflow-x:auto` ⇒ 「审核状态」被推到右侧看不见
      （用户 2026-11-13 报障「产品信息表的应该显示全，现在显示不全」）。
   故按最宽的那个面板给足：**440px**（416 + 滚动条/内边距余量），
   两个面板共用同一宽度，切换时不跳动。 */
.approval-side.preview-on { width: 440px; }
.ps-wrap {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.ps-backbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-bottom: 1px solid #dce4e1;
  background: #fafbfd;
  flex: none;
}
.ps-cap { font-size: 12px; color: rgba(0, 0, 0, 0.45); }
/* rail 在右栏里：铺满宽度、边框换到左侧、不要它自带的固定宽度与拖宽把手 */
.ps-wrap :deep(.doc-select-rail) {
  width: 100% !important;
  flex: 1;
  min-height: 0;
  border-right: none;
  border-left: 1px solid #dce4e1;
}
.ps-wrap :deep(.dsr-resizer) { display: none; }
.ps-wrap :deep(.dsr-coll) { display: none; }

/* ── 右栏「单据预览」态（2026-11-13 用户口径：替换右边栏 + 返回按钮）────────
   右栏宽约 200~240px，故列表是**一列紧凑行**（不是横向多列——那是弹窗时代的要求，
   换成右栏后横向空间不够）。每行 = 单号+状态 / 日期(·摘要) / 字段行，
   与左栏表格信息量对齐但更省宽度。
   取值：padding 8/10、colorBorderSecondary #f0f0f0、colorTextSecondary rgba(0,0,0,.45)。 */
.ps-back {
  cursor: pointer;
  color: #1e5a8a;
  font-size: 12px;
  margin-right: 8px;
  white-space: nowrap;
}
.ps-back:hover { text-decoration: underline; }
.ps-cap { font-size: 12px; color: rgba(0, 0, 0, 0.45); }

.preview-kw { margin: 4px 0 6px; }
.preview-cards { max-height: 520px; overflow: auto; display: flex; flex-direction: column; gap: 6px; padding-right: 2px; }
.preview-card {
  border: 1px solid #d9e2ea; border-radius: 6px; background: #fff;
  padding: 6px 8px; cursor: pointer; transition: border-color .15s, box-shadow .15s;
}
.preview-card:hover { border-color: #7fb0dd; box-shadow: 0 1px 4px rgba(30, 90, 138, .12); }
.preview-card.on { border-color: #1e5a8a; background: #f0f7ff; }
.pc-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px; }
/* 单号一行显示（2026-11-11）：侧栏只有 ~180px，LXA-2026-11-0005 这种 16 字符的号
   原来会折成两行（扫描时一行一单的效果就没了）⇒ nowrap。
   ⚠ 不许加 overflow/ellipsis：号尾那几位才是区分单据的部分，截成 `LXA-2026-11-0…`
   等于把最有用的信息切掉（实测踩过）。放不下时让**状态徽标换行**，见下面的 flex-wrap。 */
.pc-no { font-weight: 600; font-size: 12px; color: #1e5a8a; white-space: nowrap; }
/* 卡片头：单号优先占满一行，徽标挤不下就落到下一行，别反过来把单号截掉 */
.pc-head { flex-wrap: wrap; gap: 2px 6px; }
/* 徽标在卡片里收窄 + 禁折行（侧栏窄，默认的 padding 8px 会把「草稿」挤成上下两行） */
.preview-card .doc-status { flex: none; white-space: nowrap; font-size: 11px; line-height: 16px; padding: 0 5px; margin-right: 0; }
.pc-date { font-size: 11px; color: #9aa8b5; margin-bottom: 3px; }
/* 一行摘要（日期 · 客户名 · 项目等级）：比日期深一档，扫列表时先看到人/客户（2026-11-11） */
.pc-sum { color: #444; font-size: 12px; }
.pc-date { line-height: 16px; }
.pc-field { display: flex; gap: 6px; font-size: 12px; line-height: 18px; min-width: 0; }
.pc-label { flex: none; color: #8ba6bd; }
.pc-label::after { content: '：'; }
.pc-value { color: #444; word-break: break-all; min-width: 0; }
.pc-none { font-size: 11px; color: #c2ccd4; font-style: italic; }</style>

<style>
/* 标准单据(doc-printing)打印:顶栏/左导航/页签属于其它组件,scoped 选择器选不中它们,
   所以在全局样式里兜底隐藏,只留 .doc-print 纸面(2026-12-07 打印审计)。 */
@media print {
  body.doc-printing .topbar,
  body.doc-printing .leftnav,
  body.doc-printing .func-zone,
  body.doc-printing .tabsbar,
  body.doc-printing .help-panel,
  body.doc-printing .nav-mask,
  body.doc-printing .doc-select-rail {
    display: none !important;
  }
  body.doc-printing .doc-rail-layout,
  body.doc-printing .doc-rail-main {
    display: block !important;
    width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
  }
  body.doc-printing .portal-body,
  body.doc-printing .portal-main,
  body.doc-printing .portal-content {
    display: block !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
    padding: 0 !important;
    margin: 0 !important;
  }
}
</style>
