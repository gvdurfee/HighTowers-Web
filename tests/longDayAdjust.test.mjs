/** @vitest-environment happy-dom */
import { createElement } from 'react'
import { act } from 'react-dom/test-utils'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { LongDayAdjustDialog } from '../src/components/LongDayAdjustDialog.tsx'
import { applySpacingToRows } from '../src/utils/coordinatorSpanTrackPlan.ts'
import {
  addReliefAircraft,
  dispatchFromSavedTeams,
  dispatchSortieFilenames,
  dispatchTeamLine,
  planDispatchSorties,
  repriceLockedTeam,
  requireDispatchAirport,
  tagDispatchTeams,
  attachPackedSorties,
} from '../src/services/teamDispatchSorties.ts'
import { buildReliefReturnFile, buildTeamSortieFile, draftTeamPlan } from '../src/services/teamPlanRecord.ts'

const VR114 = [
  { ptIdent: 'A', lat: 34.64166666, lon: -102.9 },
  { ptIdent: 'B', lat: 35.7, lon: -102.96666666 },
  { ptIdent: 'C', lat: 35.58333333, lon: -103.63333333 },
  { ptIdent: 'D', lat: 35.53333333, lon: -103.94166666 },
  { ptIdent: 'E', lat: 35.05833333, lon: -104.04166666 },
  { ptIdent: 'F', lat: 34.825, lon: -103.74166666 },
  { ptIdent: 'M1', lat: 34.65, lon: -103.78333333 },
]

const KLRU = { identifier: 'KLRU', name: 'Las Cruces', latitude: 32.289417, longitude: -106.921972 }
const KABQ = { identifier: 'KABQ', name: 'Albuquerque', latitude: 35.040194, longitude: -106.609139 }
const KSKX = { identifier: 'KSKX', name: 'Taos', latitude: 36.458222, longitude: -105.671667 }
const KTCC = { identifier: 'KTCC', name: 'Tucumcari', latitude: 35.182778, longitude: -103.603194 }
const KTCS = { identifier: 'KTCS', name: 'Truth or Consequences', latitude: 33.236944, longitude: -107.271667 }

function vrSpans() {
  return applySpacingToRows(
    VR114.slice(0, -1).map((point, index) => {
      const to = VR114[index + 1]
      return {
        fromPt: point.ptIdent,
        toPt: to.ptIdent,
        leftNm: point.ptIdent === 'A' ? '20' : '10',
        rightNm: '20',
        leftOffsetsText: '',
        rightOffsetsText: '',
        displayText: `${point.ptIdent}→${to.ptIdent}`,
      }
    }),
    { firstOffsetNm: 2.5, stepNm: 5 }
  )
}

function vrPlan() {
  return planDispatchSorties({
    aircraftCount: 3,
    routeType: 'VR',
    routeNumber: '114',
    waypoints: VR114,
    widthTexts: [],
    spans: vrSpans(),
    firstOffsetNm: 2.5,
    stepNm: 5,
    sortieBudgetNm: 400,
    ferryMode: 'staged-refuel',
    refuel: KTCC,
    airports: [KLRU, KABQ, KSKX],
    sides: { KLRU: 'inner', KABQ: 'outer', KSKX: 'inner' },
  })
}

function geometry() {
  return {
    aircraftCount: 3,
    routeType: 'VR',
    routeNumber: '114',
    waypoints: VR114,
    widthTexts: [],
    spans: vrSpans(),
    firstOffsetNm: 2.5,
    stepNm: 5,
    sortieBudgetNm: 400,
    ferryMode: 'staged-refuel',
    refuel: KTCC,
    sides: { KLRU: 'inner', KABQ: 'outer', KSKX: 'inner' },
  }
}

function render(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => {
    root.render(node)
  })
  return {
    host,
    unmount() {
      act(() => root.unmount())
      host.remove()
    },
  }
}

function typeIn(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('long day hours', () => {
  it('warns at 100 KTAS for 1032.3 NM and drops the warning when the day is under 8 hours', () => {
    const slow = dispatchTeamLine('KLRU', 'A', 'B', 3, 1032.3, 100)
    expect(slow).toContain('3 sorties, 1032.3 NM (≈ 10.3 h at 100 KTAS), includes ferry.')
    expect(slow).toContain(
      ' KLRU crew: ≈ 10.3 h total — long day. Consider a refuel airport, a closer crew, or another aircraft.'
    )
    const fast = dispatchTeamLine('KLRU', 'A', 'B', 3, 1032.3, 130)
    expect(fast).toContain('≈ 7.9 h at 130 KTAS')
    expect(fast.includes('long day.')).toBe(false)
    expect(fast).toContain('includes ferry.')
  })
})

describe('locked crew change', () => {
  it('reprices one crew and leaves the other crews and their sides in place', () => {
    const plan = vrPlan()
    if ('error' in plan) throw new Error(plan.error)
    const tagged = tagDispatchTeams(plan, [
      { id: 'team1', ident: 'KLRU' },
      { id: 'team2', ident: 'KABQ' },
      { id: 'team3', ident: 'KSKX' },
    ])
    const before = {
      KABQ: tagged.teams.find((team) => team.ident === 'KABQ'),
      KSKX: tagged.teams.find((team) => team.ident === 'KSKX'),
    }
    const klru = tagged.teams.find((team) => team.ident === 'KLRU')
    const swapped = repriceLockedTeam(tagged, {
      ...geometry(),
      ident: 'KLRU',
      teamId: klru.teamId,
      airport: KTCS,
      speedKtas: 130,
      side: 'inner',
    })
    if ('error' in swapped) throw new Error(swapped.error)
    expect(swapped.teams.find((team) => team.ident === 'KABQ')).toEqual(before.KABQ)
    expect(swapped.teams.find((team) => team.ident === 'KSKX')).toEqual(before.KSKX)
    expect(swapped.teams.find((team) => team.ident === 'KABQ').sorties.map((sortie) => sortie.side)).toEqual(
      before.KABQ.sorties.map((sortie) => sortie.side)
    )
    const moved = swapped.teams.find((team) => team.ident === 'KTCS')
    expect(moved.teamId).toBe(klru.teamId)
    expect(moved.fromPt).toBe(klru.fromPt)
    expect(moved.toPt).toBe(klru.toPt)
    expect(moved.speedKtas).toBe(130)
    expect(moved.sorties.find((sortie) => sortie.side)?.side).toBe('inner')
    expect(swapped.teams.some((team) => team.ident === 'KLRU')).toBe(false)
    const line = swapped.lines.find((item) => item.startsWith('KTCS:'))
    expect(line).toContain('at 130 KTAS')
    const saved = dispatchFromSavedTeams([
      {
        id: moved.teamId,
        label: 'KTCS',
        departure: KTCS,
        segmentFrom: moved.fromPt,
        segmentTo: moved.toPt,
        packedSorties: moved.sorties,
        speedKtas: 130,
        refuelStop: KTCC,
      },
    ])
    expect(saved.lines[0]).toContain('at 130 KTAS')
  })

  it('moves one sortie to an added aircraft and keeps the other crews', () => {
    const plan = vrPlan()
    if ('error' in plan) throw new Error(plan.error)
    const tagged = tagDispatchTeams(plan, [
      { id: 'team1', ident: 'KLRU' },
      { id: 'team2', ident: 'KABQ' },
      { id: 'team3', ident: 'KSKX' },
    ])
    const donor = tagged.teams.find((team) => team.ident === 'KSKX')
    const others = tagged.teams.filter((team) => team.ident !== 'KSKX')
    const added = addReliefAircraft(tagged, {
      ...geometry(),
      donorIdent: 'KSKX',
      donorTeamId: donor.teamId,
      home: KTCS,
      refuel: KTCC,
      speedKtas: 100,
    })
    if ('error' in added) throw new Error(added.error)
    for (const other of others) {
      expect(added.teams.find((team) => team.teamId === other.teamId)).toEqual(other)
    }
    const donorAfter = added.teams.find((team) => team.teamId === donor.teamId)
    expect(donorAfter.sortieCount).toBe(donor.sortieCount - 1)
    expect(donorAfter.fromPt).toBe(donor.fromPt)
    expect(donorAfter.toPt).toBe(donor.toPt)
    const relief = added.teams.find((team) => team.teamId === 'team4')
    expect(relief.relief).toBe(true)
    expect(relief.ident).toBe('KTCS')
    expect(relief.sorties).toHaveLength(2)
    expect(relief.sorties[0].returnHomeOnly).toBe(false)
    expect(relief.sorties[0].offsetsNm.length).toBeGreaterThan(0)
    expect(relief.sorties[0].departureIdent).toBe('KTCS')
    expect(relief.sorties[0].landingIdent).toBe('KTCC')
    expect(relief.sorties[1].returnHomeOnly).toBe(true)
    expect(relief.sorties[1].departureIdent).toBe('KTCC')
    expect(relief.sorties[1].landingIdent).toBe('KTCS')
    const names = dispatchSortieFilenames('VR114', added.teams)
    expect(new Set(names).size).toBe(names.length)
    const reliefNames = names.filter((name) => name.includes('KTCS'))
    expect(reliefNames.length).toBeGreaterThanOrEqual(2)
    const drafted = draftTeamPlan({
      flightPlanId: 'added',
      savedAt: '2026-12-02T00:00:00.000Z',
      crews: [
        { id: 'team1', label: 'KLRU', departure: KLRU },
        { id: 'team2', label: 'KABQ', departure: KABQ },
        { id: 'team3', label: 'KSKX', departure: KSKX },
      ],
      sides: { team1: 'inner', team2: 'outer', team3: 'inner' },
      segments: {
        team1: { from: 'A', to: 'M1', start: 'A' },
        team2: { from: 'A', to: 'M1', start: 'A' },
        team3: { from: 'A', to: 'M1', start: 'A' },
      },
    })
    const saved = attachPackedSorties(drafted, added)
    const donorSaved = saved.teams.find((team) => team.id === donor.teamId)
    expect(donorSaved.packedSorties).toHaveLength(donor.sortieCount - 1)
    const survey = buildTeamSortieFile({
      team: {
        ...saved.teams[0],
        id: 'team4',
        departure: KTCS,
        refuelStop: KTCC,
        packedSorties: [relief.sorties[0]],
        segmentFrom: relief.fromPt,
        segmentTo: relief.toPt,
      },
      routeLabel: 'VR114',
      points: VR114.map((point) => ({ ...point, originalName: point.ptIdent })),
      legWidths: vrSpans().map((row) => ({ leftNm: Number(row.leftNm), rightNm: Number(row.rightNm) })),
      sortieNumber: 1,
      firstOffsetNm: 2.5,
      stepNm: 5,
      homeIdent: 'KTCS',
      homes: ['KLRU', 'KABQ', 'KSKX', 'KTCS'],
    })
    expect(survey.filename).toMatch(/\.fpl$/)
    const back = buildReliefReturnFile({
      routeLabel: 'VR114',
      home: KTCS,
      refuel: KTCC,
      sortieNumber: 2,
    })
    expect(back.filename).toMatch(/KTCS/)
    expect(back.filename).not.toBe(survey.filename)
    expect(back.xml).toContain('KTCC')
    expect(back.xml).toContain('KTCS')
  })
})

describe('long day popup', () => {
  it('rejects an unknown ident and an airport with no coordinates', async () => {
    const calls = []
    const view = render(
      createElement(LongDayAdjustDialog, {
        ident: 'KLRU',
        sorties: [
          {
            number: 1,
            side: 'inner',
            surveySide: 'left',
            offsetsNm: [2.5],
            fromPt: 'A',
            toPt: 'B',
            departureIdent: 'KLRU',
            landingIdent: 'KLRU',
            distanceNm: 400,
            returnHomeOnly: false,
            startAt: 'A',
          },
        ],
        defaultSortieNumber: 1,
        knownRefuel: null,
        lookupAirport: async (code) => {
          if (code === 'KZZZ') return { error: 'Could not find airport: KZZZ' }
          return { airport: { identifier: 'KNOC', name: 'No coordinates' } }
        },
        onClose: () => {},
        onSwap: (airport) => calls.push(airport.identifier),
        onAdd: () => calls.push('add'),
      })
    )
    const home = view.host.querySelector('input[aria-label="Home airport"]')
    const apply = [...view.host.querySelectorAll('button')].find((button) => button.textContent === 'Apply')
    act(() => typeIn(home, 'KZZZ'))
    await act(async () => {
      apply.click()
    })
    expect(view.host.querySelector('[role="alert"]').textContent).toBe('Could not find airport: KZZZ')
    expect(calls).toEqual([])
    act(() => typeIn(home, 'KNOC'))
    await act(async () => {
      apply.click()
    })
    expect(view.host.querySelector('[role="alert"]').textContent).toBe('KNOC has no coordinates.')
    expect(calls).toEqual([])
    expect(requireDispatchAirport({ airport: { identifier: 'KNOC', latitude: Number.NaN, longitude: 1 } }).error).toBe(
      'KNOC has no coordinates.'
    )
    view.unmount()
  })
})
