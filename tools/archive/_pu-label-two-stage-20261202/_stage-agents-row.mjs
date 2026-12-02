/**
 * _stage-agents-row.mjs — 只把「打印材料码两段式」这一行 index 行进 git 暂存区(2026-12-02)
 *
 * 为什么要这么绕:工作区里有**另一个会话未提交的** AGENTS.md 改动(出货单 2026-12-03 那行的改写)。
 * `git add AGENTS.md` 会把别人的 hunk 一起塞进我的提交(违反 AGENTS §2.7 单任务单提交 / §5⑦ 只搬自己的 hunk)。
 * 做法:暂存区放「HEAD + 我这一行」,工作区放「HEAD + 他那行 + 我这一行」⇒ 提交后他的改动仍是未暂存。
 *
 * 用法(仓库根): node tools/archive/_pu-label-two-stage-20261202/_stage-agents-row.mjs
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const FILE = 'AGENTS.md'
const ROW = '| 打印材料码「两段式打码」(**2026-12-02**:弹窗**不给填批次号**、生产日期**自动当天**;'
  + '供应商先打的那张卡面「批次」留空手写、二维码只有"公司代码@物料编码"两段;'
  + '生单定号后回「已生单可补打」再打一次才带批次号。卡面顺序用 `prodDateFirst` 把生产日期调到批次**上面**'
  + '(批次留空=手写横线);后端 `PuLabelService.print` 常规行**允许空批次**(补登行仍必须自带号),'
  + '`PushGenerateHandler` 空批次不进「一张单一个批次号」比对) | `docs/development/打印材料码-两段式打码-20261202.md` |\n'

/** 插入锚点:紧跟「混料记录」那一行(表格最后一条已登记的索引) */
const ANCHOR = '| **混料记录改成「单据式列表」**'

const head = execFileSync('git', ['show', 'HEAD:' + FILE], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 })
  .toString('utf8')
const work = readFileSync(FILE, 'utf8')

function withRow(text, label) {
  if (text.includes(ROW.slice(0, 40))) return text          // 幂等:已经加过
  const lines = text.split('\n')
  const idx = lines.findIndex((l) => l.startsWith(ANCHOR))
  if (idx < 0) throw new Error(label + ': 找不到锚点行')
  // 该行可能是表格最后一行 —— 插在它后面
  lines.splice(idx + 1, 0, ROW.replace(/\n$/, ''))
  return lines.join('\n')
}

const headPlusMine = withRow(head, 'HEAD')
const workPlusMine = withRow(work, 'work')

// ① 先把「HEAD + 我这一行」写进工作区并暂存
writeFileSync(FILE, headPlusMine, 'utf8')
execFileSync('git', ['add', FILE], { stdio: 'inherit' })
// ② 再把「他那行 + 我这一行」放回工作区(他的改动继续以未暂存形式存在)
writeFileSync(FILE, workPlusMine, 'utf8')

console.log('[staged] AGENTS.md = HEAD + 我的索引行')
console.log('[worktree] AGENTS.md = 他的改动 + 我的索引行(他的仍未暂存)')
