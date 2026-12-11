// 一次性补词条(2026-12-11 工单物料表):只是给 en.js / ja.js 的 biz 段追加两条
import { readFileSync, writeFileSync } from 'node:fs'

const files = {
  en: {
    path: 'D:/workspace/yinjia/frontend/src/i18n/locales/en.js',
    after: "    '这张工单有多行,请点下面任意一行': 'This work order has several lines; tap one of them below',",
    add: [
      "    '没有可用的打印电脑': 'No print PC available',",
      "    '也可到电脑端「工单物料表」出纸': 'You can also print it from the PC page \"Work Order Material Sheet\"',",
    ],
  },
  ja: {
    path: 'D:/workspace/yinjia/frontend/src/i18n/locales/ja.js',
    after: "    '这张工单有多行,请点下面任意一行': 'この工単は複数行あります。下のいずれかをタップしてください',",
    add: [
      "    '没有可用的打印电脑': '利用可能な印刷PCがありません',",
      "    '也可到电脑端「工单物料表」出纸': 'PC の「工単部品表」からも印刷できます',",
    ],
  },
}

for (const [loc, cfg] of Object.entries(files)) {
  const text = readFileSync(cfg.path, 'utf8')
  if (text.includes(cfg.add[0].trim())) { console.log(loc, 'already patched'); continue }
  if (!text.includes(cfg.after)) { console.log(loc, 'ANCHOR MISSING'); continue }
  const out = text.replace(cfg.after, [cfg.after, ...cfg.add].join('\n'))
  writeFileSync(cfg.path, out, 'utf8')
  console.log(loc, 'patched')
}
