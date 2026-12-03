import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  apiService,
  faaRouteListMissingMessage,
  resetRouteCache,
  routeEndNamesMissingPoint,
} from '../src/services/api.ts'

const VR114_SHORT = [
  { ptIdent: 'A', nxPoint: 'B', latitude: 34.64166666, longitude: -102.9 },
  { ptIdent: 'B', nxPoint: 'C', latitude: 35.7, longitude: -102.96666666 },
  { ptIdent: 'C', nxPoint: 'D', latitude: 35.58333333, longitude: -103.63333333 },
  { ptIdent: 'D', nxPoint: 'E', latitude: 35.53333333, longitude: -103.94166666 },
  { ptIdent: 'E', nxPoint: 'F', latitude: 35.05833333, longitude: -104.04166666 },
  { ptIdent: 'F', nxPoint: 'M1', latitude: 34.825, longitude: -103.74166666 },
]

const VR114_FULL = [
  ...VR114_SHORT.slice(0, 5),
  { ptIdent: 'F', nxPoint: 'M1', latitude: 34.825, longitude: -103.74166666 },
  { ptIdent: 'M1', nxPoint: '', latitude: 34.65, longitude: -103.78333333 },
]

function arcGis(points) {
  return {
    features: points.map((point) => ({
      attributes: {
        PT_IDENT: point.ptIdent,
        NX_POINT: point.nxPoint,
        WGS_DLAT: point.latitude,
        WGS_DLONG: point.longitude,
      },
    })),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  resetRouteCache()
})

describe('public route fallback', () => {
  it('refuses VR114 A–F when F names M1, and loads the full A–M1 list', () => {
    expect(routeEndNamesMissingPoint(VR114_SHORT)).toEqual({ last: 'F', missing: 'M1' })
    expect(routeEndNamesMissingPoint(VR114_FULL)).toBeNull()
    expect(faaRouteListMissingMessage('VR114', 'F', 'M1')).toBe(
      'The local Federal Aviation Administration (FAA) route list did not load. The public map for VR114 ends at F and names M1, which is not in the list, so the route was not used.'
    )
  })

  it('refuses the public map for VR114 and keeps the seven-point FAA list', async () => {
    const refused = faaRouteListMissingMessage('VR114', 'F', 'M1')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const href = String(url)
        if (href.includes('/api/mtr/waypoints')) {
          return new Response(JSON.stringify({ waypoints: [] }), { status: 200 })
        }
        return new Response(JSON.stringify(arcGis(VR114_SHORT)), { status: 200 })
      })
    )
    await expect(apiService.fetchRouteData('VR', '114')).rejects.toThrow(refused)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            waypoints: VR114_FULL.map((point) => ({
              originalName: `VR114-${point.ptIdent}`,
              g1000Name: point.ptIdent,
              latitude: point.latitude,
              longitude: point.longitude,
              ptIdent: point.ptIdent,
              nxPoint: point.nxPoint,
            })),
          }),
          { status: 200 }
        )
      )
    )
    const loaded = await apiService.fetchRouteData('VR', '114')
    expect(loaded.map((point) => point.ptIdent)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'M1'])
  })
})
