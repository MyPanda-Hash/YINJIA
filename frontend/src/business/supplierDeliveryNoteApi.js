/**
 * supplierDeliveryNoteApi.js — 「历史送货单打印」页的取数(2026-12-15)
 *
 * <p>三个接口都在 `/api/supplier/portal/*` 下(供应商会话的硬闸门
 * `SupplierPortalGuardFilter` 只放行这一段的路径),服务端再按登录态供应商编码收口。
 *
 * <p>⚠ 走 unwrapStrict(与 puLabelVoid / puPrintSave 同款):权限拒绝是 **HTTP 200 + body code 403**,
 * 用普通 unwrap 会"提示成功但什么都没变"(2026-10-29 材料码踩过同一个坑)。
 */
import request from '@core/request'
import { unwrap, unwrapStrict } from '@core/panel-engine'

/** 历史送货单清单(供应商只出自己的;关键过滤:onlyUnlabeled = 只看还没打过材料码的) */
export async function listDeliveryNotes({ keyword = '', start = '', end = '', onlyUnlabeled = false, pageNo = 1, pageSize = 20 } = {}) {
  return unwrap(await request.get('/supplier/portal/deliveryNotes', {
    params: { keyword, start, end, onlyUnlabeled, pageNo, pageSize },
  }))
}

/** 一张送货单:头 + 行 + 已打材料码记录(canPrint = 还没打过材料码) */
export async function getDeliveryNote(docNo) {
  return unwrapStrict(await request.get('/supplier/portal/deliveryNote', { params: { docNo } }))
}

/**
 * 按送货单(**可一批**)打材料码(2026-12-15 第二轮:合单后的一批单一起打)。
 *
 * <p>每张送货单各自只许打一次,整批一个事务(任一张不合法整批回滚);
 * 服务端按送货单行数量出码,前端只传「送货单号 + 行id + 每箱数量」。
 *
 * @param {{docNos:string[], prodDate?:string, lines:Array<{送货单号?:string, 采购订单行id:number, 每箱数量:number}>}} p
 */
export async function printDeliveryLabels({ docNos, docNo, prodDate = '', lines = [] }) {
  const docs = Array.isArray(docNos) && docNos.length ? docNos : (docNo ? [docNo] : [])
  return unwrapStrict(await request.post('/supplier/portal/deliveryNote/labels', { docNos: docs, prodDate, lines }))
}

/**
 * 历史送货单页面「补打送货单」(2026-12-26):
 * 一张送货单(合并送货单 = 同一合并批次的 N 张 MP 记录)原样重打,服务端只累加打印次数。
 */
export async function reprintDeliveryNotes({ docNos, docNo, copies = 1 }) {
  const docs = Array.isArray(docNos) && docNos.length ? docNos : (docNo ? [docNo] : [])
  return unwrapStrict(await request.post('/supplier/portal/deliveryNote/reprint', { docNos: docs, copies }))
}
