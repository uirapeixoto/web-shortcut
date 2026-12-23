// Preparação de imagens para a wiki: garante <= 2 MB antes do upload.
//
// Imagens já pequenas e em formato web (PNG/JPEG/GIF/WebP) vão como estão — sem
// perda de qualidade e sem matar GIF animado. As demais são redesenhadas em
// <canvas> e re-codificadas: WebP (mantém transparência de prints) quando o
// navegador suporta, senão JPEG com fundo branco. A qualidade cai em degraus e,
// se ainda não couber, a resolução é reduzida — até caber.

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024
const TARGET = MAX_IMAGE_BYTES * 0.97 // pequena folga
const MAX_DIM = 3840                  // lado máximo após redimensionar (4K)
const WEB_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const QUALITIES = [0.92, 0.85, 0.76, 0.66]

let _webp = null
function supportsWebp() {
  if (_webp === null) {
    const c = document.createElement('canvas')
    c.width = c.height = 1
    _webp = c.toDataURL('image/webp').startsWith('data:image/webp')
  }
  return _webp
}

async function decode(blob) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(blob) } catch { /* cai no <img> (ex.: SVG) */ }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

const toBlob = (canvas, type, q) => new Promise(res => canvas.toBlob(res, type, q))

export function formatBytes(n) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/**
 * @returns {Promise<{blob: Blob, name: string, resized: boolean, originalSize: number, width?: number, height?: number}>}
 */
export async function prepareImage(file) {
  const originalSize = file.size
  if (file.size <= MAX_IMAGE_BYTES && WEB_TYPES.includes(file.type)) {
    return { blob: file, name: file.name || 'imagem', resized: false, originalSize }
  }

  const src = await decode(file)
  const w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight
  if (!w0 || !h0) throw new Error('Não foi possível ler a imagem')

  const type = supportsWebp() ? 'image/webp' : 'image/jpeg'
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  let scale = Math.min(1, MAX_DIM / Math.max(w0, h0))

  for (let attempt = 0; attempt < 10; attempt++) {
    canvas.width = Math.max(1, Math.round(w0 * scale))
    canvas.height = Math.max(1, Math.round(h0 * scale))
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height) }
    else ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height)
    for (const q of QUALITIES) {
      const blob = await toBlob(canvas, type, q)
      if (blob && blob.size <= TARGET) {
        src.close?.()
        const ext = type === 'image/webp' ? 'webp' : 'jpg'
        const base = (file.name || 'imagem').replace(/\.[^.]+$/, '')
        return { blob, name: `${base}.${ext}`, resized: true, originalSize, width: canvas.width, height: canvas.height }
      }
    }
    scale *= 0.8
  }
  src.close?.()
  throw new Error('Não foi possível reduzir a imagem para 2 MB')
}

/** data:image/...;base64 → Blob (imagens embutidas em HTML colado). */
export async function dataUrlToBlob(dataUrl) {
  const r = await fetch(dataUrl)
  return r.blob()
}

/** Prepara e envia; devolve { id, url }. */
export async function uploadWikiImage(file, pageId) {
  const prepared = await prepareImage(file)
  const fd = new FormData()
  fd.append('file', prepared.blob, prepared.name)
  if (pageId) fd.append('page_id', String(pageId))
  const r = await fetch('/api/wiki/images', { method: 'POST', body: fd })
  if (!r.ok) {
    const err = await r.json().catch(() => ({}))
    throw new Error(err.detail || 'Falha no envio da imagem')
  }
  return { ...(await r.json()), prepared }
}
