import { todayStr } from './docDefaults.js'

// 地址为收货地点原文，不能随登录语言改变。后台白名单见 DeliveryHeader。
export const DELIVERY_SITES = [
  '广东省惠州市大亚湾西区龙海二路303号',
  '广东省惠州市同安路6号华北工控科技园二期B栋8楼',
]

export function newDeliveryHeader() {
  return { 送货日期: todayStr(), 送货地址: DELIVERY_SITES[0] }
}

// 重打只认原快照。老记录没有这两项时留空供手填，不带入当前弹窗或下单日期。
export function printDocument(order, snapshot) {
  if (snapshot['打印版式'] !== '无金额') return order
  return {
    ...order,
    单据编号: snapshot['采购订单号'] || order['单据编号'],
    送货日期: snapshot['送货日期'] || '',
    送货地址: snapshot['送货地址'] || '',
  }
}
