/** Photo checks and compression. Re-drawing on a canvas also removes EXIF data such as GPS position. */
export const MAX_INPUT_BYTES = 15 * 1024 * 1024
export const MAX_SIDE = 1600
const TARGET_BYTES = 800 * 1024

export class ImageError extends Error {
  readonly kind: 'type' | 'size' | 'decode'
  constructor(kind: 'type' | 'size' | 'decode') {
    super(kind)
    this.kind = kind
  }
}

export const imageErrorMessage: Record<ImageError['kind'], string> = {
  type: 'Use a JPEG, PNG or WebP photo.',
  size: 'That photo is larger than 15 MB. Choose a smaller one.',
  decode: 'That file could not be read as a photo. Try another one.',
}

/** Reads the file signature, because the file name and type can be wrong. */
export function sniffImageType(bytes: Uint8Array): 'jpeg' | 'png' | 'webp' | null {
  const at = (i: number) => bytes[i] ?? -1
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'jpeg'
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return 'png'
  const ascii = (from: number, text: string) => [...text].every((c, i) => at(from + i) === c.charCodeAt(0))
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'webp'
  return null
}

export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))

export type PreparedPhoto = { blob: Blob; ext: 'webp' | 'jpg'; width: number; height: number }

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (file.size > MAX_INPUT_BYTES) throw new ImageError('size')
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  if (!sniffImageType(head)) throw new ImageError('type')

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new ImageError('decode')
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_SIDE)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new ImageError('decode')
    context.drawImage(bitmap, 0, 0, width, height)

    let best: Blob | null = null
    for (const type of ['image/webp', 'image/jpeg']) {
      for (const quality of [0.82, 0.7, 0.55]) {
        const blob = await toBlob(canvas, type, quality)
        // Browsers fall back to PNG when they cannot encode a type; never upload that.
        if (!blob || blob.type !== type) break
        best = blob
        if (blob.size <= TARGET_BYTES) return { blob, ext: type === 'image/webp' ? 'webp' : 'jpg', width, height }
      }
      if (best) break
    }
    if (!best) throw new ImageError('decode')
    return { blob: best, ext: best.type === 'image/webp' ? 'webp' : 'jpg', width, height }
  } finally {
    bitmap.close()
  }
}
