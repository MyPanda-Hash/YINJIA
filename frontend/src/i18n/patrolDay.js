export const patrolDayEn = {
  '已核对全部巡线记录，确认提交整单审批？': 'Have you reviewed all entries? Submit the entire inspection for approval?',
  '巡线单状态或内容已变化，请刷新后核对': 'The inspection status or content changed. Refresh and review it.',
  '已打开当天巡线单': 'Opened the existing inspection for today',
  '巡线单已有记录，已保留': 'The inspection already has entries and was kept.',
  '巡线单已更新，请刷新并核对全部记录后重新提交': 'The inspection changed. Refresh and review all entries before submitting again.',
  '该日期已有巡线单，请打开原单核对': 'An inspection exists for this date. Open it to review the entries.',
  '当天已有多张巡线单，请先在电脑端核对': 'Several inspections exist for this date. Review them on desktop first.',
  '巡线单已送审、关闭或不存在，请刷新后核对': 'The inspection was submitted, closed or removed. Refresh and check it.',
  '手机巡线记录有更新或缺失，请刷新后核对全部记录': 'Mobile entries have changed or are missing. Refresh and review all entries.',
  '含手机记录的巡线单不能更换日期': 'The date cannot be changed on an inspection with mobile entries.',
  '请填写有效的巡线日期': 'Enter a valid inspection date.',
  '巡线明细不属于当前单据，请刷新': 'An entry belongs to another inspection. Refresh the page.',
  '巡线明细重复，请刷新': 'Duplicate inspection entries. Refresh the page.',
}

export const patrolDayJa = {
  '已核对全部巡线记录，确认提交整单审批？': '巡回記録をすべて確認しましたか？検査票全体を承認申請しますか？',
  '巡线单状态或内容已变化，请刷新后核对': '巡回検査票の状態または内容が変更されました。更新して確認してください。',
  '已打开当天巡线单': '本日の巡回検査票を開きました',
  '巡线单已有记录，已保留': '記録があるため巡回検査票を残しました。',
  '巡线单已更新，请刷新并核对全部记录后重新提交': '巡回検査票が更新されました。再読み込みし、全記録を確認してから再提出してください。',
  '该日期已有巡线单，请打开原单核对': 'この日付の巡回検査票が既にあります。元の検査票を開いて確認してください。',
  '当天已有多张巡线单，请先在电脑端核对': 'この日付の巡回検査票が複数あります。先にパソコンで確認してください。',
  '巡线单已送审、关闭或不存在，请刷新后核对': '巡回検査票は提出済み、終了済み、または削除済みです。再読み込みして確認してください。',
  '手机巡线记录有更新或缺失，请刷新后核对全部记录': 'モバイルの巡回記録に更新または欠落があります。再読み込みして全記録を確認してください。',
  '含手机记录的巡线单不能更换日期': 'モバイルの記録を含む巡回検査票の日付は変更できません。',
  '请填写有效的巡线日期': '有効な巡回検査日を入力してください。',
  '巡线明细不属于当前单据，请刷新': '別の巡回検査票の明細です。再読み込みしてください。',
  '巡线明细重复，请刷新': '巡回記録が重複しています。再読み込みしてください。',
}

// 仅翻译已登记的固定提示，保留服务端返回的单号等业务信息。
export const patrolError = (message, tt) => Object.hasOwn(patrolDayEn, message) ? tt(message) : message
