// 半成品标识卡预览(只读探针,2026-12-11):用真实版式 semiLabel.js 画「现状 vs 改后」两张卡
// 用法:node tools/archive/_semi-label-preview-20261211/make-preview.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const HERE = 'D:/workspace/yinjia/tools/archive/_semi-label-preview-20261211';
mkdirSync(HERE, { recursive: true });

const requireFront = createRequire('D:/workspace/yinjia/frontend/');
const QR = requireFront('qrcode');
const mssql = createRequire('D:/workspace/yinjia/deploy/')('mssql');
const cfg = JSON.parse(readFileSync('D:/workspace/yinjia/deploy/config.json', 'utf8').replace(/^\uFEFF/, ''));

const { buildLabel, semiLabelHtml, qrTextOf } = await import(
  pathToFileURL('D:/workspace/yinjia/frontend/src/business/semiLabel.js').href
);

// 取一条真实工单行做样例(取不到就用兜底样例,不影响出图)
let sample = { dm: 'B-34-04', mc: '炭棒半成品', gg: 'Φ32×120', jldw: 'kg' };
try {
  const pool = await new mssql.ConnectionPool({
    server: cfg.database.server,
    port: cfg.database.port || 1433,
    database: cfg.database.database,
    user: cfg.database.user,
    password: cfg.database.password,
    options: { encrypt: !!cfg.database.encrypt, trustServerCertificate: true },
  }).connect();
  const r = await new mssql.Request(pool).query(
    "SELECT TOP 1 p.dm, p.mc, p.gg, p.jldw FROM dbo.plang p"
      + " WHERE ISNULL(p.asp_cancel,'N') <> 'Y' AND ISNULL(p.dm,'') <> ''"
      + " ORDER BY p.id DESC"
  );
  if (r.recordset.length) sample = r.recordset[0];
  await pool.close();
} catch (e) {
  console.warn('数据库样例取不到,用兜底样例: ' + e.message);
}

const doc = {
  混料单号: 'PL2612110001',
  工单号: 'GD-2026-12-0001',
  工单行号: 1,
  产品编码: String(sample.dm || '').trim(),
  产品名称: String(sample.mc || '').trim(),
  规格型号: String(sample.gg || '').trim(),
  计量单位: String(sample.jldw || '').trim(),
};

/** 一件半成品 → 一张卡(二维码与页面同一套 qrTextOf) */
async function card(batch, prodDate, weight) {
  const qrText = qrTextOf(doc.产品编码, batch, weight);
  const qrImage = await QR.toDataURL(qrText, { margin: 0, width: 220, errorCorrectionLevel: 'M' });
  const label = buildLabel(
    { 序号: 1, 重量: weight, 批次号: batch, 生产日期: prodDate },
    doc,
    { qrImage, at: '2026-12-11 14:10' }
  );
  return { label, qrText };
}

const weight = 38.52;
const before = await card('20261210', '2026-12-10', weight);      // 现状:批次 = 称重日
const after = await card('2026120901', '2026-12-10', weight);     // 改后:批次 = 配料批次

const html = `<!doctype html><html><head><meta charset="utf-8">
<title>半成品标识卡 · 现状与改后</title>
<style>
  body{margin:0;background:#eef1f5;font-family:"Microsoft YaHei","PingFang SC",Arial,sans-serif;color:#222}
  .wrap{display:flex;gap:30px;padding:30px 34px;align-items:flex-start}
  .cell{display:flex;flex-direction:column;gap:8px}
  .cap{font-size:13.5px;line-height:1.55}
  .cap b{color:#0b57d0}
  .cap .sub{font-size:12px;color:#5b6470}
  .code{font-size:11px;color:#5b6470;word-break:break-all}
</style></head><body>
<div class="wrap">
  <div class="cell">
    <div class="cap"><b>现状</b> · 半成品称重标(100×120mm)
      <div class="sub">批次 = 称重当天日期 <b>20261210</b></div>
      <div class="code">二维码内容:${before.qrText}</div>
    </div>
    ${semiLabelHtml([before.label])}
  </div>
  <div class="cell">
    <div class="cap"><b>按录音口径改后</b> · 同一张卡
      <div class="sub">批次改印「配料批次号」<b>2026120901</b>,生产日期仍是称重日</div>
      <div class="code">二维码内容:${after.qrText}</div>
    </div>
    ${semiLabelHtml([after.label])}
  </div>
</div>
</body></html>`;

writeFileSync(HERE + '/current-semi-label.html', html, 'utf8');
console.log('written: ' + HERE + '/current-semi-label.html');
console.log('sample product: ' + JSON.stringify(doc));
