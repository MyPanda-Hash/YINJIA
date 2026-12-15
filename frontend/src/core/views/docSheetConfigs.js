/**
 * 文件类文书面板配置(数据驱动:DocSheet 按配置渲染版式)
 * row 类型:
 *  - field: { num, label, key, max, h, kind:'input'|'textarea', hint?,
 *             second?:{ label, key, kind:'date'|'text' } }   单字段行(second = 同一行右侧的第二字段)
 *  - multi: { num, label, h, subs:[{ label, key, max }] }                  多子区行(如 测试方案)
 * signCells: 底部签名区 [ { label, key, w(蓝格宽), type:'text'|'date', flex(占比), white(白底蓝字) } ]
 * remark:    { label, key, max }  右侧**可填**备注列(立项申请表设计 F5 标签 + F6:G15 填写区);
 *            2026-09-22 前该列是 deco 装饰虚线(只画不填),已被 remark 取代 —— deco 开关与渲染分支已删除
 * 行高 h 的口径:设计 xlsx 的**磅值 × 4/3**(96dpi),合并行取参与合并各行之和;
 *            因控件不得被裁切,DocSheet 对「单字段行/多子区行/阶段框行」一律按 min-height 渲染。
 * 依据与不变量见同目录 docSheetConfigs.test.js(标题/下拉口径/备注区/第 8 行/行高)
 */
/**
 * 定死纸宽的文书面板(2026-10-16 用户口径:「定死纸宽 1242」)。
 * 【为什么必须显式定宽】本文件的面板走 DocSheet.vue,纸面 CSS 是 `width:940px; max-width:100%`,
 *   而外层 PanelxList 的 `.approval-layout :deep(.approval-sheet){flex:1;min-width:0}` 把它变成
 *   **弹性撑满**(flex-basis 归 0,由 flex-grow 分配剩余空间)⇒ 实测 1600 窗口下纸宽 1172~1202px、
 *   随窗口变;只写 width 一句都不生效。
 * 1242 = 产品变更申请单收窄后的纸宽(用户指定的口径),这两张纸与它对齐。
 * 单位 px,值是**纸**(.approval-sheet)的宽,不含右侧 176px 操作栏。
 */
export const FIXED_SHEET_W = {
  RD_APPROVAL: 1242,
  RD_PLAN: 1242,
  // 样品两张单（2026-11-06 表格式纸面）：纸宽 = 模板各列宽之和，否则外层 flex 会把列宽拉伸变形
  RD_SAMPLE_EXT: 1188,
  // 2026-11-18 修（研发管理版面审计发现）：`RD_SAMPLE_ND`（外部-非开发样品）复用
  //   **同一份 `sampleExtSheetCfg`**（PanelxList 里 EXT/ND 共用一个配置），
  //   但这里只登记了 EXT ⇒ ND 的 fixedSheetWidth=0 落回默认纸宽 940，
  //   而表体是 13 列共 1188 ⇒ 表格比纸宽出 249px（实测 paperW=940 / .sg-table=1189）。
  //   同一份配置必须同一纸宽。
  RD_SAMPLE_ND: 1188,
  // 内部单 = 13 列合计 1220（2026-11-11 修正：原写 1450，比列宽和多 230 ⇒ 纸右缘一条空档、
  // 表体只占左侧 1221px，标题「内部（开发样品申请单）」也被纸面滚动容器裁掉 67px）。
  // 钉死口径：FIXED_SHEET_W 与 grid.cols 的 w 之和必须相等，见 docSheetWidth.test.js。
  // 1365 = 13 列 1220 + 进度描述 145（2026-11-11 新增列，纸宽必须跟着走，否则纸右缘空档）
  RD_SAMPLE_INT: 1365,
}

/** 该面板的定死纸宽(px);0 = 保持自适应弹性宽(其余文书面板) */
export function fixedSheetWidth(panelCode) {
  return FIXED_SHEET_W[String(panelCode || '')] || 0
}

/**
 * 纸张右上角「编号」格的**标识文案**(2026-10-28 用户口径:
 * 「立项申请的右上角的文件编号名字改为项目编号」)。
 *
 * 【只改显示名,不动数据键】落库列仍是 `rd_approval.文档编号`、`yj_field.col_name` 仍是
 * 「文档编号」、下游实施计划按「文档编号」参照的关联链路一字不改(ADR-0001 红线:
 * 数据键永远中文、不随口径与语言变化)。所以老单据零迁移、下游零影响。
 *
 * 【为什么按面板登记而不是全局改】实施计划(RD_PLAN)的同一格印的确实是"文档编号"
 * (设计纸面如此),跟着改会把另一张纸改错。没登记的面板回空串 ⇒ 仍走「文档编号：」。
 *
 * ⚠ 值必须是**标签原文**(不带冒号);DocSheet 拼冒号后走 `tt()` 取译名
 *   (en 词条键 = `'项目编号：'`,少这条英文界面下这一格会掉回中文)。
 */
const DOCNO_LABEL = { RD_APPROVAL: '项目编号' }

/** 该面板右上角编号格的标识(不带冒号);'' = 保持「文档编号」 */
export function docnoLabel(panelCode) {
  return DOCNO_LABEL[String(panelCode || '')] || ''
}

export const approvalSheetCfg = {
  titlePart1: '立项申请表',
  titlePart2: '二三四级项目',
  titlePart3: '',
  seq: 'cn',
  // 2026-11-17 用户口径（1117问题 #2，对照《立项申请表》目标版式）：
  //   右上角 = **受控文件编号 YJ-QR-155**（不再是"项目编号"参照格）；
  //   信息表 4 行 = 文件管理人 / 密级 / 文件使用范围（**固定「公司项目组」，不再下拉**）/ 立项编号。
  //   「立项编号」与原来的「项目编号」是**同一个东西**（用户确认选 A）——
  //   数据键仍是 `文档编号`（ADR-0001：数据键不随显示名变），所以下游实施计划索引、流程管控对号零影响。
  docnoStatic: 'YJ-QR-155',
  info: [
    { label: '文件管理人', key: '文件管理人' },
    { label: '密级', key: '密级' },
    { label: '文件使用范围', kind: 'static', text: '公司项目组' },
    { label: '立项编号', key: '文档编号' },
  ],
  // 设计右侧是可填的「备注」区(F5 标签 + F6:G15 合并填写区)⇒ 渲染成真的备注列,
  // 不再是 deco 装饰虚线(2026-09-22 对齐设计;rd_approval.备注 列本就存在,只是没登记字段)
  remark: { label: '备注', key: '备注', max: 500 },
  rows: [
    // 行高 = 设计磅值 × 4/3(96dpi),来源「立项申请表.xlsx」行高
    // [33,24,18.75,20.25,33.75,38.25,33,null,null,41.25,75.75,157.5,70.5,41.25,41.25,33]
    { num: '一', label: '客户名', key: '客户名', max: 0, h: 45, kind: 'input' },
    // 2026-12-12 用户口径：「在客户名和立项背景之间加一栏：项目名称」。
    //   选填；「项目进度查询」的「项目名称」列改为引用这一格（此前取实施计划名称/机型，见
    //   RdProjectFlowService 的注释），因此关键字检索也要能按它命中。
    { num: '二', label: '项目名称', key: '项目名称', max: 200, h: 45, kind: 'input' },
    // 2026-11-23 用户口径：「立项申请表的这两个红框的空间可以适当小一点，把空间留给项目开发目标」
    //   —— 「立项背景」133→100、「项目输出」94→70，腾出的 33+24 全部给「项目开发目标」210→267。
    //   三者之和保持不变(133+94+210 = 100+70+267)，整张纸的总高不因这次调整而变。
    { num: '三', label: '立项背景', key: '立项背景', max: 1000, h: 100, kind: 'textarea' },
    { num: '四', label: '机型及应用位置', key: '机型及应用位置', max: 200, h: 55, kind: 'textarea' },
    // 2026-10-16 用户口径:「把尺寸格式示例：33*12*110 写进去背景提示词」——
    // 这一格是**唯一手输规格的入口**,格式统一了产品的「产品整体尺寸」与「炭棒外径/内径/长度」
    // 才能被「开发产品」按 外径*内径*长度 自动拆出来(见 @core/progress/devProduct.parseCarbonSize)。
    // DocSheet 的 input/textarea 分支本批补上了 row.hint 占位词(此前只有 select 分支认 hint)。
    { num: '五', label: '滤芯/炭棒规格或结构', key: '滤芯/炭棒规格或结构', max: 400, h: 101, kind: 'textarea',
      hint: '例：33*12*110（外径*内径*长度）' },
    { num: '六', label: '项目开发目标', key: '项目开发目标', max: 1000, h: 267, kind: 'textarea' },
    { num: '七', label: '项目输出', key: '项目输出', max: 400, h: 70, kind: 'textarea' },
    { num: '八', label: '开发周期要求', key: '开发周期要求', max: 200, h: 55, kind: 'textarea' },
    { num: '九', label: '其它要求', key: '其它要求', max: 1000, h: 55, kind: 'textarea' },
  ],
  signCells: [
    { label: '申请立项人', key: '申请立项人', w: 202, type: 'text', flex: 53 },
    { label: '申请立项日期', key: '申请立项日期', w: 150, type: 'date', flex: 47, white: true },
  ],
}

/** 项目实施计划(二三四级项目):原图无右侧虚列;测试方案行为三子区(条件/方法/标准);末行 负责人+编制日期 */
export const planSheetCfg = {
  titlePart1: '项目',
  titlePart2: '二三四级',
  titlePart3: '实施计划',
  seq: 'num',
  // 2026-11-17 用户口径（1117问题 #2）：右上角 = **YJ-QR-156**；使用范围固定「公司项目组」。
  //   「立项编号」= 直接索引立项申请表 —— 同一数据键 `文档编号`（下游按它关联，不动）。
  docnoStatic: 'YJ-QR-156',
  info: [
    { label: '文件管理人', key: '文件管理人' },
    { label: '密级', key: '密级' },
    { label: '文件使用范围', kind: 'static', text: '公司项目组' },
    { label: '立项编号', key: '文档编号' },
  ],
  rows: [
    // 行高 = 设计磅值 × 4/3(96dpi),来源「项目实施计划.xlsx」行高
    // [20.15,27.75,27.75,27.75,33.75,33.75,32.1,77.1,60.95,39.95,39.95,39.95,68.25,30]
    { num: '1', label: '项目名称', key: '项目名称', max: 100, h: 45, kind: 'input' },
    // 下拉口径必须与库字典一致:RD_PLAN.项目定级 已被 migrate-approval-level.sql(2026-09-21)
    // 补入「一级」(下游承接立项申请的 项目等级 一~四级),少一级会让参照带入的值选不中
    { num: '2', label: '项目定级', key: '项目定级', max: 0, h: 45, kind: 'select',
      options: [
        { value: '一级', label: '一级' },
        { value: '二级', label: '二级' },
        { value: '三级', label: '三级' },
        { value: '四级', label: '四级' },
      ], required: true,
      hint: '必填' },
    // 上限一律 = 物理列容量（rd_plan.测试内容 nvarchar(500)）。写小会在内容写满时把单据锁死，
    // 与第 4 行「测试产品打样要求」同一个坑（2026-11-24 用户报障）。
    { num: '3', label: '测试内容', key: '测试内容', max: 500, h: 43, kind: 'textarea' },
    // 2026-11-24 用户报障「红框的位置这个单据没有办法进行一个修改，输入内容」：
    //   库列 rd_plan.测试产品打样要求 = nvarchar(500)，而这里原写 max:100 ⇒ 内容写满 100 字的
    //   那张单（生产实测 id=21 恰好 100 字）textarea 顶格后**再输入无任何反应**，看起来像"这格锁了"；
    //   其它单据没写满所以正常。上限一律对齐物理列容量，别凭"看着够了"随手写小。
    { num: '4', label: '测试产品打样要求', key: '测试产品打样要求', max: 500, h: 103, kind: 'textarea' },
    // 同上：rd_plan.测试目标 nvarchar(100)，别写 50。
    { num: '5', label: '测试目标', key: '测试目标', max: 100, h: 81, kind: 'textarea' },
    {
      num: '6', label: '测试方案', h: 160,
      subs: [
        { label: '测试条件', key: '测试条件', max: 500 },
        { label: '测试方法', key: '测试方法', max: 500 },
        { label: '测试标准', key: '测试标准', max: 500 },
      ],
    },
    // 测试计划:10 个阶段框(默认全显示;每个框可隐藏/显示,隐藏后下方自动接上;导出按实际显示)
    // 设计该行只有 68.25pt 高的一格,而实现是 10 个阶段框×5 字段的功能面板 ⇒ h 只作最小高度
    {
      num: '7', label: '测试计划', kind: 'phases', h: 91,
      phases: [
        { num: 1, key: '阶段1', max: 500 },
        { num: 2, key: '阶段2', max: 500 },
        { num: 3, key: '阶段3', max: 500 },
        { num: 4, key: '阶段4', max: 500 },
        { num: 5, key: '阶段5', max: 500 },
        { num: 6, key: '阶段6', max: 500 },
        { num: 7, key: '阶段7', max: 500 },
        { num: 8, key: '阶段8', max: 500 },
        { num: 9, key: '阶段9', max: 500 },
        { num: 10, key: '阶段10', max: 500 },
      ],
    },
    // 第 8 行 = 设计末行(B15=8 / C15=负责人 / F15=编制日期:):负责人在左、编制日期在右同一行,
    // 2026-09-22 前落在底部签名区(与设计不符);负责人由登录人锁定,渲染按字段级只读
    { num: '8', label: '负责人', key: '负责人', max: 50, h: 40, kind: 'input',
      second: { label: '编制日期', key: '编制日期', kind: 'date' } },
  ],
  signCells: [],
}

/**
 * ═══ 品质管理八单据(YJ-QR-11/59/60/64/92/118/119/120):按原表格版式渲染 ═══
 * 另含 QC_TC_IN(来料品质特采单):YJ-QR-60 表单,独立面板 / 独立表 / 独立编号(TCI)。
 * 原 质量单据·特采申请单 QC_TC 与之重复,已于 2026-09-22 整体下线(本文件不再有该键)。
 * 行型: pairs(网格行:标签|值 多组)/section(章节行:标题+填写区/勾选/子区+签名行)/dept(部门会签行)
 * 约定: key=数据列名(=字段 label);checks 单选语义存选项值;dept 子区勾选为纸面装饰(同意/不同意由审批留痕);
 *       右上信息表 info: static=印刷值,date/ref/input 自动判型;底部 signKind:'plain'=编制/审核/批准 简单行。
 */

// 通用右上信息表:使用范围/责任部门(纸面印刷值,非录入项)/时间(单据日期)
// 责任部门仅 QC_BHG(不合格报告)是纸面留空的录入字段(表列存在);其余七单纸面为印好的固定部门
const qcInfo = (dept) => [
  { label: '使用范围', kind: 'static', text: '公司内部' },
  { label: '责任部门', kind: 'static', text: dept },
  { label: '时间', key: '单据日期', kind: 'date' },
]

/**
 * 质量单据族的右上信息表 —— 责任部门 = **责任人(建单/提交人)所属部门**(动态,2026-11-18 用户口径)。
 *
 * 用户口径:
 *   · 2026-11-17(紧急放行申请单截图):「责任部门: 责任人所属部门」;
 *   · 2026-11-18(其余质量单据「一样的模式进行改动」,追问确认):「改成责任人所属部门(动态)」。
 *
 * 与 {@link qcInfo} 的区别:那一版把部门印死(印刷值),这一版留 key 由后端
 * `ButtonService.putRespDept / prefillRespDept / syncRespDeptToSubmitter` 按 yj_user.dept_id →
 * yj_dept.dept_name 写入,并在提交审批时跟随提交人刷新。字段 yj_field.editable=0 ⇒ 纸面只读。
 *
 * ⚠ QC_BHG(不合格报告·制程)不用本函数:它的「责任部门」是表头**录入的业务值**(问题责任部门),
 *   而且该单右上信息表印的是「填写部门 / 填写人 / 填写日期」。
 */
const qcInfoRespDept = () => [
  { label: '使用范围', kind: 'static', text: '公司内部' },
  { label: '责任部门', key: '责任部门' },
  { label: '时间', key: '单据日期', kind: 'date' },
]
// 通用底部落款
const qcSignStd = (bianzhi) => [
  { label: '编制', key: bianzhi, flex: 1 },
  { label: '审核', key: '审核人', flex: 1 },
  { label: '批准', key: '审批人', flex: 1 },
]

export const qcSheetCfgs = {
  // YJ-QR-11 不合格报告(制程)
  QC_BHG: {
    docno: 'YJ-QR-11',
    titlePart1: '不合格品分析报告', titlePart2: '制程', titlePart3: '',
    info: [
      { label: '填写部门', key: '填写部门' },
      { label: '填写人', key: '填写人' },
      { label: '填写日期', key: '单据日期', kind: 'date' },
    ],
    rows: [
      // 2026-11-01 用户口径「不合格报告(制程)要关联制程检验单…不需要自动生单,能实现关联对应的单号
      //   然后带入数据即可」⇒ 第一行补「制程检验单号」参照格(QC_PROC_INSP.单据编号)。
      //   异名带入挂 refCarry(同名如 客户名称/产品名称 走后端 refMap 自动带回);
      //   refAllStatus = 参照候选不按「单据状态=已审核」过滤(该列对制程检验单是历史遗留列,见 engine 注释)。
      { kind: 'pairs', cells: [
        { label: '检验工站', key: '检验工站', flex: 1 },
        { label: '客户', key: '客户名称', flex: 1 },
        { label: '制程检验单号', key: '制程检验单号', flex: 1.2, refAllStatus: true,
          refCarry: { '检验工站': ['工序'], '异常产品规格': ['规格型号'], '异常时间': ['单据日期'] } },
      ] },
      { kind: 'pairs', cells: [
        { label: '异常时间', key: '异常时间', kind: 'date', flex: 1 },
        { label: '责任部门', key: '责任部门', flex: 1 },
      ] },
      { kind: 'pairs', cells: [
        { label: '产品名称', key: '产品名称', flex: 1 },
        { label: '异常产品规格', key: '异常产品规格', flex: 1, kind: 'textarea', rows: 2, max: 200 },
      ] },
      { kind: 'pairs', cells: [
        { label: '不合格品数量', key: '不合格品数量', flex: 0.9 },
        { label: '异常等级', key: '异常等级', kind: 'checks', options: ['一般不合格', '严重不合格'], flex: 1.6 },
      ] },
      { kind: 'section', label: '异常描述', key: '异常描述', h: 110, max: 2000, dateKey: '单据日期', sign: '签名' },
      { kind: 'section', label: '原因分析（生产部）', key: '原因分析', h: 110, max: 2000, dateKey: '单据日期', sign: '签名' },
      { kind: 'section', label: '改善对策（生产部/IPQC）', key: '改善对策', h: 110, max: 2000, dateKey: '单据日期', sign: '签名' },
      { kind: 'section', label: '效果跟踪', key: '效果跟踪', h: 90, max: 1000, dateKey: '单据日期', sign: '签名' },
      { kind: 'section', label: '品质部意见', key: '品质部意见', h: 90, max: 1000, dateKey: '单据日期', sign: '签名' },
    ],
    signKind: 'plain',
    signCells: qcSignStd('填写人'),
  },

  // YJ-QR-59 不合格品处理单(制程)
  QC_BHC: {
    docno: 'YJ-QR-59',
    titlePart1: '不合格品处理单', titlePart2: '制程', titlePart3: '',
    // 2026-11-23 用户口径「时间取填写提交日期」:
    //   右上「时间」不再绑业务「单据日期」，改绑后端派生只读「提交时间」
    //   (= 提交审批时间戳 yj_doc_status.pending_at，含时分；未提交过的草稿回退首次填写时间，
    //    口径见 QueryService.DOC_SUBMIT_TIME_PANELS / submitTimeText)。不落库、不进 yj_field。
    info: [...qcInfoRespDept().slice(0, 2), { label: '时间', key: '提交时间', kind: 'head-static' }],
    rows: [
      // 2026-11-23 版面规整(用户口径「换行、字数居中的问题处理」):
      //   窄纸(540~600px)下标签固定 110px × 3~4 格会把值区挤到 20~40px，人名/数量被挤成一字一行。
      //   按标签实际字数收窄(客户名称/产品编码/产品名称=88，生产量=64，数量/比例=104)，
      //   值区拿回 60~120px；纸面格线不变，只是标签列变窄。
      { kind: 'pairs', cells: [
        { label: '客户名称', key: '客户名称', labelW: 88, flex: 1.1 },
        { label: '产品编码', key: '产品编码', labelW: 88, flex: 0.9 },
        { label: '产品名称', key: '产品名称', labelW: 88, flex: 1 },
      ] },
      // 2026-12-03 用户口径(截图红框那两格)「不合格数量需要小于等于生产量需要实现校验。
      //   不合格品比例自动计算。」:
      //   · 「不合格品数量」= 上限格,checkMax 指向同单的「生产量」—— 超限时输入框描红
      //     (DocSheet.cellMaxProblem)、失焦弹提示、保存/提交审批前拦下(PanelxList);
      //   · 「不合格品比例」= 派生格,calc 指明分子/分母 —— 纸面只显示实时算出来的值,
      //     不再给输入框(原先是可手填文本,比例和数量对不上也没人管)。
      //   两格的判据/公式在 qcNgRatio.js(纯函数,与后端 ButtonService.normalizeQcBhQtyRatio 同口径)。
      //   QC_BHCP 用展开继承本配置 ⇒ 制程/成品两张单一起生效,不用各改一遍。
      //   ⚠ 两个 6 字标签的 labelW 由 104 收到 96(标签正文 78px + 左右内边距 16px = 94,仍不换行):
      //     窄窗(纸宽约 542px)下 104 会把值区挤到 30px,「12%」被拆行、数量框只剩 20px 出头;
      //     收窄 8px 后值区约 38px,派生比例(12px 字号)一行放得下。
      { kind: 'pairs', cells: [
        { label: '产品规格', key: '产品规格', labelW: 84, flex: 1, kind: 'textarea', rows: 2, max: 200 },
        { label: '生产量', key: '生产量', labelW: 64, flex: 0.8 },
        { label: '不合格品数量', key: '不合格品数量', labelW: 96, flex: 0.9, checkMax: '生产量' },
        { label: '不合格品比例', key: '不合格品比例', labelW: 96, flex: 0.9,
          calc: { num: '不合格品数量', den: '生产量' } },
      ] },
      // 2026-11-20 用户口径「为当前不合格处理（制程）的单据增加字段可关联到出货检验(功能）和对应的
      //   生产工单」⇒ 本行两格 = 出货检验单号(参照 QC_PROC_INSP) + 工单号。
      //   **单独一行、只 2 格**:实测窄窗(纸面 542px)时 4 格行里 110px 的标签把参照框压成 18~34px 宽,
      //   高度从 40px 涨到 224px;2 格行每格 ~270px,标签 100/76 之外仍留给参照框 150px+,
      //   窄窗也不爆行高。代价是比原版多 1 行(第 3 行仍保持 3 格,见下),这是排版可读性优先的取舍。
      { kind: 'pairs', cells: [
        // 参照出货检验（功能）QC_PROC_INSP 的单据编号:选单后同名自动带回 工单号/客户名称/产品编码/
        //   产品名称;异名走 refCarry(产品规格←规格型号、生产量←检验数量)。
        //   refAllStatus:检验单表头「单据状态」是历史遗留列,不能拿来过滤候选(同 2026-11-01 那两格);
        //   refExclude 文档编号:refMap 会把来源单的 YJ-QR-154 带过来,本单必须是 YJ-QR-59。
        //   表观单(ZJ-)判定不合格自动建的这张单也落在本格(字段名取通用的「出货检验单号」)。
        { label: '出货检验单号', key: '出货检验单号', labelW: 100, flex: 1.2, refAllStatus: true, refExclude: ['文档编号'],
          refCarry: { '产品规格': ['规格型号'], '生产量': ['检验数量'] } },
        // 工单号 = 文本(与 QC 其余单据同口径:追溯/跳转都按这一串工单号;行号在来源检验单上)。
        { label: '工单号', key: '工单号', labelW: 76, flex: 1 },
      ] },
      // 2026-12-01 用户口径(截图红框)「这个不合格处理单中的不合格报告去除掉」:
      //   「不合格报告单号」参照格整格下线(纸面不再出现)。物理列 qc_bhc/qc_bhc_cp.[不合格报告单号]
      //   与历史值保留,只删 yj_field 登记行(见 tools/migrate-qc-sign-per-section-20261201.sql),
      //   将来要恢复只需重插字段行。
      //   ⚠ 曾经挂在它身上的 refCarry(产品规格←异常产品规格 / 问题描述←异常描述)一并失效 ——
      //   用户要求去掉这一格,不再从不合格报告带数据。
      { kind: 'pairs', cells: [
        // 标签宽度同批收窄:责任人 64(3 字) / 问题来源 80。
        { label: '问题来源', key: '问题来源', kind: 'checks', options: ['成型', '组装'], labelW: 80, flex: 1.25 },
        { label: '责任人', key: '责任人', labelW: 64, flex: 1.2 },
      ] },
      // 2026-11-23 用户口径「这每个责任人都是不同的责任人，而不是作为同一个责任人」:
      //   五处落款各自绑独立列(迁移 tools/migrate-qc-bhc-resp-per-section-20261123.sql)，
      //   不再共用表头「责任人」。
      // 2026-12-02 用户口径「表头的责任人不自动带当前用户，自己填写;底部的责任人是当前账号，
      //   但可以改」:表头「责任人」(上一行 pairs 格)回归**纯业务值** —— 后端不再预填、
      //   提交审批也不再刷新它;底部落款第一格「责任人」改绑独立列「落款责任人」
      //   (迁移 tools/migrate-qc-bh-owner-opinion-20261202.sql)，建单预填当前账号姓名、可手改。
      //   两格彻底分开:改一个不影响另一个。
      { kind: 'section', label: '一．问题描述（可附图片，必要时另附问题品）', key: '问题描述', h: 110, max: 2000, dateKey: '单据日期', sign: '责任人', signKey: '问题描述责任人', attach: '附件' },
      { kind: 'section', label: '二．原因分析', key: '原因分析', h: 100, max: 2000, dateKey: '单据日期', sign: '责任人', signKey: '原因分析责任人' },
      { kind: 'section', label: '三．性能验证', key: '性能验证', h: 90, max: 1000, dateKey: '单据日期', sign: '责任人', signKey: '性能验证责任人' },
      // 2026-12-02 用户口径「处理意见要能填写;提交审批之后只显示勾选的那一条和后面填的文字」:
      //   · checksNote = 勾选项后面的**可填写说明**列(qc_bhc/qc_bhc_cp.处理意见说明 nvarchar(1000),
      //     迁移 tools/migrate-qc-bh-owner-opinion-20261202.sql);
      //   · checksRoOnly = 只读态(提交审批后)只渲染**已勾选**的那一条 + 其后文字,
      //     未勾选项不再印在纸面上(旧行为:四个选项一直印着)。
      //   两个开关都是 section 级,其它面板的 checks 行为一字不动。
      // 2026-12-04 用户口径(截图红框「这里是需要能增加一个可任意填写的意见的项」):
      //   本节再加一格**与勾选无关**的自由意见「其他意见」(qc_bhc/qc_bhc_cp.其他意见 nvarchar(1000),
      //   迁移 tools/migrate-qc-bh-free-opinion-20261204.sql)。两格分工:
      //   · 「处理意见说明」(checksNote)= 跟着勾选项走的补充,提交后只印已勾选项 + 这段文字;
      //   · 「其他意见」(freeNote)      = 独立的任意意见,勾不勾、勾哪一条都能写,只读态/打印都印。
      { kind: 'section', label: '四．不合格品处理意见', key: '处理意见', h: 70, dateKey: '单据日期', sign: '品质部', signKey: '处理意见责任人',
        checks: ['返工达到规定要求', '让步使用', '报废', '筛选合格品留用'],
        checksNote: '处理意见说明', checksNoteMax: 1000, checksNoteRows: 2, checksRoOnly: true,
        freeNote: '其他意见', freeNoteLabel: '其他意见', freeNoteMax: 1000, freeNoteRows: 2 },
      { kind: 'section', label: '五．相关部门处理意见', h: 34 },
      { kind: 'dept', label: '产品开发部意见', h: 130, subs: [
        // 2026-12-01 用户口径「这些内容都要可以勾选」:部门意见的「同意使用/不同意使用」由纸面装饰
        //   改成真控件 —— checksKey 指向独立的结论列(各落一列,不覆盖意见正文)。
        // 2026-12-15 用户报障「试产申请单(姓名、年月日填写不了),查看其他单据是否有这个问题」:
        //   部门会签区的「签名 / 年 月 日」原先只是装饰文本 —— QC_BHC(及展开继承的 QC_BHCP)、
        //   QC_BHZ、QC_JJF、QC_SCP 都有同样问题。现每个子区各绑独立签名/日期列(可手填),
        //   物理列 + yj_field 见 tools/migrate-qc-dept-sign-20261215.sql。
        { label: '性能', key: '产品开发部性能意见', checks: ['同意使用', '不同意使用'], checksKey: '产品开发部性能意见结论', max: 500,
          signKey: '产品开发部性能签名', dateKey: '产品开发部性能日期' },
        { label: '工艺', key: '产品开发部工艺意见', checks: ['同意使用', '不同意使用'], checksKey: '产品开发部工艺意见结论', max: 500,
          signKey: '产品开发部工艺签名', dateKey: '产品开发部工艺日期' },
      ] },
      { kind: 'dept', label: '销售部意见', h: 80, subs: [
        { key: '销售部意见', checks: ['同意使用', '不同意使用'], checksKey: '销售部意见结论', max: 500,
          signKey: '销售部签名', dateKey: '销售部日期' },
      ] },
      { kind: 'section', label: '六、改善效果验证（如有返工处理需填写）', key: '改善效果验证', h: 90, max: 1000, dateKey: '单据日期', sign: '责任人', signKey: '改善效果验证责任人' },
      { kind: 'section', label: '七．损失成本', h: 46 },
      { kind: 'pairs', cells: [
        { label: '材料费用', key: '材料费用', flex: 1 },
        { label: '人工费', key: '人工费', flex: 1 },
        { label: '其他费用', key: '其他费用', flex: 1 },
      ] },
    ],
    signKind: 'plain',
    // 底部落款(2026-12-02 用户口径「表头的责任人不自动带当前用户,自己填写;底部的责任人为
    //   当前账号,但是要能修改」):第一格纸面印「责任人」,绑**独立列「落款责任人」** ——
    //   建单预填当前账号姓名、可手改、提交审批时为空才兜底
    //   (见 ButtonService.QC_DOC_PREPARER / PREPARER_EDITABLE_PANELS)。
    //   ⚠ 此前这一格绑的是表头业务格「责任人」⇒ 填一处两处一起变、而且是同一个名字;
    //   2026-12-02 起表头「责任人」只由用户自己填,后端不再预填、提交也不刷新。
    signCells: [
      { label: '责任人', key: '落款责任人', flex: 1 },
      { label: '审核', key: '审核人', flex: 1 },
      { label: '批准', key: '审批人', flex: 1 },
    ],
  },

  // 不合格品处理单(来料)(YJ-QR-60 表单,独立面板 + 独立表,挂 品质管理 > 来料品质)
  // 2026-09-22:原「质量单据·特采申请单」QC_TC 与本单同表同版式、属重复,已整体下线
  // (面板行/表/版式键一并删除,见 tools/migrate-qc-tc-drop.sql)→ 本单只此一个入口,前缀 TCI。
  // 2026-11-28 用户口径「先将特采单改为不合格品处理单（来料）」:纸面标题由「特采申请单」正名为
  // 「不合格品处理单 / 来料」,与 YJ-QR-64(自制物料)/YJ-QR-92 那一族同款两段式标题;表体一字未动。
  // 版式 1:1 对齐原扫描图(YJ-QR-60):表体 x48..495=447px → 纸面 938px(比例 2.098),以下
  //   列宽 / 行高全部取实测值换算,不用估:「申请单位」竖排列 31px→65px(vcol,一行一字 vcell)、
  //   其后标签列 50px→105px(labelW)、三组「标签|值」50+66 / 82+79 / 62+77 → 243 / 338 / 292(flex);
  //   表头五行共用这两条竖线(申请单位列 65 与标签列右沿 170)→ 竖线贯通不断,故不错位;
  //   部门会签名格取 170px(nameW),与标签列右沿同一条线 → 整张表是一张网格。
  QC_TC_IN: {
    docno: 'YJ-QR-60',
    titlePart1: '不合格品处理单', titlePart2: '来料', titlePart3: '',
    info: qcInfo('采购部'),
    vcol: 65,
    labelW: 105,
    deptSignBottom: true,
    rows: [
      // ⚠ 六格等宽(2026-10-28 用户口径「这六个并列的占位应该一致」):
      //   原图是 105+243 / 172+338 / 130+292 三组不等宽(标签各 105/172/130),
      //   打印出来三格宽度是 189/264/228px,观感"占位大小不一";且标签窄的格子
      //   留给值的空间更小,长供应商名只能溢出。
      //   现改成**三组 labelW 统一 130、flex 统一 292**(与原图第三组一致),
      //   两行按键位左右对齐 ⇒ 六个格子同标签宽、同总宽。
      { kind: 'pairs', h: 52, vcell: '申', cells: [
        { label: '供应商', key: '供应商', labelW: 130, flex: 292 },
        { label: '采购单号', key: '采购单号', labelW: 130, flex: 292 },
        { label: '产品名称', key: '产品名称', labelW: 130, flex: 292 },
      ] },
      // 规格跨前两组，编码与上行产品名称对齐。生单时从检验报告带入。
      { kind: 'pairs', h: 52, vcell: '', cells: [
        { label: '规格型号', key: '规格型号', labelW: 130, flex: 2 },
        { label: '物料编码', key: '物料编码', labelW: 130, flex: 1, max: 100 },
      ] },
      // 与供应商行同一组列宽
      { kind: 'pairs', h: 63, vcell: '请', cells: [
        { label: '总数量', key: '总数量', labelW: 130, flex: 292 },
        { label: '不合格品数量', key: '不合格品数量', labelW: 130, flex: 292 },
        // 2026-12-03 用户口径(图一):「按百分比自动计数,按填入不合格数量的百分比计数」
        // ⇒ 比例 = 不合格品数量 ÷ 总数量,由 DocSheet 的 autoPercent 监视器自动算并写回
        //   (只读展示,不再让人手打);「总数量」存的是「数量+单位」串,取值走 leadingQty。
        { label: '不合格品比例', key: '不合格品比例', labelW: 130, flex: 292,
          autoPercent: { num: '不合格品数量', den: '总数量' } },
      ] },
      // 原图:不良说明 与 严重程度 是上下两行、各占整宽(不是并排)→ 各用单元素 pairs 行
      // 不良说明(2026-10-28 用户口径):**行高保持原图 63px 不动**,能多行显示、最多两行;
      //   填得长时**自动缩小字号**装进两行(fitLines),而不是加高行或截断。
      //   原实现没写 kind ⇒ 单行 el-input,长文本被横向截断成残句(用户两次报障)。
      //   fitLines:2 = 打印/只读态按字数选字号,保证最多两行、不溢出格。
      // 2026-12-03 用户口径(图三):「检验数据记录挂在不良说明那里」——
      //   可点的检验数据记录单号从「品质部意见」挪到这一格(见 DocSheet 的 cell.link 渲染)。
      { kind: 'pairs', h: 63, vcell: '单', cells: [
        { label: '不良说明', key: '不良说明', kind: 'textarea', rows: 2, max: 500, flex: 1, fitLines: 2,
          link: { key: '检验数据记录单号', panel: 'QC_INSP_REC', label: '检验数据记录' } },
      ] },
      { kind: 'pairs', h: 61, vcell: '位', cells: [
        { label: '严重程度', key: '严重程度', kind: 'checks', options: ['严重', '一般', '轻微'], spread: true, flex: 1 },
      ] },
      // 原图:特采理由 一格到底 —— 左侧标签 + 整宽填写区,最下一行右端「申请人：　年　月　日」
      // (申请单位列在此行只有竖线、无字,故 vcell 给空串;dateKey=年月日三段可填,存 特采理由日期)
      // 2026-12-03 用户口径(图二):「申请人要可以手动填」——
      //   此前 signKey 绑「编制人」(yj_field editable=0,纸面只能显示、打不了字),现改绑**独立字段「申请人」**
      //   (editable=1,可手填,**新建时不预填** —— 用户口径「申请人不预填,手动填」);
      //   「编制人」只留纸面底部「编制」格,提交审批时由后端把申请人带进去(图六)。
      { kind: 'pairs', h: 185, vcell: '', cells: [
        { label: '特采理由', key: '特采理由', kind: 'textarea', rows: 3, max: 1000,
          sign: '申请人', signKey: '申请人', dateKey: '特采理由日期', flex: 1 },
      ] },
      { kind: 'section', label: '一．相关部门处理意见', h: 34 },
      // 部门意见区:原图只有「签名：　年　月　日」(落在各块最下一行),没有勾选框(同意/不同意由审批流留痕);
      // 行高与子区比例(品质/研发 124/92)均取原图实测;
      // signKey/dateKey=会签签名与年月日可填(各落一列,hidden 字段,不进通用表单)
      // 2026-12-03 用户口径(图四、图五):「删除销售部与产品开放部」——
      //   **产品开发部意见**(性能/工艺 + 签名/日期)与**销售部意见**(意见 + 签名/日期)两整块下线:
      //   版式里删行,yj_field 删 7 个字段行(tools/migrate-qc-tcin-paper-slim-20261203.sql),
      //   物理列与历史数据留档(数据库规范 §3「永不 DROP」)。
      // 品质部意见:2026-10-19 加的「检验数据记录」可点链接 2026-12-03 起**挪到「不良说明」格**
      //   (用户口径图三),本块只留意见区。
      { kind: 'dept', label: '品质部意见', h: 124, nameW: 170, signKey: '品质部签名', dateKey: '品质部日期',
        subs: [{ key: '品质部意见', max: 500, rows: 1, flex: 1 }] },
      { kind: 'dept', label: '研发意见', h: 92, nameW: 170, signKey: '研发签名', dateKey: '研发日期', subs: [{ key: '研发意见', max: 500, rows: 1, flex: 1 }] },
      // 原图:先一条整宽标题带,再一行整宽勾选(正常使用/管控使用/挑选使用,左起均匀铺开)
      { kind: 'section', label: '二．最终处理结果', h: 36 },
      { kind: 'pairs', h: 71, cells: [
        { key: '最终处理结果', kind: 'checks', options: ['正常使用', '管控使用', '挑选使用'], spread: true, flex: 1 },
      ] },
    ],
    signKind: 'plain',
    signCells: qcSignStd('编制人'),
  },

  // YJ-QR-64 不合格品处理单(自制物料)
  QC_BHZ: {
    docno: 'YJ-QR-64',
    titlePart1: '不合格品处理单', titlePart2: '自制物料', titlePart3: '',
    info: qcInfoRespDept(),   // 责任部门 = 责任人所属部门(2026-11-18)
    rows: [
      { kind: 'pairs', cells: [
        { label: '物料名称', key: '物料名称', flex: 1.1 },
        { label: '物料编码', key: '物料编码', flex: 1 },
        { label: '物料批次', key: '物料批次', flex: 1 },
      ] },
      { kind: 'pairs', cells: [
        { label: '生产数量', key: '生产数量', flex: 0.9 },
        { label: '问题来源', key: '问题来源', kind: 'checks', options: ['制程', '成品'], flex: 1.5 },
        { label: '责任人', key: '责任人', flex: 1 },
      ] },
      // 2026-12-01 用户口径(截图红框「这些责任人都要可以单独填写」):
      //   五处落款原先共绑表头「责任人」一列 ⇒ 填一处五处一起变、而且是同一个名字。
      //   现各绑独立列(迁移 tools/migrate-qc-sign-per-section-20261201.sql),与制程单 2026-11-23 同口径;
      //   表头「责任人」列保留原语义(本单业务责任人,后端预填、可改)，底部「编制」仍绑它。
      { kind: 'section', label: '一．问题描述（可附图片，必要时另附问题品）', key: '问题描述', h: 110, max: 2000, dateKey: '单据日期', sign: '责任人', signKey: '问题描述责任人', attach: '附件' },
      { kind: 'section', label: '二．原因分析', key: '原因分析', h: 100, max: 2000, dateKey: '单据日期', sign: '责任人', signKey: '原因分析责任人' },
      { kind: 'section', label: '三．性能验证', key: '性能验证', h: 90, max: 1000, dateKey: '单据日期', sign: '责任人', signKey: '性能验证责任人' },
      { kind: 'section', label: '四．不合格品处理意见', key: '处理意见', h: 70, dateKey: '单据日期', sign: '品质部', signKey: '处理意见责任人',
        checks: ['返工达到规定要求', '让步使用', '报废', '筛选合格品留用'] },
      { kind: 'section', label: '五．相关部门处理意见', h: 34 },
      // 2026-12-15:部门会签「签名 / 年 月 日」从装饰文本改成可手填(同 QC_SCP 报障,见迁移
      //   tools/migrate-qc-dept-sign-20261215.sql;两部门各落独立签名/日期列,互不影响)。
      { kind: 'dept', label: '研发部意见', h: 85, subs: [{ key: '研发部意见', checks: ['同意使用', '不同意使用'], checksKey: '研发部意见结论', max: 500,
        signKey: '研发部签名', dateKey: '研发部日期' }] },
      { kind: 'dept', label: '产品开发部意见', h: 85, subs: [{ key: '产品开发部意见', checks: ['同意使用', '不同意使用'], checksKey: '产品开发部意见结论', max: 500,
        signKey: '产品开发部签名', dateKey: '产品开发部日期' }] },
      { kind: 'section', label: '六、改善效果验证（如有返工处理需填写）', key: '改善效果验证', h: 90, max: 1000, dateKey: '单据日期', sign: '责任人', signKey: '改善效果验证责任人' },
      { kind: 'section', label: '七．成本损失', h: 46 },
      { kind: 'pairs', cells: [
        { label: '材料费用', key: '材料费用', flex: 1 },
        { label: '人工费', key: '人工费', flex: 1 },
        { label: '其他费用', key: '其他费用', flex: 1 },
      ] },
    ],
    signKind: 'plain',
    signCells: qcSignStd('责任人'),
  },

  // YJ-QR-92 紧急放行申请单
  QC_JJF: {
    docno: 'YJ-QR-92',
    titlePart1: '紧急放行通知单', titlePart2: '', titlePart3: '',
    // 右上信息表(2026-11-17 用户口径,截图绿字):
    //   · 使用范围 = 印刷值「公司内部」;
    //   · 责任部门 = **责任人所属部门**(由后端按建单/提交人所属部门写入 qc_jjf.责任部门,只读);
    //   · 时间 = 单据日期(建单即当天,只读)。
    info: qcInfoRespDept(),
    rows: [
      { kind: 'pairs', cells: [
        { label: '物料类型', key: '物料类型', kind: 'checks', options: ['外部来料', '自制物料'], flex: 3 },
      ] },
      { kind: 'pairs', cells: [
        { label: '物料名称', key: '物料名称', flex: 1 },
        // 2026-11-17 用户口径(截图「点击选择→不用点击选择,责任人手动录入」):
        //   物料编码由「参照 INV 存货编码」改为**纯文本手输**(yj_field.data_type=文本、ref 全清)。
        { label: '物料编码', key: '物料编码', flex: 1 },
      ] },
      { kind: 'pairs', cells: [
        { label: '申请放行数量', key: '申请放行数量', flex: 1 },
        { label: '批次号', key: '批次号', flex: 1 },
      ] },
      // 一．紧急放行原因:责任人 + 日期(2026-11-17 用户口径「日期无法填写,新增要求自动生成时间以及
      //   填写人员」)⇒ 日期 = 单据日期(dateKey,只读)。
      //   2026-12-01 用户口径「责任人要能修改」:责任人不再是只读的编制格 ——
      //   编制格改绑独立列「编制人」(见下 signCells),责任人恢复为**可手改的业务值**
      //   (yj_field.editable=1;save() 也不再剥离它),建单预填当前账号姓名、之后随便改。
      { kind: 'section', label: '一．紧急放行原因', key: '紧急放行原因', h: 110, max: 2000,
        sign: '责任人', signKey: '责任人', dateKey: '单据日期' },
      { kind: 'section', label: '二．相关部门处理意见', h: 34 },
      { kind: 'dept', label: '产品开发部意见', h: 130, subs: [
        // 2026-12-01 用户口径(截图红框「这些内容都要可以勾选」):同意/不同意由装饰改真控件
        //   (checksKey = 独立结论列,不覆盖意见正文)。
        // 2026-12-15:每个子区补各自的可填签名/日期(原先是纸面装饰文本,填不了)。
        { label: '性能', key: '产品开发部性能意见', checks: ['同意使用', '不同意使用'], checksKey: '产品开发部性能意见结论', max: 500,
          signKey: '产品开发部性能签名', dateKey: '产品开发部性能日期' },
        { label: '工艺', key: '产品开发部工艺意见', checks: ['同意使用', '不同意使用'], checksKey: '产品开发部工艺意见结论', max: 500,
          signKey: '产品开发部工艺签名', dateKey: '产品开发部工艺日期' },
      ] },
      { kind: 'dept', label: '品质部意见', h: 80, subs: [{ key: '品质部意见', checks: ['同意使用', '不同意使用'], checksKey: '品质部意见结论', max: 500,
        signKey: '品质部签名', dateKey: '品质部日期' }] },
      // 2026-11-17 用户口径(截图红框「三．检测结果 → 这一行删除」):该行整行下线;
      //   qc_jjf.[检测结果] 物理列保留(历史值不丢),yj_field 登记已随迁移删除。
    ],
    signKind: 'plain',
    // 底部落款(截图绿字):审核 = 一级审批通过人(冯敏)、批准 = 二级(冯总/超级管理员)。
    // 编制 = **独立的只读列「编制人」**(2026-12-01 用户口径「编制要为当前帐号的姓名」):
    //   建单时预填当前账号姓名、提交审批时刷成提交人,与其余质量单据「编制=提交人」同口径;
    //   ⚠ 2026-11-17 曾把编制格绑到「责任人」——责任人被预填成建单人后编制就"跟着责任人走",
    //   用户截图里编制显示的不是自己的账号。两格现在彻底分开。
    signCells: qcSignStd('编制人'),
  },

  // YJ-QR-118 试产材料使用申请单
  QC_SCP: {
    docno: 'YJ-QR-118',
    titlePart1: '试产材料使用申请单', titlePart2: '', titlePart3: '',
    info: qcInfoRespDept(),   // 责任部门 = 责任人所属部门(2026-11-18)
    rows: [
      { kind: 'pairs', cells: [
        { label: '物料名称', key: '物料名称', flex: 1.1 },
        { label: '物料编码', key: '物料编码', flex: 1 },
        { label: '物料批次', key: '物料批次', flex: 1 },
      ] },
      { kind: 'pairs', cells: [
        { label: '生产量', key: '生产量', flex: 0.9 },
        { label: '责任人', key: '责任人', flex: 2 },
      ] },
      // 2026-12-01 用户口径「责任人要可以编写每个独立,编制为当前账号姓名」:
      //   两处落款原先共绑表头「责任人」一列 ⇒ 填一处两处一起变;
      //   现各绑独立列(迁移 tools/migrate-qc-sign-per-section-20261201.sql),
      //   表头「责任人」列保留(业务责任人,后端预填当前账号、可改)。
      { kind: 'section', label: '一．材料来源描述（可附图片，必要时另附问题品）', key: '材料来源描述', h: 110, max: 2000, dateKey: '单据日期', sign: '责任人', signKey: '材料来源描述责任人', attach: '附件' },
      { kind: 'section', label: '二．测试结果', key: '测试结果', h: 110, max: 2000, dateKey: '单据日期', sign: '责任人', signKey: '测试结果责任人' },
      { kind: 'section', label: '三．相关部门处理意见', h: 34 },
      // 2026-12-15 用户报障(红框「签名 / 年 月 日」填写不了):三个部门会签区各绑独立签名/日期列,
      //   不再是纸面装饰文本;物理列 + yj_field 见 tools/migrate-qc-dept-sign-20261215.sql。
      { kind: 'dept', label: '研发部意见', h: 80, subs: [{ key: '研发部意见', checks: ['同意使用', '不同意使用'], checksKey: '研发部意见结论', max: 500,
        signKey: '研发部签名', dateKey: '研发部日期' }] },
      { kind: 'dept', label: '产品开发部意见', h: 80, subs: [{ key: '产品开发部意见', checks: ['同意使用', '不同意使用'], checksKey: '产品开发部意见结论', max: 500,
        signKey: '产品开发部签名', dateKey: '产品开发部日期' }] },
      { kind: 'dept', label: '品质部意见', h: 80, subs: [{ key: '品质部意见', checks: ['同意使用', '不同意使用'], checksKey: '品质部意见结论', max: 500,
        signKey: '品质部签名', dateKey: '品质部日期' }] },
    ],
    signKind: 'plain',
    // 编制 = 独立只读列「编制人」(2026-12-01 用户口径「编制为当前账号姓名」):
    //   建单预填当前账号姓名、提交审批时刷成提交人;不再跟着「责任人」走
    //   (截图那张单的责任人被填成「系统管12132213」,编制也跟着印成了这串值)。
    signCells: qcSignStd('编制人'),
  },

  // YJ-QR-119 来料异常分析报告
  QC_LYB: {
    docno: 'YJ-QR-119',
    titlePart1: '来料异常分析报告', titlePart2: '', titlePart3: '',
    info: qcInfoRespDept(),   // 责任部门 = 责任人所属部门(2026-11-18)
    rows: [
      { kind: 'pairs', cells: [
        { label: '供应商', key: '供应商', flex: 1.2 },
        { label: '物料批次', key: '物料批次', flex: 1 },
      ] },
      { kind: 'pairs', cells: [
        { label: '物料名称', key: '物料名称', flex: 1.2 },
        { label: '来料数量', key: '来料数量', flex: 1 },
      ] },
      { kind: 'pairs', cells: [
        { label: '物料编码', key: '物料编码', flex: 1.2 },
        { label: '不良率', key: '不良率', flex: 1 },
      ] },
      { kind: 'section', label: '一．异常描述（可附图片，必要时另附问题品）', key: '异常描述', h: 110, max: 2000, dateKey: '单据日期', sign: '责任人', signKey: '编制人', attach: '附件' },
      { kind: 'section', label: '二、异常原因分析', h: 150, subs: [
        { label: '供应商原因', key: '供应商原因', max: 1000 },
        { label: '内部原因（无则填无）', key: '内部原因', max: 1000 },
      ] },
      { kind: 'section', label: '三、处理方式（品质部）', key: '处理方式', h: 60, dateKey: '单据日期', sign: '签名', signKey: '编制人',
        checks: ['整批退货', '全检挑选', '让步接收'] },
      { kind: 'section', label: '四．改善追踪结果', key: '改善追踪结果', h: 100, max: 1000 },
    ],
    signKind: 'plain',
    signCells: qcSignStd('编制人'),
  },

  // YJ-QR-120 生产异常分析报告
  QC_SCY: {
    docno: 'YJ-QR-120',
    titlePart1: '生产异常分析报告', titlePart2: '', titlePart3: '',
    info: qcInfoRespDept(),   // 责任部门 = 责任人所属部门(2026-11-18)
    rows: [
      { kind: 'pairs', cells: [
        { label: '产品/物料名称', key: '产品物料名称', flex: 1.2 },
        { label: '产品/物料批次', key: '产品物料批次', flex: 1 },
      ] },
      { kind: 'pairs', cells: [
        { label: '产品/物料编码', key: '产品物料编码', flex: 1.2 },
        { label: '生产量', key: '生产量', flex: 1 },
      ] },
      // 2026-12-01 用户口径(截图红框「签名需要修改」):五处「签名」原先共绑只读的「编制人」一列
      //   ⇒ 五个签名永远同一个名字、一个字都改不了。现各绑独立列(可手填,迁移
      //   tools/migrate-qc-sign-per-section-20261201.sql),底部「编制」仍绑编制人(自动落值)。
      { kind: 'section', label: '异常描述', key: '异常描述', h: 110, max: 2000, dateKey: '单据日期', sign: '签名', signKey: '异常描述签名' },
      { kind: 'section', label: '原因分析', key: '原因分析', h: 110, max: 2000, dateKey: '单据日期', sign: '签名', signKey: '原因分析签名' },
      { kind: 'section', label: '改善对策', key: '改善对策', h: 110, max: 2000, dateKey: '单据日期', sign: '签名', signKey: '改善对策签名' },
      { kind: 'section', label: '效果跟踪', key: '效果跟踪', h: 90, max: 1000, dateKey: '单据日期', sign: '签名', signKey: '效果跟踪签名' },
      { kind: 'section', label: '品质部意见', key: '品质部意见', h: 90, max: 1000, dateKey: '单据日期', sign: '签名', signKey: '品质部意见签名' },
    ],
    signKind: 'plain',
    signCells: qcSignStd('编制人'),
  },
}

/**
 * ═══ 研发管理 · 样品（2026-11-06 新增二级目录下的两张开发样品申请单）═══
 * 设计依据：《新系统-样品流程和相关表格式.xlsx》
 *   sheet1「（外部）开发样品申请单」→ RD_SAMPLE_EXT
 *   sheet2「（内部）开发样品申请单-模板」→ RD_SAMPLE_INT
 *
 * 【版式口径 2026-11-06 第二轮：用户口径「样品申请单这些使用 xlsx 里面的模版要像素级复刻」】
 *   上一版做成「左标签 / 右填写」的竖向蓝底文书（DocSheet 默认版式），被用户否掉（「你这个改动得
 *   不好看」）。本版改为 **layout:'grid'** —— DocSheet 新增的「表格式纸面」：
 *   ① 外部单：信息条（样品单编号/客户名称/费用/下单日期/期望交期）+ **模板原样的 8 列横排表体**
 *      （产品整体规格 306 / 炭棒规格 136 / 样品数量 136 / 组装要求 136 / 产品功能 68 / 背景 134 /
 *        性能要求 136 / 配方及工艺要求 136 = 1188px，列宽取自 Excel 列宽 px = round(w*7+5)）
 *      + 底部 申请/审核/确认 三格；模板里的提示词降为单元格 placeholder（不印进填写区）。
 *   ② 内部单：模板是 13 列「每单一行」的列表版式 ⇒ 同样一张横排表，13 列一次铺满。
 *   ③ 两张表的表体值仍绑表头字段（一条申请单 = 一个样品），与 yj_field 的 place='header' 一致。
 *
 * 【行高口径】DocSheet 的 h = 设计磅值 × 4/3（96dpi）；这里表体给 150px（≈ 模板 112.5pt），
 *   信息条 48px、标题 84px（模板 62pt）、签名条 52px（模板 39pt）。
 */
export const sampleExtSheetCfg = {
  layout: 'grid',
  titlePart1: '（外部）',
  titlePart2: '开发样品申请单',
  titlePart3: '',
  // 模板 row2：样品单编号 / 客户名称 / 费用 / 下单日期 / 期望交期（合并列宽见 xlsx 列宽 115/191/68…）
  // 信息条与表体**同属一张表**（2026-11-06 用户口径「线框要对齐」），所以这里给的是**跨列数**
  // （colspan，按表体 8 列的列边界归并）：306 | 272 | 136 | 202 | 272 = 1188，
  // 分割线分别落在表体的 1/3/4/6 列边界上，竖线与下方表头逐条对齐。
  info: [
    { label: '样品单编号', key: '单据编号', span: 1, kind: 'docno' },
    // 2026-11-18 用户口径（Excel #10）：客户名可**参照选择**也可**手填新客户**。
    //   manualRef=true ⇒ DocSheet 在这一格右侧出一颗「＋新客户」按钮，
    //   点开弹窗填 客户名称/客户编号/联系人（后两项可空）：
    //     · 填了客户编号 → 调 /px/khdaUpsert 写进 dm_kh（标记「MES手工新建」），后续参照能选到；
    //     · 没填编号   → 只写在这张单上，不进档案（用户原话「不填就不回填客户档案」）。
    { label: '客户名称', key: '客户名称', span: 2, manualRef: true },
    { label: '费用', key: '费用', span: 1 },
    { label: '下单日期', key: '单据日期', span: 2, kind: 'date' },
    { label: '期望交期', key: '期望交期', span: 2, kind: 'date' },
  ],
  grid: {
    // 总表+子表（2026-11-06 用户口径）：一张样品单下可加多个样品 ⇒ 行源 = head.detail.items，
    // 一行一个样品、可增删；行级必填由引擎明细校验负责（空行跳过，非空行逐格校验）。
    rows: 'detail',
    rowH: 120,
    addLabel: '新增样品',
    // 列宽 = 模板 A:B / C:D / E:F / G:H / I / J / K:L / M:N 的合并宽度（px，1:1）
    // hint = 模板 row4 原句，作为单元格 placeholder（纸面只印标签，不把说明印进填写区）
    cols: [
      { key: '产品整体规格', label: '产品整体规格', w: 306, hint: '写组装后炭棒总长度或其他明确的尺寸要求' },
      { key: '炭棒规格', label: '炭棒规格', w: 136, hint: '注明公差，如 34*16*100（外径±0.5/内径±0.5/长度±0.5）' },
      { key: '样品数量', label: '样品数量', w: 136 },
      { key: '组装要求', label: '组装要求', w: 136, hint: '耗材给物料编码；库存没有的给尺寸与性能需求' },
      { key: '产品功能', label: '产品功能', w: 68 },
      { key: '背景', label: '背景', w: 134, hint: '打样背景（如：客户因***事项需求样品）' },
      { key: '性能要求', label: '性能要求', w: 136, hint: '1.前置/后置/台面机 2.性能要求或客户测试条件' },
      { key: '配方及工艺要求', label: '配方及工艺要求', w: 136, hint: '审核人根据相关信息确认配方和实现工艺' },
    ],
  },
  // 模板 row7：申请 / 审核 / 确认。跨列数按表体列边界归并（1 | 4 | 3 = 8），
  // 即 306 | 476 | 406 —— 两条竖线正好压在「产品整体规格/炭棒规格」与「产品功能/背景」的列缝上。
  // 附件行（2026-11-18 用户口径，Excel #8）：「在期望交期页面后面做个位置，可以添加附件
  //   （图片或 PDF 或者 Word 文档）」——只加在**外部-开发样品单**这一张。
  // 落地方式：信息条（样品单编号/客户名称/费用/下单日期/期望交期）**下面新增一整行**，
  //   左侧标签「附件」+ FileAttachCell（复用产品信息表「客户图纸或规格书」同一套 yj_attachment 机制，
  //   支持多个文件、原文件名、点开预览/下载）。数据落头表 `附件` 列（文件名串）。
  // 删除行二次确认（2026-11-18 用户口径，Excel #11）：一行 = 一个样品，删掉要重填，值得拦一下。
  confirmDeleteRow: true,
  attach: { label: '附件', key: '附件' },
  signCells: [
    { label: '申请', key: '申请', span: 1, type: 'text' },
    { label: '审核', key: '审核', span: 4, type: 'text' },
    { label: '确认', key: '确认', span: 3, type: 'text' },
  ],
}

/**
 * ═══ 不合格品处理单(成品) QC_BHCP（2026-11-24 用户口径）═══
 * 用户原话:「当前的功能就转向当前的不合格处理(制程),表观就转向不合格处理(成品)」。
 *
 * 版式与《不合格品处理单(制程)》YJ-QR-59 **同形**(同一套五段责任人/部门意见/成本损失格),
 * 所以用展开继承而不是复制一整块：
 *   ① 标题 =「不合格品处理单（成品）」；
 *   ② 受控编号暂用 `YJ-QR-59-成品` 占位（正式编号确定后改这一处 + 迁移脚本的 DEFAULT 两处）；
 *   ③ 纸面「出货检验单号」格**不用改参照源** —— 参照目标来自 yj_field.ref_panel，
 *      该面板登记的是表观单 `QC_ASM_INSP`（见 tools/migrate-qc-bhcp-finished-20261124.sql）。
 */
qcSheetCfgs.QC_BHCP = {
  ...qcSheetCfgs.QC_BHC,
  docno: 'YJ-QR-59-成品',
  titlePart1: '不合格品处理单',
  titlePart2: '成品',
}

/**
 * ═══ 外部-非开发样品申请单（RD_SAMPLE_ND，2026-11-18 用户口径）═══
 * 用户原话：「这个的面板的标题改一下，加上一个非开发样品申请单，加上审批流，
 *            要有提交然后审批，一级审批就行」。
 *
 * 与「外部-开发样品申请单」(RD_SAMPLE_EXT) **共用版式**（同 8 列表体、同信息条），
 * 只有两处不同，所以用展开继承而不是复制整份：
 *   ① 标题：`（外部）（非开发样品申请单）`；
 *   ② 签名格：**一级审批** ⇒ 只保留「申请（提交人）+ 审核（审批通过人）」两格，
 *      「确认」格不进纸面（该字段仍在库里，单级通过不会写它 —— 见 ButtonService
 *      的 SAMPLE_SIGN_COLUMNS 把「确认」槽位指向「审核」列）。
 * ⚠ span 合计必须仍等于表体列数 8（2 + 6），否则签名条与上方竖线对不齐。
 */
export const sampleNdSheetCfg = {
  ...sampleExtSheetCfg,
  // 2026-11-18：附件行**只给外部-开发样品单**（用户明确「只加在外部-开发样品单」），
  //   非开发样品单是展开继承来的，这里显式关掉，否则会跟着长出一行附件。
  attach: null,
  // 删除确认同理：用户只点了「内部开发 + 开发外部」两张单，非开发单不开。
  confirmDeleteRow: false,
  titlePart2: '非开发样品申请单',
  // 2026-11-19 销售问题汇总 P5：「这几个去掉（产品整体规格/产品功能/性能要求），
  //   前面增加：产品编码、产品名称」——只改**本单**的纸面列（开发样品单与原模板不动），
  //   三列数据仍留在库里（历史单照常可读）；新两列见 migrate-sample-nd-columns-20261119.sql。
  grid: {
    ...sampleExtSheetCfg.grid,
    cols: [
      { key: '产品编码', label: '产品编码', w: 200, hint: '产品信息表里的产品编号' },
      { key: '产品名称', label: '产品名称', w: 240 },
      { key: '炭棒规格', label: '炭棒规格', w: 136, hint: '注明公差，如 34*16*100（外径±0.5/内径±0.5/长度±0.5）' },
      { key: '样品数量', label: '样品数量', w: 136 },
      { key: '组装要求', label: '组装要求', w: 140, hint: '耗材给物料编码；库存没有的给尺寸与性能需求' },
      { key: '背景', label: '背景', w: 150, hint: '打样背景（如：客户因***事项需求样品）' },
      { key: '配方及工艺要求', label: '配方及工艺要求', w: 186, hint: '审核人根据相关信息确认配方和实现工艺' },
    ],
  },
  // 签字行跨列按**新列数 7** 归并（1 + 6）
  signCells: [
    { label: '申请', key: '申请', span: 1, type: 'text' },
    { label: '审核', key: '审核', span: 6, type: 'text' },
  ],
}

/**
 * 内部开发样品申请单（RD_SAMPLE_INT）
 *
 * 模板 sheet2：A2:M2 一行表头（申请日期/申请人/样品编号/项目名/炭棒尺寸/数量/样品背景/配方要求/
 * 工艺要求/物料批次要求/期望交期/确认人/样品状态），每张申请单往下填一行。
 * 纸面因此 = **13 列横排表**：表头一行 + 当前单据一行（列表里的多张单由左侧单据列表承担）。
 * 列宽：模板默认 68px 的列（样品背景/配方要求/工艺要求等）放不下一句话 ⇒ 按「同源模板、可读优先」
 * 给最小可写宽（≥100px），列序与列名一字不改。
 */
export const sampleIntSheetCfg = {
  // 2026-11-18 用户口径（Excel #11）：内部开发样品单也要删除行二次确认。
  confirmDeleteRow: true,
  layout: 'grid',
  titlePart1: '内部',
  titlePart2: '开发样品申请单',
  titlePart3: '',
  info: [],
  grid: {
    // 2026-11-06 第二轮(用户纠正)：「格式还是要和 Excel 一样的，只不过是和外部开发样品申请单底部的
    // 「新增样品」数据行一样的操作，而不是表格类的面板」⇒ 表体行源改回**明细**(一行一个样品),
    // 底部给「新增样品」按钮(与外部单同款)。纸面仍是模板那 13 列，W 值沿用 xlsx 列宽。
    rows: 'detail',
    rowH: 120,
    addLabel: '新增样品',
    // 2026-11-06 用户口径:「可以新增行数进行填写，多了就切页，20 行就切」
    pageSize: 20,
    cols: [
      { key: '申请日期', label: '申请日期', w: 100, kind: 'date' },
      { key: '申请人', label: '申请人', w: 70 },
      { key: '样品编号', label: '样品编号', w: 120 },
      { key: '项目名', label: '项目名', w: 95 },
      { key: '炭棒尺寸', label: '炭棒尺寸', w: 100 },
      { key: '数量', label: '数量', w: 55 },
      { key: '样品背景', label: '样品背景', w: 115 },
      { key: '配方要求', label: '配方要求', w: 105 },
      { key: '工艺要求', label: '工艺要求', w: 105 },
      { key: '物料批次要求', label: '物料批次要求', w: 115 },
      { key: '期望交期', label: '期望交期', w: 90, kind: 'date' },
      { key: '确认人', label: '确认人', w: 65 },
      { key: '样品状态', label: '样品状态', w: 85, kind: 'select', options: ['待确认', '已确认', '已安排', '已完成'] },
      // 进度描述（2026-11-11 用户口径）：「像图片的一样加一个进度描述的字段列，由提交人实时去更新状态，
      //   这个字段不受归档约束，但是也是只能谁提交的谁来修改」。行级属性 ⇒ 落在明细列上。
      //   145px = 够放一行 8~10 个汉字；纸宽随之 1220 → 1365。
      { key: '进度描述', label: '进度描述', w: 145 },
    ],
  },
  signCells: [],
}
