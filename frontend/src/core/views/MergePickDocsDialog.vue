<!-- MergePickDocsDialog.vue — 「合单生单 · 选单」弹窗(2026-11-24 用户口径,2026-11-28 按金蝶式明细行改版)

     【用户原话】
       「和单生单添加一个弹窗选择,不再是勾选了,而是点击合单生单弹出一个窗口,这个窗口可以选择单据,
        选择单据后,加入到现在的合单生单页面。然后又删除按钮,可以删除掉不需要单据的明细。也可以重新添加,
        在合单生单页面多一个选择单据的按钮,选择后单据明细会添加进来,已经有的明细就只补没有的就行。
        参考金蝶erp选单的设计逻辑。」

     【2026-11-28 客户口径·本次改版】
       「客户反馈物料罗列在一起,不好看是总共有哪些物料,改成和金蝶一样,一个单据,多个物料分行罗列出来。」+ 截图红框
       ⇒ 原来一张单一行、物料挤在一格里拼成「M2-D胶粉、M3-D胶粉」(还只显示前两个),看不出这张单到底有哪些物料。
         现在改成金蝶选单的样子:**一张单占一组行,组内一行一个物料**(单据编号/日期/供应商/行数/状态 用
         合并单元格纵向覆盖这一组的每一行),每行各自带 行号 / 物料编码 / 物料名称 / 规格型号 / 单位 / 数量 /
         金蝶未入库(2026-12-02 起,原「剩余数量」列改成显示金蝶未入库数量,见下)。
         ⇒ 勾选仍是**按单据**(勾一格 = 这张单的全部明细;逐行勾选不是这套流程的语义:
            合单页面才是按行挑的,那里有行级勾选与数量)。

     【在本流程里的位置】
       ① 采购订单列表 → 点「合单生单」→ **本弹窗**(选单)→ 确定 → 打开合单页面(GenerateLinesDialog,merge);
       ② 合单页面里再点「选择单据」→ 还是本弹窗 → 确定 → 只把**还没加入的明细行**补进合单页面。
       金蝶口味的要点:只列**已审核**且**还有未送数量**的源单(服务端 /px/voucherFlow/sources 已按此过滤)、
       勾选即选单、**同一供应商**才能合(勾了第一张就把列表收窄到这一家,不是把别家涂灰)。

     【状态列(客户 2026-11-28 追问「可加入表达什么,还有别的状态吗」)】
       · 可加入     = 服务端已放行的候选(已审核 + 这单里还有未送量/超送额度),且它的明细**一条都不在**合单页面上;
       · 部分已添加 = 它的明细**有一部分**已经在合单页面上(通常是从合单页面删掉了几行,再选回来补);
       · 已添加     = 它的明细**全部**已经在合单页面上(此时再选不会重复加,只会提示"无需重复添加")。
       其余状态(未审核 / 已关闭作废 / 已全部送完且超送额度用尽 / 别家供应商)**根本不进这张列表**,
       所以列表里看不到它们 —— 这不是漏了状态,而是服务端选单口径只放"还能送的单"。

     【状态列按行(2026-12-02 客户口径)】
       「这里应该显示**每一行**是否已完成或者可加入。而不是整个单据」
       ⇒ 状态是**按行**算的(已完成 / 已添加 / 可加入),这一列**不参与 spanMethod 纵向合并**;
       原来它跟单据编号/日期/供应商一起被合并成一格 ⇒ 组内第一行的结论盖住整张单,
       同一张单里"有的行金蝶已收满、有的行还能送"就完全看不出来了(客户截图里正是这个现象)。

     【数量列改成金蝶未入库(2026-12-02 客户口径,同日第二条)】
       「剩余数量改为显示金蝶未入库数量」
       ⇒ 客户看的是"金蝶还欠多少货";「剩余」是 MES 生单口径(数量−已生单),别人在金蝶里手工收过货时
         它看不出来,照它生单就会超收(2026-11-23 转ERP 被金蝶以「已经构建了关联关系」拒过)。
         值取 `金蝶未入库数量`(bl_pu_order.行未执行数量 → VoucherFlowService.sources 原样带回);
         旧单没回传过执行量时**退回显示本系统剩余**(灰斜体 + 悬浮提示说明),绝不显示成 0/-。
         「剩余」没丢:还在悬浮提示里,合单页面也仍按它预填本次数量。

     【两轮用户补充】
       · 2026-11-24 一轮:「勾选后一个后只出现同一供应商」⇒ 第一次勾选即锁供应商并**重查**(服务端收窄),
         列表里干脆不出现别家;全部取消勾选则自动解除锁定。
       · 「支持模糊搜索」⇒ 顶部关键字走服务端 broad-OR(单号 / 供应商 / 物料编码 / 物料名称都能命中),
         与列表页搜索框同一口径;锁定后仍可在这家的范围内继续模糊筛。

     【2026-12-02 客户报障「这个不能界面翻页」】
       现场截图:底部显示「本页 15 张单据 · 33 明细行」,「下一页」是灰的,永远停在第 1 页。
       根因(两条,一条藏在另一条后面):
         ① 服务端 /px/voucherFlow/sources 是**先按单据分页、再在 Java 侧过滤**(未审核 / 已送完的行
            整张剔除),21 张候选里剔掉 2 张,前端只收到 19 张;原来用「本页条数 < 每页 20 张」判下一页
            ⇒ 第一页不满就再也不能往下翻(正式账套 2445 张已审核订单,实际只能看到第一页的 15 张);
         ② 翻页成真后才暴露:勾选存在「单号数组」里、每次 load 按"本页单号"回填 ⇒ 一翻页前面的勾选全没了;
            而且 load 里还把供应商锁清掉,导致翻页后列表混进别家。
       修法:页数按服务端回的 `rawTotalSize`(过滤前候选总张数)算,分页换成分页条(页码 + 跳页);
       勾选改存**单据快照**(`pickedDocs`)、翻页/重查都不清;空页自动往后跳(见 `load` 的注释)。

     【数据来源为什么不是 queryFormDataList】
       选单要能看出"这张订单还剩多少可送",否则用户只能凭单号猜。/px/voucherFlow/sources 返的是
       已审核 + 行级剩余(剩余数量/可送上限)的同一份口径,与生单页面、后端校验完全同源。 -->
<template>
  <el-dialog
    :model-value="modelValue"
    :title="isDelivery ? tt('选择采购订单（合单送货单）') : tt('选择采购订单')"
    width="96vw"
    top="4vh"
    class="mpd-dialog"
    append-to-body
    destroy-on-close
    @update:model-value="(v) => emit('update:modelValue', v)"
    @open="onOpen"
  >
    <div class="mpd">
      <!-- 顶部:查询条件 + 口径提示 -->
      <div class="mpd-bar">
        <span class="mpd-chip">{{ tt('来源单据') }}: {{ sourceName || tt('采购订单') }}</span>
        <span class="mpd-chip">{{ tt('可送数量') }} > 0 · {{ tt('已审核') }}</span>
        <span v-if="lockSupplier" class="mpd-chip mpd-lock">
          {{ tt('只能选同一供应商的采购订单') }}: {{ lockSupplier }}
          <el-button v-if="!supplier" link type="primary" size="small" @click="clearLock">{{ tt('清除') }}</el-button>
        </span>
        <!-- 供应商会话(2026-12-07):供应商过滤**必须锁死**、不可打开(用户口径「供应商过滤是必须的,
             不能够打开,每个供应商只能看自己的」)。真正范围由服务端 QueryService 强制,这里只是把入口藏掉。 -->
        <span v-else-if="supplierLocked" class="mpd-chip mpd-lock">
          {{ tt('供应商过滤已锁定') }}: {{ supplierLabel || supplier }}
        </span>
        <span v-if="lockSupplier" class="mpd-tip">{{ tt('列表已只显示这一家的单据，可用关键字继续模糊搜索') }}</span>
        <span v-else-if="supplierLocked" class="mpd-tip">{{ tt('每个供应商只能看到自己的采购订单') }}</span>
        <!-- 关键字:模糊搜索(单号 / 供应商 / 物料编码 / 物料名称 都能命中) —— 与列表页搜索框同一口径,
             勾了第一张单后这里就在"这一家"的范围里继续模糊筛 -->
        <el-input v-model="keyword" size="small" style="width: 210px" clearable
                  :placeholder="tt('关键字：单号/供应商/物料')" @keyup.enter="load(1)" @clear="load(1)" />
        <!-- 供应商可手打片段(还没锁定时):合单必须同一家,先按供应商收窄才找得到"两张同家的单"。
             服务端「供应商」是参照字段(默认等值),片段搜索靠控制键 `_fuzzy`(= 该字段按 LIKE) -->
        <el-input v-if="!lockSupplier && !supplierLocked" v-model="supplierKw" size="small" style="width: 150px" clearable
                  :placeholder="tt('供应商')" @keyup.enter="load(1)" @clear="load(1)" />
        <el-date-picker v-model="dateFrom" size="small" type="date" value-format="YYYY-MM-DD"
                        :placeholder="tt('开始日期')" style="width: 130px" clearable @change="load(1)" />
        <span class="mpd-between">-</span>
        <el-date-picker v-model="dateTo" size="small" type="date" value-format="YYYY-MM-DD"
                        :placeholder="tt('结束日期')" style="width: 130px" clearable @change="load(1)" />
        <!-- 勾选口径 = **过滤已完成单据**(2026-12-04 用户口径):
             「一个单据被标记为全部完成后,选单就默认看不到了,除非勾选不过滤」→ 追问「勾选要写明是过滤已完成单据」。
             所以勾选框本身写清它干的是什么,并且**默认勾上**:
               勾上 = 服务端把"每一行都已收满/已无可送量"的单整张剔除(默认,看不到已完成的单);
               取消勾选 = 不过滤,这些单照常列出并打「已完成」标(复查历史单、解释为什么没得选时用)。 -->
        <!-- 过滤口径(2026-12-07 用户口径「整单完成才需要过滤。是行明细的已完成不需要显示，也不做行过滤」):
             只按**整单**过滤(服务端 includeDone=false 剔除"没有一行还能加"的单);
             单行已完成既不显示、也不剔除,能不能打印由合单送货单里的「剩余可打」判断。 -->
        <el-checkbox v-if="srcTab === 'po'" v-model="filterDone" size="small"
                     :title="tt('勾选时隐藏整单已全部完成的单据；单行已完成不影响')"
                     @change="load(1)">{{ tt('过滤已完成单据') }}</el-checkbox>
        <el-button size="small" type="primary" :loading="loading" @click="onQuery">{{ tt('查询') }}</el-button>
        <!-- 采购订单/送货单 分页**只给我们自己的系统用**;供应商侧(mode=delivery 的合单送货单、
             或供应商会话锁定)不显示也切不过去(2026-12-15 用户口径) -->
        <el-radio-group v-if="!isDelivery && !supplierLocked" v-model="srcTab" size="small" style="margin-left: 8px">
          <el-radio-button value="po">{{ tt('采购订单') }}</el-radio-button>
          <el-radio-button value="delivery">{{ tt('送货单') }}</el-radio-button>
        </el-radio-group>
      </div>

      <!-- 表:一张单据占一组行,组内**一行一个物料**(2026-11-28 客户口径「和金蝶一样,一个单据,多个物料分行」) -->
      <div v-show="srcTab === 'po'" class="mpd-hint">
        <template v-if="isDelivery">{{ tt('勾选要合单打印的采购订单：整单完成才默认过滤，单行已完成不显示也不影响；同一供应商才能合在一张送货单上') }}</template>
        <template v-else>{{ tt('选单加入合单：已加入的明细只补还没进来的行，不会重复') }} · {{ tt('灰显的明细行已经在合单页面里') }}</template>
      </div>
      <el-table v-show="srcTab === 'po'" ref="tableRef" v-loading="loading" :data="flatRows" row-key="__key" size="small" border height="470"
                :empty-text="tt('没有可加入的已审核采购订单')" :span-method="spanMethod"
                :row-class-name="rowClassName" @row-click="onRowClick">
        <!-- 勾选按**单据**合并成一格(勾它 = 这张单的全部明细);表头那颗是本页全选 -->
        <el-table-column width="38" align="center">
          <template #header>
            <el-checkbox :model-value="pageAll" :indeterminate="pageSome" :disabled="!selectableDocs.length"
                         :title="tt('全选本页可加入的单据')" @change="(v) => toggleAllPage(v)" />
          </template>
          <template #default="{ row }">
            <el-checkbox :model-value="isDocPicked(row.__no)" :disabled="!selectableRow(row.__doc)"
                         :title="tt('把这张单据的全部明细加入合单')"
                         @change="(v) => toggleDoc(row.__doc, v)" />
          </template>
        </el-table-column>
        <el-table-column :label="tt('序号')" width="36" align="center">
          <template #default="{ row }">{{ (pageNo - 1) * pageSize + row.__idx + 1 }}</template>
        </el-table-column>
        <el-table-column :label="tt('单据编号')" min-width="104" show-overflow-tooltip>
          <template #default="{ row }">{{ row.__no }}</template>
        </el-table-column>
        <el-table-column :label="tt('单据日期')" width="86">
          <template #default="{ row }">{{ dateOf(row.__doc) }}</template>
        </el-table-column>
        <el-table-column :label="tt('供应商')" min-width="96" show-overflow-tooltip>
          <template #default="{ row }">{{ supplierOf(row.__doc) }}</template>
        </el-table-column>
        <!-- 这里数的是**可送行数**(服务端已把"已送完且超送额度用尽"的行滤掉),不是订单总行数 -->
        <el-table-column :label="tt('可送行数')" width="58" align="right">
          <template #default="{ row }">{{ docLineCount(row.__doc) }}</template>
        </el-table-column>
        <!-- 明细:一行一个物料 -->
        <el-table-column :label="tt('行号')" width="40" align="center">
          <template #default="{ row }">{{ lineNo(row) }}</template>
        </el-table-column>
        <el-table-column :label="tt('物料编码')" min-width="90" show-overflow-tooltip>
          <template #default="{ row }">{{ lineText(row, CODE_KEYS) }}</template>
        </el-table-column>
        <el-table-column :label="tt('物料名称')" min-width="98" show-overflow-tooltip>
          <template #default="{ row }">{{ lineText(row, NAME_KEYS) }}</template>
        </el-table-column>
        <el-table-column :label="tt('规格型号')" min-width="74" show-overflow-tooltip>
          <template #default="{ row }">{{ lineText(row, SPEC_KEYS) }}</template>
        </el-table-column>
        <el-table-column :label="tt('单位')" width="44" align="center">
          <template #default="{ row }">{{ lineText(row, UNIT_KEYS) }}</template>
        </el-table-column>
        <el-table-column :label="isDelivery ? tt('采购订单数量') : tt('数量')" width="86" align="right">
          <template #default="{ row }">{{ lineNum(row, '数量') }}</template>
        </el-table-column>
        <!-- 送货单选单(2026-12-07 用户口径「选单界面只需要显示采购订单数量和已打印数量」):
             只多一列已打印数量(无金额版式),不再摆 已退回/金蝶未入库。 -->
        <el-table-column v-if="isDelivery" :label="tt('已打印待收货')" width="114" align="right">
          <template #default="{ row }">{{ lineNum(row, '已打印待收货') }}</template>
        </el-table-column>
        <!-- 【2026-12-08 用户口径】「现在生单界面有退回数量但是合单生单界面没有，是不是需要补充完整」
             —— 后端 sources 一直有回这个键(VoucherFlowService 已退回数量)，只是合单这里没摆出来。
             值 = **退货回冲量**(MES 暂收退回单 + 金蝶采购退货单两路相加，见 BatchService.returnedByOrderLine)，
             它已经加进「剩余/可送上限」(剩余 = 数量 − 已生单 + 已退回)。
             没有它，现场看到「已生单 1064 / 剩余 0」会以为额度回不来 —— 正是 PI-2026-12-0006 的困惑。 -->
        <el-table-column v-if="!isDelivery" width="66" align="right">
          <template #header>
            <span :title="tt('已退回 = 这张订单行已退回的数量（MES 暂收退回单 + 金蝶采购退货单）；退货会把额度还给订单，因此已计入剩余与可送上限')">{{ tt('已退回') }}</span>
          </template>
          <template #default="{ row }">
            <span :class="{ 'mpd-ret': retQty(row) > 0 }">{{ lineNum(row, '已退回数量') }}</span>
          </template>
        </el-table-column>
        <!-- 【2026-12-02 客户口径】「剩余数量改为显示金蝶未入库数量」
             —— 现场看的是「金蝶还欠多少货」(金蝶采购订单行的未执行量),不是 MES 自己的「还能送多少」:
               别人直接在金蝶里收过货时「剩余」看不出来(2026-11-23 已因此转ERP超收被拒),
               照「剩余」生单就会超收。
             · 值 = `金蝶未入库数量`(bl_pu_order.行未执行数量,服务端 sources 原样带回);
             · 旧单/没有金蝶回传的行(该键缺席)⇒ 退回显示**本系统剩余**,并灰斜体标出来,别让 0 冒充;
             · 「剩余」没有丢:仍在这个格的悬浮提示里,合单页面也还按它预填数量。
             标黄两种情形(提示文案各自说清):① 剩余 > 金蝶未入库(照剩余生单会超收);
             ② 本系统已送完但还有超送额度(这行照样能收,别以为没得送)。 -->
        <el-table-column v-if="!isDelivery" width="78" align="right">
          <template #header>
            <span :title="tt('金蝶未入库 = 金蝶采购订单行还欠的货；没有金蝶回传的行显示本系统剩余')">{{ tt('金蝶未入库') }}</span>
          </template>
          <template #default="{ row }">
            <span :class="{ 'mpd-over': kdWarn(row), 'mpd-kd-fallback': kdFallback(row) }" :title="kdTip(row)">
              {{ kdText(row) }}
            </span>
          </template>
        </el-table-column>
        <!-- 状态(2026-11-28 客户口径「为什么会出现两个状态,一个状态就够了」):
             两列合并成**一列**、按行判,优先级:
               已完成 = 金蝶侧该行已收满(未入库 0)⇒ 这行不能再生单(拿它生单转ERP 必被金蝶拒);
               已添加 = 这一行已经在合单页面上(再选不会重复加);
               可加入 = 还没进合单,可以勾/补进来。
             2026-12-02 客户口径「应该显示**每一行**是否已完成或者可加入,而不是整个单据」
             ⇒ 这一列**不进 SPAN_COLS**(不纵向合并),一行一格,各判各的。 -->
        <!-- 合单送货单(2026-12-07 用户口径「是行明细的已完成不需要显示，也不做行过滤」):
             整列隐藏 —— 单行已完成既不显示、也不参与过滤;是否还能打印由合单弹窗的「剩余可打」判断。 -->
        <el-table-column v-if="!isDelivery" :label="tt('状态')" width="86" align="center">
          <template #default="{ row }">
            <el-tag v-if="pendingOf(row).occupied" size="small" type="warning"
                    :title="occupiedTip(row, tt)">{{ tt('全部占用') }}</el-tag>
            <el-tag v-else-if="row.__line && row.__line.已完成" size="small" type="info">{{ tt('已完成') }}</el-tag>
            <el-tag v-else-if="isLineAdded(row)" size="small" type="success">{{ tt('已添加') }}</el-tag>
            <el-tag v-else size="small">{{ tt('可加入') }}</el-tag>
          </template>
        </el-table-column>
        <!-- 2026-12-22:送货单模式也显示占用数量/已完成(可查看;已完成明细在合单送货单里不能勾选打印) -->
        <el-table-column v-if="isDelivery" :label="tt('生单占用')" width="78" align="right">
          <template #default="{ row }">
            <span :class="{ 'mpd-occ': occupiedQtyOf(row) > 0 }" :title="occupiedTip(row, tt)">
              {{ occupiedQtyText(row) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column v-for="key in (isDelivery ? ['已执行数量', '已退货数量', '未执行数量', '剩余可打'] : [])"
          :key="key" :label="tt(key)" width="96" align="right">
          <template #default="{ row }">{{ lineNum(row, key) }}</template>
        </el-table-column>
        <el-table-column v-if="isDelivery" :label="tt('状态')" width="86" align="center">
          <template #default="{ row }">
            <el-tag v-if="pendingOf(row).occupied" size="small" type="warning"
                    :title="occupiedTip(row, tt)">{{ tt('全部占用') }}</el-tag>
            <el-tag v-else-if="row.__line && row.__line.已完成" size="small" type="info">{{ tt('已完成') }}</el-tag>
            <el-tag v-else-if="isDelivery && row.__line?.剩余可打 === 0" size="small" type="warning">{{ tt('待收货') }}</el-tag>
            <el-tag v-else-if="isLineAdded(row)" size="small" type="success">{{ tt('已添加') }}</el-tag>
            <el-tag v-else size="small">{{ tt('可加入') }}</el-tag>
          </template>
        </el-table-column>
      </el-table>

      <!-- 分页(服务端按页取)。
           【2026-12-02 客户报障「这个不能界面翻页」】
           服务端 /px/voucherFlow/sources 是「**先按单据分页、再在 Java 侧过滤**(未审核 / 已送完的行整张剔除)」,
           所以本页只回 15~20 张,条数少于每页 20 张**不代表没有下一页**。原来用「本页条数少于每页条数」
           判下一页 ⇒ 第一页 15 张就把「下一页」焊死,后面 2000+ 张已审核订单再也选不到。
           现在页数一律按服务端回的 `rawTotalSize`(过滤前的候选总张数)算,并换成带页码/跳页的分页条
           —— 一页不满时也能直接跳后面。 -->
      <div v-show="srcTab === 'po'" class="mpd-pager">
        <span class="mpd-sum">{{ tt('本页') }} <b>{{ rows.length }}</b> {{ tt('张单据') }} ·
          <b>{{ flatRows.length }}</b> {{ tt('明细行') }}</span>
        <el-pagination
          v-model:current-page="pageNo"
          size="small"
          background
          :page-size="pageSize"
          :total="pagerTotal"
          :pager-count="7"
          layout="prev, pager, next, jumper"
          :disabled="loading"
          @current-change="onPageChange"
        />
      </div>
    </div>

    <template #footer>
            <div v-show="srcTab === 'delivery'" style="margin-top: 6px">
        <DeliverySourceTable ref="delTable"
          :keyword="keyword" :supplier="supplierKw"
          :date-from="dateFrom" :date-to="dateTo"
          :query-seq="delSeq" />
      </div>
      <span class="mpd-picked">
        {{ tt('已选') }} <b>{{ pickedNos.length }}</b> {{ tt('张单据') }}
      </span>
      <el-button @click="close">{{ tt('取消') }}</el-button>
      <el-button type="primary" :disabled="srcTab === 'delivery' ? false : !pickedNos.length" @click="confirm">{{ isDelivery ? tt('确定') : tt('加入合单') }}</el-button>
    </template>
    <DeliverySourcePickDialog v-model="deliveryOpen"
    @picked="onDeliveryPickedUp" />
  </el-dialog>
</template>

<script setup>
import DeliverySourcePickDialog from './DeliverySourcePickDialog.vue'
import DeliverySourceTable from './DeliverySourceTable.vue'
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { tt } from '@/i18n'
import { usePanelRuntime } from '@core/panel-runtime'
// 金蝶行级执行量的取数与判定**不在这里重写**:生单/分批两个对话框已有一套带单测的纯函数
// (2026-11-27 客户口径那批),选单窗直接复用,免得三处各算一遍迟早漂。
import { kingdeeShort, kingdeeUnrecvOf } from '@core/selection/pushGenerateLines'
import { pendingOf, occupiedTip, occupiedQtyOf, occupiedQtyText } from '@core/selection/orderPending'

const engine = usePanelRuntime()

/**
 * 明细字段候选键:**数据键,永不翻译**(ADR-0001)。
 * 各来源面板对同一件事叫法不同(采购订单行的单位叫「单位」,别的面板叫「计量单位」),
 * 写死一个键的后果就是整列空(2026-11-28 实测:写「计量单位」时单位列全是「-」)。
 */
const CODE_KEYS = ['物料编码', '存货编码', '产品编码']
const NAME_KEYS = ['物料名称', '存货名称', '产品名称']
const SPEC_KEYS = ['规格型号', '规格']
const UNIT_KEYS = ['单位', '计量单位']

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  /** 来源面板(合单这一条链路恒为采购订单) */
  sourcePanel: { type: String, default: 'PU_ORDER' },
  /** 目标面板(送料暂收单):服务端按它校验选单权限 */
  targetPanel: { type: String, default: '' },
  /** 来源明细键(与选单接口同一份契约) */
  sourceKey: { type: String, default: 'items' },
  /** 来源面板显示名(不传就按「采购订单」) */
  sourceName: { type: String, default: '' },
  /**
   * 已经在合单页面上的单据号:没有行级信息时按它整体标「已添加」。
   * ⚠ 仍然**可选** —— 再选一次只会补进"页面上还没有的明细行"(去重在合单页面按 lineKey 做),
   * 这样"删错了一行 → 再选同一张单"能把那一行补回来,正是用户口径里的「也可以重新添加」。
   */
  addedNos: { type: Array, default: () => [] },
  /**
   * 已经在合单页面上的**明细行键**(2026-11-28,`单号#行id`):
   * 有了它才能把状态分到「可加入 / 部分已添加 / 已添加」,并把已加入的那几行灰显
   * (用户看到的"这行已经在里面了,再加只会补没进来的")。
   */
  addedLineKeys: { type: Array, default: () => [] },
  /** 已加入单据的供应商:一旦有值就锁死,只列这一家的订单(合单只允许同一供应商) */
  supplier: { type: String, default: '' },
  /** 供应商会话:供应商过滤**锁死不可打开**(2026-12-07 用户口径「供应商过滤是必须的,不能够打开,
   *  每个供应商只能看自己的」)。数据范围由服务端强制(QueryService.enforceSupplierScope),
   *  这里只负责把输入框藏掉并显示锁定提示 —— 不传 supplier(避免拿名称当条件时名称缺失查空)。 */
  supplierLocked: { type: Boolean, default: false },
  /** 锁定态下显示的供应商名(纯展示) */
  supplierLabel: { type: String, default: '' },
  /**
   * 用途(2026-12-07):'merge' = 合单生单选单(原有行为,一个字节不变);
   * 'delivery' = 合单送货单选单(同一份候选来源,只是标题/提示/按钮文案不同,不参与「已添加」判定)。
   */
  mode: { type: String, default: 'merge' },
  /** 打开时的默认日期范围(合单送货单用:供应商配置/上次选择的范围) */
  defaultDateFrom: { type: String, default: '' },
  defaultDateTo: { type: String, default: '' },
})

/** 送货单选择弹窗(2026-12-15 用户口径:这个弹窗右上角直接进) */
const deliveryOpen = ref(false)
/** 来源分页:po = 采购订单(默认) / delivery = 送货单(2026-12-15 用户口径) */
const srcTab = ref('po')
/** 送货单分页的查询序号:点顶部「查询」时 +1,子组件据此重查 */
const delSeq = ref(0)
const delTable = ref(null)
/**
 * 送货单选中后:把数据抛给「合单生单」,并**关掉自己这个「选择采购订单」弹窗**
 * (2026-12-15 用户口径「选择送货单加入后,应该是跳转到合单生送料暂收这个界面」)
 */

const emit = defineEmits(['update:modelValue', 'confirm', 'pickDelivery', 'deliveryPicked', 'closePick'])

function onDeliveryPickedUp(payload) {
  // 明细(批次号/本次送货/赠品数量)交给合单生单
  emit('deliveryPicked', payload)
  // 只关掉「选择送货单」自己;「选择采购订单」保持打开,由用户点「加入合单」进入生单界面
  deliveryOpen.value = false
}

/** 是否「合单送货单」模式:只改文案与"已添加"判定,选单/翻页/勾选逻辑与合单生单共用一份 */
const isDelivery = computed(() => String(props.mode || 'merge') === 'delivery')

const PAGE_SIZE = 20
const pageSize = PAGE_SIZE
const tableRef = ref(null)
const loading = ref(false)
/** 服务端返回的候选单据(每张单一行,`detail.items` 是它还剩可送量的明细行) */
const rows = ref([])
/**
 * 已勾选单据:**单号 → 单据快照**,不是只存单号(2026-12-02 随翻页修)。
 *
 * <p>翻页成真之后,勾选必须跟着人走:第 1 页勾两张、翻到第 3 页再勾一张,点「加入合单」要能一次带走
 * 三张。原来只存单号且每次 load 都按"本页单号"回填 ⇒ 一翻页前面的勾选全被抹掉(以前翻不了页,
 * 这个坑没暴露);而且 `confirm` 只按本页 `rows` 反查单据对象,跨页的那几张会直接丢失。
 * 存快照还顺带解决"过滤条件变了、原来那张不在本页列表里"的情况。
 */
const pickedDocs = ref(new Map())
/** 本次勾选的单据号(勾选是**按单据**的,明细行在合单页面才逐行挑) */
const pickedNos = computed(() => [...pickedDocs.value.keys()])
const pageNo = ref(1)
/** 过滤**前**的候选总张数(服务端 rawTotalSize):页数按它算,见模板里那段注释 */
const rawTotal = ref(0)
/** 分页条的总条数:至少覆盖到当前页,避免服务端少算 1 张时当前页被吞掉 */
const pagerTotal = computed(() => Math.max(rawTotal.value, pageNo.value * pageSize))
const keyword = ref('')
/** 供应商片段(未锁定时可用):服务端按 `_fuzzy` 走 LIKE */
const supplierKw = ref('')
const dateFrom = ref('')
const dateTo = ref('')
/**
 * 「过滤已完成单据」勾选(2026-12-04 用户口径:「一个单据被标记为全部完成后,选单就默认看不到了,
 * 除非勾选不过滤」→ 追问「勾选要写明是过滤已完成单据」)。
 *
 * 勾选 = **默认 true**,请求带 `includeDone:false` ⇒ 服务端把"每一行都已收满/已无可送量"的单整张剔除;
 * 取消勾选 = 不过滤,这些单照常列出并打「已完成」标。
 * 语义与文案同向(勾上就是"过滤已完成单据"),不再是反着写的"不过滤"。
 */
const filterDone = ref(true)
/** 本次勾选的供应商(父组件还没锁定时由第一次勾选锁定,金蝶选单是同一套「选了这家就只剩这家」) */
const chosenSupplier = ref('')

/** 真正生效的供应商锁定:父组件给了就用父组件的(合单页面已有单据),否则用本次勾选出来的 */
const lockSupplier = computed(() => String(props.supplier || chosenSupplier.value || '').trim())

const addedSet = computed(() => new Set((props.addedNos || []).map(String)))
const addedKeySet = computed(() => new Set((props.addedLineKeys || []).map(String)))

function noOf(row) { return String(row?.['编号'] || row?.['单据编号'] || row?.['单号'] || '') }
function supplierOf(row) { return String(row?.['供应商'] || row?.['供应商编码'] || '').trim() }
function dateOf(row) { return String(row?.['单据日期'] || row?.['日期'] || '').slice(0, 10) }
function addedOf(row) { return addedSet.value.has(noOf(row)) }

/** 来源明细行(服务端 /px/voucherFlow/sources 放在 detail.items,已按剩余量过滤) */
function itemsOf(row) {
  const detail = row?.detail
  if (!detail || typeof detail !== 'object') return []
  const key = Object.keys(detail).find((k) => Array.isArray(detail[k]))
  return key ? detail[key] : []
}
function docLineCount(row) { return itemsOf(row).length }

/** 明细行键:`单号#行id`(服务端 `_lineKey`;缺了就按同一套约定现拼,保证和合单页面的 lineKey 对得上) */
function lineKeyOf(row, item) {
  const k = String(item?.['_lineKey'] || '').trim()
  if (k) return k
  const id = item?.id
  return id === null || id === undefined ? '' : `${noOf(row)}#${id}`
}

/**
 * 表格数据:一张单据拆成 N 行(N = 该单的明细行数),组内第一行带 `__span = N`,
 * 其余行 `__span = 0` —— 配合 spanMethod 把单据级那几列纵向合并成一格(金蝶的合并单元格)。
 */
const flatRows = computed(() => {
  const out = []
  rows.value.forEach((row, idx) => {
    const no = noOf(row)
    const items = itemsOf(row)
    if (!items.length) {
      // 理论上服务端不会下发没有剩余行的单;真遇到就按"一张单一次"展示,不要让整行消失
      out.push({ __key: `${no}#__doc`, __doc: row, __no: no, __line: null, __lineKey: '', __span: 1, __idx: idx })
      return
    }
    items.forEach((it, i) => {
      out.push({
        __key: `${no}#${i}`,
        __doc: row,
        __no: no,
        __line: it,
        __lineKey: lineKeyOf(row, it),
        __span: i === 0 ? items.length : 0,
        __idx: idx,
      })
    })
  })
  return out
})

/**
 * 单据级列(选择 / 序号 / 单据编号 / 单据日期 / 供应商 / 可送行数)纵向合并;明细列与**状态列不合并**。
 *
 * 【状态列为什么不能合并·2026-12-02 客户口径】「这里应该显示每一行是否已完成或者可加入。而不是整个单据」
 * —— 状态是按**行**算的(已完成 = 金蝶该行已收满;已添加 = 这一行已在合单页面;可加入 = 还能加),
 * 合并成一格就等于拿组内第一行的结论盖住整张单:同一张单里有的行已收满、有的行还能送,
 * 客户看到一格「可加入」会以为整张单都能加(或反过来以为整张单都完成了)。
 */
const SPAN_COLS = new Set([0, 1, 2, 3, 4, 5])
function spanMethod({ row, columnIndex }) {
  if (!SPAN_COLS.has(columnIndex)) return undefined
  const n = Number(row?.__span || 0)
  return n > 0 ? { rowspan: n, colspan: 1 } : { rowspan: 0, colspan: 0 }
}

/** 明细格取值:按候选键顺序取第一个有值的(各面板字段名不同) */
function lineText(row, keys) {
  const it = row?.__line || {}
  for (const k of keys) {
    const v = it[k]
    if (v !== null && v !== undefined && String(v).trim() !== '') return String(v)
  }
  return '-'
}
function lineNum(row, key) {
  const v = row?.__line ? row.__line[key] : ''
  if (v === null || v === undefined || v === '') return '-'
  const n = Number(v)
  return Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : String(v)
}
/** 行号在库里是 decimal(`1.0000`),这里按整数显示(客户要的是"第几行",不是小数) */
function lineNo(row) {
  const v = row?.__line ? row.__line['行号'] : ''
  if (v === null || v === undefined || v === '') return '-'
  const n = Number(v)
  return Number.isFinite(n) ? String(Math.round(n)) : String(v)
}
/** 剩余 0 但还有超送额度:这行照样能收(标黄说明,别让人以为"没得送了") */
function overOnly(row) {
  const it = row?.__line
  if (!it) return false
  return Number(it['剩余数量'] || 0) <= 0.000001 && Number(it['可送上限'] || 0) > 0.000001
}
/** 该行的退货回冲量(2026-12-08):>0 说明退货把额度还回来了,标色提示"这行能送是因为退过货" */
function retQty(row) {
  const v = row?.__line ? row.__line['已退回数量'] : 0
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/* ── 数量列 = 金蝶未入库(2026-12-02 客户口径「剩余数量改为显示金蝶未入库数量」)──────────
   三件事必须同时成立,否则现场会看错数:
     ① 有金蝶值 ⇒ **显示金蝶值**(客户"主要看这个,不然和金蝶不同步");
     ② 没有金蝶值(旧单没回传过执行量 / 非采购订单来源)⇒ 退回**本系统剩余**并灰显,
        不能显示成 0 或「-」—— 那会被当成"金蝶不欠货",反而误导生单;
     ③ 「剩余」仍在悬浮提示里:合单页面按它预填本次数量,两数不同时必须让人一眼看出差在哪。 */

/** 该行的金蝶未入库量(取不到 = null) */
function kdQty(row) { return kingdeeUnrecvOf(row?.__line) }
/** 是否退回了本系统剩余(灰显标记) */
function kdFallback(row) { return kdQty(row) === null }
/** 数量文本(去尾零,最多 3 位 —— 与 lineNum 同口径) */
function fmtQty(v) {
  const n = Number(v)
  return Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : String(v ?? '')
}
/** 本列显示值:金蝶优先,取不到退回本系统剩余 */
function kdText(row) {
  const un = kdQty(row)
  return un === null ? lineNum(row, '剩余数量') : fmtQty(un)
}
/** 剩余 > 金蝶未入库 ⇒ 照剩余生单一定超收(2026-11-23 被金蝶以「已经构建了关联关系」拒过) */
function kdShort(row) { return kingdeeShort(row?.__line) }
/** 金蝶侧已收满(服务端打标):这种行剩余/上限都被归 0,再说"会超收"只是噪音(未入库可能是负数=收超) */
function kdDone(row) { return Boolean(row?.__line && row.__line.已完成) }
/** 标黄:超收风险 或 「本系统已送完、还能超送」;已完成的行走灰色状态,不再标黄 */
function kdWarn(row) { return (!kdDone(row) && kdShort(row)) || overOnly(row) }
/** 悬浮提示:把「金蝶未入库 / 本系统剩余 / 已退回 / 该怎么理解」一次说清 */
function kdTip(row) {
  const un = kdQty(row)
  const left = Number(row?.__line?.['剩余数量'] || 0)
  const ret = retQty(row)
  const parts = un === null
    ? [`${tt('该行没有金蝶未入库量，显示的是本系统剩余')} ${fmtQty(left)}`]
    : [`${tt('金蝶未入库')} ${fmtQty(un)}`, `${tt('本系统剩余')} ${fmtQty(left)}`]
  // 2026-12-08:退回量要单独说 —— 现场看到「已生单满但剩余 > 0」时必须能看懂是被退货还回来的
  if (ret > 0) parts.push(`${tt('已退回')} ${fmtQty(ret)}（${tt('退货已把额度还给本行')}）`)
  if (!kdDone(row) && un !== null && kdShort(row)) parts.push(tt('照「剩余」生单会超过金蝶未入库量（多出来的会超收）'))
  else if (overOnly(row)) parts.push(tt('已送完，仍可超送'))
  return parts.join('；')
}

/** 这一行是不是已经在合单页面上了(有行键就按行判,没有就退回按单据判) */
function isLineAdded(row) {
  if (row?.__lineKey) return addedKeySet.value.has(String(row.__lineKey))
  return addedOf(row?.__doc)
}
function rowClassName({ row }) { return isLineAdded(row) ? 'mpd-added-line' : '' }

/**
 * 这张单里**还能加**的明细(2026-11-28:金蝶已收满的行标「已完成」,不再作为可加入明细)。
 *
 * <p>状态列已按行展示(已完成 / 已添加 / 可加入),单据级"部分已添加"不再单独出一列
 * —— 客户口径「为什么会出现两个状态,一个状态就够了」。
 */
function usableLinesOf(doc) {
  const items = itemsOf(doc)
  // 展开时保留整张订单，合单打印弹窗按每行可打数量禁用已满行。
  return isDelivery.value ? items : items.filter((it) => !it.已完成)
}

/**
 * 行能不能勾:**只受供应商锁定限制**。
 *
 * 已在合单页面上的单**照样能勾**(状态列标「已添加」)—— 用户口径「也可以重新添加……
 * 已经有的明细就只补没有的行」正是靠这条生效:删掉的行可以再选回来,已在页面上的行不会被重复加。
 */
function selectableRow(row) {
  if (!lockSupplier.value || supplierOf(row) === lockSupplier.value) return usableLinesOf(row).length > 0
  return false
}
const selectableDocs = computed(() => rows.value.filter(selectableRow))
function isDocPicked(no) { return pickedNos.value.includes(String(no)) }
const pageAll = computed(() => selectableDocs.value.length > 0
  && selectableDocs.value.every((d) => isDocPicked(noOf(d))))
const pageSome = computed(() => !pageAll.value && selectableDocs.value.some((d) => isDocPicked(noOf(d))))

/**
 * 勾/取消勾一张单据(2026-11-24 用户口径「勾选了一个后只出现同一供应商」)。
 *
 * 口径:
 *   · 勾了**第一张单** ⇒ 把供应商锁成这一家,并且**重新查询(服务端收窄)** —— 不是把别家涂灰,
 *     而是干脆不列出来(列表里只剩同一供应商);
 *   · 锁定后仍可继续勾(同一家的其他单),不会再触发查询(只在供应商变化时查一次);
 *   · 全部取消勾选 ⇒ 解除锁定、恢复全量候选(相当于自动点一次「清除」)。
 *   · 勾选本身记在 `pickedDocs`(快照),**翻页不丢** —— 见该 ref 的注释。
 */
function toggleDoc(doc, on) {
  if (!selectableRow(doc)) return
  const no = noOf(doc)
  const map = new Map(pickedDocs.value)
  if (on) map.set(no, doc)
  else map.delete(no)
  pickedDocs.value = map
  if (props.supplier || props.supplierLocked) return
  if (!map.size) {
    if (chosenSupplier.value) { chosenSupplier.value = ''; load(1) }
    return
  }
  const sup = supplierOf(doc)
  if (on && sup && sup !== chosenSupplier.value) {
    chosenSupplier.value = sup
    load(1)
  }
}

/** 表头全选:只勾**本页可勾**的单据(别页的勾选不动);未锁供应商时按第一张单的供应商收窄(合单只允许同一家) */
function toggleAllPage(on) {
  const map = new Map(pickedDocs.value)
  if (!on) {
    // 取消本页全选 = 只放开**本页**这些单据;跨页勾的其他单必须留着(否则翻一页回来全白勾)
    for (const d of rows.value) map.delete(noOf(d))
    pickedDocs.value = map
    if (!props.supplier && !props.supplierLocked && !map.size && chosenSupplier.value) { chosenSupplier.value = ''; load(1) }
    return
  }
  const list = selectableDocs.value
  if (!list.length) return
  const sup = lockSupplier.value || supplierOf(list[0])
  for (const d of list) if (!sup || supplierOf(d) === sup) map.set(noOf(d), d)
  pickedDocs.value = map
  if (!props.supplier && !props.supplierLocked && sup && sup !== chosenSupplier.value) {
    chosenSupplier.value = sup
    load(1)
  }
}

function clearLock() {
  chosenSupplier.value = ''
  pickedDocs.value = new Map()
  load(1)
}

/**
 * 点整行也能勾(2026-11-13 用户口径「所有多选弹窗都点行即可」)——
 * 只点那颗小方框太窄,金蝶选单也是整行点一下就打勾。
 * ⚠ 点复选框本身不再翻一次(否则勾了立刻被切回去,与 RefPickDialog 同一条排他判据)。
 */
function onRowClick(row, column, event) {
  const t = event?.target
  if (t && typeof t.closest === 'function' && t.closest('.el-checkbox')) return
  if (!selectableRow(row?.__doc)) return
  toggleDoc(row.__doc, !isDocPicked(row.__no))
}

/** 分页条翻页(el-pagination 的 current-change 已经把页码写进 pageNo) */
function onPageChange(page) { load(page) }

/** 一次查询:拿第 page 页(原始页)的候选 */
async function fetchPage(page) {
  const condition = {}
  if (lockSupplier.value) {
    condition['供应商'] = lockSupplier.value
  } else if (String(supplierKw.value || '').trim()) {
    condition['供应商'] = String(supplierKw.value).trim()
    // 参照字段默认等值匹配;手打片段要 LIKE ⇒ 显式声明该字段按模糊走(见 QueryService `_fuzzy`)
    condition['_fuzzy'] = '供应商'
  }
  // 日期范围(2026-12-07):doc 模式的 queryFormDataList **不认**字段标签「开始日期/结束日期」,
  // 必须用控制键 `_dateFrom/_dateTo`(QueryService.appendDateRangeFilter 只对订单族认)。
  // 2026-12-07 之前这里传的是 开始日期/结束日期 ⇒ 选单窗的日期选择器其实一直没生效。
  if (dateFrom.value) condition['_dateFrom'] = dateFrom.value
  if (dateTo.value) condition['_dateTo'] = dateTo.value
  const res = await engine.purchaseFlowSources({
    sourcePanel: props.sourcePanel,
    targetPanel: props.targetPanel,
    sourceKey: props.sourceKey,
    // 关键字走服务端 broad-OR(单号/供应商/物料名都能命中),不再只按单号查
    keyword: String(keyword.value || '').trim(),
    condition,
    pageNo: page,
    pageSize,
    // 「过滤已完成单据」勾选值:勾上(true,默认)⇒ 服务端剔除「全部完成」的单;
    // 取消勾选 ⇒ includeDone=true,不过滤(2026-12-04 用户口径)
    includeDone: !filterDone.value,
  })
  const list = (res?.list || []).map((r) => ({ ...r, __no: noOf(r) }))
  // 页数按**过滤前**的候选总张数算(服务端是"先分页再过滤",本页条数不能用来判有没有下一页)
  const total = Number(res?.rawTotalSize) > 0 ? Number(res.rawTotalSize) : list.length
  return { list, total }
}

/**
 * 取某一页(UI 页号 = 服务端原始页号)。
 *
 * <p>【为什么要"空页自动跳过"·2026-12-02 实测】服务端先分页再过滤 ⇒ 某一页可能**一张都不剩**
 * (锁定某家供应商后最常见:这一家最老的几张单早已送完、被整张剔除)。实测「深圳市旭泰橡胶制品」
 * 第 1 页 2 张、第 2 页 0 张 —— 用户点了「下一页」看到一张空表会直接判定"坏了"。
 * 处理:空页就往后跳(最多 MAX_SKIP 页);若已经到最后一页还是空,回退一页并把页数收窄到实际有内容的位置
 * (相当于"没有更多了",而不是把一颗空页挂在最后)。
 */
const MAX_SKIP = 4
async function load(page = 1) {
  let p = Math.max(1, page || 1)
  pageNo.value = p
  loading.value = true
  try {
    for (let hop = 0; hop <= MAX_SKIP; hop++) {
      const { list, total } = await fetchPage(p)
      rows.value = list
      rawTotal.value = total
      const pageTotal = Math.max(1, Math.ceil(total / pageSize))
      if (list.length) { pageNo.value = p; break }
      if (p < pageTotal) { p += 1; continue }        // 本页空、后面还有页 ⇒ 往后跳
      if (p > 1) {                                    // 最后一页也空 ⇒ 退回有内容的那一页,并收窄页数
        p -= 1
        const back = await fetchPage(p)
        rows.value = back.list
        rawTotal.value = Math.min(back.total, p * pageSize)
        pageNo.value = p
      }
      break
    }
    // ⚠ 这里**不再**清勾选、也不再清供应商锁:
    //   · 清勾选 ⇒ 勾了第 1 页的两张、翻到第 2 页再勾一张,前两张就没了(翻页修好后才暴露);
    //   · 清锁 ⇒ 一翻页供应商锁消失,列表突然混进别家,再勾就"跨供应商合单"被拦。
    //   要"重新开始"就点「清除」(clearLock)或重新打开弹窗(onOpen)——那两处才是真·重来。
  } catch (e) {
    rows.value = []
    rawTotal.value = 0
    ElMessage.error(engine.errMsg(e) || tt('候选单据加载失败'))
  } finally {
    loading.value = false
  }
}

function onOpen() {
  keyword.value = ''
  supplierKw.value = ''
  // 日期范围(2026-12-07):合单送货单带供应商自己的默认范围(左栏同一个值);合单生单仍从空开始
  dateFrom.value = String(props.defaultDateFrom || '')
  dateTo.value = String(props.defaultDateTo || '')
  // 「过滤已完成单据」每次打开弹窗回到**默认勾上**(= 看不到已全部完成的单)。
  // 上一个用户/上一次取消过勾选不能把它变成默认,否则下一单会莫名其妙看到一堆已完成的单。
  filterDone.value = true
  chosenSupplier.value = ''
  pickedDocs.value = new Map()
  rawTotal.value = 0
  pageNo.value = 1
  load(1)
}

function close() { emit('update:modelValue', false) }

/** 顶部「查询」:采购订单分页走原来的 load(1),送货单分页触发子组件重查 */
function onQuery() {
  load(1)
  delSeq.value += 1
}

function confirm() {
  // 送货单分页只对我们内部开放(供应商侧 mode=delivery / 供应商会话锁定 一律走采购订单逻辑)
  if (srcTab.value === 'delivery' && !isDelivery.value && !props.supplierLocked) {
    const got = delTable.value?.take?.()
    if (!got) {
      ElMessage.warning(tt('请先勾选一张送货单'))
      return
    }
    if (!got.orderNos || !got.orderNos.length) {
      ElMessage.warning(tt('这张送货单的明细没有关联采购订单，无法带入合单生单'))
      return
    }
    if (got.blankLabel) {
      ElMessage.warning(tt('这张送货单还没打材料码：批次号/生产日期已留空，带入后请手动补'))
    }
    emit('deliveryPicked', got)
    emit('confirm', { nos: got.orderNos, fromDelivery: true })
    return
  }

  // 已加入合单的单据**也允许再选**(用户口径「也可以重新添加……已有的明细只补没有的」):
  // 具体补哪些行由合单页面按 lineKey 去重,这里只做"至少勾了一张 / 同一供应商"两道闸。
  // ⚠ 用 `pickedDocs` 的快照,不是按本页 `rows` 反查 —— 跨页勾的单据不在本页列表里,反查会直接丢掉。
  const picks = [...pickedDocs.value.values()]
  if (!picks.length) {
    ElMessage.warning(isDelivery.value ? tt('请先勾选要打印送货单的采购订单') : tt('请先勾选要加入合单的采购订单'))
    return
  }
  // 合单只允许同一供应商(金蝶选单也是必须先按往来单位筛)。
  // 锁定生效时列表里已经全是这一家,这里只兜"父组件没锁 + 用户一次勾了多家"的那种。
  const suppliers = [...new Set(picks.map(supplierOf).filter(Boolean))]
  if (suppliers.length > 1) {
    ElMessage.warning(`${tt('合单生单只能选同一供应商的采购订单，当前勾了')}：${suppliers.join('、')}`)
    return
  }
  emit('confirm', { nos: picks.map(noOf), supplier: suppliers[0] || '', rows: picks })
  close()
}
</script>

<style scoped>
.mpd { display: flex; flex-direction: column; gap: 8px; }
.mpd-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12.5px; color: #46586e; }
.mpd-chip { background: #f2f6fa; border: 1px solid #e1e8f0; border-radius: 4px; padding: 2px 8px; }
/* 供应商锁定:用主色描边,让"本次只能选这一家"一眼可见 */
.mpd-lock { background: #eef6ff; border-color: #b9d7f5; color: #1e6fb8; display: inline-flex; align-items: center; gap: 4px; }
.mpd-between { color: #909399; }
.mpd-tip { color: #8b9893; }
.mpd-hint { font-size: 12px; color: #8b9893; }
.mpd-pager { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #46586e; }
.mpd-sum { margin-right: auto; }
.mpd-picked { float: left; line-height: 32px; font-size: 12.5px; color: #46586e; }
/* 剩余 > 金蝶未入库(照剩余生单会超收)/ 已送完但还能超送:标黄,悬浮提示说清是哪一种 */
.mpd-over { color: #b88230; font-weight: 600; }
/* 没有金蝶回传 ⇒ 退回显示本系统剩余:灰斜体 + 点线下划线,一眼看出"这格不是金蝶数" */
.mpd-kd-fallback { color: #9aa4b0; font-style: italic; }
.mpd-kd-fallback::after { content: '*'; }
/* 已退回 > 0(退货回冲):绿字提示"这行的额度是被退货还回来的",与超收黄字区分开 */
.mpd-ret { color: #2f9e6b; font-weight: 600; }
/* 2026-12-22:占用数量 >0 描红 */
.mpd-occ { color: #c45656; font-weight: 600; }
.mpd-dialog :deep(.el-table__body-wrapper tbody tr) { cursor: pointer; }
/* 已在合单页面里的明细行淡显(提示:加入时只会补没进来的行) */
.mpd-dialog :deep(.el-table__body .mpd-added-line > td) { color: #9aa4b0; background: #fafbfc; }
</style>
