// 一次性修正:tt() 会把含「 / 」的文案按分隔符**拆段翻译**(见 i18n/index.js),长句里有
// 「组装 / 混料」这种组合就会被拆成翻不出的碎片 ⇒ 长句改成不用「 / 」的写法;
// 短的两个词(扫工单码 / 输工单号)则补上**段词条**,让它拆完还能翻出来。
import { readFileSync, writeFileSync } from 'node:fs'

const pages = {
  desktop: 'D:/workspace/yinjia/frontend/src/views/modules/plan/WoBomSheet.vue',
  mobile: 'D:/workspace/yinjia/frontend/src/views/mobile/MobileWoBomSheet.vue',
}

const pairs = [
  ['按工单号查行 → 选一行 → 切「组装 / 混料」→ 预览 → 打印', '按工单号查行 → 选一行 → 切「组装」「混料」→ 预览 → 打印'],
  ['扫工单码 / 输工单号', '扫工单码或输工单号'],
  ['扫工单码 → 选产品行 → 选「组装物料表 / 混料物料表」→ 预览 → 打印', '扫工单码 → 选产品行 → 选「组装物料表」「混料物料表」→ 预览 → 打印'],
]

for (const [name, path] of Object.entries(pages)) {
  let text = readFileSync(path, 'utf8')
  let changed = 0
  for (const [from, to] of pairs) {
    if (text.includes(from)) { text = text.split(from).join(to); changed++ }
  }
  writeFileSync(path, text, 'utf8')
  console.log(name, 'replaced', changed)
}

// 本地化文件:去掉三条「含 / 的整句」词条,换成新句 + 两条段词条
const locs = {
  en: {
    path: 'D:/workspace/yinjia/frontend/src/i18n/locales/en.js',
    drop: [
      "    '按工单号查行 → 选一行 → 切「组装 / 混料」→ 预览 → 打印': 'Find the line by work order no. → pick one → switch \"Assembly / Mixing\" → preview → print',\n",
      "    '扫工单码 / 输工单号': 'Scan work order code / enter work order no.',\n",
      "    '扫工单码 → 选产品行 → 选「组装物料表 / 混料物料表」→ 预览 → 打印': 'Scan the work order code → pick the product line → choose \"Assembly sheet / Mixing sheet\" → preview → print',\n",
    ],
    add: [
      "    '按工单号查行 → 选一行 → 切「组装」「混料」→ 预览 → 打印': 'Find the line by work order no. → pick one → switch \"Assembly\" / \"Mixing\" → preview → print',",
      "    '扫工单码 → 选产品行 → 选「组装物料表」「混料物料表」→ 预览 → 打印': 'Scan the work order code → pick the product line → choose \"Assembly sheet\" / \"Mixing sheet\" → preview → print',",
      "    '扫工单码或输工单号': 'Scan work order code or enter work order no.',",
    ],
  },
  ja: {
    path: 'D:/workspace/yinjia/frontend/src/i18n/locales/ja.js',
    drop: [
      "    '按工单号查行 → 选一行 → 切「组装 / 混料」→ 预览 → 打印': '工単番号で行を検索 → 1行選択 → 「組立 / 混練」を切替 → プレビュー → 印刷',\n",
      "    '扫工单码 / 输工单号': '工単コードをスキャン / 工単番号を入力',\n",
      "    '扫工单码 → 选产品行 → 选「组装物料表 / 混料物料表」→ 预览 → 打印': '工単コードをスキャン → 製品行を選択 → 「組立部品表 / 混練部品表」を選択 → プレビュー → 印刷',\n",
    ],
    add: [
      "    '按工单号查行 → 选一行 → 切「组装」「混料」→ 预览 → 打印': '工単番号で行を検索 → 1行選択 → 「組立」「混練」を切替 → プレビュー → 印刷',",
      "    '扫工单码 → 选产品行 → 选「组装物料表」「混料物料表」→ 预览 → 打印': '工単コードをスキャン → 製品行を選択 → 「組立部品表」「混練部品表」を選択 → プレビュー → 印刷',",
      "    '扫工单码或输工单号': '工単コードまたは工単番号を入力',",
    ],
  },
}

for (const [loc, cfg] of Object.entries(locs)) {
  let text = readFileSync(cfg.path, 'utf8')
  for (const d of cfg.drop) text = text.split(d).join('')
  const anchor = "    '也可到电脑端「工单物料表」出纸':"
  const idx = text.indexOf(anchor)
  if (idx < 0) { console.log(loc, 'ANCHOR MISSING'); continue }
  const end = text.indexOf('\n', idx) + 1
  text = text.slice(0, end) + cfg.add.join('\n') + '\n' + text.slice(end)
  writeFileSync(cfg.path, text, 'utf8')
  console.log(loc, 'patched')
}
