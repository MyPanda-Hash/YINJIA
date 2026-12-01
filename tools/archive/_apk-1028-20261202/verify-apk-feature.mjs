// 一次性取证:1.0.28 包里是否真带上了本版的三件手机扫码改动(2026-12-02)
// 用法:node tools/archive/_apk-1028-20261202/verify-apk-feature.mjs [apk路径]
//
// 本版改动(两批提交,均已在 HEAD):
//   ① 生成工单领料/退料单:扫工单码先选「组装领料 / 混料领料」,只建选中的那一种
//   ② 物料码里的批号/数量显示 + 连带仓库(ScanCodeInfo 信息条)
//   ③ 扫到的那批这次不领 ⇒ 标黄(skippedScanned)
//
// 入口 chunk 名从 index.html 里读,不写死(每次重打都会换 hash)。
import fs from 'node:fs';
import zlib from 'node:zlib';

const APK = process.argv[2] || 'android/dist/yinjia-mes-1.0.28.apk';
const apk = fs.readFileSync(APK);

let eocd = -1;
for (let i = apk.length - 22; i >= Math.max(0, apk.length - 70000); i--) {
  if (apk.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
}
if (eocd < 0) throw new Error('找不到 EOCD');

const count = apk.readUInt16LE(eocd + 10);
let p = apk.readUInt32LE(eocd + 16);
const entries = [];
for (let k = 0; k < count; k++) {
  const method = apk.readUInt16LE(p + 10);
  const csize = apk.readUInt32LE(p + 20);
  const nlen = apk.readUInt16LE(p + 28);
  const extra = apk.readUInt16LE(p + 30);
  const cmt = apk.readUInt16LE(p + 32);
  const lho = apk.readUInt32LE(p + 42);
  entries.push({ name: apk.toString('utf8', p + 46, p + 46 + nlen), method, csize, lho });
  p += 46 + nlen + extra + cmt;
}

function dataOf(en) {
  const nlen = apk.readUInt16LE(en.lho + 26);
  const elen = apk.readUInt16LE(en.lho + 28);
  const start = en.lho + 30 + nlen + elen;
  const raw = apk.slice(start, start + en.csize);
  return en.method === 8 ? zlib.inflateRawSync(raw) : raw;
}

const www = entries.filter((x) => x.name.startsWith('assets/www/'));
const byName = new Map(www.map((x) => [x.name.slice('assets/www/'.length), x]));
const text = (rel) => {
  const en = byName.get(rel);
  return en ? dataOf(en).toString('utf8') : '';
};

let fails = 0;
const check = (ok, label, extra = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
};
/** 在包内找形如 assets/Xxx-<hash>.js 的 chunk(取第一个) */
const chunkOf = (prefix) => [...byName.keys()]
  .find((n) => new RegExp(`^assets/${prefix}-[A-Za-z0-9_-]+\\.js$`).test(n)) || '';

// ① 入口 chunk(从 index.html 读)
const indexHtml = text('index.html');
const entry = (indexHtml.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [''])[0];
check(!!entry && byName.has(entry), '入口 chunk 在包内', entry);

// ② 「生成哪种领料单」选择框(小组件会被打进生成页那个 chunk,不一定是独立 chunk)
const jsChunks = [...byName.keys()].filter((n) => /^assets\/.*\.js$/.test(n));
const findKw = (kw) => {
  for (const rel of jsChunks) {
    const t = text(rel);
    if (t.includes(kw)) return rel;
  }
  return '';
};
for (const kw of ['生成哪种领料单', '组装领料', '混料领料']) {
  const where = findKw(kw);
  check(!!where, `「${kw}」在包内(某个 chunk)`, where);
}
// 生成页把 kind 一起提交
const createRel = chunkOf('MobilePickCreate');
const createText = createRel ? text(createRel) : '';
check(createText.includes('kind'), '生成页 chunk 带 kind(按选定类型提交)', createRel);
check(createText.includes('生成哪种领料单'), '选择框就打在生成页那个 chunk 里');

// ③ 物料码信息条(ScanCodeInfo)
const sci = chunkOf('ScanCodeInfo');
const sciText = sci ? text(sci) : '';
check(!!sci, '信息条 chunk 在包内', sci || '(缺失)');
for (const kw of ['二维码里的批次号与数量只作参考', '该批可用', '码里这一批在库存里没有找到']) {
  check(sciText.includes(kw), `「${kw}」在信息条 chunk 内`);
}

// ④ 标黄:扫到的那批这次不领
const pickDocText = text(chunkOf('MobilePickDoc'));
const otherScanText = text(chunkOf('MobileOtherScan'));
const returnDocText = text(chunkOf('MobileReturnDoc'));
check(pickDocText.includes('这次不领'), '生产领料页含「这次不领」标黄提示');
check(otherScanText.includes('这次不领'), '其他领料页含「这次不领」标黄提示');
for (const [name, t] of [['生产领料', pickDocText], ['其他领料', otherScanText], ['生产退料', returnDocText]]) {
  check(t.includes('ScanCodeInfo') || /sci-|scan-code-info/.test(t), `${name}页引用了信息条组件`);
}
for (const [name, t] of [['生产领料', pickDocText], ['其他领料', otherScanText], ['生产退料', returnDocText]]) {
  check(/is-skip/.test(t), `${name}页含标黄样式类 is-skip`);
}

// ⑤ 数量口径(默认 0 / 需求数量 / 不再强制小数)
check(pickDocText.includes('需求'), '生产领料仍显示「需求」(默认数量=需求数量)');
check(!/precision/.test(pickDocText), '生产领料数量框不再带 precision(有小数才显示小数)');

console.log(`\n结果:${fails === 0 ? 'ALL PASS' : fails + ' 项 FAIL'}`);
process.exit(fails === 0 ? 0 : 1);
