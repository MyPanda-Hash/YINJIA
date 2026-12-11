// 框标(灌料打标)示例图 — 用同一套 semiLabel 版式,只换批次=碳棒批次、重量留空
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const HERE = 'D:/workspace/yinjia/tools/archive/_semi-label-preview-20261211';
const requireFront = createRequire('D:/workspace/yinjia/frontend/');
const QR = requireFront('qrcode');
const { buildLabel, semiLabelHtml, qrTextOf } = await import(
  pathToFileURL('D:/workspace/yinjia/frontend/src/business/semiLabel.js').href
);

const doc = {
  混料单号: 'PL2612110001',
  工单号: 'GD-2026-12-0001',
  工单行号: 1,
  产品编码: 'C-95-43',
  产品名称: '1217项目/后置副龙头芯',
  规格型号: '80*35*184',
  计量单位: '支',
};
const batch = '20261211-01';   // 碳棒批次(灌料日+流水)
const qrText = qrTextOf(doc.产品编码, batch, 0);
const qrImage = await QR.toDataURL(qrText, { margin: 0, width: 220, errorCorrectionLevel: 'M' });
const label = buildLabel({ 序号: 1, 重量: 0, 批次号: batch, 生产日期: '2026-12-11' }, doc, {
  qrImage,
  at: '2026-12-11 14:10',
});

const html = `<!doctype html><html><head><meta charset="utf-8">
<title>框标(灌料打标)示例</title>
<style>
  body{margin:0;background:#eef1f5;font-family:"Microsoft YaHei","PingFang SC",Arial,sans-serif;color:#222}
  .wrap{display:flex;gap:26px;padding:30px 34px;align-items:flex-start}
  .cell{display:flex;flex-direction:column;gap:8px;max-width:430px}
  .cap{font-size:13.5px;line-height:1.55}
  .cap b{color:#0b57d0}
  .cap .sub{font-size:12px;color:#5b6470}
  .code{font-size:11px;color:#5b6470;word-break:break-all}
  .note{margin:34px 10px 0 0;font-size:12.5px;line-height:1.9;color:#33404f;background:#fff;border:1px solid #d7dde5;border-radius:8px;padding:14px 18px}
  .note b{color:#0b57d0}
</style></head><body>
<div class="wrap">
  <div class="cell">
    <div class="cap"><b>框标</b> · 灌料打标(100×120mm,与现有标同一版式)
      <div class="sub">批次 = 碳棒批次 <b>20261211-01</b>(灌料日 2026-12-11)</div>
      <div class="code">二维码内容:${qrText}</div>
    </div>
    ${semiLabelHtml([label])}
  </div>
  <div class="note">
    <div>· 一张框一张,N 张内容相同(填几框打几张)</div>
    <div>· 「重　量」这一行不称重,印空白下划线</div>
    <div>· 二维码 = 物料编码|碳棒批次(后工序扫它定位批次)</div>
    <div>· 与袋子标的关系:<br>&nbsp;&nbsp;袋子标(称重标)= 一张混料单一件,批次=配料批次;<br>
      &nbsp;&nbsp;框标 = 灌料时扫袋子标,按框数打印,批次=<b>碳棒批次</b>,贴到料筐上随框流转。</div>
  </div>
</div>
</body></html>`;

writeFileSync(HERE + '/frame-label.html', html, 'utf8');
console.log('written ' + HERE + '/frame-label.html  qr=' + qrText);
