/**
 * qcCatalogApi.js — 待检验目录「挂靠单据已作废」提示的取数入口(2026-12-11)。
 *
 * 两个只读接口(后端 QcCatalogController,只查 yj_doc_status,不碰业务数据):
 *   · GET /px/qc/catalog/deadLinks?docNo=JYML-… —— 本目录单里"失去挂靠"的行(未完成检验,且
 *     检验单/检验数据记录有一侧已作废),带人话原因(哪张单、何时、被谁作废);
 *   · GET /px/qc/docStatus?panel=QC_INSP&no=IJ-… —— 单张单据的作废信息(检验报告纸面提示用)。
 *
 * 取数失败一律按"没有提示"降级:提示是辅助信息,**绝不能因为它挂掉目录/报告打不开**。
 */
import request from '@/core/request'

/** 目录单里失去挂靠的行(失败给空数组) */
export async function fetchCatalogDeadLinks(docNo) {
  const no = String(docNo ?? '').trim()
  if (!no) return []
  try {
    const res = await request.get('/px/qc/catalog/deadLinks', { params: { docNo: no } })
    return Array.isArray(res?.data) ? res.data : []
  } catch {
    return []
  }
}

/** 单张单据的作废信息;失败给 null(调用方不显示提示) */
export async function fetchQcDocStatus(panel, no) {
  const p = String(panel ?? '').trim()
  const n = String(no ?? '').trim()
  if (!p || !n) return null
  try {
    const res = await request.get('/px/qc/docStatus', { params: { panel: p, no: n } })
    return res?.data || null
  } catch {
    return null
  }
}
