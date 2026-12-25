<!-- WorkOrderTraceDialog.vue — 工单详情 · 追溯(2026-10-05 抽成共用组件)
     用户口径:「工单详情和追溯放在一起,以工单排产里的追溯为基座」+「在生产工单页也要能这样查看,不是跳转过去」。
     ⇒ 本组件 = **唯一实现**,工单排产页与生产工单页各挂一次(原地打开,不跳转)。
     内容:头 + 工序进度(按该工单工艺路线的步骤条)+ 流转时间线 + 调拨轨迹 + 排产/完工/入库/领料 + 父子单血缘。
     数据:只读 —— /px/scheduleBoard/trace(头/时间线/轨迹/各段) + /px/processTask/detail(工序进度)。
     可撤回:删组件 + 去掉两处引用即回滚(不写任何业务数据)。 -->
<template>
  <el-dialog :model-value="modelValue" :title="tt('工单详情 · 追溯')" width="92%" top="4vh" append-to-body
             @update:model-value="(v) => emit('update:modelValue', v)">
    <template v-if="trace">
      <div class="wb-trace-head">
        <span class="wb-trace-no">{{ trace['头']?.['加工单号'] || code }}</span>
        <span class="wb-tag" :class="trace['头']?.['单据状态'] === '已审核' ? 'open' : 'closed'">{{ trace['头']?.['单据状态'] }}</span>
        <span v-if="trace['头']?.['结案'] === 'Y'" class="wb-tag off-line">{{ tt('已结案') }}</span>
        <!-- 行级口径(2026-10-15 用户报障「同工单号不同行号显示了之前的数据」):把"看的是哪一行/哪一批"
             摆在最显眼处;未传行 id 时口径=整单,提示用户点行上的追溯。 -->
        <span v-if="trace['头']?.['工单行号']" class="wb-tag wb-tag-line">{{ tt('工单行号') }} {{ trace['头']?.['工单行号'] }}</span>
        <span v-if="trace['头']?.['批次号']" class="wb-tag wb-tag-line">{{ tt('批次号') }} {{ trace['头']?.['批次号'] }}</span>
        <span class="wb-trace-scope">{{ tt('追溯口径') }}：{{ tt(trace['头']?.['追溯口径'] || '整单') }}</span>
      </div>
      <div class="wb-trace-desc">
        <span>{{ tt('产品') }}: {{ trace['头']?.['产品编码'] }} {{ trace['头']?.['产品名称'] }}</span>
        <span>{{ tt('规格型号') }}: {{ trace['头']?.['规格型号'] || '-' }}</span>
        <span>{{ tt('客户') }}: {{ trace['头']?.['客户'] || '-' }}</span>
        <span>{{ tt('客户订单号') }}: {{ trace['头']?.['客户订单号'] || '-' }}</span>
        <span>{{ tt('订单行号') }}: {{ trace['头']?.['订单行号'] ?? '-' }}</span>
        <span>{{ tt('批号') }}: {{ trace['头']?.['批号'] || '-' }}</span>
        <span>{{ tt('生产线') }}: {{ trace['头']?.['生产线'] || tt('未排产') }}</span>
        <span>{{ tt('排产数量') }}: {{ num(trace['头']?.['排产数量']) }}</span>
        <span>{{ tt('入库数量') }}: {{ num(trace['头']?.['入库数量']) }}</span>
        <span>{{ tt('余量') }}: {{ num(trace['头']?.['余量']) }}</span>
      </div>

      <!-- 工序进度:按该工单**工艺路线**渲染的步骤条 -->
      <div v-if="prog" class="wb-trace-block">
        <div class="wb-block-title">
          {{ tt('工序进度') }}
          <!-- 口径胶囊(2026-10-15 步2):每段标题旁标明「按工单行」/「整单」,与口径说明一致,
               避免再出现"行6 的界面显示出 行7 的 56000"那种误读 -->
          <span class="wb-tag-line" style="margin-left: 6px">{{ tt('按工单行') }}</span>
          <span v-if="prog['追溯口径'] === '按工单行'" class="wb-tag-line" style="margin-left: 4px">
            {{ tt('工单行号') }} {{ prog['工单行号'] ?? '-' }} ｜ {{ tt('批次号') }} {{ prog['批次号'] || '-' }}
          </span>
          <span class="wb-trace-sub" style="display: inline; margin-left: 8px">
            {{ tt('工艺路线') }}: {{ prog['表头']?.['工艺路线'] || '-' }}
            ｜ {{ tt('计划数量') }}: {{ num(prog['计划合计']) }}
            ｜ {{ tt('产出') }}: {{ num(prog['产出']) }}（{{ num(prog['表头']?.['进度']) }}%）
            <span v-if="prog['当前工序']">｜ {{ tt('当前工序') }}: {{ tt(prog['当前工序']) }}</span>
            <span v-else>｜ {{ tt('未开工') }}</span>
          </span>
        </div>
        <!-- 步骤状态按**每道工序自己的完成度**着色(2026-10-05 用户口径:未完成/已完成不能同色):
             已完工/超产=绿(success) / 进行中=黑(process) / 未开始=灰(wait);完成量同时显示 x/计划量。
             🔴 2026-11-03 修(用户报障「明明写着蓝=进行中,实际显示是黑色」):Element Plus 的
                el-step `is-process` 取色是 `--el-text-color-primary` = #303133(深黑),**不是**蓝;
                蓝(#409eff)只用于 `is-finish`。以前图例写「蓝=进行中」与真实渲染不符 ⇒ 图例改为「黑=进行中」
                (口径以实际渲染为准,不改组件默认配色)。
             🔴 2026-10-16 修(用户报障「报工超过所需要的量已完成却不会变色」):
               后端状态是**四态**(已完工 / 超产 / 进行中 / 未开始),这里原来只映射三态 ——
               `超产` 落进 else 分支被判成 wait(灰),于是 161/160 这种"做完且超了"的工序显示为未开始。
               现改读后端给的 **已完成** 布尔(超产/已完工都在后端一处判定),不再靠前端比对状态字面量。 -->
        <el-steps :active="Number(prog['已完成步骤数'] || 0)" align-center finish-status="success">
          <el-step v-for="s in (prog['工序步骤'] || [])" :key="s['工序']" :title="tt(s['工序'])"
                   :status="stepStatus(s)"
                   :description="`${num(s['完工量'])}/${num(s['计划量'])}` + (s['报工单数'] ? `（${s['报工单数']}${tt('单')}）` : '') + (s['待审量'] ? ` ${tt('待审')} ${num(s['待审量'])}` : '')" />
        </el-steps>
        <div class="wb-trace-sub">
          {{ tt('绿=已完工') }} ｜ {{ tt('黑=进行中') }} ｜ {{ tt('灰=未开始') }}（{{ tt('工序进度') }}）
          <span v-if="(prog['工序步骤'] || []).some((s) => s['待审量'])">｜ {{ tt('待审=草稿报工未审核,只算已开始(黑),不计入产出与转序') }}</span>
        </div>
        <div v-if="!(prog['工序步骤'] || []).length" class="wb-trace-sub">{{ tt('该工单还没有工序进度') }}</div>
      </div>

      <div class="wb-trace-block">
        <div class="wb-block-title">{{ tt('流转时间线') }}<span class="wb-scope-cap" :class="capsule('流转时间线')">{{ tt(scopeOf('流转时间线')) }}</span></div>
        <div class="wb-trace-sub">
          {{ tt('按钮留痕 2026-10-15 起带「工单行号」(yj_usage_log.工单行号)⇒ 按行看时只出本行的操作;') }}
          {{ tt('结案等工单级动作、以及 2026-10-15 前没有行键的老留痕,按「整单」显示(每条都标了范围,不会混着看不出)') }}
        </div>
        <el-table :data="trace['时间线']" size="small" border max-height="180">
          <el-table-column :label="tt('步骤')" prop="步骤" width="140" />
          <el-table-column :label="tt('操作人')" prop="操作人" width="140" />
          <el-table-column :label="tt('时间')" prop="时间" min-width="160" />
          <el-table-column :label="tt('范围')" prop="范围" width="130" />
          <el-table-column :label="tt('工单行号')" prop="工单行号" width="90" />
        </el-table>
      </div>

      <!-- 调拨轨迹(9.29 批次②):每次调拨一行,撤销的也留痕(状态列区分)。
           行级收敛(2026-10-15 步1):按 wo_transfer_log.plang_id 过滤;老记录没有行号只能在整单口径显示 -->
      <div v-if="(trace['调拨轨迹'] || []).length" class="wb-trace-block">
        <div class="wb-block-title">{{ tt('调拨轨迹') }}<span class="wb-scope-cap" :class="capsule('调拨轨迹')">{{ tt(scopeOf('调拨轨迹')) }}</span></div>
        <el-table :data="trace['调拨轨迹']" size="small" border max-height="180">
          <el-table-column :label="tt('时间')" prop="时间" width="140" />
          <el-table-column :label="tt('从生产线')" prop="从生产线" width="110" />
          <el-table-column :label="tt('从车间')" prop="从车间" width="110" />
          <el-table-column :label="tt('到生产线')" prop="到生产线" width="110" />
          <el-table-column :label="tt('到车间')" prop="到车间" width="110" />
          <el-table-column :label="tt('数量')" prop="数量" width="85" align="right" />
          <el-table-column :label="tt('原因')" prop="原因" min-width="120" show-overflow-tooltip />
          <el-table-column :label="tt('操作人')" prop="操作人" width="90" />
          <el-table-column :label="tt('状态')" prop="状态" width="80" />
          <el-table-column :label="tt('撤销人')" prop="撤销人" width="90" />
          <el-table-column :label="tt('撤销时间')" prop="撤销时间" width="140" />
        </el-table>
        <div v-if="scopeOf('调拨轨迹') === '按工单行'" class="wb-trace-sub">
          {{ tt('只显示本行的调拨;2026-10-15 之前的老记录没有工单行键,只在「整单」口径里出现(不回填、不猜)') }}
        </div>
      </div>

      <div class="wb-trace-block">
        <div class="wb-block-title">{{ tt('排产数据') }}<span class="wb-scope-cap" :class="capsule('排产数据')">{{ tt(scopeOf('排产数据')) }}</span></div>
        <el-table :data="trace['排产数据']" size="small" border max-height="180">
          <el-table-column :label="tt('生产线')" prop="生产线" width="110" />
          <el-table-column :label="tt('排产数量')" prop="排产数量" width="90" align="right" />
          <el-table-column :label="tt('需求数量')" prop="需求数量" width="90" align="right" />
          <el-table-column :label="tt('入库数量')" prop="入库数量" width="90" align="right" />
          <el-table-column :label="tt('余量')" prop="余量" width="80" align="right" />
          <el-table-column :label="tt('计划开工日')" prop="计划开工日" width="100" />
          <el-table-column :label="tt('工序交期')" prop="工序交期" width="100" />
          <el-table-column :label="tt('生产状态')" prop="生产状态" width="90" />
        </el-table>
      </div>

      <div class="wb-trace-block">
        <div class="wb-block-title">{{ tt('完工数据') }}<span class="wb-scope-cap" :class="capsule('完工数据')">{{ tt(scopeOf('完工数据')) }}</span></div>
        <el-table :data="trace['完工数据']" size="small" border max-height="160" :empty-text="tt('暂无报工')">
          <el-table-column :label="tt('工序')" min-width="120">
            <!-- 工序名是字典值(混料/成型/…)⇒ 与上方步骤条同口径走 tt(),英文态不留中文 -->
            <template #default="{ row }">{{ row['工序'] ? tt(row['工序']) : '-' }}</template>
          </el-table-column>
          <!-- 工序口径换算(2026-11-15 用户口径「工序的数据应该是换算后的数量,因为工单工序存在换算机制」):
               「计划数量」= 该道自己的计划量 = 排产数量 × 该道换算率(与上方工序进度同一条算式),
               把「换算率」摆出来才看得出为什么成型计划 25 而整单排产是 50。各行/各道率不一致时后端回空串 ⇒ 显示 '-' -->
          <el-table-column :label="tt('换算率')" width="90" align="right">
            <template #default="{ row }">{{ row['换算率'] === '' || row['换算率'] == null ? '-' : num(row['换算率']) }}</template>
          </el-table-column>
          <el-table-column :label="tt('计划数量')" prop="计划数量" width="100" align="right" />
          <!-- 完成数量只算**已审核**(2026-11-15,与工序进度「完工量」同源);草稿单列到「待审数量」,
               不再把草稿混进完成数、也不再出现"完成 10 / 状态已审核"却与工序进度 0 打架 -->
          <el-table-column :label="tt('完成数量')" prop="完成数量" width="100" align="right" />
          <el-table-column :label="tt('待审数量')" width="100" align="right">
            <template #default="{ row }">{{ Number(row['待审数量'] || 0) ? num(row['待审数量']) : '-' }}</template>
          </el-table-column>
          <!-- 单据状态三态(含草稿/已审核/草稿),值走 tt():en/ja 等语言下与其它状态列一致 -->
          <el-table-column :label="tt('单据状态')" prop="单据状态" width="90">
            <template #default="{ row }">{{ row['单据状态'] ? tt(row['单据状态']) : '-' }}</template>
          </el-table-column>
          <el-table-column :label="tt('报工人')" prop="报工人" width="120" />
          <el-table-column :label="tt('报工时间')" prop="报工时间" width="150" />
        </el-table>
        <div class="wb-trace-sub">
          {{ tt('计划数量') }} = {{ tt('排产数量') }} × {{ tt('换算率') }}
          ｜ {{ tt('完成数量') }} = {{ tt('已审核') }}
          ｜ {{ tt('待审数量') }} = {{ tt('草稿') }}
        </div>
        <div class="wb-trace-sub">
          {{ tt('入库单据') }}（{{ (trace['入库单据'] || []).length }}）
          <span class="wb-scope-cap" :class="capsule('入库单据')">{{ tt(scopeOf('入库单据')) }}</span>
        </div>
        <el-table :data="trace['入库单据']" size="small" border max-height="180" :empty-text="tt('暂无入库')">
          <el-table-column :label="tt('入库单号')" prop="单据编号" width="170" />
          <el-table-column :label="tt('单据日期')" prop="单据日期" width="100" />
          <el-table-column :label="tt('入库类别')" prop="入库类别" width="110" />
          <!-- 2026-11-13 多批次:一张入库单可有多条明细行,每行一个完工日批次(批号+实收数量) -->
          <el-table-column :label="tt('批次号')" prop="批次号" width="110" />
          <el-table-column :label="tt('实收数量')" prop="实收数量" width="100" align="right" />
          <el-table-column :label="tt('产品编码')" prop="产品编码" width="130" show-overflow-tooltip />
          <el-table-column :label="tt('产品名称')" prop="产品名称" min-width="150" show-overflow-tooltip />
          <el-table-column :label="tt('单据状态')" prop="单据状态" width="90" />
          <el-table-column :label="tt('工单行号')" prop="工单行号" width="90" align="right">
            <template #default="{ row }">{{ row['工单行号'] ?? '-' }}</template>
          </el-table-column>
          <el-table-column :label="tt('收敛口径')" prop="收敛口径" width="110" />
          <el-table-column :label="tt('经手人')" prop="经手人" width="110" />
          <el-table-column :label="tt('备注')" prop="备注" min-width="120" />
        </el-table>
      </div>

      <!-- 质检段(2026-10-14 用户口径「工单结束要能对上成品检验单」):三类工序检验单 + 应检/已检/缺检汇总。
           成型 CX / 切炭 QT / 组装成品 ZJ 由**报工审核**自动出单;混料/装箱不出单 ⇒ 应检只看这三道。
           单据状态/结论等值:状态是数据键(中文原样),结论是显示值(走 tt)。 -->
      <div class="wb-trace-block">
        <div class="wb-block-title">
          {{ tt('质检数据') }}
          <span class="wb-scope-cap" :class="capsule('质检数据')">{{ tt(scopeOf('质检数据')) }}</span>
          <span class="wb-trace-sub" style="display: inline; margin-left: 8px">
            {{ tt('应检工序') }}: {{ ops(trace['质检汇总']?.['应检工序']) }}
            ｜ {{ tt('已检工序') }}: {{ ops(trace['质检汇总']?.['已检工序']) }}
            ｜ {{ tt('缺检工序') }}: {{ ops(trace['质检汇总']?.['缺检工序']) }}
            ｜ {{ tt('检验单数') }}: {{ trace['质检汇总']?.['检验单数'] ?? 0 }}
            ｜ {{ tt('结论') }}: {{ tt(trace['质检汇总']?.['结论'] || '-') }}
          </span>
        </div>
        <el-table :data="trace['质检数据'] || []" size="small" border max-height="200" :empty-text="tt('暂无检验单')">
          <el-table-column :label="tt('检验单号')" prop="检验单号" width="150" />
          <el-table-column :label="tt('检验类型')" prop="检验类型" width="110">
            <!-- 值来自后端(首件检验/制程检验/组装成品检验),必须走 tt():en/ja 等语言下同列显示译名 -->
            <template #default="{ row }">{{ row['检验类型'] ? tt(row['检验类型']) : '-' }}</template>
          </el-table-column>
          <el-table-column :label="tt('工序')" prop="工序" width="80" />
          <el-table-column :label="tt('单据状态')" prop="单据状态" width="90" />
          <el-table-column :label="tt('总结论')" prop="总结论" width="90" />
          <el-table-column :label="tt('送检数量')" prop="送检数量" width="95" align="right" />
          <el-table-column :label="tt('检验数量')" prop="检验数量" width="95" align="right" />
          <el-table-column :label="tt('合格数量')" prop="合格数量" width="95" align="right" />
          <el-table-column :label="tt('不合格数量')" prop="不合格数量" width="100" align="right" />
          <el-table-column :label="tt('检验员')" prop="检验员" width="90" />
          <el-table-column :label="tt('检验日期')" prop="检验日期" width="100" />
          <el-table-column :label="tt('批次号')" prop="批次号" width="120" show-overflow-tooltip />
          <el-table-column :label="tt('报工单号')" prop="报工单号" width="140" show-overflow-tooltip />
          <el-table-column :label="tt('处理方式')" prop="处理方式" min-width="140" show-overflow-tooltip />
          <el-table-column :label="tt('下游单号')" prop="下游单号" width="140" show-overflow-tooltip />
        </el-table>
        <div class="wb-trace-sub">
          {{ tt('首件检验单与出货检验（功能）在建工单时生成，组装出出货检验（表观）；切炭/混料/装箱不出检验单') }}
        </div>
      </div>

      <div v-if="Array.isArray(trace['领料进度'])" class="wb-trace-block">
        <div class="wb-block-title">{{ tt('领料进度') }}<span class="wb-scope-cap" :class="capsule('领料进度')">{{ tt(scopeOf('领料进度')) }}</span></div>
        <WorkOrderPickTrace :rows="trace['领料进度']" />
      </div>

      <div class="wb-trace-block">
        <div class="wb-block-title">{{ tt('领料数据') }}<span class="wb-scope-cap" :class="capsule('领料数据')">{{ tt(scopeOf('领料数据')) }}</span></div>
        <div class="wb-trace-sub">{{ tt('下表列出出库单明细。未注明工单行号的历史单据按整单显示。') }}</div>
        <el-table :data="trace['领料数据']" size="small" border max-height="180" :empty-text="tt('暂无领料')">
          <el-table-column :label="tt('领料单号')" prop="领料单号" width="170" />
          <el-table-column :label="tt('领料日期')" prop="领料日期" width="100" />
          <el-table-column :label="tt('范围')" prop="范围" width="130">
            <template #default="{ row }">{{ tt(row.范围) }}</template>
          </el-table-column>
          <el-table-column :label="tt('单据状态')" prop="单据状态" width="90">
            <template #default="{ row }">{{ tt(row.单据状态) }}</template>
          </el-table-column>
          <el-table-column :label="tt('材料编码')" prop="材料编码" width="120" show-overflow-tooltip />
          <el-table-column :label="tt('材料名称')" prop="材料名称" min-width="140" show-overflow-tooltip />
          <el-table-column v-if="trace['领料数据']?.some(r => r.替代规则ID)" :label="tt('原物料编号')" prop="原物料编号" width="130" show-overflow-tooltip />
          <el-table-column :label="tt('规格型号')" prop="规格型号" width="110" show-overflow-tooltip />
          <el-table-column :label="tt('单位')" prop="单位" width="55" />
          <el-table-column :label="tt('数量')" prop="数量" width="90" align="right" />
          <el-table-column :label="tt('批号')" prop="批号" width="110" />
        </el-table>
      </div>

      <!-- 血缘(切单父子):追溯原有口径;行级收敛(2026-10-15 步3)后按**本行**的父子关系 -->
      <div v-if="(trace['父工单'] || []).length || (trace['子工单'] || []).length" class="wb-trace-block">
        <div class="wb-block-title">{{ tt('血缘') }}<span class="wb-scope-cap" :class="capsule('血缘')">{{ tt(scopeOf('血缘')) }}</span></div>
        <el-table v-if="(trace['父工单'] || []).length" :data="trace['父工单']" size="small" border>
          <el-table-column :label="tt('父工单')" prop="工单号" width="160" />
          <el-table-column :label="tt('工单行号')" prop="工单行号" width="90" align="right" />
          <el-table-column :label="tt('排产数量')" prop="排产数量" width="100" align="right" />
          <el-table-column :label="tt('拆分序号')" prop="拆分序号" width="90" align="right" />
        </el-table>
        <el-table v-if="(trace['子工单'] || []).length" :data="trace['子工单']" size="small" border style="margin-top:6px">
          <el-table-column :label="tt('子工单')" prop="工单号" width="160" />
          <el-table-column :label="tt('工单行号')" prop="工单行号" width="90" align="right" />
          <el-table-column :label="tt('排产数量')" prop="排产数量" width="100" align="right" />
          <el-table-column :label="tt('状态')" prop="状态" width="90" />
        </el-table>
        <div v-if="(trace['家族清单'] || []).length" class="wb-trace-sub">
          {{ tt('家族(按根行聚合)') }}：{{ tt('根工单号') }} {{ trace['家族汇总']?.['根工单号'] || '-' }}
          ｜ {{ tt('张数') }} {{ trace['家族汇总']?.['张数'] ?? 0 }}
          ｜ {{ tt('计划数量合计') }} {{ num(trace['家族汇总']?.['计划数量合计']) }}
          ｜ {{ tt('入库数量合计') }} {{ num(trace['家族汇总']?.['入库数量合计']) }}
        </div>
        <el-table v-if="(trace['家族清单'] || []).length" :data="trace['家族清单']" size="small" border max-height="200" style="margin-top:6px">
          <el-table-column :label="tt('工单号')" prop="工单号" width="170" />
          <el-table-column :label="tt('工单行号')" prop="工单行号" width="90" align="right" />
          <el-table-column :label="tt('批次号')" prop="批次号" width="110" />
          <el-table-column :label="tt('是否切单')" prop="是否切单" width="90" />
          <el-table-column :label="tt('源工单号')" prop="源工单号" width="160" />
          <el-table-column :label="tt('根工单号')" prop="根工单号" width="160" />
          <el-table-column :label="tt('计划数量')" prop="计划数量" width="100" align="right" />
          <el-table-column :label="tt('入库数量')" prop="入库数量" width="100" align="right" />
          <el-table-column :label="tt('生产线')" prop="生产线" width="110" />
          <el-table-column :label="tt('状态')" prop="状态" width="90" />
        </el-table>
      </div>
    </template>
    <el-alert v-else-if="failed" type="error" :closable="false" :title="tt('工单追溯加载失败')">
      <el-button size="small" @click="load">{{ tt('重试') }}</el-button>
    </el-alert>
    <div v-else class="wb-trace-sub">{{ tt('加载中…') }}</div>
  </el-dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import request from '@core/request'
import { unwrapStrict } from '@core/panel-engine'
import { tt } from '@/i18n'
import WorkOrderPickTrace from './WorkOrderPickTrace.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  code: { type: String, default: '' },
  /** 工单行id(plang.id)—— 追溯**必须**带它:同工单号可有多行/多批次,只按单号取会把别的行的数据带进来
   *  (2026-10-15 用户报障)。不传=整单口径(后端会在「头.追溯口径」里标注)。 */
  行id: { type: [Number, String], default: null },
})
const emit = defineEmits(['update:modelValue'])
const trace = ref(null)
const prog = ref(null)
const num = (v) => { const n = Number(v || 0); return n ? n.toFixed(2).replace(/\.?0+$/, '') : '0' }
/** 工序名数组 → 显示串(逐项过 tt,空则 '-') */
const ops = (arr) => (arr || []).map((x) => tt(x)).join(' / ') || '-'
/** 某段的口径(「按工单行」/「整单」):后端「分段口径」为准(2026-10-15 步2),
 *  取不到时按整体口径兜底 —— 每段标题旁的胶囊与下方口径说明必须一致,不能各说各话。 */
function scopeOf(seg) {
  return trace.value?.['分段口径']?.[seg] || trace.value?.['头']?.['追溯口径'] || '整单'
}
/** 胶囊配色:按工单行=蓝(收敛到行) / 整单=灰(如实告知没行键) */
function capsule(seg) { return scopeOf(seg) === '按工单行' ? 'by-row' : 'whole' }

/**
 * 工序步骤 → el-step 状态(2026-10-16)。
 * 后端状态是**四态**:已完工 / 超产 / 进行中 / 未开始。原先前端只映射三态,
 * `超产` 落进 else 被判成 wait(灰)⇒「报工 161/160 已完成却不变绿」。
 * 现在**以后端 `已完成` 布尔为准**(超产=完成 只在后端一处判定),并保留字面量兜底,
 * 使前端在拿到旧版后端返回时也不会把"超产"误判成未开始。
 */
function stepStatus(s) {
  if (s?.['已完成'] === true) return 'success'
  const st = String(s?.['状态'] || '')
  if (st === '已完工' || st === '超产') return 'success'
  // 兜底:状态缺失时按数量判(完工量已达计划量即视为完成)
  if (!st) {
    const plan = Number(s?.['计划量'] || 0)
    if (plan > 0 && Number(s?.['完工量'] || 0) >= plan) return 'success'
  }
  if (st === '进行中' || Number(s?.['待审量'] || 0) > 0) return 'process'
  return 'wait'
}

// 切换工单或关闭时使旧请求失效，避免把上一行的领料数据放到新工单下。
let generation = 0
const failed = ref(false)
async function load() {
  const id = ++generation
  if (!props.modelValue) return
  const no = props.code
  trace.value = null
  prog.value = null
  failed.value = !no
  if (!no) return
  try {
    const rowId = props.行id === '' || props.行id === null || props.行id === undefined ? undefined : props.行id
    const [t, p] = await Promise.all([
      request.post('/px/scheduleBoard/trace', { 工单号: no, 工单行id: rowId }).then(unwrapStrict),
      // ⚠ 工序进度也必须带行 id(2026-10-10 用户实测:不带行 id 时表头计划=Σ全工单(16945)、
      //   报工量取全工单(把行7 的 56000 算到行6 头上);后端 detail(工单号, 行id) 按行收敛。
      request.post('/px/processTask/detail', { 工单号: no, 工单行id: rowId }).catch(() => ({ data: null })),
    ])
    if (id !== generation) return
    if (!t?.头) { failed.value = true; return }
    trace.value = t
    prog.value = p?.data || null
  } catch {
    if (id === generation) failed.value = true
  }
}
watch(() => [props.modelValue, props.code, props.行id], load, { immediate: true })
</script>

<style scoped>
.wb-trace-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
/* 行级口径标识(2026-10-15):行号/批次胶囊 + 右侧口径 + 下方一段口径说明 */
.wb-tag-line { background: #eef6ff; color: #1e6fb8; border: 1px solid #b9d8f5; border-radius: 10px; padding: 1px 8px; font-size: 12px; }
.wb-trace-scope { font-size: 12px; color: #606266; margin-left: auto; }
/* 2026-10-16:原「口径说明」长段落(.wb-trace-scope-line)按用户口径**从界面移除** ——
   每段标题旁的口径胶囊(.wb-scope-cap)已足够说明"这段是按行还是整单",整段文字反而压住头部。
   后端 trace() 仍返回「口径说明」字段(归档回归探针 _verify-wo-row-scope 等按它断言),此处不再渲染。 */
.wb-trace-no { font-size: 16px; font-weight: 700; color: #1e6fb8; }
.wb-trace-desc { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 12px; color: #606266; background: #fdf6ec; border: 1px solid #f5dab1; border-radius: 4px; padding: 8px 10px; margin-bottom: 10px; }
.wb-trace-block { margin-bottom: 12px; }
.wb-trace-block .wb-block-title { display: block; border-left: 3px solid #1e6fb8; padding-left: 8px; margin-bottom: 6px; font-weight: 600; font-size: 13px; color: #303133; }
/* 分段口径胶囊(2026-10-15 步2):按工单行=蓝(已收敛) / 整单=灰(如实告知无行键) */
.wb-scope-cap { display: inline-block; margin-left: 6px; padding: 0 7px; border-radius: 9px; font-size: 11px; font-weight: 400; vertical-align: middle; }
.wb-scope-cap.by-row { background: #eef6ff; color: #1e6fb8; border: 1px solid #b9d8f5; }
.wb-scope-cap.whole { background: #f4f4f5; color: #909399; border: 1px solid #e0e0e2; }
.wb-trace-sub { font-size: 12px; color: #909399; margin: 6px 0 4px; }
</style>
