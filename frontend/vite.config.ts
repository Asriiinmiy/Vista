import { defineConfig, loadEnv, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

// Development only. JS API 2.0 initialization, styles and GPS conversion.
// Trip routing stays on the Spring Boot API.
const amapDevProxy: Plugin = {
  name: 'vista-amap-dev-proxy',
  apply: 'serve',
  configureServer({ config, middlewares }) {
    const env = loadEnv(config.mode, config.envDir, ['VITE_AMAP_', 'AMAP_JS_SECRET'])
    const key = env.VITE_AMAP_JS_KEY?.trim()
    const secret = env.AMAP_JS_SECRET?.trim()
    const routes = new Map([
      ['/v3/log/init', 'https://restapi.amap.com/v3/log/init'],
      ['/v3/assistant/coordinate/convert', 'https://restapi.amap.com/v3/assistant/coordinate/convert'],
      ['/v4/map/styles', 'https://webapi.amap.com/v4/map/styles'],
    ])
    middlewares.use('/_AMapService', async (req, res) => {
      function fail(status: number) {
        res.writeHead(status, { 'Cache-Control': 'no-store' }).end()
      }
      if (env.VITE_AMAP_PROXY !== 'on' || !key || !secret) return fail(503)
      if (req.method !== 'GET') return fail(405)
      const site = req.headers['sec-fetch-site']
      if (site && site !== 'same-origin') return fail(403)
      const host = req.headers.host
      if (!host || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)) return fail(403)
      const origin = (config.server.https ? 'https://' : 'http://') + host
      if (req.headers.origin && req.headers.origin !== origin) return fail(403)

      const [path, query] = (req.url || '').split(/\?(.*)/s)
      const target = routes.get(path)
      if (!target) return fail(404)
      const params = new URLSearchParams(query)
      if (params.getAll('key').length !== 1 || params.get('key') !== key) return fail(403)
      const callback = params.get('callback')
      if (params.getAll('callback').length > 1 || (callback && !/^[\w$]+(?:\.[\w$]+)*$/.test(callback)))
        return fail(400)
      if (params.has('appname')) params.set('appname', origin + '/')
      params.set('jscode', secret)
      try {
        // Build fresh headers in both directions. Never relay credentials,
        // redirects, upstream error pages, or the signed URL to the browser.
        const upstream = await fetch(target + '?' + params, {
          headers: { Referer: origin + '/' },
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        })
        if (!upstream.ok) return fail(502)
        const body = Buffer.from(await upstream.arrayBuffer())
        if (body.includes(secret) || body.includes(encodeURIComponent(secret))) return fail(502)
        res.writeHead(200, {
          'Content-Type': callback ? 'application/javascript' : 'application/json',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        })
        res.end(body)
      } catch {
        fail(502)
      }
    })
  },
}

export default defineConfig({
  plugins: [vue(), amapDevProxy],
  server: { proxy: { '/api/v1': { target: 'http://127.0.0.1:8080', ws: true } } },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/@primeuix/themes/')) return 'vista-theme'
          if (id.includes('/node_modules/primevue/datepicker/')) return 'calendar'
          if (id.includes('/node_modules/primevue/') || id.includes('/node_modules/@primevue/'))
            return 'components'
        },
      },
    },
  },
})
