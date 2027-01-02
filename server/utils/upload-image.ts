import type { H3Event } from 'h3'
import sharp from 'sharp'
import { IMAGE_MAX_BYTES, IMAGE_TYPES } from '#shared/images'

export async function readUploadedImage(event: H3Event) {
  const file = (await readMultipartFormData(event))?.find(part => part.name === 'file')
  if (!file?.data.length || !file.type || !IMAGE_TYPES.includes(file.type)) fail('请选择 JPEG、PNG 或 WebP 图片', 415)
  if (file.data.length > IMAGE_MAX_BYTES) fail('每张图片最多 10 MB', 413)
  try {
    const source = sharp(file.data, { limitInputPixels: 48_000_000, failOn: 'error' })
    const { format } = await source.metadata()
    if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error()
    const { data: image, info } = await source
      .rotate()
      .resize(4096, 4096, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .timeout({ seconds: 18 })
      .toBuffer({ resolveWithObject: true })
    return { image, width: info.width, height: info.height, name: file.filename?.slice(0, 180) || '图片' }
  } catch {
    fail('无法读取图片，请选择有效的 JPEG、PNG 或 WebP 图片')
  }
}
