// 从项目根目录运行。复用在内存中模拟接口的本地页面，不访问真实账套。
import { readFileSync, writeFileSync } from 'node:fs'
const fixture = readFileSync('tools/archive/_pick-split-20261213/fixture.html', 'utf8')
  .replace(' && p.qty <= line.BOM用量 - line.已提交数量', '')
  .replace('redirect: create', "redirect: issue + '/doc?id=1'")
  .replace('window.mockPick =', `
    mock('/px/mobilePick/generateBatch', {
      申请版本: version(), BOM单据编号: bom.单据编号, BOM版本号: bom.版本号,
      woNo: wo.工单号, line: 1, 行: [{ 物料编码: 'A', 数量: 45 }]
    })
    docs[0].领料明细[0].已提交数量 = 30
    docs[0].轮次.push({ 轮次: 1, 领料单号: 'LL-TEST-001', 已审批: true })
    window.mockPick =`)
writeFileSync('frontend/overissue-check-1214.html', fixture, { flag: 'wx' })
