/**
 * 弹窗问「未打印量:合并 还是 另取新号」—— 两个生单对话框(分批送料 / 统一生单)共用一份。
 *
 * <p>用户口径(2026-12-16):
 * <blockquote>「未打印量不是自动生号提示与打印的不一样,而是**询问合并还是重新取号**」</blockquote>
 *
 * <p>检测在 {@link module:./unprintedBatchMerge}(纯函数、有单测),这里只负责**问**并把答案变成
 * 「要合并的那几行」交给后端(`mergeUnprintedKeys` → `PushGenerateHandler.applyUnprintedMerge`)。
 *
 * <p>三种回答:
 * <ul>
 *   <li><b>合并</b> —— 未打印量并进已打印那一行,数量相加、沿用标签上的批次号;</li>
 *   <li><b>另取新号</b> —— 未打印量单独一行,按「物料 + 当天」现取新号;</li>
 *   <li><b>叉掉 / 返回调整</b> —— 返回 null,本次**不生单**(让用户回去改勾选)。</li>
 * </ul>
 *
 * @param {object} p
 * @param {Array}  p.lines      该单据全部行(未打印层 + 已打印隔离行混在一起也认,按行键里的 `@` 区分)
 * @param {Set|Array} p.picked  勾选的行键
 * @param {object} p.qtyOf      本次数量
 * @param {string} [p.where]    消息前缀(批量生单时说明是哪张来源单)
 * @returns {Promise<string[]|null>} 要合并的未打印行键;null = 用户放弃本次生单
 */
import { ElMessageBox } from 'element-plus'
import { tt } from '@/i18n'
import { unprintedMergeChoices } from './unprintedBatchMerge'

export async function askUnprintedMerge({ lines = [], picked = [], qtyOf = {}, where = '' } = {}) {
  const ch = unprintedMergeChoices(lines, picked, qtyOf)
  if (!ch.single.length && !ch.multi.length) return []      // 没有冲突:不打扰用户
  const who = (list) => list
    .map((c) => `#${c.行号 ?? ''}${c.物料编码 ? `(${c.物料编码})` : ''} ${c.qty}`)
    .join('  ')
  const head = where ? `${where}　` : ''
  const mergeKeys = []
  if (ch.single.length) {
    const batches = [...new Set(ch.single.map((c) => c.batch))].join('、')
    try {
      await ElMessageBox.confirm(
        `${head}${who(ch.single)}　${tt('同一订单行已勾选已打印批次号')} ${batches}。`
        + tt('合并：未打印量与已打印量合成一行、沿用该批次号；另取新号：未打印量单独一行，按当天新取一个批次号。'),
        tt('未打印数量怎么处理？'),
        {
          confirmButtonText: tt('合并（沿用已打印批次号）'),
          cancelButtonText: tt('另取新号（单独一行）'),
          type: 'warning',
          distinguishCancelAndClose: true,
        })
      mergeKeys.push(...ch.single.map((c) => c.lineKey))
    } catch (a) {
      if (a === 'close') return null                        // 叉掉 = 这次不生单
    }
  }
  if (ch.multi.length) {
    const batches = [...new Set(ch.multi.flatMap((c) => c.batches || []))].join('、')
    try {
      await ElMessageBox.confirm(
        `${head}${who(ch.multi)}　${tt('同一订单行勾选了多个已打印批次号')}(${batches})，`
        + tt('未打印数量无法合并，将按当天另取新号、单独一行。'),
        tt('未打印数量的批次号'),
        { confirmButtonText: tt('继续生单'), cancelButtonText: tt('返回调整'), type: 'warning' })
    } catch { return null }
  }
  return mergeKeys
}
