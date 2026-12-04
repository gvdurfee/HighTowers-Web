import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { teamProgressCatalog } from '../src/services/teamPlanRecord.ts'
import {
  appendCrewTowers,
  buildCrewTowerFile,
  calendarDate,
  catalogReceiptRows,
  duplicateTowerPairs,
  fillDispatchTags,
  formGroupLabel,
  formGroups,
  parseCrewTowerFile,
  reviewCrewUpload,
  sortieReceiptId,
  sortieReceiptStatus,
  sortCrewTowerDrafts,
  TOWERS_PER_AIR_FORCE_FORM,
} from '../src/services/crewTowerExchange.ts'

const waypoints = [
  { id: 'a', originalName: 'VR114-A', sequence: 0, latitude: 34.64, longitude: -102.9 },
  { id: 'b', originalName: 'VR114-B', sequence: 1, latitude: 35.7, longitude: -102.97 },
  { id: 'c', originalName: 'VR114-C', sequence: 2, latitude: 35.58, longitude: -103.63 },
  { id: 'd', originalName: 'VR114-D', sequence: 3, latitude: 35.53, longitude: -103.94 },
  { id: 'e', originalName: 'VR114-E', sequence: 4, latitude: 35.06, longitude: -104.04 },
]

function sortie(number, fromPt, toPt, extras = {}) {
  return {
    number,
    fromPt,
    toPt,
    offsetsNm: [2.5],
    returnHomeOnly: false,
    ...extras,
  }
}

const teams = [
  {
    id: 'team1',
    label: 'KABQ',
    homeIdent: 'KABQ',
    sorties: [sortie(1, 'A', 'C'), sortie(2, 'C', 'A', { offsetsNm: [], returnHomeOnly: true })],
  },
  {
    id: 'team2',
    label: 'KLRU',
    homeIdent: 'KLRU',
    sorties: [sortie(1, 'D', 'E')],
  },
]

function tower(partial) {
  return {
    latitude: 34.64,
    longitude: -102.9,
    groundElevationFt: 4000,
    estimatedHeightFt: 180,
    reportTime: '2026-06-01T18:00:00.000Z',
    waypointName: 'VR114-A',
    ...partial,
  }
}

describe('crew tower file', () => {
  it('fills the flight date and leaves team and sortie off when there is no dispatch plan', () => {
    const file = buildCrewTowerFile({
      exportId: 'export-1',
      missionNumber: '26-1',
      mtrRoute: 'vr114',
      missionDate: '2026-06-02T15:00:00.000Z',
      fileDate: '2026-06-03',
      waypoints,
      teams: null,
      towers: [tower({})],
    })
    expect(file.formatVersion).toBe(1)
    expect(file.mtrRoute).toBe('VR114')
    expect(file.flightDate).toBe(calendarDate('2026-06-02T15:00:00.000Z'))
    expect(file.fileDate).toBe('2026-06-03')
    expect(file.team).toBeUndefined()
    expect(file.sortie).toBeUndefined()
    expect(file.towers[0].waypointName).toBe('VR114-A')
    expect(JSON.stringify(file)).not.toMatch(/data:image|annotatedImage|"photo"/)
  })

  it('tags the file from the one sortie that contains the towers', () => {
    const tags = fillDispatchTags({
      missionDate: '2026-06-02T15:00:00.000Z',
      teams,
      waypoints,
      towers: [tower({ waypointName: 'VR114-B' })],
    })
    expect(tags.team).toBe('KABQ')
    expect(tags.sortie).toBe(1)
  })

  it('omits team and sortie when the towers fall on more than one sortie', () => {
    const tags = fillDispatchTags({
      teams,
      waypoints,
      towers: [tower({ waypointName: 'VR114-A' }), tower({ waypointName: 'VR114-E', latitude: 35.06 })],
    })
    expect(tags.team).toBeUndefined()
    expect(tags.sortie).toBeUndefined()
  })

  it('tags the added aircraft as Added KABQ on sortie 1', () => {
    const addedTeams = [
      {
        id: 'team2',
        label: 'KABQ',
        homeIdent: 'KABQ',
        sorties: [sortie(1, 'A', 'C')],
      },
      {
        id: 'team4',
        label: 'KABQ',
        homeIdent: 'KABQ',
        sorties: [sortie(1, 'D', 'D')],
      },
    ]
    const file = buildCrewTowerFile({
      exportId: 'added-prac-file-01',
      missionNumber: 'VR114-TEST',
      mtrRoute: 'VR114',
      missionDate: '2026-06-03T18:00:00.000Z',
      fileDate: '2026-06-04',
      waypoints,
      teams: addedTeams,
      towers: [tower({ waypointName: 'VR114-D', nearestWaypointId: 'd', latitude: 35.53, longitude: -103.94 })],
    })
    expect(file.team).toBe('Added KABQ')
    expect(file.sortie).toBe(1)
    expect(`${file.team} sortie ${file.sortie}`).toBe('Added KABQ sortie 1')
    const homeOnly = fillDispatchTags({
      teams: [teams[0]],
      waypoints,
      towers: [tower({ waypointName: 'VR114-B' })],
    })
    expect(homeOnly.team).toBe('KABQ')
    expect(homeOnly.sortie).toBe(1)
  })

  it('uses the only survey sortie when a tower has no waypoint', () => {
    const tags = fillDispatchTags({
      teams: [teams[1]],
      waypoints,
      towers: [tower({ waypointName: undefined, nearestWaypointId: undefined, latitude: 0, longitude: 0 })],
    })
    expect(tags.team).toBe('KLRU')
    expect(tags.sortie).toBe(1)
  })

  it('round-trips the file and drops a photo if one was pasted in', () => {
    const built = buildCrewTowerFile({
      exportId: 'export-2',
      missionNumber: '26-1',
      mtrRoute: 'VR114',
      missionDate: '2026-06-02T15:00:00.000Z',
      fileDate: '2026-06-03',
      waypoints,
      teams: [teams[0]],
      towers: [tower({ notes: 'west of the ridge', noImageGps: true })],
    })
    const parsed = parseCrewTowerFile(JSON.stringify({ ...built, towers: [{ ...built.towers[0], photo: 'data:image/jpeg,abc' }] }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.file.exportId).toBe('export-2')
    expect(parsed.file.team).toBe('KABQ')
    expect(parsed.file.towers[0].notes).toBe('west of the ridge')
    expect(parsed.file.towers[0].noImageGps).toBe(true)
    expect(parsed.file.towers[0].photo).toBeUndefined()
  })

  it('rejects a second upload of the same export id and a file for another mission', () => {
    const file = buildCrewTowerFile({
      exportId: 'export-3',
      missionNumber: '26-1',
      mtrRoute: 'VR114',
      fileDate: '2026-06-03',
      waypoints: [],
      teams: null,
      towers: [tower({})],
    })
    expect(reviewCrewUpload({ file, missionNumber: '26-1', mtrRoute: 'VR114', knownExportIds: [] }).ok).toBe(true)
    const again = reviewCrewUpload({ file, missionNumber: '26-1', mtrRoute: 'VR114', knownExportIds: ['export-3'] })
    expect(again.ok).toBe(false)
    if (!again.ok) expect(again.message).toMatch(/already uploaded/)
    const other = reviewCrewUpload({ file, missionNumber: '26-2', mtrRoute: 'VR114', knownExportIds: [] })
    expect(other.ok).toBe(false)
  })

  it('appends a duplicate tower instead of replacing it', () => {
    const first = { id: 'a', latitude: 35, longitude: -106 }
    const second = { id: 'b', latitude: 35.00018, longitude: -106 }
    const far = { id: 'c', latitude: 35.0018, longitude: -106 }
    const merged = appendCrewTowers([first], [second, far])
    expect(merged.map((row) => row.id)).toEqual(['a', 'b', 'c'])
    expect(duplicateTowerPairs(merged).map(([left, right]) => [left.id, right.id])).toEqual([['a', 'b']])
  })

  it('orders towers along the route and starts a second form at tower 7', () => {
    const sorted = sortCrewTowerDrafts(
      [
        tower({ waypointName: 'VR114-E', reportTime: '2026-06-01T12:00:00.000Z', latitude: 35.06 }),
        tower({ waypointName: 'VR114-A', reportTime: '2026-06-01T19:00:00.000Z' }),
        tower({
          waypointName: 'VR114-A',
          reportTime: '2026-06-01T18:00:00.000Z',
          distanceNm: 1,
          latitude: 34.641,
        }),
      ],
      waypoints
    )
    expect(sorted.map((row) => row.reportTime)).toEqual([
      '2026-06-01T18:00:00.000Z',
      '2026-06-01T19:00:00.000Z',
      '2026-06-01T12:00:00.000Z',
    ])
    const seven = Array.from({ length: 7 }, (_, index) => ({ index }))
    const groups = formGroups(seven)
    expect(TOWERS_PER_AIR_FORCE_FORM).toBe(6)
    expect(groups).toHaveLength(2)
    expect(groups[0]).toHaveLength(6)
    expect(groups[1]).toEqual([{ index: 6 }])
    expect(formGroupLabel(1, 2, 7)).toBe('Form 2 of 2 (towers 7–7)')
    expect(formGroups([])).toEqual([[]])
  })

  it('marks packed survey sorties received without writing mile marks', () => {
    const plan = {
      flightPlanId: 'fp',
      savedAt: '2026-06-01T00:00:00.000Z',
      teams: [
        {
          id: 'team1',
          label: 'KABQ',
          departure: { identifier: 'KABQ', name: 'ABQ', latitude: 35, longitude: -106 },
          landing: null,
          segmentFrom: 'A',
          segmentTo: 'C',
          startPoint: null,
          sorties: [],
          packedSorties: [
            {
              number: 1,
              side: 'inner',
              surveySide: 'left',
              offsetsNm: [2.5],
              fromPt: 'A',
              toPt: 'C',
              departureIdent: 'KABQ',
              landingIdent: 'KABQ',
              distanceNm: 10,
              returnHomeOnly: false,
              startAt: 'A',
            },
            {
              number: 2,
              side: 'inner',
              surveySide: 'left',
              offsetsNm: [],
              fromPt: 'C',
              toPt: 'A',
              departureIdent: 'KABQ',
              landingIdent: 'KABQ',
              distanceNm: 10,
              returnHomeOnly: true,
              startAt: null,
            },
          ],
        },
        {
          id: 'team2',
          label: 'KLRU',
          departure: { identifier: 'KLRU', name: 'LRU', latitude: 32, longitude: -106 },
          landing: null,
          segmentFrom: 'D',
          segmentTo: 'E',
          startPoint: null,
          sorties: [],
          packedSorties: [
            {
              number: 1,
              side: 'outer',
              surveySide: 'right',
              offsetsNm: [2.5],
              fromPt: 'D',
              toPt: 'E',
              departureIdent: 'KLRU',
              landingIdent: 'KLRU',
              distanceNm: 8,
              returnHomeOnly: false,
              startAt: 'D',
            },
          ],
        },
      ],
    }
    const progress = { 'team1:1': { status: 'not-started' } }
    const catalog = teamProgressCatalog({ plan, points: [], legWidths: null })
    expect(catalog.map((row) => row.id)).toEqual([sortieReceiptId('team1', 1), sortieReceiptId('team2', 1)])
    const lines = sortieReceiptStatus(catalog, [
      { team: 'KABQ', sortie: 1 },
      { team: 'team2', sortie: 1 },
    ])
    expect(lines.map((row) => row.status)).toEqual(['file received', 'file received'])
    expect(progress).toEqual({ 'team1:1': { status: 'not-started' } })
    const unmarked = sortieReceiptStatus(catalog, [{ team: 'KABQ' }])
    expect(unmarked.every((row) => row.status === 'not received')).toBe(true)
  })

  it('updates who has reported after each accepted file and does not mark Added KABQ from the home file', () => {
    const airport = { identifier: 'KABQ', name: 'ABQ', latitude: 35, longitude: -106 }
    const packed = (number, fromPt, toPt) => ({
      number,
      side: 'inner',
      surveySide: 'left',
      offsetsNm: [2.5],
      fromPt,
      toPt,
      departureIdent: 'KABQ',
      landingIdent: 'KABQ',
      distanceNm: 10,
      returnHomeOnly: false,
      startAt: fromPt,
    })
    const plan = {
      flightPlanId: 'fp',
      savedAt: '2026-06-01T00:00:00.000Z',
      teams: [
        {
          id: 'team2',
          label: 'KABQ',
          departure: airport,
          landing: null,
          segmentFrom: 'A',
          segmentTo: 'C',
          startPoint: null,
          sorties: [],
          packedSorties: [packed(1, 'A', 'B'), packed(2, 'B', 'C')],
        },
        {
          id: 'team4',
          label: 'KABQ',
          departure: airport,
          landing: airport,
          segmentFrom: 'C',
          segmentTo: 'D',
          startPoint: null,
          sorties: [],
          packedSorties: [packed(1, 'C', 'D')],
        },
      ],
    }
    const linesFor = (files) =>
      sortieReceiptStatus(catalogReceiptRows(teamProgressCatalog({ plan, points: [], legWidths: null })), files)
    const none = linesFor([])
    expect(none.map((row) => row.label)).toEqual(['KABQ sortie 1', 'KABQ sortie 2', 'Added KABQ sortie 1'])
    expect(none.every((row) => row.status === 'not received')).toBe(true)
    const home = linesFor([{ team: 'KABQ', sortie: 1 }])
    expect(home.find((row) => row.label === 'KABQ sortie 1')?.status).toBe('file received')
    expect(home.find((row) => row.label === 'Added KABQ sortie 1')?.status).toBe('not received')
    expect(home.filter((row) => row.status === 'file received')).toHaveLength(1)
    const both = linesFor([
      { team: 'KABQ', sortie: 1 },
      { team: 'Added KABQ', sortie: 1 },
    ])
    expect(both.find((row) => row.label === 'Added KABQ sortie 1')?.status).toBe('file received')
    expect(both.find((row) => row.label === 'KABQ sortie 2')?.status).toBe('not received')
  })

  it('shows the accepted or rejected crew-file message under Choose File', () => {
    const source = readFileSync(new URL('../src/pages/ReportFormPage.tsx', import.meta.url), 'utf8')
    const upload = source.indexOf('aria-label="Upload crew tower file"')
    const notice = source.indexOf('uploadNotice.text')
    const who = source.indexOf('Who has reported')
    const generate = source.indexOf('Generate PDF Report')
    const refreshed = source.indexOf('setAcceptedImports(rows)')
    const accepted = source.indexOf('The mission header was left as it is.')
    expect(upload).toBeGreaterThan(-1)
    expect(notice).toBeGreaterThan(upload)
    expect(notice).toBeLessThan(who)
    expect(source.slice(generate).includes('uploadNotice')).toBe(false)
    expect(refreshed).toBeGreaterThan(-1)
    expect(refreshed).toBeLessThan(accepted)
  })
})
