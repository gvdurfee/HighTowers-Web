import { describe, expect, it } from 'vitest'
import {
  buildTeamSortieFile,
  drawSavedTeam,
  laneTurnSentence,
  offsetRouteTurnDeg,
  teamSortieOffsetRoute,
} from '../src/services/teamPlanRecord.ts'
import { sortieNumberAfterCrewChange } from '../src/services/serpentineDisplay.ts'
import { nasrCycleDate, newestCachedCycle } from '../server/nasrCycle.js'
import { uniqueInOrder } from '../src/utils/uniqueInOrder.ts'

describe('Map View turn sentence', () => {
  it('shows the sortie max turn as a whole degree', () => {
    expect(laneTurnSentence(139.5)).toContain('140°')
    expect(laneTurnSentence(140)).toContain('about 140°')
  })

  it('drops the number when no real turn is available', () => {
    for (const missing of [undefined, null, 0, Number.NaN]) {
      const sentence = laneTurnSentence(missing)
      expect(sentence).not.toContain('155')
      expect(sentence).not.toMatch(/\d+°/)
      expect(sentence).toContain('Expect turns at lane entry and exit')
    }
  })
})

describe('Map View sortie turn matches the pilot brief', () => {
  const home = { identifier: 'KABQ', name: 'Albuquerque', latitude: 34.9, longitude: -106.2 }
  const east = { identifier: 'KEST', name: 'East', latitude: 35.5, longitude: -105.4 }
  const points = [
    { ptIdent: 'A', originalName: 'VR900-A', lat: 35.1, lon: -106.2, g1000Name: 'A' },
    { ptIdent: 'B', originalName: 'VR900-B', lat: 35.3, lon: -106.2, g1000Name: 'B' },
    { ptIdent: 'C', originalName: 'VR900-C', lat: 35.5, lon: -106.2, g1000Name: 'C' },
    { ptIdent: 'D', originalName: 'VR900-D', lat: 35.5, lon: -105.6, g1000Name: 'D' },
  ]
  const widths = points.slice(0, -1).map(() => ({ leftNm: 5, rightNm: 5 }))
  const packed = (number, fromPt, toPt, landing) => ({
    number,
    side: 'inner',
    surveySide: 'left',
    offsetsNm: [2.5],
    fromPt,
    toPt,
    departureIdent: home.identifier,
    landingIdent: landing.identifier,
    distanceNm: 20,
    returnHomeOnly: false,
    startAt: fromPt,
  })
  const team = {
    id: 'team1',
    label: 'KABQ',
    departure: home,
    landing: east,
    segmentFrom: 'A',
    segmentTo: 'D',
    startPoint: 'A',
    sorties: [],
    packedSorties: [packed(1, 'A', 'B', home), packed(2, 'B', 'D', east)],
  }

  it('uses each sortie file turn, not one fixed number', () => {
    const turns = [1, 2].map((number) => {
      const file = buildTeamSortieFile({
        team,
        routeLabel: 'VR900',
        points,
        legWidths: widths,
        sortieNumber: number,
        firstOffsetNm: 2.5,
        stepNm: 5,
        homeIdent: home.identifier,
        homes: [home.identifier],
      })
      const route = teamSortieOffsetRoute({
        team,
        points,
        legWidths: widths,
        sortieNumber: number,
        firstOffsetNm: 2.5,
        stepNm: 5,
        homeIdent: home.identifier,
        homes: [home.identifier],
      })
      expect(file.maxTurnDeg).toBe(offsetRouteTurnDeg(route))
      return file.maxTurnDeg
    })
    const drawn = drawSavedTeam({
      team,
      points,
      legWidths: widths,
      firstOffsetNm: 2.5,
      stepNm: 5,
      homes: [home.identifier],
    })
    expect(drawn.sorties.map((sortie) => sortie.turnDeg)).toEqual(turns)
    expect(turns[0]).not.toBe(turns[1])
    const sentences = turns.map((turn) => laneTurnSentence(turn))
    expect(sentences[0]).toContain(`${turns[0]}°`)
    expect(sentences[1]).toContain(`${turns[1]}°`)
    expect(sentences[0]).not.toBe(sentences[1])
  })
})

describe('point choices', () => {
  it('lists each point once, in first-seen order', () => {
    expect(uniqueInOrder(['G', 'H', 'G', 'A', 'H'])).toEqual(['G', 'H', 'A'])
    expect(uniqueInOrder([])).toEqual([])
  })
})

describe('Map View crew change', () => {
  it('selects Sortie 1 when the crew changes and keeps the sortie for the same crew', () => {
    expect(sortieNumberAfterCrewChange('team1', 'team2', 2)).toBe(1)
    expect(sortieNumberAfterCrewChange('team1', 'team1', 2)).toBe(2)
  })
})

describe('NASR cycle date', () => {
  it('steps 28 days from the 2026-10-29 anchor', () => {
    expect(nasrCycleDate('2026-11-18')).toBe('2026-10-29')
    expect(nasrCycleDate('2026-11-26')).toBe('2026-11-26')
    expect(nasrCycleDate('2026-12-23')).toBe('2026-11-26')
  })

  it('uses the newest cached cycle on or before today', () => {
    expect(newestCachedCycle(['2026-10-01', '2026-10-29', '2026-11-26'], '2026-11-18')).toBe('2026-10-29')
    expect(newestCachedCycle(['2026-11-26'], '2026-11-18')).toBe(null)
  })
})
