import {login, api} from '../_qc-insp-verify-20261106/_lib.mjs'
import assert from 'node:assert/strict'

const base = 'http://36.140.66.163:8090'
export async function connect(factory) {
  assert.ok(['YJ','YJ_TEST'].includes(factory))
  const {token, user} = await login(base, {factory})
  assert.equal(user.factory, factory)
  assert.equal(user.userName, 'admin')
  const {postJson,getJson} = api(base,token)
  const unwrap = res => { assert.equal(res.code,200,res.message); return res.data }
  const get = async path => unwrap(await getJson('/api/px/'+path))
  async function list(panelCode) {
    const data = unwrap(await postJson('/api/px/queryFormDataList', {panelCode, pageNo:1, pageSize:200, condition:{}, keyword:''}))
    assert.equal(data.list.length,Number(data.totalSize),panelCode)
    return data.list
  }
  async function board() {
    const heads = await list('RD_PROGRESS')
    assert.equal(heads.length, 1)
    const code = heads[0].单据编号
    assert.ok(code)
    const {detailData} = await get('getFormDescriptor?panelCode=RD_PROGRESS&code='+encodeURIComponent(code))
    const rows = Object.values(detailData)
    assert.equal(rows.length, 1)
    assert.ok(Array.isArray(rows[0]))
    return rows[0]
  }
  async function checkBackup() {
    const backup = unwrap(await getJson('/api/sys/backup/overview'))
    assert.equal(factory, 'YJ')
    assert.equal(backup.dbName, 'HSDZ_MES')
    assert.equal(backup.running, false)
    const log = backup.logs.find(r=>r.file_path===String.raw`C:\SQLBackup\YINJIA-MES\before-rd-trial-20261216\HSDZ_MES_manual_20261216-231103.bak`)
    assert.equal(log?.db_name,'HSDZ_MES')
    assert.equal(log?.status,'成功')
    assert.ok(log.file_size_kb>400*1024 && log.finished_at)
    assert.equal(backup.setting.dir, String.raw`C:\SQLBackup\YINJIA-MES`)
    assert.equal(backup.setting.keepFiles, 14)
    assert.equal(backup.setting.autoEnabled, false)
    console.log('BACKUP',log.file_path,log.file_size_kb,'KB',log.finished_at)
  }
  return {list,get,board,postJson,checkBackup}
}
