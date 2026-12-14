/**
 * libPlacement.js —— 「从标准库勾选」的**行落位**算法（纯函数，可单测）。
 *
 * <p>【用户口径 2026-10-30】「我可以直接选到这个位置，然后再从标准库引用……它就可以弹出在这个位置，
 * 就是先填充上边的新增空白栏」⇒ 勾选出来的行不许一律 push 到末尾，而要落在**用户点过的那一行**附近。</p>
 *
 * <p>【2026-12-10 修】规格书「检验项目及标准」页：落点定在**序号 3 的空白行**、一次勾两项
 * （除铅性能测试 + 重量·出货重量）时，**第二个勾选项飞到了表格最上面**（序号 1），把「重量」拆成了
 * 两个组。根因两条，都在本函数：</p>
 * <ol>
 *   <li>填空行用 `arr[i] = { ...arr[i], ...newRows[k] }` **替换了元素对象** ⇒ 锚点行（`rows[at]`）
 *       在填空行那一刻就脱离了数组，事后再 `arr.indexOf(rows[at])` 只能拿到 -1；</li>
 *   <li>插入位写的是 `Math.max(0, arr.indexOf(...))` ⇒ 把 -1 **夹成了 0**，于是剩余行插到第 0 行之前
 *       = 表格最上面（后面的 `pos < 0 ? arr.length : pos` 防御因此永远不生效）。</li>
 * </ol>
 * <p>现在：① 填空行改**原地合并**（`Object.assign`），行对象身份不变；② 锚点下标在填槽**之前**取好；
 * ③ 锚点确实找不到（行被删/被整批替换）时**退回末尾追加**，绝不回到表头。</p>
 *
 * <p>【2026-12-14 修·勾选顺序】用户口径：「我先选的初始黑水测试，后选的浸泡黑水及颗粒物，结果颗粒物这个
 * 跑上面了，不应该是按勾选顺序吗？」根因只剩插入位：落点定在空白行、每次勾两项时，第 1 项填进空白行，
 * 第 2 项仍按老口径插到锚点**之前** —— 而锚点就是刚被填上的那一行 ⇒ 顺序颠倒。现改为：**填过空白行就
 * 顺接在最后一个被填的行之后**；一行都没填（落点不是空白行）才保持"插到落点之前"。</p>
 *
 * <p>⚠ 契约：**就地修改 `arr`**（明细数组本身），`rows` 是它的过滤副本（`rowsOf(dt)`，元素同一批对象）。
 *    `at` = 用户点过的那一行在 `rows` 里的下标，-1/越界 = 没点过 ⇒ 追加到末尾。</p>
 */

/** 空白行判据：检验项目 / 检验子项 / 检验要求 三格都空（与「＋ 新增数据记录行」产出的空行一致） */
export function isBlankSheetRow(r) {
  return !String(r?.['检验项目'] ?? '').trim()
    && !String(r?.['检验子项'] ?? '').trim()
    && !String(r?.['检验要求'] ?? '').trim()
}

/**
 * 把 `newRows` 落到 `arr` 里。
 *
 * <p>三步（顺序不能换）：</p>
 * <ol>
 *   <li>从落点往上收集空白行（按行序），先把它们**原地**填掉（保住 表区 等其它列）；</li>
 *   <li>剩下的行：填过空白行就顺接在**最后一个被填的行之后**（保证勾选顺序），否则插到落点行**之前**；</li>
 *   <li>没点过行 / 锚点失效 ⇒ 追加到末尾。</li>
 * </ol>
 *
 * @param {Array<object>} arr      明细数组（会被就地修改）
 * @param {Array<object>} rows     `arr` 的过滤副本，元素引用同一批对象
 * @param {number} at              落点在 `rows` 里的下标（-1 = 没点过）
 * @param {Array<object>} newRows  勾选出来的行（按勾选顺序）
 * @param {(r: object) => boolean} [blankRow] 空白行判据（默认 isBlankSheetRow）
 * @returns {{filled: number, insertedAt: number| null}} 填了几个空行、剩余行插到了哪个下标（null = 没插）
 */
export function placePickedRows(arr, rows, at, newRows, blankRow = isBlankSheetRow) {
  const info = { filled: 0, insertedAt: null }
  if (!Array.isArray(arr) || !newRows || !newRows.length) return info
  const list = Array.isArray(rows) ? rows : []
  // 没点过行时上游给的是 -1;但 null / '' / undefined 不许被 Number() 悄悄变成 0（0 是「第一行」）
  const anchor = Number(at)
  const validAt = at !== null && at !== undefined && at !== ''
    && Number.isInteger(anchor) && anchor >= 0 && anchor < list.length
  // ① 锚点下标**必须先算**：下面填空行会把元素对象换掉（旧对象离开数组），事后再 indexOf 只有 -1。
  const anchorIdx = validAt ? arr.indexOf(list[anchor]) : -1
  const slots = []
  if (validAt) {
    for (let i = anchor; i >= 0; i--) {
      const idx = arr.indexOf(list[i])
      if (idx >= 0 && blankRow(list[i])) slots.push(idx)
    }
    slots.reverse()          // 按行序从前到后填
  }
  // ② 原地合并（不许 `arr[i] = {...}`：换对象会让锚点/其它引用失效）
  let k = 0
  for (; k < newRows.length && k < slots.length; k++) {
    Object.assign(arr[slots[k]], newRows[k])
    info.filled++
  }
  const rest = newRows.slice(k)
  if (rest.length) {
    // ③ 插入位（2026-12-14 修）：
    //    · **填过空白行** ⇒ 剩余行顺接在**最后一个被填的行之后**。锚点往往正是刚被填上的那一行，
    //      插到它前面就是"后勾的跑到先勾的上面"：用户 2026-12-14 报障「先勾初始黑水测试、
    //      后勾浸泡黑水及颗粒物，结果颗粒物跑到上面了，不应该是按勾选顺序吗」就是这个。
    //    · **一行空白都没填**（落点不是空白行）⇒ 保持老口径：插到落点行之前。
    //    · 锚点没了 ⇒ 追加末尾。**不许**把 -1 当 0 塞表头。
    const pos = k > 0 ? slots[k - 1] + 1 : (anchorIdx >= 0 ? anchorIdx : arr.length)
    arr.splice(pos, 0, ...rest)
    info.insertedAt = pos
  }
  return info
}
