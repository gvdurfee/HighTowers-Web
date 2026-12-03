import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { compressImageForEmail } from '@/utils/imageCompression'

/** US Letter portrait, the same 8.5 by 11 inch sheet the Air Force form prints on. */
const PAGE_WIDTH = 612
const PAGE_HEIGHT = 792
const MARGIN = 36

function formatLatitude(value: number): string {
  const dir = value >= 0 ? 'N' : 'S'
  const abs = Math.abs(value)
  const degrees = Math.floor(abs)
  const minutes = (abs - degrees) * 60
  return `${dir}${degrees}°${minutes.toFixed(2)}'`
}

function formatLongitude(value: number): string {
  const dir = value >= 0 ? 'E' : 'W'
  const abs = Math.abs(value)
  const degrees = Math.floor(abs)
  const minutes = (abs - degrees) * 60
  return `${dir}${degrees}°${minutes.toFixed(2)}'`
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const marker = dataUrl.indexOf(',')
  const base64 = marker >= 0 ? dataUrl.slice(marker + 1) : dataUrl
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

/**
 * One 8.5 by 11 inch page for a tower photo the crew emails with the JSON file.
 * The photo is the same email-sized JPEG the customer report already uses.
 */
export async function buildCompressedTowerPhotoPdf(opts: {
  imageDataUrl: string
  latitude: number
  longitude: number
  aglFt?: number
  mslFt?: number
}): Promise<Uint8Array> {
  const compressed = await compressImageForEmail(opts.imageDataUrl)
  const jpeg = dataUrlToBytes(compressed)
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  const image = await pdf.embedJpg(jpeg)
  const contentWidth = PAGE_WIDTH - MARGIN * 2
  const contentHeight = PAGE_HEIGHT - MARGIN * 2
  const fitted = image.scaleToFit(contentWidth, contentHeight)
  const x = MARGIN + (contentWidth - fitted.width) / 2
  const y = MARGIN + (contentHeight - fitted.height) / 2
  page.drawImage(image, { x, y, width: fitted.width, height: fitted.height })

  const agl = opts.aglFt != null ? String(Math.round(opts.aglFt)) : '—'
  const msl = opts.mslFt != null ? String(Math.round(opts.mslFt)) : '—'
  const lines = [
    `${formatLatitude(opts.latitude)}  ${formatLongitude(opts.longitude)}`,
    `Height AGL: ${agl} ft`,
    `Height MSL: ${msl} ft`,
  ]
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const fontSize = 11
  const lineSpacing = 12
  const pad = 6
  const textWidth = Math.max(...lines.map((line) => font.widthOfTextAtSize(line, fontSize)))
  const boxWidth = Math.min(textWidth + pad * 2, fitted.width - 16)
  const boxHeight = lines.length * lineSpacing + pad * 2
  const boxX = x + 8
  const boxY = y + fitted.height - 8 - boxHeight
  page.drawRectangle({
    x: boxX,
    y: boxY,
    width: boxWidth,
    height: boxHeight,
    color: rgb(1, 217 / 255, 17 / 255),
    opacity: 0.92,
  })
  let baseline = boxY + boxHeight - pad - fontSize
  for (const line of lines) {
    page.drawText(line, {
      x: boxX + pad,
      y: baseline,
      size: fontSize,
      font,
      color: rgb(0.12, 0.1, 0.08),
    })
    baseline -= lineSpacing
  }
  return pdf.save()
}

export function downloadPdfFile(filename: string, bytes: Uint8Array): void {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function towerPhotoFileName(missionNumber: string, index: number): string {
  const mission = missionNumber.replace(/[^\w.-]+/g, '') || 'mission'
  return `TowerPhoto_${mission}_${index}.pdf`
}
