import { describe, expect, it } from 'vitest'
import { saveNearExistingTower } from '../src/services/crewTowerExchange.ts'
import {
  PHOTO_ALTITUDE_BELOW_TERRAIN_FT,
  calculateTowerHeight,
  cameraAltitudeForTower,
} from '../src/utils/heightCalculation.ts'

const TERRAIN_FT = 4245
const PHOTO_1280_M_FT = 1280 * 3.28084

describe('camera altitude', () => {
  it('does not add 1,000 ft when the photo is slightly below the terrain', () => {
    const camera = cameraAltitudeForTower(PHOTO_1280_M_FT, TERRAIN_FT)
    expect(PHOTO_ALTITUDE_BELOW_TERRAIN_FT).toBe(300)
    expect(camera).toBe(TERRAIN_FT)
    expect(camera).not.toBe(TERRAIN_FT + 1000)
    const agl = calculateTowerHeight({
      topSliderValue: 0,
      bottomSliderValue: 800,
      measurementAreaHeight: 1000,
      focalLengthMm: 50,
      sensorHeightMm: 24,
      cameraAltitudeFt: camera,
      groundElevationFt: TERRAIN_FT,
      cameraLat: 35.59018,
      cameraLon: -103.64,
      towerLat: 35.59018,
      towerLon: -103.64,
    })
    expect(agl).toBe(0)
  })

  it('keeps the 1,000 ft fallback when the photo has no altitude', () => {
    expect(cameraAltitudeForTower(undefined, TERRAIN_FT)).toBe(TERRAIN_FT + 1000)
    expect(cameraAltitudeForTower(null, TERRAIN_FT)).toBe(TERRAIN_FT + 1000)
    expect(cameraAltitudeForTower(Number.NaN, TERRAIN_FT)).toBe(TERRAIN_FT + 1000)
    expect(cameraAltitudeForTower(0, TERRAIN_FT)).toBe(TERRAIN_FT + 1000)
  })

  it('keeps the 1,000 ft fallback when the photo is far below the terrain', () => {
    expect(cameraAltitudeForTower(TERRAIN_FT - 1000, TERRAIN_FT)).toBe(TERRAIN_FT + 1000)
  })

  it('uses a photo altitude that is above the terrain', () => {
    expect(cameraAltitudeForTower(TERRAIN_FT + 800, TERRAIN_FT)).toBe(TERRAIN_FT + 800)
  })
})

describe('duplicate save warning', () => {
  const here = { latitude: 35.59018, longitude: -103.64 }

  it('warns when the new tower is under 30 m from one already saved', () => {
    expect(saveNearExistingTower(here, [here])).toBe(true)
    expect(saveNearExistingTower(here, [{ latitude: here.latitude + 0.0002, longitude: here.longitude }])).toBe(true)
  })

  it('does not warn when the new tower is over 30 m away', () => {
    expect(saveNearExistingTower(here, [])).toBe(false)
    expect(saveNearExistingTower(here, [{ latitude: here.latitude + 0.001, longitude: here.longitude }])).toBe(false)
  })
})
