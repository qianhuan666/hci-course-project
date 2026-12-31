import { defineConfig } from 'vitest/config'
import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'

// Adapt the supplied standalone world without changing the original or dropping its credits.
function snowWorld() {
  const html = readFileSync(new URL('../雪落南理Dragon7.html', import.meta.url), 'utf8')
  const start = html.indexOf('function frame(now)')
  const end = html.indexOf('let lastUIRender=', start)
  if (start < 0 || end < start) throw new Error('雪落南理渲染入口已变化')
  const frame = readFileSync(new URL('./scene-frame.txt', import.meta.url), 'utf8')
  return (html.slice(0, start) + frame + '\n' + html.slice(end))
    .replace('antialias:true', 'antialias:false')
    .replace('mode=1,flakes=3,quality=1', 'mode=1,flakes=1,quality=0')
    .replace('</style>', '#hud,#cover,#load,#error{display:none!important}</style>')
}
export default defineConfig(({ command, isPreview, mode }) => ({
  base: command === 'build' || isPreview ? './' : '/',
  // Tesseract requests the language file by its exact name.
  build: {
    rollupOptions: {
      output: {
        assetFileNames: (asset) =>
          asset.names.includes('chi_sim.traineddata.gz')
            ? 'assets/[hash]/chi_sim.traineddata.gz'
            : 'assets/[name]-[hash][extname]',
      },
    },
  },
  plugins: [
    react(),
    {
      name: 'campus-snow',
      configureServer(server) {
        server.middlewares.use('/campus-snow.html', (_request, res) => {
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(snowWorld())
        })
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'campus-snow.html', source: snowWorld() })
      },
    },
    mode === 'android' && {
      name: 'android-system-insets',
      transformIndexHtml: (html) => html.replace('viewport-fit=cover', 'viewport-fit=contain'),
    },
  ],
  test: { include: ['tests/unit/**/*.test.{ts,tsx}'], environment: 'node', restoreMocks: true },
}))
