/**
 * 截图专用 vite 配置(2026-12-05,不进仓库):复用 frontend/vite.config.js 的全部设置,
 * 只把端口换成 5175、代理指向**临时新后端 8091**,这样不用重启用户正在看的 8090/5173。
 *
 * 用法(在 frontend 目录):
 *   npx vite --config ../_scratch/ego-erpclose-20261205/vite.shot.config.js
 */
import base from '../../frontend/vite.config.js'

const cfg = typeof base === 'function' ? base({ command: 'serve', mode: 'development' }) : base

export default {
  ...cfg,
  server: {
    ...cfg.server,
    port: 5175,
    strictPort: true,           // 端口被占直接报错,不要静默漂移
    proxy: {
      '/api': { target: 'http://localhost:8091', changeOrigin: true },
    },
  },
}
