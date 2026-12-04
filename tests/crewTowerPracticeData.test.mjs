import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  duplicateTowerPairs,
  formGroups,
  parseCrewTowerFile,
  sortCrewTowerDrafts,
  TOWERS_PER_AIR_FORCE_FORM,
} from '../src/services/crewTowerExchange.ts'

const demoDir = join(process.cwd(), 'test-data/td-crew-file-demo')
const waypoints = [
  { id: 'wp-A', originalName: 'VR114-A', sequence: 0, latitude: 34.64166666, longitude: -102.9 },
  { id: 'wp-B', originalName: 'VR114-B', sequence: 1, latitude: 35.7, longitude: -102.96666666 },
  { id: 'wp-C', originalName: 'VR114-C', sequence: 2, latitude: 35.58333333, longitude: -103.63333333 },
  { id: 'wp-D', originalName: 'VR114-D', sequence: 3, latitude: 35.53333333, longitude: -103.94166666 },
  { id: 'wp-E', originalName: 'VR114-E', sequence: 4, latitude: 35.05833333, longitude: -104.04166666 },
  { id: 'wp-F', originalName: 'VR114-F', sequence: 5, latitude: 34.825, longitude: -103.74166666 },
  { id: 'wp-M1', originalName: 'VR114-M1', sequence: 6, latitude: 34.65, longitude: -103.78333333 },
]

function loadFiles() {
  return readdirSync(demoDir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => {
      const parsed = parseCrewTowerFile(readFileSync(join(demoDir, name), 'utf8'))
      if (!parsed.ok) throw new Error(parsed.message)
      return parsed.file
    })
}

describe('practice crew files', () => {
  it('splits eight towers across two Air Force forms and flags the close pair', () => {
    const files = loadFiles()
    expect(files.length).toBeGreaterThanOrEqual(3)
    const towers = files.flatMap((file) =>
      file.towers.map((tower, index) => ({
        ...tower,
        id: `${file.exportId}-${index}`,
      }))
    )
    expect(towers).toHaveLength(8)
    const sorted = sortCrewTowerDrafts(towers, waypoints)
    const groups = formGroups(sorted)
    expect(TOWERS_PER_AIR_FORCE_FORM).toBe(6)
    expect(groups).toHaveLength(2)
    expect(groups[0]).toHaveLength(6)
    expect(groups[1]).toHaveLength(2)
    expect(duplicateTowerPairs(sorted)).toHaveLength(1)
    const crews = new Set(files.map((file) => file.team))
    expect(crews.has('KLRU')).toBe(true)
    expect(crews.has('KABQ')).toBe(true)
    expect(crews.has('KSKX')).toBe(true)
    expect(crews.has('Added KABQ')).toBe(true)
    const added = files.find((file) => file.exportId === 'added-prac-file-01')
    expect(added?.team).toBe('Added KABQ')
    expect(added?.sortie).toBe(1)
    const readme = readFileSync(join(demoDir, 'README.md'), 'utf8')
    expect(readme).toContain('Mission Number VR114-TEST')
    expect(readme).toContain('MTR Route VR114')
    expect(readme).toContain('Save Mission Changes')
  })
})
