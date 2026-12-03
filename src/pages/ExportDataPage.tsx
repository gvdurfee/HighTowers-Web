import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import {
  defaultTowerEntries,
  fromPersistedStructure,
  fromPersistedLighting,
} from '@/types/reportForm'
import {
  buildRouteSurveyTowerNotes,
  routeSurveyAglField,
  routeSurveyMslField,
} from '@/utils/routeSurveyTowerRow'
import type { TowerLocationRecord, TowerReportRecord, WaypointRecord } from '@/db/schema'
import {
  airForceTowerEntry,
  formGroups,
  NEW_MEXICO_WING,
  sortCrewTowerDrafts,
} from '@/services/crewTowerExchange'
import {
  generateAirForceReportPdf,
  type ReportFormData,
} from '@/services/pdfReportService'
import { downloadPdfFile } from '@/services/towerPhotoPdf'
import { additionalNotesForPdf } from '@/constants/reportCopy'
import { ContentPackMissionCloseout } from '@/components/ContentPackMissionCloseout'

function formatDateForDisplay(dateStr: string): string {
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  })
}

function formatCoordinate(value: number, isLatitude: boolean): string {
  const direction = isLatitude ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W'
  const absVal = Math.abs(value)
  const d = Math.floor(absVal)
  const m = (absVal - d) * 60
  return `${direction}${d}°${m.toFixed(2)}'`
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function loadTowersInRouteOrder(missionId: string): Promise<{
  towers: Array<{ report: TowerReportRecord; loc: TowerLocationRecord }>
  waypoints: WaypointRecord[]
}> {
  const mission = await db.missions.get(missionId)
  const reports = await db.towerReports.where('missionId').equals(missionId).toArray()
  const locations = await Promise.all(reports.map((report) => db.towerLocations.get(report.towerLocationId)))
  let waypoints: WaypointRecord[] = []
  if (mission?.flightPlanId) {
    waypoints = await db.waypoints.where('flightPlanId').equals(mission.flightPlanId).sortBy('sequence')
  }
  const crewWaypoints = waypoints.map((waypoint) => ({
    id: waypoint.id,
    originalName: waypoint.originalName,
    sequence: waypoint.sequence,
    latitude: waypoint.latitude,
    longitude: waypoint.longitude,
  }))
  const drafts = reports.flatMap((report, index) => {
    const loc = locations[index]
    if (!loc) return []
    return [
      {
        report,
        loc,
        latitude: loc.latitude,
        longitude: loc.longitude,
        groundElevationFt: loc.elevation,
        nearestWaypointId: loc.nearestWaypointId,
        distanceNm: loc.distanceFromWaypoint,
        bearingDeg: loc.bearingFromWaypoint,
        reportTime: report.reportDate,
      },
    ]
  })
  return {
    towers: sortCrewTowerDrafts(drafts, crewWaypoints).map((row) => ({ report: row.report, loc: row.loc })),
    waypoints,
  }
}

export function ExportDataPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as {
    missionId?: string
    reportData?: ReportFormData
  } | null

  const missions = useLiveQuery(() =>
    db.missions.toArray().then((a) => a.sort((x, y) => y.date.localeCompare(x.date)))
  )

  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(
    state?.missionId ?? null
  )
  const [formData, setFormData] = useState<ReportFormData | null>(state?.reportData ?? null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  /** When true, hide ForeFlight pack upload (PDF-only close-out). */
  const [noContentPackUpdate, setNoContentPackUpdate] = useState(false)
  /** Header-only Air Force PDF: mission ID plus a no-towers note; no photos or map. */
  const [noNewTowers, setNoNewTowers] = useState(false)

  const selectedMission = selectedMissionId
    ? (missions ?? []).find((m) => m.id === selectedMissionId)
    : null

  useEffect(() => {
    if (state?.missionId && state?.reportData) {
      setSelectedMissionId(state.missionId)
      setFormData(state.reportData)
    }
  }, [state?.missionId, state?.reportData])

  useEffect(() => {
    if (!selectedMissionId || !selectedMission || formData) return
    const mission = selectedMission
    async function loadFormFromDb() {
      const m = await db.missions.get(mission.id)
      if (!m) return
      const reports = await db.towerReports
        .where('missionId')
        .equals(mission.id)
        .sortBy('reportDate')
      const locations = await Promise.all(
        reports.map((r) => db.towerLocations.get(r.towerLocationId))
      )
      let wps: WaypointRecord[] = []
      if (m.flightPlanId) {
        wps = await db.waypoints
          .where('flightPlanId')
          .equals(m.flightPlanId)
          .sortBy('sequence')
      }
      const entries = defaultTowerEntries()
      for (let i = 0; i < Math.min(reports.length, 6); i++) {
        const r = reports[i]
        const loc = locations[i]
        if (!loc) continue
        const notes = buildRouteSurveyTowerNotes(loc, wps, r.notes)
        entries[i] = {
          structureType: fromPersistedStructure(r.structureType),
          lighting: fromPersistedLighting(r.structureLighting),
          latitude: formatCoordinate(loc.latitude, true),
          longitude: formatCoordinate(loc.longitude, false),
          agl: routeSurveyAglField(loc, r.estimatedHeight),
          msl: routeSurveyMslField(loc),
          notes,
        }
      }
      setFormData({
        pocName: m.pocName ?? '',
        capUnit: m.capUnit ?? '',
        phone: m.phone ?? '',
        email: m.email ?? '',
        missionNumber: m.missionNumber ?? '',
        mtrRoute: m.mtrRoute ?? '',
        date: m.date ? formatDateForDisplay(m.date) : '',
        additionalNotes: additionalNotesForPdf(m.notes ?? ''),
        towerEntries: entries,
      })
    }
    loadFormFromDb()
  }, [selectedMissionId, selectedMission?.id, formData])

  const handleGeneratePdf = async () => {
    if (!selectedMissionId || !formData) {
      setErrorMessage('Please select a mission and ensure form data is loaded.')
      return
    }
    setIsGenerating(true)
    setErrorMessage(null)
    setStatusMessage(null)
    try {
      const mission = await db.missions.get(selectedMissionId)
      const name = (mission?.name ?? 'Report').replace(/\s+/g, '_')
      const dateStr = formData.date.replace(/\//g, '-')
      if (noNewTowers) {
        const pdfBytes = await generateAirForceReportPdf(
          selectedMissionId,
          { ...formData, towerEntries: defaultTowerEntries() },
          { noNewTowers: true }
        )
        downloadPdfFile(`AirForce_Report_${name}_${dateStr}.pdf`, pdfBytes)
        setStatusMessage('Downloaded 1 Air Force form.')
        return
      }
      const { towers, waypoints } = await loadTowersInRouteOrder(selectedMissionId)
      const groups = formGroups(towers)
      for (let index = 0; index < groups.length; index += 1) {
        const entries = defaultTowerEntries()
        groups[index].forEach((row, rowIndex) => {
          entries[rowIndex] = airForceTowerEntry(row.loc, row.report, waypoints)
        })
        const pdfBytes = await generateAirForceReportPdf(
          selectedMissionId,
          { ...formData, towerEntries: entries },
          { orderedReportIds: groups[index].map((row) => row.report.id) }
        )
        const formSuffix = groups.length > 1 ? `_form${index + 1}` : ''
        downloadPdfFile(`AirForce_Report_${name}${formSuffix}_${dateStr}.pdf`, pdfBytes)
        if (index < groups.length - 1) await pause(300)
      }
      setStatusMessage(
        groups.length === 1
          ? 'Downloaded 1 Air Force form.'
          : `Downloaded ${groups.length} Air Force forms.`
      )
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : 'Failed to generate PDF')
    } finally {
      setIsGenerating(false)
    }
  }

  const isReady = !!selectedMission && !!formData
  const isComplete =
    formData &&
    !!formData.pocName.trim() &&
    !!formData.capUnit.trim() &&
    !!formData.phone.trim() &&
    !!formData.email.trim() &&
    !!formData.missionNumber.trim() &&
    !!formData.mtrRoute.trim() &&
    !!formData.date.trim()

  return (
    <div className="app-page-shell overflow-auto">
      <div className="app-panel w-full p-6 md:p-8 space-y-8">
        <header>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Export Reported Data</h1>
          <p className="text-gray-600">
            Mission close-out: deliver the Air Force Route Survey Report PDF to the customer, and
            optionally update the ForeFlight content pack when this mission added towers or improved
            coordinates.
          </p>
        </header>

        {!selectedMissionId && (missions ?? []).length > 0 && (
          <div className="max-w-md">
            <label className="block text-sm font-medium text-gray-700 mb-2">Select mission</label>
            <select
              value={selectedMissionId ?? ''}
              onChange={(e) => {
                setSelectedMissionId(e.target.value || null)
                setFormData(null)
                setNoNewTowers(false)
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            >
              <option value="">Choose a mission…</option>
              {(missions ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        <div className="space-y-8">
        {selectedMission && formData && (
          <div className="p-4 bg-gray-50 rounded-xl border border-gray-200">
            <h2 className="font-semibold text-gray-900 mb-2">{selectedMission.name}</h2>
            <p className="text-sm text-gray-600">
              {formData.missionNumber} · {formData.mtrRoute} · {formData.date}
            </p>
            <p className="text-sm text-gray-600 mt-1">
              POC: {formData.pocName} · {formData.capUnit}
            </p>
          </div>
        )}

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-gray-900">Air Force report (PDF)</h2>
          <p className="text-sm text-gray-600">
            {noNewTowers
              ? 'The PDF will include mission identification and a note that no new towers were found. Tower rows, photos, and the mission map are left out.'
              : `Each form holds six towers in route order. Tower 7 starts form 2. ${NEW_MEXICO_WING} is the supplier. Crew and team names are not printed. The map is included when Mapbox is configured.`}
          </p>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={noNewTowers}
              onChange={(e) => {
                const checked = e.target.checked
                setNoNewTowers(checked)
                if (checked) setNoContentPackUpdate(true)
              }}
              className="mt-1 h-4 w-4 rounded border-gray-300 text-cap-ultramarine focus:ring-cap-ultramarine"
            />
            <span className="text-sm text-gray-800">
              <span className="font-medium text-gray-900">
                No new towers found on this mission
              </span>
              <span className="block text-gray-600 mt-0.5">
                Check this when the Air Force still needs a report but there is nothing new to
                chart. The first row&apos;s Notes column will read &ldquo;No new towers were found
                on this mission.&rdquo; Mission number, route, date, and contact fields stay filled
                in. Tower checkboxes, photos, and the mission map are left blank.
              </span>
            </span>
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handleGeneratePdf}
              disabled={!isReady || !isComplete || isGenerating}
              className="px-4 py-2 bg-cap-ultramarine text-white rounded-lg font-medium hover:bg-cap-ultramarine/90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isGenerating ? 'Generating…' : 'Generate & Download PDF'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/report-form')}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              Back to Report Form
            </button>
          </div>
          {statusMessage && (
            <p className="text-sm text-green-700" role="status">{statusMessage}</p>
          )}
          {errorMessage && (
            <div className="p-4 bg-red-50 text-cap-pimento rounded-lg">{errorMessage}</div>
          )}
          {selectedMissionId && !formData && (
            <p className="text-sm text-gray-500">Loading mission data…</p>
          )}
        </section>
        </div>

        {selectedMission && (
          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">ForeFlight content pack (optional)</h2>
              <p className="text-sm text-gray-600 mt-1">
                If this mission added towers or improved coordinates versus the pack you imported in
                ForeFlight, upload that pack below, preview changes, and download an updated{' '}
                <strong>.zip</strong> for your Wing maintainer. Processing stays in this browser — nothing
                is uploaded to a server.
              </p>
            </div>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={noContentPackUpdate}
                onChange={(e) => setNoContentPackUpdate(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-gray-300 text-cap-ultramarine focus:ring-cap-ultramarine"
              />
              <span className="text-sm text-gray-800">
                <span className="font-medium text-gray-900">
                  No content pack update for this mission
                </span>
                <span className="block text-gray-600 mt-0.5">
                  Check this when you did not add new towers or change coordinates versus the pack
                  you flew with — only the PDF is needed.
                </span>
              </span>
            </label>

            {!noContentPackUpdate && (
              <ContentPackMissionCloseout selectedMission={selectedMission} />
            )}
          </section>
        )}
        </div>
      </div>
    </div>
  )
}
