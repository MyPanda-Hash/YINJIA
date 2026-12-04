/**
 * recordSheetConfigs.js — 文书面板配置(数据记录表 7 张 + 实验室使用记录表 4 张)
 * 按各 Excel 原表逐表复刻;key = yj_field 的 label(中文数据键),由 RecordSheetPanels.vue 统一渲染。
 * 结构:
 *   headMode —— 'report'(默认:公司名+大标题+右侧信息块的报告头) | 'plain'(标题条+副标题行的登记表版式)
 *   grid —— 整页共用列网格(Excel 原表各列宽度 px):报告头/条件区/数据表全部用这套列宽,竖线全页对齐
 *   pages —— 多页签面板(pages 缺省 = 单页面板)。每页可**各自**声明:
 *              pages[i].grid     本页专用列网格(不写则用面板 grid;两页版式不同时必须各写一套,
 *                                否则其中一页会被另一页的网格挤变形 —— 成型/组装两对面板即如此)
 *              pages[i].headMode 本页专用版式 'report'|'plain'(不写则用面板 headMode)
 *              pages[i].head     本页专用报告头跨度(网格列数不同的页要各自给 title/infoLabel/infoValue)
 *              pages[i].showHead true=本页渲染报告头 / false=本页不渲染;
 *                                **不写**=沿用历史行为「只有第 0 页有报告头」⇒ 多页面板请逐页显式写
 *              pages[i].staticTitle 本页报告头大标题(两页本是两张单据,各有各的标题,不能共用面板 staticTitle)
 *            区块用对象上的 page:i 归属到第 i 个页签(缺省 0;漏写会挤到第 0 页)
 *            ⚠ 每页都必须有自己的 grid(或回落到面板 grid):report 页的 section 宽度取自 effGrid,
 *              取不到就写 width:0px,而 .rs-t 是 table-layout:fixed ⇒ 整块塌掉。
 *   head {title, infoLabel, infoValue} —— report 版式报告头三段列跨度(大标题|信息标签|信息值),合计 = grid 列数
 *   head.noSpan / head.noGapSpan / head.docnoPrefix —— 报告头第 1 行「公司名格 | 编号格」的分列,
 *        按**设计原表的 !merges 显式切分**(不再由列宽向左凑 ≥160px 的动态算法拍位置;
 *        动态算法总列数常常对、切开的位置错,如碱性设计 12/1 而算成 11/2):
 *          noSpan       编号格占末尾几列;0 = 编号与公司名**同一格**(纸面一格含两段文字,编号靠右);
 *          noGapSpan    没并进两格的空列数(两格版式夹在公司名与编号之间;同格版式落在该格右侧);
 *          docnoPrefix  true 才在编号前渲染「编号：」标识 —— 设计原值都是**裸编号**,缺省即 false。
 *        noSpan 不写 = 退回动态算法(未按设计逐张核对的面板行为不变)。
 *        逐张证据(设计原表 _dump-xlsx 解析结果)钉在 recordSheetConfigs.docno.test.js。
 *   info —— report 版式右侧信息块行(缺省=密级/适用范围/测试负责人/报告编号;委托单自定义 文件管理人/密级/文件使用范围)
 *   docNoDefault —— 文档编号缺省(默认 YJ-PD-01;委托单 YJ-RIR001)
 *   titleFromKey/titleSuffix —— 标题由头字段派生(如 申请单类型+'-测试申请单')
 *   plainTitle/plainTitleW —— plain 版式标题条文字与表格总宽(列宽取 cols.w 之和)
 *   subtitle {label,key,type,options} —— plain 版式副标题行(如 测试项目：/设备名称：/仪器名称/型号：)
 *   variantKey/variants —— 动态列变体:按头字段值切换列集(加标水 3 种测试项目/委托单 2 种类型)
 *   sections[{bar, rows[]}] —— row: {label,key,type:'text|area'} 或 {label,cells:[{key,ph,span}](多值格)}
 *   waterColspans(碱性) —— 原水水质条 6 指标格各自跨的网格列数(Excel C:D/E/F:H/I:J/K:L/M:N)
 *   soakColspans(浸泡安全) —— 特例块值区跨度(Excel D/E/F:G)
 *   dataTables[{bar,subHeads[],cols[{key,label,span,group,area,w}],charts,footerNote}] —— 数据记录表(两级表头:同 group 合并)
 *              cols[].key   = **数据键,必须是该字段当前的 yj_field.label**
 *              cols[].label = 显示文案(缺省同 key);与 key 不同即为「显示改名」,不改数据键
 *              dt.noVariant = true ⇒ 本表不渲染表头的变体切换行(工艺形态已在条件区有一格时用;
 *                                    组装工艺清单三张表全标 —— 页 1/2 的「产品基本信息」已有该格,页 0 无格可改)
 *              dt.filterKey/filterVal ⇒ 多张逻辑表共用一张行表时的物理分块(见 CONTEXT「表区是物理列」)
 *              dt.libGroupKey = 明细列名 ⇒ **单表**面板的替代分组通道。设计只有一张表时没有 filterVal
 *                                    可当分组名,勾选标准库落下来的行靠这一格记住自己属于哪个分组
 *                                    (出货检验计划表用:'检验类别' → '必测项'/'型式检验')。
 *                                    仅参与写库,不上纸(该列通常同时 hiddenCol)。
 *   autoFillSpec —— 「自动填充规格书」:选定 fromKey(产品编号)后,按该值拉**规格书**(RD_SPEC_DOC)
 *                   的表头与检验要求明细,回填到本表。结构:
 *              fromKey  触发字段(必须是一个产品编号参照格)
 *              head[]   {to: 本面板表头键, from: 规格书字段名} —— 逐格回填报告头
 *              detail[] {to: 本表明细键,   from: 规格书明细字段名}(规格书「检验要求」表区)
 *              defaults 每次填充后兜底写入的固定值(如不合格应对措施三段式);已有内容的格子不覆盖
 *              取值走后端 GET /px/specByProduct —— **不能**走通用查询链路:
 *              规格书的 编号(=产品键)会被 QueryService.loadDocs 用单据编号覆盖掉(见该处注释)。
 *   conclusion{bar,key} —— 结论区(Excel 无结论区的表不配置)
 *   seedRows(浸泡安全) —— 标准卫生项目 17 行(新增草稿自动预填)
 */
// ⚠ 必须带 .js 扩展名:Node 的 ESM 解析不做扩展名补全(node --test 直接跑源码时
//   无扩展名会 ERR_MODULE_NOT_FOUND);Vite 两种写法都接受,故带扩展名对两端都安全。
import { SPEC_TEST_LIB } from './specTestLib.js'
// 炭棒规格三格(炭棒规格1/2/3)的纸面前缀 `外：/内：/长：` —— **2026-11-06 退役**
// (用户口径「研发管理的烧结工艺清单的炭棒规格的外：、内：、长：,这些表格内背景词去掉」):
// 数据本就存裸数字(2026-11-03 起,见 core/panel/carbonSpec.js 头注),现在**纸面也只留数字输入框**。
// ⚠ 渲染能力(`cell.pre` / RecordSheetPanels 的 .rs-pre)保留着给别的单用,**不要再挂回这三格** ——
//   回归症状是那三个灰字 reappear,录入/导入的人会以为要连文字一起填(正是 2026-11-03 事故的成因)。
//   单测钉着:core/views/recordSheetConfigs.rodSpec.test.js
// ⚠ 配方表「物料种类」**不再是下拉**(2026-10-16 用户口径:「把填写框的物料种类的下拉框改为普通文本框」):
//   词表 MATERIAL_KINDS(core/mold/materialKinds.js)仍归**配方计算弹窗**用 —— 那里它是"按类别收窄
//   物料编号/物料名称候选"的前置筛选。页 2 这格的类别改由 手填物料编号 → 商品档案 带出
//   (invCarry.pickInvKind → materialKinds.carryKindOf,只补空格且只补引擎认得的词)。

// ═══════════ 被并入面板的原始配置(2026-09-11 并入工艺清单面板第 2 页签,菜单已下线)═══════════
// RD_MOLD_FORMULA 仍按页引用到成型工艺面板(sections/dataTables/tailSections 上的 page 标明归属;
// 2026-09-20 修订记录页插到最前后,原两页顺延 ⇒ 它现在是 page:2)。
//
// ⚠ 2026-09-20 起,**组装侧不再是"并入"关系**:组装工艺清单按《组装工艺控制.xlsx》重排为 3 个页签,
//   第 2 个页签(组装BOM表)照设计 sheet 独立复刻,不再复用原来的 RD_ASM_BOM 常量 ——
//   两者的列序本就不同(设计是 物料编号|物料名称|… ,RD_ASM_BOM 常量是 物料名|物料编号|… ),
//   继续复用会按错误列序渲染。该常量已随本次重排删除(需要时见 e20bd9a~1 之前的 git 历史);
//   组装BOM表**面板**(RD_ASM_BOM)菜单早已下线(menus.test.js 钉着),实体表与 yj_field 保留不动。

/** 组装工艺清单 · 页签 2「关键控制清单」= 设计《组装工艺控制.xlsx》sheet「组装工艺控制-关键控制清单」
 *  2026-09-18(Phase 4):改为**标准库驱动**(lib:'asm.proc',一变体一条目,勾选即整表替换),
 *  seedRows 降级为"未跑种子的环境"兜底 —— 沿用检验项目标准库重构的同一降级模式。
 *  2026-09-20:设计改为 3 页签后,本表归属第 3 页(page:2),并补 filterKey/filterVal —
 *    rd_asm_proc_detail 现由三张逻辑表共用(修订记录/物料清单/关键控制清单),
 *    没有表区过滤时 rowsOf() 会把整份明细当本表显示、confirmLib() 会删掉"表区为空"的行。
 *  ⚠ seedRows 是首次复刻时**合并单元格被塌缩**的产物,且多条 管控要求 为空串;
 *    权威内容以 asm.proc 库为准(4 变体 37 道工序、检查比例 0 条为空,
 *    见 tools/gen/gen-asm-proc-lib.cjs 的实测输出)。 */
const RD_ASM_PROC_DT0 = [
      { lib: 'asm.proc',   // 标准库:组装工艺 4 变体(裸棒/机器包布/复合半成品/成品)
        page: 1, // 2026-11-17 页序重排：工艺清单页（原 2）
        bar: '关键控制清单',
        filterKey: '表区', filterVal: '关键控制清单',
        // 工艺形态 已在「产品基本信息」区有一格(见 sections),表头不再重复一条变体切换行
        noVariant: true,
        seedRows: [
          { 工序: '无黑处理', 工序控制内容: '无黑时间', 管控要求: '将炭棒单层摆车无黑处理，破损、裂纹等不良挑出无黑处理时间：12-24小时', 检查比例: '随机取2支测试黑水' },
          { 工序: '机器除尘', 工序控制内容: '1.机器毛刷松紧度2.除尘后清洁效果', 管控要求: '', 检查比例: '3%' },
          { 工序: '投首', 工序控制内容: '尺寸：长度、内径、外径外观：表面、脱粉、强度', 管控要求: '尺寸：长度66-67mm,外径：56-57mm,内径：20.3-21.3mm切面平整，无锯齿纹，无明显缺角，无残留渣脱粉检查方法;用搓三次炭棒表面后，无继续有粉脱落为合格强度：用手捏炭棒切口，无捏碎、捏裂及疏松为合格', 检查比例: '尺寸：3%外观：3%' },
          { 工序: '手工包布/套网', 工序控制内容: '网/布尺寸、外观', 管控要求: '', 检查比例: '全检' },
          { 工序: '套网', 工序控制内容: '网尺寸、外观', 管控要求: '', 检查比例: '全检' },
          { 工序: '机器包布', 工序控制内容: '布尺寸、外观', 管控要求: '', 检查比例: '全检' },
          { 工序: '套PP棉', 工序控制内容: 'PP棉尺寸、外观', 管控要求: '', 检查比例: '全检' },
          { 工序: '套折叠棉', 工序控制内容: '折叠棉尺寸、外观', 管控要求: '', 检查比例: '全检' },
          { 工序: '粘端盖', 工序控制内容: '胶位胶量成品长度粘接歪斜', 管控要求: '1.点胶机温度：180±10度2.胶量:2.5±0.5g3.成品长度：252±0.5mm4.检查整个切面须有胶水粘附5.放台面比较，无歪斜（倾斜度不大于0.5mm)', 检查比例: '1.尺寸：1%2.胶位检查：1%3.外观：3%' },
          { 工序: '装垫片', 工序控制内容: '垫片尺寸、外观', 管控要求: '', 检查比例: '全检' },
          { 工序: '气检', 工序控制内容: '气检参数', 管控要求: '', 检查比例: '30%' },
          { 工序: '气检吹灰', 工序控制内容: '1.内孔2.外表面', 管控要求: '用气枪沿着炭棒内壁吹一圈及外表面一次', 检查比例: '100%' },
          { 工序: '加工超滤', 工序控制内容: '超滤棉与端盖装配合理性端盖/超滤质量', 管控要求: '检查端盖无明显刮花，无变形、破损超滤无漏密封圈、超滤丝无断裂在端盖内柱内边涂抹 一圈硅油，然后将超滤垂直放进胶柱内，超滤须装到位，密封圈不可移位在端盖内柱外缘口与滤滤接触处 轻点一圈302胶水固定，待胶水干燥后摆进箱内', 检查比例: '3%' },
          { 工序: '装防尘塞', 工序控制内容: '堵头质量漏装堵头', 管控要求: '检查防尘塞无破损、批锋每支产品装一个堵头不可漏装防尘塞', 检查比例: '全检' },
          { 工序: '检外观', 工序控制内容: '卫生端盖歪斜炭棒表面质量', 管控要求: '产品无胶丝、头发丝等卫生问题平放在台面上，端盖无歪斜不良炭棒无破损、裂纹、明显炭粉掉落', 检查比例: '全检' },
          { 工序: '塑封/检外观', 工序控制内容: '漏部件塑封质量', 管控要求: '检查防尘塞无漏装、破裂塑封无破洞、褶皱', 检查比例: '全检' },
          { 工序: '折盒子', 工序控制内容: '外观尺寸', 管控要求: '检查盒子无脏污、破损，折好摆在箱子内', 检查比例: '全检' },
          { 工序: '装气泡袋/装盒子', 工序控制内容: '气泡袋外观气泡袋尺寸数量', 管控要求: '将外观合格塑封好的产品装进气泡袋内，1个气泡袋装1支产品将装好气泡袋的产品装入盒子内，每个盒子装2支产品', 检查比例: '全检' },
          { 工序: '放说明书、反冲洗垫片', 工序控制内容: '数量：少装、多装漏部件', 管控要求: '检查每个盒子装2支装好气泡袋的产品检查说明书和垫片无破损、无脏污;每盒放1张说明书和1个反冲洗垫片', 检查比例: '全检' },
          { 工序: '扣盒盖/封胶纸', 工序控制内容: '1.配件数量2.封胶方式', 管控要求: '1.检查产品无漏装堵头、说明书、反冲洗垫片，然后将盒盖扣好2.用透明胶纸：十字交叉方式：盒宽面连接盒底封一圈+盒盖窄面封一条', 检查比例: '全检' },
          { 工序: '封箱', 工序控制内容: '1.装箱方式2.数量', 管控要求: '准备好纸箱，折好刀卡，将外观合格的产品端盖朝上竖放在纸箱内，具体方法：每排装6盒，装4排，每盒2支，每箱装48支，封箱方式为“工”字形', 检查比例: '全检' },
        ], cols: [
          { key: '表区', label: '表区', hiddenCol: true, w: 90 },
          { key: '工序', label: '工序', w: 130 },
          { key: '工序控制内容', label: '工序控制内容', w: 250, area: true },
          { key: '管控要求', label: '管控要求', w: 280, area: true },
          { key: '检查比例', label: '检查比例', w: 120 },
        ]},
    ]

/** 组装工艺清单 · 页签 0「修订记录」= 设计《组装工艺控制.xlsx》sheet「修订记录」(B6:G16)
 *  该 sheet 只有一行居中大标题 + 一行表头,没有公司抬头/编号/信息栏 ⇒ 本页 showHead:false,
 *  由 dt.pageTitle 出居中标题(与 RD_SPEC_DOC 的「修订记录」页同一做法)。
 *  列宽按 1040 总宽配平(与另两页的报告头/表格同宽,打印时三页左右缘对齐)。 */
const RD_ASM_PROC_DT_REVISION = {
  page: 2, // 2026-11-17 页序重排：修订记录挪到最右（原 0）
  pageTitle: '修订记录',
  filterKey: '表区', filterVal: '修订记录',
  // 本页无「产品基本信息」区,变体切换行在这里既不驱动本页标题(本页出 pageTitle 居中大标题)
  // 也没有可改的工艺形态格 —— 留着只会在表头上多一条无作用的「工艺形态：请选择」。
  noVariant: true,
  design: { titleSize: 21, titleTop: 24, titleGap: 40, headerH: 44, rowH: 43, fontSize: 16 },
  autoSeqBar: true,
  blankRows: 18,
  fixedRows: true,
  // 2026-11-11 用户口径:「所有的修订记录 tap 页都要预先设置符合 A4 打印的行数，而不是要自己
  //   一个一个去加，这个是固定下来，没有数据填写就表格空着」。
  //   两个开关必须**都给**(缺一个就不成立):
  //     · blankRows: 18 —— 按表预铺 18 行空行(只在本表区为空时铺一次,不覆盖已有数据);
  //     · fixedRows: true —— 隐藏 ＋/× 与底部「新增数据记录行」(只隐藏按钮,本身不产生行)。
  //   18 行怎么来的:A4 竖向可打印高 ≈1062px(@96dpi),本页标题≈100px + 表头 44px + 页脚/纸边距≈70px
  //     ⇒ 可用于数据行 ≈848px;rowH 43 ⇒ floor(848/43)=19,取 18 留一行余量防溢出到第二页。
  cols: [
    { key: '表区', label: '表区', hiddenCol: true, w: 46 },
    { key: '序号', label: '序号', w: 50, align: 'center' },
    { key: '更改内容', label: '更改内容', w: 240, area: true },
    { key: '更改原因', label: '更改原因', w: 160 },
    { key: '更改时间', label: '更改时间', w: 110 },
    { key: '责任人', label: '责任人', w: 90 },
    { key: '备注', label: '备注', w: 130, area: true },
  ],
}

/** 组装工艺清单 · 页签 1「组装BOM表」= 设计《组装工艺控制.xlsx》sheet「组装工艺控制-BOM表」
 *  ⚠ 列序照设计第 13 行(物料编号 | 物料名称 | 物料规格 | 外观要求 | 用量)——
 *    与组装BOM表面板(RD_ASM_BOM)的列序**不同**,故这里独立声明、不复用它的 dataTables。
 *  ⚠ 「物料名称」是**显示文案**,数据键仍是 yj_field.label `物料名`
 *    (改 label 会同时漂移 RD_ASM_BOM/RD_SPEC_DOC 两处数据键,2026-09-18 已定不改;
 *     这里靠 yj_field.alias 在显示层改名,见 migrate-asm-proc-redesign-2026-09-20.sql §4)。 */
const RD_ASM_PROC_DT_BOM = {
  page: 0, // 2026-11-17 页序重排：BOM 表升为首个页签（原 1）
  bar: 'BOM表',
  filterKey: '表区', filterVal: '物料清单',
  // 本页有「产品基本信息」区且其中已有 工艺形态 一格 ⇒ 表头不再重复一条变体切换行
  // (实测:不写这行时同页会出现两个「工艺形态」下拉,一个在信息区、一个在表格表头上)
  noVariant: true,
  cols: [
    { key: '表区', label: '表区', hiddenCol: true, w: 90 },
    { key: '物料编号', label: '物料编号', w: 150 },
    { key: '物料名', label: '物料名称', w: 220 },
    { key: '物料规格', label: '物料规格', w: 280, area: true },
    { key: '用量', label: '用量', w: 130 },
  ],
}

/** 三个页签的「产品基本信息」区(设计两张表都有 B9:G9 这一块,格子相同)
 *  按用户口径只保留设计的四格 + 工艺形态(驱动 4 个关键控制清单变体的字段)——
 *  产品名称/产品种类/成品重量/整体规格(外径)/整体规格(长度) 已置 visible=0 退出编辑面板。
 *
 *  ⚠ 工艺形态 = **标准库字段**(2026-10-29 用户口径「组装工艺清单的所有 tap 的工艺形态改为标准库,
 *    可以自己新增删除维护」):yj_field.data_type='标准库' + dict_sql='asm.form'
 *    (迁移 tools/migrate-asm-proc-form-stdlib-20261029.sql)。
 *    渲染不需要在这里写 stdLib —— stdLibOf(key) 查的是后端 fieldSpec 下发的 stdLib,
 *    「⧉ 标准库维护」入口按元数据自动出现(见 RecordSheetPanels 的 pair 分支)。
 *    asm.form(形态候选词)与 asm.proc(关键控制清单内容)**是两个库**,不要合并。 */
const RD_ASM_PROC_INFO_SEC = (page) => ({
  page,
  bar: '产品基本信息',
  rows: [
    { pairs: [
      { label: '产品编号', key: '产品编号', type: 'text' },
      { label: '客户项目名称', key: '客户项目名称', type: 'text' },
    ]},
    { pairs: [
      { label: '产品功能类别', key: '产品功能类别', type: 'text' },
      { label: '产品整体尺寸', key: '产品整体尺寸', type: 'text' },
    ]},
    { pairs: [
      { label: '工艺形态', key: '工艺形态', type: 'select' },
    ]},
  ],
})

/** 成型工艺清单 · 页签 0「修订记录」(2026-09-20 新增,与组装工艺清单同款 —— 用户口径「和组装的一样」)
 *  该页不出报告头(设计只有一行居中大标题 + 一行表头),由 dt.pageTitle 出标题,
 *  与 RD_SPEC_DOC / RD_ASM_PROC 的修订记录页同一做法;列宽按 1040 总宽配平(三页左右缘对齐)。
 *  行落主面板行表 rd_mold_proc_detail,靠物理列 [表区]='修订记录' 分块(filterKey 模式),
 *  与「配方表」共用一张行表 —— 见 tools/migrate-mold-proc-revision.sql。
 *  ⚠ 与 RD_ASM_PROC_DT_REVISION 逐字一致是**刻意的**(断言⑦钉住两侧一致);
 *    各写一份而不是共用同一个常量:两侧各有各的面板与行表,改一侧不该悄悄改另一侧
 *    (2026-09-20 组装侧重排就是"共用配置"把列序带坏的)。 */
const RD_MOLD_PROC_DT_REVISION = {
  // 2026-10-27 页序调整后,修订记录从第 0 页挪到第 2 页(见 RD_MOLD_PROC.pages 注释)
  page: 2,
  pageTitle: '修订记录',
  filterKey: '表区', filterVal: '修订记录',
  // 本页无「产品基本信息」区(没有 工艺形态 格可改),也不靠变体切标题 ⇒ 不渲染表头变体切换行
  noVariant: true,
  design: { titleSize: 21, titleTop: 24, titleGap: 40, headerH: 44, rowH: 43, fontSize: 16 },
  autoSeqBar: true,
  blankRows: 18,
  fixedRows: true,
  // 2026-11-11 用户口径:「所有的修订记录 tap 页都要预先设置符合 A4 打印的行数，而不是要自己
  //   一个一个去加，这个是固定下来，没有数据填写就表格空着」。
  //   两个开关必须**都给**(缺一个就不成立):
  //     · blankRows: 18 —— 按表预铺 18 行空行(只在本表区为空时铺一次,不覆盖已有数据);
  //     · fixedRows: true —— 隐藏 ＋/× 与底部「新增数据记录行」(只隐藏按钮,本身不产生行)。
  //   18 行怎么来的:A4 竖向可打印高 ≈1062px(@96dpi),本页标题≈100px + 表头 44px + 页脚/纸边距≈70px
  //     ⇒ 可用于数据行 ≈848px;rowH 43 ⇒ floor(848/43)=19,取 18 留一行余量防溢出到第二页。
  cols: [
    { key: '表区', label: '表区', hiddenCol: true, w: 46 },
    { key: '序号', label: '序号', w: 50, align: 'center' },
    { key: '更改内容', label: '更改内容', w: 240, area: true },
    { key: '更改原因', label: '更改原因', w: 160 },
    { key: '更改时间', label: '更改时间', w: 110 },
    { key: '责任人', label: '责任人', w: 90 },
    { key: '备注', label: '备注', w: 130, area: true },
  ],
}

/** 「实际灌料重量计算公式」的纸面固定文案（2026-11-20 用户口径）。
 *
 *  用户原话：「实际灌料重量计算公式必须是只读固定值」—— 它是一句**固定口径**的公式说明，
 *  不是每张单要录的数据。故纸面渲染成只读文本（cell.ro），不给输入框：不可编辑、不可清空。
 *  · 已落库的历史值仍优先显示（`head[c.key] || tt(c.fixed)`，见 RecordSheetPanels），不隐藏既有数据；
 *    没值时才显示这段固定文案。
 *  · 保存链路一字未动：该键仍在 head 里原样回传（yj_field.editable=1 允许写，但纸面不给入口
 *    ⇒ 不会被改成空、也不会被覆盖）。
 *  · ⚠ 文本要与 i18n 词条 key **逐字一致**（frontend/src/i18n/locales/*.js 十个语言文件已收录并翻译），
 *    改字要连同语言文件一起改，否则其它语言界面会回落到中文。
 */
const MOLD_FILL_FORMULA = '实际灌料重量中间值=（1-理论水分%）/（1-实际水分%）*理论灌料重量中间值'

/** 成型工艺清单(页 1)的原始区块:产品基本信息 / 工序 / 检验要求。
 *  2026-09-21 按设计图(用户给的版面照片)重排,与《炭棒BOM及工艺信息表单需求设计内容》第三/四页一致:
 *   - 产品基本信息:纸面标签改 炭棒编号 / 产品名称 / 炭棒规格 / 产品管控类型 / 产品形态 / 生产车间
 *     (**只是纸面的字**:数据键仍是 产品编号/外观要求 等,改名走 yj_field.alias —— 参照链路、
 *     四文件编辑门禁、配方计算回填都按数据键走,改 label 会让历史单据丢字段);
 *   - 工序:补「配料要求」行(工序名=要求项,要求格横跨整行)+ 灌料块补「灌料要求」行;
 *     三值改并排(理论最低/中间/最高灌料重量g),其后保留一个空白行;
 *   - 检验要求:炭棒尺寸块改 4 格(炭棒外径mm/炭棒外径公差mm/炭棒内径mm/炭棒内径公差mm,原「内孔要求」
 *     新版面无 ⇒ 从配置里撤掉,字段与历史值保留在库里);压降块补第三行「压降是否测试」(√/×);
 *   - 工序五个字段(配料要求/烧结炉参数/烧结时间调速器参数/热压要求/冷却参数设置)挂标准库:
 *     文本框版式的给「⌄标准库」选择(选完还能改),下拉版式的选项即库条目 + 「⧉标准库维护」。 */
const RD_MOLD_PROC_SEC0 = [
      { page: 0, bar: '产品基本信息', rows: [
        { grid: [
          { label: '炭棒编号', span: 2 },
          { label: '产品名称', span: 2 },
          { label: '炭棒规格', span: 3 },
          { label: '产品管控类型', span: 2 },
          { label: '产品形态' },
          { label: '生产车间' },
        ]},
        { grid: [
          // 2026-12-04 用户口径：「给烧结工艺清单的两个单据加上可以自己写炭棒编码进行信息填写」——
          //   产品信息表有时录得慢，先把单填起来；refTypable ⇒ 这一格是「可手填 + 仍可点放大镜参照」，
          //   与产品信息表的绑定改在提交审批时校验（没有该产品只许存草稿，见 ButtonService）。
          { key: '产品编号', span: 2, refTypable: true },
          { key: '产品名称', span: 2 },
          // 「炭棒规格」三窄格 = 外径 / 内径 / 长度。**纸上只有数字**:不带 `外：/内：/长：` 前缀,
          // 也不带提示词(2026-11-06 用户口径「这些表格内背景词去掉」)—— 与数据口径对齐
          // (head 里本来就存裸数字,见 core/panel/carbonSpec.js 头注),导入时直接落数字即可。
          { key: '炭棒规格1' },
          { key: '炭棒规格2' },
          { key: '炭棒规格3' },
          { key: '产品管控类型', type: 'select', span: 2 },
          { key: '外观要求', type: 'select' },
          { key: '生产车间', type: 'select' },
        ]},
      ]},
      { page: 0, bar: '工序', rows: [
        { grid: [
          { label: '工序', cap: true },
          { label: '工序管控要求', cap: true, span: 10 },
        ]},
        // 配料要求:工序名即要求项,要求内容横跨整行(文本框 + ⌄标准库预设模板)
        { grid: [
          { label: '配料要求' },
          { key: '配料要求', span: 10, area: true },
        ]},
        // 灌料:标签行 + 值行 两行式(设计图:三个标签连在一行,数值填在**下方那一行**)
        { grid: [
          { label: '灌料', rowspan: 5 },
          { label: '理论最低灌料重量g', span: 3 },
          { label: '理论灌料中间值g', span: 3 },
          { label: '理论最高灌料重量g', span: 4 },
        ]},
        { grid: [
          { key: '理论最低灌料重量g', span: 3 },
          { key: '理论灌料中间值g', span: 3 },
          { key: '理论最高灌料重量g', span: 4 },
        ]},
        { grid: [
          { label: '理论水分', span: 2 },
          { key: '理论水分', span: 8 },
        ]},
        { grid: [
          { label: '实际灌料重量计算公式', span: 2 },
          // 2026-11-20 用户口径：「实际灌料重量计算公式必须是只读固定值」。
          // 旧写法是 ph(灰字占位) + 可输入的 el-input —— 界面上看是一条可点的下划线格、还能被清空。
          //   现在 ro:true ⇒ row.grid 渲染分支被 `editable && c.key && !c.ro` 拦下，
          //   走只读文本；没值时显示 fixed 里的公式原文（有历史值仍显示历史值）。
          //   数据键、落库列、保存链路都不动（只改纸面控件形态）。
          { key: '实际灌料重量计算公式', span: 8, ro: true, fixed: MOLD_FILL_FORMULA },
        ]},
        { grid: [
          { label: '灌料要求', span: 2 },
          { key: '灌料要求', span: 8, area: true, ph: '用户输入' },
        ]},
        { grid: [
          { label: '烧结' },
          { label: '烧结炉参数', span: 2 },
          { key: '烧结炉参数', type: 'select', span: 3 },
          { label: '烧结时间/调速器参数', span: 2 },
          { key: '烧结时间调速器参数', type: 'select', span: 3 },
        ]},
        { grid: [
          { label: '热压' },
          { label: '热压要求', span: 2 },
          { key: '热压要求', span: 8, area: true },
        ]},
        { grid: [
          { label: '冷却' },
          { label: '冷却参数设置', span: 2 },
          { key: '冷却参数设置', type: 'select', span: 8 },
        ]},
        { grid: [
          { label: '脱模', rowspan: 4 },
          { label: '长度要求', cap: true, span: 6 },
          { label: '重量要求', cap: true, span: 4 },
        ]},
        { grid: [
          { label: '最短长度mm', span: 2 },
          { key: '最短长度mm', span: 4 },
          { label: '最低重量g', span: 2 },
          { key: '最低重量g', span: 2 },
        ]},
        { grid: [
          { label: '中间值mm', span: 2 },
          { key: '中间值mm', span: 4 },
          { label: '中间值g', span: 2 },
          { key: '中间值g', span: 2 },
        ]},
        { grid: [
          { label: '最长长度mm', span: 2 },
          { key: '最长长度mm', span: 4 },
          { label: '最高重量g', span: 2 },
          { key: '最高重量g', span: 2 },
        ]},
      ]},
      { page: 0, bar: '检验要求', rows: [
        // 炭棒尺寸:标签行 4 格 + 值行 4 格,标签与值同列对齐(新版面无「内孔要求」)
        // ⚠ 四个块名格(炭棒尺寸/跌落强度/抗压强度/压降)在 yj_field 里是**显示标签**
        //   (editable=0 / hidden=1,见 tools/migrate-mold-proc-labels.sql 头注「只做显示(不存数据)」)。
        //   规格书带出的检验要求写在**右边那几格真实数据格**上(跌落要求 / 强度要求kgf / 压降标准kpa、
        //   以及尺寸那四格),不写块名格 —— 用户 2026-10-15 实测口径,见本块末尾 autoFillSpec。
        { grid: [
          // moldPick 从**数据格**挪到**标签格**(2026-11-11 用户口径:「工艺单-烧结的炭棒选型号选项
          //   挪开位置，可以放到炭棒尺寸下面（打印时不要显示）」):
          //   改前挂在外径mm 那一格 ⇒ 下拉占着「炭棒外径mm」的填写位,外径值没地方显眼地填;
          //   改后挂在「炭棒尺寸」这个 rowspan=2 的标签格内、标签文字**下方**,
          //   四个数据格恢复普通输入格。选型号 → 仍一次填四格(applyMoldModel 未改)。
          //   ⚠ 下拉带 no-print:盖纸打印时不留「选型号」控件。
          { label: '炭棒尺寸', rowspan: 2, moldPick: true },
          { label: '炭棒外径mm', span: 2 },
          { label: '炭棒外径公差mm', span: 3 },
          { label: '炭棒内径mm', span: 2 },
          { label: '炭棒内径公差mm', span: 3 },
        ]},
        { grid: [
          { key: '外径mm', span: 2 },
          { key: '外径公差', span: 3 },
          { key: '内径mm', span: 2 },
          { key: '内径公差', span: 3 },
        ]},
        // 2026-11-17 Excel #6「密度管控-管控要求下面的内容显示不完全」（截图中红箭头指向该格，
        //   显示成 `*密度下限外0…` 被截断）。
        //   根因：本行 span 只用了 11 列，**后 2 列（85+128=213px）空着没用**，
        //   而「管控要求」只有 span2≈173px —— 装不进一个标准库下拉的完整文本。
        //   改 span 2→4（≈355px），整行 1+4+4+4=13 列正好铺满，下限/上限各 4 列不变。
        { grid: [
          { label: '密度管控', rowspan: 2 },
          { label: '管控要求', span: 4 },
          { label: '实际密度管控下限', span: 4 },
          { label: '实际密度管控上限', span: 4 },
        ]},
        { grid: [
          // 「管控要求」挂标准库(2026-11-11 用户口径:「把烧结工艺清单面板的密度管控的管控要求
          //   字段加入标准库,可以自行维护更新」):
          //   type:'select' + yj_field.data_type='标准库'/dict_sql='mold.density'
          //   (tools/migrate-mold-density-stdlib-20261111.sql)⇒ RecordSheetPanels 的 select 分支
          //   渲染 el-select(filterable + allow-create = 可选预设也可手填)并旁挂「⧉ 标准库维护」
          //   (新增/编辑/停用走 StdLibManager,不用找开发)。
          //   ⚠ 旁边两格「实际密度管控下限/上限」**故意不动**:用户口径「两个区域不变动」,
          //     它们仍是手填的密度值,计算只吃这两格(core/mold/recipeSheet.js paramsFromHead)。
          // span 与上方标签格「管控要求」一致（2→4，2026-11-17 Excel #6）：
          //   标签 2 列而值 4 列会错位；两边同宽才不会出现"标签在左、输入框跑到别处"。
          { key: '密度管控要求', span: 4, ph: '密度范围：~', type: 'select' },
          { key: '实际密度管控下限', span: 4 },
          { key: '实际密度管控上限', span: 4 },
        ]},
        { grid: [
          { label: '跌落强度', rowspan: 2 },
          { label: '高度cm', span: 2 },
          { label: '跌落次数', span: 4 },
          { label: '要求', span: 4 },
        ]},
        { grid: [
          { key: '跌落高度cm', span: 2 },
          { key: '跌落次数', span: 4 },
          { key: '跌落要求', span: 4 },
        ]},
        { grid: [
          { label: '抗压强度', rowspan: 2 },
          { label: '测试间距mm', span: 2 },
          { label: '压头下降速度mm/min', span: 4 },
          { label: '强度要求kgf', span: 4 },
        ]},
        { grid: [
          { key: '测试间距mm', span: 2 },
          { key: '压头下降速度', span: 4 },
          { key: '强度要求kgf', span: 4 },
        ]},
        // 压降:块名跨 3 行 —— 第三行是设计图上的「是否测试丨 √ × 丨」(口径:压降是否抽检)
        { grid: [
          { label: '压降', rowspan: 3 },
          { label: '测试管路', span: 2 },
          { label: '测试流速L/min', span: 4 },
          { label: '压降标准kpa', span: 4 },
        ]},
        { grid: [
          { key: '压降测试管路', span: 2 },
          { key: '压降测试流速', span: 4 },
          { key: '压降标准kpa', span: 4 },
        ]},
        { grid: [
          { key: '压降是否测试', type: 'select', span: 10, ph: '是否测试丨 √ × 丨' },
        ]},
      ]},
    ]

// ⚠ 2026-09-20 起本常量归属**页 3(索引 2)**:修订记录页插到最前,原「成型工艺清单/成型配方」两页顺延。
//   除这 6 处 page 号外,常量内容一字未动(它既是页 2 的渲染来源,也是天然的回滚参考)。
const RD_MOLD_FORMULA = {
    staticTitle: '炭棒配方管控清单',
    info: [
      { page: 1, label: '表单管理人', key: '表单管理人', type: 'text' },
      { page: 1, label: '密级', key: '密级', type: 'select' },
      { page: 1, label: '使用范围', key: '使用范围', type: 'select' },
      { page: 1, label: '版本号', key: '版本号', type: 'text' },
    ],
    // ── 列宽重分配（2026-12-02 G8，用户口径「炭棒配方管控清单的打印需要调整」）──
    // 红字「太大了」追问确认后：「因为生产车间的太宽了，导致前面的字段的内容分到的空间太少，
    //   出现炭棒编号折叠换行，规格参数被遮盖」⇒ 从 生产车间(span3) 匀出 94px 给 产品编号 / 炭棒规格。
    // 依据（格内可用宽 = 列宽 − 2×边框 − 2×8px 内边距 = 列宽 − 18；正文 14px / 表头 12.5px 实测）：
    //   · 产品编号 span2 = 156(88+68) ⇒ 内容 138px：`YJ-YKRS-001`≈87~93px、15 字符
    //     `YJ-YKRS-001-01`≈108~116px ⇒ 单行（原来 121px/内容 103px，编号一长就折行）；
    //   · 产品名称 span2 = 132(66+66)：这条格是多行域，本来就该换行，与参照页同量级；
    //   · 炭棒规格 3×60 ⇒ 每格内容 42px：三格是裸数字(外径/内径/出货长度)，`180.5`≈36~39px ⇒ 单行
    //     （原来 3×39/内容 21px，连 `45` 都放不下 —— 就是「规格参数被遮盖」）；
    //   · 产品管控类型 span1 = 104 ⇒ 内容 86px：标签「产品管控类型」14px ≈78px ⇒ 单行；
    //   · 外观要求 span2 = 112 ⇒ 内容 94px：4 字下拉值 56px + 箭头 ≈20px ⇒ 单行；
    //   · 生产车间 span3 = 96(3×32) ⇒ 内容 78px：4 字车间名 56px + 箭头 20px = 76px ⇒ 单行
    //     （原来 190px，正是本次要收窄的元凶；96 与已验收的参照页 93px 同量级）；
    //   · 合计仍 = 780（纸宽一分不动，报告头/配方表/配料要求右缘对齐靠它，见 wideSheetNarrow.test）；
    //     报告头三段跨度仍 7/2/4 = 13 列（468/160/152）。
    // ⚠ 页 1 真正生效的是下面 RD_MOLD_PROC.pages[1].grid（effGrid = 页 > 变体 > 面板），
    //   改这里必须同步改那一行 —— carbonFormulaLayout.test.js ① 钉着两处逐列一致。
    grid: [88, 68, 66, 66, 60, 60, 60, 104, 56, 56, 32, 32, 32],
    // 横向对齐:报告头三段跨度合计 = 网格列数(13),右缘与 产品基本信息/配方表/配料要求 平齐
    head: { title: 7, infoLabel: 2, infoValue: 4 },
    sections: [
      { page: 1, bar: '产品基本信息', rows: [
        { grid: [
          { label: '产品编号', span: 2 },
          { label: '产品名称', span: 2 },
          { label: '炭棒规格', span: 3 },
          { label: '产品管控类型' },
          { label: '外观要求', span: 2 },
          { label: '生产车间', span: 3 },
        ]},
        { grid: [
          { key: '产品编号', span: 2 },
          { key: '产品名称', span: 2 },
          { key: '炭棒规格1' },
          { key: '炭棒规格2' },
          { key: '炭棒规格3' },
          { key: '产品管控类型', type: 'select' },
          { key: '外观要求', type: 'select', span: 2 },
          { key: '生产车间', type: 'select', span: 3 },
        ]},
      ]},
    ],
    dataTables: [
      // recipeCalc:表头上出「配方计算」按钮 —— 配方表的物料行**在弹窗里录**(2026-10-15 用户口径:
      // 「配方表的数据是在配方计算器里面填写数据然后填入单据的,而不是带入的规格书的」),
      // 算完点「填入单据」写回页 1 十一格 + 本表区**整表替换**为弹窗那份行;
      // 口径见 CONTEXT.md「配方计算器」/ docs/adr/0004 —— 弹窗输入不落库,只有回填值随单据保存
      // blankRows:10 —— 2026-10-27 用户口径(#8)「炭棒配方管控清单页面:配方表默认填充 10 行表格」,
      //   用户另确认「没有的留空就行」⇒ 只铺空的 10 行(只带 表区 + 序号),不编造物料/比例。
      //   ⚠ 按**表**铺(不是面板级 seedRows):同面板的修订记录表共用一张行表,seedRows 会连它一起铺。
      // designTotal:'设计添加量' —— 这一列是**混单位**的(粉料/胶粉 = %，功能料-颗粒 = g/支),
      //   合计不能当一列普通数字相加(用户 2026-11-11 口径「设计添加量的和只需要计算 % 的就行,
      //   这个最终的数值一定是 100%」)⇒ 交给 core/mold/recipeExport.designTotalText 只加 % 行。
      //   其余列仍走 sumTotals 那套「位数跟明细走」。
      // 2026-11-17 用户口径（Excel #9 打印截图，红字标注）：
      //  · 「行距太大」—— 该表没给 rowH，行高被内容撑开（截图里一行 ≈ 100px+）。
      //    给 rowH 43（与同面板其它页一致），行距立回纸面正常值；
      //  · 「列宽太窄」—— 设计添加量按 grid 只分到 41px，而 `5.70%` 需要 ~52px，
      //    于是数字被压成竖排（5/7/0/% 四行）。靠 span 调不动（grid 是固定 13 列），
      //    改由 dataTable 的 cols 显式给 w（覆盖 span 兜底宽度），并让「物料名称」让出 17px 平账。
      { page: 1, bar: '配方表', autoSeqBar: true, totalCols: true, designTotal: '设计添加量', recipeCalc: true, blankRows: 10, rowH: 43, filterKey: '表区', filterVal: '配方表', cols: [
          { key: '序号', label: 'No.', w: 72 },
          // 物料种类:普通文本格(2026-10-16 用户口径)。原来这里是 type:'select' 的下拉 —— 页 2 这格
          // 没有"筛选候选"的职责(候选筛选在配方计算弹窗里),而"防写出引擎认不出的词"改由手填物料编号
          // 带出档案类别来承担(见 invCarry.pickInvKind;引擎认不出的类别一律不补)。
          // ⚠ 本表一旦有列带 w，wideSheetNarrow.test 就要求**所有可见列 w 之和 = 780**
          //   （colgroup 不能比章节宽/窄）。故这里逐列给足，替掉原来的 span 兜底。
          { key: '物料种类', label: '物料种类', span: 2, w: 118 },
          // 物料编号:商品档案**远程模糊筛选下拉**(2026-10-16 用户口径:「输入 Y 或者 003 时
          // 模糊搜索到含这些数字字母的」,例 YJ-LL-003)。type='inv-code' 由 RecordSheetPanels 渲染成
          // el-select(remote + filterable + allow-create):打字才联网、候选封顶 50、档案里没有的编码照旧能手打;
          // 选中后仍走 onDetailTextCommit 把 物料名称/物料种类 一并带出。口径见 core/panel/invCarry.js。
          { key: '物料编号', label: '物料编号', span: 4, w: 172, type: 'inv-code' },
          { key: '物料名称', label: '物料名称', span: 3, w: 145 },
          // 2026-11-17：三列都显式给宽（原来只靠 span 分 grid 余量，设计添加量只剩 41px）
          // 2026-12-02（G8 红字②「%和g/支不要换行」）再调一版：这两列的值格必须单行 ⇒ nowrap:true
          //   （RecordSheetPanels 渲染成 .rsp-nowrap：只读/打印都钉 white-space:nowrap，
          //    打印规则里再反向盖掉 `.rsp-sheet .rs-td { white-space: normal !important }`）；
          //   宽度：实际添加比例 91→87（内容 69px，`100.00%`≈58~60px）、
          //         单支物料含量 66→70（内容 52px，`145.55`≈44~48px；且表头第二行
          //         「物料含量g」12.5px≈60px + 8px 内边距 = 68px，66px 时那个 g 会单独掉行）；
          //   一增一减共 4px，配方表可见列合计仍 780。
          // 2026-12-02 复测修正：编辑态是 autosize textarea，内容宽 = 列宽 − 2×8px 内边距 − 2×边框
          //   ≈ 列宽 − 17（不是 span 的 −18）。87px 时内容只有 65px、再扣 padding 只剩 49px，
          //   `100.00%`(≈58px) 与 `145.55`(≈48px) 照样折行 ⇒ 三列一起给足：
          //   比例 87→100、单支 70→78、设计添加量 70→95；差额从 序号/物料种类/物料编号/物料名称 匀出
          //   (81→72 / 127→118 / 181→172 / 164→145)，可见列合计仍 780。
          //   设计添加量给 95：textarea 内容宽 = 95−17−16 = 62px ≥ `100.00%`(≈58px)。
          { key: '实际添加比例', label: '实际添加\n比例%', w: 100, nowrap: true },
          { key: '单支物料含量', label: '单支\n物料含量g', w: 78, nowrap: true },
          // 70px：容得下最长值 `100.00%`（7 字符 ≈49px）+ 内边距 + 居中余量。
          // 2026-11-17 Excel #8 截图里这一列只有 41px ⇒ `5.70%` 被压成 5/7./0/0/% 五竖行。
          { key: '设计添加量', label: '设计添加\n量', w: 95, nowrap: true },
        ]},
    ],
    tailSections: [
      { page: 1, bar: '配料要求', rows: [
        { label: '配料要求', key: '配料要求', type: 'area' },
      ]},
    ],
  }

/**
 * ═══ 研发管理 · 自制料（2026-11-19 用户口径，《新建 XLS 工作表.xls》）═══
 *   制程记录录入：材料名（手填）/ 主批次（手填）/ 子批次（自动 主批次-1…-N，最少 1 行最多 10 行）
 *   / 流程卡·配料表（附件格，图片或文件、可点开查看）/ 异常情况描述 / 录入人（默认练庆文）。
 *   无审批、可修改；所有有录入权的人都能改任意一条。
 *   ⚠ 「子批次」不让人手填：加载/增删行时按行序重排成 `主批次-序号`（见 RecordSheetPanels 的
 *     subBatch 逻辑），避免手改出错、也保证重号不存在。
 */
export const recordSheetConfigs = {

  // ── 研发管理·自制料：制程记录录入 ──────────────────────────────────────
  RD_SELFMADE: {
    headMode: 'report',
    staticTitle: '银嘉自制功能材料制程记录',
    grid: [130, 260, 130, 260],
    head: { title: 2, infoLabel: 1, infoValue: 1, docnoPrefix: '单据编号' },
    info: [
      { label: '录入人', key: '录入人', type: 'text' },
      { label: '单据日期', key: '单据日期', type: 'text' },
    ],
    sections: [
      { bar: '材料与批次', rows: [
        { pairs: [
          { label: '材料名', key: '材料名', type: 'text', ph: '手填，如 BK1-D/10' },
          { label: '主批次', key: '主批次', type: 'text', ph: '手填，如 261025' },
        ]},
      ]},
    ],
    dataTables: [
      {
        bar: '子批次明细',
        // 子批次自动编号：加载/增删行时按行序重排为「主批次-N」，最少 1 行、最多 10 行
        subBatch: { key: '子批次', from: '主批次', max: 10, min: 1 },
        autoSeqBar: true,
        blankRows: 1,
        cols: [
          { key: '序号', label: '序号', hiddenCol: true, w: 60 },
          { key: '子批次', label: '子批次', w: 170, ro: true },
          { key: '流程卡', label: '流程卡', w: 190, type: 'file' },
          { key: '配料表', label: '配料表', w: 190, type: 'file' },
          { key: '异常情况描述', label: '异常情况描述', w: 240, area: true },
        ],
      },
    ],
  },
  RD_ALKALINE: {
    /** 文档编号这格走「左右双源」选择(2026-10-29):左=立项申请项目编号,右=测试申请单单据编号。
     *  声明的是**哪个字段**用双源弹窗,不是面板码写死 —— 别的记录表要挂测试申请单,加这一行即可。 */
    dualDocNo: '文档编号',
    titlePlaceholder: '伊可普碱性寿命测试',
    grid: [115, 80, 93, 98, 84, 90, 90, 90, 90, 70, 70, 85, 128],
    // 设计「碱性」第 2 行:B2:M2 公司名(12 列)+ N2 编号(1 列,裸值 " YJ-PD-01")
    head: { title: 11, infoLabel: 1, infoValue: 1, noSpan: 1, docnoPrefix: false },
    sections: [
      { bar: '1.基本信息', rows: [
        { label: '测试目的/背景', key: '测试目的/背景', type: 'area' },
        { label: '测试时间', key: '测试时间', type: 'text' },
        { label: '炭棒尺寸', key: '炭棒尺寸', type: 'text' },
        { label: '本次实验目的', key: '本次实验目的', type: 'area' },
      ]},
      { bar: '2.测试条件', rows: [
        { label: '测试仪器', key: '测试仪器', type: 'text' },
        { label: '测试装置及工位', key: '测试装置及工位', type: 'area' },
        { label: '测试方式', key: '测试方式', type: 'area' },
      ], waterStrip: true },
    ],
    waterColspans: [2, 1, 3, 2, 2, 2],
    dataTables: [
      { bar: '3.测试数据', subHeads: [
          { label: '浸泡24H口感测试(浸泡水量15.8ml）', span: 9 },
          { label: '离子分析（mg/L)', span: 4 },
        ], cols: [
          { key: '测试时间', label: '测试时间' },
          { key: '测试流速（L/min）', label: '测试流速\n（L/min）' },
          { key: '杯数(接水量100ml)', label: '杯数(接水量100ml)' },
          { key: '水温（℃）', label: '水温℃' },
          { key: 'RO水PH', label: 'RO水PH' },
          { key: 'RO水TDS', label: 'RO水TDS' },
          { key: '滤芯出水PH', label: '滤芯出水PH' },
          { key: '滤芯出水TDS', label: '滤芯出水TDS' },
          { key: 'PH提升值', label: 'PH提升值' },
          { key: '钠', label: '钠' },
          { key: '镁', label: '镁' },
          { key: '钾', label: '钾' },
          { key: '钙', label: '钙' },
        ]},
    ],
  },

  RD_MINERAL: {
    /** 文档编号这格走「左右双源」选择(2026-10-29):左=立项申请项目编号,右=测试申请单单据编号。
     *  声明的是**哪个字段**用双源弹窗,不是面板码写死 —— 别的记录表要挂测试申请单,加这一行即可。 */
    dualDocNo: '文档编号',
    titlePlaceholder: '伊可普 RO后置矿化滤芯 纯水寿命测试',
    grid: [170, 170, 170, 170, 170],
    // 设计「矿化」第 2 行:B2:E2 公司名(4 列)+ F2 编号(1 列,裸值 "YJ-PD-01")
    head: { title: 3, infoLabel: 1, infoValue: 1, noSpan: 1, docnoPrefix: false },
    sections: [
      { bar: '1.基本信息', rows: [
        { label: '测试目的/背景', key: '测试目的/背景', type: 'area' },
        { label: '产品规格', key: '产品规格', type: 'text' },
        { label: '本次试验目的', key: '本次试验目的', type: 'area' },
      ]},
      { bar: '2.测试条件', rows: [
        { label: '测试仪器', key: '测试仪器', type: 'text' },
        { label: '测试装置', key: '测试装置', type: 'area' },
        { label: '测试标准', key: '测试标准', type: 'text' },
        { label: '测试方法', key: '测试方法', type: 'area' },
      ]},
    ],
    // 矿化:4 个指标块共用一个明细表(指标字段区分),每块右侧复刻 Excel 散点图
    dataTables: [
      { bar: '3.数据记录表', metric: '锶 mg/L', cols: [
          { key: '指标', label: '锶 mg/L', hiddenCol: true },
          { key: '测试日期', label: '测试日期' },
          { key: '累计流量L', label: '累计流量L' },
          { key: 'RO出水', label: 'RO出水', group: '锶 mg/L' },
          { key: '浸泡30min', label: '浸泡30min', group: '锶 mg/L' },
          { key: '浸泡30min煮沸晾凉', label: '浸泡30min煮沸晾凉', group: '锶 mg/L' },
        ], charts: true },
      { bar: '', metric: '偏硅酸 mg/L', cols: [
          { key: '指标', label: '偏硅酸 mg/L', hiddenCol: true },
          { key: '测试日期', label: '测试日期' },
          { key: '累计流量L', label: '累计流量L' },
          { key: 'RO出水', label: 'RO出水', group: '偏硅酸 mg/L' },
          { key: '浸泡30min', label: '浸泡30min', group: '偏硅酸 mg/L' },
          { key: '浸泡30min煮沸晾凉', label: '浸泡30min煮沸晾凉', group: '偏硅酸 mg/L' },
        ], charts: true },
      { bar: '', metric: 'PH', cols: [
          { key: '指标', label: 'PH', hiddenCol: true },
          { key: '测试日期', label: '测试日期' },
          { key: '累计流量L', label: '累计流量L' },
          { key: 'RO出水', label: 'RO出水', group: 'PH' },
          { key: '浸泡30min', label: '浸泡30min', group: 'PH' },
          { key: '浸泡30min煮沸晾凉', label: '浸泡30min煮沸晾凉', group: 'PH' },
        ], charts: true },
      { bar: '', metric: 'TDS', cols: [
          { key: '指标', label: 'TDS', hiddenCol: true },
          { key: '测试日期', label: '测试日期' },
          { key: '累计流量L', label: '累计流量L' },
          { key: 'RO出水', label: 'RO出水', group: 'TDS' },
          { key: '浸泡30min', label: '浸泡30min', group: 'TDS' },
          { key: '浸泡30min煮沸晾凉', label: '浸泡30min煮沸晾凉', group: 'TDS' },
        ], charts: true },
    ],
  },

  RD_ANTIBACT: {
    /** 文档编号这格走「左右双源」选择(2026-10-29):左=立项申请项目编号,右=测试申请单单据编号。
     *  声明的是**哪个字段**用双源弹窗,不是面板码写死 —— 别的记录表要挂测试申请单,加这一行即可。 */
    dualDocNo: '文档编号',
    titlePlaceholder: '集芈（康立根抑菌项目）',
    grid: [117, 117, 117, 117, 117, 117, 93, 102],
    head: { title: 6, infoLabel: 1, infoValue: 1 },
    sections: [
      { bar: '1.基本信息', rows: [
        { label: '测试目的/背景', key: '测试目的/背景', type: 'area' },
        { label: '测试标准', key: '测试标准', type: 'text' },
        { label: '测试时间', key: '测试时间', type: 'text' },
        { label: '本次实验目的', key: '本次实验目的', type: 'area' },
      ]},
      { bar: '2.测试条件', rows: [
        { label: '试验用水', key: '试验用水', type: 'text' },
        { label: '测试装置/设备', key: '测试装置/设备', type: 'text' },
        { label: '冲水方式', key: '冲水方式', type: 'text' },
        { label: '测试方法', key: '测试方法', type: 'area' },
      ]},
    ],
    dataTables: [
      { bar: '3.数据记录表', cols: [
          { key: '测试日期', label: '测试日期' },
          { key: '样品信息', label: '样品信息', span: 3, area: true },
          { key: '累计流量（L）', label: '累计流量\n（L）' },
          { key: '原液浓度（cfu/ml）', label: '原液浓度\n（cfu/ml）' },
          { key: '活性氧化铝（cfu/ml）', label: '活性氧化铝\n（cfu/ml）' },
          { key: '去除率（%）', label: '去除率\n（%）' },
        ]},
    ],
    conclusion: { bar: '4.测试结论', key: '数据结论' },
  },

  RD_SCALE: {
    /** 文档编号这格走「左右双源」选择(2026-10-29):左=立项申请项目编号,右=测试申请单单据编号。
     *  声明的是**哪个字段**用双源弹窗,不是面板码写死 —— 别的记录表要挂测试申请单,加这一行即可。 */
    dualDocNo: '文档编号',
    titlePlaceholder: '阻垢炭棒阻垢率测试',
    // 2026-11-11 用户口径:「这个太宽了，根本不协调，那些都是数据，可以适当缩短一些的」——
    //   原设计 11 列 × 125 = 1375px，比同族数据记录表（碱性 1184 / 浸泡 1161 / 功能性滤效 1180）
    //   明显宽一截。总宽收到 1176（与同族一致），但**不是均分**：
    //   前 5 列是日期/流量/水温/硬度这类短值，给 80~110 够用；
    //   后 6 列的标签是「1.2mm-12g(1.1:1)」这种长串，给 116 才不会折行（均分 107 实测会断行）。
    grid: [90, 95, 80, 105, 110, 116, 116, 116, 116, 116, 116],
    // 设计「阻垢性能」第 1 行是**一格含两段文字**:A1:J1 = 公司名 + 靠右的编号
    // "惠州市银嘉环保科技有限公司……YJ-PD-01",第 11 列 K1 空 ⇒ noSpan:0(同格)+ 右侧留 1 空列
    head: { title: 6, infoLabel: 1, infoValue: 4, noSpan: 0, noGapSpan: 1, docnoPrefix: false },
    sections: [
      { bar: '1.基本信息', rows: [
        { label: '测试目的/背景', key: '测试目的/背景', type: 'area' },
        { label: '炭棒尺寸', key: '炭棒尺寸', type: 'text' },
        { label: '特殊配方', cells: [
          { key: '特殊配方1', ph: '1#HPφ0.8mm-8g(1:2)', span: 3 },
          { key: '特殊配方2', ph: '2#HPφ0.8mm-8g(1.1:1)', span: 3 },
          { key: '特殊配方3', ph: '3#HPφ1.2mm-12g(1.1:1)', span: 4 },
        ]},
        { label: '本次实验目的', key: '本次实验目的', type: 'area' },
      ]},
      { bar: '2.测试条件', rows: [
        { label: '加标水配置', key: '加标水配置', type: 'area' },
        { label: '测试方法', key: '测试方法', type: 'area' },
      ]},
    ],
    dataTables: [
      { bar: '3.数据记录表', cols: [
          { key: '测试日期', label: '测试日期' },
          { key: '累计流量（L）', label: '累计流量（L）' },
          { key: '水温（℃）', label: '水温（℃）' },
          { key: '加标水硬度H0', label: '加标水硬度\nH0' },
          { key: '加标水烧开后硬度H1', label: '加标水烧开后硬度 H1' },
          { key: '出水硬度（0.8mm-8g(1:2)）', label: '0.8mm-8g(1:2)', group: '过滤后出水烧开后硬度H2' },
          { key: '出水硬度（0.8mm-8g(1.1:1)）', label: '0.8mm-8g(1.1:1)', group: '过滤后出水烧开后硬度H2' },
          { key: '出水硬度（1.2mm-12g(1.1:1)）', label: '1.2mm-12g(1.1:1)', group: '过滤后出水烧开后硬度H2' },
          { key: '阻垢率（0.8mm-8g(1:2)）', label: '0.8mm-8g(1:2)', group: '阻垢率（%）' },
          { key: '阻垢率（0.8mm-8g(1.1:1)）', label: '0.8mm-8g(1.1:1)', group: '阻垢率（%）' },
          { key: '阻垢率（1.2mm-12g(1.1:1)）', label: '1.2mm-12g(1.1:1)', group: '阻垢率（%）' },
        ]},
    ],
  },

  RD_RO_PROTECT: {
    /** 文档编号这格走「左右双源」选择(2026-10-29):左=立项申请项目编号,右=测试申请单单据编号。
     *  声明的是**哪个字段**用双源弹窗,不是面板码写死 —— 别的记录表要挂测试申请单,加这一行即可。 */
    dualDocNo: '文档编号',
    titlePlaceholder: '桌面机RO保护测试',
    grid: [158, 78, 106, 78, 78, 78, 78, 78, 78, 78],
    // 设计「RO保护」第 2 行:B2:I2 公司名(8 列)/ J2 空 / K2 编号(1 列,裸值 "YJ-PD-01")
    head: { title: 6, infoLabel: 2, infoValue: 2, noSpan: 1, noGapSpan: 1, docnoPrefix: false },
    sections: [
      { bar: '1.基本信息', rows: [
        { label: '测试背景/目的', key: '测试背景/目的', type: 'area' },
        { label: '项目名称', key: '项目名称', type: 'text' },
        { label: '本次实验目的', key: '本次实验目的', type: 'area' },
      ]},
      { bar: '2.测试条件', rows: [
        { label: '试验用水', key: '试验用水', type: 'text' },
        { label: '测试装置/设备', key: '测试装置/设备', type: 'area', tall: true },
        { label: '测试方法', key: '测试方法', type: 'area' },
        { label: '冲水方式', key: '冲水方式', type: 'area' },
      ]},
      { bar: '3.测试对象信息', rows: [
        { label: '产品名/规格', key: '产品名/规格', type: 'text' },
        { label: '配方/工艺', key: '配方/工艺', type: 'area' },
      ]},
    ],
    dataTables: [
      { bar: '4.数据记录表', cols: [
          { key: '样品', label: '样品' },
          { key: '测试日期', label: '测试日期' },
          { key: '累计流量（L）', label: '累计流量\n（L）' },
          { key: '膜前压（MPa）', label: '膜前压（MPa）' },
          { key: '纯水流速(mL/min)', label: '纯水流速(mL/min)', group: '流速衰减' },
          { key: '废水流速(L/min)', label: '废水流速(L/min)', group: '流速衰减' },
          { key: '衰减率', label: '衰减率', group: '流速衰减' },
          { key: '原水（tds）', label: '原水\n（tds）', group: '脱盐率' },
          { key: '纯水（tds）', label: '纯水\n(tds)', group: '脱盐率' },
          { key: '脱盐率', label: '脱盐率', group: '脱盐率' },
        ]},
    ],
    conclusion: { bar: '5.测试结论', key: '测试结论' },
  },

  RD_SOAK: {
    /** 文档编号这格走「左右双源」选择(2026-10-29):左=立项申请项目编号,右=测试申请单单据编号。
     *  声明的是**哪个字段**用双源弹窗,不是面板码写死 —— 别的记录表要挂测试申请单,加这一行即可。 */
    dualDocNo: '文档编号',
    titlePlaceholder: '伊可普高品质冰箱炭棒项目浸泡安全测试',
    grid: [177, 164, 204, 206, 200, 209],
    // 设计「浸泡安全」第 2 行 B2:G2 把**整行并成一格**,一格含两段文字
    // (公司名 + 靠右的编号 "……YJ-D-01")⇒ noSpan:0 同格、无空列
    head: { title: 4, infoLabel: 1, infoValue: 1, noSpan: 0, docnoPrefix: false },
    sections: [
      { bar: '1.基本信息', rows: [
        { label: '测试目的/背景', key: '测试目的/背景', type: 'area' },
        { label: '测试标准', key: '测试标准', type: 'area' },
        { label: '测试时间', key: '测试时间', type: 'text' },
        { label: '本次实验目的', key: '本次实验目的', type: 'area' },
      ]},
      { bar: '2.测试条件', rows: [
        { label: '浸泡水配置', key: '浸泡水配置', type: 'area' },
        { label: '测试方法', key: '测试方法', type: 'area', tall: true },
      ], soakBlocks: true },
    ],
    soakColspans: [1, 1, 2],
    dataTables: [
      { bar: '3.数据记录表', cols: [
          { key: '序号', label: '序号' },
          { key: '项目', label: '项目' },
          { key: '卫生要求', label: '卫生要求' },
          { key: '需求2（30*10*113）增加/改变值', label: '需求2（30*10*113）\n增加/改变值' },
          { key: '需求2（35*13*107）增加/改变值', label: '需求2（35*13*107）\n增加/改变值' },
          { key: '需求4（40.5*10*114）增加/改变值', label: '需求4（40.5*10*114）\n增加/改变值' },
        ]},
    ],
    conclusion: { bar: '4.实验结论', key: '实验结论' },
    // GB/T17219 标准 17 项卫生项目(Excel 预填;新增草稿明细为空时自动带出)
    seedRows: [
      { 序号: '1', 项目: '浑浊度', 卫生要求: '增加量≤0.2NTU' },
      { 序号: '2', 项目: '臭和味', 卫生要求: '浸泡后水无异臭、异味' },
      { 序号: '3', 项目: '肉眼可见物', 卫生要求: '浸泡后水不产生任何肉眼可见的碎片杂物等' },
      { 序号: '4', 项目: 'PH', 卫生要求: '改变量≤0.5' },
      { 序号: '5', 项目: '溶解性总固体', 卫生要求: '/' },
      { 序号: '6', 项目: '耗氧量（以O2计）', 卫生要求: '增加量≤1 mg/L' },
      { 序号: '7', 项目: '砷', 卫生要求: '增加量≤0.001 mg/L' },
      { 序号: '8', 项目: '铬', 卫生要求: '增加量≤0.005 mg/L' },
      { 序号: '9', 项目: '铝', 卫生要求: '增加量≤0.02  mg/L' },
      { 序号: '10', 项目: '铅', 卫生要求: '增加量≤0.001 mg/L' },
      { 序号: '11', 项目: '汞', 卫生要求: '增加量≤0.0001  mg/L' },
      { 序号: '12', 项目: '铁', 卫生要求: '增加量≤0.06  mg/L' },
      { 序号: '13', 项目: '锰', 卫生要求: '增加量≤0.02  mg/L' },
      { 序号: '14', 项目: '铜', 卫生要求: '增加量≤0.2  mg/L' },
      { 序号: '15', 项目: '锌', 卫生要求: '增加量≤0.2  mg/L' },
      { 序号: '16', 项目: '镍', 卫生要求: '增加量≤0.002  mg/L' },
      { 序号: '17', 项目: '银', 卫生要求: '增加量≤0.005  mg/L' },
    ],
  },

  RD_DROP_PREC: {
    /** 文档编号这格走「左右双源」选择(2026-10-29):左=立项申请项目编号,右=测试申请单单据编号。
     *  声明的是**哪个字段**用双源弹窗,不是面板码写死 —— 别的记录表要挂测试申请单,加这一行即可。 */
    dualDocNo: '文档编号',
    titlePlaceholder: '伊可普冰箱滤芯（需求3）压降、一级精度测试',
    grid: [157, 280, 120, 100, 106, 106, 116, 116, 127, 116, 165],
    // 设计「压降、精度」第 2 行:B2:J2 公司名(9 列)/ K2 空 / L2 编号(1 列,裸值 " YJ-PD-01")
    head: { title: 9, infoLabel: 1, infoValue: 1, noSpan: 1, noGapSpan: 1, docnoPrefix: false },
    sections: [
      { bar: '1.基本信息', rows: [
        { label: '测试目的/背景', key: '测试目的/背景', type: 'area' },
        { label: '炭棒尺寸', key: '炭棒尺寸', type: 'text' },
        { label: '测试要求', key: '测试要求', type: 'area' },
      ]},
      { bar: '2.测试条件', rows: [
        { label: '测试装置及编号', key: '测试装置及编号', type: 'text' },
        { label: '测试方法', key: '测试方法', type: 'area', tall: true },
        { label: '测试用仪器/检出限', key: '测试用仪器/检出限', type: 'text' },
      ]},
    ],
    dataTables: [
      { bar: '3.数据记录表', cols: [
          { key: '测试时间', label: '测试时间' },
          { key: '配方', label: '配方', area: true },
          { key: '样品编号', label: '样品编号' },
          { key: '密度', label: '密度' },
          { key: '测试水温（℃）', label: '测试水温（℃）' },
          { key: '测试流速（L/min）', label: '测试流速（L/min）' },
          { key: '前压（kpa)', label: '前压（kpa)', group: '冲水10分钟后压降' },
          { key: '后压（kpa)', label: '后压（kpa)', group: '冲水10分钟后压降' },
          { key: '压差（kpa)', label: '压差（kpa)', group: '冲水10分钟后压降' },
          { key: '0.5-1μm颗粒物去除率-2min（%）', label: '0.5-1μm颗粒物去除率-2min（%）' },
          { key: '备注', label: '备注' },
        ]},
    ],
  },

  // ═══════════ 实验室使用记录表 4 面板(《3.实验室使用记录表》) ═══════════

  // 加标水配置记录表:3 种测试项目(除铅/除汞/除VOC)动态切换列集,明细为全字段并集
  RD_SPIKE_WATER: {
    headMode: 'plain',
    plainTitle: '加标水配置记录表',
    variantKey: '测试项目',
    variantOptions: [
      { value: 'NSF 53-除铅（PH8.5）', variant: '除铅' },
      { value: 'NSF 53-除汞（PH8.5）', variant: '除汞' },
      { value: 'NSF 53-除VOC', variant: '除VOC' },
    ],
    subtitle: { label: '测试项目：', key: '测试项目', type: 'select' },
    variants: {
      除铅: { cols: [
          { key: '测试日期', label: '测试日期', w: 90, rowspan: 2 },
          { key: '项目名称', label: '项目名称', w: 110, rowspan: 2 },
          { key: '测试装置', label: '测试装置', w: 100, rowspan: 2 },
          { key: '测试工位', label: '测试工位', w: 90, rowspan: 2 },
          { key: '配水量\\n（L）', label: '配水量\n（L）', w: 80, rowspan: 2 },
          { key: '配置用水', label: '配置用水', w: 90, rowspan: 2 },
          { key: '硫酸镁', label: '硫酸镁', w: 90, group: '试剂用量（g）' },
          { key: '二水氯化钙', label: '二水氯化钙', w: 100, group: '试剂用量（g）' },
          { key: '碳酸氢钠', label: '碳酸氢钠', w: 90, group: '试剂用量（g）' },
          { key: '4%次氯酸钠', label: '4%次氯酸钠', w: 110, group: '试剂用量（g）' },
          { key: '盐酸或氢氧化钠', label: '盐酸或氢氧化钠', w: 120, group: '试剂用量（g）' },
          { key: '可溶性铅', label: '可溶性铅', w: 90, group: '试剂用量（g）' },
          { key: '不可溶性铅', label: '不可溶性铅', w: 100, group: '试剂用量（g）' },
          { key: 'PH\\n8.5±0.25', label: 'PH\n8.5±0.25', w: 90, group: '加标水水质指标' },
          { key: 'TDS（mg/L）200-500mg/L', label: 'TDS\n（mg/L）', w: 90, group: '加标水水质指标' },
          { key: '水温（℃）\\n20±2.5℃', label: '水温（℃）\n20±2.5℃', w: 100, group: '加标水水质指标' },
          { key: '负责人', label: '负责人', w: 70, rowspan: 2 },
      ]},
      除汞: { cols: [
          { key: '测试日期', label: '测试日期', w: 90, rowspan: 2 },
          { key: '项目名称', label: '项目名称', w: 120, rowspan: 2 },
          { key: '测试装置', label: '测试装置', w: 110, rowspan: 2 },
          { key: '测试工位', label: '测试工位', w: 100, rowspan: 2 },
          { key: '配水量\\n（L）', label: '配水量\n（L）', w: 90, rowspan: 2 },
          { key: '配置用水', label: '配置用水', w: 110, rowspan: 2 },
          { key: '碳酸氢钠', label: '碳酸氢钠', w: 100, group: '试剂用量（g）' },
          { key: '二水氯化钙', label: '二水氯化钙', w: 110, group: '试剂用量（g）' },
          { key: '盐酸或氢氧化钠', label: '盐酸或氢氧化钠', w: 130, group: '试剂用量（g）' },
          { key: '汞标准溶液 \\n1000mg/L', label: '汞标准溶液 \n1000mg/L', w: 130, group: '试剂用量（g）' },
          { key: 'PH\\n8.5±0.25', label: 'PH\n8.5±0.25', w: 90, group: '加标水水质指标' },
          { key: 'TDS（mg/L）200-500mg/L', label: 'TDS（mg/L）\n200-500mg/L', w: 120, group: '加标水水质指标' },
          { key: '水温（℃）\\n20±2.5℃', label: '水温（℃）\n20±2.5℃', w: 100, group: '加标水水质指标' },
          { key: '浊度值（NTU）\\n＜1NTU', label: '浊度值（NTU）\n＜1NTU', w: 110, group: '加标水水质指标' },
          { key: '负责人', label: '负责人', w: 80, rowspan: 2 },
      ]},
      除VOC: { cols: [
          { key: '测试日期', label: '测试日期', w: 90, rowspan: 2 },
          { key: '项目名称', label: '项目名称', w: 120, rowspan: 2 },
          { key: '测试装置', label: '测试装置', w: 110, rowspan: 2 },
          { key: '测试工位', label: '测试工位', w: 100, rowspan: 2 },
          { key: '配水量\\n（L）', label: '配水量\n（L）', w: 90, rowspan: 2 },
          { key: '配置用水', label: '配置用水', w: 110, rowspan: 2 },
          { key: '氯化钠（g）', label: '氯化钠（g）', w: 110, group: '试剂用量' },
          { key: '三氯甲烷储备液\\n（1000mg/L）', label: '三氯甲烷储备液\n（1000mg/L）', w: 150, group: '试剂用量' },
          { key: 'PH\\n8.5±0.25', label: 'PH\n7.5±0.5', w: 90, group: '加标水水质指标' },
          { key: 'TDS（mg/L）200-500mg/L', label: 'TDS（mg/L)\n200-500mg/L', w: 120, group: '加标水水质指标' },
          { key: '水温（℃）\\n20±2.5℃', label: '水温（℃）\n20.0±2.5℃', w: 100, group: '加标水水质指标' },
          { key: '浊度值（NTU）\\n＜1NTU', label: '浊度值（NTU）\n＜1NTU', w: 110, group: '加标水水质指标' },
          { key: '负责人', label: '负责人', w: 80, rowspan: 2 },
      ]},
    },
    /**
     * 一组一行(2026-10-28 用户口径「按测试项目/设备名称/仪器名称这些下拉来切数据表填写,
     * 改为一张单据…而不是不同项目、仪器、设备都要新建一张单」):
     *   头上下拉 = 当前编辑哪一组;明细行带同一个字段标明归属;切换只改**显示哪些行**,
     *   其它组的行留在单据里,保存时整体提交(规则见 core/panel/recordGroup.js,有单测)。
     * 加标水:下拉即 variantKey(测试项目),切换同时换列集与当前组 —— 两者本就同一个字段。
     * ⚠ detailKey 用「项目归属」而不是同名表头字段,原因见 RD_EQUIP_USE.groupBy 注释。
     */
    groupBy: { headKey: '测试项目', detailKey: '项目归属' },
    dataTables: [{}],
  },

  // ═══ 测试申请单 RD_DOM_TEST —— **一张单 三个页签**(2026-09-30 按《3.实验室使用记录表\测试申请单.xlsx》复刻)═══
  //   页 0 内部委托-测试申请单      ← sheet「内部1」(受控表单编号 YJ-RIR001)
  //   页 1 销售端-测试/检测申请表   ← sheet「外部」 (受控表单编号 YJ-XS002)
  //   页 2 委托测试汇总表           ← sheet「汇总表」(只读派生台账:本面板全部单据)
  // 两张申请表共用行表 rd_dom_test_detail,靠物理列 [表区] 分块(内部申请/外部申请)——
  // 与成型工艺清单 RD_MOLD_PROC / 组装工艺清单 RD_ASM_PROC 同一套做法(见 CONTEXT「表区是物理列」)。
  // ⚠ 页 0/页 1 各自的 grid 必须写:两页列数不同(16 列 B..Q / 9 列 B..J),共用一套会把其中一页挤变形。
  // ⚠ 纸面右上角那一格是**受控表单编号**(逐页常量,见 pages[i].docNoStatic),不是单据号:
  //   单据号在后端「新增」时自动发(DT 前缀)并出现在汇总表页与左侧选单栏;文档编号字段已不登记
  //   (登记回去会让每张单都带默认值 YJ-RIR001,第二张单保存即撞 DOC_NO_PANELS 唯一性 —— 见迁移脚本注释)。
  RD_DOM_TEST: {
    headMode: 'report',
    // 申请单类型 = 内部委托 / 销售端:决定该单属于哪一类申请(汇总表页「分类」列由它派生),
    // 也是两页表格上方那一条变体切换行(设计原表没有该行,沿用改造前的呈现,用户在这里改类型)。
    variantKey: '申请单类型',
    info: [
      { label: '文件管理人', key: '文件管理人', type: 'text' },
      { label: '密级', key: '密级', type: 'select' },
      { label: '文件使用范围', key: '文件使用范围', type: 'select' },
    ],
    // 页 0 网格 = 设计 sheet「内部1」B..Q 十六列(列宽取设计!cols,日期/申请人/紧急程度按可用性微调)
    // ⚠ 2026-11-17 用户口径「这个的列宽有问题」——样品信息组三列与真实内容严重不匹配:
    //   尺寸/配方/密度 原 88/88/74px,而生产数据里 尺寸最长 9 字、配方最长 71 字、
    //   密度最长 48 字且带换行(密度0.65-0.67 / 敲5% / 190℃ 65min …)。
    //   88px 放 71 字 = 每行 4~5 个字,列表里被截成一条缝。
    //   现把宽度从**富余列**挪过来(合计仍 1707 = 设计纸宽,不撑破纸张):
    //     配方 88→200(+112)、密度 74→140(+66)、尺寸 88→90(+2);
    //     方法 240→220、背景/目的 178→150、标准 120→100、组装方式 120→100、
    //     目标 110→95、样品处理 110→95、备注 103→91、日期/期望/预计 90→80、申请人/紧急程度 80→70。
    //   钉子:recordSheetConfigs.testapply.test.js ⑯⑰。
    grid: [46, 80, 70, 150, 90, 200, 140, 220, 100, 95, 100, 95, 70, 80, 80, 91],
    // 报告头三段跨度合计 = 16:大标题 B2:L4 = 11 列 | 标签 M | 值 N..Q(文件管理人/密级/文件使用范围 3 行)
    // 第 1 行「公司名 | 编号」按设计 merges 显式切分:B1:E1 = 4 列 / 空 F..M = 8 列 / 编号 N1:Q1 = 4 列
    head: { title: 11, infoLabel: 1, infoValue: 4, noSpan: 4, noGapSpan: 8, docnoPrefix: false },
    pages: [
      {
        title: '内部委托-测试申请单',
        staticTitle: '内部委托-测试申请单',
        docNoStatic: 'YJ-RIR001',
        // 与面板级 grid 同一份(样品信息三列 2026-11-17 加宽,合计仍 1707;理由见面板级那段注释)
        grid: [46, 80, 70, 150, 90, 200, 140, 220, 100, 95, 100, 95, 70, 80, 80, 91],
        head: { title: 11, infoLabel: 1, infoValue: 4, noSpan: 4, noGapSpan: 8, docnoPrefix: false },
        showHead: true,
      },
      {
        title: '销售端-测试/检测申请表',
        staticTitle: '销售端-测试/检测申请表',
        docNoStatic: 'YJ-XS002',
        grid: [46, 116, 80, 188, 218, 311, 104, 104, 92],
        // 设计 merges:B2:E2 公司名 = 4 列 / 空 F..I = 4 列 / J2 编号 = 1 列;
        // 大标题 B3:H5 = 7 列 + 标签 I + 值 J
        // ⚠ 2026-11-02 偏离设计(用户口径「这个编号有点挤到一起了,把框拉长对齐到文件管理员前边」):
        //   设计里编号格只占 J 一列(92px),那会儿纸面印的是 6 位受控表单号 YJ-XS002;
        //   2026-10-29 起这一格改印 15 位单据号(DT-2026-10-0002)⇒ 92px 必然折成两行。
        //   现改为 noSpan 2 / noGapSpan 3:编号格盖住「标签+值」两列(I+J=196px),
        //   左边缘正好落在「文件管理员」标签列的左边缘;公司名格仍 4 列、信息区仍占满整行。
        //   钉子:recordSheetConfigs.docno.test.js「销售端页 编号格加宽…」。
        head: { title: 7, infoLabel: 1, infoValue: 1, noSpan: 2, noGapSpan: 3, docnoPrefix: false },
        showHead: true,
      },
      {
        title: '委托测试汇总表',
        showHead: false,
        grid: [80, 200, 130, 140, 110, 140],
        // 只读派生页(不落库):渲染见 RecordSheetPanels 的 ledger 块 —— 取本面板全部单据的表头摘要。
        // cols 的 keys 是**按序回退**的候选键(不同面板的单号/日期键名不一),map 是取值后的显示映射。
        // ⚠ 汇总表「表格编号」= 单据编号(设计对照文档 §2.11 已定口径:该页属面板列表视图既有能力)。
        ledger: {
          title: '委托测试汇总表',
          pageSize: 200,
          cols: [
            { label: '序号', seq: true, w: 80, align: 'center' },
            // 2026-10-29 用户口径「表格编号改为单据编号」—— 这一列本来存的就是单据编号(DT-…),
            // 列名与纸面右上角那一格统一,避免「表格编号」被读成 YJ-RIR001 那种受控表单号。
            { label: '单据编号', keys: ['单据编号', '编号', '单号'], w: 200 },
            // 发起人 = **提交审批的人**(2026-10-29 用户口径「发起人没有,应该是提交审批的人的账号名,
            //   以提交审批的为准,草稿的可以覆盖」)。后端 QueryService 已按
            //   yj_doc_status.pending_by(权威) → 表内「制单人」顺序解出**真实姓名**放进「发起人」,
            //   故这里直接读它;detailKeys 只保留给改造前的老行兜底(那时后端还没这个虚拟字段)。
            { label: '发起人', keys: ['发起人', '提交人'], detailKeys: ['申请人', '发起人'], w: 130 },
            { label: '申请日期', keys: ['单据日期', '日期'], w: 140 },
            { label: '分类', key: '申请单类型', map: { 内部委托: '内部', 销售端: '外部' }, w: 110, hint: '内部/外部' },
            { label: '状态', keys: ['单据状态'], w: 140, align: 'center', hint: '测试中/已完成/已审核' },
            // 关联的数据记录表(2026-10-29 用户口径「测试申请单的汇总也能看到有哪些数据记录表关联了
            //   测试申请单,然后点击可以弹窗显示对应的数据记录表的数据」)。
            // 取数走后端 /px/linkedRecordSheets(按记录表头的「测试申请单编号」查),本列不落库;
            // 声明 link 后该格渲染成可点按钮,点开弹窗列出关联记录表,再点单张查看其数据。
            { label: '数据记录表', link: 'recordSheets', w: 150, align: 'center', hint: '关联的记录表' },
          ],
        },
      },
    ],
    // 测试周期说明(设计 B20:Q20 整行合并格)—— 表尾须知,与仪器使用记录表同一呈现
    // ⚠ 两张表都**不写 bar**:设计原表里表格上方没有任何"区块条",直接就是两级表头
    //   (写 bar 会在纸面上多出一条设计里没有的横条)。代价是表头不再挂 ✎字段编辑 按钮 ——
    //   与同族的加标水/设备使用/仪器使用三张实验室表一致(它们也没有 bar),管理员改别名走侧栏「字段管理」。
    dataTables: [
      {
        page: 0,
        filterKey: '表区', filterVal: '内部申请',
        footerNote: '测试周期：\n1.性能寿命测试：\n*正常：实际寿命测试时间加2-3天\n例如寿命2000L，每天500L，4天完成。总周期4+3=7天\n*加急：给样品当日安排，按要求测试周期\n2.浸泡安全测试：\n*正常：3-4天\n*加急：2天\n注：加急样品需请示冯工批准后安排。',
        cols: [
          // ⚠ key 必须写 **yj_field.label**(不是表列名):这 16 列里
          //   背景/目的·方法·标准·目标·样品处理 五个 col_name 与 label 分叉
          //   (label = 测试（检测）背景/目的 / 测试（检测）方法 / …)。
          //   改造前这里写的是 col_name ⇒ 那五列取不到值、保存还被 labelsToCols 静默丢掉
          //   (旧配置挂在 variants 下,而 keys.test.js 只查 dataTables/cover/sections ⇒ 没人拦住;
          //    2026-09-30 改挂 dataTables 后由该测试守住)。
          // ⚠ 2026-10-29:原先这 16 列里只有 背景/目的 与 方法 标了 area,其余全是单行 el-input
          //   ⇒ 用户报「测试申请单的表格填写并没有自动换行,现在是会被截断」
          //   (截图:「测试（检测）标准」填 1111111111111111 被格子横向切掉)。
          //   现在:文本列一律走「自动换行 textarea」(RecordSheetPanels 的 .rs-wrap-in),
          //   只有**日期/自增号**这类真短的才 singleLine(日期列另有日期控件接管,这里只是兜底)。
          { key: '序号', label: '序号', rowspan: 2, singleLine: true },
          { key: '日期', label: '日期', rowspan: 2, singleLine: true },
          { key: '申请人', label: '申请人', rowspan: 2 },
          { key: '测试（检测）背景/目的', label: '测试（检测）背景/目的', rowspan: 2, area: true },
          { key: '尺寸', label: '尺寸', group: '测试（检测）样品信息' },
          { key: '配方', label: '配方', group: '测试（检测）样品信息' },
          { key: '密度', label: '密度', group: '测试（检测）样品信息' },
          { key: '测试（检测）方法', label: '测试（检测）方法', rowspan: 2, area: true },
          { key: '测试（检测）标准', label: '测试（检测）标准', rowspan: 2, area: true },
          { key: '测试（检测）目标', label: '测试（检测）目标', rowspan: 2, area: true },
          { key: '组装方式', label: '组装方式', rowspan: 2 },
          { key: '测完后样品样品处理', label: '测完后样品样品处理', rowspan: 2, area: true },
          { key: '紧急程度', label: '紧急程度', rowspan: 2 },
          { key: '期望完成日期', label: '期望完成日期', rowspan: 2, singleLine: true },
          { key: '预计完成日期', label: '预计完成日期', rowspan: 2, singleLine: true },
          { key: '备注', label: '备注', rowspan: 2 },
        ],
      },
      {
        page: 1,
        filterKey: '表区', filterVal: '外部申请',
        cols: [
          { key: '序号', label: '序号' },
          { key: '日期', label: '日期' },
          { key: '发起人', label: '发起人' },
          { key: '测试（检测）内容', label: '测试（检测）内容' },
          { key: '测试（检测）背景', label: '测试（检测）背景' },
          { key: '测试（检测）目标/要求', label: '测试（检测）目标/要求' },
          { key: '是否要求送样/支数', label: '是否要求送样\n/支数' },
          { key: '是否需要提供报告', label: '是否需要提供报告' },
          { key: '备注', label: '备注' },
        ],
      },
    ],
    // 设计 sheet「内部1」第 37 行起的**固定附录**(国标可测项目一览):只读,不落库、不进单据。
    // ⚠ 项目/卫生要求/测试仪器/检出限 四列**按原文渲染不翻译**(GB/T 17219 指标与仪器型名是事实内容,
    //   与 RD_SOAK 明细行同一口径:列标签走 tt(),单元值保持原文);标题与列标签走 tt()。
    tailTables: [
      {
        page: 0,
        bar: '国标浸泡安全指标可测试列表',
        cols: [
          { key: '序号', label: '序号', w: 70, align: 'center' },
          { key: '项目', label: '项目', w: 150 },
          { key: '卫生要求', label: '卫生要求', w: 330 },
          { key: '测试仪器', label: '测试仪器', w: 260 },
          { key: '检出限', label: '检出限', w: 120, align: 'center' },
        ],
        rows: [
          { 序号: '1', 项目: '浑浊度', 卫生要求: '增加量≤0.2度（NTU）', 测试仪器: 'Q2100浊度仪（哈希）', 检出限: '0.02' },
          { 序号: '2', 项目: '臭和味', 卫生要求: '浸泡后水无异臭、异味', 测试仪器: '/', 检出限: '/' },
          { 序号: '3', 项目: '肉眼可见物', 卫生要求: '浸泡后水不产生任何肉眼可见的碎片杂物等', 测试仪器: '/', 检出限: '/' },
          { 序号: '4', 项目: 'PH', 卫生要求: '改变量≤0.5', 测试仪器: 'PH计（梅特勒FE28）', 检出限: '0.1' },
          { 序号: '5', 项目: '溶解性总固体', 卫生要求: '增加量≤10mg/L', 测试仪器: 'TDS（麦隆 PTBT1)', 检出限: '0.1' },
          { 序号: '6', 项目: '耗氧量（以O2计）', 卫生要求: '增加量≤1 mg/L', 测试仪器: '滴定装置', 检出限: '0.25' },
          { 序号: '7', 项目: '砷', 卫生要求: '增加量≤0.001 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
          { 序号: '8', 项目: '铬', 卫生要求: '增加量≤0.005 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
          { 序号: '9', 项目: '铝', 卫生要求: '增加量≤0.02 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
          { 序号: '10', 项目: '铅', 卫生要求: '增加量≤0.001 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
          { 序号: '11', 项目: '汞', 卫生要求: '增加量≤0.0001 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.0001ppm' },
          { 序号: '12', 项目: '铁', 卫生要求: '增加量≤0.06 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
          { 序号: '13', 项目: '锰', 卫生要求: '增加量≤0.02 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
          { 序号: '14', 项目: '铜', 卫生要求: '增加量≤0.2 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
          { 序号: '15', 项目: '锌', 卫生要求: '增加量≤0.2 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
          { 序号: '16', 项目: '镍', 卫生要求: '增加量≤0.002 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
          { 序号: '17', 项目: '银', 卫生要求: '增加量≤0.005 mg/L', 测试仪器: '7500CsICP-MS（岛津）', 检出限: '0.001ppm' },
        ],
      },
    ],
  },

  // 设备使用登记表:7 台加标测试系统共用一版式,设备名称下拉
  RD_EQUIP_USE: {
    headMode: 'plain',
    plainTitle: '测试设备使用登记表',
    subtitle: { label: '设备名称：', key: '设备名称', type: 'select' },
    /** 一台设备一组行(2026-10-28):切换「设备名称」只换显示的行,其它设备的记录仍在这张单里。
     *  ⚠ detailKey 是**行归属字段的 label**(「设备归属」,物理列仍是 设备名称):
     *    不能与表头字段同名 —— 同名会让前端按 dataName 建的字段表被明细定义覆盖,
     *    表头那句标准库下拉因此取不到 options(实测「无数据」),见 migrate-record-group-relabel-20261028.sql。 */
    groupBy: { headKey: '设备名称', detailKey: '设备归属' },
    dataTables: [
      { cols: [
          { key: '使用日期', label: '使用日期', w: 100 },
          { key: '测试项目', label: '测试项目', w: 150 },
          { key: '测试标准', label: '测试标准', w: 130 },
          { key: '使用工位', label: '使用工位', w: 110 },
          // ⚠ key 必须写 **yj_field.label**(字符级一致),不是 col_name:
          //   该字段的 label 是 `设备状态\n（检查管路、阀门、启动是否正常）`,其中 \n 是**字面两字符**
          //   (库里就是反斜杠+n,不是换行);写成 col_name `设备状态` 会导致 row[key] 取不到值、
          //   保存时被 labelsToCols 丢掉 —— 2026-10-07 用户实测「填了异常情况,保存后变成 "/"」。
          //   label 只用于纸面表头显示(真换行),与数据键各司其职。
          { key: '设备状态\\n（检查管路、阀门、启动是否正常）', label: '设备状态\n（检查管路、阀门、启动是否正常）', w: 220 },
          { key: '使用人', label: '使用人', w: 100 },
          { key: '备注', label: '备注', w: 110 },
        ]},
    ],
  },

  // 仪器使用记录表:仪器名称/型号副标题 + 页脚须知
  RD_INSTR_USE: {
    headMode: 'plain',
    plainTitle: '实验室仪器使用记录表',
    subtitle: { label: '仪器名称/型号：', key: '仪器名称/型号', type: 'select' },   // 标准库(可维护)
    /** 一台仪器一组行(2026-10-28):切换「仪器名称/型号」只换显示的行
     *  ⚠ detailKey 用「仪器归属」而不是同名的表头字段,原因见 RD_EQUIP_USE.groupBy 注释 */
    groupBy: { headKey: '仪器名称/型号', detailKey: '仪器归属' },
    // 单页面板(2026-11-20 用户口径「不要这个页签」):2026-11-19 加过的第 2 页签「使用记录汇总」已撤除。
    //   汇总改为**独立页面** views/modules/rd/InstrSummary.vue(页面级面板 INSTR_SUMMARY,
    //   后端 /px/instrSummary/summary|export),本面板回到登记表本身:单页、无台账块。
    dataTables: [
      { cols: [
          { key: '使用日期', label: '使用日期', w: 110 },
          { key: '起止时间', label: '起止时间', w: 120 },
          // 同 RD_EQUIP_USE.设备状态:key 用 yj_field.label(库里的 `仪器状态\n√/×`、`是否内校\n√/-`,
          // \n 是字面两字符);写 col_name 会让这两格取不到值、保存时被丢掉(label 只管表头显示)。
          { key: '仪器状态\\n√/×', label: '仪器状态\n√/×', w: 90 },
          { key: '是否内校\\n√/-', label: '是否内校\n√/-', w: 90 },
          { key: '项目名称/内容', label: '项目名称/内容', w: 300 },
          { key: '用途', label: '用途', w: 120 },
          { key: '样品数量', label: '样品数量', w: 90 },
          { key: '使用人', label: '使用人', w: 100 },
          { key: '备注', label: '备注', w: 120 },
        ],
        footerNote: '请各位实验人员知悉：\n1.不进行使用登记人员，一经发现实验室负责人将不给与使用该仪器权限。\n2.态度恶劣者，实验室负责人将拒接该人员进入实验室。',
      },
    ],
  },

  // ═══════════ 产品文件 6 面板(《2.产品文件》) ═══════════

  // 成型工艺清单(炭棒工艺管控清单)+ 成型配方(炭棒配方管控清单)+ 修订记录 —— **一张单三个页签**
  //   页 0 = 修订记录(2026-09-20 新增,与组装工艺清单的修订记录页逐字一致)
  //   页 1 = 成型工艺清单(原样:纯表单,工序/检验要求按「标签行+值行」两行式)
  //   页 2 = 成型配方(原 RD_MOLD_FORMULA 的内容:产品基本信息 + 配方表 + 配料要求)
  // 页 1/页 2 两个页签共用同一套 11 列网格(A..K):配方表的 13 格在 11 列网格上分配跨度
  //(No.1 / 物料种类3[=146+64+64] / 物料编号2[=52+52+... ] 见下方配方表 cols 注释),总宽 1040 不变;
  // 页 0 只有一张自持列宽的数据表(合计 1040,与另两页左右缘对齐),不画报告头。
  RD_MOLD_PROC: {
    // 2026-11-19 用户口径：值格数据居中（与 X烧结 同一口径）
    cellAlign: 'center',
    headMode: 'report',
    staticTitle: '炭棒工艺管控清单',
    info: [
      { label: '表单管理人', key: '表单管理人', type: 'text' },
      // 2026-11-17 补（「具体问题点」行10 的遗漏项）：
      //   「炭棒工艺管控起单及组装控制清单：右上角加多一行审核人，审核完成后自动生成」。
      //   组装工艺那张当天已加，**烧结/炭棒这张漏了**（yj_field 实测无 审核人 字段）。
      //   只读格；落库列 备用3；值由 ButtonService 在审批通过时写 = 审批人姓名
      //   （见 migrate-mold-proc-auditor-20261117.sql）。
      { label: '审核人', key: '审核人', type: 'text', readonly: true },
      { label: '密级', key: '密级', type: 'select' },
      { label: '使用范围', key: '使用范围', type: 'select' },
      { label: '版本号', key: '版本号', type: 'text' },
    ],
    // 列宽再分配(2026-09-09):原 [150,130,80,120,80,80,80,120,80,60,60] 让「外观要求/生产车间」各只有 60px,
    // 下拉选值后被裁切;从富余列(产品编号 280→240、产品名称 200→170、产品管控类型 200→170、炭棒规格列 80→70)匀出,
    // 给这两列各 125px。总宽仍 1040(纸张宽度不变)。
    // 2026-09-20(用户口径):检验要求「炭棒尺寸」的 外径/内径 两块改成**各自对半平分** ——
    // 只在两个块**内部**挪列宽,块总宽 B:C=180 / D:G=310 / H:K=420 与行总宽 1040 全部不变:
    //   · 外径:B=110,C=70 ⇒ B=C=90(外径mm 90 | 外径公差 90)
    //   · 内径:D=100,E/F/G=70 ⇒ D+E=85+70=155,F+G=78+77=155(内径mm 155 | 内径公差 155)
    // 受影响的只有跨这几条内部竖线的格子,且幅度极小(产品名称 170→175、炭棒规格1/2/3 70→70/78/77);
    // B:C/D:G/H:I/J:K 这些**块宽一分未动**,其它行的格子宽度逐像素不变。
    grid: [98, 68, 68, 64, 52, 58, 58, 75, 52, 94, 93],
    // 2026-11-17 用户口径(1117问题 #1)：右上角一律印**固定文件编号**、且前缀写「文件编号」
    //   （用户原话「重新改-编号有变动 / **不要写单据编号**」）——不是单据号；
    //   对照表给的是「烧结工艺管控清单 YJ-QR-146 / 烧结配方管控清单 YJ-QR-154」
    //   ⇒ 去掉原来的 -1 后缀，并给第 2 页(配方管控清单)单独一个号(页级 docNoStatic 覆盖顶层)。
    head: { title: 7, infoLabel: 2, infoValue: 2, docnoPrefix: '文件编号', docNoKey: '单据编号' },
    docNoStatic: 'YJ-QR-146',
    // ── 页签:三页**各用各的原始版式**(合并时曾统一成 11 列并把页 2 跨列重排,已恢复原设计)──
    // showHead:true —— 页 1/页 2 原本都是**独立一张单据**(工艺管控清单 / 配方管控清单),各自有自己的报告头;
    // 并入同一张单后仍照原样各渲染各的报告头。页 0(修订记录)不出报告头:设计与组装那页一样,
    // 只有一行居中大标题 + 一行表头(靠 dt.pageTitle 出标题,靠 showHead:false 关掉报告头)。
    // ⚠ 2026-10-27 用户口径(1027系统使用-产品工艺文件问题点待改善 #1):
    //   「默认以为工艺清单第一页,配方第二页,修订记录第三页」——
    //   页序由 修订记录/工艺清单/配方 **改为 工艺清单/配方/修订记录**。
    //   页序一变,下面 sections/dataTables/tailSections 上所有 `page:` 数字必须同步重编
    //   (修订记录 0→2,工艺清单 1→0,配方 2→1);漏改一处的表现是"区块跑到别的页签"或整页空白。
    pages: [
      { title: '成型工艺清单', grid: [98, 68, 68, 64, 52, 58, 58, 75, 52, 94, 93], showHead: true },
      // 原页 3 的 13 列网格;报告头三段跨度合计 = 13,右缘与 产品基本信息/配方表/配料要求 平齐
      // 页级 docNoStatic 覆盖顶层：这一页是「烧结配方管控清单」= YJ-QR-154（顶层给的是工艺管控清单 146）
      // 2026-12-02（G8）列宽重分配：与 RD_MOLD_FORMULA.grid 逐列同一份（effGrid 取页级 ⇒ **这行才是生效值**）；
      //   分配依据与实测像素理由见上面 RD_MOLD_FORMULA.grid 上方那段注释。
      { title: '成型配方', grid: [88, 68, 66, 66, 60, 60, 60, 104, 56, 56, 32, 32, 32], head: { title: 7, infoLabel: 2, infoValue: 4 }, showHead: true, staticTitle: '炭棒配方管控清单', docNoStatic: 'YJ-QR-154' },
      // 修订记录页不出报告头(设计只有一行居中大标题 + 一行表头,由 dt.pageTitle 出标题)
      { title: '修订记录', headMode: 'report', showHead: false, grid: [98, 68, 68, 64, 52, 58, 58, 75, 52, 94, 93] },
    ],
    sections: [...RD_MOLD_PROC_SEC0, ...RD_MOLD_FORMULA.sections],
    // 两张逻辑表共用行表 rd_mold_proc_detail ⇒ 每条都必须带 filterKey:'表区' + filterVal
    //(修订记录 / 配方表),少一条 rowsOf() 就会把整份明细当本表显示。
    dataTables: [RD_MOLD_PROC_DT_REVISION, ...RD_MOLD_FORMULA.dataTables],
    tailSections: [...RD_MOLD_FORMULA.tailSections],
    /**
     * 「自动填充规格书」—— 成型工艺清单:检验要求落**真实数据格**。
     *
     * 用户口径(2026-10-15 实测反馈,推翻上一版"块名下方只读显示"):
     *   ① 「规格书的检验要求数据应该是填在成型工艺清单的表格内的**要求、强度要求、压降标准**里面的」;
     *   ② 「如果是尺寸,应该是把对应检测的**内径或者外径的公差**等数据填写进成型工艺清单的对应
     *      检测要求里面的数据表格里面」。
     *
     * 映射(键一律用中文 label;名字匹配的容错口径见 core/insp/specCarry.js 头注):
     *   规格书 · 检验项目(**实测纸面写法**)      成型工艺清单 · 检验要求区(真实数据格)
     *     强度 · *抗压强度 / *抗压强度      →      强度要求kgf
     *     #*压降 / *压降                   →      压降标准kpa
     *     强度 · （裸棒）/ 强度 · 跌落强度    →      跌落要求 + 跌落高度cm + 跌落次数(**整句解析**,
     *                                            core/insp/dropSpec.js)
     *     *炭棒尺寸(外径/内径/长度**每行一条**) →   外径mm / 外径公差 / 内径mm / 内径公差
     *                                            (**多行合并解析**, core/insp/dimensionSpec.js;
     *                                             长度项不落格 —— 本面板没有名义长度数据格)
     *
     * ⚠ **2026-10-16 报障修正**:规格书的项目名是 `<组名>·<子项名>` 且带 `*`/`#`(必检标记),
     *   旧实现按**精确相等**匹配裸名 ⇒ 一个格都没匹配上(用户截图:炭棒尺寸/压降/抗压强度 全空)。
     *   现在容错三步:去 `*`/`#` → 按 `·` 拆两边都算命中 → 子串包含也算。**候选名数组按优先级**取。
     *   尺寸**只认「炭棒尺寸」**:绝不能拿 `*整体尺寸(外包无纺布)`(46±0.5,组装后的滤芯尺寸)兜底。
     *
     * ⚠ **2026-10-15 口径变更(用户原话)**:「这个需要改一下成型工艺清单的配方表的数据是在配方计算器
     *   里面填写数据然后填入单据的,**而不是带入的规格书的**」⇒ 原先这段里的
     *   `detailSource:'物料清单'` + `detail:[序号/物料编号/物料名称/物料种类 ← 规格书物料清单]`
     *   **整段撤掉**:页 2 配方表的物料行改在配方计算弹窗里录(见 RecipeCalcDialog.vue、
     *   RecordSheetPanels.onRecipeApplied 与 core/mold/recipeRows.js),本链只管检验要求那几格 ——
     *   明细落点为空 ⇒ autoFillFromSpec 不会去动任何明细表(它按 detail 空就不认明细表)。
     *
     * 链路与出货检验计划表**同源**(core/insp/specCarry.js 头注):选完「产品编号」→
     *   onProdRefConfirm() → autoFillFromSpec() → 后端 GET /px/specByProductForMold?code=
     *   —— 审批门禁在服务端(只挑已审核/已归档的规格书),前端不另开端点、不绕门禁;
     *   规格书未审批 ⇒ 后端一个格都不带回,前端只弹提示。
     * 三处配置差异:
     *   · endpoint    本面板要按 RD_MOLD_PROC 的权限取规格书(与 /px/specByProductForAsm 同款理由:
     *                 借别人的端点会被 403),端点在服务端只回「检验要求」表区;
     *   · specDrift:false 本表明细是修订记录/配方表,不是检验项目,比「规格书变动」只会误报。
     * 表头「客户项目名称」等格由产品信息表带出,不由规格书。
     */
    autoFillSpec: {
      fromKey: '产品编号',
      endpoint: '/px/specByProductForMold',
      specDrift: false,
      // 「无数据填 '/'」(用户 2026-11-04 口径,录单流程第 4 步):
      //   「确认跌落强度、抗压强度、压降 几项的自动填充情况,如没有数据填充,则填充 '/' 符号」。
      // 只列**块内那一格"要求"**(整句/数值),不列 高度/次数/间距/流速 —— 那些是解析出来的机构参数,
      // 填 '/' 会让配方计算出 NaN。落地见 core/insp/specCarry.slashFillHead(只填空格、只填点名的格)。
      slashWhenEmpty: ['跌落要求', '强度要求kgf', '压降标准kpa'],
      headFromDetail: [
        // 跌落:先认「跌落强度」(标准库里 强度 组下的子项名),用户那版规格书选的是「（裸棒）」
        { parse: 'drop', matchProject: ['跌落强度', '裸棒'] },
        { to: '强度要求kgf', matchProject: ['抗压强度'] },
        { to: '压降标准kpa', matchProject: ['压降'] },
        { parse: 'dimension', matchProject: ['炭棒尺寸'] },
        // 2026-10-16(续,「接着做」):测试参数那三格不在 检验要求 里,而在**检验方法**那句话里 ——
        // 实测 强度·*抗压强度 的方法「调整间距40mm,设置下压速度5mm/min」/ #*压降 的方法「测试流速0.9L/min」。
        // 每个项目一条(不是一条带多个候选:候选是"择一",这里两行都要解析,故各写一条、结果合并)。
        { parse: 'testParams', from: '检验方法', matchProject: ['抗压强度'] },
        { parse: 'testParams', from: '检验方法', matchProject: ['压降'] },
      ],
    },
  },
// 产品信息表:14 字段纯表单升级为文书面板(纸张式,与产品文件家族同视觉语言);
  // 网格 4 列(标签130/值260×2),报告头带单据日期信息块;下拉走 yj_field 字典,长文本不写 type 即多行域
  // ══════════════════════════════════════════════════════════════════════
  // X烧结工艺清单(RD_X_SINTER) —— 2026-10-30 新增
  //
  // 设计源:《X烧结工单模板-261029.xlsx》「产品工单打印输出模版」页(A1:M37)。
  // 两页(用户口径「新加的面板X烧结面板就2页」):
  //   页0 X烧结配方工艺管控清单   页1 修订记录
  //
  // 与既有 RD_MOLD_PROC 的关系(用户口径「两个入口在产品文件里面是属于同一份文件,
  // 只是模板不一样」「一个产品可能有两个工艺也可能就只有一个工艺」):
  //   · RD_MOLD_PROC = 「烧结工艺清单」,3 页(成型工艺清单/成型配方/修订记录),本批只改**显示名**;
  //   · RD_X_SINTER  = 「X烧结工艺清单」,2 页,配方计算器驱动。
  //   两者各自独立建单,互不排斥 —— 同一产品可以只有一张,也可以两张都有。
  //
  // 网格 12 列(A~L)。⚠ 2026-10-30 用户口径「太宽了,应该是和之前的烧结工艺清单一样」:
  //   总宽由 1040 收到 **780** —— 正好等于 RD_MOLD_PROC 的 grid 合计
  //   (98+68+68+64+52+58+58+75+52+94+93)。两个模板在同一 Tab 条下切换,
  //   纸面宽度必须一致,否则切 Tab 会看到纸面忽宽忽窄。
  //   52+52+56+56+56+56+56+86+76+76+79+79 = 780
  // Excel 的 M 列是开发者备注,不上纸面。
  // 计算输出那 12 格(切炭/冷却/重量/密度 各三值)全部可编辑 —— 用户口径
  //   「所有文本框可手工二次输入修改」;计算器算完只是把值填进来,不锁死。
  // ══════════════════════════════════════════════════════════════════════
  RD_X_SINTER: {
    headMode: 'report',
    // 2026-11-19 用户口径：「烧结工艺清单和 X烧结工艺清单的字段内容，数据内容居中好看一点」
    //   ⇒ 值格（标签右侧的数据格）文字居中；标签列仍居中，表头/栏目带不受影响。
    cellAlign: 'center',
    staticTitle: 'X烧结配方工艺管控清单',
    info: [
      { label: '表单管理人', key: '表单管理人', type: 'text' },
      { label: '密级', key: '密级', type: 'select' },
      { label: '使用范围', key: '使用范围', type: 'select' },
      { label: '版本号', key: '版本号', type: 'text' },
    ],
    grid: [81, 52, 88, 70, 50, 50, 57, 122, 60, 50, 50, 50],
    // 报告头三段跨度 7+2+3 = 12
    // 2026-11-17 用户口径(1117问题 #1 对照表)：X烧结工艺清单 = **YJ-QR-157**
    //   （11-06 那版按截图填了 146-1，与烧结工艺清单同号；本次按用户给的清单改正）
    head: { title: 7, infoLabel: 2, infoValue: 3, docnoPrefix: '文件编号', docNoKey: '单据编号' },
    docNoStatic: 'YJ-QR-157',
    pages: [
      { title: 'X烧结配方工艺管控清单', grid: [81, 52, 88, 70, 50, 50, 57, 122, 60, 50, 50, 50], showHead: true },
      // 修订记录页不出报告头(同 RD_MOLD_PROC 页2:只有居中大标题 + 一行表头,由 dt.pageTitle 出标题)
      { title: '修订记录', headMode: 'report', showHead: false, grid: [81, 52, 88, 70, 50, 50, 57, 122, 60, 50, 50, 50] },
    ],
    sections: [
      /* ── 一、产品基本信息(标签行 + 值行 两行式,照 Excel row7/row8)── */
      { page: 0, bar: '一、产品基本信息', rows: [
        { grid: [
          { label: '炭棒编号', span: 2 },
          { label: '产品名称', span: 2 },
          { label: '炭棒规格', span: 3 },
          { label: '产品管控类型' },
          { label: '产品形态', span: 2 },
          { label: '生产车间', span: 2 },
        ]},
        { grid: [
          // ⚠ 纸面写「炭棒编号」，数据键用**产品编号** —— 与 RD_MOLD_PROC 完全同一做法
          //   （那边注释写明「只是纸面的字：数据键仍是 产品编号」）。
          //   必须用 产品编号 做键，`autoFillSpec.fromKey` 才选得中它可以带规格书；
          //   元数据里的「炭棒编号」字段保留（编辑面板可填），只是不上这张纸。
          // 2026-12-04 同 RD_MOLD_PROC：改成可手填 + 仍可点放大镜参照（refTypable），
          //   与产品信息表的绑定在提交审批时校验。
          { key: '产品编号', span: 2, refTypable: true },
          // 产品名称可能很长（实测「高效除重金属炭棒滤芯 YKRS-200」）——单行 el-input 会截断成
          // 「高效除重金属炭棒滤芯 ＼」（2026-10-30 用户报障「这个没有自动换行」）。
          // 加 area 走多行域(autosize minRows 1)：短名字仍是一行高，长名字自动换行撑高整行。
          { key: '产品名称', span: 2, area: true },
          // 「炭棒规格」三格 = 外径 / 内径 / 出货长度(Excel E8/F8/G8 ← 计算器 E4/F4/G4)
          { key: '炭棒外径' },
          { key: '炭棒内径' },
          { key: '炭棒出货长度' },
          { key: '产品管控类型', type: 'select' },
          { key: '产品形态', type: 'select', span: 2 },
          { key: '生产车间', type: 'select', span: 2 },
        ]},
      ]},
      /* ── 配料要求(Excel A22)── */
      { page: 0, bar: '配料要求', rows: [
        { grid: [{ key: '配料要求', span: 12, area: true }] },
      ]},
      /* ── 成型管控要求(Excel A23 + 五段;每段「标签行 + 值行」)── */
      { page: 0, bar: '成型管控要求', rows: [
        // 模具段:模具尺寸 竖跨两行;外径/内径 各「值|公差」两格
        { grid: [
          { label: '模具尺寸', rowspan: 2, span: 2 },
          { label: '模具出料口', span: 2 },
          { label: '中心杆', span: 4 },
          { label: '外径(值/公差)', span: 2 },
          { label: '内径(值/公差)', span: 2 },
        ]},
        { grid: [
          { key: '模具出料口内径', span: 2 },
          { key: '中心杆外径', span: 4 },
          { key: '炭棒外径' },
          { key: '炭棒外径公差' },
          { key: '炭棒内径' },
          { key: '炭棒内径公差' },
        ]},
        // 成型切炭长度
        { grid: [
          { label: '成型切炭长度', rowspan: 2, span: 2 },
          { label: '下限mm', span: 2 },
          { label: '中间值mm', span: 4 },
          { label: '上限mm', span: 4 },
        ]},
        { grid: [
          { key: '切炭长度下限mm', span: 2 },
          { key: '切炭长度中间值mm', span: 4 },
          { key: '切炭长度上限mm', span: 4 },
        ]},
        // 成型冷却长度
        { grid: [
          { label: '成型冷却长度', rowspan: 2, span: 2 },
          { label: '下限mm', span: 2 },
          { label: '中间值mm', span: 4 },
          { label: '上限mm', span: 4 },
        ]},
        { grid: [
          { key: '冷却长度下限mm', span: 2 },
          { key: '冷却长度中间值mm', span: 4 },
          { key: '冷却长度上限mm', span: 4 },
        ]},
        // 炭棒重量
        { grid: [
          { label: '炭棒重量', rowspan: 2, span: 2 },
          { label: '下限g', span: 2 },
          { label: '中间值g', span: 4 },
          { label: '上限g', span: 4 },
        ]},
        { grid: [
          { key: '炭棒重量下限g', span: 2 },
          { key: '炭棒重量中间值g', span: 4 },
          { key: '炭棒重量上限g', span: 4 },
        ]},
        // 密度要求
        { grid: [
          { label: '密度要求', rowspan: 2, span: 2 },
          { label: '下限', span: 2 },
          { label: '中间值', span: 4 },
          { label: '上限', span: 4 },
        ]},
        { grid: [
          { key: '密度要求下限', span: 2 },
          { key: '密度要求中间值', span: 4 },
          { key: '密度要求上限', span: 4 },
        ]},
      ]},
      /* ── 特殊管控要求(Excel A34)── */
      { page: 0, bar: '特殊管控要求', rows: [
        { grid: [{ key: '特殊管控要求', span: 12, area: true }] },
      ]},
    ],
    // 两张逻辑表共用 rd_x_sinter_detail ⇒ 各自必须带 filterKey:'表区' + filterVal,少一条就串表
    dataTables: [
      {
        page: 0,
        bar: '配方表',
        filterKey: '表区', filterVal: '配方表',
        // 2026-10-30 用户口径（截图圈注）：「应该是把配方表放到特殊管控上边」
        //                          「配方表应该在管控要求上面」「产品基本信息区域下面」
        // ⇒ 靠 tablesAfterBar 把表夹在「一、产品基本信息」之后（机制见 RecordSheetPanels
        //   的 isAtOrBeforeTableAnchor：章节被拆成"表前/表后"两段渲染，本节点不需要别的标记）。
        //   最终版式：一、产品基本信息 → 【配方表】 → 配料要求 → 成型管控要求 → 特殊管控要求。
        tablesAfterBar: '一、产品基本信息',
        // 2026-10-30 用户补齐：「这个面板也是默认10行带序号的」（照 RD_MOLD_PROC 的配方表同一套）。
        //   blankRows 是**按表**铺空行的机制（RecordSheetPanels 的 watch，键 = 单据号+表区，
        //   只在本表区为空时铺一次，且只带 表区 + 序号，不编造物料/比例）；
        //   autoSeqBar 让「序号」列自动编号 1..10 —— 少这一条就铺出 10 行但没有序号。
        autoSeqBar: true,
        blankRows: 10,
        // 纸面右上出「🧮 配方计算」按钮 → 打开 XsinterCalcDialog（RecordSheetPanels 按
        // panelCode 分流；成型工艺清单走它自己那套 RecipeCalcDialog，两者公式体系不同，不能共用）。
        recipeCalc: true,
        // ⚠ 不写 fixedRows:它是**布尔**(真 = 隐藏「＋/×」增删按钮),不是行数 ——
        //   写 `fixedRows: 10` 只会静默隐藏增删按钮、且**一行都不会多出来**。
        //   配方表默认 10 行的职能交给计算器(录入物料后铺行),人手补行用「＋」。
        // ⚠ 列宽合计**必须等于纸面 grid 合计 780**，否则表格比上面的 sections 宽出来一截
        //   （2026-10-30 用户实测：「配方表要和上边的对齐呀，现在上面窄下面宽」——
        //    上一版 70+150+300+315+105+105=1045，比 grid 多 265px）。
        //   60+130+215+230+72+73 = 780。
        cols: [
          { key: '表区', label: '表区', hiddenCol: true },
          { key: '序号', label: 'No.', w: 60, align: 'center' },
          { key: '物料种类', label: '物料种类', w: 130 },
          { key: '物料编号', label: '物料编号', w: 215 },
          { key: '物料名称', label: '物料名称', w: 230 },
          { key: '添加比例', label: '添加比例%', w: 72 },
          { key: '单支含量g', label: '单支含量g', w: 73 },
        ],
      },
      {
        page: 1,
        pageTitle: '修订记录',
        filterKey: '表区', filterVal: '修订记录',
        noVariant: true,
        design: { titleSize: 21, titleTop: 24, titleGap: 40, headerH: 44, rowH: 43, fontSize: 16 },
  autoSeqBar: true,
  blankRows: 18,
  fixedRows: true,
  // 2026-11-11 用户口径:「所有的修订记录 tap 页都要预先设置符合 A4 打印的行数，而不是要自己
  //   一个一个去加，这个是固定下来，没有数据填写就表格空着」。
  //   两个开关必须**都给**(缺一个就不成立):
  //     · blankRows: 18 —— 按表预铺 18 行空行(只在本表区为空时铺一次,不覆盖已有数据);
  //     · fixedRows: true —— 隐藏 ＋/× 与底部「新增数据记录行」(只隐藏按钮,本身不产生行)。
  //   18 行怎么来的:A4 竖向可打印高 ≈1062px(@96dpi),本页标题≈100px + 表头 44px + 页脚/纸边距≈70px
  //     ⇒ 可用于数据行 ≈848px;rowH 43 ⇒ floor(848/43)=19,取 18 留一行余量防溢出到第二页。
        cols: [
          { key: '表区', label: '表区', hiddenCol: true },
          // 同上：合计 60+220+170+100+90+140 = 780，与 grid 对齐
          { key: '序号', label: '序号', w: 60, align: 'center' },
          { key: '更改内容', label: '更改内容', w: 220, area: true },
          { key: '更改原因', label: '更改原因', w: 170 },
          { key: '更改时间', label: '更改时间', w: 100 },
          { key: '责任人', label: '责任人', w: 90 },
          { key: '备注', label: '备注', w: 140, area: true },
        ],
      },
    ],
    // ══════════════════════════════════════════════════════════════════
    // 规格书联动（2026-10-30 用户口径：「这个新增的面板和之前的成型面板一样是可以
    //   关联规格书的数据的，就是通过产品编号进行关联，带入规格书的对应数据」）
    //
    // 链路与成型工艺清单同源（core/insp/specCarry.js 头注）：
    //   选「产品编号」→ onProdRefConfirm() → autoFillFromSpec()
    //   → 后端 GET /px/specByProductForXSinter?code=  ← **按本面板权限校验**
    //     （借 /specByProductForMold 会因为缺 RD_MOLD_PROC 权限 403）
    //   → 只带回**已审核/已归档**规格书的「检验要求」表区（未审批 ⇒ 一格不带 + 弹提示）
    //
    // 与成型工艺清单的差异：X烧结要的是**炭棒名义尺寸**（外径/内径/出货长度 ——
    //   出货长度是计算器里「切割长度 = 出货长度 + 修正参数」的必要输入），**不要公差**
    //   （X烧结的公差由模具表带入）⇒ 用 parse:'rodSize'
    //   （见 core/insp/dimensionSpec.js 的 parseRodSizeRequirement）。
    // 配方表**不从规格书带**：用户已明确配方表由配方计算器填写后填入
    //   （与 RD_MOLD_PROC 2026-10-15 同一口径）。
    // ══════════════════════════════════════════════════════════════════
    autoFillSpec: {
      fromKey: '产品编号',
      endpoint: '/px/specByProductForXSinter',
      // 本面板明细是「配方表」不是「检验项目」，比规格书变动只会误报
      specDrift: false,
      headFromDetail: [
        // 规格书里该检验项目实测有「炭棒尺寸」「尺寸」两种写法，按优先级择一
        { parse: 'rodSize', matchProject: ['炭棒尺寸', '尺寸'] },
      ],
    },
  },
  RD_PROD_INFO: {
    headMode: 'report',
    staticTitle: '产品信息表',
    // 左上角大标题改成**「产品名称」填写框**(2026-10-16 用户口径):
    //   「把产品信息表的左上角的产品信息表这个栏目改为产品名称的填写框,留出空白然后背景提示词为:产品名称,
    //    然后可以在规格书等4张单据填写的时候通过产品编号进行一个引用,4张单据有产品名称的才引用,没有就不影响,
    //    产品信息表忘记填写这个产品名称就高亮提醒」。
    // 为什么放这儿:产品名称原先只在元数据里(纸面不出现),而它是下游 成型/组装工艺清单 靠「产品编号」
    // 参照带回的源字段(buildRefMap 的同名带回)⇒ 放最显眼的位置 + required(见 migrate-prodinfo-name-required)。
    // staticTitle 保留:只读态该字段为空时回落显示印死的表单名(老单据观感不变)。
    // 2026-11-19 用户口径（销售问题汇总 P9）：「没内容的默认 “/”」——
    //   本面板所有**可填文本格**在没填时显示灰色占位「/」（不是红点、也不是一片空白）。
    emptyMark: '/',
    // 2026-11-20 用户口径：「必填项用 / 占位，不要那个红点了」——
    //   **只去掉这张纸面画的必填红星**，保存/提交的必填校验一字不动（真源仍是 yj_field.required）：
    //   RecordSheetPanels.isReq() 见到本开关直接返回 false ⇒ 标签格不再挂 .rs-req，
    //   其它面板没有这个键，红星照旧。别改成全局删 CSS（2026-11-17 用户要求过「必填要标红」）。
    hideRequiredMark: true,
    // 2026-11-20 用户口径：「审批人没有默认显示名字，在审批之后才填进去」——
    //   两级审核人两格的**纸面显示门禁**（键 = 数据键，值 = 允许显示的单据状态）。
    //   · 一级审批人：一级审批通过后（待二级审批起）才有名字；
    //   · 二级审批人：二级签核通过后（已审核/已归档）才显示——待二级审批期间虽然
    //     writeBackL2Approver 已把名字写进库，但那还是「待审批」，纸面不提前显示。
    //   「修改中」= 归档后又申请修改（审批已完成），两格照常显示。
    //   保存时后端还会把这两格从入参剥离（ButtonService.save），防旧页面把历史值回写。
    signoffVisibility: {
      '审核人（一级审批人）': ['待二级审批', '已审核', '已归档', '修改中'],
      '审核人（二级审批人）': ['已审核', '已归档', '修改中'],
    },
    // 2026-11-19 用户口径：「左上角的大的产品名称固定为产品信息表」
    //   ⇒ 不再是大标题输入框（原来 titleKey='产品名称' + required，画面上带红星）；
    //     大标题回落 staticTitle「产品信息表」。产品名称仍是元数据里的字段（列表/参照照常用）。
    // titleKey: '产品名称',
    // titleKeyPh: '产品名称',
    // 报告头右侧信息块:**编辑人在上、单据日期在下**(用户口径:原来上下颠倒了)。
    // 设计纸面 B21:E23 右侧就是「编号：/ 编辑人 / 日期」竖排,编号即报告头右上角那一格。
    info: [
      // 2026-10-28 用户口径「产品信息表编辑自动填入当前账号姓名」:
      //   这一格只读(readonly) —— 值由 PanelxList 监视器带当前登录人 + 后端 ButtonService
      //   每次保存回写真名;放开手填既没意义,也会被下一次保存覆盖。
      { label: '编辑人', key: '编辑人', type: 'text', readonly: true },
      // 2026-10-29 新版设计:表头那一格印的是「日期」(上一版配置写「单据日期」);
      // 纯显示文案,数据键仍是 yj_field.label「单据日期」,历史值不受影响。
      { label: '日期', key: '单据日期', type: 'text' },
    ],
    grid: [130, 260, 130, 260],
    // 2026-11-06 用户口径 A（截图「11.5 问题点汇总」第 1 条）：「产品文件右上角全部是文件编号，固定的」
    //   产品信息表 = YJ-QR-152。单据自身编号（PI-…）仍在左侧选单栏与产品文件列表里；
    //   两张单靠「产品编号」关联（用户口径：「单据之间就通过产品编号来关联就行和现在一样」）。
    head: { title: 2, infoLabel: 1, infoValue: 1, docnoPrefix: '文件编号', docNoKey: '单据编号' },
    docNoStatic: 'YJ-QR-152',
    sections: [
      // 一、产品基本信息 = 设计 B25:E27 三行(产品编号|客户项目名称、客户料号|产品管控等级、产品功能类别|产品形态)
      // ⚠ 行宽对齐:双列行的占法是「左标签1 + 左值1 + 右标签1 + 右值1 = 4」——
      //   右值**不能再写 vspan:3**(那会变 6 列超宽,纸面直接串行;本次自检工具抓到的就是这个)。
      //   只有"整行一个值"的行才用 标签1 + vspan3。
      { bar: '一、产品基本信息', rows: [
        // 2026-10-29 新版设计重排(用户截图「格式变了,按上面说的来改」):
        //   行1 项目编号 | 项目名称       ← 新增;项目编号来自立项(RD_APPROVAL.文档编号),可参照带回
        //   行2 产品编号 | 客户名称       ← 右格由「客户项目名称」改为**客户名称**(客户维度)
        //   行3 客户料号 | 产品管控等级   ← 不变
        //   行4 产品功能类别 | 产品形态   ← 不变
        //   行5 应用场景(整行)           ← 新增
        // ⚠ 「立项文档编号」不再上纸面:它是「项目进度查询」配对用的物理列(改名会断链),
        //   故新建设计只是**不画**它,库里的列与历史值原样保留(yj_field 仍 visible=1,编辑面板还能填)。
        // ⚠ 「客户项目名称」同理保留在库里(规格书封面/下游参照还在用),只是这张纸面改成客户名称。
        // 2026-11-18 用户口径（对照《产品信息表（固定）》目标版式）：
        //   「现在是立项编号和立项名称……还没有弄好」⇒ 行1 两格显示名改为 **立项编号 / 立项名称**。
        //   数据键随 label 一起改（本系统数据键 = yj_field.label），元数据改名见
        //   migrate-prodinfo-labels-and-size-20261118.sql（只改 label，物理列 项目编号/项目名称 不动，
        //   历史值照常读出）。
        { pairs: [
          { label: '立项编号', key: '立项编号', type: 'text' },
          { label: '立项名称', key: '立项名称', type: 'text' },
        ]},
        { pairs: [
          { label: '产品编号', key: '产品编号', type: 'text' },
          { label: '客户名称', key: '客户名称', type: 'text' },
        ]},
        // 2026-11-06 用户口径:「产品信息表的客户名称下边加上一个客户编码字段,然后可以通过客户编码下拉
        //   或者客户名称下拉,客户里面的信息带入这两个字段的数据就不需要手动填写」。
        // 两格都是**参照 KHDA(客户档案)**:客户名称 ref=mc、客户编码 ref=dm(见
        //   tools/migrate-prodinfo-cust-code-20261106.sql),后端 buildRefMap 的同名带回会把另一个
        //   一起填上 —— 选编码带名称、选名称带编码,前端不再写单向联动。
        // 2026-11-19 用户口径：「把客户编码去掉」⇒ 该格不再上纸面（元数据与历史值保留，
        //   选客户名称时后端 buildRefMap 仍会把编码写回头表，只是不显示）。
        // 2026-11-20 用户口径（截图三处问题之三）：「客户料号不要单独占一行」——
        //   去掉客户编码后它一度独占了 标签1+vspan3 一整行；现在与「产品管控等级」配对，
        //   行宽回到 1+1+1+1 = 4（网格 130+260+130+260 = 780，不串行/不超宽）。
        { pairs: [
          { label: '客户料号', key: '客户料号', type: 'text' },
          { label: '产品管控等级', key: '产品管控等级', type: 'select' },
        ]},
        { pairs: [
          { label: '产品功能类别', key: '产品功能类别', type: 'select' },
          { label: '产品形态', key: '产品形态', type: 'select' },
        ]},
        // 2026-11-20 用户口径（截图三处问题之三）：「应用场景单独一行」——
        //   2026-11-06 曾把它与「产品形态」并排，现按新版式改回整行（标签1 + vspan3）。
        //   2026-11-17（1117问题 #7）：应用场景改成标准库下拉（元数据已 data_type=标准库/prod.scene，
        //   见 migrate-prod-info-scene-stdlib-20261117.sql）。此处 type 必须同步改 select，
        //   否则渲染层按 text 出纯输入框、标准库维护入口不出现（实测踩到）。
        { pairs: [
          { label: '应用场景', key: '应用场景', type: 'select', vspan: 3 },
        ]},
      ]},
      // 二、规格与尺寸:产品整体尺寸一行 + 炭棒尺寸一行(各整行,值区 vspan 3)
      // 炭棒尺寸按用户口径**默认分三内格**:外径 * 内径 * 长度
      // (2026-10-16 用户口径:「一般都是外径*内径*长度来表示」——
      //  **改的是本文件的纸面顺序**;原顺序「内径*外径*长度」照的是设计《产品信息表内容.xlsx》
      //  B13 填写说明原文,该原文口径已被用户本次更正。顺带把 yj_field 的 seq 也调成一致,
      //  免得"库里的元数据顺序"与"纸面顺序"两套口径。见 recordSheetConfigs.dims.test.js)
      // 三格用 pair.cells 铺开、各带 placeholder 提示词;旧的整串 [炭棒尺寸] 退化为历史列(不进纸面)
      // 注:产品名称/产品类别/产品类型/产品分类/下单数量 保留在元数据但不进纸面(兼容历史单据)
      // 2026-10-16 用户口径:「把尺寸格式示例：33*12*110 写进去背景提示词」——
      //   整体尺寸与炭棒三格统一按 **外径*内径*长度** 写;「开发产品」按项目带入时也是按这个格式拆的
      //   (解析见 @core/progress/devProduct.parseCarbonSize)。
      { bar: '二、规格与尺寸', rows: [
        // 2026-10-29 新版设计提示词改成「…±公差」口径(带公差是该格的实际填法);
        // 保留 2026-10-16 用户要的「33*12*110」示例作括号补充,两句话在同一行里都能看到。
        { pairs: [
          // 2026-11-18 用户口径：「产品整体尺寸还没有弄好」——对照《产品信息表（固定）》目标版式，
          //   这一行和下面「炭棒尺寸」是**同一形态**：一行标签 + 三个内格（外径±公差mm / 内径±公差mm /
          //   长度±公差）。原来是**一整格自由文本**（占位词写三段），实测填出来五花八门
          //   （`40*12*230`、`总长508±1mm`、`62.8(OD)*92.5(L)`、`在枯`），下游没法按列取值。
          //   ⇒ 改三格；三个新字段（整体外径/整体内径/整体长度）见
          //     migrate-prodinfo-labels-and-size-20261118.sql。
          //   ⚠ 旧的聚合列 `产品整体尺寸` 仍保留在元数据里（visible=1，编辑面板可见、历史值不丢），
          //     只是不进这张纸面；devProduct 写入时三格与聚合列同写（见 devProduct.js）。
          { label: '产品整体尺寸', cells: [
            { key: '整体外径', ph: '外径±公差mm' },
            { key: '整体内径', ph: '内径±公差mm' },
            { key: '整体长度', ph: '长度±公差' },
          ], vspan: 3 },
        ]},
        { pairs: [
          // 2026-11-17（1117问题 #7）恢复三格提示词：目标版式这两行都是「外径±公差mm / 内径±公差mm /
          //   长度±公差」三格并排。此前 2026-11-06 曾按「导入只有数字」去掉提示词，
          //   本次用户重新给了带提示的版式 ⇒ 以新口径为准（填写体验优先，导入仍可直接写数字）。
          { label: '炭棒尺寸', cells: [
            { key: '炭棒外径', ph: '外径±公差mm' },
            { key: '炭棒内径', ph: '内径±公差mm' },
            { key: '炭棒长度', ph: '长度±公差' },
          ], vspan: 3 },
        ]},
      ]},
      // 三、产品BOM表 —— **2026-10-29 新版设计新增的一节**(旧设计没有)。
      // 本节点只出「三、产品BOM表」那条栏目带;表体由下面的 dataTables 出
      // (模板渲染次序是 sections → dataTables,靠 tablesAfterBar 把表夹在本节之后,
      //  与规格书第 4 页「1.关键物料列表」同一套机制 ⇒ 这里**故意不给表加 bar**,否则标题画两遍)。
      // 设计图右侧那句「直接导入采购物料清单」= 本节标题行上的引用按钮(materialPick + materialPickLabel)。
      { bar: '三、产品BOM表', doc: true, rows: [] },
      // 四、特殊性能描述 = 设计 B31「主要性能描述」。
      // ⚠⚠ 2026-10-16 修(用户报障「主要性能描述和审批人那些信息保存都不见了」):
      //   纸面里的 `key` **必须是 yj_field.label**(接口行契约就是 label —— QueryService.rowToLabels),
      //   而这里原先填的是**物理列名**(特殊性能描述/审核人一级/审核人二级/责任人):
      //     · 读:`head['特殊性能描述']` 取不到(label 键是 `主要性能描述`)⇒ 界面永远空白;
      //     · 写:保存报文里带的是后端不认识的列名 ⇒ **静默丢弃**,库里真值一直是 NULL。
      //   实测(服务器 PI-2026-10-0007):主要性能描述=null(丢了);
      //     而 审核人一级/二级、责任人 由**审批流**写入,库里其实有值(冯总/陈秀丽/admin),
      //     纸面却读不到 ⇒ 用户看到的"审批人也不见了"是**读**的问题,同一个根因。
      { bar: '四、特殊性能描述', rows: [
        { pairs: [
          // 2026-11-17（「产品信息表」表行22「主要性能描述：加标准库」）：
          //   与本页其他四个下拉格一致，改标准库 + 维护入口。
          //   元数据 data_type=标准库 / dict_sql=prod.perf，见 migrate-prod-info-perf-stdlib-20261117.sql。
          { label: '主要性能描述', key: '主要性能描述', type: 'select', vspan: 3 },
        ]},
        // 2026-11-19 用户口径（对照《产品信息表（固定）》新版式）：
        //   客户图纸或规格书、备注 从「五、文件与签署」**上移到第四节**，
        //   第五节只留两级审核（版面与用户给的 Excel 一致）。
        { pairs: [
          { label: '客户图纸或规格书', key: '客户图纸或规格书', type: 'file', vspan: 3 },
        ]},
        // 2026-11-23 用户口径：「把备注栏放到客户图纸下边」—— 备注紧跟客户图纸或规格书，
        //   仍在第四节内（第五节只留两级审核）。
        { pairs: [
          { label: '备注', key: '备注', vspan: 3 },
        ]},
      ]},
      // 四、文件与签署 = 设计 B33 客户图纸或规格书 / B34-B35 两级审核 / B36 产品负责人 / B37 备注
      // 2026-11-19 用户口径：第五节只保留**两级审核**（客户图纸/备注已上移到第四节）；
      //   「审核人（二级审核）」= 产品负责人（用户 Excel：二级审核那一格写的就是「产品负责人，需审核后填充」），
      //   因此不再单列「产品负责人」一行。
      { bar: '五、文件与签署', rows: [
        // 两级审批人各占一行(用户口径:原来挤在同一行)；**三格全部只读**(2026-11-11 用户口径):
        //   「产品信息表的一级审核人名字改为：陈秀丽，这个是固定的
        //    二级审核人是分配的产品责任人（规格书的责任人）是谁就回填显示谁的名字
        //    这三个都是只读的，但是都要有对应的数据回填进去」
        //   ⇒ 纸面 ro:true 不可编辑；值由系统回填（不是人工填）:
        //      · 一级:docDefaults 新建时带出「陈秀丽」(固定)；
        //      · 二级:**一级审批选了二级签核人之后**由 ButtonService.writeBackL2Approver 写
        //        rd_prod_info_head.审核人二级；选之前为空，后续改人也跟着改；
        //      · 产品负责人:同二级(分发责任人/规格书责任人就是它)。
        //   ⚠ 只读是**两处一起**才成立的:纸面 ro:true(这里) + yj_field.editable=0
        //     (tools/migrate-prodinfo-approver-cells-20261111.sql)。只改一边挡不住绕过界面直接调保存。
        //   ⚠ 回填链路不受影响:两处回填都是服务端 raw SQL 直写，不走前端保存校验。
        // 原「审核人」列保留为历史列(hidden=1 + visible=1 ⇒ 列表隐藏、表单仍可见,旧值不丢)。
        { pairs: [
          { label: '审核人（一级审核）', key: '审核人（一级审批人）', type: 'text', vspan: 3, ro: true },
        ]},
        { pairs: [
          { label: '审核人（二级审核）', key: '审核人（二级审批人）', type: 'text', vspan: 3, ro: true },
        ]},
        // 备注已上移到第四节（客户图纸或规格书下方，2026-11-23 用户口径），此处不再重复。
      ]},
    ],
    /**
     * 三、产品BOM表(2026-10-29 新版设计新增;本面板历史上**没有明细表**,rd_prod_info_detail
     * 此前只有 单据编号 + 备用1..20 占位列、0 行数据)。
     *
     * 版式:设计 BOM 表 4 列 = 物料编号 | 物料名称 | 尺寸规格 | 数量(没有序号列)——
     *   序号只作为**物理列**存在(for 排序/追溯),纸面用 hiddenCol 藏起来。
     * 宽度合计 150+180+330+120 = 780 必须等于本面板纸面网格 130+260+130+260 = 780
     *   (该表自带列宽 colgroup,总和与网格不等就会比上边的章节表短一截,2026-10-28 组装BOM表踩过)。
     * 引用:materialPick 走**商品档案(INV)**同一套弹窗(四栏级联收窄 + 勾选落行),
     *   落点映射按列名适配(物料编号←存货编码 / 尺寸规格←规格型号,见 core/panel/goodsPick.js);
     *   materialPickLabel 只改纸面上的字,对应设计图右侧那句「直接导入采购物料清单」。
     *   数量不由引用带入(商品档案没有用量口径,凭空填 1 会是错数据)。
     */
    // 2026-11-17 用户口径（1117问题 #7）：「（产品BOM表）默认就是新增一行数据行」
    //   面板级 seedRows：进入草稿编辑且明细为空时自动铺 1 行（机制见 RecordSheetPanels 的
    //   「明细预置(seedRows)」）。本面板明细只有 BOM 一张表，不存在"铺到别的页"的副作用
    //   （多表面板才需要按表区分，见 RD_MOLD_PROC 那段的警告）。
    seedRows: [{ 序号: 1 }],
    dataTables: [
      {
        tablesAfterBar: '三、产品BOM表',
        materialPick: true,
        materialPickLabel: '直接导入采购物料清单',
        cols: [
          { key: '序号', label: '序号', hiddenCol: true, w: 70 },
          { key: '物料编号', label: '物料编号', w: 150 },
          { key: '物料名称', label: '物料名称', w: 180 },
          { key: '尺寸规格', label: '尺寸规格', w: 330, area: true },
          { key: '数量', label: '数量', w: 120 },
        ],
      },
    ],
  },

// 组装工艺清单 —— **一张单 3 个页签**(2026-09-20 按《组装工艺控制.xlsx》重排)
  // 设计源 3 个 sheet 与 3 个页签一一对应:
  //   页 0 修订记录         ← sheet「修订记录」
  //   页 1 组装BOM表        ← sheet「组装工艺控制-BOM表」
  //   页 2 组装工艺清单     ← sheet「组装工艺控制-组装/包装关键控制清单」
  // 三张表共用 rd_asm_proc_detail,靠 [表区] 物理分列区分 ⇒ 每条 dataTable 都必须带
  // filterKey:'表区' + filterVal(修订记录/物料清单/关键控制清单),少一条就会串表。
  //
  // ⚠ 版式要点(踩过的坑,改 pages 时逐条核对):
  //   · **每页都要写 grid**:effGrid 退不到面板级 grid 时 secW() 会写 width:0px,
  //     而 .rs-t 是 table-layout:fixed ⇒ 整块 section 塌掉。
  //   · **showHead 必须每页显式写**:未声明时的兜底是 `activePage === 0`,
  //     页 0 恰好不需要报告头(设计与修订记录 sheet 一致),但页 1/页 2 必须 showHead:true。
  //   · headMode 每页显式写 report:面板级是 report,页 0 也用 report(靠 showHead:false 关掉
  //     报告头)而不是 plain —— plain 会走 plainTitleOf,那是**面板级、按变体**的标题,
  //     会把「…---裸棒」印到修订记录页上。
  RD_ASM_PROC: {
    headMode: 'report',
    plainTitle: '炭棒滤芯组装/包装段-关键工序控制清单',
    // 报告头(页 1/页 2 共用):公司名 + 编号 + 居中大标题 + 右侧信息栏四格。
    // 信息栏照设计 F5:G8(D5:E5..D8:E8)= 表单管理人/密级/使用范围/版本号,
    // 与成型工艺管控清单(RD_MOLD_PROC)同一套;字段见 migrate-asm-proc-redesign-2026-09-20.sql §3。
    grid: [130, 260, 130, 260],
    // 2026-11-06 用户口径 A：组装工艺清单 = YJ-QR-144（固定表单编号；单据号 AP-… 仍在选单栏/产品文件列表）
    head: { title: 2, infoLabel: 1, infoValue: 1, docnoPrefix: '文件编号', docNoKey: '单据编号' },
    docNoStatic: 'YJ-QR-144',
    info: [
      // 2026-10-28 用户口径「组装工艺的表单管理人修改为编辑人的账号姓名」:
      //   只读,值 = 当前编辑人 —— 新建/选产品编号/编辑任何内容时由前端带入,
      //   保存时由后端 ButtonService 按登录人回写(见 docDefaults + PanelxList 的 EDITOR_STAMP_FIELDS)。
      { label: '表单管理人', key: '表单管理人', type: 'text', readonly: true },
      // 2026-11-17 用户口径（1117问题 #6）：「增加一个审核人：**产品负责人审核后自动填充**」。
      //   只读格（yj_field.editable=0，落库列 备用3，见 migrate-asm-proc-auditor-20261117.sql）；
      //   值由 ButtonService 在**审批通过**时写入 = 审批通过人（签名+无日期，与同面板落款口径一致）。
      { label: '审核人', key: '审核人', type: 'text', readonly: true },
      { label: '密级', key: '密级', type: 'text' },
      { label: '使用范围', key: '使用范围', type: 'text' },
      { label: '版本号', key: '版本号', type: 'text' },
    ],
    // 2026-11-17 用户口径（1117问题 #6）：「修订记录放最右边」。
    //   原页序 修订记录/BOM表/工艺清单 → **BOM表/工艺清单/修订记录**。
    //   ⚠ 页序一变，下面 sections/dataTables 上的 `page:` 必须同步重编
    //     （BOM 1→0、工艺 2→1、修订记录 0→2）；漏改一处的表现是"区块跑到别的页签"或整页空白。
    pages: [
      { title: '组装BOM表', headMode: 'report', showHead: true, grid: [130, 260, 130, 260],
        staticTitle: '组装工艺控制-BOM表' },
      { title: '组装工艺清单', headMode: 'report', showHead: true, grid: [130, 260, 130, 260],
        staticTitle: '组装工艺控制-组装/包装关键控制清单' },
      // 末页：设计 sheet「修订记录」只有 B6:G6 一行居中大标题 + B7 表头 ⇒ 不出报告头,
      // 由 dt.pageTitle 出标题(RD_SPEC_DOC 的修订记录页即此做法)。
      { title: '修订记录', headMode: 'report', showHead: false, grid: [130, 260, 130, 260] },
    ],
    // 设计两张表的 B9:G9 都是「产品基本信息」,格子相同 ⇒ 同一份声明给两页(各声明 page)。
    // 页序重排后同步：BOM 页 = 0、工艺清单页 = 1（见上面 pages 的注释）
    sections: [RD_ASM_PROC_INFO_SEC(0), RD_ASM_PROC_INFO_SEC(1)],
    // 4 个关键控制清单变体(设计《关键控制清单--标准库》4 个 sheet)各有各的纸面标题。
    // 变体内容**不在配置里** —— 内容源是 asm.proc 标准库(勾选即整表替换),
    // 这里只为"按头字段切标题"声明骨架;variants 的键必须与 工艺形态 字典 / asm.proc 的 item_code 一致。
    // ⚠ 2026-09-20 起三页都是 report,plainTitle 不再上纸(staticTitle 才是页标题);
    //   保留它是因为 confirmLib() 勾选时仍会把变体名写回 head['工艺形态'],
    //   且 variants/variantKey 的键集是测试断言⑤的三处同源之一(组5 字典 / variants / 库 item_code)。
    variants: {
      裸棒: { plainTitle: '炭棒滤芯组装/包装段-关键工序控制清单---裸棒' },
      机器包布: { plainTitle: '炭棒滤芯组装/包装段-关键工序控制清单---机器包布' },
      复合半成品: { plainTitle: '炭棒滤芯组装/包装段-关键工序控制清单---复合半成品' },
      成品: { plainTitle: '炭棒滤芯组装/包装段-关键工序控制清单---成品' },
    },
    /** 关键控制清单变体 = 产品基本信息区「工艺形态」的值(设计《关键控制清单--标准库》4 个 sheet 名)。
     *  ⚠ 4 个 sheet 是**四个独立变体**,没有"默认那个"之说 ⇒ 新单 工艺形态 为空时
     *    不假装是某一个变体:内容由用户从标准库勾选某个变体带入(勾选时一并写回 工艺形态)。 */
    variantKey: '工艺形态',
    /**
     * 「导入规格书 1.关键物料列表」—— 组装BOM表 ← 规格书(RD_SPEC_DOC)的物料清单表区。
     *
     * 用户口径(2026-10-13):「组装工艺清单的 BOM 表也是可以导入对应规格书的 1.关键物料列表,
     * 这个是需要规格书已经填写完并且通过审批才会导入对应的规格书的数据,否则就只是导入那些平常
     * 的数据,如果规格书没有通过审批归档导致数据不能导入时,可以弹窗提示『规格书未进行填写,
     * 请规格书通过审批之后再试,或者自行填写』,在还没有提交审批之前都是可以尝试导入规格书数据的。」
     *
     * 与出货检验计划表那条链(RD_INSP_PLAN.autoFillSpec)**共用**同一套取数与审批门禁
     * (见 core/insp/specCarry.js 头注),差异只有下面四处:
     *   · endpoint      ASM 专端点 —— 权限按本面板(RD_ASM_PROC)校验;借用出货检验计划的端点会 403;
     *   · specSheetArea 取规格书哪个表区:『物料清单』= 规格书「1.关键物料列表」那一页
     *                   (规格书全部明细共用 rd_spec_doc_detail,靠 [表区] 分列,见该面板配置);
     *   · notApprovedTip 未审批时的提示用用户原话(出货检验那条已验收通过,措辞不许改);
     *   · specDrift:false 本表不比「规格书变动」—— specDrift 比的是检验项目/要求/方法,物料行比了只会误报。
     * 手动入口:表头条上的 ⤓ 按钮(manual = 按钮文案),未提交审批前可反复重试。
     * ⚠ 「外观要求」没有对应源(规格书关键物料列表是 序号|物料编码|物料名称|规格参数|数量|备注),
     *   故意不映射 —— 宁缺毋滥,不把 备注 硬塞进 外观要求。
     */
    autoFillSpec: {
      fromKey: '产品编号',
      endpoint: '/px/specByProductForAsm',
      specSheetArea: '物料清单',
      notApprovedTip: '规格书未进行填写，请规格书通过审批之后再试，或者自行填写',
      manual: '从规格书导入',
      specDrift: false,
      // 表头不动:本表只导入 BOM 行(产品基本信息区那几格与规格书表头不一一对应,不顺手覆盖)
      detail: [
        { to: '物料编号', from: '物料编码' },
        { to: '物料名', from: '物料名称' },
        { to: '物料规格', from: '规格参数' },
        { to: '用量', from: '数量' },
      ],
    },
    // 列序/表区值见各常量;三页的列宽都配平到 1040(与 grid 总宽一致,打印左右缘对齐)。
    dataTables: [
      RD_ASM_PROC_DT_REVISION,
      RD_ASM_PROC_DT_BOM,
      ...RD_ASM_PROC_DT0,
    ],
  },

  // 规格书:通用模板(所有产品种类共用一套结构,规格书种类仅作单据分类)——
  // 4 页(规格书细分.xlsx):产品信息 / 修订记录 / 检验项目及标准 / 成品及包装运输
  // 检验项目及标准页:从标准库(测试项目汇总 26 类)勾选组装
  RD_SPEC_DOC: {
    headMode: 'report',
    staticTitle: '产品规格书',
    // 封面逐行 = 《规格书细分.xlsx》「封面（产品信息）」sheet 的 B8..B15(8 行)+ B17/B18 签字栏:
    //   产品类别 / 客户名称 / 客户料号 / 客户项目名称 / 应用场景 / 整体规格参数 / 产品主要性能 / 版本
    // ⚠ 原第一行「编  号」(设计 B7)2026-09-30 移到**封面右上角**渲染(设计原文本就是
    //   「公司左上 + 编号右上」,此前只渲染了公司名、编号格整个漏了)。留在这里会与右上角重复。
    //   同时该字段的数据键由「编号」改名为「产品编号」——旧键名被引擎当**单据标识**用
    //   (后端 QueryService.loadDocs 用单据编号覆盖它、ButtonService.save 又把它当单号取走),
    //   封面那格因此一直显示 DEMO-SD-002 这类单据号而不是产品编号(用户 2026-09-30 报障)。
    //   见 tools/migrate-rd-specdoc-prodno-2026-09-30.sql。
    // ⚠ label = **显示文案**(照设计原文),key = **数据键,必须是该字段当前的 yj_field.label**。
    //   两者不同正是这里要分开的原因:数据库列名 客户名 永久不变,但该字段 label 早在
    //   migrate-rd-2026-design.sql 已对齐设计改成「客户名称」⇒ 老配置写 key:'客户名' 取到的是
    //   undefined(**整格空白且保存静默丢值**)。本表修复即为此 —— 见下方 key:'客户名称'。
    /**
     * 封面右上角那格绑哪个键(2026-10-28 用户口径②:「原来的产品编号的位置改为自动生成的
     * 单据编号，现在的单据编号不是看不到吗？」)
     *
     * 历史:
     *   · 2026-09-30 之前那格漏渲染(只画了公司名);
     *   · 2026-09-30 起绑「产品编号」(当时产品编号只在这一格能看);
     *   · **2026-10-28** 产品编号移进封面字段表第一行(与大表格同款、仍可引用产品信息表),
     *     这一格改回显示**引擎的自动单据号**(`SD-2026-10-0001` 这类)。
     *     ⚠ 这里写「单据编号」而不是旧键名「编号」:后者会被当成引擎单据标识,语义容易混
     *     (见上方 coverDocNoKey 历史注释)。渲染侧对「单据编号」按只读文本走,不给输入框。
     */
    coverDocNoKey: '单据编号',
    /**
     * 封面「产品编号」= **引用产品信息表(RD_PROD_INFO)的弹窗**(2026-10-21 用户口径):
     *   「产品规格书的产品编号做成引用产品信息表的产品编号的弹窗,可用带入对应的产品信息表
     *    的填写的数据,引用过的就显示已开发,一个产品信息表对应一个产品规格书,不能多次引用,
     *    弹窗的信息是最新的产品信息表在最上面」。
     * 为什么单开这份配置、不复用 yj_field 的通用参照链(ref_panel=RD_PROD_INFO 那条):
     *   ① 通用链会按「参照面板有审批按钮」自动追加 `单据状态=已审核`(business/engine.js
     *      queryRefRows),而产品信息表现行数据多为「草稿/已归档/已通过」⇒ 弹窗一条都出不来;
     *   ② 通用链只有勾选框,不支持「已引用 ⇒ 该行不可选」这条硬规则;
     *   ③ 通用链按面板列表顺序出数,而用户要求「最新的在最上面」。
     * 取数仍走已有接口 POST /px/queryFormDataList(单据面板列表行**带全部表头字段**),
     *   不新增后端端点 —— 实测该接口回的就是封面要带的整份产品信息表数据。
     */
    prodPick: {
      /** 候选来源面板 = 产品信息表 */
      fromPanel: 'RD_PROD_INFO',
      /** 「已引用」判据面板 + 字段:同产品编号已存在未作废的规格书单 ⇒ 该行显示已开发、
       *  不可再选(用户口径「一个产品信息表对应一个产品规格书,不能多次引用」) */
      usedPanel: 'RD_SPEC_DOC',
      targetKey: '产品编号',
      /** 弹窗列(key = RD_PROD_INFO 的 yj_field.label;label 走 tt 译名) */
      columns: [
        { key: '产品编号', label: '产品编号', w: 150 },
        { key: '产品名称', label: '产品名称', min: 170 },
        { key: '单据日期', label: '单据日期', w: 110 },
      ],
      /**
       * 选中后带回封面的映射(to = 封面 cover.fields 的 key,from = RD_PROD_INFO 字段 label)。
       * ⚠ 两处**跨名映射**是刻意的语义对齐,不是笔误:
       *    产品整体尺寸 → 整体规格参数、主要性能描述 → 产品主要性能
       *    (产品信息表这两列按它自己的表单命名,规格书封面按设计《规格书细分.xlsx》命名,
       *     同一个东西;RD_INSP_PLAN 的 autoFillSpec 反向映射也认这一对)。
       * ⚠ 2026-11-02 用户报障「应用场景以及其他字段不能在规格书中带入」:
       *    应用场景 这一格**封面有、源表也有**(rd_prod_info_head 2026-10-30 的
       *    migrate-prodinfo-head-extra 补的列,服务端与本地都是 57 列),唯独 map 里漏了它 ——
       *    原注释还写着「产品信息表没有该列」,那是补列之前的旧话,列补上了注释没跟。
       *    结果是引用后这格永远空且不报错。现已补 `{ from: '应用场景', to: '应用场景' }`。
       *    其余几格(客户料号/客户项目名称/产品类别/整体规格参数/产品主要性能)当时为空,
       *    是因为该产品在**产品信息表里本来就是空的**(实测 0341654 这些列全 NULL),
       *    属正常口径:空值一律不回填(不拿空串清掉已录内容),规则同 autoFillSpec。
       * ⚠ 仍然**故意没有来源**的只有「版本」:产品信息表没有版本列,规格书的版本是它自己的修订版本。
       *    加封面字段时要么来 map 补一条,要么去 specCarryMap.test.js 的 NO_SOURCE 登记理由 ——
       *    那个测试会拦住"封面加了行却忘了映射"这种静默空白。
       */
      map: [
        { from: '产品编号', to: '产品编号' },
        { from: '产品名称', to: '名称' },
        // 2026-11-05 用户报障（服务器）：选中产品编号后封面「产品类别」那格仍是空的。
        // 生产库实测：rd_prod_info_head 42 条里 `产品类别` 非空 **0 条**、
        // `产品功能类别` 非空 23 条（A-48-38 = PFOA PFOS）—— 真填的是后者。
        // 故优先取 产品功能类别，同名列 产品类别 留作回落（历史数据真有值时照样带得回来）。
        { from: ['产品功能类别', '产品类别'], to: '产品类别' },
        { from: '客户料号', to: '客户料号' },
        // 2026-11-06:规格书封面新增「客户编码」(参照 KHDA)。产品信息表 2026-11-06 起也有该列 ⇒
        //   这里必须显式列一条(specCarryMap.test 的判据:封面每格要么有来源、要么登记"确实没来源")。
        //   客户名称走的是同一批同名带回,同样在这里列明 —— 封面虽不画它,库里那列要跟着产品走。
        { from: '客户编码', to: '客户编码' },
        { from: '客户名称', to: '客户名称' },
        // 2026-11-02:封面这一格叫「客户（项目）名称」—— 源表那两列是分开的
        // （客户名称 / 客户项目名称，产品信息表里都是独立一行）。两列都填时优先更具体的
        // 客户项目名称；客户项目名称空着就回落到客户名称 —— 否则实测 0341654 这种
        // 「客户名 casca、客户项目名空」的行，封面这一格永远是空的。
        { from: ['客户项目名称', '客户名称'], to: '客户项目名称' },
        { from: '应用场景', to: '应用场景' },
        { from: '产品整体尺寸', to: '整体规格参数' },
        { from: '主要性能描述', to: '产品主要性能' },
      ],
    },
    cover: {
      fields: [
        // 2026-10-28 用户口径①:「把产品规格书的产品编号做成和产品类别一样的大表格进行填写，
        //   引用还是可以引用的」—— 原先产品编号只在封面右上角那个小格子里,现在是字段表第一行;
        //   该行的值格仍走 prodPick 引用控件(点击弹产品信息表、能带回数据),不是纯文本框。
        // 2026-10-28 用户口径②:右上角那格改绑「单据编号」(自动号 SD-…),
        //   否则单据号在纸面上完全看不到(原来那格绑的是产品编号)。
        { label: '产品编号', key: '产品编号' },
        // 2026-10-29 新版设计:封面第 2 行是「产品名称」。
        // ⚠ 数据键必须是 yj_field.label —— 规格书这一列物理列叫 `名称`、label 也是「名称」,
        //   故 key 写 '名称'(不是 '产品名称');prodPick.map 里 `{ from:'产品名称', to:'名称' }`
        //   正是这条跨名映射,引用产品信息表时会自动带回。
        { label: '产品名称', key: '名称' },
        { label: '产品类别', key: '产品类别' },
        // 2026-10-29 新版设计**去掉**「客户名称」这一行(设计只有 9 行,客户维度由下一行承担)。
        // 只是不上纸面;RD_SPEC_DOC.客户名 的库里历史值原样保留,编辑面板仍可见。
        { label: '客户料号', key: '客户料号' },
        // 2026-11-06 用户口径:「后面那些规格书等单据如果有客户编码的也同步关联上,产品编码引用的时候
        //   也带过去」—— 规格书封面加「客户编码」(参照 KHDA.dm);选「产品编号」引用产品信息表时,
        //   客户名称 + 客户编码 由 buildRefMap 同名带回一起落到本单。
        { label: '客户编码', key: '客户编码' },
        // 显示文案照设计加括号;数据键仍是「客户项目名称」,不动。
        { label: '客户（项目）名称', key: '客户项目名称' },
        { label: '应用场景', key: '应用场景' },
        // 这两格实测会写成多行/长句（「去除余氯、阻垢率　黑水量≤3」「外径 33mm ±0.5 / 内径 …」），
        // 单行 input 会横向溢出 ⇒ area 走多行域（2026-10-30 用户报障「数据长换不了行」）
        { label: '整体规格参数', key: '整体规格参数', area: true },
        { label: '产品主要性能', key: '产品主要性能', area: true },
        { label: '版  本', key: '版本' },
      ],
      // 设计 B17/B18:三组「角色/日期」签订栏,姓名与日期**合写一格**(如 陈秀丽/2026/06/24)——
      // 三列均为 nvarchar(200),历史值就是这种合写串,故不拆列(用户 2026-09-18 确认)。
      sign: [
        { label: '制订/日期', key: '制订日期' },
        { label: '审核/日期', key: '审核日期' },
        { label: '批准/日期', key: '批准日期' },
      ],
    },

    pages: [
      { title: '产品信息' },
      { title: '修订记录' },
      { title: '检验项目及标准' },
      { title: '成品及包装运输' },
    ],
    /**
     * 页级标题（印在该页纸面最上方，居中大字，与修订记录页的大标题同一视觉层级）。
     * 2026-10-30 用户口径：「在关键物料列表顶部加上一个『成品及包装运输』标题，是这一页的标题」——
     * 「1.关键物料列表」是**表区小节**、不是页名，页名原本只在页签条上（打印时页签条不印）。
     * 按页号配置；没配的页不画（页 0 封面自带大标题、页 1 修订记录用 pageTitle、页 2 有表头小节）。
     */
    pagePrintTitle: { 3: '成品及包装运输' },
    // 网格宽 = 真实 A4 纸宽(210mm @96dpi = 794px):封面/修订记录/检验项目及标准/成品及包装运输
    // 全部按 k=网格宽÷各自设计宽 等比缩放,整份规格书以 A4 原比例呈现(字体不出框)
    // coverTailReserve:与封面**同页**、渲染在封面之下的区块预留高度(封面画布按 A4 高减去这块)。
    // ⚠ 2026-09-30 改为 **0**:第 0 页原先封面之下还挂着 1.适用范围 / 2.整体规格参数 /
    //   3.产品主要性能 三行章节块(实测 96px),用户要求整行删除(见下方 sections 注释)——
    //   下挂内容没有了,整页就该整页给封面,再预扣 120px 只会在页脚留一块说不出用途的空白。
    //   reserve=0 ⇒ 封面画布 = A4 整高 1123px(794×297/210),coverVy = 1123/794 = 1.414
    //   (原 120 时是 1.263):字段表行距随之由 58px 放到 65px,**字号/列宽不受影响**
    //   (横向仍走 coverK = 794/767 = 1.035)。若日后又在封面下加内容,这里必须同步加回。
    //   历史沿革:曾写 220 —— 那是只读值被 `.rsp-pre{min-height:60px}` 撑成 71px/行(3×71=213)
    //   造成的误伤,已用 `.rsp-docval.rsp-pre{min-height:22px}` 拉回编辑态同高(见 _probe-spec-docrow.cjs)。
    coverTailReserve: 0,
    grid: [69, 207, 69, 166, 69, 69, 69, 76],
    // 2026-11-06 用户口径 A：规格书 = YJ-QR-153（固定表单编号；单据号 SD-… 仍在选单栏/产品文件列表）
    head: { title: 5, infoLabel: 1, infoValue: 2 },
    docNoStatic: 'YJ-QR-153',
    sections: [
      // ⚠ 2026-09-30 **用户要求删除**第 1 页封面之下的三行:
      //     1.适用范围 / 2.整体规格参数 / 3.产品主要性能 ——
      //   「这三行字段都不要,进行删除」(报障原话)。
      //   原委(备查):《规格书细分.xlsx》「页面-产品信息」含两张设计图(封面 495×724 +
      //   本节章节块 509×87),2026-09-11 按设计把这三节从第 3 页归位到第 0 页;现按用户口径整行移除。
      //   处置口径 = **只从纸面移除**,不动数据库:
      //     · rd_spec_doc_head 的 适用范围/整体规格参数/产品主要性能 三列**保留**,
      //       yj_field 里对应字段也保留 —— 历史单据的值不丢(与 RD_PROD_INFO「产品名称」同一口径:
      //       界面上不出现,但旧值仍在库里,导出/参照仍取得到);
      //     · yj_std_lib 的 spec.section 章节库条目保留(它们是**可复用**的文案库,
      //       别的章节/面板还可能勾选,不该跟着这一次纸面调整一起删)。
      //   ⚠ 封面字段表里的「产品主要性能」(cover.fields 第 7 行)**不在删除范围**,
      //     用户删的是"下边的三行",封面那张表照旧。
      //   序号不受影响:第 3 页仍从「4.产品性能检验项目及检验标准」开始,不重排。

      // ── 第 4 页《规格书细分.xlsx》「成品及包装运输」6 节(2026-09-18 照设计补全)──
      // ⚠ **节的编号按设计原文**为 1..6(现实现原为 1 + 5/6/7/8,与设计不符,本轮改为照设计):
      //   1.关键物料列表 / 2.炭棒处理要求 / 3.包装方式 / 4.出货检验报告 / 5.运输要求 / 6.存储环境。
      // ⚠ 顺序:模板渲染次序是 **sections → dataTables**,而设计里 1.关键物料列表在最前
      //   ⇒ 第 1 节必须留在 sections 里(靠 sections 先渲染把「1.」顶到表格之前);
      //   它的表体由 dataTables 那条表渲染,紧随其下 ⇒ 呈现为「标题 → 表头 → 行」。
      //   ⚠ 而**标题只能有一个来源**:曾让第 1 节的 bar 与表的 bar 同时存在 ⇒ 同一标题
      //     渲染两遍(用户报「空余行重复了」)。故那条**表不带 bar**。
      // ⚠ 表格为何能紧跟本标题:靠前端 isAtOrBeforeTableAnchor() 把章节拆成"表前/表后"两段渲染,
      //   本节点**不需要**任何标记。曾在这里加过 tablesSlot,那是"克隆式"实现的遗迹,已废弃删除。
      { page: 3, bar: '1.关键物料列表', doc: true, rows: [] },
      { page: 3, bar: '2.炭棒处理要求', doc: true, rows: [
          { label: '炭棒处理要求', key: '炭棒处理要求', area: true, max: 2000 },
        ]},
      { page: 3, bar: '3.包装方式', doc: true, rows: [
          { label: '包装方式', key: '包装方式', area: true, max: 2000 },
        ]},
      { page: 3, bar: '4.出货检验报告', doc: true, rows: [
          { label: '出货检验报告', key: '出货检验报告', area: true, max: 2000 },
        ]},
      { page: 3, bar: '5.运输要求', doc: true, rows: [
          { label: '运输要求', key: '运输要求', area: true, max: 2000 },
        ]},
      { page: 3, bar: '6.存储环境', doc: true, rows: [
          { label: '存储环境', key: '存储环境', area: true, max: 2000 },
        ]},
    ],
    // 第 4 页的章节已并入上面的 sections(page:3);原 tailDocSections 的 6/7/8 编号与设计不符,已移除
    dataTables: [
      { page: 1, pageTitle: '修订记录', filterKey: '表区', filterVal: '修订记录',
        design: { titleSize: 21, titleTop: 24, titleGap: 61, headerH: 44, rowH: 43, fontSize: 16 },
        // 2026-11-11 用户口径:「所有的修订记录 tap 页都要预先设置符合 A4 打印的行数，而不是要自己
        //   一个一个去加，这个是固定下来，没有数据填写就表格空着」。
        //   两个开关必须**都给**:blankRows 预铺空行(只在本表区为空时铺一次,不覆盖已有数据);
        //   fixedRows:true 隐藏 ＋/× 与底部「新增数据记录行」(它只隐藏按钮,本身不产生行)。
        //   本页 titleGap 61(规格书修订记录页标题间距比工艺清单那两个大),可用高 ≈827px
        //   ⇒ rowH 43 时 floor(827/43)=19,取 18 与其余修订记录页一致(便于统一口径与核对)。
        autoSeqBar: true,
        blankRows: 18,
        fixedRows: true,
        cols: [
          { key: '表区', label: '表区', hiddenCol: true, w: 46 },
          { key: '序号', label: '序号', w: 46 },
          { key: '更改内容', label: '更改内容', w: 140 },
          { key: '更改原因', label: '更改原因', w: 108 },
          { key: '更改时间', label: '更改时间', w: 97 },
          { key: '责任人', label: '责任人', w: 72 },
          { key: '备注', label: '备注', w: 161 },
        ]},
      // 检验项目及标准:分组式(序号|检验项目(组+子项目,检验项目表头跨 2 列)|检验要求|检验方法|检验依据)
      // 列宽合计 = 网格 794（2026-10-30 用户口径「规格书这一页有点窄了，可以加宽一点，就这一页加宽就行」）：
      //   原 43+93+73+129+241+83=662 ⇒ designK=794/662=1.199，字号被放大到 15.6px、每行能塞的字反而更少，
      //   整表更高 ⇒ 打印时又被高度压小。现在列宽直接按纸宽配平、designK=1、字号回到 13px，
      //   文字列(检验要求/检验方法)拿到多出来的宽度后换行显著减少 ⇒ 整页变矮、印出来更大更清楚。
      //   46+100+80+180+300+88 = 794
      // 2026-10-30 标题去掉序号「4.」（用户口径：「把规格书的产品性能检验项目及检验标准的 4 去掉」）
      //
      // ⚠ 2026-11-04 第一次修错了方向（曾在此加 autoSeqBar + blankRows:10 让新建草稿铺 10 行空行），
      //   已被用户否掉：「新建草稿现在会铺 10 行空行这个不要」—— 这一页的录入方式是
      //   「从标准库勾选」灌行，不是空白手填，铺空行会污染草稿。已回退。
      //   真正的问题见下面 cols 里「检验项目」列的那条注释（该列是**分组列**，被渲染成只读）。
      { page: 2, bar: '产品性能检验项目及检验标准', filterKey: '表区', filterVal: '检验要求', lib: true,
        design: { headerH: 32, fontSize: 13, groupCol: true },
        cols: [
          { key: '表区', label: '表区', hiddenCol: true, w: 43 },
          { key: '序号', label: '序号', w: 46, align: 'center' },
          { key: '检验项目', label: '检验项目', w: 100, align: 'center' },
          { key: '检验子项', label: '检验子项', w: 80, align: 'center', groupSub: true },
          { key: '检验要求', label: '检验要求', w: 180, align: 'left', area: true },
          { key: '检验方法', label: '检验方法', w: 300, align: 'left', area: true },
          { key: '检验依据', label: '检验依据', w: 88, align: 'left', area: true },
        ]},
      // 第 4 页 1.关键物料列表:表头照设计 B6 = 序号|物料编码|物料名称|规格参数|数量|备注。
      // ⚠ **不要给这张表加 bar**:它的标题已由上面 page:3 那个 sections 块出(为了排在表格之前),
      //    两者都有 = 同一标题渲染两遍(用户报「空余行重复了」)。
      // ⚠ filterKey/filterVal 保留:规格书全部明细共用一张 rd_spec_doc_detail,靠 [表区]='物料清单'
      //    把物料行与修订记录/检验项目行分开;删掉会把整张明细当物料显示(踩过)。
      // ⚠ 2026-10-13:「从物料清单引用」(materialPick) 能力代码已在 RecordSheetPanels.vue 里恢复
      //    (按钮模板/弹窗/取数 WLBOM/字段映射),数据源是 WLBOM「物料清单」
      //    (line_table=mate,单单据面板,子件行在 detail.items),不再读已删掉的 BOM 面板。
      //    [表区]='物料清单' 是分区值,不动。开关由 materialPick: true 控制(见下行)。
      // ⚠ 2026-10-21 用户口径:「改为弹窗显示物料清单里面的物料编码、物料代号、物料名称,
      //    选择之后就带入对应的明细内容,数量对应标准用量,备注有内容就也引用」。
      //    弹窗列 → 数据键的对应关系见 RecordSheetPanels.vue 的 openMaterialPick 注释
      //    (「物料代号」在 mate 里没有独立列,取的是物料清单表头「物料代码」wzdm1 ——
      //     该键由 QueryService 合并在每条子件行上,现成可用)。
      { page: 3, tablesAfterBar: '1.关键物料列表', filterKey: '表区', filterVal: '物料清单', materialPick: true,
        // 2026-10-29 用户口径「规格书的从商品引用改回去引用物料清单」:
        //   引用源 = **物料清单(WLBOM)** —— 勾整张物料清单单,该单全部子件展开落行,
        //   数量 ← 标准用量(商品档案没有这一列,这也正是当初换回物料清单的关键原因)。
        // 沿革:2026-10-13 WLBOM → 2026-10-21 改商品档案 → 2026-10-29 改回 WLBOM。
        // 产品信息表「三、产品BOM表」仍是商品档案(那边没有声明 materialPickSource)。
        materialPickSource: 'mate', cols: [
          { key: '表区', label: '表区', hiddenCol: true },
          { key: '序号', label: '序号' },
          { key: '物料编码', label: '物料编码' },
          { key: '物料名称', label: '物料名称', span: 2 },
          { key: '规格参数', label: '规格参数', span: 2, area: true },
          { key: '数量', label: '数量' },
          { key: '备注', label: '备注' },
        ]},
    ],
    // 检验项目标准库(分组):SPEC_TEST_LIB 由 tools/gen/gen-spec-testlib.cjs 从《测试项目汇总.xlsx》生成
    testLib: SPEC_TEST_LIB,
    // 第 4 页各节默认文案(照《规格书细分.xlsx》「成品及包装运输」原文;
    // 新单草稿进入编辑且字段为空时带入,人工可改)
    sectionDefaults: {
      '炭棒处理要求': '炭棒有无黑要求、有颗粒物处理要求；',
      '包装方式': '（1）按照包装规范进行包装作业；\n（2）纸箱外层左上角黏贴白色标签，标签内容包括：采购单号、物料编号、生产批号、包装箱号等信息；',
      '出货检验报告': '出货时附上产品出货检验报告',
      '运输要求': '产品在运输中应避免冲击、挤压、雨淋、受潮及化学品腐蚀。',
      '存储环境': '产品应贮存在通风良好、干燥的室内，不得与酸、碱及有腐蚀性的物品放置一起。',
    },
  },

  // 出货检验项目控制计划(出货检验计划表)—— **一张表 6 列 + 表格最下层一整格**(2026-09-20 按设计重排;
  // 2026-11-17 用户口径把「不合格应对措施」从列挪到表格最下层)
  // 设计源:《产品开发\2.产品文件\3.检验计划表\出货检验项目控制计划.xlsx》(单 sheet,无页签)
  //   报告头 r2-r4  公司名 + 右上角 编号 YJ-QR-88 + 居中大标题 + 右侧两格信息栏(表单管理人/密级)
  //   表头块 r5-r7  三行三格;使用范围/版本号 在设计里落在 G/H 列,与 产品编号/产品功能类别 同行
  //   表体   r8-r9  7 列:序号 | 检验项目 | 检验要求 | 检验方法 | 不合格应对措施 | 检查频率 | 备注
  //            ↳ 2026-11-17:「不合格应对措施」退出列(各行的措施完全一样),改为表体最下层
  //              一条跨满全宽的合并格(footerField);其余 6 列重分列宽,合计仍是 1187。
  //            ↳ 检查频率改为**本面板专属**标准库 INSP_FREQ_OQC(见 migrate-insp-freq-oqc-20261117.sql)。
  //   表尾   r10    跨全宽的表尾注
  // 结构改动(加 3 个表头列 + 2 处 alias)见 tools/migrate-insp-plan-redesign-2026-09-20.sql。
  //
  // ⚠ 版式三条硬约束(改 grid/sections/cols 时逐条核对,错一条整页错位):
  //   ① grid 7 格 = 设计 B..H 的列宽(px ≈ w*7+5),总宽 1187;
  //   ② head {title:5, infoLabel:1, infoValue:1} 合计 7 = grid 格数 ⇒ 大标题跨 B..F(=870,
  //      与设计 B3:F4 的合并区同宽),信息栏落在 G/H 两列;
  //   ③ sections 每行靠 lspan/vspan 拼满 7 格,表体因列带 w 而 dtOwnsWidth ⇒ dtW = 1187。
  //      三处同宽,整页竖线才对得齐、打印左右缘才齐平。
  //      ⚠ 2026-11-17 起表体是 **6 列表**(总宽仍 1187),与 grid 的 7 格**不再逐格对齐** ——
  //        报告头/表头块照旧按 7 格排,表体右缘仍与纸宽齐平,但表体列线不落在 grid 列线上。
  //        这是「把不合格应对措施挪到表体最下层」的必然结果(少一列),不是漏改。
  //
  // 【为什么没有 filterKey/filterVal】设计只有**一张表**,全部明细行都上纸。
  //   ⚠ 千万别照抄组装工艺面板那边的 filterKey:'表区' —— 本面板连 [表区] 物理列都没有
  //     (yj_field 里那条是 header 遗留),按它过滤只会得到一张空表。
  //   检验类别(必测项/型式检验)改由 libGroupKey 承载,只用于标准库勾选时落分组,不上纸。
  RD_INSP_PLAN: {
    headMode: 'report',
    /**
     * 页签(2026-11-11 用户口径):「这个面板也加一个修订记录 tap 页」。
     *
     * <p>页 0 = 出货检验项目控制计划(原有的检验项目表);页 1 = 修订记录。</p>
     * <p>⚠ 修订记录页不出报告头(设计上只有一行居中大标题 + 一行表头,没有公司抬头/编号/信息栏),
     *   故 showHead:false,由 dt.pageTitle 出标题 —— 与 RD_ASM_PROC / RD_MOLD_PROC 的修订记录页同一做法。</p>
     * <p>⚠ grid 宽度必须与该页自己的表格列宽合计相等,否则上下竖线对不齐(见各页注释)。</p>
     */
    pages: [
      // 页 0:出货检验项目控制计划。grid 原样保留(7 格 = 144×4 + 294 + 165 + 152 = 1187)
      { title: '出货检验项目控制计划', headMode: 'report', showHead: true, grid: [144, 144, 144, 144, 294, 165, 152] },
      // 页 1:修订记录。5 列 110+300+180+170+180+120 = 1060（序号110/更改内容300/更改原因180/更改时间170/责任人180/备注120）
      { title: '修订记录', headMode: 'report', showHead: false, grid: [110, 300, 180, 170, 180, 120] },
    ],
    docNoDefault: 'YJ-QR-88',
    titlePlaceholder: '出货检验项目控制计划',
    // 大标题格做成「标题」字段输入框(2026-10-19 用户报障「出货检验计划表出现标题不能为空,
    //   但是未提示哪一个数据未填」)。
    //   真因:yj_field 里「标题」是 required=1(header),但本配置既没 titleKey、sections 的 pairs 里
    //   也没有「标题」(整份配置里「标题」二字出现 0 次) ⇒ ①大标题格走静态分支,用户没有输入口;
    //   ②保存校验必填永远失败;③pageOfKeyIn 找不到页 ⇒ focusField 返回 false,连高亮定位都没有。
    //   口径照 RD_CHANGE(立项申请)那条已验收的做法:titleKey 绑「标题」,提示词 = 原静态标题文案。
    titleKey: '标题',
    titleKeyPh: '出货检验项目控制计划',
    // 信息栏 = 设计 G3:H4 两格。设计 G5:H7 的 使用范围/版本号 **不在这里** ——
    // 它们在设计里与 产品编号/产品功能类别 同行,所以归 sections 的表头三行(见下)。
    info: [
      { label: '表单管理人', key: '表单管理人', type: 'text' },
      { label: '密级', key: '密级', type: 'select' },
    ],
    grid: [144, 144, 144, 144, 294, 165, 152],
    // 2026-11-06 用户口径 A：出货检验计划表 = YJ-QR-145（固定表单编号；单据号 IP-… 仍在选单栏）
    head: { title: 5, infoLabel: 1, infoValue: 1, docnoPrefix: '文件编号', docNoKey: '单据编号' },
    docNoStatic: 'YJ-QR-145',
    // 表头三行照设计 r5/r6/r7 逐格对位(每行 3 对 = 7 格;产品编号/产品功能类别/编写人 的值格跨 C:D):
    //   r5 [产品编号 | 客户项目名称 | 使用范围]
    //   r6 [产品功能类别 | 产品整体尺寸 | 版本号]
    //   r7 [编写人 | 审核人 | (版本号 的值格 rowspan:2 续占 G:H)]
    // 两处 span 都是照设计来的,不是随手写的:
    //   · 版本号 pair 带 rowspan:2 —— 设计 G6:H7 是**纵向合并**的一格(版本号占两行),
    //     所以 r7 只有 4 格,右端两列由它续占。漏写 rowspan 会让 r7 缺格、缺右边框。
    //   · 值格 vspan:2 —— 设计 C5:D5 / C6:D6 / C7:D7 都是横向两列合并。
    // 其中 客户项目名称 / 产品功能类别 / 产品整体尺寸 三格设计标了「自动填充规格书」,
    // 由选完产品编号后的 autoFillSpec 回填(见本块末尾)。
    sections: [
      { rows: [
        { pairs: [
          { label: '产品编号', key: '产品编号', type: 'text', vspan: 2 },
          { label: '客户项目名称', key: '客户项目名称', type: 'text' },
          { label: '使用范围', key: '使用范围', type: 'text' },
        ]},
        { pairs: [
          { label: '产品功能类别', key: '产品功能类别', type: 'text', vspan: 2 },
          { label: '产品整体尺寸', key: '产品整体尺寸', type: 'text' },
          { label: '版本号', key: '版本号', type: 'text', rowspan: 2 },
        ]},
        { pairs: [
          { label: '编写人', key: '编写人', type: 'text', vspan: 2 },
          { label: '审核人', key: '审核人', type: 'text' },
        ]},
      ]},
    ],
    /**
     * 「自动填充规格书」:设计里 8 个格标了这四个字 ——
     *   表头 客户项目名称 / 产品功能类别 / 产品整体尺寸,表体 序号 / 检验项目 / 检验要求 / 检验方法。
     * 语义是「**按产品编号引用之后,把对应规格书的数据自动填进来**」,落地在
     * onProdRefConfirm() → 后端 GET /api/px/specByProduct?code=。
     *   · fromKey  —— 触发字段(选完它才动手;本面板其它参照字段选完不该重灌整张表体);
     *   · head     —— 表头格 ← 规格书表头列(to=本面板数据键,from=规格书数据键);
     *   · detail   —— 表体列 ← 规格书「检验要求」行(to=本面板数据键,from=规格书数据键);
     *   · defaults —— 规格书里没有的口径列,落行时带出的默认文案(设计 r9 模板行原文,可改)。
     * ⚠ 产品功能类别 取值源是规格书的 产品类别(不是 RD_PROD_INFO.产品功能类别)——
     *   设计那一格标的是「自动填充规格书」,取值源就只有规格书一处。
     */
    autoFillSpec: {
      fromKey: '产品编号',
      head: [
        { to: '客户项目名称', from: '客户项目名称' },
        { to: '产品功能类别', from: '产品类别' },
        { to: '产品整体尺寸', from: '整体规格参数' },
      ],
      detail: [
        // ⚠ 序号 **必须带 indexWhenEmpty**(2026-10-16 用户报障「出货检验记录表前面缺失序号」):
        //   规格书明细的 `序号` 不落库(那张纸按组现算,rd_spec_doc_detail.序号 实测全 NULL),
        //   直接搬只会得到一整列空白 ⇒ 源值为空时按**组号**兜底(与规格书那张纸同一口径:
        //   一个检验项目一个号,炭棒尺寸 三行 = 3,3,3;分组列见 detailGroupFrom)。
        { to: '序号', from: '序号', indexWhenEmpty: 'group' },
        // 控制项目 ← 规格书的 检验项目,**带下去的名字走 carryProjectName 规范**(2026-10-16 用户选 A:
        // 只去掉冗余的组名前缀、保住 * / # 必检标记:`强度·*抗压强度` → `*抗压强度`;
        // 「组名是真信息」和「子项是括号补语」那两种原样保留,见该函数注释)。
        { to: '控制项目', from: '检验项目', norm: 'projectName' },
        { to: '控制标准及要求', from: '检验要求' },
        { to: '控制方法', from: '检验方法' },
      ],
      // 组号兜底的分组列:同一个检验项目(去 `*`/`#`、取 `·` 前段)的行共用一个序号
      detailGroupFrom: '检验项目',
      defaults: {
        // 设计 F9 模板行的三段应对措施(与标准库各条目的 measure 同文)
        不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性',
      },
    },
    dataTables: [
      // ⚠ bar 是**必需**的:设计上没有这一条,但「⧉ 从标准库勾选」按钮只长在 bar 行里
      //   (模板 `v-if="dt.bar && !dt.pageTitle"`)—— 去掉 bar 等于砍掉本面板的标准库入口。
      //   文案取中性的「检验项目」,不假装是设计里的某个分节标题。
      // lib 必须是**数组**:openLib 用 `Array.isArray(dt.lib)` 判是否走扁平 insp.plan 库 ——
      //   写成 true 会被当成 spec.test 分组库,弹窗形态整个不对。
      // 下面这份是「库里一条都没有」(未跑种子)时的内置兜底展示,**不是真源**;
      // 有 yj_std_lib 数据时一律以库为准(真源,可在弹窗里编辑/停用/恢复)。
      // 分块键(2026-11-11 修回归):本面板的「修订记录」页与这张表**共用 rd_insp_plan_detail**
      //   一张行表,而 rowsOf(dt) 对不带 filterKey 的表返回**全部 items** ⇒ 修订记录预铺的 18 行
      //   会整片显示在检验项目页(实测:序号 1..18 全是空行,用户报「出货检验的不需要预留」)。
      //   ⇒ 两张表都必须分块,本表标 '检验项目'(存量行由
      //     migrate-insp-plan-revision-page-20261111.sql 回填,新建行由 addRow/标准库勾选/
      //     规格书带入/预铺四条路径自动打标,见 RecordSheetPanels 的 dt.filterKey 用法)。
      { bar: '检验项目', filterKey: '表区', filterVal: '检验项目', libGroupKey: '检验类别', lib: [
        // 每行都带 检验类别 = 该条目在 yj_std_lib 里的 item_code。单表形态没有 filterVal 可推分组,
        // confirmLib 勾选落明细时靠这一格把 必测项/型式检验 带回明细行(row['检验类别'])。
        // ── 内置兜底 A:必测项 ──
        { 检验类别: '必测项', 控制项目: '*外观', 质量控制内容: '外观', 检测仪器: '目视', 控制标准及要求: '清洁、无破损无压痕，无裂纹,无倾斜等缺陷；切面平整无锯齿纹路，无明显缺角；切面无残留炭渣', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1%/一个生产批次', 取样方式: '生产量*1%', 检验内容: '检验炭棒外观是否符合要求', 控制方法: '常规抽检' },
        { 检验类别: '必测项', 控制项目: '*整体尺寸(外包无纺布)', 质量控制内容: '尺寸', 检测仪器: '游标卡尺', 控制标准及要求: '外径：46±0.5mm\n内径：9.5±0.5mm\n长度：23±0.5mm', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1%/一个生产批次', 取样方式: '生产量*1%', 检验内容: '检验整体尺寸是否符合要求', 控制方法: '常规抽检' },
        { 检验类别: '必测项', 控制项目: '*出货重量', 质量控制内容: '炭棒重量', 检测仪器: '电子秤', 控制标准及要求: '>22g', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1%/一个生产批次', 取样方式: '生产量*1%', 检验内容: '检验炭棒出货重量是否符合要求', 控制方法: '常规抽检' },
        { 检验类别: '必测项', 控制项目: '*抗压强度（裸棒）', 质量控制内容: '强度', 检测仪器: '普研PY-880', 控制标准及要求: '将炭棒水平放置在水平面板上，设置下压速度5mm/min，按测试键，仪器自动下压，断裂后读取压断时最大力压力值。\n控制标准：>50kgf', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1PCS/一个生产批次', 取样方式: '1PCS/一个生产批次', 检验内容: '检验炭棒抗压强度是否符合要求', 控制方法: '常规抽检' },
        { 检验类别: '必测项', 控制项目: '*压降测试', 质量控制内容: '压降', 检测仪器: '数显压力表', 控制标准及要求: '将炭棒组装好装入滤瓶（可旋盖大T），滤瓶进出水用2分管直接连接，测试流速0.24L/min，滤前前后接装压力表，压力表距离滤芯接口位置长度50mm，通水10min后记录压差值（滤芯前压-后压）。\n控制标准：≤25kpa', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1PCS/一个生产批次', 取样方式: '1PCS/一个生产批次', 检验内容: '检验炭棒压降是否符合要求', 控制方法: '常规抽检' },
        { 检验类别: '必测项', 控制项目: '*黑水及颗粒物测试（无黑后）', 质量控制内容: '黑水测试', 检测仪器: '烧杯，哈希2100q', 控制标准及要求: '将炭棒组装好装入滤瓶（透明大T），按进水方向通水，测试流速0.24±0.05L/min\n1.用烧杯接第一杯水250ml，观察出水及测试浊度值；\n2.冲水5min后，浸泡24H，陶瓷杯接出水100ml，观察出水情况及测试浊度值；\n控制标准：1.初始：轻微黑水，浊度≤20NTU\n2.浸泡24H：无肉眼可见黑水，浊度≤3NTU', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1PCS/一个生产批次', 取样方式: '1PCS/一个生产批次', 检验内容: '检验炭棒黑水测试是否符合要求', 控制方法: '常规抽检' },
        { 检验类别: '必测项', 控制项目: '*黑水及颗粒物测试（无黑后）', 质量控制内容: '浸泡颗粒物', 检测仪器: '烧杯', 控制标准及要求: '将炭棒组装好装入滤瓶（可旋盖大T），按进水方向通水，测试流速0.24±0.05L/min，\n完成黑水测试后，炭棒静置浸泡24H，用陶瓷杯接出水100ml，正常照明下，用肉眼观察杯底部颗粒物，颗粒物≤4颗\n控制标准：浸泡4H颗粒物≤4颗', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1PCS/一个生产批次', 取样方式: '1PCS/一个生产批次', 检验内容: '检验炭棒浸泡颗粒物是否符合要求', 控制方法: '常规抽检' },
        // ── 内置兜底 B:型式检验(分组名与 yj_std_lib 的 item_code 同源) ──
        { 检验类别: '型式检验', 控制项目: '*碱性性能测试', 质量控制内容: '*初始PH增加值测试', 检测仪器: 'PH计', 控制标准及要求: '将炭棒组装好装入伊可普工装，按进水方向通RO纯水（水效水500+RO机），测试流速0.24L/min,冲水5min后，浸泡30min后，测试出水PH，接水量为500ml。\n控制标准：初始PH增加值＞3.0', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1PCS/一个生产批次', 取样方式: '1PCS/一个生产批次', 检验内容: '检验炭棒初始PH增加值测试是否符合要求', 控制方法: '常规抽检' },
        { 检验类别: '型式检验', 控制项目: '*碱性性能测试', 质量控制内容: '*浸泡24H口感测试', 检测仪器: 'PH计、TDS笔', 控制标准及要求: '将炭棒组装好装入伊可普工装，按进水方向通RO纯水（水效水500+RO机），测试流速0.24L/min,冲水5min后，浸泡24H后，接出水（连续接五杯，接水量为100ml）及原水，测试口感、PH、TDS\n控制标准：1.五杯口感均无异常\n2.第一杯TDS增加值小于150\n3.第一杯出水PH增加值＞4.0', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1PCS/一个生产批次', 取样方式: '1PCS/一个生产批次', 检验内容: '检验浸泡24H口感测试是否符合要求', 控制方法: '常规抽检' },
        { 检验类别: '型式检验', 控制项目: '*碱性性能测试', 质量控制内容: '碱性寿命', 检测仪器: 'PH计', 控制标准及要求: '将炭棒组装好装入伊可普工装，全程RO纯水（水效水500+RO机）加标测试控制水温25±3℃、流速0.24L/min，在额定净水0%、25%、50%、75%、100%，浸泡30min后取炭棒滤后水进行测试记录节点流速及炭棒出水PH（寿命1000L，每天冲水约145L，测试周期约为7天）。寿命1000L，PH增加值≥0.5', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '型式检验半年一次', 取样方式: '', 检验内容: '检验炭棒碱性寿命测试是否符合要求', 控制方法: '型式检测报告' },
        { 检验类别: '型式检验', 控制项目: '余氯性能测试', 质量控制内容: '*余氯初始去除率', 检测仪器: '哈希DR3900', 控制标准及要求: '将炭棒组装好装入单筒，滤瓶进出水用2分直接连接，水流方向外进内出，测试流速0.24L/min，采用次氯酸钠原液（有效氯≥10％）稀释后进行余氯去除率的加标试验，余氯浓度控制在2.0±0.2mg/L，，通入加标水5min后取样测试，计算去除率。\n控制标准：余氯初始去除率≥99%', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '1PCS/一个生产批次', 取样方式: '1PCS/一个生产批次', 检验内容: '检验初始余氯去除率是否符合要求', 控制方法: '常规抽检' },
        { 检验类别: '型式检验', 控制项目: '余氯性能测试', 质量控制内容: '余氯寿命测试', 检测仪器: '哈希DR3900', 控制标准及要求: '将炭棒组装好装入单筒，滤瓶进出水用2分直接连接，水流方向外进内出，测试流速0.24L/min，采用次氯酸钠原液（有效氯≥10％）稀释后进行余氯去除率的加标试验，余氯浓度控制在2.0±0.2mg/L，在额定净水0%、25%、50%、75%、100%进行取样测试。全程加标，寿命1000L， 去除率≥90%', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '型式检验半年一次', 取样方式: '', 检验内容: '检验炭棒余氯寿命测试是否符合要求', 控制方法: '型式检测报告' },
        { 检验类别: '型式检验', 控制项目: '卫生浸泡', 质量控制内容: '/', 检测仪器: '/', 控制标准及要求: '符合《生活饮用水输配水设备及防护材料卫生安全评价规范》', 检验: 'IQC', 不合格应对措施: '1. 暂停该批次继续生产，隔离已生产不合格品，防止流入下工序\n2. 复核检验方法、量具、标准，确认是否误判\n3. 扩大抽检比例，判定问题是偶发还是批量性', 检测频率: '型式检验半年一次', 取样方式: '', 检验内容: '检验炭棒浸泡安全是否符合要求', 控制方法: '型式检测报告' },
      ], cols: [
        // 6 个展示列 = 设计 r8 的 B..H **去掉「不合格应对措施」**那一列。
        // 2026-11-17 用户口径:「不合格应对措施放置表格最下层」(各行的应对措施完全一样,放成列
        //   等于每行重复一遍同一段话)⇒ 该列挪到表格最下层做成一整格,见本表的 footerField。
        // 列宽之和仍 = 1187 = grid 之和 ⇒ 整表与报告头同宽、右缘对齐;原 294px 按"哪几列字多"重分,
        //   其中「检验方法」按用户同日口径「检验方法内容适当调宽一点」由 144 → 310。
        // label 写**设计原文**,key 写**该字段当前的 yj_field.label**(数据键)—— 与本文件既有口径一致。
        // 四列的设计原名实际由 yj_field.alias 提供(effColLabel 优先取 alias),这里的 label
        // 只是 fieldMap 里查不到时的兜底,顺带让配置读起来就是纸面样子。
        { key: '序号', label: '序 号', w: 110, align: 'center' },
        { key: '控制项目', label: '检验项目', w: 200 },
        { key: '控制标准及要求', label: '检验要求', w: 240, area: true },
        { key: '控制方法', label: '检验方法', w: 310, area: true },
        // 2026-10-19 用户口径:「检查频率字段改为下拉标准库,可通过标准库维护下拉内容」——
        //   type=select 走下拉,stdLib 指 yj_std_lib 的库编码(列头 ⌄ 可维护条目,改库不影响已录入单据)。
        // 2026-11-17 用户口径:「下拉框的数据过多」⇒ 本面板改用**专属库** INSP_FREQ_OQC(出货口径 6 条),
        //   不再与 组装成品/首件/制程检验单 共用 INSP_FREQ(那张 16 条,含「每2小时1PCS」等制程口径)。
        { key: '检测频率', label: '检查频率', w: 165, type: 'select', stdLib: 'INSP_FREQ_OQC' },
        { key: '备注', label: '备注', w: 162 },
        // 不上纸的列:hiddenCol 只管**渲染**(值照常逐格往返 —— 保存链路按 yj_field 走,与 cols 无关)。
        // 上面 5 个非序号列 + 下面这些隐藏列正好是标准库 insp.plan 的规范字段(toCanonical/toInspRow 一一对应),
        // 藏的是**列**不是数据;删掉它们等于断掉标准库往返。
        // ⚠ 老配置里那条 { key: '表区' } 是**幽灵列**:rd_insp_plan_detail 根本没有 [表区] 物理列,
        //   本轮一并删掉(这也正是本面板绝不能用 filterKey:'表区' 的原因)。
        // 不合格应对措施(2026-11-17):不上纸的列了,值仍逐行往返(带入检验单/保存链路都按行取),
        //   编辑入口是下方 footerField 那一整格。
        { key: '不合格应对措施', label: '不合格应对措施', hiddenCol: true },
        { key: '表区', label: '表区', hiddenCol: true },
        { key: '检验类别', label: '检验类别', hiddenCol: true },
        { key: '质量控制内容', label: '质量控制内容', hiddenCol: true },
        { key: '检测仪器', label: '检测仪器、工具', hiddenCol: true },
        { key: '检验', label: '检验', hiddenCol: true },
        { key: '取样方式', label: '取样方式', hiddenCol: true },
        { key: '检验内容', label: '检验内容', hiddenCol: true },
      ],
      /**
       * 表格最下层的「整表共用一格」(2026-11-17 用户口径):
       *   「不合格应对措施放置表格最下层,因为当前的不合格措施都是一样的」。
       *
       * <p>渲染:明细行之后、表尾注之前,一条 colspan = 全部可见列(6)的合并行 —— 标签 + 一段多行文本。
       * 编辑:这**一整格**就是本表全部行共用的内容,改一次全表同步(见 RecordSheetPanels 的
       *   footerFieldValue / setFooterFieldValue)。</p>
       *
       * <p>⚠ 数据**仍按行存**在每行的 [不合格应对措施] 列,不另建表头字段。原因:
       *   ① 带入检验单(PanelxList.applyShipPlanItems/applyInspItems)是**逐行**取这一格的;
       *   ② 标准库勾选/规格书自动填充也是逐行写入;
       *   ③ 保存链路按 yj_field 逐行 upsert —— 改存储形态会把这四条链路一起断掉。
       *   故这里是「显示合并、存储逐行」:取第一行非空值显示,写回本表所有行。</p>
       *
       * <p>rowspan/colspan 不参与 grid 计算:它只是表格里的一条 <tr>,不影响报告头与表体的同宽约束。</p>
       */
      footerField: { key: '不合格应对措施', label: '不合格应对措施', rows: 3 },
      // 表尾注(设计 r10 的 B10:H10):totalSpan(dt) = 可见列数 = 6 ⇒ 自动跨满六列
      footerNote: '若规格书有变动提示管控文件需更新' },
      /**
       * 页 1「修订记录」(2026-11-11 用户口径:「这个面板也加一个修订记录 tap 页」)。
       *
       * <p>⚠ 分块键不能用 [表区]:rd_insp_plan_detail **没有** [表区] 物理列
       *   (本面板上面那段注释就是为这个坑写的)⇒ 借用备用列池的 [备用1] 做分块。
       *   备用1 是 nvarchar(1000) 的通用占位列,本面板此前只用了 备用1..20 的 0 行数据,
       *   拿它承担"修订记录"这个标记不冲突。</p>
       * <p>行数按用户同批口径固定为 A4 可打印行数、无数据留空、不给手工加行
       *   (blankRows + fixedRows 两个开关,理由见组装工艺清单那处注释)。</p>
       */
      {
        page: 1,
        pageTitle: '修订记录',
        // 分块键用项目唯一约定的 [表区]（物理列）—— rd_insp_plan_detail 原本没有这一列，
        // 由 tools/migrate-insp-plan-revision-page-20261111.sql 补列 + 登记 yj_field。
        // ⚠ 不能用备用1 之类的替代列：filtervals 测试强制 filterKey 只能是 '表区'，
        //   且必须是该面板的 yj_field label，否则行写不回库。
        filterKey: '表区', filterVal: '修订记录',
        noVariant: true,
        design: { titleSize: 21, titleTop: 24, titleGap: 40, headerH: 44, rowH: 43, fontSize: 16 },
        autoSeqBar: true,
        // 2026-11-11 用户口径:「所有的修订记录 tap 页都要预先设置符合 A4 打印的行数，而不是要自己
        //   一个一个去加，这个是固定下来，没有数据填写就表格空着」。
        //   两个开关必须**都给**:blankRows 预铺空行(只在本表区为空时铺一次,不覆盖已有数据);
        //   fixedRows:true 隐藏 ＋/× 与底部「新增数据记录行」(它只隐藏按钮,本身不产生行)。
        //   18 行 = A4 竖向可用高 ≈848px(rowH 43)向下取整后留一行余量,防溢出到第二页。
        blankRows: 18,
        fixedRows: true,
        cols: [
          { key: '表区', label: '表区', hiddenCol: true },
          // 6 列合计 110+300+180+170+180+120 = 1060 = 本页 grid 合计
          { key: '序号', label: '序号', w: 110, align: 'center' },
          { key: '更改内容', label: '更改内容', w: 300, area: true },
          { key: '更改原因', label: '更改原因', w: 180 },
          { key: '更改时间', label: '更改时间', w: 170 },
          { key: '责任人', label: '责任人', w: 180 },
          { key: '备注', label: '备注', w: 120, area: true },
        ],
      },
    ],
  },

  /**
   * 产品变更申请单(2026-09-21 新增)—— 版式照《副本变更模板(1).xlsx》sheet「KPC变更申请通知单」
   * (YJ-QR-130,走查产物 tools/archive/_walk/src-change-KPC变更申请通知单.txt):
   *   大标题「KPC管控点申请单」/ 一、基础信息 / 二、变更·新增申请事由 / 三、部门评审意见(7 行)
   *   / 三.相关变更 / 四、库存产品处理方式(原料·半成品·成品 各 数量+处理方式)/ 批准。
   * 列网格 = 纸面 B..G 实测列宽(175/324/698/232/332/202,合计 1963),上下竖线自然对齐。
   * 报告头不带信息块(纸面右侧没有密级/适用范围那四格 ⇒ info: [])。
   *
   * 与其它文书面板的三处不同,都是**用户口径**决定的:
   *   ① 部门评审意见的 7 行是**库里预置的行**(建单时后端 ensureChangeDeptRows 铺好),
   *      故该表 fixedRows=true —— 不出 ＋/× 也不出底部"新增数据记录行";
   *      lockKey/lockCols 配合 props.myDeptRows 做**行级只读**:不是本部门的行整行置灰不可编
   *      (服务端 ButtonService.gateChangeDetail 另有强制还原,界面只是先说清楚);
   *   ② 性质 / 变更文件 用 type:'checks' 复选格(存储是顿号分隔文本,不是新字段类型);
   *   ③ 签字/日期 由服务端盖章(填了「变更后内容」才盖),界面上同样只读。
   *
   * 行高与纸宽(2026-10-16 用户口径):
   *   ①「把表头改为可自由编辑的模式而不是固定的,在没有填写数据的时候不要压这么扁,可以适当拉长」
   *      ⇒ 逐行给 `h`(最小行高,内容多了仍自由撑开)、大填写区 `rows ≥ 2`;
   *   ②「看起来怎么那么宽整张表,窄一点,最好是宽比长是 1:1.6」
   *      ⇒ 网格由设计原宽 1963px **等比缩到 1242px**(×0.632),行高相应拉长,
   *         使纸张观感接近竖版(实测渲染宽高比见提交说明 / 探针截图)。
   *      纸宽改的是本配置的 grid 与表格列宽 w,不动设计原表(xlsx 仍是宽的,这里是"版式适配")。
   *   `h`/`rows`/`ro` 由 RecordSheetPanels 的网格行渲染读取(见该组件同名注释)。
   */
  RD_CHANGE: {
    headMode: 'report',
    // 纸面大标题是**印死的表单名**(YJ-QR-130 的 B2),不是每张单各写各的 ⇒ 用 staticTitle
    // (titlePlaceholder 只在没有 staticTitle 时当输入框灰字占位,不落纸)
    //
    // ⚠ 2026-10-16(用户口径)「产品变更信息表的 KPC管控点申请单 这个栏改为可自主编辑的普通文本框,
    //   背景提示词默认为现在的这个,未进行更改则默认背景提示词」⇒ 与产品信息表同一套机制:
    //   titleKey 绑一个字段,编辑态是输入框(灰字提示词 = 现在的标题),值为空时纸上仍回落印
    //   staticTitle(逐字同文)⇒ 不改的老单据观感一字不变。
    //   字段由 tools/migrate-change-title-20261016.sql 建(rd_change_head.[标题] + yj_field 登记)。
    // ⚠ 2026-11-11 用户口径改回**固定**标题:「这个产品变更申请表的表的表头标题固定为产品变更申请表」。
    //   2026-10-16 那轮要求的是"可自由编辑"(见本段上方注释),本轮明确推翻 ⇒ 去掉 titleKey/titleKeyPh,
    //   只留 staticTitle;纸上永远印「产品变更申请表」,不再渲染输入框。
    //   旧单据里若已存过「标题」值,不再上纸(key 未声明 ⇒ 不占格),库列原样保留不删。
    staticTitle: '产品变更申请表',
    titlePlaceholder: 'KPC管控点申请单',
    grid: [111, 205, 441, 147, 210, 128],
    // 右上角编号格(2026-11-11 用户口径「文件编码挪到右上角，替换单据编号，而且是固定的」):
    //   · docnoPrefix 由「单据编号」改为「文件编码」—— 那格印的是**受控表单编号**，不是本单流水号；
    //   · docNoStatic → 该格印**常量**，编辑态/只读态都不出输入框(既有机制，产品信息表/规格书同款)。
    //   本单的单据编号(CHG-…)仍在表体那一行显示，也仍在左侧选单栏与列表页。
    docNoStatic: 'YJ-QR-130',
    head: { title: 2, infoLabel: 1, infoValue: 1, docnoPrefix: '文件编码', docNoKey: '单据编号' },
    info: [],   // 纸面报告头只有公司名 + 编号 + 大标题,没有右侧信息块
    sections: [
      { bar: '一、基础信息', rows: [
        { h: 74, grid: [
          // 2026-11-11:「文件编码」挪到右上角编号格(见上面 docNoStatic / docnoPrefix)，
          //   本行不再重复印它 —— 同一张纸印两处同一个表单编号是冗余。
          //   ⚠ 2026-10-19 那轮让「申请日期」与下一行「性质」左右对齐，靠的是前两格占掉 3 列
          //     (文件编码 label 1 列 + 值 2 列)把日期标签顶到第 4 列；前两格撤掉后对齐的**前提**没了，
          //     若只删不补，整行只剩 3 列、短一截(格子对不齐)。故改为「标签 1 列 + 值 5 列」占满整行
          //     (gridCols = [111,205,441,147,210,128] 合计 1242，1+5 = 6 列不变)。
          { label: '申请日期' },
          { key: '申请日期', span: 5 },
        ]},
        { h: 74, grid: [
          { label: '申请部门' },
          { key: '申请部门', span: 2 },
          { label: '性质' },
          { key: '性质', type: 'checks', single: true, options: ['变更', '新增'], span: 2 },
        ]},
        { h: 74, grid: [
          { label: '产品编码' },
          { key: '产品编号', span: 2 },
          { label: '申请人' },
          // ⚠ 申请人**不能**做只读:本面板不在 docDefaults 的 LOCKED_PERSON 里,后端也没有自动填它
          //   (只有 RD_APPROVAL 的「申请立项人」是流程自动写),yj_field 的 editable=0 与实际用法不符
          //   —— 纸面保持可填,否则这格永远是空的。
          { key: '申请人', span: 2 },
        ]},
        { h: 74, grid: [
          { label: '产品名称' },
          { key: '产品名称', span: 2 },
          { label: '单据编号' },
          // 单据编号是「新增」时后端自动发的号,纸面上只该显示不该改
          // (2026-10-16 用户口径「表头…这个字段怎么能修改了」——同格的 yj_field 本来就是 editable=0)
          { key: '单据编号', span: 2, ro: true },
        ]},
        // 变更类型(2026-09-30 需求 sheet「变更」底部两行:严格变更=按上述六步流程 /
        // 快捷变更=冯总审批):数据键「变更类型」,落库列走备用列池的 备用1
        // (见 tools/migrate-rd-change-kind-2026-09-30.sql);快捷变更在后端
        // **禁止提交会签**(ButtonService.submitSignoff 明确拒绝),直接提交审批即可。
        { h: 74, grid: [
          { label: '变更类型' },
          { key: '变更类型', type: 'select', span: 2 },
          { label: '需会签' },
          { key: '需会签', type: 'checks', single: true, options: ['是', '否'], span: 2 },
        ]},
        // 会签(用户口径第④条):需会签=是 时「提交会签」把会签人点亮。
        // 2026-11-11 用户口径:「会签人字段改为下拉勾选对应的账号，就是人员姓名」
        //   ⇒ 由纯文本输入改成**选人下拉(多选)**:界面显示人员姓名、存库仍是账号。
        //   ⚠ 存库格式不变(顿号分隔的账号串)—— ButtonService.signersOf 按 [,，、;；\s] 切分后
        //     逐账号校验启用状态 / 发通知 / 写 yj_form_approval.operator,改成存姓名会全线失配。
        { h: 74, grid: [
          { label: '会签人' },
          { key: '会签人', span: 5, userPick: true, multiple: true, ph: '点击选择会签人（可多选）' },
        ]},
      ]},
      { bar: '二、变更/新增申请事由', rows: [
        { h: 92, grid: [
          { label: '变更事由' },
          { key: '变更事由', span: 5, area: true, rows: 2, ph: '本次要改什么、为什么改' },
        ]},
        { h: 92, grid: [
          { label: '验证数据' },
          { key: '验证数据', span: 5, area: true, rows: 2, ph: '支持本次变更的验证数据/试验结论' },
        ]},
        // 四个受控文件的勾选(用户口径第②条):勾哪些,生效时就按哪些建下一版草稿
        { h: 74, grid: [
          { label: '变更文件' },
          { key: '变更文件', type: 'checks', span: 5,
            options: ['成型工艺清单', '组装工艺清单', '规格书', '出货检验计划表'],
            // 2026-10-19 用户口径:「勾选哪些面板保存审批之后,就会根据选择的产品编号出现对应的文件跳转入口」。
            // link = 勾选项 → 面板编码。RecordSheetPanels 在**只读态**(审批后)按它把勾选项渲染成可点入口,
            // 点击时用本单「产品编号」去该面板查单据,再开页签(带 ?docNo= 定位)。
            link: {
              '成型工艺清单': 'RD_MOLD_PROC',
              '组装工艺清单': 'RD_ASM_PROC',
              '规格书': 'RD_SPEC_DOC',
              '出货检验计划表': 'RD_INSP_PLAN',
            } },
        ]},
      ]},
    ],
    dataTables: [
      { page: 0, bar: '三、部门评审意见', fixedRows: true, lockKey: '部门', lockCols: ['变更后内容', '备注'],
        filterKey: '表区', filterVal: '部门评审意见',
        // 数据表行的最小行高(2026-10-16 用户口径「没有填写数据的时候不要压这么扁」):
        // 空表时每行只有 ~31px,与纸宽不成比例;纸宽同批由 1963 缩到 1242(见上方注释②)
        rowH: 82,
        cols: [
          { key: '表区', label: '表区', hiddenCol: true },
          { key: '部门', label: '部门', w: 111 },
          { key: '变更后内容', label: '变更/新增申请内容', w: 635, area: true },
          { key: '签字', label: '签字', w: 147 },
          { key: '日期', label: '日期', w: 349 },
        ]},
    ],
    // 尾段行高(2026-10-16 用户口径两轮):
    //   ①「这个位置的格子要大一点…每个格子竖向加长到原来的1.5倍」→ 先按 ×1.5 调(92→138、74→111);
    //   ②「太长了,改短一点取原来的和改后的中间值」→ 落在**原始值与 ×1.5 的中点**:
    //      74 与 111 的中点 = 92;92 与 138 的中点 = 115。
    //   ⚠ 同批修了**渲染侧**的真因:尾段原先走简化渲染,不认 row.grid/row.h,这些行被压成自然行高 31px
    //     (见 RecordSheetPanels.vue「表尾网格行」注释)—— 不改那里,调 h 也不会生效。
    //   ⚠ 「批准」段(批准/签字/日期 + 下方三格手签区)是**纸面手签区,不进单据**:
    //     三个标签格是静态文字,下方三格不带 key ⇒ 渲染成只读文本格(实测可编辑态下 input/textarea 数 = 0),
    //     打印出来就是留给领导手签的空白格。别给它们补 key,补了就真能填了。
    tailSections: [
      // 2026-11-12 用户口径:「还出现了两个三区标题头，应该是有一个四才对」——
      //   本单正文段依次是 一、基础信息 / 二、变更·新增申请事由 / 三、部门评审意见，
      //   这一段理应是**四**。原来写成「三.相关变更」（还是半角点），与三区撞号。
      { page: 0, bar: '四、相关变更', rows: [
        { h: 115, grid: [
          { label: '相关变更' },
          { key: '相关变更', span: 5, area: true, rows: 3, ph: '与哪些文件/工序/在制品相关联' },
        ]},
      ]},
      // 2026-11-11 用户口径:「四五内容区去掉」——
      //   「四、库存产品处理方式」(原料/半成品/成品 各 数量+处理方式)与「五、其它」
      //   (文件管理人/密级/文件使用范围/备注)两段整段删除。
      //   ⚠ 只删**纸面版式**;这些字段的 yj_field 行与物理列原样保留(历史单据的值不丢,
      //     也不影响列表/导出),不再出现在这张纸上。要恢复就按原样把两段加回来。
      // 批准行:纸面 B24:C24=批准 + D24:G24 签字区(留白手签)——手签行也得留够高度
      { page: 0, bar: '批准', rows: [
        { h: 92, grid: [
          { label: '批准', span: 2 },
          { label: '签字', span: 2 },
          { label: '日期', span: 2 },
        ]},
        // 下方三格 = 审批通过时**自动回填**的批准人/签字/日期(2026-11-11 用户口径):
        //   「审批的时候弹出弹窗，审批人可以进行批准，还有签字，把信息回填进这里面，还有日期，
        //     …保存之后该单据可见内容，打印出来也是有数据的」
        //   · 三个字段由 migrate-rd-change-approval-sign-20261111.sql 登记在 备用2/3/4，
        //     yj_field.editable=0；纸面再标 ro:true ⇒ 无论如何都只渲染纯文本，人手改不进来。
        //   · 真源只有「审批通过」这一条路径（ButtonService 的 RD_CHANGE 分支负责写）。
        //   ⚠ 原来这三格**不带 key**（纯手签留白）。改成带 key 是为了把审批结果落库并打印出来。
        { h: 92, grid: [
          { key: '批准人', span: 2, ro: true },
          { key: '批准签字', span: 2, ro: true },
          { key: '批准日期', span: 2, ro: true },
        ]},
      ]},
    ],
  },

  // 【已删除】QC_FIN_SPEC 成品检验规范(2026-10-09 建的「8 份受控文件归纳成的统一文档格式」四页纸面配置)
  //   —— 2026-10-16 用户口径「删除当前成型检验单和切炭检验单,以及成品检验规范」,面板与
  //   qc_fin_spec_head/_detail 已整体下架(tools/migrate-drop-qc-mold-cut-finspec-20261016.sql),
  //   配置留着也无人取用(面板不存在 ⇒ 这条分支永远进不来),故随面板一并移除。
  //   成品检验的纸面能力现由「组装成品检验单 QC_ASM_INSP」承接(报表 qc_asm_insp.jrxml)。

  // ───────────────────────────────────────────────────────────────────────────
  // 归档式(archive)面板 —— 与上面 17 张「纸面记录表」是**两套渲染路径**
  //
  // 上面 17 张:`yj_panel.mode='doc'`,走本文件 + RecordSheetPanels.vue 的纸面复刻。
  // 下面 2 张:`yj_panel.mode='archive'`,按设计走 PanelxList.vue 的**整表档案**路径
  //   (一行一记录、saveArchive 整表 upsert、修改闭环 rearchive 审批)。
  //
  // ⚠ 那为什么还登记在这里?——**因为数据键契约必须有人守**。
  //   无论走哪条渲染路径,前端行模型都是 `{ [label]: value }`,配置/映射里的键
  //   一旦与活库 `yj_field.label` 分叉,就是**静默丢值**(见本文件头 :13-15 与
  //   recordSheetConfigs.keys.test.js :503-520 的四次事故)。
  //   本目录的 recordSheetConfigs.livedb.test.js 直接查活库守这两个面板的键,
  //   而它是**按 ARCHIVE_PANELS 名单**遍历的,所以面板必须登记进本对象。
  //
  // ⚠ 实测范围:RD_ 命名空间下 mode='archive' **只有这 2 张**。
  //   全库 archive 共 36 张(清单见 docs/development 系统通用设计-重提炼.md 证据),
  //   其余 34 张(INV/EMP/WH/… )不在 RD 命名空间、也不走本文件,别把名单扩错。
  //
  // ⚠ 下面每个 `key` 都必须等于活库该字段的**当前 label**;label 与 col_name 实测相同,
  //   所以这里看不出分叉,但**改活库 label 就是改数据键**,改完必须回来改这里,
  //   否则 recordSheetConfigs.livedb.test.js 会红(这是设计意图,不是误报)。
  // ───────────────────────────────────────────────────────────────────────────

  // 共享文件库 —— 单文件附件表。yj_panel: head_table=yj_share_file, detail_key=items, page_size=20
  // 字段只有 1 个(place='header', data_type='附件'),没有明细列 ⇒ 不是纸面复刻,是"每个记录挂一个文件"。
  RD_SHARE_FILE: {
    titlePlaceholder: '共享文件库',
    head: { docnoPrefix: false },
    sections: [
      { bar: '文件', rows: [
        // 附件单元格:与 RD_SPEC_DOC 的「客户图纸或规格书」同一控件(type:'file')
        { pairs: [
          { label: '文件', key: '文件', type: 'file', vspan: 3 },
        ]},
      ]},
    ],
    dataTables: [],
  },

}
