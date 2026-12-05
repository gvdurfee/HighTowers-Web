import { describe, expect, it } from 'vitest'
import {
  buildCrewTowerFile,
  clearNoTowerMarkForCrew,
  crewFileWithChoice,
  prefillCrewFromFlightPlanName,
  sortieReceiptStatus,
  withNoTowerMark,
  withoutNoTowerMark,
} from '../src/services/crewTowerExchange.ts'

const waypoints = [
  { id: 'a', originalName: 'VR114-A', sequence: 0, latitude: 34.64, longitude: -102.9 },
  { id: 'b', originalName: 'VR114-B', sequence: 1, latitude: 35.7, longitude: -102.97 },
]

const rows = [
  { id: 'home', teamId: 'team2', crew: 'KABQ', lineName: 'KABQ', number: 1, label: 'KABQ sortie 1' },
  { id: 'added', teamId: 'team4', crew: 'KABQ', lineName: 'Added KABQ', number: 1, label: 'Added KABQ sortie 1' },
]

function tower(partial = {}) {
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

describe('aircrew crew file reporting', () => {
  it('marks a sortie no towers, keeps the mark, and clears it when that crew file arrives', () => {
    const marked = withNoTowerMark([], 'Added KABQ', 1)
    const mission = { id: 'practice', noTowerMarks: marked }
    const stored = JSON.parse(JSON.stringify(mission))
    const before = sortieReceiptStatus(rows, [], stored.noTowerMarks)
    expect(before.find((row) => row.label === 'Added KABQ sortie 1')?.status).toBe('reported (no towers)')
    expect(before.find((row) => row.label === 'KABQ sortie 1')?.status).toBe('not received')

    const undone = withoutNoTowerMark(stored.noTowerMarks, 'Added KABQ', 1)
    expect(sortieReceiptStatus(rows, [], undone).every((row) => row.status === 'not received')).toBe(true)

    const again = withNoTowerMark(undone, 'Added KABQ', 1)
    const cleared = clearNoTowerMarkForCrew(again, 'Added KABQ', 1)
    expect(cleared).toEqual([])
    const afterUpload = sortieReceiptStatus(rows, [{ team: 'Added KABQ', sortie: 1 }], cleared)
    expect(afterUpload.find((row) => row.label === 'Added KABQ sortie 1')?.status).toBe('file received')
    expect(afterUpload.find((row) => row.label === 'KABQ sortie 1')?.status).toBe('not received')
  })

  it('matches a crew-chosen Added KABQ sortie and does not replace an automatic tag', () => {
    const untagged = buildCrewTowerFile({
      exportId: 'crew-choice',
      missionNumber: 'VR114-TEST',
      mtrRoute: 'VR114',
      waypoints,
      teams: null,
      towers: [tower()],
    })
    expect(untagged.team).toBeUndefined()
    const chosen = crewFileWithChoice(untagged, { team: 'Added KABQ', sortie: 1 })
    expect(chosen.team).toBe('Added KABQ')
    expect(chosen.sortie).toBe(1)
    const lines = sortieReceiptStatus(rows, [{ team: chosen.team, sortie: chosen.sortie }])
    expect(lines.find((row) => row.label === 'Added KABQ sortie 1')?.status).toBe('file received')
    expect(lines.find((row) => row.label === 'KABQ sortie 1')?.status).toBe('not received')

    const automatic = buildCrewTowerFile({
      exportId: 'auto-tag',
      missionNumber: 'VR114-TEST',
      mtrRoute: 'VR114',
      waypoints,
      teams: [
        {
          id: 'team2',
          label: 'KABQ',
          homeIdent: 'KABQ',
          sorties: [{ number: 1, fromPt: 'A', toPt: 'B', offsetsNm: [2.5] }],
        },
      ],
      towers: [tower({ waypointName: 'VR114-B', nearestWaypointId: 'b' })],
    })
    const kept = crewFileWithChoice(automatic, { team: 'Added KABQ', sortie: 2 })
    expect(kept.team).toBe('KABQ')
    expect(kept.sortie).toBe(1)
  })

  it('prefills team and sortie from a flight plan file name, including Added KABQ', () => {
    expect(prefillCrewFromFlightPlanName('VR114_KABQ_CC_S1.fpl')).toEqual({ team: 'KABQ', sortie: 1 })
    expect(prefillCrewFromFlightPlanName('C:\\mail\\VR114_ADDEDKABQ_DD_S1.fpl')).toEqual({
      team: 'Added KABQ',
      sortie: 1,
    })
    expect(prefillCrewFromFlightPlanName('VR114_KABQ_CC_S2_2.fpl')).toEqual({ team: 'KABQ', sortie: 2 })
    expect(prefillCrewFromFlightPlanName('notes.txt')).toBeNull()
  })
})
