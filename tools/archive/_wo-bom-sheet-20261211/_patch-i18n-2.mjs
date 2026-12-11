// 补两条:手机页副标题(54 条里唯一缺的那条)
import { readFileSync, writeFileSync } from 'node:fs'

const files = {
  en: {
    path: 'D:/workspace/yinjia/frontend/src/i18n/locales/en.js',
    after: "    '也可到电脑端「工单物料表」出纸': 'You can also print it from the PC page \"Work Order Material Sheet\"',",
    add: [
      "    '扫工单码 → 选产品行 → 选「组装物料表 / 混料物料表」→ 预览 → 打印': 'Scan the work order code → pick the product line → choose \"Assembly sheet / Mixing sheet\" → preview → print',",
    ],
  },
  ja: {
    path: 'D:/workspace/yinjia/frontend/src/i18n/locales/ja.js',
    after: "    '也可到电脑端「工单物料表」出纸': 'PC の「工単部品表」からも印刷できます',",
    add: [
      "    '扫工单码 → 选产品行 → 选「组装物料表 / 混料物料表」→ 预览 → 打印': '工単コードをスキャン → 製品行を選択 → 「組立部品表 / 混練部品表」を選択 → プレビュー → 印刷',",
    ],
  },
}

for (const [loc, cfg] of Object.entries(files)) {
  const text = readFileSync(cfg.path, 'utf8')
  if (text.includes(cfg.add[0].trim())) { console.log(loc, 'already'); continue }
  if (!text.includes(cfg.after)) { console.log(loc, 'ANCHOR MISSING'); continue }
  writeFileSync(cfg.path, text.replace(cfg.after, [cfg.after, ...cfg.add].join('\n')), 'utf8')
  console.log(loc, 'patched')
}
