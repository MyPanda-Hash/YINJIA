// Use only the dedicated preview CA for this connection. No system trust changes.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { get } from 'node:https'
import assert from 'node:assert/strict'

const domain = 'h5.yinjia.soooner.cn'
const ca = readFileSync(join(process.argv[2], 'state/preview/pki/authorities/local/root.crt'))
const options = {
  hostname: '127.0.0.1', port: 18443, servername: domain,
  headers: { Host: domain + ':18443' }, ca, rejectUnauthorized: true, agent: false
}

function read(path, expected = 200) {
  return new Promise((resolve, reject) => {
    const req = get({ ...options, path }, res => {
      if (res.statusCode !== expected || !res.socket.authorized) {
        res.resume()
        return reject(new Error(path + ' unexpected status ' + res.statusCode))
      }
      const chunks = []
      res.on('error', reject)
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => resolve(Buffer.concat(chunks)))
    })
    req.on('error', reject)
    req.setTimeout(8000, () => req.destroy(new Error('Timeout ' + path)))
  })
}

const page = (await read('/')).toString()
const entry = page.match(/assets\/index-[a-zA-Z0-9_-]+\.js/)?.[0]
assert.ok(entry, 'Missing MES entry script')
const js = await read('/' + entry)
assert.ok(js.length > 1024 && !js.toString('utf8', 0, 64).includes('<!DOCTYPE'), 'Invalid JS')
const factories = JSON.parse((await read('/api/base/factory/list')).toString())
assert.equal(factories.code, 200)
assert.ok(factories.data.some(x => x.code === 'YJ'))
await read('/api/build', 403)
console.log('HTTPS-OK', entry, js.length, 'factory=YJ protected=403')
