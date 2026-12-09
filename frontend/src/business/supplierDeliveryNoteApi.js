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
 * 按送货单打材料码(**只能打一次**;服务端按送货单行数量出码,前端只传每箱数量)。
 * @param {{docNo:string, prodDate?:string, lines:Array<{采购订单行id:number, 每箱数量:number}>}} p
 */
export async function printDeliveryLabels({ docNo, prodDate = '', lines = [] }) {
  return unwrapStrict(await request.post('/supplier/portal/deliveryNote/labels', { docNo, prodDate, lines }))
}
