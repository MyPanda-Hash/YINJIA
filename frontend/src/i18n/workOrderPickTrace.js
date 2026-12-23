const labels = [
  ['工单追溯加载失败', 'Could not load work order trace', '製造指図の履歴を読み込めませんでした'],
  ['下表列出出库单明细。未注明工单行号的历史单据按整单显示。',
    'The table lists issue lines. Older documents without a work order line number apply to the whole order.',
    '出庫伝票の明細を表示します。行番号のない旧伝票は製造指図全体に適用されます。'],
  ['暂无领料申请或收发记录', 'No requests, issues or returns yet', '払出申請・払出・返却の記録はありません'],
  ['点击物料行查看申请、发料和退料明细。实发含待审发料，已退只计已审核退料。',
    'Click a material row to see its requests, issues and returns. Issued includes pending issues. Returned counts only approved returns.',
    '資材行をクリックすると申請・払出・返却明細を確認できます。払出数には承認待ちを含み、返却数は承認済みのみを集計します。'],
  ['待发按每批申请分别计算，手工结单后不再待发，退料不增加待发数量。',
    'Quantities due are calculated separately for each request. Closing a request clears its balance. Returns do not increase the quantity due.',
    '未払出数は申請ごとに計算します。手動で締めた申請の残数は含みません。返却しても未払出数は増えません。'],
  ['实发数量', 'Issued', '払出数'],
  ['已退数量', 'Returned', '返却済数'],
  ['已结未发 {n}', '{n} unissued at close', '締め時未払出 {n}'],
  ['未分类', 'Unclassified', '未分類'],
  ['含待审 {n}', 'Includes {n} pending', 'うち承認待ち {n}'],
  ['另有 {n} 待审', '{n} more pending', '別途承認待ち {n}'],
  ['批次与轮次', 'Batch and round', 'バッチ・回次'],
  ['仓库及批号', 'Warehouse and lot number', '倉庫とロット番号'],
  ['发料', 'Issue', '払出'],
  ['申请记录 #{n}', 'Request #{n}', '申請記録 #{n}'],
  ['来源领料单号', 'Source issue', '元の払出番号'],
  ['替代物料', 'Substitute', '代替材料'],
  ['查看申请、发料和退料明细', 'View requests, issues and returns', '申請・払出・返却明細を表示'],
  ['暂无过程明细', 'No activity recorded', '明細はありません'],
]

export const en = Object.fromEntries(labels.map(([key, value]) => [key, value]))
export const ja = {
  ...Object.fromEntries(labels.map(([key, , value]) => [key, value])),
  领料数据: '払出明細',
  暂无领料: '払出記録はありません',
}
