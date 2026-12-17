<template>
  <!-- ═══════════════════════════════════════════════════════════════════
       文件类文书面板(DocSheet):按 config 渲染《立项申请表》/《项目实施计划》等纸面版式
       config 见 docSheetConfigs.js:
       ① 顶部条:公司名(斜体)| 文档编号(可编辑)
       ② 标题行:大标题(左区居中)| 信息表(文件管理人/密级/文件使用范围)
       ③ 内容区:序号列(蓝底)+ 项目名(蓝底)+ 填写区(可写字数标识)+ 可选点状虚线装饰列
       ④ 底部签名:signCells(蓝格标签 + 值区)
       数据键全部为字段 label;保存/审批/导出复用引擎既有逻辑,本组件只负责呈现与置脏。
       ═══════════════════════════════════════════════════════════════════ -->
  <div ref="sheetRef" class="approval-sheet" :class="'as-panel-' + panelCode" :style="sheetStyle">
    <!-- ⛔ 终止审批横幅(项目实施计划:申请终止(阶段处)二级审批 立项人→管理员→落实;打印隐藏) -->
    <div v-if="panelCode === 'RD_PLAN' && term" class="as-term-banner no-print-term" :class="'term-' + term.state">
      <template v-if="term.state === 'T'">
        <span class="atb-tag">{{ tt('已终止') }}</span>
        <span class="atb-txt">{{ tt('终止于阶段') }} {{ term.stage }} · {{ tt('落实于') }} {{ term.p2_at || '' }}（{{ term.p2_by || '' }}）</span>
      </template>
      <template v-else>
        <span class="atb-tag">{{ tt(term.state === 'P1' ? '终止审批中（立项人）' : '终止审批中（管理员）') }}</span>
        <span class="atb-txt">{{ tt('终止于阶段') }} {{ term.stage }} · {{ tt('发起人') }} {{ term.req_by || '' }}<template v-if="term.reason"> · {{ tt('原因') }}：{{ term.reason }}</template></span>
        <span v-if="canApproveTerm" class="atb-ops">
          <el-button type="danger" size="small" @click="doTermAction('终止审批通过')">{{ tt('终止审批通过') }}</el-button>
          <el-button size="small" @click="doTermAction('终止审批驳回')">{{ tt('终止审批驳回') }}</el-button>
        </span>
        <span v-else-if="canWithdrawTerm" class="atb-ops">
          <el-button size="small" @click="doTermAction('撤回终止申请')">{{ tt('撤回终止申请') }}</el-button>
        </span>
      </template>
    </div>
    <!-- ① 顶部条 -->
    <div class="as-topbar">
      <div class="as-company">惠州市银嘉环保科技有限公司</div>
      <!-- 表格式纸面(样品申请单 layout:'grid'):编号在信息条里(模板 row2 第一格),顶栏不再重复一格 -->
      <div v-if="!isGrid" class="as-docno">
        <!-- 2026-11-17 用户口径（1117问题 #2）：右上角那格改印**受控文件编号**（YJ-QR-155/156），
             与产品文件那批同款；原本挂在这一格的「项目编号」参照控件下移到信息表
             「立项编号」行（两处同一个数据键『文档编号』，ADR-0001 不动数据键 ⇒ 下游零影响）。 -->
        <template v-if="docnoStatic"><span class="as-docno-static">{{ tt('文件编号') }}：{{ docnoStatic }}</span></template>
        <div v-else-if="editable && isRefKey('文档编号')" class="as-ref-ctl" :title="tt('点击选择')" @click="openProdRef('文档编号')">
          <span class="as-ref-text" :class="{ 'is-empty': !head['文档编号'] }">{{ head['文档编号'] || tt(docnoLabelText) }}</span>
          <el-icon class="as-ref-ico"><Search /></el-icon>
        </div>
        <el-input
          v-else-if="editable"
          v-model="head['文档编号']"
          size="small"
          maxlength="30"
          class="as-docno-input"
          :placeholder="tt('请输入编号')"
          @input="emit('dirty')"
        />
        <!-- 只读兜底:原写死 'YJ-XS002' 会让人以为那张单的编号就是它(2026-10-28 用户口径)。
             config.docno 保留(个别面板的设计样板号),都取不到时显示「—」。 -->
        <template v-else>{{ head['文档编号'] || head['单据编号'] || config.docno || '—' }}</template>
      </div>
    </div>

    <!-- ② 标题行:大标题 + 右上信息表(config.info 未配置时保持 文件管理人/密级/文件使用范围 原样) -->
    <div class="as-title-row">
      <div class="as-title" :class="{ 'sg-title': isGrid }">{{ tt(config.titlePart1) }}<template v-if="config.titlePart2">（{{ tt(config.titlePart2) }}）</template><template v-if="config.titlePart3">{{ tt(config.titlePart3) }}</template></div>
      <div v-if="!isGrid" class="as-info-table">
        <div v-for="info in infoRows" :key="info.key || info.label" class="as-info-row">
          <span class="as-info-label">{{ tt(info.label) }}</span>
          <span class="as-info-value">
            <template v-if="info.kind === 'static'">{{ tt(info.text || '') }}</template>
            <!-- 只读派生格(2026-11-23):值来自后端合成字段(如不合格品处理单的「提交时间」= 提交审批时间戳),
                 不落库、不进 yj_field ⇒ 永远只显示值,不渲染输入控件。 -->
            <span v-else-if="panelCode === 'RD_APPROVAL' && info.key === '文档编号'">{{ head[info.key] || tt('立项编号以保存结果为准') }}</span>
            <span v-else-if="info.kind === 'head-static'" class="as-info-static">{{ head[info.key] || '' }}</span>
            <!-- 2026-11-19 销售问题汇总 P4/P6：「这里无法输入客户」——
                 样品单的客户名称既要是参照（点放大镜选档案），也要能**直接打字**（新客户/临时客户）。
                 故 manualRef 的格子改成输入框 + 放大镜：打字即手填，点放大镜仍走客户参照弹窗。 -->
            <div v-else-if="editable && !infoLocked(info) && info.manualRef && isRefKey(info.key)" class="as-ref-input">
              <el-input
                v-model="head[info.key]" size="small" class="as-ref-in"
                :placeholder="tt('输入客户名称，或点放大镜选择')" @input="emit('dirty')"
              />
              <el-icon class="as-ref-ico" :title="tt('点击选择')" @click.stop="openProdRef(info.key)"><Search /></el-icon>
            </div>
            <div v-else-if="editable && !infoLocked(info) && isRefKey(info.key)" class="as-ref-ctl" :title="tt('点击选择')" @click="openProdRef(info.key)">
              <span class="as-ref-text">{{ head[info.key] || tt('点击选择') }}</span>
              <el-icon class="as-ref-ico"><Search /></el-icon>
            </div>
            <el-date-picker
              v-else-if="editable && !infoLocked(info) && info.kind === 'date'"
              v-model="head[info.key]"
              type="date"
              value-format="YYYY-MM-DD"
              size="small"
              class="as-date"
              :clearable="false"
              @change="emit('dirty')"
            />
            <el-select
              v-else-if="editable && !infoLocked(info) && (info.kind === 'select' || selectOptions(info.key).length)"
              v-model="head[info.key]"
              size="small"
              class="as-cell-input"
              :clearable="false"
              @change="emit('dirty')"
            >
              <el-option v-for="o in selectOptions(info.key)" :key="o.value" :label="o.label" :value="o.value" />
            </el-select>
            <el-input
              v-else-if="editable && !infoLocked(info)"
              v-model="head[info.key]"
              size="small"
              maxlength="50"
              class="as-cell-input"
              @input="emit('dirty')"
            />
            <AnnotatedText v-else :text="head[info.key] || ''" :field-key="String(info.key || '')" />
          </span>
        </div>
      </div>
    </div>

    <!-- ②c 表格式纸面(2026-11-06 样品申请单:config.layout='grid')
         设计依据《新系统-样品流程和相关表格式.xlsx》两张 sheet 的表格版式:
           · 信息条 = sheet1 row2(样品单编号/客户名称/费用/下单日期/期望交期),一格一字段;
           · 表体   = sheet1 row3-6 的 8 列横排(sheet2 为 13 列);列宽 px 取自 Excel 列宽合并值;
           · 签名条 = sheet1 row7(申请/审核/确认)。
         与蓝底文书式的区别:这里**不印序号列/蓝格标签**,标签就是表头,值就是单元格 —— 与设计原表一致。
         子表行:config.grid.rows='detail' 时行源取 head.detail.items(一单多样品),否则取表头自身单行。 -->
    <template v-if="isGrid">
      <!-- 单表结构（2026-11-06 用户口径「线框要对齐」）：信息条 / 表头 / 数据行 / 签名条**同属一张表**，
           共用同一份 colgroup ⇒ 所有竖线必然落在同一组列边界上（按 colspan 归并分组）。
           此前三者各用 flex 百分比排，边界差 3~30px，纸面上就是「线框错位」。
           模板原表本身也是一整张网格（row2 信息 / row3-6 表体 / row7 签名），这样才真正逐格对齐。 -->
      <table class="sg-table" :style="{ width: gridW + 'px' }">
        <colgroup>
          <col v-for="c in gridCols" :key="'c-' + (c.key || c.label)" :style="{ width: c.w + 'px' }">
        </colgroup>
        <tbody>
          <!-- ① 信息条（模板 row2）：样品单编号 / 客户名称 / 费用 / 下单日期 / 期望交期 -->
          <tr v-if="gridInfo.length" class="sg-info-row">
            <td
              v-for="f in gridInfo" :key="'i-' + (f.key || f.label)"
              :colspan="f.span || 1" :style="{ height: gridInfoH + 'px' }"
            >
              <span class="sg-info-line">
              <span class="sg-info-label">{{ tt(f.label) }}：</span>
              <span class="sg-info-value">
                <!-- 手填客户（2026-11-18，Excel #10；2026-11-20 补 grid 版式）：
                     输入框 + 放大镜 +「＋新客户」必须作为**同一条 v-if 链的首支**。
                     ⚠ 之前「＋新客户」是独立 v-if，把链断成两段：docno/date 先渲染一次，
                     又落进下面的通用输入框分支 ⇒ 样品单编号出现两个输入框（前一个被挤成截断小徽标），
                     两个日期格也多挂了一个纯文本框。 -->
                <span v-if="editable && f.manualRef" class="as-ref-input sg-info-manual">
                  <el-input
                    v-model="head[f.key]" size="small" class="as-ref-in sg-info-input"
                    :placeholder="tt('输入客户名称，或点放大镜选择')" @input="emit('dirty')"
                  />
                  <el-icon v-if="isRefKey(f.key)" class="as-ref-ico" :title="tt('点击选择')" @click.stop="openProdRef(f.key)"><Search /></el-icon>
                  <span
                    class="sg-manual-ref no-print"
                    :title="tt('客户档案里没有？手动填一个新客户')"
                    @click="openManualRef(f.key)"
                  >＋{{ tt('新客户') }}</span>
                </span>
                <el-input
                  v-else-if="editable && f.kind === 'docno'" v-model="head[f.key]" size="small"
                  maxlength="30" class="as-docno-input sg-info-input" @input="emit('dirty')"
                />
                <el-date-picker
                  v-else-if="editable && f.kind === 'date'" v-model="head[f.key]" type="date"
                  value-format="YYYY-MM-DD" size="small" class="as-date sg-info-date" :clearable="false"
                  @change="emit('dirty')"
                />
                <div
                  v-else-if="editable && isRefKey(f.key)" class="as-ref-ctl sg-info-ref"
                  :title="tt('点击选择')" @click="openProdRef(f.key)"
                >
                  <span v-if="custCodeOf(f.key)" class="as-ref-code is-prefix">{{ custCodeOf(f.key) }}</span>
                  <span class="as-ref-text">{{ head[f.key] || tt('点击选择') }}</span>
                  <el-icon class="as-ref-ico"><Search /></el-icon>
                </div>
                <el-select
                  v-else-if="editable && (f.kind === 'select' || selectOptions(f.key).length)"
                  v-model="head[f.key]" size="small" class="as-cell-input sg-info-input" :clearable="false"
                  @change="emit('dirty')"
                >
                  <el-option v-for="o in selectOptions(f.key)" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
                <el-input
                  v-else-if="editable" v-model="head[f.key]" size="small" maxlength="100"
                  class="as-cell-input sg-info-input" @input="emit('dirty')"
                />
                <span v-else class="sg-ro">{{ head[f.key] || '' }}</span>
              </span>
              </span>
            </td>
          </tr>
          <!-- ①b 附件行（2026-11-18 用户口径，Excel #8）：
               「在期望交期页面后面做个位置，可以添加附件（图片或 PDF 或者 Word 文档）」
               —— 信息条下面紧接一整行，跨满列宽；只有配置里声明了 `attach` 的面板才出
               （目前只有外部-开发样品单 RD_SAMPLE_EXT，见 docSheetConfigs.sampleExtSheetCfg）。
               附件本身走通用组件 FileAttachCell：yj_attachment 表，锚点 = 面板 + 单据编号 + 字段名，
               支持多个文件、保留原文件名、点开预览/下载；新建未保存（无单号）时提示先保存。 -->
          <tr v-if="gridAttach" class="sg-attach-row">
            <td :colspan="gridCols.length" class="sg-attach-cell">
              <span class="sg-attach-label">{{ tt(gridAttach.label) }}：</span>
              <FileAttachCell
                class="sg-attach-ctl"
                :panel-code="panelCode"
                :doc-no="head['单据编号'] || ''"
                :field-key="gridAttach.key"
                :model-value="head[gridAttach.key] || ''"
                :can-edit="attachCanEdit"
                hide-when-empty
                @update:model-value="(v) => { head[gridAttach.key] = v; emit('dirty') }"
              />
            </td>
          </tr>
          <!-- ② 表头（模板 row3） -->
          <tr class="sg-head-row">
            <th v-for="c in gridCols" :key="'h-' + (c.key || c.label)" :style="{ height: gridHeadH + 'px' }">{{ tt(c.label) }}</th>
          </tr>
          <!-- ③ 数据行（模板 row4-6）：一行一个样品 -->
          <tr v-for="({ row, idx: ri }) in gridRowsPage" :key="'r-' + ri" :style="{ height: gridRowH + 'px' }">
            <td v-for="(c, ci) in gridCols" :key="'d-' + ri + '-' + (c.key || c.label)" class="sg-td">
              <!-- 子表行：删除本行（只读态/仅剩一行时不出现；打印不出现） -->
              <span
                v-if="rowDeletable && ci === gridCols.length - 1"
                class="sg-rowdel no-print" :title="tt('删除本行')" @click.stop="removeGridRow(ri)"
              >✕</span>
              <el-date-picker
                v-if="editable && c.kind === 'date'" v-model="row[c.key]" type="date"
                value-format="YYYY-MM-DD" size="small" class="as-date sg-cell-date" :clearable="false"
                @change="emit('dirty')"
              />
              <el-select
                v-else-if="editable && c.kind === 'select'" v-model="row[c.key]" size="small"
                class="as-cell-input sg-cell-input"
                :class="c.key === '样品状态' ? ('st-' + stateTone(row[c.key])) : ''"
                :clearable="false" @change="emit('dirty')"
              >
                <el-option v-for="o in (c.options || [])" :key="o" :label="tt(o)" :value="o" />
              </el-select>
              <el-input
                v-else-if="editable && c.kind === 'docno'" v-model="row[c.key]" size="small"
                maxlength="30" class="as-docno-input sg-cell-input" @input="emit('dirty')"
              />
              <!-- 进度描述列(2026-11-11 用户口径):「这个字段**不受归档约束**，但只能谁提交的谁来修改」。
                   ⚠ 刻意**不看 editable**:editable 的语义是"整张纸能否编辑"(归档后为假),
                   而进度描述归档后仍要能改 ⇒ 走独立的 progress-save 通道,由父组件调 /px/sampleProgress。
                   只读态/无权限时仍显示纯文本(sg-ro),不会给一个点了没反应的输入框。 -->
              <el-input
                v-else-if="c.key === '进度描述' && progressEditable(row)"
                v-model="row[c.key]" type="textarea" :maxlength="500" :rows="gridTextRows" resize="none"
                class="as-fill-input sg-cell-area sg-progress" :placeholder="tt('填写实时进度')"
                @blur="emit('progress-save', { row, text: row[c.key] })"
              />
              <!-- 外部开发样品单按内容增高，表格行高只保留模板下限。 -->
              <el-input
                v-else-if="editable && c.ro !== true && !cellLocked(row, c)" v-model="row[c.key]" type="textarea"
                :maxlength="c.max || 500" :rows="gridTextRows" resize="none"
                :autosize="panelCode === 'RD_SAMPLE_EXT' ? { minRows: gridTextRows } : false"
                class="as-fill-input sg-cell-area" :placeholder="c.hint ? tt(c.hint) : ''" @input="emit('dirty')"
              />
              <!-- 样品状态底色（2026-11-17 用户口径，Excel #4）：
                   「状态下拉描述：待确认（填充红色）/ 已确认（黄色）/ 已安排（黄色）/ 已完成（绿色）」。
                   只读态给带底色的胶囊；编辑态仍是 el-select（下拉里给色块会干扰选择）。 -->
              <span v-else-if="c.key === '样品状态' && row[c.key]" class="sg-state" :class="'st-' + stateTone(row[c.key])">{{ tt(row[c.key]) }}</span>
              <span v-else class="sg-ro">{{ row[c.key] || '' }}</span>
            </td>
          </tr>
          <!-- ④ 签名条（模板 row7）：申请 / 审核 / 确认 -->
          <tr v-if="gridSign.length" class="sg-sign-row">
            <td
              v-for="c in gridSign" :key="'s-' + (c.key || c.label)"
              :colspan="c.span || 1" :style="{ height: gridSignH + 'px' }"
            >
              <span class="sg-sign-line">
              <span class="sg-sign-label">{{ tt(c.label) }}：</span>
              <el-input
                v-if="editable && !signLocked(c)" v-model="head[c.key]" size="small" maxlength="50"
                class="as-cell-input sg-sign-input" @input="emit('dirty')"
              />
              <span v-else class="sg-sign-val">{{ head[c.key] || '' }}</span>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="editable && gridAddable" class="sg-addrow no-print" @click="addGridRow">＋ {{ tt(gridAddLabel) }}</div>
      <!-- 手填客户弹窗（2026-11-18，Excel #10）：三项都可留空提交，
           但**只有填了客户编号**才回填客户档案（用户口径）。 -->
      <el-dialog v-model="manualRefOpen" :title="tt('新增客户')" width="440px" append-to-body>
        <div class="mref-row">
          <span class="mref-label">{{ tt('客户名称') }}</span>
          <el-input v-model="manualRefForm.name" size="small" maxlength="80" />
        </div>
        <div class="mref-row">
          <span class="mref-label">{{ tt('客户编号') }}</span>
          <el-input v-model="manualRefForm.code" size="small" maxlength="40" :placeholder="tt('留空 = 只写到本单，不进客户档案')" />
        </div>
        <div class="mref-row">
          <span class="mref-label">{{ tt('联系人') }}</span>
          <el-input v-model="manualRefForm.contact" size="small" maxlength="40" :placeholder="tt('选填')" />
        </div>
        <p class="mref-tip">{{ tt('填了客户编号才会写进客户档案（标记「MES手工新建」），以后其他单据能直接选到') }}</p>
        <template #footer>
          <el-button size="small" @click="manualRefOpen = false">{{ tt('取消') }}</el-button>
          <el-button size="small" type="primary" :loading="manualRefBusy" @click="submitManualRef">{{ tt('确定') }}</el-button>
        </template>
      </el-dialog>
      <!-- 分页条(2026-11-06):一行一样品,超过 grid.pageSize 行就切页,避免一页太长 -->
      <div v-if="gridPaged && gridRows.length > gridPageSize" class="sg-pager no-print">
        <span class="sg-pager-btn" :class="{ off: gridPage <= 1 }" @click="gridPage = Math.max(1, gridPage - 1)">◀</span>
        <span class="sg-pager-no">{{ gridPage }} / {{ gridPageCount }}</span>
        <span class="sg-pager-btn" :class="{ off: gridPage >= gridPageCount }" @click="gridPage = Math.min(gridPageCount, gridPage + 1)">▶</span>
        <span class="sg-pager-tip">{{ tt('每页') }} {{ gridPageSize }} {{ tt('行') }} · {{ tt('共') }} {{ gridRows.length }} {{ tt('行') }}</span>
      </div>
    </template>

    <template v-else>
    <!-- ②b 附件条(2026-10-19 用户口径:「特采单的上传附件的链接放在右边会影响单据的陈列,放在上面吧」)
         只有「有附件字段、但没有备注列」的文书(特采单)走这里 —— 横向一条贴在标题下方,
         不再占右侧 250px 的备注列:那列会把纸面表格压窄、整张单的版式跟着走形。
         有备注列的文书(立项申请表)保持原样,附件仍挂在备注列顶部。 -->
    <div v-if="remarkAttach && !config.remark && (attachCanEdit || head[remarkAttach.key])" class="as-attach-top">
      <span class="as-attach-top-label">{{ tt('附件') }}</span>
      <FileAttachCell
        class="as-attach-top-cell"
        :panel-code="panelCode"
        :doc-no="head['单据编号'] || ''"
        :field-key="remarkAttach.key"
        :model-value="head[remarkAttach.key] || ''"
        :can-edit="attachCanEdit"
        hide-when-empty
        @update:model-value="(v) => { head[remarkAttach.key] = v }"
      />
    </div>

    <!-- ③ 内容表 + 右侧备注列(立项申请表设计:F5「备注」标签 + F6:G15 合并填写区) -->
    <div class="as-body">
    <div class="as-table">
      <!-- 行型:网格(pairs)/章节(section)/部门会签(dept)/单字段/多子区/阶段框 -->
      <template v-for="({ row, run, rows, chars }, gi) in rowGroups" :key="gi">
        <!-- vcell 连续段:左侧一格真正的合并竖列(字组整体垂直居中,原图如此);
             行间横线只画到列右沿(列内无线),段底整宽横线由 .q-vrun 自己的 border-bottom 画 -->
        <div v-if="run" class="q-vrun">
          <div class="q-vlabel" :style="{ width: (config.vcol || 65) + 'px' }">
            <span v-for="(ch, ci) in chars" :key="ci" class="q-vchar">{{ tt(ch) }}</span>
          </div>
          <div class="q-vrows">
            <div v-for="(row, ri) in rows" :key="row.key || row.label || ri" class="as-row q-pairs" :style="{ minHeight: (row.h || 40) + 'px' }">
              <!-- 格子 markup 与下方普通 pairs 行同一套(改版式时两处同步;此处无 vlabel:竖列已在段首合并) -->
              <div v-for="(c, ci) in row.cells" :key="(c.key || c.label) + ci" class="q-pair" :style="{ flex: c.flex || 1 }">
                <div v-if="c.label" class="q-label" :style="{ width: (c.labelW || row.labelW || config.labelW || 110) + 'px' }">{{ tt(c.label) }}</div>
                <div class="q-value" :class="{ 'q-col': c.kind === 'textarea' }">
                  <div v-if="c.kind === 'checks'" class="q-checks" :class="{ spread: c.spread }">
                    <span
                      v-for="o in c.options" :key="o" class="q-check" :class="{ on: head[c.key] === o }"
                      @click="setCheck(c.key, o)"
                    >{{ head[c.key] === o ? '☑' : '□' }} {{ tt(o) }}</span>
                  </div>
                  <!-- 大填写区(可选末行右侧签名,如特采理由→申请人:原图签名在填写区最下一行) -->
                  <template v-else-if="c.kind === 'textarea'">
                    <el-input
                      v-if="editable" v-model="head[c.key]" type="textarea"
                      :rows="c.rows || 3" :maxlength="c.max || 2000"
                      class="as-fill-input as-fill-area" resize="none" @input="emit('dirty')"
                    />
                    <AnnotatedText v-else class="as-ro-text" :text="head[c.key] || ''" :field-key="String(c.key || '')" />
                    <div v-if="c.sign" class="q-signline end">
                      <span class="q-sign-label">{{ tt(c.sign) }}：</span>
                      <span class="q-sign-val">
                        <el-input
                          v-if="editable && !signKeyLocked(c)" v-model="head[c.signKey || '填写人']" size="small"
                          maxlength="50" class="as-cell-input q-sign-input" @input="emit('dirty')"
                        />
                        <span v-else>{{ head[c.signKey || '填写人'] || '' }}</span>
                      </span>
                      <span class="q-sign-date">
                    <template v-if="c.dateKey && editable">
                      <el-input class="as-cell-input q-date-in q-dy" size="small" :model-value="datePart(c.dateKey, 'y')" @update:model-value="v => setDatePart(c.dateKey, 'y', v)" />
                      {{ tt('年') }}
                      <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(c.dateKey, 'm')" @update:model-value="v => setDatePart(c.dateKey, 'm', v)" />
                      {{ tt('月') }}
                      <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(c.dateKey, 'd')" @update:model-value="v => setDatePart(c.dateKey, 'd', v)" />
                      {{ tt('日') }}
                    </template>
                    <template v-else-if="c.dateKey && head[c.dateKey]">{{ datePart(c.dateKey, 'y') }} {{ tt('年') }} {{ datePart(c.dateKey, 'm') }} {{ tt('月') }} {{ datePart(c.dateKey, 'd') }} {{ tt('日') }}</template>
                    <template v-else>　　　　　{{ tt('年') }}　　{{ tt('月') }}　　{{ tt('日') }}</template>
                  </span>
                    </div>
                  </template>
                  <!-- 派生格(2026-12-03,不合格品处理单 制程/成品 的「不合格品比例」):
                       cell.calc 指明 分子/分母 的数据键,这里只**显示**实时算出来的值,不给输入框 ——
                       用户口径「不合格品比例自动计算」,手填的比例与数量对不上时没人能发现。
                       公式与后端保存时的重算同源(见 qcNgRatio.js / ButtonService.normalizeQcBhQtyRatio)。 -->
                  <div
                    v-else-if="c.calc" class="q-calc"
                    :title="tt('按 不合格品数量 ÷ 生产量 自动计算')"
                  >{{ calcCellText(c) }}</div>
                  <div v-else-if="editable && isRefKey(c.key)" class="as-ref-ctl" :title="tt('点击选择')" @click="openProdRef(c.key)">
                    <span v-if="custCodeOf(c.key)" class="as-ref-code is-prefix">{{ custCodeOf(c.key) }}</span>
                    <span class="as-ref-text">{{ head[c.key] || tt('点击选择') }}</span>
                    <el-icon class="as-ref-ico"><Search /></el-icon>
                  </div>
                  <el-date-picker
                    v-else-if="editable && c.kind === 'date'"
                    v-model="head[c.key]" type="date" value-format="YYYY-MM-DD"
                    size="small" class="as-date" :clearable="false" @change="emit('dirty')"
                  />
                  <el-select
                    v-else-if="editable && c.kind === 'select'"
                    v-model="head[c.key]" size="small" class="as-cell-input" :clearable="false" @change="emit('dirty')"
                  >
                    <el-option v-for="o in cellOptions(c)" :key="o.value" :label="o.label" :value="o.value" />
                  </el-select>
                  <!-- 自动百分比格(2026-12-03 用户口径 图一「按百分比自动计数」):
                       值由 autoRatioCells 监视器算好写回 head,**任何态都不给输入框** ——
                       否则用户手打一个数,下次数量一变又对不上。 -->
                  <span
                    v-else-if="c.autoPercent" class="q-auto-val" :class="{ empty: !head[c.key] }"
                    :title="tt('按不合格品数量 ÷ 总数量自动计算')"
                  >{{ head[c.key] || tt('自动计算') }}</span>
                  <el-input
                    v-else-if="editable"
                    v-model="head[c.key]" size="small" :maxlength="c.max || 200"
                    :class="['as-cell-input', { 'q-cell-bad': !!cellMaxProblem(c) }]"
                    v-title-text="cellMaxProblem(c) || String(head[c.key] ?? '')"
                    @input="emit('dirty')"
                    @change="onQtyCellChange(c)"
                  />
                  <AnnotatedText v-else class="q-ro" :text="head[c.key] || ''" :field-key="String(c.key || '')" />
                  <!-- 取值格里的关联单据链接(2026-12-03 图三「检验数据记录挂在不良说明那里」):
                       与部门意见行那条同款(⧉ 面板名 单号,点击跳转定位);号为空整条不渲染,打印不出现。 -->
                  <span
                    v-if="c.link && docLinkNo(c)" class="q-doclink no-print"
                    :title="tt('跳转到该单据')" @click.stop="gotoLink(c)"
                  >⧉ {{ tt(c.link.label || '关联单据') }} {{ docLinkNo(c) }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <template v-else>
        <!-- 网格行:一行多组 标签|值(品质单据表头区);cell.kind: input/date/select/ref/checks(单选,存选项值)/textarea(大填写区)
             行高与列宽按纸面原图实测值给定:labelW 落在固定列上、flex 取实测像素比例 → 各行竖线重合不错位 -->
        <div v-if="row.kind === 'pairs'" class="as-row q-pairs" :style="{ minHeight: (row.h || 40) + 'px' }">
          <div v-for="(c, ci) in row.cells" :key="(c.key || c.label) + ci" class="q-pair" :style="{ flex: c.flex || 1 }">
            <div v-if="c.label" class="q-label" :style="{ width: (c.labelW || row.labelW || config.labelW || 110) + 'px' }">{{ tt(c.label) }}</div>
            <div class="q-value" :class="{ 'q-col': c.kind === 'textarea' }"
              :title="c.key ? (cellMaxProblem(c) || String(head[c.key] ?? '') || undefined) : undefined">
              <div v-if="c.kind === 'checks'" class="q-checks" :class="{ spread: c.spread }">
                <span
                  v-for="o in c.options" :key="o" class="q-check" :class="{ on: head[c.key] === o }"
                  @click="setCheck(c.key, o)"
                >{{ head[c.key] === o ? '☑' : '□' }} {{ tt(o) }}</span>
              </div>
              <!-- 大填写区(可选末行右侧签名,如特采理由→申请人:原图签名在填写区最下一行) -->
              <template v-else-if="c.kind === 'textarea'">
                <el-input
                  v-if="editable" v-model="head[c.key]" type="textarea"
                  :rows="c.rows || 3" :maxlength="c.max || 2000"
                  class="as-fill-input as-fill-area q-print-src" resize="none" @input="emit('dirty')"
                />
                <!-- 打印文字层(2026-12-04):textarea 打印时 Chrome 会带出控件边框;
                     打印改为普通 span 按内容换行,纸面只有文字没有输入框 -->
                <span v-if="editable" class="q-print-text">{{ head[c.key] || '' }}</span>
                <!-- 只读/打印态:声明 fitLines 的格子按字数自动缩字号(最多 N 行,行高不变),
                     并加 line-clamp 兜底 —— 见 fitFontSize 注释 -->
                <AnnotatedText
                  v-else class="as-ro-text" :text="head[c.key] || ''" :field-key="String(c.key || '')"
                  :class="{ 'as-ro-fit': c.fitLines }"
                  :style="c.fitLines ? { fontSize: fitFontSize(c.key, c.fitLines) + 'px', '--fit-lines': c.fitLines } : null"
                />
                <div v-if="c.sign" class="q-signline end">
                  <span class="q-sign-label">{{ tt(c.sign) }}：</span>
                  <span class="q-sign-val">
                    <el-input
                      v-if="editable && !signKeyLocked(c)" v-model="head[c.signKey || '填写人']" size="small"
                      maxlength="50" class="as-cell-input q-sign-input" @input="emit('dirty')"
                    />
                    <span v-else>{{ head[c.signKey || '填写人'] || '' }}</span>
                  </span>
                  <span class="q-sign-date">
                    <template v-if="c.dateKey && editable">
                      <el-input class="as-cell-input q-date-in q-dy" size="small" :model-value="datePart(c.dateKey, 'y')" @update:model-value="v => setDatePart(c.dateKey, 'y', v)" />
                      {{ tt('年') }}
                      <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(c.dateKey, 'm')" @update:model-value="v => setDatePart(c.dateKey, 'm', v)" />
                      {{ tt('月') }}
                      <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(c.dateKey, 'd')" @update:model-value="v => setDatePart(c.dateKey, 'd', v)" />
                      {{ tt('日') }}
                    </template>
                    <template v-else-if="c.dateKey && head[c.dateKey]">{{ datePart(c.dateKey, 'y') }} {{ tt('年') }} {{ datePart(c.dateKey, 'm') }} {{ tt('月') }} {{ datePart(c.dateKey, 'd') }} {{ tt('日') }}</template>
                    <template v-else>　　　　　{{ tt('年') }}　　{{ tt('月') }}　　{{ tt('日') }}</template>
                  </span>
                </div>
              </template>
              <!-- 派生格(2026-12-03,不合格品处理单 制程/成品 的「不合格品比例」):
                   cell.calc 指明 分子/分母 的数据键,这里只**显示**实时算出来的值,不给输入框 ——
                   用户口径「不合格品比例自动计算」,手填的比例与数量对不上时没人能发现。
                   公式与后端保存时的重算同源(见 qcNgRatio.js / ButtonService.normalizeQcBhQtyRatio)。 -->
              <div
                v-else-if="c.calc" class="q-calc"
                :title="tt('按 不合格品数量 ÷ 生产量 自动计算')"
              >{{ calcCellText(c) }}</div>
              <template v-else-if="c.kind === 'workOrderLine'">
                <div v-if="editable" class="as-ref-ctl" :title="tt('选生产工单')" @click="woPickerOpen = true">
                  <span class="as-ref-text">{{ head[c.key] }}</span>
                  <span v-if="!head[c.key]" class="no-print">{{ tt('点击选择') }}</span>
                  <el-icon class="as-ref-ico no-print"><Search /></el-icon>
                </div>
                <AnnotatedText v-else class="q-ro" :text="String(head[c.key] ?? '')" :field-key="c.key" />
                <el-button v-if="editable && c.key === '工单行号' && head['工单号']"
                           class="no-print" text size="small" @click="setWorkOrder(null)">{{ tt('清空') }}</el-button>
              </template>
              <div v-else-if="editable && isRefKey(c.key)" class="as-ref-ctl" :title="tt('点击选择')" @click="openProdRef(c.key)">
                <span v-if="custCodeOf(c.key)" class="as-ref-code is-prefix">{{ custCodeOf(c.key) }}</span>
                <span class="as-ref-text">{{ head[c.key] || tt('点击选择') }}</span>
                <el-icon class="as-ref-ico"><Search /></el-icon>
              </div>
              <el-date-picker
                v-else-if="editable && c.kind === 'date'"
                v-model="head[c.key]" type="date" value-format="YYYY-MM-DD"
                size="small" class="as-date" :clearable="false" @change="emit('dirty')"
              />
              <el-select
                v-else-if="editable && c.kind === 'select'"
                v-model="head[c.key]" size="small" class="as-cell-input" :clearable="false" @change="emit('dirty')"
              >
                <el-option v-for="o in cellOptions(c)" :key="o.value" :label="o.label" :value="o.value" />
              </el-select>
              <!-- 自动百分比格(同上方 vcell 段内的那段,改版式时两处同步) -->
              <span
                v-else-if="c.autoPercent" class="q-auto-val" :class="{ empty: !head[c.key] }"
                :title="tt('按不合格品数量 ÷ 总数量自动计算')"
              >{{ head[c.key] || tt('自动计算') }}</span>
              <el-input
                v-else-if="editable"
                v-model="head[c.key]" size="small" :maxlength="c.max || 200"
                :class="['as-cell-input', { 'q-cell-bad': !!cellMaxProblem(c) }]"
                v-title-text="cellMaxProblem(c) || String(head[c.key] ?? '')"
                @input="emit('dirty')"
                @change="onQtyCellChange(c)"
              />
              <AnnotatedText v-else class="q-ro" :text="head[c.key] || ''" :field-key="String(c.key || '')" />
              <!-- 取值格里的关联单据链接(同上方那段) -->
              <span
                v-if="c.link && docLinkNo(c)" class="q-doclink no-print"
                :title="tt('跳转到该单据')" @click.stop="gotoLink(c)"
              >⧉ {{ tt(c.link.label || '关联单据') }} {{ docLinkNo(c) }}</span>
            </div>
          </div>
        </div>

        <!-- 章节行:标题 + 大填写区 / 勾选行 / 多子区 + 签名行(品质单据「一.问题描述」等) -->
        <div v-else-if="row.kind === 'section'" class="as-row q-section" :style="{ minHeight: (row.h || 120) + 'px' }">
          <div class="q-section-title">{{ tt(row.label) }}</div>
          <div class="q-section-body">
            <template v-if="row.subs">
              <div v-for="sub in row.subs" :key="sub.key" class="q-sub">
                <div class="q-sub-label">{{ tt(sub.label) }}<span v-if="sub.max" class="q-sub-max">（{{ sub.max }}{{ tt('字') }}）</span></div>
                <el-input
                  v-if="editable" v-model="head[sub.key]" type="textarea"
                  :rows="sub.rows || 2" :maxlength="sub.max || 1000"
                  class="as-fill-input as-fill-area" resize="none" @input="emit('dirty')"
                />
                <AnnotatedText v-else class="as-ro-text" :text="head[sub.key] || ''" :field-key="String(sub.key || '')" />
              </div>
            </template>
            <el-input
              v-else-if="editable && row.key && !row.checks" v-model="head[row.key]" type="textarea"
              :rows="row.rows || 3" :maxlength="row.max || 2000"
              class="as-fill-input as-fill-area" resize="none" @input="emit('dirty')"
            />
            <AnnotatedText v-else-if="row.key && !row.checks" class="as-ro-text" :text="head[row.key] || ''" :field-key="String(row.key || '')" />
            <!-- 勾选行(单选语义,存选项值)。
                 2026-12-02 用户口径(不合格品处理单 制程/成品)「提交审批之后只显示勾选的那一条」:
                   · 默认(!row.checksRoOnly)= 现状,全部选项都印出来(其它面板一字不动);
                   · row.checksRoOnly + 只读态(提交审批后)= **只渲染已勾选那一条**,未勾选的不印;
                     编辑态仍是全部选项可点(用户要能改勾选)。
                 配了 row.checksNote 的章节,勾选项后面还有一个可填写说明格(编辑态输入、只读态回显),
                 见下;该开关同样只在配了它的面板生效。 -->
            <div v-if="row.checks && !(row.checksRoOnly && !editable)" class="q-checks" :class="{ spread: row.spread }">
              <span
                v-for="o in row.checks" :key="o" class="q-check" :class="{ on: head[row.key] === o }"
                @click="setCheck(row.key, o)"
              >{{ head[row.key] === o ? '☑' : '□' }} {{ tt(o) }}</span>
            </div>
            <div v-else-if="row.checks && row.checksRoOnly" class="q-checks q-checks-ro">
              <span v-if="head[row.key]" class="q-check on">☑ {{ tt(String(head[row.key])) }}</span>
            </div>
            <el-input
              v-if="row.checksNote && editable" v-model="head[row.checksNote]" type="textarea"
              :rows="row.checksNoteRows || 2" :maxlength="row.checksNoteMax || 1000"
              class="as-fill-input as-fill-area q-checks-note" resize="none"
              :placeholder="tt('补充说明（选填）')" @input="emit('dirty')"
            />
            <AnnotatedText
              v-else-if="row.checksNote && head[row.checksNote]" class="as-ro-text q-checks-note-ro"
              :text="String(head[row.checksNote])" :field-key="String(row.checksNote)"
            />
            <!-- 自由意见格(2026-12-04,不合格品处理单 制程/成品 的「四．不合格品处理意见」):
                 row.freeNote = 数据键(列由迁移 migrate-qc-bh-free-opinion-20261204.sql 补在单头),
                 freeNoteLabel = 纸面印的标题。与上面的勾选项**无关** —— 勾不勾、勾哪一条都能写,
                 编辑态是文本域、只读态/打印印「标题 + 文字」(没填就只印标题,纸面留一条空线)。
                 打印撑高沿用 @media print 的 `field-sizing: content`(见文件尾部那条规则)。 -->
            <div v-if="row.freeNote" class="q-free-note">
              <span class="q-free-note-label">{{ tt(row.freeNoteLabel || '其他意见') }}：</span>
              <el-input
                v-if="editable" v-model="head[row.freeNote]" type="textarea"
                :rows="row.freeNoteRows || 2" :maxlength="row.freeNoteMax || 1000"
                class="as-fill-input as-fill-area q-free-note-input" resize="none"
                @input="emit('dirty')"
              />
              <AnnotatedText
                v-else class="as-ro-text q-free-note-ro"
                :text="String(head[row.freeNote] || '')" :field-key="String(row.freeNote)"
              />
            </div>
            <!-- 「可附图片」章节的附件位(2026-11-18 用户口径:提及可附图片的单据要在**这一处**
                 能上传附件,复用既有 FileAttachCell / /api/attachment,不另造组件)。
                 锚点 = panelCode + 单据编号 + row.attach(字段键;列由迁移
                 migrate-qc-docs-twolevel-20261118.sql 补在单头,data_type=附件)。
                 只读态也渲染(canEdit=false):保存后附件名仍可点开查看(与文书式附件同一口径)。 -->
            <FileAttachCell
              v-if="row.attach"
              class="as-attach-inline"
              :panel-code="panelCode"
              :doc-no="head['单据编号'] || ''"
              :field-key="row.attach"
              :model-value="head[row.attach] || ''"
              :can-edit="!!editable && !!head['单据编号']"
              @update:model-value="(v) => { head[row.attach] = v }"
            />
            <div v-if="row.sign" class="q-signline">
              <span class="q-sign-label">{{ tt(row.sign) }}：</span>
              <span class="q-sign-val">
                <el-input
                  v-if="editable && !signKeyLocked(row)" v-model="head[row.signKey || '填写人']" size="small"
                  maxlength="50" class="as-cell-input q-sign-input" @input="emit('dirty')"
                />
                <span v-else>{{ head[row.signKey || '填写人'] || '' }}</span>
              </span>
              <!-- 章节行签名日期:2026-11-17 补 dateKey 支持(紧急放行申请单「一．紧急放行原因」的
                   「责任人 / 日期」两格要求**系统自动生成**)。与 dept 行同一套渲染:
                   配了 dateKey 且可编辑 = 三格手填;配了 dateKey 但字段只读(yj_field.editable=0)
                   = 只显示值(自动生成的值不给改);没配 dateKey = 纸面空白「年 月 日」。 -->
              <span class="q-sign-date">
                <template v-if="row.dateKey && editable && !dateKeyLocked(row)">
                  {{ tt('日期') }}：<el-input class="as-cell-input q-date-in q-dy" size="small" :model-value="datePart(row.dateKey, 'y')" @update:model-value="v => setDatePart(row.dateKey, 'y', v)" />
                  {{ tt('年') }}
                  <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(row.dateKey, 'm')" @update:model-value="v => setDatePart(row.dateKey, 'm', v)" />
                  {{ tt('月') }}
                  <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(row.dateKey, 'd')" @update:model-value="v => setDatePart(row.dateKey, 'd', v)" />
                  {{ tt('日') }}
                </template>
                <template v-else-if="row.dateKey && head[row.dateKey]">
                  {{ tt('日期') }}：{{ datePart(row.dateKey, 'y') }} {{ tt('年') }} {{ datePart(row.dateKey, 'm') }} {{ tt('月') }} {{ datePart(row.dateKey, 'd') }} {{ tt('日') }}
                </template>
                <template v-else>{{ tt('日期') }}：　　　　　{{ tt('年') }}　　{{ tt('月') }}　　{{ tt('日') }}</template>
              </span>
            </div>
          </div>
        </div>

        <!-- 部门会签行:左部门名格 + 右意见区(子区可带 纸面勾选样式;同意/不同意由审批流留痕,勾选为装饰)
             deptSignBottom=签名行落在子区最下一行(原图如此);否则签名行在子区首行右侧
             sub.flex=子区高度比例(按原图实测分配,不给则按内容) -->
        <div v-else-if="row.kind === 'dept'" class="as-row q-dept" :style="{ minHeight: (row.h || 90) + 'px' }">
          <div class="q-dept-name" :style="{ width: (row.nameW || 130) + 'px' }">{{ tt(row.label) }}</div>
          <div class="q-dept-body">
            <div
              v-for="(sub, si) in row.subs" :key="sub.key" class="q-dept-sub"
              :class="{ first: si === 0, 'q-sub-h': !!sub.flex }" :style="sub.flex ? { flex: sub.flex } : {}"
            >
              <div class="q-dept-sub-head">
                <span v-if="sub.label" class="q-dept-sub-label">{{ tt(sub.label) }}</span>
                <span v-if="sub.checks" class="q-checks" :class="{ deco: !sub.checksKey }">
                  <!-- 部门会签勾选(2026-12-01 用户口径「这些内容都要可以勾选」):
                       sub.checksKey 有值 = **真控件**(单选语义,值落该独立结论列,不覆盖意见正文);
                       没配 checksKey 的历史面板保持纸面装饰(□ 静态、点击无效,同意/不同意由审批流留痕)。 -->
                  <span
                    v-for="o in sub.checks" :key="o" class="q-check"
                    :class="{ on: sub.checksKey && head[sub.checksKey] === o }"
                    @click="sub.checksKey && setCheck(sub.checksKey, o)"
                  >{{ sub.checksKey && head[sub.checksKey] === o ? '☑' : '□' }} {{ tt(o) }}</span>
                </span>
                <!-- 关联单据链接(2026-10-19 用户口径 task 5:「品质部意见生成特采要带检验数据记录单号的链接,
                     可以跳转」):config 的部门意见行可配 link={key,panel,label},号在库里有值就渲染成可点链接,
                     点它切到目标面板并定位(router.push + ?docNo=,与检验目录的 ↗ 同款);打印不出现。 -->
                <span v-if="row.link && docLinkNo(row)" class="q-doclink no-print"
                      :title="tt('跳转到该单据')" @click.stop="gotoLink(row)">
                  ⧉ {{ tt(row.link.label || '关联单据') }} {{ docLinkNo(row) }}
                </span>
                <!-- 部门会签签名/日期(2026-12-15 用户报障「试产申请单姓名、年月日填写不了」):
                     原先是纯印刷文本 ⇒ 所有未配 deptSignBottom 的面板(QC_SCP/QC_JJF/QC_BHC/QC_BHZ)
                     纸面写着「签名 / 年 月 日」却一个字符也打不进去。现按子区 signKey/dateKey
                     渲染可填控件(元数据 editable=0 仍只读回显);没配键的历史面板维持印刷文本。 -->
                <span v-if="!config.deptSignBottom" class="q-dept-sign">
                  <template v-if="deptSignKey(row, sub)">
                    {{ tt('签名') }}：
                    <el-input
                      v-if="editable && !deptSignLocked(row, sub)" v-model="head[deptSignKey(row, sub)]" size="small"
                      maxlength="50" class="as-cell-input q-sign-input q-sign-name" @input="emit('dirty')"
                    />
                    <span v-else class="q-sign-name">{{ head[deptSignKey(row, sub)] || '' }}</span>
                  </template>
                  <template v-else>{{ tt('签名') }}：　　　　</template>
                  <span class="q-sign-date">
                    <template v-if="deptDateKey(row, sub)">
                      <template v-if="editable && !deptDateLocked(row, sub)">
                        <el-input class="as-cell-input q-date-in q-dy" size="small" :model-value="datePart(deptDateKey(row, sub), 'y')" @update:model-value="v => setDatePart(deptDateKey(row, sub), 'y', v)" />
                        {{ tt('年') }}
                        <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(deptDateKey(row, sub), 'm')" @update:model-value="v => setDatePart(deptDateKey(row, sub), 'm', v)" />
                        {{ tt('月') }}
                        <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(deptDateKey(row, sub), 'd')" @update:model-value="v => setDatePart(deptDateKey(row, sub), 'd', v)" />
                        {{ tt('日') }}
                      </template>
                      <template v-else-if="head[deptDateKey(row, sub)]">{{ datePart(deptDateKey(row, sub), 'y') }} {{ tt('年') }} {{ datePart(deptDateKey(row, sub), 'm') }} {{ tt('月') }} {{ datePart(deptDateKey(row, sub), 'd') }} {{ tt('日') }}</template>
                      <template v-else>　　　　{{ tt('年') }}　　{{ tt('月') }}　　{{ tt('日') }}</template>
                    </template>
                    <template v-else>{{ tt('年') }}　　{{ tt('月') }}　　{{ tt('日') }}</template>
                  </span>
                </span>
              </div>
              <el-input
                v-if="editable" v-model="head[sub.key]" type="textarea"
                :rows="sub.rows || 2" :maxlength="sub.max || 500"
                class="as-fill-input as-fill-area" resize="none" @input="emit('dirty')"
              />
              <AnnotatedText v-else class="as-ro-text" :text="head[sub.key] || ''" :field-key="String(sub.key || '')" />
              <!-- 签名行落子区最下一行(原图);signKey/dateKey=签名与年月日可填写(编辑态输入、只读回显),
                   不给则维持纯印刷文本(其它面板现状) -->
              <div v-if="config.deptSignBottom" class="q-dept-signline">
                <template v-if="row.signKey">
                  {{ tt('签名') }}：
                  <el-input
                    v-if="editable && !signKeyLocked(row)" v-model="head[row.signKey]" size="small"
                    maxlength="50" class="as-cell-input q-sign-input q-sign-name" @input="emit('dirty')"
                  />
                  <span v-else class="q-sign-name">{{ head[row.signKey] || '' }}</span>
                </template>
                <template v-else>{{ tt('签名') }}：　　　　</template>
                <template v-if="row.dateKey">
                  <template v-if="editable">
                    <el-input class="as-cell-input q-date-in q-dy" size="small" :model-value="datePart(row.dateKey, 'y')" @update:model-value="v => setDatePart(row.dateKey, 'y', v)" />
                    {{ tt('年') }}
                    <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(row.dateKey, 'm')" @update:model-value="v => setDatePart(row.dateKey, 'm', v)" />
                    {{ tt('月') }}
                    <el-input class="as-cell-input q-date-in q-dm" size="small" :model-value="datePart(row.dateKey, 'd')" @update:model-value="v => setDatePart(row.dateKey, 'd', v)" />
                    {{ tt('日') }}
                  </template>
                  <template v-else-if="head[row.dateKey]">{{ datePart(row.dateKey, 'y') }} {{ tt('年') }} {{ datePart(row.dateKey, 'm') }} {{ tt('月') }} {{ datePart(row.dateKey, 'd') }} {{ tt('日') }}</template>
                  <template v-else>　　　　{{ tt('年') }}　　{{ tt('月') }}　　{{ tt('日') }}</template>
                </template>
                <template v-else>{{ tt('年') }}　　{{ tt('月') }}　　{{ tt('日') }}</template>
              </div>
            </div>
          </div>
        </div>

        <!-- 单字段行 / 多子区行 / 阶段框行(测试计划) -->
        <!-- minHeight 而非 height:行高按设计磅值给,但控件(文本域/下拉)不得被裁切 -->
        <div v-else-if="!row.subs && row.kind !== 'phases'" class="as-row" :style="{ minHeight: row.h + 'px' }">
          <div class="as-no">{{ row.num }}</div>
          <div class="as-name">{{ tt(row.label) }}</div>
          <!-- 有 row.second 的行横向切成两段(实施计划第 8 行:负责人值区 | 编制日期),设计里有竖线分隔 -->
          <div class="as-fill" :class="{ 'as-fill-split': !!row.second }">
            <!-- 2026-10-16 用户口径:「我只需要背景提示词就行了，不要固定的提示词，这个已经是固定显示在里面了」
                 —— row.hint 原先是**既当占位词、又渲染成这一行固定文字**(输入框/下拉里灰字 + 下面一行黑字,
                 同一句话在格子里出现两次)。现在只留占位词:输入/文本域用 :placeholder,下拉用它当未选中提示。 -->
            <div class="as-fill-main">
              <!-- 参照型字段（2026-11-06 用户报障「立项申请的客户下拉没做」）：
                   yj_field.ref_panel 有值时走参照控件（点击弹候选、带回数据），而不是纯文本框。
                   ⚠ 此前只有 rows[].cells[] 那条分支判了 isRefKey，**num 型单字段行漏了** ——
                   于是「客户名」明明配了 KHDA.mc 参照源，界面上仍是普通输入框。 -->
              <div
                v-if="editable && !signLocked(row) && row.kind === 'input' && isRefKey(row.key)"
                class="as-ref-ctl as-fill-ref"
                :title="tt('点击选择')"
                @click="openProdRef(row.key)"
              >
                <!-- 2026-11-20 用户报障修：立项申请「客户名」命中的就是这个「单字段行」分支
                     （rows=[{num,label,key,kind:'input'}]，不是 cells 也不是 grid）。
                     2026-11-19 的前缀只加在信息条 / vcell 两个分支 ⇒ 生产上代码写了、界面不显示。 -->
                <span v-if="custCodeOf(row.key)" class="as-ref-code is-prefix">{{ custCodeOf(row.key) }}</span>
                <span class="as-ref-text">{{ head[row.key] || tt('点击选择') }}</span>
                <el-icon class="as-ref-ico"><Search /></el-icon>
              </div>
              <el-input
                v-else-if="editable && !signLocked(row) && row.kind === 'input'"
                v-model="head[row.key]"
                type="text"
                :maxlength="row.max || 50"
                :style="{ height: (row.h - 14) + 'px' }"
                class="as-fill-input"
                :placeholder="row.hint ? tt(row.hint) : ''"
                @input="emit('dirty')"
              />
              <el-select
                v-else-if="editable && !signLocked(row) && row.kind === 'select'"
                v-model="head[row.key]"
                :style="{ height: (row.h - 14) + 'px' }"
                class="as-fill-input as-fill-select"
                :clearable="false"
                :placeholder="row.hint ? tt(row.hint) : tt('请选择')"
                @change="emit('dirty')"
              >
                <el-option v-for="o in (row.options || [])" :key="o.value" :label="tt(o.label)" :value="o.value" />
              </el-select>
              <el-input
                v-else-if="editable && !signLocked(row)"
                v-model="head[row.key]"
                type="textarea"
                :maxlength="row.max || 2000"
                class="as-fill-input as-fill-area"
                resize="none"
                :autosize="{ minRows: autoRowsOf(row), maxRows: panelCode === 'RD_APPROVAL' ? undefined : 40 }"
                :placeholder="row.hint ? tt(row.hint) : ''"
                @input="emit('dirty')"
              />
              <!-- 2026-11-20：只读态（已归档 / 无编辑权 / 锁定）同款显示「编码 客户名」。
                   只对 custCodeOf 命中的格子（RD_APPROVAL 客户名）走这个分支，其余字段原样渲染，
                   避免给所有只读单字段行套 flex 容器。 -->
              <span v-else-if="custCodeOf(row.key)" class="as-ro-ref">
                <span v-if="custCodeOf(row.key)" class="as-ref-code is-prefix">{{ custCodeOf(row.key) }}</span>
                <AnnotatedText class="as-ro-text" :text="head[row.key] || ''" :field-key="String(row.key || '')" />
              </span>
              <AnnotatedText v-else class="as-ro-text" :text="head[row.key] || ''" :field-key="String(row.key || '')" />
            </div>
            <!-- 同一行右侧的第二字段:实施计划第 8 行 = 负责人 + 编制日期
                 设计(B15..G15)是三格并排:负责人值区(D:E) | 「编制日期：」标签格(F) | 日期值区(G),
                 故这里是「标签格 + 值格」两格,与左侧值区之间靠 .as-fill-split 的竖线分隔 -->
            <div v-if="row.second" class="as-second">
              <span class="as-second-label">{{ tt(row.second.label) }}：</span>
              <span class="as-second-value">
                <el-date-picker
                  v-if="editable && !signLocked(row.second) && row.second.kind === 'date'"
                  v-model="head[row.second.key]"
                  type="date"
                  value-format="YYYY-MM-DD"
                  size="small"
                  class="as-date as-second-input"
                  :clearable="false"
                  @change="emit('dirty')"
                />
                <el-input
                  v-else-if="editable && !signLocked(row.second)"
                  v-model="head[row.second.key]"
                  size="small"
                  maxlength="50"
                  class="as-cell-input as-second-input"
                  @input="emit('dirty')"
                />
                <AnnotatedText v-else class="as-ro-text" :text="head[row.second.key] || ''" :field-key="String(row.second.key || '')" />
              </span>
            </div>
          </div>
        </div>

        <!-- 多子区行:如 测试方案(条件/方法/标准) -->
        <div v-else-if="row.subs" class="as-row" :style="{ minHeight: row.h + 'px' }">
          <div class="as-no">{{ row.num }}</div>
          <div class="as-name">{{ tt(row.label) }}</div>
          <div class="as-fill as-fill-multi">
            <div v-for="(sub, si) in row.subs" :key="sub.key" class="as-sub" :class="{ first: si === 0 }">
              <div class="as-sub-label">{{ tt(sub.label) }}：{{ sub.max }}{{ tt('字') }}</div>
              <el-input
                v-if="editable"
                v-model="head[sub.key]"
                type="textarea"
                :maxlength="sub.max"
                rows="2"
                class="as-fill-input as-fill-area"
                resize="none"
                @input="emit('dirty')"
              />
              <AnnotatedText v-else class="as-ro-text" :text="head[sub.key] || ''" :field-key="String(sub.key || '')" />
            </div>
          </div>
        </div>

        <!-- 阶段框行:10个阶段框,每框5行(计划内容/计划开始/计划完成/实际完成/责任人),完成按钮在五行最下边 -->
        <div v-else class="as-row as-row-phases" :style="{ minHeight: (row.h || 200) + 'px' }">
          <div class="as-no">{{ row.num }}</div>
          <div class="as-name">{{ tt(row.label) }}</div>
          <div class="as-fill">
            <template v-for="(ph, pi) in row.phases" :key="ph.key">
              <div
                v-if="phaseVisible(pi, ph.num)"
                class="as-phase"
                :class="{ 'as-phase-done': head[ph.key + '_实际完成'] }"
                :data-filled="hasPhaseContent(head, ph.num) ? '1' : '0'"
              >
                <div class="as-phase-head">
                  <span class="as-phase-title">{{ tt('阶段') }}{{ ph.num }}</span>
                  <span v-if="head[ph.key + '_实际完成']" class="as-phase-badge">{{ tt('已完成') }}</span>
                  <span class="as-phase-toggle" @click.stop="phaseHidden[pi] = true">{{ tt('隐藏') }}</span>
                </div>
                <!-- 五行:每行 label + input -->
                <div class="as-phase-grid">
                  <div class="as-phase-row">
                    <span class="as-phase-row-label">{{ tt('计划内容') }}</span>
                    <div class="as-phase-row-value">
                      <el-input
                        v-if="editable"
                        v-model="head[ph.key + '_计划内容']"
                        type="textarea"
                        :autosize="{ minRows: 1, maxRows: 3 }"
                        :maxlength="ph.max || 500"
                        class="as-fill-input as-fill-area"
                        resize="none"
                        @input="emit('dirty')"
                      />
                      <span v-else class="as-phase-text">{{ head[ph.key + '_计划内容'] || '' }}</span>
                    </div>
                  </div>
                  <div class="as-phase-row">
                    <span class="as-phase-row-label">{{ tt('计划开始') }}</span>
                    <div class="as-phase-row-value">
                      <el-date-picker
                        v-if="editable"
                        v-model="head[ph.key + '_计划开始']"
                        type="date"
                        value-format="YYYY-MM-DD"
                        format="YYYY-MM-DD"
                        size="small"
                        class="as-phase-input as-phase-date"
                        placeholder="YYYY-MM-DD"
                        @change="onPhaseStart(ph.key, $event)"
                      />
                      <span v-else class="as-phase-text">{{ head[ph.key + '_计划开始'] || '' }}</span>
                    </div>
                  </div>
                  <div class="as-phase-row">
                    <span class="as-phase-row-label">{{ tt('计划完成') }}</span>
                    <div class="as-phase-row-value">
                      <el-date-picker
                        v-if="editable"
                        v-model="head[ph.key + '_计划完成']"
                        type="date"
                        value-format="YYYY-MM-DD"
                        format="YYYY-MM-DD"
                        size="small"
                        class="as-phase-input as-phase-date"
                        placeholder="YYYY-MM-DD"
                        @change="onPhaseDone(ph.key, $event)"
                      />
                      <span v-else class="as-phase-text">{{ head[ph.key + '_计划完成'] || '' }}</span>
                    </div>
                  </div>
                  <div class="as-phase-row">
                    <span class="as-phase-row-label">{{ tt('实际完成') }}</span>
                    <div class="as-phase-row-value">
                      <span class="as-phase-text as-phase-actual" :class="{ done: head[ph.key + '_实际完成'] }">{{ head[ph.key + '_实际完成'] || '—' }}</span>
                    </div>
                  </div>
                  <div class="as-phase-row">
                    <span class="as-phase-row-label">{{ tt('责任人') }}</span>
                    <div class="as-phase-row-value">
                      <el-input v-if="editable" v-model="head[ph.key + '_责任人']" size="small" class="as-phase-input" maxlength="50" @input="emit('dirty')" />
                      <span v-else class="as-phase-text">{{ head[ph.key + '_责任人'] || '' }}</span>
                    </div>
                  </div>
                </div>
                <!-- 完成按钮:五行最下边;附「申请终止」(阶段处终止,二级审批;无在途/已落实终止时可用)
                     ⚠ 判据必须用 hasPhaseContent(5 字段任一非空)，不能只认「计划内容」（2026-11-17 用户报障
                     「有人反应说找不到终止按钮这些了」）。原写法 `head[ph.key + '_计划内容']` 要求**恰好这一格**
                     非空：生产实测 LXB-2026-11-0001 的阶段 2/3 填了「计划开始/计划完成」但「计划内容」留空
                     ⇒ 完成 + 申请终止 两颗按钮**整条消失**，而且界面上没有任何提示，用户只能报"按钮不见了"。
                     同文件第 634 行的 data-filled 早就在用 hasPhaseContent —— 两处口径本就该一致。 -->
                <div v-if="canStageComplete && hasPhaseContent(head, ph.num)" class="as-phase-footer">
                  <el-button v-if="!head[ph.key + '_实际完成']" type="success" size="small" :loading="stageLoading === ph.num" @click.stop="doStageComplete(ph.num)">
                    {{ tt('完成') }}
                  </el-button>
                  <el-button v-if="!term" type="danger" plain size="small" @click.stop="doTermRequest(ph.num)">
                    {{ tt('申请终止') }}
                  </el-button>
                </div>
              </div>
            </template>
            <div v-if="hiddenPhaseCount" class="as-phase-restore" @click.stop="phaseHidden = {}; showAllPhases = true">
              {{ tt('显示全部') }}（{{ row.phases.length }}）
            </div>
          </div>
        </div>
        </template>
      </template>

      <!-- ④ 底部签名:signKind='plain'=纸面简单行(编制/审核/批准);默认=蓝格签名区
           2026-10-04:同「蓝格签名区」口径 —— 字段元数据 readonly(editable=0)的签名格渲染成纯文本。
           特采单(QC_TC_IN)的编制/审核/批准三格由审批流自动落值,故三格全部只读。 -->
      <div v-if="config.signKind === 'plain'" class="q-signrow">
        <div v-for="c in config.signCells" :key="c.key" class="q-signitem" :style="{ flex: c.flex || 1 }">
          <span class="q-signitem-label">{{ tt(c.label) }}：</span>
          <el-input
            v-if="editable && !signLocked(c)" v-model="head[c.key]" size="small"
            maxlength="50" class="as-cell-input q-signitem-input" @input="emit('dirty')"
          />
          <span v-else class="q-signitem-val">{{ head[c.key] || '' }}</span>
        </div>
      </div>
      <div v-else class="as-sign-row">
        <!-- 2026-11-13 用户口径「申请立项时间可以往右边挪」——
             原来 `:style="{ flex: c.flex }"` 传的是**裸数字**（53 / 47），CSS 里 flex 简写的
             flex-grow 虽可无单位，但这里同时想要"按占比铺满整行"，裸值会被当作 flex-basis:0%
             之外的另一种解释，实测两个项只吃到 266+302=568（签名行宽 541 之外还有余量没用上）。
             改成显式 flex-grow + flex-basis:0 ⇒ 严格按 53:47 铺满签名行。 -->
        <div
          v-for="(c, ci) in config.signCells" :key="c.key" class="as-sign-pair"
          :style="{ flexGrow: c.flex || 1, flexShrink: 1, flexBasis: '0%' }"
        >
          <!-- 2026-11-13：标签格原先写死 `width: c.w px`（202 / 150）内联宽 —— 内联样式压过
               样式表的 min-width，于是压到 A4 宽（733px）时标签仍占 202px，值区只剩 85px，
               「系统管理员」被折成两行。改成 **basis + 上限**：宽时保持设计宽（202px），
               窄时按 flex 收缩（min-width:68px 兜底），把宽度让给值区。 -->
          <!-- 2026-11-13：标签格宽度改 `flex: 0 1 <设计宽>` 语义 ——
               宽时按设计宽（202/150）、窄时**先缩标签保住值区**（min-width:68px）。
               ⚠ 不能用 `max-width: 设计宽` + flexBasis：那样在窄排版里 basis 撑住不让，
                 标签仍吃满 202px，值区只剩 85px ⇒「系统管理员」折两行。 -->
          <div
            class="as-sign-cell" :class="{ 'white-shell': c.white }"
            :style="{ flexBasis: (c.w || 120) + 'px' }"
          >{{ tt(c.label) }}</div>
          <div class="as-sign-val">
            <el-input
              v-if="editable && c.type === 'text' && !signLocked(c)"
              v-model="head[c.key]"
              size="small"
              maxlength="50"
              class="as-cell-input"
              @input="emit('dirty')"
            />
            <el-date-picker
              v-else-if="editable && !signLocked(c)"
              v-model="head[c.key]"
              type="date"
              value-format="YYYY-MM-DD"
              size="small"
              class="as-date"
              :clearable="false"
              @change="emit('dirty')"
            />
            <template v-else>{{ head[c.key] || '' }}</template>
          </div>
        </div>
      </div>
    </div>
      <!-- 备注列(设计:立项申请表 F5「备注」标签 + F6:G15 合并填写区)
           2026-09-22 前这里是 deco 装饰虚线(只画不填),而 rd_approval.备注 列一直存在却没登记字段
           2026-10-16:本列同时承载**附件入口** —— 立项申请等文书式面板的附件字段(yj_field.data_type=附件)
           是元数据驱动的,但备注不是表头字段格,附件能力原先只接在 RecordSheetPanels,文书式面板整条链没接
           ⇒ 用户报「备注栏没有附件上传入口」。附件字段名从下发的 fields 里发现(attachFieldOf),不写死。
           2026-10-19:**没有备注列的文书**(如特采单)不再借用这一列 —— 附件改到标题下方横向一条
           (见上面 ②b 的 .as-attach-top),本列只留给真正配了 remark 的文书(立项申请表)。 -->
      <div v-if="config.remark" class="as-remark">
        <div v-if="config.remark" class="as-remark-label">{{ tt(config.remark.label) }}</div>
        <FileAttachCell
          v-if="remarkAttach"
          class="as-remark-attach"
          :panel-code="panelCode"
          :doc-no="head['单据编号'] || ''"
          :field-key="remarkAttach.key"
          :model-value="head[remarkAttach.key] || ''"
          :can-edit="attachCanEdit"
          hide-when-empty
          @update:model-value="(v) => { head[remarkAttach.key] = v }"
        />
        <el-input
          v-if="config.remark && editable"
          v-model="head[config.remark.key]"
          type="textarea"
          :maxlength="config.remark.max || 2000"
          class="as-remark-input"
          resize="none"
          @input="emit('dirty')"
        />
        <AnnotatedText
          v-else-if="config.remark" class="as-ro-text as-remark-ro"
          :text="head[config.remark.key] || ''" :field-key="String(config.remark.key || '')"
        />
      </div>
    </div>
    </template>
    <RefPickDialog v-model="prodRefVisible" :field="prodRefField" mode="header" :skip-audit-filter="prodRefSkipAudit" @confirm="onProdRefConfirm" />
    <QcProcInspWoPicker v-if="editable && panelCode === 'QC_SCY'" v-model="woPickerOpen"
                        mode="abnormal" @picked="setWorkOrder" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, nextTick, ref, watch } from 'vue'
import { ElMessage, ElButton, ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { Search } from '@element-plus/icons-vue'
import RefPickDialog from './RefPickDialog.vue'
import QcProcInspWoPicker from '@core/qc/QcProcInspWoPicker.vue'
import AnnotatedText from './AnnotatedText.vue'
import FileAttachCell from './FileAttachCell.vue'
import { attachFieldOf } from '@core/panel/attachField.js'
import request from '@core/request'
import { usePanelRuntime } from '@core/panel-runtime'
import { useRouter } from 'vue-router'
import { hasPhaseContent } from '@core/progress/stageProgress'
import { fixedSheetWidth, docnoLabel } from './docSheetConfigs'
import { ngRatioText, ngQtyIssue, ngQtyIssueText } from './qcNgRatio.js'
import { autoPercentCells, ratioPercentText } from './sheetAutoRatio'
import { fitZoom, resolveZoom } from './sheetZoom'
import { resolveCustomerCode } from './approvalCustomerCode'

const props = defineProps({
  head: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  editable: { type: Boolean, default: false },
  config: { type: Object, required: true },
  /** 面板编码(阶段完成按钮的 API 目标) */
  panelCode: { type: String, default: '' },
  /** 单据是否已审核(阶段完成按钮仅在审核后可用) */
  audited: { type: Boolean, default: false },
  /** 当前用户(终止审批按钮显隐:一级=立项人姓名匹配,二级=管理员) */
  user: { type: Object, default: () => ({}) },
  /**
   * 附件位是否可上传/删除。**不能直接取 editable** —— 附件闸门另有口径
   * (PanelxList.attachEditable:草稿可传,已审核的指定面板也允许补佐证材料,仅已作废禁止;
   *  2026-10-16 用户要立项申请能上传附件,而他那张单是已审核的 ⇒ 只跟 editable 走就会"还是没有入口")。
   */
  attachCanEdit: { type: Boolean, default: false },
  /**
   * 「改他人行」权限(2026-11-06 内部样品单):组织架构·角色里勾了 edit_others 才为 true。
   * 只影响**已保存行**的「申请人」格是否可编辑 + 是否允许改别人行的内容;
   * 真闸门在 ButtonService.applySampleIntRowRules(同一份 yj_role_panel.perms)。
   */
  canEditOthers: { type: Boolean, default: false },
  /**
   * 用户手动设定的纸面缩放（null = 适应宽度，见 sheetZoom.js）。
   * 只影响**屏幕**显示：截图导出路径会把内联 zoom 归 1，原生打印另算 --print-zoom。
   */
  userZoom: { type: Number, default: null },
})
const emit = defineEmits(['dirty', 'term-changed', 'progress-save', 'zoom-change'])

/**
 * 单行格悬停全文(2026-12-04)。为什么不用 `:title` 直接绑在 el-input 上：
 * ElInput 把 `title` 透传到原生 input 时实测会落成 `title=""`（Vue/EP 的 patch 行为），
 * 悬停看不到内容；这里在指令里直接写原生 input/textarea 的 `title`，mount/updated 都同步。
 */
const vTitleText = {
  mounted(el, binding) { setNativeTitle(el, binding.value) },
  updated(el, binding) { setNativeTitle(el, binding.value) },
}
function setNativeTitle(el, value) {
  const ctl = el && (el.matches?.('input, textarea') ? el : el.querySelector?.('input, textarea'))
  if (ctl) ctl.title = value == null ? '' : String(value)
}

/**
 * 备注栏旁的附件入口(元数据驱动):从下发的 fields 里发现 dataType='附件' 的字段。
 * 【为什么要在这里接】立项申请(RD_APPROVAL)的「备注」不是表头字段格,而是本组件 config.remark 的
 * 专用块 ⇒ 2026-10-16 之前附件能力只做在 RecordSheetPanels,文书式面板整条链没接,
 * 用户在立项申请里"备注栏没有附件上传入口"。附件在库里是 rd_approval.[附件1] + yj_field(dataType=附件),
 * 所以这里只要把字段发现出来挂 FileAttachCell,不写死键名。
 */
const remarkAttach = computed(() => attachFieldOf(props.fields))

/**
 * 表格式纸面（layout:'grid'）的附件行（2026-11-18）：配置显式声明 `attach: {label,key}` 才出。
 *
 * <p>为什么不复用上面的 {@link remarkAttach}（元数据发现）：那条链只服务**文书式**的备注列/
 * 顶部附件条；表格式纸面是另一套模板（信息条 + 表体 + 签名条同属一张表），附件必须是
 * **表里的一行**，否则打印出来会脱离纸面线框。</p>
 */
/* ── 手填客户（2026-11-18，Excel #10）─────────────────────────────────
   用户口径：「客户名称需要改为预选择和可直接手动输入……同时写进客户档案（KHDA），
     后续能选到，但是同时弹窗要求填写其客户编号和联系人，也可以选择不填编号和联系人，
     但是不填就不回填客户档案」。 */
const manualRefOpen = ref(false)
const manualRefBusy = ref(false)
const manualRefField = ref('')
const manualRefForm = reactive({ name: '', code: '', contact: '' })

function openManualRef(key) {
  manualRefField.value = String(key || '')
  manualRefForm.name = String(props.head?.[manualRefField.value] || '')
  manualRefForm.code = ''
  manualRefForm.contact = ''
  manualRefOpen.value = true
}

async function submitManualRef() {
  const key = manualRefField.value
  const name = String(manualRefForm.name || '').trim()
  if (!name) { ElMessage.warning(tt('请先填写客户名称')); return }
  const code = String(manualRefForm.code || '').trim()
  if (!code) {
    // 不填编号 ⇒ 只写在这张单上，不碰客户档案（用户明确口径）
    props.head[key] = name
    emit('dirty')
    manualRefOpen.value = false
    ElMessage.info(tt('未填客户编号：已填进本单，不进客户档案'))
    return
  }
  manualRefBusy.value = true
  try {
    const res = await request.post('/px/khdaUpsert', { name, code, contact: manualRefForm.contact })
    const state = String(res?.data?.result || '')
    props.head[key] = name
    emit('dirty')
    manualRefOpen.value = false
    if (state === 'created') ElMessage.success(tt('已写进客户档案，之后其他单据可直接选到'))
    else if (state === 'exists') ElMessage.warning(tt('客户档案里已有同名或同编号的客户，本次未新建'))
    else ElMessage.info(tt('已填进本单'))
  } catch (e) {
    ElMessage.error(tt('写客户档案失败：') + (e?.response?.data?.message || e?.message || ''))
  } finally {
    manualRefBusy.value = false
  }
}

const gridAttach = computed(() => {
  const a = props.config && props.config.attach
  if (!a || !a.key) return null
  return { label: String(a.label || '附件'), key: String(a.key) }
})

const engine = usePanelRuntime()
const stageLoading = ref(0)
const router = useRouter()

/* ── 关联单据链接(2026-10-19 用户口径 task 5)──
   config 的「部门意见」行可带 link={key,panel,label}:key = 存号的头字段(如 检验数据记录单号),
   panel = 目标面板编码(如 QC_INSP_REC)。号有值才渲染链接(空的就干脆不出现,别占纸面);
   跳转口径与检验目录的「↗ 跳转到该检验单」一致 —— /panelx/list/{面板}?docNo={单号} 定位。 */
function docLinkNo(row) {
  const key = row && row.link ? row.link.key : ''
  if (!key) return ''
  const v = props.head ? props.head[key] : ''
  return v === undefined || v === null ? '' : String(v).trim()
}
function gotoLink(row) {
  const no = docLinkNo(row)
  if (!no || !row.link || !row.link.panel) return
  router.push({ path: `/panelx/list/${row.link.panel}`, query: { docNo: no } })
}

/* ── 自动百分比格(2026-12-03 用户口径 图一「按百分比自动计数」)──
   纸面「不合格品比例」= 不合格品数量 ÷ 总数量,由录入的数量算,不让人手打:
     · 只在 editable(草稿/修改中)写回 —— 只读/已审核的单据**绝不改写历史数据**;
     · 算不出(总数量空 / 0)时保留原值,不写 '0%'(口径见 sheetAutoRatio.ratioPercentText);
     · 格式化与后端生单文字逐字一致(1 位小数、去多余 0、带 %),否则"打开草稿就被改成另一个值"。
   监视器的依赖是源字段的值,而不是 autoPercent 格自己的值 ⇒ 写回不会自激。 */
const autoRatioCells = computed(() => autoPercentCells(props.config))
watch(
  () => autoRatioCells.value.map((c) => [
    String(props.head?.[c.autoPercent.num] ?? ''),
    String(props.head?.[c.autoPercent.den] ?? ''),
  ]),
  () => {
    if (!props.editable) return
    for (const c of autoRatioCells.value) {
      const v = ratioPercentText(props.head?.[c.autoPercent.num], props.head?.[c.autoPercent.den])
      if (!v) continue
      if (String(props.head?.[c.key] ?? '') !== v) props.head[c.key] = v
    }
  },
  { immediate: true },
)

/**
 * 定死纸宽(2026-10-16 用户口径:「定死纸宽 1242」):纸宽表在 docSheetConfigs.FIXED_SHEET_W
 *   (可单测),这里只负责套到纸面根节点上。
 * 【为什么要一起写 flex:none】外层 PanelxList 的 `.approval-layout :deep(.approval-sheet){flex:1;
 *   min-width:0}` 把纸面变成了弹性撑满(flex-basis 归 0、由 flex-grow 分配剩余空间)——
 *   只写 width 完全不起作用(实测 1600 窗口 1172~1202px,随窗口变)。内联 `flex:none` 才能压过它。
 * ⚠ 打印/导出不受影响:@media print 的 `body.approval-printing .approval-sheet{width:100%!important}`
 *   带 !important,仍压过这里的内联样式。
 * 其余文书式面板宽度为 0 ⇒ 不套内联样式,保持原有的自适应行为。
 */
/**
 * 窄窗口自适应缩放(2026-11-11 用户口径)。
 *
 * <p>用户原话:「项目实施计划，填写不会换行，表格宽度会限制重叠在一起」;追问后确认 =
 * <b>窗口窄时要横向滚动、内容被挤</b>。</p>
 *
 * <p>【改动前】纸宽由 {@link fixedSheetWidth} 定死(1242/1188/1220/1365),
 * 外层 `.sheet-scroll{overflow-x:auto}` 兜住 ⇒ 1280 窗口下容器约 1100px、纸 1242px,
 * <b>必须左右拖</b>才能看全(实测 clientW 1102 / scrollW 1242)。</p>
 *
 * <p>【口径】装不下就整体缩放:<code>zoom = 容器内宽 ÷ 纸宽</code>,
 * 上限 1(宽屏**不放大**,保持设计字号) / 下限 {@link MIN_FIT_ZOOM}(再小就没法读了);
 * 缩到下限仍装不下时才由 `.sheet-scroll` 横向滚动兜底 —— 两条路互补,不是二选一。</p>
 *
 * <p>⚠ 只对**定死纸宽**的面板生效:自适应宽的纸(width:940 + max-width:100%)本来就不会溢出,
 * 对它套 zoom 只会把字变小。</p>
 * <p>⚠ 打印不受影响:`@media print` 的 `body.approval-printing .approval-sheet{width:100%!important}`
 * 带 !important,压得过这里写进 style 的 zoom;而且打印前会另算 `--print-zoom`。</p>
 */
const sheetRef = ref(null)
/** 纸面可用宽(容器内宽 - 两侧留白),0 = 还没量到 */
const availWidth = ref(0)
let fitObserver = null
onMounted(() => {
  const el = sheetRef.value
  const host = el && el.parentElement
  if (!host || typeof ResizeObserver === 'undefined') return
  const measure = () => {
    // 用**父容器**的 clientWidth:纸面自己会被 zoom 影响,拿它量会自激(越缩越窄)
    const w = host.clientWidth || 0
    if (w > 0) availWidth.value = w
  }
  measure()
  fitObserver = new ResizeObserver(measure)
  fitObserver.observe(host)
})
onBeforeUnmount(() => {
  if (fitObserver) { fitObserver.disconnect(); fitObserver = null }
})
const sheetZoom = computed(() => {
  const paperW = fixedSheetWidth(props.panelCode)
  if (!paperW) return 1                 // 自适应宽的纸不缩放
  // 适应宽度:可用宽 ÷ 纸宽(封顶 1、封底 0.6,两侧各留 8px 给滚动条/边框)
  const fit = fitZoom(availWidth.value, paperW)
  // 用户手动缩放优先(2026-11-24 用户口径:可放大到 150%),否则按自适应
  return resolveZoom(props.userZoom, fit)
})

/** 把生效缩放报给外层:缩放条要显示当前百分比,并「从当前值起踏步」 */
watch(sheetZoom, (v) => emit('zoom-change', v), { immediate: true })

const sheetStyle = computed(() => {
  const w = fixedSheetWidth(props.panelCode)
  // 表格式纸面（样品申请单）：@media print 用 `width: var(--sg-print-w)` 定死纸宽 —— 两张纸宽度不同
  // （1188 / 1220），不能像 QC 那样在 CSS 里写死像素。
  const printVar = isGrid.value ? { '--sg-print-w': gridW.value + 'px' } : {}
  // 窄窗缩放:见 sheetZoom 注释。zoom 与 width 一起写在纸面根节点上,
  // 打印时被 @media print 的 width:100%!important 覆盖(它压得过内联样式)。
  const zoomVar = sheetZoom.value !== 1 ? { zoom: String(sheetZoom.value) } : {}
  return w
    ? { width: w + 'px', maxWidth: 'none', flex: 'none', ...printVar, ...zoomVar }
    : (isGrid.value ? { ...printVar, ...zoomVar } : null)
})

/** 阶段完成按钮可用:非编辑态 + 已审核 */
const canStageComplete = computed(() => !props.editable && props.audited && props.panelCode === 'RD_PLAN')

/* ═══════════════════════════════════════════════════════════════════
   表格式纸面(2026-11-06 样品申请单 layout:'grid')
   设计依据:《新系统-样品流程和相关表格式.xlsx》;列宽/行高口径见 docSheetConfigs 里两张 cfg 的注释。
   与蓝底文书式的差别:这里没有序号列/蓝格标签 —— 标签就是表头行、值就是单元格,与设计原表同构。
   行源两种:
     · config.grid.rows === 'detail' ⇒ 行来自 head.detail.items(一单多样品,可增删行);
     · 其余 ⇒ 只有一行,直接绑表头字段(一条申请单 = 一个样品)。
   ⚠ 写值一律 v-model + emit('dirty'),与 DocSheet 其余 37 处同款(本组件没有 getter/setter 层)。
   ═══════════════════════════════════════════════════════════════════ */
const isGrid = computed(() => props.config?.layout === 'grid')
const gridCfg = computed(() => props.config?.grid || {})
const gridInfo = computed(() => props.config?.info || [])
/**
 * 样品状态 → 底色档位（2026-11-17 用户口径，Excel #4）。
 *
 * <p>用户原话：「状态下拉描述：样品状态选择后对样品状态的底色填充要求：
 *   一待确认（填充红色）/ 二已确认（黄色）/ 三已安排（黄色）/ 四已完成（绿色）」。</p>
 *
 * <p>三档而不是四档：已确认与已安排**同为黄色**（用户就是这么给的）；
 * 未知/空值落到 none（灰），不猜颜色。</p>
 */
function stateTone(v) {
  const t = String(v ?? '').trim()
  if (t === '待确认') return 'red'
  if (t === '已确认' || t === '已安排') return 'yellow'
  if (t === '已完成') return 'green'
  return 'none'
}

const gridCols = computed(() => gridCfg.value.cols || [])
const gridW = computed(() => gridCols.value.reduce((s, c) => s + (c.w || 0), 0))
const gridInfoH = computed(() => gridCfg.value.infoH || 48)
const gridSignH = computed(() => gridCfg.value.signH || 52)
const gridHeadH = computed(() => gridCfg.value.headH || 44)
const gridRowH = computed(() => gridCfg.value.rowH || 150)
/** 文本域行数:按行高折算(每行 ≈ 21px),至少 2 行 */
const gridTextRows = computed(() => Math.max(2, Math.floor((gridRowH.value - 18) / 21)))
const gridSign = computed(() => props.config?.signCells || [])
const gridAddable = computed(() => gridCfg.value.rows === 'detail' && gridCfg.value.addable !== false)
const gridAddLabel = computed(() => gridCfg.value.addLabel || '新增样品')
/** 子表行可删：可编辑 + detail 行源 + 至少留一行（一张单至少一个样品） */
const rowDeletable = computed(() => props.editable && gridCfg.value.rows === 'detail' && gridRows.value.length > 1)
/**
 * 表体行。detail 模式返回 detail.items(父组件传的是整行 cur,cur.detail.items 恒存在;
 * 保存走 currentFormData → detail_key='items',后端 upsertLineRows 已支持增/改/软删,无需改保存链路)。
 * 表头模式返回 [head] 单行 —— 用数组包一层,模板里两模式同一套写法。
 */
const gridRows = computed(() => {
  if (gridCfg.value.rows === 'detail') {
    const d = props.head?.detail
    if (!d) return []
    if (!Array.isArray(d.items)) d.items = []
    return d.items
  }
  return [props.head]
})
/* ── 纸面表格分页(2026-11-06 内部样品单「多了就切页,20 行就切」)──
   config.grid.pageSize 有值才分页;分页只影响**渲染**,行数据仍是 head.detail.items 全量,
   保存走 currentFormData(整表),所以不会因为翻页丢行。 */
const gridPageSize = computed(() => Number(gridCfg.value.pageSize || 0))
const gridPage = ref(1)
const gridPageCount = computed(() => (gridPageSize.value > 0
  ? Math.max(1, Math.ceil(gridRows.value.length / gridPageSize.value)) : 1))
const gridPaged = computed(() => gridPageSize.value > 0)
const gridRowsPage = computed(() => {
  if (!gridPaged.value) return gridRows.value.map((row, idx) => ({ row, idx }))
  const start = (gridPage.value - 1) * gridPageSize.value
  return gridRows.value.slice(start, start + gridPageSize.value).map((row, i) => ({ row, idx: start + i }))
})
watch(gridRows, () => { if (gridPage.value > gridPageCount.value) gridPage.value = gridPageCount.value })
/** 申请人格:已保存的行(有 id)默认锁定,除非有「改他人行」权限 */
function cellLocked(row, c) {
  return String(c?.key || '') === '申请人' && !!row?.id && props.canEditOthers !== true
}
/**
 * 进度描述这一格能不能编辑(2026-11-11 用户口径)。
 *
 * <p>原话:「这个字段<b>不受归档约束</b>，但是也是<b>只能谁提交的谁来修改</b>」;
 * 追问「归档后连 edit_others 也不能改？」→ 答「<b>只锁申请人</b>」。</p>
 *
 * <p>判据 = **当前登录人就是这一行的申请人**（内部单看行上的「申请人」，外部单看头表创建人归属）。
 * ⚠ 刻意**不看 props.editable**:editable 表示"整张纸能否编辑"（归档后为假），
 *   而本字段归档后仍要能改;也**不看 canEditOthers**:用户明确说"只锁申请人"，
 *   文档管理员(edit_others)对进度描述同样没有写权 —— 服务端 /px/sampleProgress 同口径硬校验。</p>
 */
function progressEditable(row) {
  if (!props.user?.realName && !props.user?.userName) return false
  // 新行(还没保存,没有 id):谁在填就是谁的，给编辑权（保存后由服务端把申请人落成当前用户）
  if (!row?.id) return true
  const owner = String(row?.['申请人'] ?? '').trim()
  if (!owner) return true
  const ownerName = owner.includes('/') ? owner.slice(0, owner.indexOf('/')).trim() : owner
  const me = String(props.user?.realName ?? '').trim()
  return !!me && ownerName === me
}
/**
 * 子表模式下一张新单必须至少有 1 行可填（用户口径「单个样品单下面可以添加多个样品」）：
 * 进入编辑态且明细为空时自动补一行空行，不让用户先点「＋」才能开始填。
 * 不 emit('dirty')：空行只是编辑便利，用户没填内容不算改动。
 */
watch(
  () => [props.editable, props.head?.['单据编号'], gridRows.value.length],
  () => {
    if (!props.editable || gridCfg.value.rows !== 'detail') return
    const d = props.head?.detail
    if (!d) return
    if (!Array.isArray(d.items)) d.items = []
    if (d.items.length === 0) {
      const me = String(props.user?.realName || '').trim()
      d.items.push(me ? { 申请人: me } : {})
    }
  },
  { immediate: true },
)

/** 新增明细行:空对象即可(列键由 yj_field 的 place='detail' 决定,后端按列名落库) */
function addGridRow() {
  if (!props.editable || !gridAddable.value) return
  const d = props.head?.detail || (props.head.detail = {})
  if (!Array.isArray(d.items)) d.items = []
  // 「谁填写的申请人就是谁」:新增行当场带当前登录人(未保存前仍可改,保存后由后端锁定)
  const me = String(props.user?.realName || '').trim()
  d.items.push(me ? { 申请人: me } : {})
  // 跳到新行所在页,不让用户以为"没加上"
  if (gridPageSize.value > 0) gridPage.value = Math.ceil(d.items.length / gridPageSize.value)
  emit('dirty')
}
/** 删除明细行(仅 detail 模式;留最后一行时不允许删空 —— 一张单至少一个样品) */
/**
 * 删除一行样品（2026-11-18 用户口径，Excel #11）：
 *   「样品-内部开发 / 样品-开发外部 两个面板的删除行要二次确认」。
 *
 * <p>为什么做成**配置开关**而不是所有面板一刀切：其它单据（数据记录表/工艺清单）的行删除
 * 是高频编辑动作，逐个弹窗会打断录入；这两个样品单一行 = 一个样品、删掉要重填，才值得拦一下。
 * 开关名 `confirmDeleteRow`，只在 sampleExtSheetCfg / sampleIntSheetCfg 打开。</p>
 *
 * <p>取消（点"取消"或按 ESC）时不删、也不报错 —— ElMessageBox 的 reject 用 catch 吞掉即可。</p>
 */
async function removeGridRow(idx) {
  if (!props.editable || !gridAddable.value) return
  const items = props.head?.detail?.items
  if (!Array.isArray(items) || items.length <= 1) return
  if (props.config && props.config.confirmDeleteRow) {
    try {
      await ElMessageBox.confirm(
        tt('确定删除这一行吗？删除后需要重新填写。'),
        tt('删除确认'),
        { type: 'warning', confirmButtonText: tt('删除'), cancelButtonText: tt('取消') },
      )
    } catch (e) {
      return // 用户取消
    }
  }
  items.splice(idx, 1)
  emit('dirty')
}

/**
 * 右上角编号格的**标识文案**(2026-10-28 用户口径「立项申请的右上角的文件编号名字改为项目编号」)。
 * 只换显示名:数据键仍是「文档编号」(ADR-0001),老单据零迁移、下游参照链路不动。
 * 判定表在 docSheetConfigs.docnoLabel(可单测);未登记的面板回空串 ⇒ 仍显示「文档编号：」。
 * 已带冒号,模板里直接 `tt(docnoLabelText)` 取译名。
 */
/** 纸面右上角固定文件编号（config.docnoStatic）；空 = 仍走原来的「项目编号/文档编号」参照格 */
const docnoStatic = computed(() => String(props.config?.docnoStatic || ''))
const docnoLabelText = computed(() => {
  const lb = docnoLabel(props.panelCode)
  return lb ? lb + '：' : '文档编号：'
})

/** vcell 连续的 pairs 行合成一段(渲染成左侧一格真正的合并竖列):
 *  原图(扫描实测):申请单位 申/请/单/位 四字紧排成一组,组中心 207 ≈ 整段中心 208,
 *  即字组在整条合并格里垂直居中,而非逐行居中;行间横线只画到列右沿(列内无线)。 */
const rowGroups = computed(() => {
  const out = []
  for (const row of props.config?.rows || []) {
    if (row.kind === 'pairs' && row.vcell !== undefined) {
      let g = out[out.length - 1]
      if (!g?.run) { g = { run: true, rows: [], chars: '' }; out.push(g) }
      g.rows.push(row)
      if (row.vcell) g.chars += row.vcell
    } else out.push({ row })
  }
  return out
})

/** 签名日期:纸面是 年_月_日 三段空,单字段存 'YYYY-MM-DD'。允许部分填写(如只填年 → '2026-');
 *  全空存 ''。datePart 取段,setDatePart 只改本段、只留数字(年 4 位/月日 2 位)。 */
const datePart = (key, p) => {
  const s = String(props.head?.[key] ?? '').split('-')
  return (p === 'y' ? s[0] : p === 'm' ? s[1] : s[2]) || ''
}
const setDatePart = (key, p, v) => {
  const parts = [datePart(key, 'y'), datePart(key, 'm'), datePart(key, 'd')]
  parts[p === 'y' ? 0 : p === 'm' ? 1 : 2] = String(v ?? '').replace(/\D/g, '').slice(0, p === 'y' ? 4 : 2)
  props.head[key] = parts.every(x => !x) ? '' : parts.join('-')
  emit('dirty')
}

/**
 * 「最多 N 行」自适应字号(2026-10-28 用户口径)。
 *
 * 适用:单元格声明了 `fitLines`(目前只有特采单「不良说明」= 2)。
 *
 * 为什么要自动缩字号:用户明确要求「**不要加高行高**,只需要可以多行文本,最多就用到两行」。
 * 行高 63px 固定 ⇒ 本格只能放两行;而不良说明常见 50~100 字。
 * 既要行高不变、又要内容不被吃掉,只能按字数缩字号。
 *
 * 【换算基准】用真实浏览器实测标定(2026-10-28,print 媒体,545px 可用宽):
 *   汉字实际渲染宽度 ≈ **0.78 × 字号**(14px 字宽实测 10.925px),不是 1:1 ——
 *   按 1:1 估会严重低估容量、字号掉得过早。
 *   各档两行容量(汉字):14px→98 / 13→106 / 12→116 / 11→126 / 10→138 / 9→154 / 8→174
 * 半角字符按 0.55 个汉字宽折算。
 *
 * 兜底:CSS 再挂 `-webkit-line-clamp`(见 .as-ro-fit),保证**永远不超过 N 行**。
 *
 * @param {string|number} key  数据键(字段 label)
 * @param {number} fitLines    允许的最大行数
 * @returns {number} 字号(px)
 */
const FIT_FONT_SIZES = [14, 13, 12, 11, 10, 9, 8]
const FIT_AVAIL_W = 545         // 打印态该格可用宽实测值
const FIT_CHAR_RATIO = 0.78     // 汉字宽 ÷ 字号(实测标定)
function fitFontSize(key, fitLines) {
  const text = String(props.head?.[key] ?? '')
  const maxLines = Number(fitLines) || 0
  if (!text || maxLines <= 0) return FIT_FONT_SIZES[0]
  const units = [...text].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 1 : 0.55), 0)
  for (const fs of FIT_FONT_SIZES) {
    const perLine = Math.floor(FIT_AVAIL_W / (fs * FIT_CHAR_RATIO))
    if (Math.ceil(units / perLine) <= maxLines) return fs
  }
  return FIT_FONT_SIZES[FIT_FONT_SIZES.length - 1]
}

/** 阶段计划开始:归一空值(清空时 el-date-picker 给 null),别把 null 存进库 */
function onPhaseStart(phaseKey, v) {
  props.head[phaseKey + '_计划开始'] = v || ''
  emit('dirty')
}

/** 阶段计划完成:归一后落值。
 *
 *  <p>2026-11-23 用户口径：「项目实施计划自动生成下一个阶段计划的开始时间这个功能去掉，时间自己来选就行」
 *  —— 原先这里会把下一阶段「计划开始」自动接成次日（已按用户口径整体删除，函数与单测一并移除），
 *  于是用户没选过的日期被系统写死，改起来还得逐格清。现在**只落本格**，不再推算任何其它格。</p>
 */
function onPhaseDone(phaseKey, v) {
  props.head[phaseKey + '_计划完成'] = v || ''
  emit('dirty')
}
async function doStageComplete(stageNum) {
  stageLoading.value = stageNum
  try {
    const no = props.head['单据编号'] || props.head['编号'] || ''
    const res = await engine.callButton({
      panelCode: props.panelCode,
      buttonName: '阶段完成',
      formData: { 编号: no, 阶段序号: String(stageNum) },
      buttonParam: {},
    })
    if (res?.['实际完成']) {
      props.head[`阶段${stageNum}_实际完成`] = res['实际完成']
      ElMessage.success(`阶段${stageNum} 已完成 (${res['实际完成']})`)
    }
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || `阶段${stageNum} 完成失败`)
  } finally {
    stageLoading.value = 0
  }
}

// ── 申请终止(阶段处)二级审批:立项人 → 管理员 → 落实终止(2026-09-11) ──
// 状态源 GET /px/planTerm(yj_plan_term 一单一行);动作走 callButton;动作后刷新状态并通知父级重载单据状态。
const term = ref(null)
const docNoOf = () => props.head['单据编号'] || props.head['编号'] || ''
async function loadTerm() {
  if (props.panelCode !== 'RD_PLAN') { term.value = null; return }
  const no = docNoOf()
  if (!no) { term.value = null; return }
  try {
    const res = await request.get('/px/planTerm', { params: { code: no } })
    term.value = res?.data || null
  } catch { term.value = null }
}
watch(() => [props.panelCode, docNoOf()], () => loadTerm(), { immediate: true })

/** 一级审批权:当前用户姓名 = 立项人(严格口径,姓名匹配;管理员不代审);二级:管理员 */
const canApproveTerm = computed(() => {
  if (!term.value) return false
  if (term.value.state === 'P1') return !!props.user?.realName && props.user.realName === term.value.initiator
  if (term.value.state === 'P2') return !!props.user?.isAdmin
  return false
})
/** 撤回权:发起人本人或管理员(仅 P1/P2) */
const canWithdrawTerm = computed(() => {
  if (!term.value || term.value.state === 'T') return false
  return props.user?.isAdmin || (props.user?.userName && props.user.userName === term.value.req_by)
})

async function doTermRequest(stageNum) {
  let reason = ''
  try {
    const { value } = await ElMessageBox.prompt(
      `${tt('申请终止')}：${tt('终止于阶段')} ${stageNum}。${tt('终止原因（选填）')}：`,
      tt('申请终止'), { confirmButtonText: tt('确定'), cancelButtonText: tt('取消'), inputPlaceholder: tt('终止原因（选填）') })
    reason = value || ''
  } catch { return /* 取消 */ }
  try {
    const res = await engine.callButton({ panelCode: props.panelCode, buttonName: '申请终止',
      formData: { 编号: docNoOf(), 阶段序号: String(stageNum), 终止原因: reason }, buttonParam: {} })
    ElMessage.success(`${tt('已提交终止申请')}（${tt('阶段')} ${res?.['阶段'] || stageNum}）→ ${tt('待立项人审批')}`)
    await loadTerm()
    emit('term-changed')
  } catch (e) {
    ElMessage.error(engine.errMsg(e) || tt('提交终止申请失败'))
  }
}

async function doTermAction(buttonName) {
  if (buttonName === '终止审批驳回' || (buttonName === '终止审批通过' && term.value?.state === 'P2')) {
    try {
      const { value } = await ElMessageBox.prompt(
        buttonName === '终止审批通过' ? `${tt('审批意见（选填）')}：` : `${tt('驳回须填写意见')}：`,
        tt(buttonName), { confirmButtonText: tt('确定'), cancelButtonText: tt('取消'),
          inputValidator: buttonName === '终止审批通过' ? undefined : (v) => (v && v.trim() ? true : tt('意见必填')) })
      var opinion = value || ''
    } catch { return /* 取消 */ }
    try {
      await engine.callButton({ panelCode: props.panelCode, buttonName,
        formData: { 编号: docNoOf(), 审批意见: opinion }, buttonParam: {} })
    } catch (e) { ElMessage.error(engine.errMsg(e) || tt('操作失败')); return }
  } else {
    try {
      await engine.callButton({ panelCode: props.panelCode, buttonName, formData: { 编号: docNoOf() }, buttonParam: {} })
    } catch (e) { ElMessage.error(engine.errMsg(e) || tt('操作失败')); return }
  }
  ElMessage.success(tt('操作成功'))
  await loadTerm()
  emit('term-changed')
}

// 阶段框显示状态(本地视图;导出/打印按当前实际显示渲染)
const phaseHidden = reactive({})
/**
 * 「显示全部」临时开关（2026-11-17 用户报障：「阶段隐藏后保存，审核人打开还是可以看到多个阶段」）。
 *
 * 根因：`phaseHidden` 只是组件内的 reactive，**从不落库**，审核人/重新打开时自然回到"全显示"。
 *
 * 改法不引入新库字段，改为**按数据推导**：
 *   · 可编辑态（填单/草稿）→ 10 个阶段框全显示（否则没法填空白阶段）；
 *   · 只读态（已审核/已归档，审批人看到的就是这一态）→ **只显示填过内容的阶段**，
 *     与纸面 hasPhaseContent 同口径（计划内容/计划开始/计划完成/责任人/实际完成 任一非空）。
 *   这样"隐藏未使用阶段"这件事变成数据事实，谁打开都一致，保存/刷新不会丢。
 *   仍保留手动「隐藏」按钮（本地临时收起）与「显示全部」复原。
 */
const showAllPhases = ref(false)
/** 某阶段框是否显示：手动隐藏 > 显示全部 > 只读态按是否有内容 > 可编辑态全显示 */
function phaseVisible(pi, num) {
  if (phaseHidden[pi]) return false
  if (showAllPhases.value) return true
  if (props.editable) return true
  return hasPhaseContent(props.head || {}, num)
}
/** 当前被收起的阶段数（用于底部「显示全部（n）」提示） */
const hiddenPhaseCount = computed(() => {
  const rows = (props.config?.rows || []).filter((r) => r && r.kind === 'phases')
  if (!rows.length) return 0
  const phases = rows[0].phases || []
  return phases.filter((ph, pi) => !phaseVisible(pi, ph.num)).length
})

const fieldMap = computed(() => new Map(props.fields.map((f) => [f.dataName || f.code, f])))
/** 字段级只读(元数据 editable=0 → readonly):文书锁定字段(申请立项人/负责人)按纯文本显示,不可改 */
function signLocked(c) {
  return !!(fieldMap.value.get(c.key) || {}).readonly
}

/**
 * 文本域最小行数 = 设计行高换算(2026-10-25 用户口径「固定宽度然后可以自动换行」)。
 *
 * 【为什么不能只靠 CSS】纸张行高按设计磅值固定(`min-height`),文本域此前被
 *   `height:100%!important` 锁死在这一行里 —— 文本一换行,超出部分只能框内滚动/被裁,
 *   纸面(打印)上根本看不到(实测「滤芯/炭棒规格」行:360 字需 143px,行高只给 101px)。
 *   而 flex 链路里单写 `height:auto` 会被父容器压回(同一次实测只剩 48px),同样不可靠。
 * ⇒ 改走 Element Plus 原生的 autosize:按内容算真实高度,行高随之撑开。
 *   行高 13.5px 行距(与 .as-fill-area line-height 1.7 × 14px ≈ 23.8px)按 24px 估;
 *   至少 1 行,保证空值时不塌。
 */
function autoRowsOf(row) {
  const h = Number(row && row.h) || 0
  const rows = Math.floor((h - 8) / 24)
  return rows > 0 ? rows : 1
}
/**
 * 签名格同口径只读(2026-10-04):签名格绑的是 signKey(可能不是 c.key 本身 —— 如特采理由行的
 * 「申请人」绑 编制人、底部落款「批准」绑 审批人),此前这些格子**不认**字段只读,于是
 * 元数据把字段设成只读、界面上却照样能打字。特采单两级审批要求「编制/审核/批准」三格全自动
 * 不可改,故统一按 signKey 的字段元数据判只读(不给 signKey 时按历史缺省 '填写人')。
 */
function signKeyLocked(c) {
  const key = (c && c.signKey) || '填写人'
  return !!(fieldMap.value.get(key) || {}).readonly
}

/**
 * 签名行「日期」格的字段级只读(2026-11-17)。
 *
 * 与 {@link signKeyLocked} 同一口径:签名日期绑的字段(yj_field)元数据只读 ⇒ 只显示值、不给编辑。
 * 起因:紧急放行申请单「一．紧急放行原因」的责任人/日期要求**系统自动生成**(建单人 + 建单日),
 * 那两个字段已置 editable=0;若这里仍按 sheet 级 editable 渲染输入框,用户会以为能手填而实际存不进去。
 * 未登记 dateKey 的签名行不受影响(照旧走纸面空白「年 月 日」)。
 */
function dateKeyLocked(c) {
  const key = c && c.dateKey
  if (!key) return false
  const f = fieldMap.value.get(key)
  return !!(f && f.readonly)
}

/**
 * 部门会签子区的「签名 / 日期」数据键(2026-12-15)。
 *
 * 纸面表现:每个子区标题行右侧的「签名：____ 年 月 日」。
 * 配置入口:子区 `sub.signKey/sub.dateKey` 优先(性能/工艺等多个子区各填各的),
 * 否则回落到整行 `row.signKey/row.dateKey`(兼容 QC_TC_IN 的旧写法)。
 * 空串 = 未登记字段 ⇒ 渲染层维持原印刷文本(不硬造输入框)。
 */
function deptSignKey(row, sub) {
  return (sub && sub.signKey) || (row && row.signKey) || ''
}
function deptDateKey(row, sub) {
  return (sub && sub.dateKey) || (row && row.dateKey) || ''
}
/** 部门会签签名格字段级只读(同 signKeyLocked 口径:元数据 editable=0 ⇒ 只显示值) */
function deptSignLocked(row, sub) {
  const key = deptSignKey(row, sub)
  return !!key && !!(fieldMap.value.get(key) || {}).readonly
}
/** 部门会签日期格字段级只读(同 dateKeyLocked 口径) */
function deptDateLocked(row, sub) {
  const key = deptDateKey(row, sub)
  return !!key && !!(fieldMap.value.get(key) || {}).readonly
}

/**
 * 右上信息表格子的字段级只读(2026-11-02)。
 *
 * 此前信息表只认 sheet 级 `editable`(草稿态),**不看 yj_field.editable** ——
 * 于是 QC_BHG(不合格报告·制程)的「填写人」(元数据 editable=0,值由后端在建单/提交时
 * 按登录人写入)在纸面上是个可输入的框:用户改了也存不进去(save() 会剥掉该键),
 * 表现为「填了白填 / 关掉再开又空了」。口径与签名格 {@link signKeyLocked} 一致:
 * 元数据只读 ⇒ 只显示值,不给编辑控件。
 */
function infoLocked(info) {
  return !!(fieldMap.value.get(info && info.key) || {}).readonly
}

// 右上信息表:未配置 config.info 时保持 文件管理人/密级/文件使用范围 三行(立项申请/实施计划原样)
const DEFAULT_INFO = [
  { label: '文件管理人', key: '文件管理人' },
  { label: '密级', key: '密级' },
  { label: '文件使用范围', key: '文件使用范围' },
]
const infoRows = computed(() => props.config.info || DEFAULT_INFO)

function selectOptions(key) {
  const f = fieldMap.value.get(key)
  const opts = f?.options || []
  return opts.map((o) => (typeof o === 'object' ? { value: o.value ?? o.label, label: o.label ?? o.value } : { value: o, label: o }))
}

// 网格行单元格下拉:配置 options 优先,其次字段字典
function cellOptions(c) {
  if (c.options && c.options.length) {
    return c.options.map((o) => (typeof o === 'object' ? { value: o.value ?? o.label, label: o.label ?? o.value } : { value: o, label: o }))
  }
  return selectOptions(c.key)
}

/**
 * 派生格(不合格品比例)的显示文本(2026-12-03)。
 *
 * 配置来源:docSheetConfigs 里 cell.calc = { num: 分子数据键, den: 分母数据键 }。
 * 只影响**声明了 calc 的格子**(当前 = 不合格品处理单 制程/成品 的「不合格品比例」),
 * 其它纸面一字不动。公式在 qcNgRatio.js,与后端保存时的重算同口径。
 */
function calcCellText(c) {
  const rule = c && c.calc
  if (!rule) return ''
  return ngRatioText(props.head[rule.den], props.head[rule.num])
}

/**
 * 上限格校验(2026-12-03 用户口径「不合格数量需要小于等于生产量需要实现校验」)。
 *
 * 配置:cell.checkMax = 同单**上限格**的数据键(不合格品数量 → 生产量)。
 * 返回 '' 或人话提示:非空时输入框描红(@change 时再弹一次 toast,
 * 保存/提交审批由 PanelxList 拦——纸面描红只是"看得见",不是闸门)。
 */
function cellMaxProblem(c) {
  if (!c || !c.checkMax) return ''
  return ngQtyIssueText(ngQtyIssue(props.head[c.checkMax], props.head[c.key]), tt)
}

/** 数量格失焦:超限提示一次(输入框已描红,这里补一句具体差在哪) */
function onQtyCellChange(c) {
  const msg = cellMaxProblem(c)
  if (msg) ElMessage.warning(msg)
}

// 勾选(单选语义,存选项值);只读态仅展示,点击无效
function setCheck(key, o) {
  if (!props.editable || !key) return
  if (props.head[key] !== o) {
    props.head[key] = o
    emit('dirty')
  }
}

// ── 参照字段(文档编号 → 立项申请右上角编号):点击右上角弹参照,确认后按 refMap 带回(密级等) ──
// 2026-11-01:纸面格子还支持三项配置(quality 单据「关联单号」用):
//   · refAllStatus:true —— 参照弹窗跳过「单据状态=已审核」自动过滤(纸面单据该列是历史遗留列,不可靠;
//     见 engine.queryRefRows 的同名注释);
//   · refCarry:{本单字段: 来源字段|来源字段数组} —— 显式声明**异名**带入(如 检验工站←工序),
//     同名带入仍走后端下发的 refMap;数组取第一个有值的;
//   · refExclude:['字段'] —— 后端同名 refMap 会带过来的字段里,本格不该被来源单覆盖的(如 文档编号=本单模板号)。
function cfgCellOf(key) {
  for (const row of props.config?.rows || []) {
    for (const c of row.cells || []) {
      if (c && c.key === key) return c
    }
  }
  return null
}
function isRefKey(key) {
  if (!key) return false
  const f = fieldMap.value.get(key)
  return !!(f && f.refPanel)
}
const prodRefVisible = ref(false)
const woPickerOpen = ref(false)
watch(() => props.head, () => { woPickerOpen.value = false })
function setWorkOrder(line) {
  if (!props.editable || props.panelCode !== 'QC_SCY') return
  props.head['工单号'] = line?.工单号 || ''
  props.head['工单行号'] = line?.工单行号 || null
  emit('dirty')
}
const prodRefKey = ref('')
const prodRefSkipAudit = ref(false)
const prodRefField = computed(() => fieldMap.value.get(prodRefKey.value) || null)
/**
 * 客户编号后缀显示（2026-11-19 用户口径）：
 *   立项申请表选完客户，纸面在客户名后以灰色小字显示「客户编号」。
 *   只对 RD_APPROVAL 的「客户名」格生效，其余面板/字段一律返回空串（不改其它单据）。
 */
function custCodeOf(key) {
  if (String(props.panelCode || '') !== 'RD_APPROVAL') return ''
  if (String(key || '') !== '客户名') return ''
  return String(props.head?.['客户编号'] || '').trim()
}

function openProdRef(key) {
  if (!props.editable || !isRefKey(key)) return
  prodRefKey.value = key
  prodRefSkipAudit.value = !!cfgCellOf(key)?.refAllStatus
  prodRefVisible.value = true
}
// 只带入客户编码。文档编号由服务端在保存事务中派发，历史号沿用库值。
function applyApprovalDocNo(source) {
  if (String(props.panelCode || '') !== 'RD_APPROVAL') return
  const code = resolveCustomerCode(source)
  props.head['客户编号'] = code
  emit('dirty')
}

function onProdRefConfirm(rows) {
  const f = prodRefField.value
  const source = rows?.[0]
  if (!f || !source) return
  const cell = cfgCellOf(prodRefKey.value) || {}
  // 排除键:先记下本单当前值,refMap 全部回填后再还原(否则选一次报告就把本单的文档编号刷成来源单的)
  const keep = {}
  for (const k of cell.refExclude || []) keep[k] = props.head[k]
  const refField = f.refField || f.dataName
  props.head[prodRefKey.value] = source[refField] ?? ''
  for (const m of f.refMap || []) {
    if (m && source[m.from] !== undefined) props.head[m.to || m.from] = source[m.from]
  }
  // 纸面显式声明的异名带入(同名带入已由后端 refMap 完成)
  for (const [to, froms] of Object.entries(cell.refCarry || {})) {
    const cand = Array.isArray(froms) ? froms : [froms]
    const v = cand.map((k) => source[k]).find((x) => x !== undefined && x !== null && String(x).trim() !== '')
    if (v !== undefined) props.head[to] = v
  }
  for (const [k, v] of Object.entries(keep)) props.head[k] = v
  // 立项申请表保存时按选中客户分配编号。
  applyApprovalDocNo(source)
  prodRefVisible.value = false
  emit('dirty')
}

// ── 校验定位(供 PanelxList 保存校验调用):滚动到该字段行并琥珀闪烁 ──
function focusField(label) {
  if (!label) return false
  nextTick(() => {
    const root = document.querySelector('.approval-sheet')
    if (!root) return
    const el = [...root.querySelectorAll('.as-name, .as-info-label, .as-sub-label, .q-label, .q-section-title, .q-dept-name, .q-dept-sub-label')]
      .find((e) => (e.textContent || '').trim() === label)
    || [...root.querySelectorAll('.as-name, .as-info-label, .as-sub-label, .q-label, .q-section-title, .q-dept-name, .q-dept-sub-label')]
        .find((e) => (e.textContent || '').includes(label))
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el.classList.add('field-blink')
      setTimeout(() => el.classList.remove('field-blink'), 3200)
    }
  })
  return true
}
defineExpose({ focusField })
</script>

<style scoped>
/* ═══ 纸张主体 ═══ */
.approval-sheet {
  width: 940px;
  max-width: 100%;
  margin: 16px auto 26px;
  background: #fff;
  border: 1px solid #8a8a8a;
  font-size: 14px;
  color: #222;
  /* 2026-11-23 版面规整:纸宽会随面板/窗口变化(540~1242),标题按纸宽缩放,
     否则窄纸(540)里 30px 标题会折成「（制 / 程）」两行。 */
  container-type: inline-size;
}

/* ═══ 表格式纸面（2026-11-06 样品申请单）：白底黑框、宋体，与设计原表同构 ═══
   · 标题按模板（sheet1 A1）= 宋体 24pt 粗体居中黑字（24pt×4/3 = 32px），不套文书式的蓝字；
   · 列宽取自各单的 grid.cols；行高 = 磅值×4/3；
   · 线宽/底色：白底 + 1px 黑框（模板无填充、无蓝格）；
   · 外部开发样品单由最长的单元格撑开整行。 */
.approval-sheet .as-title.sg-title {
  font-size: 32px;
  font-weight: 700;
  color: #111;
  letter-spacing: 2px;
}
/* 信息条 / 表头 / 数据行 / 签名条 同属一张表（colspan 归并）⇒ 竖线由表格自身保证逐条对齐 */
.sg-table td { border: 1px solid #333; }
/* 信息条/签名条：单元格内部走 flex 单行（标签固定宽、控件吃掉余量），
   否则 el-input 的 width:100% 会把值挤到第二行（实测「样品单编号：」标签占满 306px 列）。 */
.sg-table tr.sg-info-row td,
.sg-table tr.sg-sign-row td {
  padding: 0 6px;
  vertical-align: middle;
  white-space: nowrap;
}
.sg-info-line,
.sg-sign-line {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 100%;
  min-width: 0;
}
.sg-info-value { flex: 1; min-width: 0; display: flex; align-items: center; }
.sg-info-label {
  font-size: 13px;
  font-weight: 700;
  color: #111;
  white-space: nowrap;
  flex: none;
}
.sg-info-value { flex: 1; min-width: 0; display: flex; align-items: center; }
.sg-info-input,
.sg-info-date,
.sg-info-ref { width: 100%; min-width: 0; }
.sg-table {
  border-collapse: collapse;
  table-layout: fixed;
  font-family: 'SimSun', 'Songti SC', serif;
}
.sg-table th {
  border: 1px solid #333;
  font-size: 13px;
  font-weight: 700;
  color: #111;
  text-align: center;
  padding: 0 4px;
  background: #fff;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.sg-table td.sg-td {
  border: 1px solid #333;
  padding: 4px 4px;
  vertical-align: top;
  overflow: hidden;
}
.sg-table .sg-cell-area { width: 100%; }
.sg-table .sg-cell-area :deep(.el-textarea__inner) {
  font-family: 'SimSun', 'Songti SC', serif;
  font-size: 13px;
  line-height: 1.45;
  padding: 2px 4px;
  box-shadow: none;
  border: none;
  background: transparent;
  resize: none;
}
/* 外部开发样品单：信息条与明细共用列宽，标签移到上方，给单号和客户选择控件留足整格。 */
.as-panel-RD_SAMPLE_EXT .sg-info-line {
  flex-direction: column;
  align-items: stretch;
  justify-content: center;
  height: auto;
  padding: 5px 0;
}
.as-panel-RD_SAMPLE_EXT .sg-info-line .as-docno-input { width: 100%; }
.as-panel-RD_SAMPLE_EXT .sg-info-line .as-docno-input :deep(.el-input__inner) { text-align: left; }
.as-panel-RD_SAMPLE_EXT .sg-table th { font-size: 16px; }
.as-panel-RD_SAMPLE_EXT .sg-table .sg-cell-area :deep(.el-textarea__inner),
.as-panel-RD_SAMPLE_EXT .sg-table .sg-ro,
.as-panel-RD_SAMPLE_EXT .sg-info-label,
.as-panel-RD_SAMPLE_EXT .sg-sign-label,
.as-panel-RD_SAMPLE_EXT .sg-sign-val { font-size: 15px; }
.as-panel-RD_SAMPLE_EXT .sg-info-row :deep(.el-input__inner) { font-size: 14px; }
.as-panel-RD_SAMPLE_EXT .sg-table :deep(.el-input__inner),
.as-panel-RD_SAMPLE_EXT .sg-table :deep(.el-textarea__inner) { color: #222; }
/* 纸面缩放会改变折行位置。支持原生自适应的浏览器按实际排版重算，旧内核沿用 autosize。 */
@supports (field-sizing: content) {
  .as-panel-RD_SAMPLE_EXT .sg-cell-area :deep(.el-textarea__inner) {
    field-sizing: content;
    height: auto !important;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
}
.sg-table .sg-cell-input :deep(.el-input__wrapper) {
  box-shadow: none;
  background: transparent;
  padding: 0 2px;
}
.sg-table .sg-cell-date { width: 100%; }
/* 样品状态底色（2026-11-17，Excel #4）：待确认红 / 已确认·已安排黄 / 已完成绿。
   取设计库语义色：error-1 #fff1f0·error-6 #cf1322 / warning-1 #fffbe6·warning-6 #d48806 /
   success-1 #f6ffed·success-6 #389e0d；只读态给胶囊，编辑态给输入框描边+浅底。 */
.sg-state {
  display: inline-block;
  min-width: 52px;
  padding: 0 8px;
  line-height: 20px;
  border-radius: 10px;
  font-size: 12px;
  text-align: center;
  border: 1px solid transparent;
}
.sg-state.st-red { color: #cf1322; background: #fff1f0; border-color: #ffa39e; }
.sg-state.st-yellow { color: #d48806; background: #fffbe6; border-color: #ffe58f; }
.sg-state.st-green { color: #389e0d; background: #f6ffed; border-color: #b7eb8f; }
.sg-state.st-none { color: rgba(0, 0, 0, 0.45); background: #fafafa; border-color: #f0f0f0; }
/* 编辑态：给 el-select 套同样的浅底（描边由组件自己画，只染底色避免打架） */
.sg-cell-input.st-red { background: #fff1f0; border-radius: 4px; }
.sg-cell-input.st-yellow { background: #fffbe6; border-radius: 4px; }
.sg-cell-input.st-green { background: #f6ffed; border-radius: 4px; }
.sg-ro {
  display: block;
  font-size: 13px;
  line-height: 1.45;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: #111;
  min-height: 18px;
}
.sg-td { position: relative; }
.sg-rowdel {
  position: absolute;
  right: 2px;
  top: 1px;
  z-index: 2;
  font-size: 12px;
  line-height: 14px;
  color: #c0c4cc;
  cursor: pointer;
  padding: 0 2px;
}
.sg-rowdel:hover { color: #f56c6c; }
.sg-pager {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  font-size: 12px;
  color: #5b6472;
  border-top: 1px dashed #d8dde5;
}
.sg-pager-btn {
  cursor: pointer;
  padding: 0 6px;
  border: 1px solid #d8dde5;
  border-radius: 4px;
  background: #fff;
  line-height: 20px;
}
.sg-pager-btn.off { opacity: .4; cursor: not-allowed; }
.sg-pager-no { font-variant-numeric: tabular-nums; }
.sg-pager-tip { margin-left: auto; opacity: .75; }

/* 表格式纸面的附件行（2026-11-18）：标签左、附件格右，跨满整行；打印时只留文件名 */
.sg-attach-row td.sg-attach-cell {
  height: 40px;
  padding: 4px 8px;
  border: 1px solid #8a8a8a;
  border-top: none;
  vertical-align: middle;
}
.sg-manual-ref {
  display: inline-block; margin-left: 6px; padding: 0 6px; height: 22px; line-height: 22px;
  border: 1px dashed #7aa7d8; border-radius: 4px; color: #2b6cb0; font-size: 12px;
  cursor: pointer; white-space: nowrap; vertical-align: middle;
}
.sg-manual-ref:hover { background: #f2f7fd; }
/* 表格式信息条的 manualRef 格（2026-11-20）：输入框 + 放大镜 +「＋新客户」同一行，
   高度/边框/字号与同排 date/docno 输入框一致（size=small + 同一套 el-input 边框）。 */
.sg-info-manual { gap: 6px; }
.sg-info-manual .as-ref-in { flex: 1; min-width: 0; }
.sg-info-manual .as-ref-ico { flex: none; }
.sg-info-manual .sg-manual-ref { flex: none; margin-left: 0; }
.mref-row { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.mref-label { width: 72px; color: #606266; font-size: 13px; }
.mref-tip { margin: 4px 0 0; font-size: 12px; color: #909399; line-height: 1.6; }
.sg-attach-label {
  font-weight: 600;
  margin-right: 8px;
  white-space: nowrap;
}
.sg-attach-ctl { display: inline-flex; vertical-align: middle; }
.sg-addrow {
  height: 30px;
  line-height: 30px;
  text-align: center;
  font-size: 13px;
  color: #1677ff;
  border: 1px dashed #a9c7f5;
  border-top: none;
  cursor: pointer;
  user-select: none;
}
.sg-addrow:hover { background: #f0f7ff; }
.sg-table tr.sg-sign-row td { padding: 0 10px; }
.sg-sign-label { font-size: 13px; font-weight: 700; white-space: nowrap; flex: none; color: #111; }
.sg-sign-input { flex: 1; min-width: 0; }
.sg-sign-val { font-size: 13px; color: #111; }
.approval-sheet :deep(.as-cell-input) {
  width: 100%;
}
/* 2026-11-13：导出压到 A4 宽（733px）后，签名行的日期格只剩 ~100px，
   固定 132px 会把日期截成「2026-...」。改成"尽量 132，装不下就吃掉可用宽度但不小于 108px"。 */
.approval-sheet :deep(.as-date) {
  width: 132px;
  max-width: 100%;
  min-width: 108px;
}
/* 输入控件去边框:保持原版表格线条(编辑/聚焦均无提示线) */
.approval-sheet :deep(.el-input__wrapper),
/**
 * 纸面下拉内容过长导致**被覆盖/截断**（2026-11-19 用户报障：X烧结配方工艺管控清单的
 * 「产品形态」等标准库下拉，长选项如「外PP棉+炭棒」后半截被裁）。
 * 与 RecordSheetPanels 同一口径：选中项允许折行，控件高度随内容走；
 * 打印时同样折行（否则纸上仍是省略号）。
 */
.approval-sheet :deep(.el-select__selected-item),
.approval-sheet :deep(.el-select__placeholder) {
  white-space: normal !important;
  overflow: visible !important;
  text-overflow: clip !important;
  line-height: 18px;
  word-break: break-all;
}
.approval-sheet :deep(.el-select__wrapper) {
  height: auto;
  min-height: 28px;
  align-items: flex-start;
  padding-top: 2px;
  padding-bottom: 2px;
}

/* ═══ 纸面下拉的垂直对齐（2026-11-23 用户报障「项目实施计划的保密等级与项目定级的字歪了」）═══
   根因与 2026-11-19 烧结清单那次是同一个：Element Plus 把选中值 `.el-select__placeholder`
   设成 **position:absolute**，它因此不参与格子的文档流与行高。纸面格有固定行高时，
   实测它比 wrapper 的顶边还高 6px（wrapper top=171 / placeholder top=165），字就压在边框上。
   RecordSheetPanels 里的同一修复只作用于 `td.rs-td`，本组件（DocSheet，`.as-*` 结构）吃不到。 */
.approval-sheet :deep(.as-info-value .el-select),
.approval-sheet :deep(.as-fill .el-select) { width: 100%; }
.approval-sheet :deep(.as-info-value .el-select__wrapper),
.approval-sheet :deep(.as-fill .el-select__wrapper) {
  /* 让 wrapper 自己撑满格子高度并垂直居中，不再靠绝对定位的占位符找位置 */
  min-height: 0;
  align-items: center;
  padding-top: 0;
  padding-bottom: 0;
}
.approval-sheet :deep(.as-info-value .el-select__placeholder),
.approval-sheet :deep(.as-fill .el-select__placeholder) {
  position: static;       /* ← 关键：回到文档流，由 wrapper 的 flex 居中 */
  transform: none;
  display: block;
  line-height: 20px;
}
/* 收起态的过滤输入框不占位（点格子依旧可展开/可输入筛选） */
.approval-sheet :deep(.as-info-value .el-select__input-wrapper),
.approval-sheet :deep(.as-fill .el-select__input-wrapper) {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
}
@media print {
  .approval-sheet :deep(.el-select__selected-item),
  .approval-sheet :deep(.el-select__placeholder) {
    white-space: normal !important;
    overflow: visible !important;
    text-overflow: clip !important;
  }
  .approval-sheet :deep(.el-select__wrapper) { height: auto !important; min-height: 0 !important; }
}
.approval-sheet :deep(.el-select__wrapper),
.approval-sheet :deep(.el-input__wrapper.is-focus),
.approval-sheet :deep(.el-select__wrapper.is-focused),
.approval-sheet :deep(.el-date-editor .el-input__wrapper),
.approval-sheet :deep(.el-date-editor .el-input__wrapper.is-focus),
.approval-sheet :deep(.el-textarea__inner) {
  box-shadow: none !important;
  border: none;
  background: transparent;
}
.approval-sheet :deep(.el-input__inner),
.approval-sheet :deep(.el-textarea__inner) {
  font-size: 14px;
  padding: 0;
}
/* ═══ 自动换行(2026-10-25 用户口径「这个表不会自动换行,确定宽度,固定宽度然后可以自动换行」) ═══
   纸宽已由 FIXED_SHEET_W 定死(RD_APPROVAL/RD_PLAN = 1242px),但单元格里的**长内容仍不换行**:
   · 文本域默认 white-space: pre-wrap 只对真实换行生效,遇到连续长串(客户名/型号/一串数字)不折断;
   · 只读态由 AnnotatedText 的 span 渲染,是 inline 元素,同样按最长不可断词顶宽。
   三层一起给:范围内所有文本容器允许换行 + 任意长串可在字符间断行 + 溢出兜底。
   ⚠ 不加 white-space:nowrap / text-overflow:ellipsis —— 纸面是打印件,截断会丢内容。 */
.approval-sheet,
.approval-sheet :deep(.el-textarea__inner),
.approval-sheet :deep(.el-input__inner),
.approval-sheet .as-ro-text,
.approval-sheet .q-ro,
.approval-sheet .ann-host,
.approval-sheet .ann-seg {
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}
/* 单行 input 控件保持单行(它们是短字段:单据号/日期);长文本字段一律走 textarea */
.approval-sheet :deep(.el-input__inner) {
  white-space: pre;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 值区/填写区必须能收缩,否则 flex 子项按内容撑宽、把整行顶出纸外 */
.approval-sheet .as-fill,
.approval-sheet .as-fill-main,
.approval-sheet .q-value,
.approval-sheet .q-section-body,
.approval-sheet .as-ro-text {
  min-width: 0;
}
/* 文本域自身随内容长高(行高已按设计磅值给 min-height;这里只保证内容不被裁切) */
.approval-sheet .as-fill-area :deep(.el-textarea__inner),
.approval-sheet .as-fill-main .as-fill-area :deep(.el-textarea__inner) {
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  box-sizing: border-box;
}

/* ═══ 终止审批横幅(打印隐藏;红系=已终止,蓝系=审批中) ═══ */
.as-term-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  border: 1px solid #f3c1c1;
  background: #fef2f2;
  border-radius: 4px;
  padding: 6px 12px;
  margin-bottom: 8px;
  font-size: 13px;
}
.as-term-banner.term-P1,
.as-term-banner.term-P2 {
  border-color: #bcd2f5;
  background: #f0f6ff;
}
.atb-tag {
  font-weight: 600;
  color: #b91c1c;
  border: 1px solid #f3c1c1;
  border-radius: 3px;
  padding: 1px 8px;
  background: #fff;
}
.term-P1 .atb-tag,
.term-P2 .atb-tag {
  color: #0d5bd3;
  border-color: #bcd2f5;
}
.atb-txt { color: #555; }
.atb-ops { margin-left: auto; display: inline-flex; gap: 6px; }
@media print { .no-print-term { display: none !important; } }

/* ═══ ① 顶部条:公司名 | 文档编号 ═══ */
.as-topbar {
  display: flex;
  border-bottom: 1px solid #8a8a8a;
  height: 40px;
}
.as-company {
  flex: 1;
  font-family: 'KaiTi', 'STKaiti', 'SimSun', serif;
  font-style: italic;
  font-size: 17px;
  color: #333;
  padding: 7px 12px 0;
}
.as-docno {
  width: 250px;
  flex: none;
  border-left: 1px solid #8a8a8a;
  font-family: 'KaiTi', 'STKaiti', 'SimSun', serif;
  font-style: italic;
  font-size: 14px;
  color: #333;
  text-align: right;
  padding: 8px 14px 0;
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
}
.as-docno-input {
  width: 130px;
}
/* 右上角固定文件编号（YJ-QR-155/156）：斜体、右对齐、不可点（不是输入框，也不弹参照）。
   2026-11-17 用户口径：「立项申请和项目实施计划的文件编号是红色的，改为黑色」——
   原设 #b00（照产品文件那批受控编号的红字观感），改回纸面正文色 #333。
   只改这两张文书（.as-docno 系列只存在于 DocSheet），不影响产品文件的红色编号。 */
.as-docno-static {
  white-space: nowrap;
  color: #333;
  font-weight: 600;
}
/* 参照单元格(文档编号 -> 立项申请右上角编号):拟态输入框,点击弹参照 */
.as-ref-ctl {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  width: 200px;
  min-height: 24px;
  padding: 0 4px;
  border: 1px dashed #b9c0c8;
  border-radius: 3px;
  cursor: pointer;
  background: #fafbfc;
  font-style: normal;
  font-weight: 400;
}
.as-ref-ctl:hover {
  border-color: var(--el-color-primary, #409eff);
  background: #f0f6ff;
}
.as-ref-text {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  color: #333;
  text-align: right;
}
.as-ref-code { margin-left: 6px; font-size: 12px; color: #8c8c8c; font-variant-numeric: tabular-nums; }
/* 2026-11-19 销售问题汇总 P16：「增加客户编码，所以就是客户编码+客户名字」⇒ 编号放**前面**，
   与客户名同一行显示成「A-60 欧科塑胶制品(深圳)有限公司」 */
.as-ref-code.is-prefix { margin-left: 0; margin-right: 6px; color: #595959; }
/* 2026-11-20：只读态同款前缀（归档/无编辑权）。前缀 + 名字按基线同行；名字仍可换行。 */
.as-ro-ref { display: flex; align-items: baseline; flex: 1; min-width: 0; }
.as-ro-ref .as-ro-text { flex: 1; min-width: 0; }
/* manualRef 客户格：输入框 + 放大镜（2026-11-19） */
.as-ref-input { display: flex; align-items: center; gap: 4px; width: 100%; }
.as-ref-in { flex: 1; }
.as-ref-input .as-ref-ico { cursor: pointer; color: #8c8c8c; flex: none; }
.as-ref-text.is-empty { color: #a8b6c4; }   /* 空值时的背景提示词,与 input placeholder 同观感 */
.as-ref-ico {
  flex-shrink: 0;
  font-size: 13px;
  color: var(--el-color-primary, #409eff);
}
.as-docno-input :deep(.el-input__inner) {
  text-align: right;
  font-family: 'KaiTi', 'STKaiti', 'SimSun', serif;
  font-style: italic;
  font-size: 14px;
  padding: 0;
}

/* ═══ ② 标题行:大标题 + 信息表 ═══ */
.as-title-row {
  display: flex;
  border-bottom: 1px solid #8a8a8a;
  min-height: 84px;
}
.as-title {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  font-family: 'SimSun', 'Songti SC', serif;
  /* 纸宽自适应(2026-11-23):窄纸 540px 时 30px/3px 字距放不下「不合格品处理单（制程）」，
     会折成「（制 / 程）」；按容器宽度缩放，宽纸(≥1242)仍是原来的 30px。 */
  font-size: clamp(18px, 4.2cqw, 30px);
  font-weight: 600;
  color: #1f5fa8;
  letter-spacing: clamp(0px, 0.35cqw, 3px);
  line-height: 1.15;
  white-space: normal;
  word-break: break-word;
}
.as-info-table {
  width: 250px;
  flex: none;
  border-left: 1px solid #8a8a8a;
  display: flex;
  flex-direction: column;
}
.as-info-row {
  display: flex;
  flex: 1;
}
.as-info-row + .as-info-row {
  border-top: 1px solid #c9c9c9;
}
.as-info-label {
  width: 100px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-right: 6px;
  font-size: 13px;
  color: #1f5fa8;
}
.as-info-value {
  flex: 1;
  min-width: 0;   /* 参照控件必须能收缩,否则按 content 撑宽、把信息表顶出纸面 */
  display: flex;
  align-items: center;
  padding-left: 8px;
  border-left: 1px solid #c9c9c9;
  font-size: 13px;
}
/* 参照控件落在右上信息表里时:宽度交给格子(2026-11-02 用户报障
 * 「填写部门中的点击选择的框体明细超出表格」)。
 * 根因:.as-ref-ctl 自身写死 width:200px(那是顶栏「文档编号」小格的尺寸),而信息表
 *   值区只有 250 - 100(标签) - 1(竖线) - 8(左内距) ≈ 141px ⇒ 虚线框右侧直接顶出纸面边框。
 * 修法与 .q-value .as-ref-ctl 同款三条:width:100% + flex-basis 归零 + min-width:0,
 *   缺一条都会按内容宽撑开。 */
.as-info-value .as-ref-ctl {
  width: 100%;
  flex: 1 1 0;
  min-width: 0;
  justify-content: flex-start;
}
.as-info-value .as-ref-text {
  text-align: left;
}
/* 2026-11-20：单字段行（立项申请「客户名」）的参照框撑满值区。
 * 根因：`.as-ref-ctl` 自身写死 width:200px（那是顶栏「文档编号」小格的尺寸），
 *   客户编号前缀加进来后 200px 装不下「KH00021 惠州市芯悦纯净设备有限公司」，
 *   `.as-ref-text` 的 nowrap+ellipsis 会把它截成「KH00021 惠州市芯悦纯净...」。
 * 纸面是打印件，客户名必须完整可读 ⇒ 宽度交给格子 + 允许换行（同 .q-value .as-ref-ctl 口径）。 */
.as-fill-main .as-fill-ref {
  width: 100%;
  flex: 1 1 0;
  min-width: 0;
  justify-content: flex-start;
}
.as-fill-main .as-fill-ref .as-ref-text {
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
}

/* ═══ ③ 内容表 ═══ */
.as-table {
  border-top: none;
}
.as-row {
  display: flex;
  border-bottom: 1px solid #8a8a8a;
}
.as-no {
  width: 52px;
  min-width: 34px;
  flex: 0 1 auto;
  background: #29b8f0;
  color: #fff;
  font-size: 15px;
  display: flex;
  /* 2026-11-23：与标签列同步顶部对齐 —— 测试计划那一行高达 1500px，居中会把序号甩到半空中 */
  align-items: flex-start;
  padding: 8px 0 0 10px;
}
.as-name {
  /* 2026-11-13：允许在窄排版（A4 733px）下收缩，但保住最小宽度 —— 否则标签会被压成竖排字 */
  width: 150px;
  min-width: 84px;
  flex: 0 1 auto;
  white-space: normal;
  overflow-wrap: anywhere;
  background: #29b8f0;
  color: #fff;
  /* 2026-11-23 用户口径「项目实施计划出现串行，字体没有对上框」：
     原来是 19px —— 8 字标签（测试产品打样要求）实测 8×19=152px > 可用宽 134px，**必然折行**，
     折下来的第二行紧贴下一行的蓝列，看上去就像串到下一行去了。
     收到 16px：8×16=128px 单行放得下；确实放不下的长标签才折行，且行高按 1.35 收一点。 */
  font-size: 16px;
  line-height: 1.35;
  display: flex;
  /* 2026-11-23：改**顶部对齐** —— 测试计划那一行实测 1232px 高，居中会把「测试计划」
     甩到行的正中间（离行首几百 px），看上去就是"字体没对上框" */
  align-items: flex-start;
  justify-content: center;
  padding: 6px 8px;
  text-align: center;
}
/* 校验定位闪烁:琥珀高亮约3秒(保存必填缺失时) */
@keyframes dsFieldBlink {
  0%, 100% { box-shadow: none; }
  50% { box-shadow: 0 0 0 3px rgba(250, 173, 20, 0.65); }
}
.field-blink {
  animation: dsFieldBlink 0.65s ease-in-out 5;
  outline: 2px solid #faad14;
  outline-offset: -1px;
}
.as-fill {
  flex: 1;
  min-width: 0;
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 3px 6px;
}
/* .as-hint(固定提示词那一行)已于 2026-10-16 随用户口径删除 —— row.hint 现在只当占位词。
   探针 tools/archive/_probe-pm-flow.cjs 里读 .as-hint 的那一项是历史取证脚本,不再有对应元素。 */
.as-fill-input {
  flex: 1;
}
.as-fill-area :deep(.el-textarea__inner) {
  line-height: 1.7;
}
/* 表头 pairs 的长值格(2026-12-04:产品规格/异常产品规格改多行域)：
   纸面观感与同格其它值一致 —— 去边框/底色，文字按内容换行；打印时由 field-sizing 撑高。 */
.q-value .as-fill-area :deep(.el-textarea__inner) {
  width: 100%;
  box-shadow: none !important;
  border: none;
  background: transparent;
  padding: 2px 0;
  resize: none;
}
.as-ro-text {
  flex: 1;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
  padding: 2px 4px;
}
/* 「最多 N 行」兜底(2026-10-28):字号由 fitFontSize 按字数自动选,这里再用 line-clamp
   把超出 N 行的部分收掉,保证**永远是 N 行以内、绝不撑破格子**(行高不变)。
   只作用于声明了 fitLines 的格子(.as-ro-fit),其余只读文本不受影响。 */
.as-ro-text.as-ro-fit {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--fit-lines, 2);
  line-clamp: var(--fit-lines, 2);
  overflow: hidden;
}
/* 内容区左右分栏:左=表格(序号/项目名/填写区),右=可填备注列(设计 立项申请表 F5/F6:G15)
   备注列原先是 .as-deco 装饰虚线(只画不填),2026-09-22 改为真字段 */
.as-body {
  display: flex;
  align-items: stretch;
}
.as-body > .as-table {
  flex: 1;
  min-width: 0;
}
.as-remark {
  /* 2026-11-13 用户口径：「申请立项时间可以往右边挪，因为备注不会写那么多」。
     原来是 `width:250px; flex:none` —— 它**永远**占满右侧 250px，于是底部签名行
     （申请立项人 / 申请立项日期）被截在纸宽 3/4 处，右边空着却用不上。
     现在：给一个**上限**（备注仍要能写字），但允许收缩 —— 正文（.as-body > .as-table
     是 flex:1）优先拿宽度，窄排版（导出 A4 733px）时备注先让路。
     base 宽度 250 → 190：实际单据的备注基本是空的，200 左右足够写两行字。 */
  flex: 0 1 auto;
  /* 2026-11-13 第二轮（「调整为单行显示」）：备注再收一档 190 → 150。
     实测 733px 纸宽下：备注 190px 时表格只剩 541px，签名项各约 287/254，
     「系统管理员」在 85px 的值区里折两行；收到 150px 后表格 581px，
     值区约 125px ⇒ 能放下 6 个字（用户口径「备注不会写那么多」）。 */
  width: 150px;
  min-width: 88px;
  max-width: 190px;
  border-left: 3px dotted #9a9a9a;
  display: flex;
  flex-direction: column;
  padding: 3px 6px;
}
/* 附件条(标题行下方横向一条,2026-10-19):
   只服务"有附件字段但没有备注列"的文书(特采单)。用户口径「上传附件的链接放在右边会影响单据的陈列」
   ⇒ 从右侧 250px 备注列挪到顶部:整宽一条、左标签右内容,表格列宽不再被挤。 */
.as-attach-top {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-height: 30px;
  padding: 5px 10px;
  border-bottom: 1px solid #8a8a8a;
  font-size: 13px;
}
.as-attach-top-label {
  flex: none;
  font-weight: 600;
  color: #333;
  line-height: 24px;
}
.as-attach-top-cell {
  flex: 1;
  min-width: 0;
}
.as-remark-label {
  flex: none;
  font-size: 15px;
  color: #333;
  padding: 2px 0 4px;
}
/* 附件入口(备注栏下):不占满整列高度,列表按内容撑开,避免把备注文本区顶下去 */
.as-remark-attach {
  flex: none;
  padding: 0 0 6px;
}
.as-remark-input {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.as-remark-input :deep(.el-textarea__inner) {
  height: 100%;
  line-height: 1.7;
}
.as-remark-ro {
  flex: 1;
}
/* 行内第二字段(实施计划第 8 行:负责人 + 编制日期)
   设计 B15..G15 是三格并排「负责人值区(D:E) | 编制日期：标签格(F) | 日期值区(G)」,
   列宽 20.5+20.5 : 12 : 16.13 ⇒ 值区:标签:值 = 41 : 12 : 16.13。
   ⚠ .as-fill 缺省是 flex-direction: column —— 不切成 row 的话第二字段会被挤到**下一行**(实测踩过)。 */
.as-fill-split {
  flex-direction: row;
  align-items: stretch;
  padding: 0;
}
.as-fill-split > .as-fill-main {
  flex: 41 1 0;
  padding: 3px 6px;
  border-right: 1px solid #8a8a8a;
}
.as-fill-split > .as-second {
  flex: 29.13 1 0;
  width: auto;
  padding: 0;
  display: flex;
  flex-direction: row;
  align-items: stretch;
}
.as-second-label {
  flex: 12 1 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 0 6px;
  border-right: 1px solid #8a8a8a;
  font-size: 13px;
  color: #333;
  white-space: nowrap;
}
.as-second-value {
  flex: 16.13 1 0;
  min-width: 0;
  display: flex;
  align-items: center;
  padding: 3px 6px;
}
.as-second-input {
  flex: 1;
  min-width: 0;
}
/* 填写区主控件:文本域按内容长高,行高随内容撑开(设计行高只作 min-height 下限)。
   ⚠ 这里以前是「文本域撑满行高」的反向约束;文本换行后内容会超出固定行高而不可见,
   2026-10-25 改为内容驱动高度。 */
.as-fill-main {
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.as-fill-main .as-fill-area {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.as-fill-main .as-fill-area :deep(.el-textarea__inner) {
  /* 2026-10-25:高度交给 Element Plus 的 autosize(见模板 :autosize 与 autoRowsOf),
     这里只管换行与不再强制锁定高度 —— 用 height:auto 且**不加 !important**,
     让 autosize 写的内联高度生效;min-height 保证空值时不塌。 */
  height: auto;
  min-height: 100%;
  overflow-y: hidden;
  resize: none;
}
/* 多子区行:如 测试方案(条件/方法/标准) */
.as-fill-multi {
  padding: 0 6px;
}
/* ⚠ 2026-11-18 修「项目实施计划·测试方案 三子区文字重叠」（用户报障截图：
   测试方法的长文本压住了「测试标准：150字」那一行）。
   原写法 `flex:1; min-height:0` ⇒ 三块**等分**行高（h:160 ⇒ 每块 ~53px），
   而只读文本 `.as-ro-text` 没有溢出约束 ⇒ 长文本直接溢出格子、盖住下一块。
   改为**按内容自然高度**（flex:0 0 auto）+ 与等分时相当的最小高度：
   · 内容短 ⇒ 三块仍各占 ~52px，版式与设计一致（行内 min-height 160 兜住）；
   · 内容长 ⇒ 该块自己长高，把整行撑开（.as-row 是 min-height，不会被裁切、也不再重叠）。 */
.as-sub {
  flex: 0 0 auto;
  min-height: 52px;
  display: flex;
  flex-direction: column;
  padding: 2px 4px;
}
.as-sub + .as-sub {
  border-top: 1px solid #c9c9c9;
}
.as-sub-label {
  font-size: 14px;
  color: #333;
  line-height: 20px;
}
/* 阶段框行(测试计划):每框独立边框;内部五行(标签+输入),完成按钮在五行最下边 */
.as-phase {
  border: 1px solid #c9c9c9;
  margin: 3px 0;
  padding: 2px 6px 4px;
}
.as-phase-done {
  border-color: #b7e4c7;
  background: #f0faf0;
}
.as-phase-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  color: #333;
  padding: 1px 0;
  border-bottom: 1px solid #e8e8e8;
  margin-bottom: 2px;
}
.as-phase-title { font-weight: 600; }
.as-phase-badge {
  background: #52c41a; color: #fff; font-size: 11px;
  padding: 1px 6px; border-radius: 3px; margin-right: 4px;
}
.as-phase-toggle {
  color: #0d5bd3; cursor: pointer; font-size: 12px;
  user-select: none; padding: 0 2px;
}
.as-phase-toggle:hover { text-decoration: underline; }
/* 五行网格 */
.as-phase-grid { display: flex; flex-direction: column; gap: 2px; }
.as-phase-row {
  display: flex; align-items: flex-start; gap: 6px;
  min-height: 26px;
}
.as-phase-row-label {
  width: 60px; flex-shrink: 0;
  font-size: 12px; color: #5a7a99; font-weight: 500;
  line-height: 24px; text-align: right;
}
.as-phase-row-value {
  flex: 1; min-width: 0;
  display: flex; align-items: center;
}
/* 2026-11-23 用户口径「第一个时间没有显示全」：
   实测 el-date-picker 内部 input 可视宽只有 132~161px，而 value 的滚动宽度是 186px ⇒ 后半截被裁
   （2026-11-30 显示成 2026-11-3x）。两处一起改才有效，缺一不可：
     ① 日期框**定宽**（不是 100%，父容器窄时 100% 也跟着窄）；
     ② 内部 input 收字号到 12px —— ⚠必须用 :deep()：el-input__inner 是子组件内部元素，
        scoped 的普通后代选择器会编译成 `.el-input__inner[data-v-x]`，永远匹配不到（首版就栽在这）。 */
.as-phase-date { width: 190px; min-width: 190px; max-width: 190px; }
.as-phase-date :deep(.el-input__inner) { font-size: 12px; letter-spacing: 0; }
.as-phase-input { max-width: 220px; }
.as-phase-text {
  font-size: 12px; color: #444; line-height: 24px;
  word-break: break-all; white-space: pre-wrap;
}
.as-phase-actual { color: #ccc; }
.as-phase-actual.done { color: #52c41a; font-weight: 600; }
/* 完成按钮:五行最下边 */
.as-phase-footer {
  display: flex; justify-content: flex-end;
  padding-top: 3px; margin-top: 2px;
  border-top: 1px dashed #d9e6f2;
}
.as-phase-restore {
  margin: 3px 0;
  padding: 3px 6px;
  font-size: 12px;
  color: #0d5bd3;
  cursor: pointer;
  user-select: none;
  text-align: center;
}
.as-phase-restore:hover {
  text-decoration: underline;
}

/* ═══ 品质单据行型:网格/章节/部门会签/简洁签名 ═══ */
.q-pairs {
  display: flex;
}
.q-pair {
  display: flex;
  min-width: 0;
}
.q-pair + .q-pair {
  border-left: 1px solid #8a8a8a;
}
.q-label {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 4px 8px;
  background: #eef7fd;
  color: #1f5fa8;
  font-size: 13px;
  border-right: 1px solid #c9c9c9;
  text-align: right;
  line-height: 1.4;
  /* 长标签(如「不合格品处理意见」)在窄格里断行，不撑破格线 */
  word-break: break-word;
  overflow-wrap: anywhere;
}
/* 左侧竖排格(申请单位列):逐行一格、一行一字,竖线因此贯通整个表头区 */
/* 竖排列合并格:整个 vcell 连续段只有这一格(在 .q-vrun 里)。
   原图实测:申/请/单/位 四字紧排成一组,字组中心 ≈ 整段中心(垂直居中),
   字距换算到纸面 ≈32px → 13.5px 字配 line-height 2.4,字组高 ≈111px 与原图一致 */
.q-vlabel {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2px 0;
  background: #eef7fd;
  color: #1f5fa8;
  font-size: 13.5px;
  border-right: 1px solid #8a8a8a;
}
.q-vchar {
  line-height: 2.4;
}
/* vcell 连续段:左合并竖列 + 右侧按行堆叠。行间横线只画到列右沿(与原图一致),
   段底整宽横线由 .q-vrun 自己的 border-bottom 出(内部末行不再画,避免双线) */
.q-vrun {
  display: flex;
  border-bottom: 1px solid #8a8a8a;
}
.q-vrows {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
/* 表头长值格的打印文字层:屏幕上不渲染,打印时替换 textarea(避免 Chrome 把控件边框印上纸) */
.q-print-text {
  display: none;
}
.q-vrows .as-row:last-child {
  border-bottom: none;
}
/* 来料处理单两侧栏同时展开时，一组可能比 130px 的标签还窄。 */
@media screen {
  @container (max-width: 799px) {
    .q-vrows .q-pairs:has(.q-pair + .q-pair) > .q-pair {
      flex-direction: column;
    }
    .q-vrows .q-pairs:has(.q-pair + .q-pair) .q-label {
      width: auto !important;
      justify-content: center;
      border-right: 0;
      border-bottom: 1px solid #c9c9c9;
    }
  }
}
.q-value {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  padding: 3px 6px;
  min-height: 32px;
  /* 2026-11-23 版面规整:长客户名/人名在窄格里按整词换行，禁止"一字一行"式挤成竖条 */
  word-break: break-word;
  overflow-wrap: anywhere;
}
/* 大填写区取值格:纵向排布 —— 填写区自适应撑满,签名行贴在本格最下一行 */
.q-value.q-col {
  flex-direction: column;
  align-items: stretch;
  padding: 3px 8px 4px;
}
/* 参照控件落在表格取值格内时:撑满整格,且**允许收缩**(2026-10-28)。
 * 为什么必须这三条一起写:
 *   · `.as-ref-ctl` 自身写死 `width:200px`(那是「文档编号」小格的尺寸),搬进表格格子后
 *     只写 `width:100%` 是不够的 —— 它作为 flex item 的 flex-basis 仍是 auto(内容宽),
 *     长供应商名会把控件撑到 484px,溢出到隔壁列,表现就是"供应商窜出去"。
 *   · min-width:0 是 flex item 的收缩许可(flex item 默认 min-width:auto = 内容宽,不肯缩)。
 *   · flex:1 1 0 让宽度完全由格子决定,不参与"按内容撑开"。 */
.q-value .as-ref-ctl {
  width: 100%;
  flex: 1 1 0;
  min-width: 0;
  justify-content: flex-start;   /* 值区左对齐:与同格的文本类取值观感一致,也不会往左窜 */
}
/* 取值格里的参照文本:2026-10-28 —— **放不下就换行**,不省略、不溢出。
 * 为什么不能只靠定宽:列宽是照原图定死的(见 docSheetConfigs),长供应商名
 * (如「伊诺凯化学试剂有限公司」137px)在 94px 的值区里必然放不下。
 * 之前 `overflow: visible + nowrap` 会往左窜出格子、压到隔壁列(用户报障"供应商窜出去了");
 * 改回 ellipsis 又变成「江苏...」被截断。两条都不对 —— 打印件要的是**完整可读**,
 * 所以这里放开换行:格子高度够(行高 52/63px,两行字放得下),文字完整显示且不越界。 */
.q-value .as-ref-text {
  white-space: normal;
  overflow-wrap: anywhere;
  text-align: left;
}
.q-ro {
  flex: 1;
  line-height: 1.6;
  word-break: break-all;
  padding: 2px;
  font-size: 13px;
}
/* 派生格(不合格品比例,2026-12-03):只显示算出来的值,不是填写项 —— 淡底 + 右对齐,数值好读;
   打印时底色没关系,文字照常印(纸面上比例本来就该是打出来的)。
   ⚠ 故意**不挂长文本只读那套类**(与长文本共用会被 2026-10-25 的自动换行口径管到):
     那条 pre-wrap 会把「12%」拆成「12」+「%」两行(实测)。
     比例只有 3~6 个字符,按数值格处理 —— 自带 flex/内边距 + 单行显示,12px 比正文小一号仍清晰;
     overflow:hidden 兜住极端长值(如 100%)不顶破格线。
     故 docSheetWrap.test.js 的「长文本不得截断/折行」断言不覆盖本类(它管的是长文本读值类)。 */
.approval-sheet .q-calc {
  flex: 1;
  min-width: 0;
  padding: 2px;
  line-height: 1.6;
  text-align: right;
  background: #fafafa;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  font-size: 12px;
}
/* 不合格品数量 > 生产量:输入框描红(2026-12-03)。纸面上看得见即可,真闸门在
   PanelxList.saveInlineDraft(前端拦)与 ButtonService.normalizeQcBhQtyRatio(后端拦)。 */
.q-value .as-cell-input.q-cell-bad :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 1px #d9534f inset;
}
.q-value .as-cell-input.q-cell-bad :deep(.el-input__inner) {
  color: #c0392b;
}
/* 自动百分比格(2026-12-03):值由系统算,任何态都不是输入框;空值时给灰字提示"自动计算"。
   排版与同格的只读文本一致(左对齐、垂直居中),打印出来就是一个数。 */
.q-auto-val {
  flex: 1;
  padding: 2px;
  font-size: 13px;
  line-height: 1.6;
  color: #333;
  word-break: break-all;
}
.q-auto-val.empty {
  color: #c0c4cc;
  font-size: 12.5px;
}
.q-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: 13.5px;
}
/* 勾选行占满取值格(否则 flex 子项按内容收缩,space-around 无空间可铺);spread=按原图左起均匀铺开 */
.q-value > .q-checks {
  flex: 1;
}
.q-checks.spread {
  justify-content: space-around;
}
.q-check {
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  color: #333;
}
.q-check.on {
  color: #1f5fa8;
  font-weight: 600;
}
.q-checks.deco .q-check {
  cursor: default;
}
/* 只读态只显示已勾选那一条(2026-12-02;row.checksRoOnly 的面板专用) —— 不可点、按纯文本呈现 */
.q-checks-ro .q-check {
  cursor: default;
}
/* 勾选项后面的可填写说明(2026-12-02):编辑态是文本域,只读态是回显文字,与勾选行同段 */
.q-checks-note {
  margin-top: 6px;
}
.q-checks-note-ro {
  margin-top: 4px;
}
/* 自由意见格(2026-12-04):纸面印「其他意见：」+ 文本域同一行;只读态标题 + 文字。
   标题不换行(3~4 字),文本域吃掉剩余宽度(min-width:0 防 flex 子项撑破格线)。 */
.q-free-note {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  margin-top: 6px;
}
.q-free-note-label {
  flex: 0 0 auto;
  font-size: 13.5px;
  line-height: 22px;
  white-space: nowrap;
}
.q-free-note-input,
.q-free-note-ro {
  flex: 1;
  min-width: 0;
}

.q-section {
  display: block;
}
.q-section-title {
  padding: 6px 10px;
  font-size: 14.5px;
  font-weight: 600;
  color: #222;
  border-bottom: 1px solid #c9c9c9;
  background: #f7fbfe;
  /* 章节标题长(「一．问题描述（可附图片，必要时另附问题品）」)按格换行，不横向溢出 */
  white-space: normal;
  word-break: break-word;
  overflow-wrap: anywhere;
}
.q-section-body {
  display: flex;
  flex-direction: column;
  padding: 4px 8px 6px;
}
.q-sub {
  display: flex;
  flex-direction: column;
  padding: 2px;
}
.q-sub + .q-sub {
  border-top: 1px dashed #d5dde5;
}
.q-sub-label {
  font-size: 13.5px;
  color: #333;
  line-height: 22px;
}
.q-sub-max {
  color: #999;
  font-size: 12px;
}
.q-signline {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 2px 0;
  font-size: 13.5px;
  /* 责任人 + 日期在窄格里允许折行，不互相压字 */
  flex-wrap: wrap;
  row-gap: 2px;
}
/* 签名行贴底(填写区 flex:1 撑开,签名行自然落在最下一行;再兜一层) */
.q-value.q-col .q-signline {
  margin-top: auto;
}
/* 「可附图片」章节内的附件位(2026-11-18):贴在填写区与签名行之间,一行高、不撑破纸面;
   文件名可点开查看,上传/删除按钮打印时隐藏(FileAttachCell 自带 no-print)。 */
.as-attach-inline {
  margin: 4px 0 2px;
  font-size: 12px;
  line-height: 1.6;
}
.as-attach-inline :deep(.fac-upload-btn) {
  font-size: 12px;
  padding: 1px 6px;
}
/* 签名行靠右(原图:申请人/签名 位于填写区右端) */
.q-signline.end {
  justify-content: flex-end;
}
.q-sign-label {
  color: #333;
}
/* 签名留白 = 5 个字符(纸面:签名处留 5 格)= 90px —— 与同页部门会签行的
   `.q-sign-name`(只读 span)/ `.q-dept-signline .q-sign-name.el-input`(编辑输入框)同宽,
   三处一个口径。改前这里是 130px(≈7 字符,比部门会签那几行宽出一截),故用户觉得
   「签名的间隔巨大」。本类编辑态与只读态共用,改一处两边同时生效。 */
.q-sign-val {
  width: 90px;
}
.q-sign-date {
  color: #333;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  /* 2026-11-18 用户报障「紧急放行单的日期没有显示出来,会被遮挡」:
     签名行是 flex 容器,日期段原来可以被压缩(flex 默认 0 1 auto)⇒ 纸面一窄,
     三个日期格被挤到只剩 1~2 个数字(实测 `2026 年 11 月 17 日` 显示成 `20… 年 1 月 1 日`)。
     这里禁止收缩 + 不换行,宽度不足时整段换到下一行也不吃字。 */
  flex: none;
  white-space: nowrap;
}
/* 签名日期 年/月/日 三段空(纸面样式):年 4 位宽、月日 2 位宽,居中无边距。
   ⚠ 选择器必须写**两个类**:上面的 `.approval-sheet :deep(.as-cell-input){width:100%}` 编译后是
   (0,3,0),单个 `.q-date-in` 只有 (0,2,0) → 被它压成 width:100%,月/日 输入框撑满整行
   (即用户报的「编辑态间隔巨大」)。`.q-dy` 当年正是这么两个类绕开的;`.q-dm` 漏了,故单坏月/日。
   两个类 = (0,3,0) 与之打平,再靠源码顺序在后取胜(本块在 812 行之后)。
   2026-11-18:原 30/48px 装不下「11」「2026」(内边距 3px + 小号字)→ 用户看到被截断的数字,
   按「两位数字 + 内边距」重定:月日 42px、年份 66px;字体内边距收窄到 2px。 */
.q-date-in.q-dm,
.q-date-in.q-dy {
  flex: none;
  width: 42px;
}
.q-date-in.q-dy {
  width: 66px;
}
.q-sign-date :deep(.el-input__inner),
.q-dept-signline :deep(.el-input__inner) {
  text-align: center;
  padding: 0 2px;
  font-size: 12px;
}
/* 签名留白 = 5 个字符,与 .q-sign-val 同口径;只读态是空 span,靠 min-width 撑出同一格 */
.q-sign-name {
  display: inline-block;
  min-width: 90px;
}

.q-dept {
  display: flex;
}
.q-dept-name {
  width: 130px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px 8px;
  background: #eef7fd;
  color: #1f5fa8;
  font-size: 14px;
  border-right: 1px solid #c9c9c9;
  text-align: center;
  line-height: 1.5;
}
.q-dept-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.q-dept-sub {
  display: flex;
  flex-direction: column;
  padding: 3px 8px 4px;
}
.q-dept-sub + .q-dept-sub {
  border-top: 1px solid #c9c9c9;
}
.q-dept-sub-head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 1px 0 2px;
  font-size: 13.5px;
}
.q-dept-sub-label {
  color: #333;
  font-weight: 600;
}
.q-dept-sign {
  margin-left: auto;
  color: #333;
  /* 2026-12-15:部门会签子区标题行右侧的签名/日期改成真控件 —— 行内 flex,日期段复用
     .q-sign-date(不收缩不换行),签名输入框与只读 span 同宽 90px(同 .q-sign-val 口径)。 */
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
}
.q-dept-sign .q-sign-name.el-input {
  flex: none;
  width: 90px;
}
/* 部门意见行里的关联单据链接(2026-10-19 task 5:品质部意见 → 检验数据记录单号):
   跟在子区标题后面,蓝色可点;打印默认隐藏(带 .no-print)。 */
.q-doclink {
  color: #1f5fa8;
  font-size: 12.5px;
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}
.q-doclink:hover {
  text-decoration: underline;
}
/* 取值格(不良说明)里的关联单据链接(2026-12-03 图三「检验数据记录挂在不良说明那里」):
   贴在该格填写区下方、右对齐;只上屏、不打印(带 .no-print),不影响纸面高度与分页。 */
.q-value > .q-doclink {
  align-self: flex-end;
  margin-top: 2px;
}
/* 签名行落子区最下一行(原图);填写区 flex:1 撑开,margin-top:auto 兜底。
   flex 行布局容纳可填的 签名/年/月/日 输入框(不给 signKey/dateKey 时是纯文本,排布不变) */
.q-dept-signline {
  margin-top: auto;
  padding-top: 2px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  font-size: 13.5px;
  color: #333;
}
/* 部门会签行的签名输入框:与 .q-sign-name / .q-sign-val 同宽(5 个字符),编辑态与只读态对齐 */
.q-dept-signline .q-sign-name.el-input {
  flex: none;
  width: 90px;
}
/* 填写区撑满剩余高度:textarea 本体高度跟随。仅在**已由 flex 定高**的格子里生效
   (q-sub-h / q-col);高度不确定的容器里 100% 会退化,故不做全局注入,免得影响其它面板 */
.q-dept-sub.q-sub-h .as-fill-area :deep(.el-textarea__inner),
.q-value.q-col .as-fill-area :deep(.el-textarea__inner) {
  /* 2026-10-25:同样改为内容自适应 —— 锁 100% 会把换行后的长文本裁在框内。 */
  height: auto;
  min-height: 100%;
  overflow-y: hidden;
}

.q-signrow {
  display: flex;
  min-height: 44px;
  padding: 8px 10px;
  gap: 8px;
}
.q-signitem {
  display: flex;
  align-items: center;
  font-size: 14px;
  min-width: 0;
}
.q-signitem-label {
  color: #333;
  white-space: nowrap;
}
.q-signitem-input {
  width: 120px;
}
.q-signitem-val {
  flex: 1;
  min-height: 20px;
  border-bottom: 1px solid #333;
  margin: 0 6px;
  padding: 0 4px;
}

/* ═══ ④ 底部签名 ═══ */
.as-sign-row {
  display: flex;
  min-height: 54px;
}
.as-sign-pair {
  display: flex;
  /* 允许收缩到比内容更窄（否则长值会把整行撑破、或让相邻项吃不到宽度） */
  min-width: 0;
}
.as-sign-cell {
  /* 2026-11-13 用户口径「宽度不够填写数据自动换行，适配 A4 纸」——
     导出时纸面会被压到 A4 内容宽（733px）。此前这里是 `flex:none` + 内联 px 宽（202/150），
     完全不收缩 ⇒ 压窄后值区只剩几十像素，**「系统管理员」被挤成一字一行**（截图实测）。
     现在：允许收缩但保住最小可读宽度（min-width + 文字不换行），
     多余的空间缺口由 .as-sign-val 承担（它的 min-width 见下）。 */
  /* 2026-11-13 用户口径「调整为单行显示」：
     标签格在**窄排版**下要主动让宽给值区，否则值区只有 85px，「系统管理员」被折两行。
     做法：`flex-shrink` 放大（让收缩发生在标签上，而不是值区），并且下限压到文字宽（68px）。
     basis 由内联样式给（= 设计宽 202/150）。 */
  flex-grow: 0;
  flex-shrink: 8;
  min-width: 68px;
  white-space: nowrap;
  background: #29b8f0;
  color: #fff;
  font-size: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 8px;
  text-align: center;
}
/* 白底蓝字标签(如 申请立项日期 自定义) */
.as-sign-cell.white-shell {
  background: #fff;
  color: #1f5fa8;
}
/* 立项申请与检验数据记录同一组浅蓝标签色。长正文、只读值和客户参照都按内容撑开。 */
.as-panel-RD_APPROVAL .as-no,
.as-panel-RD_APPROVAL .as-name,
.as-panel-RD_APPROVAL .as-sign-cell {
  background: #eef6fe;
  color: #1f5fa8;
  font-weight: 600;
  align-items: center;
  padding-block: 4px;
}
.as-panel-RD_APPROVAL .as-fill-main,
.as-panel-RD_APPROVAL .as-fill-ref,
.as-panel-RD_APPROVAL .as-ro-text {
  flex: 1 0 auto;
}
.as-sign-val {
  /* 值区优先吃剩余宽度（grow 比标签格大很多），并在单行放得下时不换行 ——
     用户口径「调整为单行显示」（2026-11-13）：同一行里标签在左、值在右，值不折行。 */
  flex: 100 1 0%;
  /* 最小宽度 = 能放下 4 个中文字（约 64px）；再窄就会变成一字一行（2026-11-13 实测）。
     真装不下时由 .as-sign-row 溢出/换行处理，而不是把字竖排。 */
  min-width: 64px;
  display: flex;
  align-items: center;
  padding: 0 10px;
  min-height: 50px;
  overflow-wrap: anywhere;
  word-break: break-word;
}
</style>

<!-- 打印/导出整张文书:只保留文书纸张,隐藏布局菜单/侧栏/其它页面元素 -->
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
  /* ── 纸面宽度(2026-10-22 修「被分成两页 / 数据被省略」)────────────────────────────
   * 冻结自用户报障截图(特采申请单 YJ-QR-60 打印预览):供应商显示「江苏...」、
   * 采购单号显示「YJ-2...」,且整张单被切成两页。
   *
   * 根因(两条,同源):
   *   ① 版式是**按设计宽 938px 排的固定栅格**(见 docSheetConfigs「表体 447px → 纸面 938px,
   *      比例 2.098」:供应商列 flex:243 / 采购单号 338 / 产品名称 292 都是这个基准下的实测值);
   *   ② 而打印态这里把纸面压成 width:100%,A4 去掉 8mm 边距只剩 733px ⇒ 纸面被压缩到 78%。
   *   ⇒ 值区跟着缩窄(采购单号 338→264px),放不下的文字走 .as-ref-text 的
   *      `text-overflow:ellipsis + white-space:nowrap` 被截成「江苏...」;
   *   ⇒ 同时行内内容在窄格子里换行/撑高,整张纸从设计高 1340px 涨到约 1362px,
   *      超过 A4 可打印高 1062px ⇒ 被浏览器切成两页。
   *
   * 修法:**打印时让纸面按设计宽 938px 排版(不压缩、不换行),再交给浏览器整体等比缩放**。
   *   · 纸面定宽后,各值区回到设计宽度 ⇒ 文字放得下 ⇒ 不再出现省略号;
   *   · 行高回到设计值 ⇒ 纸面总高回到 ~1340px;
   *   · `zoom` 是「布局后再缩放」,浏览器会按缩放后的尺寸分页:
   *     733 / 938 = 78.15% ⇒ 1340 × 78.15% ≈ 1047px < 1062px 可打印高 ⇒ **一页放得下**。
   *   (不用 transform:scale —— 它不影响布局盒尺寸,分页仍按未缩放的 1340px 切,照样两页。)
   * 其它文书式面板(非固定宽)不受影响:它们本就没有 938px 设计基准,保持 width:100%。 */
  /* 手动缩放(2026-11-24)只服务屏幕:打印按设计纸宽另行计算。
     截图导出路径已把 clone 的 zoom 归 1;这里兜住用户直接按 Ctrl+P 的情况。
     ⚠ 品质系(body.approval-printing … :has(.q-vrows))另有更高的 !important 规则,不受本行影响。 */
  @media print {
    .approval-sheet { zoom: 1 !important; }
  }
  body.approval-printing .approval-sheet {
    visibility: visible !important;
    position: absolute !important;
    top: 0 !important;
    left: 0 !important;
    width: 100% !important;
    max-width: none !important;
    margin: 0 !important;
    border: 1px solid #8a8a8a !important;
    box-shadow: none !important;
  }
  /* ⚠ 只作用于**按 938px 设计基准排版的品质系表格单**(QC_* 八张 + 特采单等,见 docSheetConfigs
   *   「表体 447px → 纸面 938px」那段注释)。RD_APPROVAL / RD_PLAN 走 FIXED_SHEET_W=1242 的另一套
   *   基准,以及其余自适应宽面板,一律**不动** —— 否则会把 1242 的设计纸压成 938。
   *   判据用 qc 版式独有的网格结构 `.q-vrows`(左侧竖排「申请单位」字列 + 右侧 pairs 网格),
   *   RD 系列走的是 as-no/as-name 那一套,不会命中。 */
  /* 质量单据(938px 设计基准):
     · 没有 .q-vrows 的版式(试产材料使用申请单/异常分析/不合格报告等)—— 0.74 缩放进一页;
     · 有 .q-vrows 的版式(不合格品处理单等)—— 0.78(原一页基准),长章节允许自然分页。
     两条单独成规则,顺序:q-pairs 在前、q-vrows 在后(同时命中时以 vrows 为准)。
     RD_APPROVAL / RD_PLAN 走 1242px 另一套,不命中这两条。 */
  body.approval-printing .approval-sheet:has(.q-pairs) {
    width: 938px !important;
    max-width: none !important;
    flex: none !important;
    zoom: 0.78 !important;
  }
  /* 缩放比 = min(可打印宽 / 938, 可打印高 / 设计纸高)
     *   · 宽:733.2 / 938 = 78.2%
     *   · 高:设计纸高 1362px ⇒ 1062 / 1362 = 78.0%
     *   取 0.78 两者同时满足(宽 732 ≤ 733、高 1062 ≤ 1062,余量较紧故取 0.78 不多也不少)。
     * ⚠ 改任何行高都要重算本值 —— docSheetPrint.test.js 的「纸高不超可打印高」会挡住漏算。
     * ⚠ 2026-12-04:长正文(textarea 打印按内容撑高)会把纸面撑过一页 —— 这里不再强制
     *   「整张纸不可分页」(否则后半张被裁),改为允许自然分页;每个章节/部门意见/表头行
     *   各自 break-inside:avoid(见下面规则),不会把一段字切在两张纸上。 */
  body.approval-printing .approval-sheet:has(.q-vrows) {
    width: 938px !important;
    max-width: none !important;
    flex: none !important;
    zoom: 0.78 !important;
    break-inside: auto !important;
    page-break-inside: auto !important;
  }
  /* 表格式纸面（样品申请单 layout:'grid'，2026-11-06）：
   * 两张纸 1188/1220px，竖向 A4 只装得下 733px ⇒ 字会缩到 0.5 以下。
   * 由 PanelxList.printApprovalSheet 注入 `@page{size:A4 landscape}`（281mm ≈ 1062px）并把
   * --print-zoom 按横向可打印宽算好（1188 ⇒ 0.89、1220 ⇒ 0.87），这里只负责定宽 + 缩放 + 不截断。
   * ⚠ 纸宽走 --sg-print-w（内联在 .approval-sheet 上，由 sheetStyle 给），不写死 —— 两张纸宽度不同。 */
  body.approval-printing .approval-sheet:has(.sg-table) {
    width: var(--sg-print-w, 1188px) !important;
    max-width: none !important;
    flex: none !important;
    zoom: var(--print-zoom, 0.89) !important;
    break-inside: avoid !important;
    page-break-inside: avoid !important;
  }
  /* 表格式纸面：模板提示词只是**录入引导**（placeholder），打印件上必须留白 */
  body.approval-printing .approval-sheet .sg-table textarea::placeholder,
  body.approval-printing .approval-sheet .sg-table input::placeholder {
    color: transparent !important;
  }
  /* 打印态值区文字:**放不下就换行**,既不省略也不溢出(2026-10-28 修正)。
   * 演变记录(两次都被用户打回,留档避免再来一遍):
   *   ① 原本 `.as-ref-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`
   *      ⇒ 长供应商名被截成「江苏...」(用户报障一);
   *   ② 只把 ellipsis 关掉(overflow:visible + nowrap) ⇒ 文字放不下就**从格子左侧窜出去**
   *      压到「供应商」标签和隔壁列上(用户报障二「供应商窜出去了」);
   *   ③ 现在:white-space:normal + overflow-wrap:anywhere ⇒ 在格子内折行,高度由行高(min-height
   *      52/63px)容纳两行字,文字完整、不越界。
   * ⚠ 不能留着 nowrap —— 它一旦生效,上面的换行规则全被压掉(debug 实测 computedStyle 仍为 nowrap)。*/
  body.approval-printing .approval-sheet .as-ref-text {
    overflow: visible !important;
    text-overflow: clip !important;
    white-space: normal !important;
    overflow-wrap: anywhere !important;
  }
  /* 强制打印背景色(蓝底标签/序号列),否则浏览器打印默认丢弃背景 */
  body.approval-printing .approval-sheet,
  body.approval-printing .approval-sheet * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  /* 控件图标(下拉箭头/日历)不打印,输出与原版线条一致 */
  body.approval-printing .approval-sheet svg {
    display: none !important;
  }
  /* 阶段框标识(阶段N/隐藏/显示全部)仅为编辑标识,导出/打印不出现 */
  body.approval-printing .as-phase-title,
  body.approval-printing .as-phase-toggle,
  body.approval-printing .as-phase-restore {
    display: none !important;
  }
  /* 「已完成」角标属于办理状态,不进导出件 */
  body.approval-printing .as-phase-badge {
    display: none !important;
  }
  /* 没填过内容的阶段框不导出(整框 5 个字段全空) */
  body.approval-printing .as-phase[data-filled="0"] {
    display: none !important;
  }
  /* 🔴 打印时文本域必须按内容撑高(2026-12-04 用户口径「存在滚动条的内容，打印要显示完全」):
     章节正文/部门意见/备注都是固定 rows(3/2 行)的 textarea —— 网页上滚动能看全,
     但打印时浏览器只印**可见区**,滚动条还会一起印上纸,后面的内容直接丢失
     (实测不合格品处理单「问题描述」478 字只印前 3 行,取证见 tools/archive/_qc-paper-audit-20261204/)。
     `field-sizing: content` 让文本域在打印布局里按内容长高;纸面总高随之变化,
     超出一页时正常分页(页内各 section 用 break-inside:avoid 保持不拆段)。
     ⚠ 不依赖 body.approval-printing 再写一条:Ctrl+P 也要生效。 */
  .approval-sheet textarea {
    field-sizing: content !important;
    height: auto !important;
    appearance: none !important;
    -webkit-appearance: none !important;
    min-height: 0 !important;
    max-height: none !important;
    overflow: visible !important;
    border: none !important;
    box-shadow: none !important;
    outline: none !important;
    background: transparent !important;
    padding: 0 !important;
  }
  /* 表头长值格(textarea)打印改文字层:内容全量换行,且不印控件边框 */
  body.approval-printing .approval-sheet .q-print-src {
    display: none !important;
  }
  body.approval-printing .approval-sheet .q-print-text {
    display: inline-block !important;
    width: 100%;
    white-space: pre-wrap !important;
    word-break: break-word !important;
    overflow-wrap: anywhere !important;
  }
  /* 长正文把纸面撑过一页时按块分页:章节/部门意见/表头行各自不拆,避免一行字被切在两张纸上 */
  .approval-sheet .q-section,
  .approval-sheet .q-dept,
  .approval-sheet .q-pairs {
    break-inside: avoid;
    page-break-inside: avoid;
  }
  @page {
    margin: 8mm;
  }
}

/* ═══ 2026-12-12 用户口径：立项申请表草稿态正文「字体颜色太淡」 ═══
 *   根因：可编辑格是 Element 输入框，文字沿用它的默认色 #606266；而纸面其它文字（标签、只读态
 *   的 .as-fill、信息表值）都是 #222 ⇒ 草稿态一填就比周围浅一档，看着像"没填进去"。
 *   这里把本面板**可编辑文字**统一到纸面墨色 #222（占位提示色不动，仍是浅灰 —— 那是"没填"的信号）。
 *   只挂 .as-panel-RD_APPROVAL，其它 DocSheet 面板（项目实施计划等）一个像素都不动。
 */
/* 两类输入容器都要覆盖（实测 2026-12-12）：
 *   · 单行/参照格 = .as-cell-input；
 *   · 大段正文格（立项背景/项目开发目标…）= .as-fill-input + .as-fill-area，
 *     漏掉这一类时"背景/目标"两块仍然发灰 —— 那正是用户截图里最显眼的两块。 */
.as-panel-RD_APPROVAL .as-cell-input .el-input__inner,
.as-panel-RD_APPROVAL .as-cell-input .el-textarea__inner,
.as-panel-RD_APPROVAL .as-fill-input .el-input__inner,
.as-panel-RD_APPROVAL .as-fill-input .el-textarea__inner,
.as-panel-RD_APPROVAL .as-cell-input .el-select__selected-item,
.as-panel-RD_APPROVAL .as-cell-input .el-select__placeholder.is-transparent {
  color: #222;
}
</style>








