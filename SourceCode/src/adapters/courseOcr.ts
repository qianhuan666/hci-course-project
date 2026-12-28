import { createWorker, OEM, PSM } from 'tesseract.js'
import workerPath from 'tesseract.js/dist/worker.min.js?url'
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import chinese from '@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz?url'
import { gridText } from '../domain/courseImport'
export async function readSchedule(file: File, signal: AbortSignal, progress: (p: string) => void) {
  if (
    file.size > 12 * 1024 * 1024 ||
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
  )
    throw new Error('请选择 12 MB 以内的 PNG、JPG 或 WebP 截图。')
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(2, 2400 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  signal.throwIfAborted()
  // Some worker initialization errors only reach errorHandler.
  let fail!: (reason: unknown) => void
  const failure = new Promise<never>((_, reject) => {
    fail = reject
  })
  const ready = createWorker('chi_sim', OEM.LSTM_ONLY, {
    workerPath,
    langPath: new URL('.', new URL(chinese, document.baseURI)).href,
    // Android's asset packager unpacks .gz files and removes the suffix in the APK.
    gzip: import.meta.env.MODE !== 'android',
    errorHandler: fail,
    corePath: corePath + '#js',
    cacheMethod: 'none',
    logger: (m) => {
      if (!signal.aborted && m.status === 'recognizing text')
        progress('正在识别 ' + Math.round(m.progress * 100) + '%')
    },
  })
  const worker = await Promise.race([ready, failure])
  const release = () => {
    void worker.terminate()
  }
  signal.addEventListener('abort', release, { once: true })
  try {
    signal.throwIfAborted()
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
    const ocr = await worker.recognize(canvas, {}, { text: true, blocks: true })
    const cells = (ocr.data.blocks ?? []).flatMap((b) =>
      b.paragraphs.flatMap((p) =>
        p.lines.map((l) => ({
          text: l.text.trim(),
          x: (l.bbox.x0 + l.bbox.x1) / 2,
          y: (l.bbox.y0 + l.bbox.y1) / 2,
        })),
      ),
    )
    const grid = gridText(cells)
    return grid || ocr.data.text.trim()
  } finally {
    signal.removeEventListener('abort', release)
    release()
  }
}
