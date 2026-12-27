// 单据页只记录一项新物料。测试项目可增删，汇总页从当前品质面板读取表头。
const grid = [72, 144, 180, 180, 190, 112, 178]
const infoGrid = [110, 242, 110, 242, 110, 242]
const summary = [
  { label: '序号', seq: true, w: 44, align: 'center' },
  { label: '单据编号', keys: ['单据编号', '编号', '单号'], w: 142 },
  { label: '单据日期', key: '单据日期', type: 'date', w: 92 },
  { label: '申请人', key: '申请人', w: 70 },
  { label: '供应商名称', key: '供应商名称', w: 114 },
  { label: '拟用物料编码', key: '拟用物料编码', w: 96 },
  { label: '物料名称', key: '物料名称', w: 114 },
  { label: '规格型号', key: '规格型号', w: 92 },
  { label: '测试负责人', key: '测试负责人', w: 80 },
  { label: '测试日期', key: '测试日期', type: 'date', w: 92 },
  { label: '评估结论', key: '评估结论', type: 'enum', w: 74 },
  { label: '单据状态', key: '单据状态', type: 'enum', w: 74 },
]

export const qcMaterialTestSheet = {
  headMode: 'report',
  grid,
  head: { title: 5, infoLabel: 1, infoValue: 1, noSpan: 2, noGapSpan: 2, docNoKey: '单据编号', docnoPrefix: '单据编号' },
  info: [
    { label: '单据日期', key: '单据日期', type: 'date' },
    { label: '申请人', key: '申请人', type: 'text', max: 100 },
    { label: '紧急程度', key: '紧急程度', type: 'enum' },
  ],
  pages: [
    { title: '新物料委托测试单', staticTitle: '新物料委托测试单', grid, showHead: true },
    {
      title: '委托测试汇总表', grid: summary.map((c) => c.w), showHead: false,
      ledger: { title: '委托测试汇总表', cols: summary, emptyText: '暂无委托测试单' },
    },
  ],
  sections: [{
    bar: '采购送样信息', cols: infoGrid,
    rows: [
      { grid: [
        { label: '物料名称' }, { key: '物料名称', area: true, max: 200 },
        { label: '规格型号' }, { key: '规格型号', area: true, max: 200 },
        { label: '拟用物料编码' }, { key: '拟用物料编码', max: 100, ph: '尚未建档可留空' },
      ] },
      { grid: [
        { label: '供应商名称' }, { key: '供应商名称', area: true, max: 200 },
        { label: '样品数量' }, { key: '样品数量', type: 'decimal' },
        { label: '样品单位' }, { key: '样品单位', max: 30 },
      ] },
      { grid: [
        { label: '测试目的' }, { key: '测试目的', area: true, span: 3, rows: 2 },
        { label: '期望完成日期' }, { key: '期望完成日期', type: 'date' },
      ] },
    ],
  }],
  dataTables: [{
    cols: [
      { key: '行号', label: '序号', seq: true },
      { key: '测试项目', label: '测试项目', group: '测试要求', area: true, max: 200 },
      { key: '测试方法', label: '测试方法', group: '测试要求', area: true, max: 2000 },
      { key: '测试标准', label: '测试标准', group: '测试要求', area: true, max: 2000 },
      { key: '测试结果', label: '测试结果', group: '品质测试记录', area: true, max: 2000 },
      { key: '单项判定', label: '单项判定', group: '品质测试记录', type: 'enum' },
      { key: '备注', label: '备注', area: true, max: 2000 },
    ],
  }],
  tailSections: [{
    bar: '品质评估', cols: infoGrid,
    rows: [
      { grid: [
        { label: '测试负责人' }, { key: '测试负责人', max: 100 },
        { label: '测试日期' }, { key: '测试日期', type: 'date' },
        { label: '评估结论' }, { key: '评估结论', type: 'enum' },
      ] },
      { grid: [{ label: '评估意见' }, { key: '评估意见', area: true, rows: 3, span: 5 }] },
    ],
  }],
}
