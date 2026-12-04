import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import {
  AIR_FORCE_FORM_PAGE_HEIGHT,
  AIR_FORCE_FORM_PAGE_WIDTH,
  fitAirForceFormPages,
} from '../src/services/pdfReportService.ts'

describe('Air Force form page size', () => {
  it('makes every page US Letter portrait, 612 by 792 points', async () => {
    const template = readFileSync('public/Blank Route Survey Form 2.pdf')
    const doc = await PDFDocument.load(template)
    doc.addPage([792, 612])
    fitAirForceFormPages(doc)
    const saved = await PDFDocument.load(await doc.save())
    const pages = saved.getPages()
    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) {
      expect(page.getSize()).toEqual({
        width: AIR_FORCE_FORM_PAGE_WIDTH,
        height: AIR_FORCE_FORM_PAGE_HEIGHT,
      })
      expect(page.getCropBox().width).toBe(612)
      expect(page.getCropBox().height).toBe(792)
    }
  })
})
