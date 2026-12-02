// gen4:压紧后的纸样(含「长产品种类」「两条批号」等最容易折行的极端值)
import { writeFileSync } from 'node:fs'
import { shipNoteHtml } from 'file:///D:/YINJIA-main/frontend/src/business/shipNote.js'

const doc = {
  单据编号: 'XSCK-20261202-00007', 单据日期: '2026-12-02', 客户编码: 'B-58',
  客户: '广州佳贝尔环保有限公司', 销售订单号: 'LZW-20261022-03…',
}
const line = (o) => ({ 存货编码: '', 存货名称: '', 规格型号: '', 计量单位: '支', 数量: 0, 批次号: 'PC0000', 源单编号: '', 源单行号: '', ...o })
const lines = [
  line({ 存货编码: 'B-58-08', 存货名称: 'A级烧结炭棒/滤芯', 规格型号: '48*25*264.5', 数量: 325, 源单编号: 'LZW-20261022-03' }),
  line({ 存货编码: 'B-58-08', 存货名称: 'A级烧结炭棒/滤芯', 规格型号: '48*25*264.5', 数量: 5, 源单行号: '0', 是否赠品: 'true' }),
  // 极端①:两条真实批号 + 赠品标记 ⇒ 备注最长
  line({ 存货编码: 'B-58-07', 存货名称: 'A级烧结炭棒/滤芯', 规格型号: '48*30*264.5', 数量: 1035, 源单编号: 'LZW-20261119-02', 批号: '20261114-BST-001' }),
  line({ 存货编码: 'B-58-07', 存货名称: 'A级烧结炭棒/滤芯', 规格型号: '48*30*264.5', 数量: 200, 源单编号: 'LZW-20261119-02', 批号: '104-015-010' }),
  line({ 存货编码: 'B-58-07', 存货名称: 'A级烧结炭棒/滤芯', 规格型号: '48*30*264.5', 数量: 5, 源单编号: 'LZW-20261119-02', 源单行号: '0' }),
  // 极端②:产品种类超长(压窄的产品种类列)
  line({ 存货编码: 'B-58-12', 存货名称: '折叠复合A级炭棒/滤芯(加强型出口装)', 规格型号: '37*23*263', 数量: 1040, 源单编号: 'LZW-20261023-01' }),
  line({ 存货编码: 'B-58-12', 存货名称: '折叠复合A级炭棒/滤芯(加强型出口装)', 规格型号: '37*23*263', 数量: 5, 源单编号: 'LZW-20261023-01', 源单行号: '0' }),
]

const body = shipNoteHtml(doc, lines)
const html = `<!doctype html><html><head><meta charset="utf-8"><title>出货单纸样 9.5x5.5in</title>
<style>
  html,body{margin:0;background:#eef1f4;font-family:"Microsoft YaHei",system-ui,sans-serif}
  .wrap{padding:6mm 8mm}
  .lbl{font-size:12px;color:#444;margin:0 0 3mm}
  .sheet{width:241.3mm;height:139.7mm;box-sizing:border-box;padding:8mm;background:#fff;
         outline:1px dashed #d33;position:relative}
  .sheet::after{content:"241.3mm × 139.7mm（9.5in × 5.5in）";position:absolute;right:2mm;bottom:-6mm;
         font-size:9px;color:#d33}
</style></head><body><div class="wrap">
<p class="lbl">出货单 · 纸型 9.5in × 5.5in（红线 = 纸边；内容穿过红线就是溢出到第二张）</p>
<div class="sheet">${body}</div>
</div></body></html>`

writeFileSync('D:/YINJIA-main/_scratch/shipnote-paper-20261203/preview.html', html, 'utf8')
console.log('ok rows=', (body.match(/<tbody>/g) || []).length)
