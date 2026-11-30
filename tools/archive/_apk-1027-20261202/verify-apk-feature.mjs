// 一次性取证:1.0.27 包里是否真带上了「手机端只留手机扫码 + /m 图标首页」(2026-12-02)
// 用法:node tools/archive/_apk-1027-20261202/verify-apk-feature.mjs [apk路径]
//
// 与 _apk-1026-20261119/verify-apk-feature.mjs 的区别:入口 chunk 名**从 index.html 里读**,
// 不写死(每次重打都会换 hash,写死就会变成"脚本过期"而不是"包不对")。
import fs from 'node:fs';
import zlib from 'node:zlib';

const APK = process.argv[2] || 'android/dist/yinjia-mes-1.0.27.apk';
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

let fails = 0;
const check = (ok, label, extra = '') => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
};
const text = (rel) => {
  const en = byName.get(rel);
  return en ? dataOf(en).toString('utf8') : '';
};

// ① 入口 chunk:从 index.html 读(不写死 hash)
const indexHtml = text('index.html');
const entry = (indexHtml.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [''])[0];
check(!!entry, 'index.html 里能读到入口 chunk', entry);
check(!!entry && byName.has(entry), '入口 chunk 在 assets/www 内');

// ② 本版新增的「手机扫码首页」chunk 在包内
const homeChunk = [...byName.keys()].find((n) => /^assets\/MobileHome-[A-Za-z0-9_-]+\.js$/.test(n));
check(!!homeChunk, '手机扫码首页 chunk 在包内', homeChunk || '(缺失)');

// ③ 手机端模式的判定 + 菜单裁剪落在入口 chunk
const entryText = entry ? text(entry) : '';
for (const kw of ['mes_mobile_mode', 'mobileScan', '/m', '手机扫码']) {
  check(entryText.includes(kw), `入口 chunk 含「${kw}」`);
}
for (const kw of ['生产扫码登记', '实验室记录手机登记']) {
  check(entryText.includes(kw), `入口 chunk 含分组名「${kw}」`);
}

// ④ 首页文案在 MobileHome chunk 里
if (homeChunk) {
  const homeText = text(homeChunk);
  for (const kw of ['选一个面板开始扫码作业', '手机扫码']) {
    check(homeText.includes(kw), `MobileHome chunk 含「${kw}」`);
  }
}

console.log(`\n结果:${fails === 0 ? 'ALL PASS' : fails + ' 项 FAIL'}`);
process.exit(fails === 0 ? 0 : 1);
