// 在仓库根运行，给既有 5173 / 8090 之外的本机测试实例做界面验证。
import { createServer } from '../../../frontend/node_modules/vite/dist/node/index.js'
const server = await createServer({
  root: 'frontend',
  server: { host: '127.0.0.1', port: 5177, strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:8097', changeOrigin: true } } },
})
await server.listen()
server.printUrls()
