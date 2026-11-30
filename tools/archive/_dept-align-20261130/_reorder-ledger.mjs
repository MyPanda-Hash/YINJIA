// 一次性:把末尾两条按编号排好(82 在前、83 在后),只动这两块
import { readFileSync, writeFileSync } from 'node:fs';
const p = 'D:/YINJIA-main/deploy/部署台账.md';
const text = readFileSync(p, 'utf8');

const h83 = '## 83 · 2026-11-30 17:51';
const h82 = '## 82 · 2026-11-30 17:46';
const myStart = text.indexOf(h83);
const theirStart = text.indexOf(h82);
if (myStart < 0 || theirStart < 0 || theirStart < myStart) throw new Error(`定位失败 ${myStart} ${theirStart}`);
const sep = text.indexOf(`\n---\n\n${h82}`);
if (sep < 0) throw new Error('没找到 #83 与 #82 之间的分隔线');

const pre = text.slice(0, myStart);            // 直到 #83 前的 "---\n\n"
const block83 = text.slice(myStart, sep).trimEnd();
const block82 = text.slice(theirStart).trimEnd();

const out = `${pre}${block82}\n\n---\n\n${block83}\n`;
writeFileSync(p, out, 'utf8');
console.log('ok', { before: text.split('\n').length, after: out.split('\n').length });
