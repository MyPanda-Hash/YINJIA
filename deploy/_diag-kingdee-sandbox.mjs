// 诊断：沙箱凭证还能不能用（不打印密钥，只打印长度/前4位与金蝶原文错误）
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
const cfg = JSON.parse(readFileSync(new URL('./push/config.json', import.meta.url), 'utf8')).kingdee;
const mask = (s) => (s ? `${String(s).slice(0, 4)}…(${String(s).length})` : '(空)');
console.log('clientId =', mask(cfg.clientId), ' clientSecret =', mask(cfg.clientSecret));
console.log('appKey   =', mask(cfg.appKey), ' appSecret   =', mask(cfg.appSecret));
console.log('sandboxInstanceId =', cfg.sandboxInstanceId, ' domain =', cfg.domain);
const hmacHexLower = (k, m) => createHmac('sha256', k).update(m, 'utf8').digest('hex');
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const enc1 = (s) => encodeURIComponent(String(s));
const enc2 = (s) => encodeURIComponent(enc1(s));
function buildSignPlain(method, path, params, nonce, ts) {
  const qs = Object.keys(params).sort().map((k) => `${k}=${enc2(params[k])}`).join('&');
  return [method.toUpperCase(), enc1(path), qs, `x-api-nonce:${nonce}`, `x-api-timestamp:${ts}`].join('\n') + '\n';
}
async function call(path, params) {
  const ts = String(Date.now()); const nonce = String(Math.floor(Math.random() * 2e9) + 1);
  const sig = b64(hmacHexLower(cfg.clientSecret, buildSignPlain('GET', path, params, nonce, ts)));
  const url = `https://api.kingdee.com${path}?` + Object.keys(params).sort().map((k) => `${k}=${enc1(params[k])}`).join('&');
  const res = await fetch(url, { headers: {
    'Content-Type': 'application/json', 'X-Api-ClientID': cfg.clientId, 'X-Api-Auth-Version': '2.0',
    'X-Api-TimeStamp': ts, 'X-Api-Nonce': nonce, 'X-Api-SignHeaders': 'X-Api-TimeStamp,X-Api-Nonce',
    'X-Api-Signature': sig, 'X-GW-Router-Addr': cfg.domain } });
  return { status: res.status, body: await res.text() };
}
// ① 静态密钥换 token
const p1 = { app_key: cfg.appKey, app_signature: b64(hmacHexLower(cfg.appSecret, cfg.appKey)) };
const r1 = await call('/jdyconnector/app_management/kingdee_auth_token', p1);
console.log('\n① 静态密钥取 token:', r1.status, r1.body.slice(0, 300));
// ② 用 sandboxInstanceId 走动态授权
const r2 = await call('/jdyconnector/app_management/push_app_authorize', { outerInstanceId: cfg.sandboxInstanceId });
console.log('② 动态授权(sandboxInstanceId):', r2.status, r2.body.slice(0, 300));
