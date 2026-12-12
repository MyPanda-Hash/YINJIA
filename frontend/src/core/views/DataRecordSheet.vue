<template>
  <!-- ═══════════════════════════════════════════════════════════════════
       功能性滤效 数据记录表(RD_FILTER_EFF)——按《04数据记录表.xlsx》一比一复刻
       真实表格列对齐:报告头表(公司名|YJ-PD-01、主题+信息块4行) →
       区块表(标签170|值A|值B:1.基本信息/2.测试条件/4.数据结论)→ 数据记录表(分组表头)
       ═══════════════════════════════════════════════════════════════════ -->
  <div class="record-sheet">
    <!-- ═══ 报告头 ═══
         公司名格 | 编号格的**分列照设计原表**:功能性滤效 B2:J2 公司名(9 列)+ K2:L2 编号(2 列),
         列宽(pt,见设计 dump 的 B..L:26.25/13.63/11.25/14.5/12.63/13.63/14.38/15.63/17 | 18.13/20)
         ⇒ 公司名格 138.9 : 编号格 38.13 = 78.46% : 21.54%(原来写死 300px ≈ 25.4%,竖线偏右)。
         编号格（2026-11-20 用户口径「所有数据记录表右上角加一个项目编号前缀，现在只是直接引用编号
         但是没有前缀标识」）：前缀「项目编号：」只是**展示标签**（12px/#595959/#margin-right 2px，
         与 RecordSheetPanels 的 .rs-docno-pre 同款），不进 head、不改取数/保存/打印逻辑。
         上一轮漏了这张，因为它是**手写纸面**、没走 RecordSheetPanels 的模板。 -->
    <table class="rs-t rs-head-t">
      <colgroup><col style="width:78.46%" /><col style="width:21.54%" /></colgroup>
      <tbody>
        <tr>
          <td class="rs-td rs-company-cell">惠州市银嘉环保科技有限公司</td>
          <td class="rs-td rs-docno">
            <!-- 文档编号:配置为参照时(数据记录表→立项申请右上角编号)点击弹参照;否则保持纯输入。
                 2026-10-29 用户口径「选择编号的弹窗改为左右两边,左边还是立项申请的项目编号关联,
                 右边加入测试申请单的单据编号」⇒ 数据记录表这格走**左右双源**弹窗。 -->
            <!-- 2026-11-20 用户报障「『项目编号：』和编号叠成了上下两行」：前缀是行内 span、
                 值/参照框是块级 div，原样排就是两行。这里把两者收进一层**单行弹性行**
                 .rs-docno-line--pre（与 RecordSheetPanels 同一套 class/规则，两处口径不许漂）：
                 同一行、右对齐、不换行；值过长时朝**左**溢出到公司名右侧的留白，不截断、不省略。 -->
            <div class="rs-docno-line rs-docno-line--pre">
              <!-- 2026-11-20 用户口径：前缀是**展示标签**，与其它 7 张数据记录表同款；
                   打印态照常显示（不要加 .no-print、也不要进 @media print 的隐藏名单）。 -->
              <span class="rs-docno-pre">{{ tt('项目编号') }}：</span>
              <div v-if="editable && isRefKey('文档编号')" class="rs-ref-ctl" :title="tt('点击选择')" @click="openDocNoPick">
                <span class="rs-ref-text">{{ head['文档编号'] || tt('点击选择') }}</span>
                <el-icon class="rs-ref-ico"><Search /></el-icon>
              </div>
              <el-input v-else-if="editable" v-model="head['文档编号']" size="small" maxlength="30" class="rs-docno-input" :placeholder="tt('请输入编号')" @input="emit('dirty')" />
              <!-- 只读兜底:原先写死 'YJ-PD-01'(设计纸面样板号)—— 在线看一张**还没发号**的单时
                   屏幕上印出假编号,容易被当成"这张单的编号就是它"(2026-10-28 用户口径)。
                   取不到号就显示「—」,不再编造。 -->
              <span v-else class="rs-docno-text">{{ head['文档编号'] || head['单据编号'] || '—' }}</span>
            </div>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-topic-cell" rowspan="5">
            <el-input v-if="editable" v-model="head['测试主题']" size="small" class="rs-topic-input" @input="emit('dirty')" />
            <span v-else class="rs-topic">{{ head['测试主题'] || '' }}</span>
          </td>
          <td class="rs-td rs-info-cell">
            <div class="rs-irow">
              <span class="rs-ilabel">{{ tt('密级') }}</span>
              <span class="rs-ivalue">
                <el-select v-if="editable" v-model="head['密级']" size="small" :clearable="false" @change="emit('dirty')">
                  <el-option v-for="o in selectOptions('密级')" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
                <template v-else>{{ head['密级'] || '' }}</template>
              </span>
            </div>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-info-cell">
            <div class="rs-irow">
              <span class="rs-ilabel">{{ tt('适用范围') }}</span>
              <span class="rs-ivalue">
                <el-select v-if="editable" v-model="head['适用范围']" size="small" :clearable="false" @change="emit('dirty')">
                  <el-option v-for="o in selectOptions('适用范围')" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
                <template v-else>{{ head['适用范围'] || '' }}</template>
              </span>
            </div>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-info-cell">
            <div class="rs-irow">
              <span class="rs-ilabel">{{ tt('测试负责人') }}</span>
              <span class="rs-ivalue">
                <el-input v-if="editable" v-model="head['测试负责人']" size="small" maxlength="80" class="rs-c-in" @input="emit('dirty')" />
                <template v-else>{{ head['测试负责人'] || '' }}</template>
              </span>
            </div>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-info-cell">
            <div class="rs-irow">
              <span class="rs-ilabel">{{ tt('测试编号') }}</span>
              <span class="rs-ivalue">
                <el-input v-if="editable" v-model="head['测试编号']" size="small" maxlength="80" class="rs-c-in" @input="emit('dirty')" />
                <template v-else>{{ head['测试编号'] || '' }}</template>
              </span>
            </div>
          </td>
        </tr>
        <tr>
          <!-- 审核人(2026-09-30 补):需求「数据记录表都需要审核人(秀丽)」。
               纸面印「审核人」,**数据键是「表单审核人」** —— 叫「审核人」会被
               ButtonService.save() 的 body.remove("审核人") 静默丢弃(那是 yj_doc_status.shr
               的虚拟字段);落库列走备用列池的 备用1,见 migrate-rd-datarec-reviewer-2026-09-30.sql。 -->
          <td class="rs-td rs-info-cell">
            <div class="rs-irow">
              <span class="rs-ilabel">{{ tt('审核人') }}</span>
              <span class="rs-ivalue">
                <el-input v-if="editable" v-model="head['表单审核人']" size="small" maxlength="80" class="rs-c-in" @input="emit('dirty')" />
                <template v-else>{{ head['表单审核人'] || '' }}</template>
              </span>
            </div>
          </td>
        </tr>
      </tbody>
    </table>

    <!-- ═══ 样品列控制(表格外,紧邻 1.基本信息 的 样品信息 行;打印隐藏;减列清空该列数据) ═══ -->
    <div v-if="editable" class="rs-sample-ctl">
      <span class="rs-sample-label">{{ tt('样品列') }}</span>
      <span class="rs-sample-btn" :class="{ dim: sampleCount <= MIN_SAMPLES }" :title="tt('减少样品列(清空该列数据)')" @click="setSampleCount(sampleCount - 1)">－</span>
      <span class="rs-sample-num">{{ sampleCount }}</span>
      <span class="rs-sample-btn" :class="{ dim: sampleCount >= MAX_SAMPLES }" :title="tt('增加样品列')" @click="setSampleCount(sampleCount + 1)">＋</span>
    </div>

    <!-- ═══ 1.基本信息 ═══ -->
    <table class="rs-t">
      <colgroup><col style="width:170px" /><col v-for="n in sampleCount" :key="'bc' + n" style="width:auto" /></colgroup>
      <tbody>
        <tr><td :colspan="sampleCount + 1" class="rs-sectionbar">{{ tt('1.基本信息') }}</td></tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('测试目的/背景') }}</td>
          <td class="rs-td" :colspan="sampleCount">
            <el-input v-if="editable" v-model="head['测试目的/背景']" type="textarea" :autosize="{ minRows: 1, maxRows: 6 }" size="small" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['测试目的/背景'] || '' }}</span>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('规格') }}</td>
          <td class="rs-td" :colspan="sampleCount">
            <el-input v-if="editable" v-model="head['规格']" size="small" maxlength="200" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['规格'] || '' }}</span>
          </td>
        </tr>
        <tr class="rs-row-mid">
          <td class="rs-td rs-label">{{ tt('样品配方') }}</td>
          <!-- 样品配方**每样品一格**:设计原表第 10 行 merges C10:G10 + H10:L10,
               与紧随其后的 样品信息(C11:G11 + H11:L11)分块一一对应。
               原来这里是一格 :colspan="sampleCount"(整行连成一格),加列不分裂、减列不清空,
               与设计不符(2026-09-30 用户口径:样品配方列数跟样品信息同步)。 -->
          <td v-for="n in sampleCount" :key="'sf' + n" class="rs-td">
            <el-input v-if="editable" v-model="head['样品配方' + n]" type="textarea" :autosize="{ minRows: 3, maxRows: 12 }" size="small" maxlength="300" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['样品配方' + n] || '' }}</span>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('样品信息') }}</td>
          <td v-for="n in sampleCount" :key="'si' + n" class="rs-td">
            <el-input v-if="editable" v-model="head['样品信息' + n]" type="textarea" :autosize="{ minRows: 3, maxRows: 12 }" size="small" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['样品信息' + n] || '' }}</span>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('测试要求') }}</td>
          <td class="rs-td" :colspan="sampleCount">
            <el-input v-if="editable" v-model="head['测试要求']" type="textarea" :autosize="{ minRows: 1, maxRows: 6 }" size="small" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['测试要求'] || '' }}</span>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('测试标准') }}</td>
          <td class="rs-td" :colspan="sampleCount">
            <el-input v-if="editable" v-model="head['测试标准']" size="small" maxlength="300" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['测试标准'] || '' }}</span>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('测试时间') }}</td>
          <td class="rs-td" :colspan="sampleCount">
            <el-input v-if="editable" v-model="head['测试时间']" size="small" maxlength="200" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['测试时间'] || '' }}</span>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('本次实验目的') }}</td>
          <td class="rs-td" :colspan="sampleCount">
            <el-input v-if="editable" v-model="head['本次实验目的']" type="textarea" :autosize="{ minRows: 1, maxRows: 6 }" size="small" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['本次实验目的'] || '' }}</span>
          </td>
        </tr>
      </tbody>
    </table>

    <!-- ═══ 2.测试条件 ═══ -->
    <table class="rs-t">
      <colgroup><col style="width:170px" /><col v-for="n in sampleCount" :key="'cc' + n" style="width:auto" /></colgroup>
      <tbody>
        <tr><td :colspan="sampleCount + 1" class="rs-sectionbar">{{ tt('2.测试条件') }}</td></tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('测试装置及编号') }}</td>
          <td v-for="n in sampleCount" :key="'td' + n" class="rs-td">
            <el-input v-if="editable" v-model="head['测试装置及编号' + n]" size="small" maxlength="200" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['测试装置及编号' + n] || '' }}</span>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('加标方式') }}</td>
          <td class="rs-td" :colspan="sampleCount">
            <el-input v-if="editable" v-model="head['加标方式']" type="textarea" :autosize="{ minRows: 1, maxRows: 6 }" size="small" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['加标方式'] || '' }}</span>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('冲水方式') }}</td>
          <td class="rs-td" :colspan="sampleCount">
            <el-input v-if="editable" v-model="head['冲水方式']" type="textarea" :autosize="{ minRows: 3, maxRows: 12 }" size="small" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['冲水方式'] || '' }}</span>
          </td>
        </tr>
        <tr>
          <td class="rs-td rs-label">{{ tt('测试用仪器/检出限') }}</td>
          <td class="rs-td" :colspan="sampleCount">
            <el-input v-if="editable" v-model="head['测试用仪器/检出限']" size="small" maxlength="500" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['测试用仪器/检出限'] || '' }}</span>
          </td>
        </tr>
        <!-- 原水水质条件:左侧标签跨两行,右侧内嵌 指标名行 + 值行。
             2026-10-29 用户口径「原水水质条件这一行做成可以自己新增列表格,和可以自己编辑这些列
             以及最前的标题的名字」⇒ 指标列不再写死在模板里:
               · 列清单 = metadata.waterIndicators(服务端 yj_panel.config 下发),加/删指标改元数据即可;
               · 显示名 = metadata.rowLabels 覆盖(只改显示,数据键与物理列永不改);
               · 行标题同样可改,改完 POST /px/saveRowLabels 落 config。
             没下发 metadata 时退回内置 8 个指标(老环境/未配元数据的面板行为不变)。 -->
        <tr>
          <td class="rs-td rs-label rs-water-label" rowspan="2">
            <template v-if="!waterEditOn">{{ waterRowTitle }}</template>
            <template v-else>
              <el-input v-model="waterRowDraft" size="small" maxlength="30" :placeholder="tt('行标题')" />
            </template>
            <span v-if="editable" class="rs-tool no-print rs-water-edit" :title="tt('编辑行标题与指标列名')" @click.stop="toggleWaterEdit">
              <el-icon><EditPen /></el-icon>{{ waterEditOn ? tt('完成') : tt('编辑') }}
            </span>
          </td>
          <td class="rs-td rs-water-zone" :colspan="sampleCount">
            <table class="rs-inner">
              <tbody>
                <tr>
                  <td v-for="(w, wi) in waterCols" :key="'wn' + wi" class="rs-ind-name" :class="{ narrow: wi === 5 }">
                    <template v-if="!waterEditOn">{{ w.name }}</template>
                    <template v-else>
                      <el-input v-model="w.draft" size="small" maxlength="20" :placeholder="tt('列名')" />
                    </template>
                  </td>
                </tr>
                <tr>
                  <td v-for="(w, wi) in waterCols" :key="'wv' + wi" class="rs-water-val">
                    <el-select v-if="editable && w.kind === 'bool'" v-model="head[w.key]" size="small" :clearable="false" @change="emit('dirty')">
                      <el-option v-for="o in selectOptions(w.key)" :key="o.value" :label="o.label" :value="o.value" />
                    </el-select>
                    <el-input v-else-if="editable" v-model="head[w.key]" size="small" class="rs-c-in" @input="emit('dirty')" />
                    <template v-else>{{ head[w.key] || '' }}</template>
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>

    <!-- ═══ 3.数据记录表(样品组列随样品数,总宽恒定:组总宽÷列数) ═══ -->
    <table class="rs-t rs-dt">
      <colgroup>
        <col v-if="!dtHidden('冲水时间')" :style="{ width: dtW(130, 84) + 'px' }" />
        <col v-if="!dtHidden('累计进水（L）')" :style="{ width: dtW(96, 66) + 'px' }" />
        <col v-if="!dtHidden('水温（℃）')" :style="{ width: dtW(80, 58) + 'px' }" />
        <template v-for="n in sampleCount" :key="'cp' + n">
          <col v-if="!dtHidden(`压力（PSI)样品${n}`)" :style="{ width: pressColW + 'px' }" />
        </template>
        <col v-if="!dtHidden('原水含量（ug/L）5号缸')" :style="{ width: dtW(96, 66) + 'px' }" />
        <template v-for="n in sampleCount" :key="'co' + n">
          <col v-if="!dtHidden(`出水含量（ug/L）样品${n}`)" :style="{ width: outColW + 'px' }" />
        </template>
        <template v-for="n in sampleCount" :key="'cr' + n">
          <col v-if="!dtHidden(`去除率%样品${n}`)" :style="{ width: outColW + 'px' }" />
        </template>
        <col v-if="!dtHidden('测试时间')" :style="{ width: dtW(110, 76) + 'px' }" />
        <!-- 自定义列（运行时新增，追加在硬编码列之后） -->
        <col v-for="(e, ei) in extCols" :key="'cx' + ei" :style="{ width: extColW(e) + 'px' }" />
        <col v-if="editable" style="width:60px" />
      </colgroup>
      <tbody>
        <tr><td :colspan="dtColSpan" class="rs-sectionbar">
          {{ tt('3.数据记录表') }}
          <span v-if="editable" class="rs-tool no-print" :title="tt('可改列名(别名)与显隐,全用户共享')" @click="openFieldEdit"><el-icon><EditPen /></el-icon>{{ tt('字段编辑') }}</span>
        </td></tr>
        <tr class="rs-grp">
          <th v-if="!dtHidden('冲水时间')" class="rs-th" rowspan="2">{{ dtLabel('冲水时间') }}</th>
          <th v-if="!dtHidden('累计进水（L）')" class="rs-th" rowspan="2">{{ dtLabel('累计进水（L）') }}</th>
          <th v-if="!dtHidden('水温（℃）')" class="rs-th" rowspan="2">{{ dtLabel('水温（℃）') }}</th>
          <th v-if="dtGroupSpan('压力')" class="rs-th" :colspan="dtGroupSpan('压力')">{{ dtGroupLabel('压力') }}</th>
          <th v-if="!dtHidden('原水含量（ug/L）5号缸')" class="rs-th" rowspan="2">{{ dtLabel('原水含量（ug/L）5号缸', '原水含量（ug/L）') }}</th>
          <th v-if="dtGroupSpan('出水')" class="rs-th" :colspan="dtGroupSpan('出水')">{{ dtGroupLabel('出水') }}</th>
          <th v-if="dtGroupSpan('去除率')" class="rs-th" :colspan="dtGroupSpan('去除率')">{{ dtGroupLabel('去除率') }}</th>
          <th v-if="!dtHidden('测试时间')" class="rs-th" rowspan="2">{{ dtLabel('测试时间') }}</th>
          <template v-for="(h, hi) in extHeadCells" :key="'exh' + hi">
            <th v-if="h.type === 'group'" class="rs-th" :colspan="h.span">{{ h.label }}</th>
            <th v-else class="rs-th" rowspan="2">{{ h.label }}</th>
          </template>
          <th v-if="editable" class="rs-th rs-th-op" rowspan="2"></th>
        </tr>
        <tr class="rs-grp2">
          <template v-for="n in sampleCount" :key="'hp' + n">
            <th v-if="!dtHidden(`压力（PSI)样品${n}`)" class="rs-th">{{ dtLabel(`压力（PSI)样品${n}`, `样品${n}`) }}</th>
          </template>
          <template v-for="n in sampleCount" :key="'ho' + n">
            <th v-if="!dtHidden(`出水含量（ug/L）样品${n}`)" class="rs-th">{{ dtLabel(`出水含量（ug/L）样品${n}`, `样品${n}`) }}</th>
          </template>
          <template v-for="n in sampleCount" :key="'hr' + n">
            <th v-if="!dtHidden(`去除率%样品${n}`)" class="rs-th">{{ dtLabel(`去除率%样品${n}`, `样品${n}`) }}</th>
          </template>
          <th v-for="(e, ei) in extSubCols" :key="'exs' + ei" class="rs-th">{{ e.label }}</th>
        </tr>
        <tr v-for="(row, i) in items" :key="row.id ?? ('new' + i)">
          <td v-if="!dtHidden('冲水时间')" class="rs-td"><el-input v-if="editable" v-model="row['冲水时间']" size="small" class="rs-c-in" @input="emit('dirty')" /><span v-else class="rs-txt">{{ row['冲水时间'] || ' / ' }}</span></td>
          <td v-if="!dtHidden('累计进水（L）')" class="rs-td"><el-input v-if="editable" v-model="row['累计进水（L）']" size="small" class="rs-c-in" @input="emit('dirty')" /><span v-else class="rs-txt">{{ row['累计进水（L）'] || ' / ' }}</span></td>
          <td v-if="!dtHidden('水温（℃）')" class="rs-td"><el-input v-if="editable" v-model="row['水温（℃）']" size="small" class="rs-c-in" @input="emit('dirty')" /><span v-else class="rs-txt">{{ row['水温（℃）'] || ' / ' }}</span></td>
          <template v-for="n in sampleCount" :key="'dp' + n">
            <td v-if="!dtHidden(`压力（PSI)样品${n}`)" class="rs-td">
              <div class="rs-combo">
                <el-input v-if="editable" v-model="row[`压力（PSI)样品${n}`]" size="small" class="rs-c-in hl" placeholder="压力" @input="emit('dirty')" />
                <el-input v-if="editable" v-model="row[`流速（L/min)样品${n}`]" size="small" class="rs-c-in hl" placeholder="流速" @input="emit('dirty')" />
                <span v-else class="rs-txt">{{ combo(row, `压力（PSI)样品${n}`, `流速（L/min)样品${n}`) }}</span>
              </div>
            </td>
          </template>
          <td v-if="!dtHidden('原水含量（ug/L）5号缸')" class="rs-td"><el-input v-if="editable" v-model="row['原水含量（ug/L）5号缸']" size="small" class="rs-c-in" @input="emit('dirty')" /><span v-else class="rs-txt">{{ row['原水含量（ug/L）5号缸'] || ' / ' }}</span></td>
          <template v-for="n in sampleCount" :key="'do' + n">
            <td v-if="!dtHidden(`出水含量（ug/L）样品${n}`)" class="rs-td"><el-input v-if="editable" v-model="row[`出水含量（ug/L）样品${n}`]" size="small" class="rs-c-in" @input="emit('dirty')" /><span v-else class="rs-txt">{{ row[`出水含量（ug/L）样品${n}`] || ' / ' }}</span></td>
          </template>
          <template v-for="n in sampleCount" :key="'dr' + n">
            <td v-if="!dtHidden(`去除率%样品${n}`)" class="rs-td"><el-input v-if="editable" v-model="row[`去除率%样品${n}`]" size="small" class="rs-c-in" @input="emit('dirty')" /><span v-else class="rs-txt">{{ row[`去除率%样品${n}`] || ' / ' }}</span></td>
          </template>
          <td v-if="!dtHidden('测试时间')" class="rs-td"><el-input v-if="editable" v-model="row['测试时间']" size="small" class="rs-c-in" @input="emit('dirty')" /><span v-else class="rs-txt">{{ row['测试时间'] || ' / ' }}</span></td>
          <!-- 自定义列：编辑态给输入框，只读态给纯文本（数据键=字段 label） -->
          <td v-for="(e, ei) in extCols" :key="'extd' + ei" class="rs-td">
            <el-input v-if="editable" v-model="row[e.key]" size="small" class="rs-c-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ row[e.key] || ' / ' }}</span>
          </td>
          <td v-if="editable" class="rs-td rs-td-op"><span class="rs-op-add" @click="addRow(i)">＋</span><span class="rs-op-del" @click="removeRow(i)">×</span></td>
        </tr>
        <tr v-if="!items.length"><td :colspan="dtColSpan" class="rs-empty">—</td></tr>
      </tbody>
    </table>
    <div v-if="editable" class="rs-add" @click="addRow(-1)">＋ {{ tt('新增数据记录行') }}</div>

    <!-- ═══ 4.数据结论 ═══ -->
    <table class="rs-t">
      <tbody>
        <tr><td colspan="3" class="rs-sectionbar">{{ tt('4.数据结论') }}</td></tr>
        <tr>
          <td class="rs-td rs-conclusion" colspan="3">
            <el-input v-if="editable" v-model="head['数据结论']" type="textarea" :autosize="{ minRows: 2, maxRows: 12 }" size="small" class="rs-t-in" @input="emit('dirty')" />
            <span v-else class="rs-txt">{{ head['数据结论'] || '' }}</span>
          </td>
        </tr>
      </tbody>
    </table>
    <RefPickDialog v-model="prodRefVisible" :field="prodRefField" mode="header" @confirm="onProdRefConfirm" />
    <!-- 编号左右双源选择(2026-10-29):左=立项申请项目编号,右=测试申请单单据编号 -->
    <DocNoPickDialog v-model="docNoPickVisible" :field="docNoRefField" @confirm="onDocNoPickConfirm" />

    <!-- ═══ 字段编辑(3.数据记录表):列别名/显隐可改,应对复杂测试环境 ═══ -->
    <el-dialog v-model="fieldEditVisible" :title="tt('字段编辑')" width="620px" append-to-body>
      <div class="fe-list">
        <div v-for="(row, idx) in fieldEditRows" :key="idx" class="fe-row">
          <span class="fe-key" :title="row.key">{{ row.key }}</span>
          <span class="fe-label">{{ tt(row.label) }}</span>
          <el-input
            :model-value="row.alias"
            @update:model-value="(v) => { row.alias = v }"
            size="small"
            :placeholder="tt(row.label)"
            clearable
            class="fe-alias"
          />
          <!-- 动态样品列(样品N)的显隐开关禁用:列数只跟「样品数」走,不许被字段编辑隐藏 -->
          <el-checkbox :model-value="row.visible" :disabled="row.dynamic" @update:model-value="(v) => { row.visible = v }" class="fe-vis" :title="row.dynamic ? tt('动态样品列随「样品数」增删，不可隐藏') : tt('不勾选=该列不显示/不导出')" />
        </div>
      </div>
      <div style="margin-top:8px;color:#909399;font-size:12px">{{ tt('留空=沿用原名;修改全局生效(所有用户共享)') }}</div>
      <template #footer>
        <el-button @click="fieldEditVisible = false">{{ tt('取消') }}</el-button>
        <el-button type="primary" @click="saveFieldEdit">{{ tt('保存') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { tt } from '@/i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import request from '@/core/request'
import RefPickDialog from './RefPickDialog.vue'
import DocNoPickDialog from './DocNoPickDialog.vue'
import { buildColumnPrefsPayload, isColumnHiddenFor, resolveColumnLabel } from '@core/sheet/columnPrefs'
import { pickExtFields } from '@core/panel/extCols.js'
// 按样品铺开的字段名单(样品信息/测试装置及编号/样品配方 + 明细三组)—— 减列清空走它,
// 漏登记一处就只在"减列"时才暴露(2026-09-30 样品配方即因此漏掉),故集中成单一真源
import { clearSampleColumn, isDynamicSampleKey, sampleDetailKeys, SAMPLE_SHEET_GROUPS } from '@core/sheet/sampleCols'

const props = defineProps({
  head: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  editable: { type: Boolean, default: false },
  // 面板元数据(可选):原水水质条件的指标列清单/显示名覆盖从这里来(服务端 yj_panel.config 下发)。
  // 不传时退回内置 8 指标 —— 老调用点行为不变。
  metadata: { type: Object, default: () => ({}) },
  /**
   * 明细字段清单(元数据下发的 fieldSpec)。用来识别**运行时新增的自定义列**：
   * 不在本组件硬编码列集里的那些字段，会追加到「3.数据记录表」最后一列之后。
   * 口径与配置驱动那套同源 —— 见 @core/panel/extCols.pickExtFields（含单测）。
   */
  detailFields: { type: Array, default: () => [] },
  /**
   * 本纸面所属面板码（2026-12-12）。
   *   原先「字段编辑」保存与「原水水质条件」行标签保存都把 panelCode **写死** RD_FILTER_EFF ——
   *   本组件当前只被功能性滤效用到，但写死意味着：一旦给别的数据记录表复用，用户在字段编辑里改的
   *   别名会全部存到 RD_FILTER_EFF 名下，看起来就是「改了没效果」。改成由调用方传入。
   */
  panelCode: { type: String, default: 'RD_FILTER_EFF' },
})
const emit = defineEmits(['dirty'])

const fieldMap = computed(() => new Map(props.fields.map((f) => [f.dataName || f.code, f])))
function selectOptions(key) {
  const f = fieldMap.value.get(key)
  const opts = f?.options || []
  return opts.map((o) => (typeof o === 'object' ? { value: o.value ?? o.label, label: o.label ?? o.value } : { value: o, label: o }))
}

// ── 参照字段(文档编号 → 立项申请右上角编号):点击单元格弹参照,确认后按 refMap 带回(密级等) ──
function isRefKey(key) {
  if (!key) return false
  const f = fieldMap.value.get(key)
  return !!(f && f.refPanel)
}
const prodRefVisible = ref(false)
const prodRefKey = ref('')
const prodRefField = computed(() => fieldMap.value.get(prodRefKey.value) || null)
function openProdRef(key) {
  if (!props.editable || !isRefKey(key)) return
  prodRefKey.value = key
  prodRefVisible.value = true
}
/**
 * 「文档编号」的左右双源选择(2026-10-29 用户口径「选择编号的弹窗改为左右两边」)。
 * 左栏沿用该字段自己的参照定义(立项申请项目编号),右栏是测试申请单的单据编号;
 * 两种来源写同一个字段 —— 这格表示"本记录表关联到哪张单据"。
 */
const docNoPickVisible = ref(false)
const docNoRefField = computed(() => fieldMap.value.get('文档编号') || null)
function openDocNoPick() {
  if (!props.editable || !isRefKey('文档编号')) return
  docNoPickVisible.value = true
}
function onDocNoPickConfirm(value) {
  const v = String(value || '').trim()
  if (!v) return
  props.head['文档编号'] = v
  emit('dirty')
}
function onProdRefConfirm(rows) {
  const f = prodRefField.value
  const source = rows?.[0]
  if (!f || !source) return
  const refField = f.refField || f.dataName
  props.head[prodRefKey.value] = source[refField] ?? ''
  for (const m of f.refMap || []) {
    if (m && source[m.from] !== undefined) props.head[m.to || m.from] = source[m.from]
  }
  prodRefVisible.value = false
  emit('dirty')
}

// ── 3.数据记录表:列名(别名)与显隐可配置,与其余 7 张同一接口(字段编辑) ──
// 分组表头(取样前样品/出水含量/去除率)各管"样品数"列;隐藏一列时分组标题 colspan 自动收缩,全隐藏则整组不渲染。
// ── 动态样品列(2026-09-11):默认 2 列,2~6 列可调 ──
// 计数存头字段「样品数」(物理列 预置到 样品6,见 tools/migrate-filter-eff-samples.sql);
// 加列即时生效;减列**清空被减列数据**(用户口径,确认弹窗);总表宽恒定——样品组总宽不变,列宽=组总宽÷列数。
// 1.基本信息 里**按样品铺开**的行 = 样品信息 / 测试装置及编号 / 样品配方(三者列数恒等于 样品数;
// 样品配方 2026-09-30 由"一格跨全部样品"改为每样品一格,与设计原表 C10:G10+H10:L10 分块一致)。
// ⚠ 字段名单别在组件里手写:见 core/sheet/sampleCols.js(加/减列都按它走)
const MIN_SAMPLES = 2
const MAX_SAMPLES = 6
const sampleCount = computed(() => {
  const n = parseInt(props.head?.['样品数'], 10)
  return Math.min(MAX_SAMPLES, Math.max(MIN_SAMPLES, Number.isFinite(n) ? n : MIN_SAMPLES))
})
async function setSampleCount(n) {
  if (!props.editable) return
  const cur = sampleCount.value
  if (n === cur) return
  if (n < MIN_SAMPLES) return ElMessage.warning(tt('已是最少列数'))
  if (n > MAX_SAMPLES) return ElMessage.warning(tt('已是最大列数'))
  if (n < cur) {
    try {
      await ElMessageBox.confirm(tt('减少样品列将清空该列已填数据，确定减少吗？'), tt('减少样品列'),
        { type: 'warning', confirmButtonText: tt('确定'), cancelButtonText: tt('取消') })
    } catch { return /* 取消 */ }
    // 清空被减列:头字段(样品信息/测试装置及编号/样品配方)+ 每行明细(压力/流速/出水含量/去除率)
    // —— 字段名单在 core/sheet/sampleCols.js(单一真源,单测钉住;别再往这里手写清单)
    clearSampleColumn(props.head, cur)
  }
  props.head['样品数'] = String(n)
  emit('dirty')
}
/**
 * 表格设计总宽(px) = 130+96+80+220+96+192+192+110+60。
 * 「3.数据记录表」原本是**总宽恒定**模型:样品组按 组总宽÷列数 分摊,整表始终等于这个数。
 */
const DT_BASE_TOTAL = 1176
/**
 * 新增自定义列后的**等比压缩系数**(2026-11-11 用户口径)。
 *
 * <p>用户原话:「新增的会超出对应的行宽，应该改为自适应压缩前面的行宽」——
 * 原实现把自定义列**追加**在固定总宽之外，列一多就撑出纸面（实测加 1 列即溢出）。</p>
 *
 * <p>口径：所有列（既有 + 新增）一起按 `设计总宽 ÷ 实际总宽` 等比压缩，
 * 下限 0.5（再小就到不了可填宽度）；压缩后整表仍等于设计总宽，纸面不溢出。</p>
 */
const extTotalW = computed(() => extCols.value.reduce((sum, e) => sum + (Number(e.w) || 120), 0))
const dtScale = computed(() => {
  const all = DT_BASE_TOTAL + extTotalW.value
  if (all <= DT_BASE_TOTAL) return 1
  return Math.max(0.5, DT_BASE_TOTAL / all)
})
/** 既有列宽：按压缩系数缩，带下限（避免压成看不清） */
function dtW(base, min) {
  return Math.max(min, Math.round(base * dtScale.value))
}
/** 自定义列宽：同样参与压缩，下限 64px（列名 + 一个数字还看得见） */
const extColW = (e) => Math.max(64, Math.round((Number(e.w) || 120) * dtScale.value))
/** 样品组列宽:组总宽÷当前列数(再乘压缩系数;下限防过窄) */
const pressColW = computed(() => Math.max(34, Math.floor((220 * dtScale.value) / sampleCount.value)))
const outColW = computed(() => Math.max(30, Math.floor((192 * dtScale.value) / sampleCount.value)))
/** 某样品组的物理列键(1..样品数);列数恒等于样品数,见 sampleCols.sampleDetailKeys */
function sampleKeys(prefix) {
  return sampleDetailKeys(prefix, sampleCount.value)
}
/** 组名 → 字段前缀(与 sampleCols.SAMPLE_SHEET_GROUPS 同源;分组标题仍走 i18n) */
const DT_GROUPS = Object.fromEntries(
  SAMPLE_SHEET_GROUPS.map((g) => [g.name, { label: g.label, prefix: g.prefix }]),
)
/** 数据记录表全部物理列(键=数据键,label=纸面默认表头;样品列到 6,字段编辑可管全部) */
const DT_COLUMNS = (() => {
  const cols = [
    { key: '冲水时间', label: '冲水时间' },
    { key: '累计进水（L）', label: '累计进水（L）' },
    { key: '水温（℃）', label: '水温（℃）' },
  ]
  for (let n = 1; n <= MAX_SAMPLES; n++) cols.push({ key: `压力（PSI)样品${n}`, label: `样品${n}（压力/流速）` })
  cols.push({ key: '原水含量（ug/L）5号缸', label: '原水含量（ug/L）' })
  for (let n = 1; n <= MAX_SAMPLES; n++) cols.push({ key: `出水含量（ug/L）样品${n}`, label: `样品${n}` })
  for (let n = 1; n <= MAX_SAMPLES; n++) cols.push({ key: `去除率%样品${n}`, label: `样品${n}` })
  cols.push({ key: '测试时间', label: '测试时间' })
  return cols
})()
/** 当前渲染的列键序(固定列 + 各样品组 1..样品数 中未隐藏者) */
const dtRenderedKeys = computed(() => {
  const keys = []
  for (const k of ['冲水时间', '累计进水（L）', '水温（℃）']) if (!dtHidden(k)) keys.push(k)
  for (const k of sampleKeys(DT_GROUPS.压力.prefix)) if (!dtHidden(k)) keys.push(k)
  if (!dtHidden('原水含量（ug/L）5号缸')) keys.push('原水含量（ug/L）5号缸')
  for (const k of sampleKeys(DT_GROUPS.出水.prefix)) if (!dtHidden(k)) keys.push(k)
  for (const k of sampleKeys(DT_GROUPS.去除率.prefix)) if (!dtHidden(k)) keys.push(k)
  if (!dtHidden('测试时间')) keys.push('测试时间')
  return keys
})
function dtFieldOf(key) {
  return fieldMap.value.get(key)
}
function dtHidden(key) {
  // 动态样品列(压力/流速/出水/去除率 样品N)恒显示:必须随样品数增删,
  // 不受 yj_field.visible / 角色字段视图的隐藏偏好影响(2026-11-20 生产事故,见 columnPrefs.isColumnHiddenFor)
  return isColumnHiddenFor(key, dtFieldOf(key))
}

// ── 原水水质条件:指标列清单 + 显示名覆盖(2026-10-29) ──
/** 内置兜底:服务端没下发 waterIndicators 时按这 8 个铺(改造前的版式) */
const WATER_DEFAULT = [
  { key: '原水自来水', name: '自来水', kind: 'bool' },
  { key: '原水纯水', name: '纯水', kind: 'bool' },
  { key: '原水超纯水', name: '超纯水', kind: 'bool' },
  { key: '原水PH', name: 'PH', kind: 'text' },
  { key: '原水TDS', name: 'TDS', kind: 'text' },
  { key: '缸内自来水VOC浓度', name: '缸内自来水VOC浓度', kind: 'text' },
  { key: '自来水加氯浓度', name: '自来水加氯浓度', kind: 'text' },
  { key: '水温', name: '水温℃', kind: 'text' },
]
/** 显示名覆盖(原名 → 新名):只改显示,数据键与物理列不动 */
const rowLabels = computed(() => (props.metadata?.rowLabels && typeof props.metadata.rowLabels === 'object') ? props.metadata.rowLabels : {})
function labelOver(name) {
  return rowLabels.value[name] || name
}
/** 行标题(默认「原水水质条件」,可在编辑态改名) */
const waterRowTitle = computed(() => tt(labelOver('原水水质条件')))
/** 指标列(名称已套用覆盖);draft 是编辑态里的输入框绑定,确认时才提交 */
const waterCols = ref([])
function syncWaterCols() {
  const list = Array.isArray(props.metadata?.waterIndicators) && props.metadata.waterIndicators.length
    ? props.metadata.waterIndicators
    : WATER_DEFAULT
  waterCols.value = list.map((w) => ({
    key: String(w.key || ''),
    // 列名:rowLabels 覆盖优先,其次元数据里的 name,最后回退数据键
    name: labelOver(String(w.name || w.key || '')),
    kind: String(w.kind || 'text') === 'bool' ? 'bool' : 'text',
    draft: labelOver(String(w.name || w.key || '')),
  }))
}
watch(() => [props.metadata?.waterIndicators, props.metadata?.rowLabels], syncWaterCols, { immediate: true, deep: true })

/** 编辑态:改行标题 + 指标列名,提交到 yj_panel.config(数据键不动) */
const waterEditOn = ref(false)
const waterRowDraft = ref('')
function toggleWaterEdit() {
  if (!props.editable) return
  if (!waterEditOn.value) {
    // 进编辑态:把当前显示名灌进草稿
    syncWaterCols()
    waterRowDraft.value = labelOver('原水水质条件')
    waterEditOn.value = true
    return
  }
  saveWaterLabels()
}
async function saveWaterLabels() {
  const cols = waterCols.value.map((w) => ({ key: w.key, name: String(w.draft || '').trim() }))
  try {
    const res = await request.post('/px/saveRowLabels', {
      panelCode: props.panelCode,
      rowLabel: String(waterRowDraft.value || '').trim(),
      cols,
    })
    if (res && res.code && res.code !== 200) {
      ElMessage.error(res.message || tt('保存失败'))
      return
    }
    ElMessage.success(tt('已保存'))
    waterEditOn.value = false
    emit('refresh-config')
  } catch (e) {
    ElMessage.error(tt('保存失败') + ':' + (e?.response?.data?.message || e?.message || ''))
  }
}
function dtLabel(key, fallback) {
  return resolveColumnLabel(dtFieldOf(key), fallback || key)
}
function dtGroupSpan(name) {
  // 分组 colspan = 该组实际渲染列数;动态样品列恒显示 ⇒ 恒等于样品数
  return sampleKeys(DT_GROUPS[name]?.prefix || '').filter((k) => !dtHidden(k)).length
}
function dtGroupLabel(name) {
  const g = DT_GROUPS[name]
  return g ? tt(g.label) : ''
}
/* ── 运行时新增的自定义列（2026-11-11 用户口径）─────────────────────────────────
 * 本组件的列是照《04数据记录表.xlsx》**手写**的（每列一个 v-if + 一个 <th>/<td>），
 * 所以自定义列不能靠"合并配置"实现，得在硬编码列**之后**追加一段循环渲染。
 * 判定口径与配置驱动的 7 张表同源：@core/panel/extCols.pickExtFields。
 * ⚠ 表头是**两行结构**（分组行 + 子列行）：无分组的自定义列用 rowspan=2 占两行；
 *   有分组的在分组行占一格 colspan、子列行再各占一格 —— 与既有 压力/出水/去除率 同构。 */
/**
 * 本组件**已经渲染**的全部数据键 = 表头列集 ∪ 「压力/流速」组合格里那个不单独成列的流速键。
 * ⚠ 漏掉后者会把它误判成"自定义列"，凭空多出一排「流速（L/min)样品N」列（实测踩过）。
 */
const extKnownKeys = computed(() => {
  const known = new Set(DT_COLUMNS.map((c) => c.key))
  for (let n = 1; n <= MAX_SAMPLES; n++) known.add(`流速（L/min)样品${n}`)
  return known
})
const extCols = computed(() => pickExtFields(props.detailFields, extKnownKeys.value))
/** 表头第一行的自定义格：{type:'group',label,span} 或 {type:'plain',key,label} */
const extHeadCells = computed(() => {
  const out = []
  for (const e of extCols.value) {
    const g = e._group
    const last = out[out.length - 1]
    if (g && last && last.type === 'group' && last.label === g) { last.span += 1; continue }
    out.push(g ? { type: 'group', label: g, span: 1 } : { type: 'plain', key: e.key, label: e.key })
  }
  return out
})
/** 表头第二行的自定义格（只有分组列需要） */
const extSubCols = computed(() => extCols.value.filter((e) => e._group))

const dtColSpan = computed(() => dtRenderedKeys.value.length + extCols.value.length + (props.editable ? 1 : 0))

/** 字段编辑弹窗:改列别名/显隐(存 yj_field.alias/visible,全用户共享) */
const fieldEditVisible = ref(false)
const fieldEditRows = ref([])
function openFieldEdit() {
  fieldEditRows.value = DT_COLUMNS.map((col) => {
    const f = dtFieldOf(col.key)
    const alias = f && f.displayName && f.displayName !== f.dataName ? String(f.displayName) : ''
    // 动态样品列(样品N)的显隐开关禁用且恒为勾选:列数只由「样品数」决定,
    // 历史上把它们勾掉会把加列后的新列永久藏起来(2026-11-20 生产事故)
    const dynamic = isDynamicSampleKey(col.key)
    const visible = dynamic ? true : !dtHidden(col.key)
    return { key: col.key, label: col.label, alias, originalAlias: alias, visible, originalVisible: visible, dynamic }
  })
  fieldEditVisible.value = true
}
async function saveFieldEdit() {
  const changed = buildColumnPrefsPayload(fieldEditRows.value)
  if (!changed.length) {
    fieldEditVisible.value = false
    return
  }
  try {
    // 该组件只服务功能性滤效面板;接口与其余 7 张数据记录表一致
    const res = await request.post('/px/saveColumnPrefs', { panelCode: props.panelCode, columns: changed })
    if (res && res.code && res.code !== 200) {
      ElMessage.error(res.message || tt('保存失败'))
      return
    }
    ElMessage.success(tt('字段编辑已保存'))
    fieldEditVisible.value = false
    emit('refresh-config')
  } catch (e) {
    ElMessage.error(tt('保存失败'))
  }
}

// ── 校验定位(供 PanelxList 保存校验调用):滚动到该字段并琥珀闪烁 ──
function focusField(label) {
  if (!label) return false
  nextTick(() => {
    const root = document.querySelector('.drc-sheet') || document.querySelector('.record-sheet')
    if (!root) return
    const el = [...root.querySelectorAll('td.rs-label, .rs-topic-cell, th')]
      .find((e) => (e.textContent || '').trim() === label)
      || [...root.querySelectorAll('td.rs-label, .rs-topic-cell, th')]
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

/** 取样前组合显示:流速 / 压力(复刻 Excel "1.93/61.1") */
function combo(row, pKey, fKey) {
  const p = row[pKey] || ''
  const f = row[fKey] || ''
  if (!p && !f) return ' / '
  return `${f}/${p}`
}

const items = computed(() => {
  const d = props.head?.detail
  return d && Array.isArray(d.items) ? d.items : []
})
function touch() {
  const d = props.head.detail || (props.head.detail = {})
  if (!Array.isArray(d.items)) d.items = []
  return d.items
}
function addRow(i) {
  const arr = touch()
  if (i >= 0) arr.splice(i + 1, 0, {})
  else arr.push({})
  emit('dirty')
}
function removeRow(i) {
  const d = props.head.detail
  if (d && Array.isArray(d.items)) d.items.splice(i, 1)
  emit('dirty')
}
</script>

<style scoped>
/* ═══ 纸张/表基础 ═══ */
.record-sheet {
  width: 1180px;
  max-width: 100%;
  margin: 16px auto 26px;
  background: #fff;
  font-size: 14px;
  color: #222;
}
.rs-t {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}
.rs-t :deep(.el-input__wrapper),
.rs-t :deep(.el-input__wrapper.is-focus),
.rs-t :deep(.el-textarea__inner),
.rs-t :deep(.el-textarea__inner:focus) {
  box-shadow: none !important;
  border: none;
  background: transparent;
  padding: 0;
}
.rs-t :deep(.el-input__inner),
.rs-t :deep(.el-textarea__inner) {
  font-size: 13.5px;
  line-height: 1.6;
  padding: 0;
}
.rs-td {
  border: 1px solid #7f7f7f;
  padding: 4px 8px;
  vertical-align: middle;
  background: #fff;
}
.rs-label {
  background: #d9d9d9;
  color: #333;
  text-align: center;
  font-weight: 500;
}
.rs-txt {
  white-space: pre-wrap;
  word-break: break-all;
  line-height: 1.7;
}
.rs-t-in {
  width: 100%;
}
.rs-c-in {
  width: 100%;
}

/* ═══ 报告头 ═══ */
.rs-company-cell {
  font-family: 'KaiTi', 'STKaiti', 'SimSun', serif;
  font-style: italic;
  font-size: 17px;
  color: #333;
  padding: 7px 14px !important;
}
.rs-docno {
  text-align: right;
  font-family: 'KaiTi', 'STKaiti', 'SimSun', serif;
  font-weight: 600;
  font-style: italic;
  font-size: 14px;
  padding: 6px 14px !important;
  vertical-align: middle;
}
/* ═══ 编号格：前缀 + 编号同一行（2026-11-20 用户报障「叠成上下两行」）═══
   与 RecordSheetPanels 的 .rs-docno-line--pre / .rs-docno-pre **同一套规则**（两处不许漂）。
   根因：前缀是行内 span、编号值/参照框是块级 div ⇒ 原样排必然分成两行。
   改法：外层一行 flex + nowrap；值区不缩（flex:0 0 auto），值过长时靠 flex-end 的负剩余
   空间朝**左**溢出到公司名右侧的留白 —— 不换行、不省略、不截断，也不把前缀挤到上一行。
   ⚠ flex 只加在这层内层 div，**不加 <td>**：td 一旦不再是 table-cell 会另生匿名格。 */
.rs-docno-line--pre {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  min-width: 0;
  white-space: nowrap;
}
/* 值区不缩：否则 flex 会把编号压窄，nowrap 的文字溢到相邻格/页边 */
.rs-docno-line--pre > * {
  flex: 0 0 auto;
}
/* 参照框：有富余时铺满剩余宽度；格子窄时保持整串编号宽度（min-content=max-content）⇒ 整行朝左溢出 */
.rs-docno-line--pre > .rs-ref-ctl {
  flex: 1 1 auto;
  min-width: max-content;
}
/* 参照文本默认允许折行（供别的格子），编号格里必须单行 */
.rs-docno-line--pre .rs-ref-text {
  white-space: nowrap;
}
/* 编号格标签前缀(2026-11-20 用户口径「所有数据记录表右上角加一个项目编号前缀」):
   与 RecordSheetPanels 的 .rs-docno-pre **同款**(两处值不许各自漂);纯展示,打印态照常显示。
   间距不写 margin，统一由 .rs-docno-line--pre 的 gap 给。 */
.rs-docno-pre {
  flex: none;
  white-space: nowrap;
  font-size: 12px;
  color: #595959;
}
/* 打印两条路径（浏览器打印 / 侧栏「打印」按钮）都保持编号单行，不换行、不截断 */
@media print {
  .rs-docno-line--pre,
  .rs-docno-line--pre * {
    white-space: nowrap !important;
    overflow: visible !important;
    text-overflow: clip !important;
  }
}
body.approval-printing .rs-docno-line--pre,
body.approval-printing .rs-docno-line--pre * {
  white-space: nowrap !important;
  overflow: visible !important;
  text-overflow: clip !important;
}
.rs-docno-text {
  display: inline-block;
  min-width: 150px;
  text-align: right;
  letter-spacing: 1px;
}
.rs-docno-input {
  width: 160px;
}
.rs-docno-input :deep(.el-input__inner) {
  text-align: right;
  font-style: italic;
  font-family: 'KaiTi', 'STKaiti', 'SimSun', serif;
}
/* 字段编辑入口样式已并入全局 .rs-tool(2026-10-17 纸面小入口统一成一种样式,见 styles/index.css) */
.fe-list {
  max-height: 420px;
  overflow-y: auto;
  border: 1px solid #e4e7ed;
  border-radius: 4px;
  padding: 4px 0;
}
.fe-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-bottom: 1px solid #f0f0f0;
}
.fe-row:last-child { border-bottom: none; }
.fe-key {
  flex: none;
  width: 130px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  color: #606266;
}
.fe-label {
  flex: none;
  width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  color: #909399;
}
.fe-alias { flex: 1; min-width: 120px; }
.fe-vis { flex: none; }

/* 参照单元格(文档编号 -> 立项申请右上角编号):拟态输入框,点击弹参照 */
.rs-ref-ctl {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 24px;
  padding: 0 4px;
  border: 1px dashed #b9c0c8;
  border-radius: 3px;
  cursor: pointer;
  background: #fafbfc;
  font-style: normal;
  font-weight: 400;
}
.rs-ref-ctl:hover {
  border-color: var(--el-color-primary, #409eff);
  background: #f0f6ff;
}
.rs-ref-text {
  flex: 1;
  /* 只读格 = 打印口径：整段显示，不再用省略号吞字（同 RecordSheetPanels 的体检结论） */
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
  font-size: 12.5px;
  color: #333;
  text-align: right;
}
.rs-ref-ico {
  flex-shrink: 0;
  font-size: 13px;
  color: var(--el-color-primary, #409eff);
}
.rs-topic-cell {
  padding: 12px 14px 14px 30px !important;
  vertical-align: middle;
}
/* 校验定位闪烁:琥珀高亮约3秒(保存必填缺失时) */
@keyframes drcFieldBlink {
  0%, 100% { box-shadow: none; }
  50% { box-shadow: 0 0 0 3px rgba(250, 173, 20, 0.55); background: #ffe58f; }
}
.field-blink {
  animation: drcFieldBlink 0.65s ease-in-out 5;
  outline: 2px solid #faad14;
  outline-offset: -2px;
}
.rs-topic {
  font-family: 'SimSun', 'Songti SC', serif;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #333;
  display: block;
  text-align: center;
}
.rs-topic-input {
  width: 90%;
}
.rs-topic-input :deep(.el-input__inner) {
  font-family: 'SimSun', 'Songti SC', serif;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #333;
  text-align: center;
  height: 40px;
}
.rs-info-cell {
  padding: 0 !important;
  vertical-align: top !important;
}
.rs-irow {
  display: flex;
  border-bottom: 1px solid #7f7f7f;
  min-height: 34px;
}
.rs-irow:last-child {
  border-bottom: none;
}
.rs-ilabel {
  width: 90px;
  flex: none;
  background: #d9d9d9;
  text-align: center;
  font-size: 13px;
  padding: 5px 4px;
  border-right: 1px solid #7f7f7f;
}
.rs-ivalue {
  flex: 1;
  padding: 5px 8px;
  font-size: 13px;
  display: flex;
  align-items: center;
}
.rs-ivalue :deep(.el-select) {
  width: 100%;
}

/* ═══ 区块条(cream gray)══════════════════════════════════════════
   原为粉色 #f9dfe2。2026-09-18 改为奶油灰 #ECEAE3(暖调低饱和),
   ⚠ 与 RecordSheetPanels.vue 的同名类**必须同色**(两张纸是一族,色值漂移一眼可见)。 */
.rs-sectionbar {
  background: #ECEAE3;
  border: 1px solid #7f7f7f;
  border-top: none;
  color: #333;
  font-size: 14px;
  font-weight: 700;
  padding: 5px 10px;
  text-align: center;
}
.rs-t > tbody > tr:first-child .rs-sectionbar {
  border-top: 1px solid #7f7f7f;
}

/* ═══ 测试条件 ═══ */
.rs-inner {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
}
.rs-inner td {
  border-left: 1px solid #7f7f7f;
  border-top: 1px solid #7f7f7f;
  border-bottom: 1px solid #7f7f7f;
}
.rs-inner tr:first-child td {
  border-top: none;
}
.rs-inner td:last-child {
  border-right: none;
}
.rs-water-zone {
  padding: 0 !important;
}
.rs-row-mid {
  height: 130px;
}
.rs-water-label {
  vertical-align: middle;
}
.rs-ind-name {
  text-align: center;
  font-size: 13px;
  color: #333;
  min-width: 86px;
}
.rs-ind-name.narrow {
  min-width: 120px;
}
.rs-water-val {
  text-align: center;
  min-width: 86px;
}
.rs-water-val :deep(.el-select) {
  width: 64px;
}

/* ═══ 样品列控制(表格外,紧邻 样品信息 行;打印隐藏) ═══ */
.rs-sample-ctl {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin: 0 0 6px;
  user-select: none;
}
.rs-sample-label { font-size: 12.5px; color: #1c4f8a; }
.rs-sample-btn {
  width: 22px;
  height: 22px;
  line-height: 20px;
  text-align: center;
  border: 1px solid #8fb4e0;
  border-radius: 3px;
  color: #0d5bd3;
  background: #f4f9ff;
  cursor: pointer;
  font-size: 14px;
}
.rs-sample-btn:hover { background: #e8f2ff; }
.rs-sample-btn.dim { color: #b6c2d0; border-color: #d4dde6; background: #f7fafc; cursor: not-allowed; }
.rs-sample-num { min-width: 18px; text-align: center; font-size: 13px; color: #333; font-weight: 600; }
@media print { .rs-sample-ctl { display: none !important; } }

/* ═══ 数据记录表 ═══ */
.rs-th {
  border: 1px solid #7f7f7f;
  background: #9c9c9c;
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  text-align: center;
  padding: 6px 4px;
  vertical-align: middle;
  line-height: 1.35;
  word-break: break-all;
}
.rs-th-op {
  min-width: 60px;
}
.rs-combo {
  display: flex;
  gap: 6px;
  align-items: center;
}
.rs-c-in.hl {
  width: 46%;
}
.rs-dt td {
  height: 27px;
  text-align: center;
}
.rs-dt td .rs-txt {
  white-space: nowrap;
  display: inline-block;
  min-width: 40px;
  text-align: center;
}
.rs-td-op {
  text-align: center;
  white-space: nowrap;
}
.rs-op-add,
.rs-op-del {
  display: inline-block;
  cursor: pointer;
  user-select: none;
  font-size: 14px;
  margin: 0 3px;
}
.rs-op-add {
  color: #0d5bd3;
}
.rs-op-del {
  color: #c0392b;
}
.rs-empty {
  text-align: center;
  color: #98a4b3;
  padding: 14px 0 !important;
}
.rs-add {
  margin: 8px 0 2px;
  padding: 5px 10px;
  border: 1px dashed #8fb4e0;
  border-radius: 4px;
  background: #f4f9ff;
  color: #1c4f8a;
  font-size: 13px;
  text-align: center;
  cursor: pointer;
  user-select: none;
}
.rs-add:hover {
  background: #e8f2ff;
  border-style: solid;
}
.rs-conclusion {
  padding: 10px 14px !important;
}
</style>
