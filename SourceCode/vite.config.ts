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
  // Apply seasonal materials to the embedded renderer only. Keep the original archive intact.
  const seasonal = 'if(k!=9.&&k!=10.&&night>.04){'
  for (const anchor of [seasonal, 'night:0,cloud:0', 'uniform float night,cloud,thick,uTime;']) {
    if (!html.includes(anchor)) throw new Error('校园材质接口已变化 · ' + anchor)
  }
  return (html.slice(0, start) + frame + '\n' + html.slice(end))
    .replace('night:0,cloud:0', 'night:0,campusGreen:0,cloud:0')
    .replaceAll(
      'uniform float night,cloud,thick,uTime;',
      'uniform float night,cloud,thick,uTime,campusGreen;',
    )
    .replace(
      seasonal,
      `
      if(campusGreen>.5){
        if(k==1.)c=(h<.42?vec3(.41,.61,.28):vec3(.60,.57,.49))*(.91+.16*grain);
        if(k>=2.&&k<=5.)c=mix(c,k==3.||k==4.?vec3(.33,.35,.38):vec3(.73,.66,.54),snow*.91);
        if(k==9.||k==23.)c=mix(c,vec3(.19,.44,.21)*(.7+.55*grain),.76);
        if(k==19.)c=vec3(.22,.53,.27)*(.93+.14*grain);
        if(k==18.)c=mix(c,vec3(.66,.27,.19),.82);
        if(k==0.&&n.y>.5&&min(c.r,c.b)>.86)c=mix(c,vec3(.50,.49,.43),.74);
        snow=0.;
      }
    ` + seasonal,
    )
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
