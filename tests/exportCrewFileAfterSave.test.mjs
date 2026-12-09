/** @vitest-environment happy-dom */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

const { state } = vi.hoisted(() => ({
  state: {
    missions: [
      {
        id: 'm1',
        missionNumber: 'M1',
        mtrRoute: 'SR213',
        isCompleted: false,
        date: '2026-12-09',
      },
    ],
    towerCount: 0,
  },
}))

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: (querier) => {
    const src = Function.prototype.toString.call(querier)
    if (src.includes('towerReports')) return state.towerCount
    return state.missions
  },
}))

vi.mock('../src/db/schema.ts', () => ({
  db: {
    towerReports: {
      where: () => ({
        equals: () => ({
          toArray: async () =>
            state.towerCount > 0
              ? [
                  {
                    id: 'r1',
                    missionId: 'm1',
                    towerLocationId: 'loc1',
                    estimatedHeight: 120,
                    reportDate: '2026-12-09T00:00:00.000Z',
                  },
                ]
              : [],
        }),
      }),
    },
    towerLocations: {
      get: async () => ({
        id: 'loc1',
        latitude: 35.08,
        longitude: -106.65,
        elevation: 5300,
      }),
    },
  },
}))

vi.mock('../src/components/SurveyMapModal.tsx', () => ({
  SurveyMapModal: () => null,
}))

vi.mock('../src/components/MeasureLinesPanel.tsx', () => ({
  MeasureLinesPanel: () => null,
}))

import { TowerAnalysisPage, exportCrewFileVisible } from '../src/pages/TowerAnalysisPage.tsx'

function renderPage() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => {
    root.render(createElement(TowerAnalysisPage))
  })
  return {
    host,
    cleanup() {
      act(() => root.unmount())
      host.remove()
    },
  }
}

function exportButton(host) {
  return [...host.querySelectorAll('button')].find((item) => item.textContent?.includes('Export crew file'))
}

describe('export crew file after Save Tower', () => {
  it('is visible with a saved tower even when the photo has been cleared', () => {
    expect(exportCrewFileVisible(false, 0)).toBe(false)
    expect(exportCrewFileVisible(true, 0)).toBe(true)
    expect(exportCrewFileVisible(false, 1)).toBe(true)
  })

  it('hides the button on a fresh panel with no saved tower', () => {
    state.towerCount = 0
    const view = renderPage()
    expect(view.host.textContent).toContain('Tower Image')
    expect(exportButton(view.host)).toBeUndefined()
    view.cleanup()
  })

  it('keeps Export crew file usable after the photo is cleared', async () => {
    state.towerCount = 1
    const view = renderPage()
    const button = exportButton(view.host)
    expect(button).toBeTruthy()
    expect(button.disabled).toBe(false)
    await act(async () => {
      button.click()
    })
    expect(view.host.textContent).toContain('Choose the team and sortie')
    expect(view.host.querySelector('[aria-label="Crew team"]')).toBeTruthy()
    expect(view.host.querySelector('[aria-label="Crew sortie"]')).toBeTruthy()
    view.cleanup()
  })
})
