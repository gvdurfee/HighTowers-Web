import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import type { CrewTowerImportRecord, MissionRecord, WaypointRecord } from '@/db/schema'
import { generateId } from '@/utils/id'
import {
  defaultTowerEntries,
  STRUCTURE_OPTIONS,
  LIGHTING_OPTIONS,
  type TowerEntry,
  type StructureType,
  type Lighting,
} from '@/types/reportForm'
import { teamProgressCatalog } from '@/services/teamPlanRecord'
import {
  airForceTowerEntry,
  catalogReceiptRows,
  duplicateTowerPairs,
  formGroupLabel,
  formGroups,
  NEW_MEXICO_WING,
  clearNoTowerMarkForCrew,
  parseCrewTowerFile,
  reviewCrewUpload,
  sortieReceiptStatus,
  withNoTowerMark,
  withoutNoTowerMark,
  sortCrewTowerDrafts,
  TOWERS_PER_AIR_FORCE_FORM,
} from '@/services/crewTowerExchange'
import { GuidedHint } from '@/components/GuidedHint'
import { useHintsSeen } from '@/hooks/useHintsSeen'
import {
  ADDITIONAL_NOTES_DEFAULT,
  ADDITIONAL_NOTES_MAX_LENGTH,
  clampAdditionalNotesInput,
} from '@/constants/reportCopy'

const HINT_REPORT_MISSION = 'reportForm.mission'
const HINT_REPORT_SAVE_FP = 'reportForm.saveFlightPlan'
const HINT_REPORT_POC = 'reportForm.pointOfContact'
const HINT_REPORT_MISSION_INFO = 'reportForm.missionInfo'
const HINT_REPORT_TOWERS = 'reportForm.towerObservations'
const HINT_REPORT_NOTES = 'reportForm.additionalNotes'

function missionNotesForForm(mission: MissionRecord): string {
  const t = (mission.notes ?? '').trim()
  return t.length > 0 ? t : ADDITIONAL_NOTES_DEFAULT
}

function notesToPersist(textareaValue: string): string | undefined {
  const t = textareaValue.trim()
  if (!t || t === ADDITIONAL_NOTES_DEFAULT) return undefined
  return t
}

type FormTower = { reportId: string; entry: TowerEntry }

async function loadFormTowers(mission: MissionRecord): Promise<FormTower[]> {
  const reports = await db.towerReports.where('missionId').equals(mission.id).toArray()
  const locations = await Promise.all(reports.map((report) => db.towerLocations.get(report.towerLocationId)))
  let waypoints: WaypointRecord[] = []
  if (mission.flightPlanId) {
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
  return sortCrewTowerDrafts(drafts, crewWaypoints).map((row) => ({
    reportId: row.report.id,
    entry: airForceTowerEntry(row.loc, row.report, waypoints),
  }))
}

function parseDate(s: string): Date | null {
  const trimmed = s.trim()
  if (!trimmed) return null
  const mmddyyyyNoSlashes = trimmed.match(/^(\d{2})(\d{2})(\d{4})$/)
  if (mmddyyyyNoSlashes) {
    const [, m, d, y] = mmddyyyyNoSlashes
    const date = new Date(parseInt(y!, 10), parseInt(m!, 10) - 1, parseInt(d!, 10))
    return isNaN(date.getTime()) ? null : date
  }
  const mmddyyyy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (mmddyyyy) {
    const [, m, d, y] = mmddyyyy
    const date = new Date(parseInt(y!, 10), parseInt(m!, 10) - 1, parseInt(d!, 10))
    return isNaN(date.getTime()) ? null : date
  }
  const parsed = new Date(trimmed)
  return isNaN(parsed.getTime()) ? null : parsed
}

function formatDateForDisplay(date: Date): string {
  return date.toLocaleDateString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  })
}

/** MTR route: uppercase letters and digits only (e.g. IR111, VR108) */
function normalizeMtrRouteInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

function formatDateInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8) // MMDDYYYY
  const mm = digits.slice(0, 2)
  const dd = digits.slice(2, 4)
  const yyyy = digits.slice(4, 8)
  if (digits.length <= 2) return mm
  if (digits.length <= 4) return `${mm}/${dd}`
  return `${mm}/${dd}/${yyyy}`
}

function formatPhoneInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 10) // XXXXXXXXXX
  const a = digits.slice(0, 3)
  const b = digits.slice(3, 6)
  const c = digits.slice(6, 10)
  if (digits.length <= 3) return a
  if (digits.length <= 6) return `${a}-${b}`
  return `${a}-${b}-${c}`
}

export function ReportFormPage() {
  const navigate = useNavigate()
  const { isSeen, markSeen, resetAll } = useHintsSeen()
  const missions = useLiveQuery(() =>
    db.missions.toArray().then((a) => a.sort((x, y) => y.date.localeCompare(x.date)))
  )
  const flightPlans = useLiveQuery(() =>
    db.flightPlans.toArray().then((a) => a.sort((x, y) => x.name.localeCompare(y.name)))
  )

  const [selectedMissionId, setSelectedMissionId] = useState<string | null>(null)
  const [pocName, setPocName] = useState('')
  const [capUnit, setCapUnit] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [missionNumber, setMissionNumber] = useState('')
  const [mtrRoute, setMtrRoute] = useState('')
  const [date, setDate] = useState('')
  const [additionalNotes, setAdditionalNotes] = useState(ADDITIONAL_NOTES_DEFAULT)
  const [formTowers, setFormTowers] = useState<FormTower[]>([])
  const [formPage, setFormPage] = useState(0)
  const [uploadNotice, setUploadNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null)
  const [acceptedImports, setAcceptedImports] = useState<CrewTowerImportRecord[] | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedFlightPlanToAssociate, setSelectedFlightPlanToAssociate] = useState<string | null>(null)
  const [showSaveConfirmation, setShowSaveConfirmation] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [showHelp, setShowHelp] = useState(false)

  const selectedMission = selectedMissionId
    ? (missions ?? []).find((m) => m.id === selectedMissionId)
    : null

  const isComplete =
    !!pocName.trim() &&
    !!capUnit.trim() &&
    !!phone.trim() &&
    !!email.trim() &&
    !!missionNumber.trim() &&
    !!mtrRoute.trim() &&
    !!date.trim()

  const loadTowerEntries = useCallback(async (mission: MissionRecord) => {
    const towers = await loadFormTowers(mission)
    setFormTowers(towers)
    setFormPage((page) => Math.min(page, Math.max(0, formGroups(towers).length - 1)))
  }, [])

  const populateFromMission = useCallback((mission: MissionRecord) => {
    setPocName(mission.pocName ?? '')
    setCapUnit(mission.capUnit ?? '')
    setPhone(formatPhoneInput(mission.phone ?? ''))
    setEmail(mission.email ?? '')
    setMissionNumber(mission.missionNumber ?? '')
    setMtrRoute(normalizeMtrRouteInput(mission.mtrRoute ?? ''))
    setDate(mission.date ? formatDateForDisplay(new Date(mission.date)) : '')
    setAdditionalNotes(clampAdditionalNotesInput(missionNotesForForm(mission)))
  }, [])

  useEffect(() => {
    if (selectedMission && date) {
      loadTowerEntries(selectedMission)
    } else if (!selectedMissionId) {
      setFormTowers([])
      setFormPage(0)
    }
  }, [selectedMissionId, selectedMission, date, loadTowerEntries, reloadKey])

  useEffect(() => {
    if (selectedMission) {
      populateFromMission(selectedMission)
      loadTowerEntries(selectedMission)
    }
  }, [selectedMission?.id])

  /** ForeFlight Content Pack (and other flows) update `mission.notes` without changing id — sync Additional Notes only. */
  useEffect(() => {
    if (!selectedMission) return
    setAdditionalNotes(clampAdditionalNotesInput(missionNotesForForm(selectedMission)))
  }, [selectedMission?.id, selectedMission?.notes])

  useEffect(() => {
    if (missions && missions.length > 0 && !selectedMissionId && !missionNumber && !mtrRoute) {
      const recent = missions.find(
        (m) =>
          m.missionNumber &&
          m.mtrRoute &&
          !m.isCompleted
      )
      if (recent) {
        setSelectedMissionId(recent.id)
        populateFromMission(recent)
      }
    }
  }, [missions, selectedMissionId, missionNumber, mtrRoute, populateFromMission])

  const saveMission = async () => {
    setErrorMessage(null)
    const mn = missionNumber.trim()
    const mtr = mtrRoute.trim()
    const dateStr = date.trim()
    if (!mn || !mtr || !dateStr) {
      setErrorMessage('Please fill in Mission Number, MTR Route, and Date')
      return
    }
    const missionDate = parseDate(dateStr)
    if (!missionDate) {
      setErrorMessage('Invalid date format. Use MM/DD/YYYY')
      return
    }

    try {
      if (selectedMission) {
        await db.missions.update(selectedMission.id, {
          missionNumber: mn,
          mtrRoute: mtr,
          date: missionDate.toISOString(),
          name: `Mission ${mn} - ${mtr}`,
          pocName: pocName.trim() || undefined,
          capUnit: capUnit.trim() || undefined,
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          notes: notesToPersist(additionalNotes),
        })
        for (const row of formTowers) {
          await db.towerReports.update(row.reportId, {
            structureType: row.entry.structureType || undefined,
            structureLighting: row.entry.lighting || undefined,
            notes: row.entry.notes.trim() || undefined,
          })
        }
        setShowSaveConfirmation(true)
        setTimeout(() => setShowSaveConfirmation(false), 2000)
      } else {
        const missionName = `Mission ${mn} - ${mtr}`
        const missionId = generateId()
        let flightPlanId: string | undefined
        const mtrUpper = mtr.toUpperCase()
        const plan = (flightPlans ?? []).find((p) => {
          const name = p.name.trim().toUpperCase()
          return name === mtrUpper || name.startsWith(mtrUpper + ' ') || name.startsWith(mtrUpper + '-')
        })
        if (plan) flightPlanId = plan.id

        await db.missions.add({
          id: missionId,
          name: missionName,
          date: missionDate.toISOString(),
          missionNumber: mn,
          mtrRoute: mtr,
          pocName: pocName.trim() || undefined,
          capUnit: capUnit.trim() || undefined,
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          notes: notesToPersist(additionalNotes),
          isCompleted: false,
          flightPlanId,
        })
        setSelectedMissionId(missionId)
        setShowSaveConfirmation(true)
        setTimeout(() => setShowSaveConfirmation(false), 2000)
      }
    } catch (e) {
      setErrorMessage(e instanceof Error ? e.message : 'Failed to save')
    }
  }

  const associateFlightPlan = async () => {
    if (!selectedMission || !selectedFlightPlanToAssociate) return
    await db.missions.update(selectedMission.id, {
      flightPlanId: selectedFlightPlanToAssociate,
    })
    setSelectedFlightPlanToAssociate(null)
    const updated = await db.missions.get(selectedMission.id)
    if (updated) {
      setSelectedMissionId(null)
      setTimeout(() => setSelectedMissionId(updated.id), 0)
      loadTowerEntries(updated)
    }
  }

  const clearForm = () => {
    setSelectedMissionId(null)
    setPocName('')
    setCapUnit('')
    setPhone('')
    setEmail('')
    setMissionNumber('')
    setMtrRoute('')
    setDate('')
    setAdditionalNotes(ADDITIONAL_NOTES_DEFAULT)
    setFormTowers([])
    setFormPage(0)
    setUploadNotice(null)
    setAcceptedImports(null)
  }

  const updateTowerEntry = (index: number, updates: Partial<TowerEntry>) => {
    const globalIndex = formPage * TOWERS_PER_AIR_FORCE_FORM + index
    setFormTowers((prev) => {
      if (!prev[globalIndex]) return prev
      const next = [...prev]
      next[globalIndex] = { ...next[globalIndex], entry: { ...next[globalIndex].entry, ...updates } }
      return next
    })
  }

  const savedTeamPlan = useLiveQuery(async () => {
    if (!selectedMission?.flightPlanId) return null
    return (await db.teamPlans.get(selectedMission.flightPlanId)) ?? null
  }, [selectedMission?.flightPlanId, reloadKey])

  const crewImports = useLiveQuery(async () => {
    if (!selectedMissionId) return []
    return db.crewTowerImports.where('missionId').equals(selectedMissionId).toArray()
  }, [selectedMissionId])

  useEffect(() => {
    setAcceptedImports(null)
  }, [selectedMissionId])

  const crewImportsForReceipt = acceptedImports ?? crewImports

  const duplicateRows = useLiveQuery(async () => {
    if (!selectedMissionId) return []
    const reports = await db.towerReports.where('missionId').equals(selectedMissionId).toArray()
    const locations = await Promise.all(reports.map((report) => db.towerLocations.get(report.towerLocationId)))
    return reports.flatMap((report, index) => {
      const loc = locations[index]
      if (!loc) return []
      return [
        {
          id: report.id,
          latitude: loc.latitude,
          longitude: loc.longitude,
          elevation: loc.elevation,
          height: report.estimatedHeight,
          team: report.sourceTeam,
          sortie: report.sourceSortie,
          reportTime: report.reportDate,
        },
      ]
    })
  }, [selectedMissionId, reloadKey])

  const receiptLines = useMemo(() => {
    if (!savedTeamPlan) return []
    const catalog = teamProgressCatalog({ plan: savedTeamPlan, points: [], legWidths: null })
    return sortieReceiptStatus(
      catalogReceiptRows(catalog),
      crewImportsForReceipt ?? [],
      selectedMission?.noTowerMarks ?? []
    )
  }, [savedTeamPlan, crewImportsForReceipt, selectedMission?.noTowerMarks])

  const formPages = formGroups(formTowers)
  const visiblePage = Math.min(formPage, Math.max(0, formPages.length - 1))
  const pageRows = formPages[visiblePage] ?? []
  const blankCount = TOWERS_PER_AIR_FORCE_FORM - pageRows.length
  const duplicatePairs = duplicateTowerPairs(duplicateRows ?? [])

  const uploadCrewFile = async (file: File) => {
    setUploadNotice(null)
    if (!selectedMission) {
      setUploadNotice({ tone: 'bad', text: 'Select a mission before uploading a crew file.' })
      return
    }
    try {
    const parsed = parseCrewTowerFile(await file.text())
    if (!parsed.ok) {
      setUploadNotice({ tone: 'bad', text: parsed.message })
      return
    }
    const known = await db.crewTowerImports.where('missionId').equals(selectedMission.id).toArray()
    const review = reviewCrewUpload({
      file: parsed.file,
      missionNumber: selectedMission.missionNumber ?? missionNumber,
      mtrRoute: selectedMission.mtrRoute ?? mtrRoute,
      knownExportIds: known.map((row) => row.exportId),
    })
    if (!review.ok) {
      setUploadNotice({ tone: 'bad', text: review.message })
      return
    }
    const waypoints = selectedMission.flightPlanId
      ? await db.waypoints.where('flightPlanId').equals(selectedMission.flightPlanId).toArray()
      : []
    await db.transaction('rw', [db.towerLocations, db.cameraData, db.towerReports, db.crewTowerImports], async () => {
      for (const tower of parsed.file.towers) {
        const locId = generateId()
        const cameraId = generateId()
        const reportId = generateId()
        const waypoint = tower.waypointName
          ? waypoints.find((item) => item.originalName.toUpperCase() === tower.waypointName!.toUpperCase())
          : undefined
        await db.towerLocations.add({
          id: locId,
          latitude: tower.latitude,
          longitude: tower.longitude,
          elevation: tower.groundElevationFt,
          nearestWaypointId: waypoint?.id,
          distanceFromWaypoint: tower.distanceNm,
          bearingFromWaypoint: tower.bearingDeg,
          noImageGps: tower.noImageGps || undefined,
          towerNotVisibleOnMap: tower.towerNotVisibleOnMap || undefined,
        })
        await db.cameraData.add({
          id: cameraId,
          latitude: tower.latitude,
          longitude: tower.longitude,
          elevation: tower.groundElevationFt,
          focalLength: 0,
          sensorHeight: 0,
          timestamp: tower.reportTime,
        })
        await db.towerReports.add({
          id: reportId,
          missionId: selectedMission.id,
          towerLocationId: locId,
          cameraDataId: cameraId,
          estimatedHeight: tower.estimatedHeightFt,
          reportDate: tower.reportTime,
          structureType: tower.structureType,
          structureLighting: tower.lighting,
          mtrRoute: selectedMission.mtrRoute,
          notes: tower.notes,
          sourceExportId: parsed.file.exportId,
          sourceTeam: parsed.file.team,
          sourceSortie: parsed.file.sortie,
        })
      }
      await db.crewTowerImports.add({
        id: `${selectedMission.id}:${parsed.file.exportId}`,
        exportId: parsed.file.exportId,
        missionId: selectedMission.id,
        missionNumber: parsed.file.missionNumber,
        mtrRoute: parsed.file.mtrRoute,
        flightDate: parsed.file.flightDate || undefined,
        team: parsed.file.team,
        sortie: parsed.file.sortie,
        fileDate: parsed.file.fileDate,
        importedAt: new Date().toISOString(),
        towerCount: parsed.file.towers.length,
      })
    })
    const rows = await db.crewTowerImports.where('missionId').equals(selectedMission.id).toArray()
    const noTowerMarks = clearNoTowerMarkForCrew(
      selectedMission.noTowerMarks ?? [],
      parsed.file.team,
      parsed.file.sortie
    )
    if (noTowerMarks.length !== (selectedMission.noTowerMarks ?? []).length) {
      await db.missions.update(selectedMission.id, { noTowerMarks })
    }
    setAcceptedImports(rows)
    setUploadNotice({
      tone: 'ok',
      text: `Added ${parsed.file.towers.length} tower${parsed.file.towers.length === 1 ? '' : 's'}. The mission header was left as it is.`,
    })
    setReloadKey((value) => value + 1)
    await loadTowerEntries(selectedMission)
    } catch (error) {
      setUploadNotice({
        tone: 'bad',
        text: error instanceof Error ? error.message : 'The crew file could not be uploaded.',
      })
    }
  }

  const setNoTowerMark = async (team: string, sortie: number, marked: boolean) => {
    if (!selectedMission) return
    const current = selectedMission.noTowerMarks ?? []
    const noTowerMarks = marked ? withNoTowerMark(current, team, sortie) : withoutNoTowerMark(current, team, sortie)
    await db.missions.update(selectedMission.id, { noTowerMarks })
  }

  const deleteReportedTower = async (reportId: string) => {
    if (!selectedMission) return
    const report = await db.towerReports.get(reportId)
    if (!report) return
    if (!window.confirm('Delete this tower? It will not be on the Air Force form or the content pack.')) return
    await db.transaction('rw', [db.towerReports, db.towerLocations, db.cameraData], async () => {
      await db.towerReports.delete(reportId)
      if (report.towerLocationId) await db.towerLocations.delete(report.towerLocationId)
      if (report.cameraDataId) await db.cameraData.delete(report.cameraDataId)
    })
    setReloadKey((value) => value + 1)
    await loadTowerEntries(selectedMission)
  }

  const pageEntries = defaultTowerEntries()
  pageRows.forEach((row, index) => {
    pageEntries[index] = row.entry
  })

  return (
    <div className="app-page-shell overflow-auto">
      <div className="app-panel max-w-4xl mx-auto p-6 md:p-8">
      <div className="flex items-center justify-between mb-6 gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Air Force Report Form</h1>
        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          <button
            type="button"
            onClick={resetAll}
            className="px-2 py-1 text-xs border border-gray-300 rounded-lg hover:bg-gray-50 text-gray-700"
            aria-label="Reset guided tour hints"
          >
            Reset hints
          </button>
          <button
            type="button"
            onClick={() => setShowHelp(true)}
            className="p-2 text-cap-pimento hover:bg-red-50 rounded-full"
            aria-label="Help"
          >
            ❓
          </button>
          <GuidedHint
            hintId={HINT_REPORT_MISSION}
            stepNumber={1}
            title="Mission selection"
            body="Pick the mission you are reporting on, or start blank and fill Date, Point of Contact, and Mission Information below. Date, Mission Number, and MTR Route are the minimum to enable Save Mission Changes."
            isSeen={isSeen(HINT_REPORT_MISSION)}
            onDismiss={markSeen}
            surface="light"
          />
          <select
            value={selectedMissionId ?? ''}
            onChange={(e) => {
              const id = e.target.value || null
              setSelectedMissionId(id)
              if (id) {
                const m = (missions ?? []).find((x) => x.id === id)
                if (m) populateFromMission(m)
              }
            }}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            <option value="">Select Mission</option>
            {(missions ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-6">
        {/* Header */}
        <section className="p-4 bg-white rounded-xl border border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900 mb-4 text-center">
            AIR FORCE ROUTE SURVEY REPORT
          </h2>
          <div className="flex gap-4 items-center">
            <label className="text-sm font-medium text-gray-700 w-24" htmlFor="report-mission-date">
              Date
            </label>
            <input
              id="report-mission-date"
              type="text"
              value={date}
              onChange={(e) => setDate(formatDateInput(e.target.value))}
              placeholder="MM/DD/YYYY"
              inputMode="numeric"
              maxLength={10}
              className="flex-1 max-w-xs px-3 py-2 border border-gray-300 rounded-lg"
            />
          </div>
        </section>

        {/* Save */}
        <section className="p-4 bg-white rounded-xl border border-gray-200">
          <div className="flex flex-wrap items-center gap-4">
            <GuidedHint
              hintId={HINT_REPORT_SAVE_FP}
              stepNumber={2}
              title="Save and flight plan"
              body="Save Mission Changes stays disabled until Date, Mission Number, and MTR Route are filled. Those three are the minimum. Associate a flight plan when prompted so tower notes can include distance and true bearing from the route."
              isSeen={isSeen(HINT_REPORT_SAVE_FP)}
              onDismiss={markSeen}
              surface="light"
            />
            <button
              type="button"
              onClick={saveMission}
              disabled={!missionNumber.trim() || !mtrRoute.trim() || !date.trim()}
              className="px-4 py-2 bg-cap-ultramarine text-white rounded-lg font-medium hover:bg-cap-ultramarine/90 disabled:opacity-50"
            >
              {selectedMission ? 'Save Mission Changes' : 'Create Mission'}
            </button>
            {selectedMission && (
              <span className="text-sm text-gray-500">
                Editing: {selectedMission.name}
              </span>
            )}
            {showSaveConfirmation && (
              <span className="text-sm text-green-600 font-medium flex items-center gap-2">
                ✓ Mission saved successfully!
              </span>
            )}
          </div>

          {selectedMission && !selectedMission.flightPlanId && (flightPlans ?? []).length > 0 && (
            <div className="mt-4 p-4 bg-cap-yellow/20 rounded-lg border border-cap-yellow/50">
              <p className="text-sm text-gray-700 mb-3">
                No flight plan associated. Notes cannot be computed until you associate one.
              </p>
              <div className="flex gap-3 items-center">
                <select
                  value={selectedFlightPlanToAssociate ?? ''}
                  onChange={(e) => setSelectedFlightPlanToAssociate(e.target.value || null)}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
                >
                  <option value="">Select Flight Plan</option>
                  {(flightPlans ?? []).map((fp) => (
                    <option key={fp.id} value={fp.id}>
                      {fp.name}
                    </option>
                  ))}
                </select>
                {selectedFlightPlanToAssociate && (
                  <button
                    type="button"
                    onClick={associateFlightPlan}
                    className="px-3 py-2 bg-cap-ultramarine text-white rounded-lg text-sm"
                  >
                    Associate
                  </button>
                )}
              </div>
            </div>
          )}

          {selectedMission && (
            <p className="mt-4 text-sm text-gray-600">
              As each reported tower data is analyzed, its distance and True bearing from
              the route&apos;s closest waypoint will be computed and added to the Notes for
              the Tower Observation.
            </p>
          )}
        </section>

        {/* POC */}
        <section className="p-4 bg-white rounded-xl border border-gray-200">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-semibold text-gray-900">Point of Contact</h2>
            <GuidedHint
              hintId={HINT_REPORT_POC}
              stepNumber={3}
              title="Point of contact"
              body="Enter the customer POC exactly as it should appear on the report: name, CAP unit, phone, and email. These are not required to save the mission, but they are required before you can generate the PDF."
              isSeen={isSeen(HINT_REPORT_POC)}
              onDismiss={markSeen}
              surface="light"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">POC Name</label>
              <input
                type="text"
                value={pocName}
                onChange={(e) => setPocName(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">CAP Unit</label>
              <input
                type="text"
                value={capUnit}
                onChange={(e) => setCapUnit(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
                inputMode="numeric"
                maxLength={12}
                placeholder="XXX-XXX-XXXX"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
          </div>
        </section>

        {/* Mission Info */}
        <section className="p-4 bg-white rounded-xl border border-gray-200">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-semibold text-gray-900">Mission Information</h2>
            <GuidedHint
              hintId={HINT_REPORT_MISSION_INFO}
              stepNumber={4}
              title="Mission identifiers"
              body="Mission Number, MTR Route (letters and digits only, e.g. IR111), and the survey Date identify this job. Those three fields enable Save Mission Changes."
              isSeen={isSeen(HINT_REPORT_MISSION_INFO)}
              onDismiss={markSeen}
              surface="light"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Mission Number</label>
              <input
                type="text"
                value={missionNumber}
                onChange={(e) => setMissionNumber(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">MTR Route</label>
              <input
                type="text"
                value={mtrRoute}
                onChange={(e) => setMtrRoute(normalizeMtrRouteInput(e.target.value))}
                placeholder="e.g. IR111"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg uppercase"
                autoCapitalize="characters"
                spellCheck={false}
              />
            </div>
          </div>
        </section>

        {/* Tower Observations */}
        <section className="p-4 bg-white rounded-xl border border-gray-200">
          <div className="flex items-start justify-between gap-2 mb-2">
            <h2 className="font-semibold text-gray-900">Tower Observations</h2>
            <GuidedHint
              hintId={HINT_REPORT_TOWERS}
              stepNumber={5}
              title="Tower rows"
              body="Each form holds six towers in route order. Tower 7 starts the next form. Coordinates and heights come from Tower Data Analysis or an uploaded crew file. Set Structure Type and Lighting here. Leave unused rows blank."
              isSeen={isSeen(HINT_REPORT_TOWERS)}
              onDismiss={markSeen}
              surface="light"
            />
          </div>
          <p className="text-sm text-gray-500 mb-4">
            {NEW_MEXICO_WING} supplies this report. Crew and team names are not printed on the form.
            Towers are listed in route order, six to a form. Leave unused rows blank. To update the
            Military Training Route content pack from the combined coordinates, use{' '}
            <Link to="/export" className="text-cap-ultramarine font-medium hover:underline">
              Export Reported Data
            </Link>
            .
          </p>

          {selectedMission && (
            <div className="mb-6 space-y-3">
              <label className="block text-sm font-medium text-gray-700">
                Upload crew tower file
                <input
                  type="file"
                  accept="application/json,.json"
                  aria-label="Upload crew tower file"
                  className="mt-1 block w-full text-sm"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void uploadCrewFile(file)
                  }}
                />
              </label>
              <p className="text-sm text-gray-600">
                Uploads add towers. They do not replace towers already on this mission, and they do
                not change the mission header, the flight plan, or the sortie mile-marks.
              </p>
              {uploadNotice && (
                <p
                  role="status"
                  className={`text-sm font-medium ${uploadNotice.tone === 'ok' ? 'text-green-700' : 'text-red-700'}`}
                >
                  {uploadNotice.text}
                </p>
              )}
            </div>
          )}

          {receiptLines.length > 0 && (
            <div className="mb-6">
              <h3 className="text-sm font-semibold text-gray-900 mb-2">Who has reported</h3>
              <ul className="text-sm text-gray-700 space-y-1">
                {receiptLines.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center gap-2">
                    <span>
                      {row.label}: {row.status}
                    </span>
                    {row.status === 'not received' && (
                      <button
                        type="button"
                        onClick={() => void setNoTowerMark(row.team, row.sortie, true)}
                        className="px-2 py-0.5 border border-gray-300 rounded-lg hover:bg-gray-50"
                      >
                        No towers found
                      </button>
                    )}
                    {row.status === 'reported (no towers)' && (
                      <button
                        type="button"
                        onClick={() => void setNoTowerMark(row.team, row.sortie, false)}
                        className="px-2 py-0.5 border border-gray-300 rounded-lg hover:bg-gray-50"
                      >
                        Undo
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {duplicatePairs.length > 0 && (
            <div className="mb-6 space-y-4">
              <h3 className="text-sm font-semibold text-gray-900">Possible duplicate towers</h3>
              <p className="text-sm text-gray-600">
                These towers are within 30 meters. Delete one so it is left off the final report.
              </p>
              {duplicatePairs.map(([left, right]) => (
                <div key={`${left.id}-${right.id}`} className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {[left, right].map((tower) => (
                    <div key={tower.id} className="p-3 border border-amber-300 bg-amber-50 rounded-lg text-sm">
                      <p>
                        {tower.latitude.toFixed(4)}, {tower.longitude.toFixed(4)}
                      </p>
                      <p>
                        AGL {tower.height != null ? Math.round(tower.height) : '—'} ft · MSL{' '}
                        {Math.round(tower.elevation)} ft
                      </p>
                      <p>
                        {tower.team ? `${tower.team} sortie ${tower.sortie ?? '—'}` : 'Saved in this browser'}
                      </p>
                      <p className="text-gray-600">{tower.reportTime}</p>
                      <button
                        type="button"
                        onClick={() => void deleteReportedTower(tower.id)}
                        className="mt-2 px-3 py-1 border border-cap-pimento text-cap-pimento rounded-lg"
                      >
                        Delete this tower
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {formPages.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-4">
              {formPages.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => setFormPage(index)}
                  aria-label={formGroupLabel(index, formPages.length, formTowers.length)}
                  className={`px-3 py-1 rounded-lg border text-sm ${
                    index === visiblePage
                      ? 'bg-cap-ultramarine text-white border-cap-ultramarine'
                      : 'border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  {formGroupLabel(index, formPages.length, formTowers.length)}
                </button>
              ))}
            </div>
          )}
          <div className="space-y-6">
            {pageRows.map((row, i) => (
              <TowerEntryRow
                key={row.reportId}
                index={visiblePage * TOWERS_PER_AIR_FORCE_FORM + i + 1}
                entry={row.entry}
                onChange={(u) => updateTowerEntry(i, u)}
              />
            ))}
            {Array.from({ length: blankCount }, (_, i) => (
              <TowerEntryRow
                key={`blank-${visiblePage}-${i}`}
                index={visiblePage * TOWERS_PER_AIR_FORCE_FORM + pageRows.length + i + 1}
                entry={defaultTowerEntries()[0]}
                onChange={() => undefined}
              />
            ))}
          </div>
        </section>

        {/* Mission Summary */}
        {selectedMission && (
          <MissionSummary missionId={selectedMission.id} />
        )}

        {/* Additional Notes */}
        <section className="p-4 bg-white rounded-xl border border-gray-200">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="font-semibold text-gray-900">Additional Notes</h2>
            <GuidedHint
              hintId={HINT_REPORT_NOTES}
              stepNumber={6}
              title="Additional notes"
              body={`Scroll to the bottom of this form to find this section. The default line is fully editable—replace it with real notes when needed. The same text is printed again on the last page of the export PDF (the landscape mission map page), up to ${ADDITIONAL_NOTES_MAX_LENGTH} characters for the main form fields; the map box may show fewer lines if the note is long. The field stops accepting text at that limit. Leave the default or clear the field for the standard nothing-additional boilerplate in the PDF.`}
              isSeen={isSeen(HINT_REPORT_NOTES)}
              onDismiss={markSeen}
              surface="light"
            />
          </div>
          <textarea
            value={additionalNotes}
            onChange={(e) => setAdditionalNotes(e.target.value)}
            rows={5}
            maxLength={ADDITIONAL_NOTES_MAX_LENGTH}
            className="w-full min-h-[8rem] px-3 py-3 border-2 border-gray-400 rounded-lg bg-white text-gray-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-cap-ultramarine focus:border-cap-ultramarine"
          />
          <p className="mt-1.5 text-sm text-gray-600 tabular-nums" aria-live="polite">
            {additionalNotes.length} / {ADDITIONAL_NOTES_MAX_LENGTH} characters
          </p>
        </section>

        {/* Actions */}
        <div className="flex justify-between items-center">
          <button
            type="button"
            onClick={clearForm}
            className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Clear Form
          </button>
          <button
            type="button"
            onClick={() =>
              navigate('/export', {
                state: {
                  missionId: selectedMission?.id,
                  reportData: {
                    pocName,
                    capUnit,
                    phone,
                    email,
                    missionNumber,
                    mtrRoute,
                    date,
                    additionalNotes,
                    towerEntries: pageEntries,
                  },
                },
              })
            }
            disabled={!selectedMission || !isComplete}
            className="px-4 py-2 bg-cap-ultramarine text-white rounded-lg font-medium hover:bg-cap-ultramarine/90 disabled:opacity-50"
          >
            Generate PDF Report →
          </button>
        </div>

        {errorMessage && (
          <div className="p-4 bg-red-50 text-cap-pimento rounded-lg">{errorMessage}</div>
        )}
      </div>
      </div>

      {showHelp && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-2xl max-h-[80vh] overflow-y-auto">
            <h2 className="text-xl font-bold mb-4">Air Force Report Form Help</h2>
            <div className="space-y-4 text-sm text-gray-700">
              <p>
                Create a mission or select an existing one. Save Mission Changes requires Date,
                Mission Number, and MTR Route — those three are the minimum. Record tower
                observations in Tower Data Analysis, then return here to complete Structure Type,
                Lighting, and notes. Coordinates and heights fill from analysis; type and lighting
                do not.
              </p>
              <p>
                As each reported tower data is analyzed, its distance and True bearing from
                the route&apos;s closest waypoint is computed and added to the Notes for each
                Tower Observation. A mission must have an associated flight plan for this.
              </p>
              <p>
                Generate PDF requires a selected mission and all mandatory fields (POC Name, CAP Unit,
                Phone, Email, Mission Number, MTR Route, Date).
              </p>
              <p>
                Additional Notes are limited to {ADDITIONAL_NOTES_MAX_LENGTH} characters so they match
                what the PDF form can store; a counter appears under that field.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="mt-6 px-4 py-2 bg-cap-ultramarine text-white rounded-lg"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function TowerEntryRow({
  index,
  entry,
  onChange,
}: {
  index: number
  entry: TowerEntry
  onChange: (u: Partial<TowerEntry>) => void
}) {
  return (
    <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
      <h3 className="font-medium text-gray-900 mb-3">Tower {index}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Structure Type</label>
          <select
            value={entry.structureType}
            onChange={(e) =>
              onChange({ structureType: (e.target.value || '') as StructureType })
            }
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            {STRUCTURE_OPTIONS.map((o) => (
              <option key={o.value || 'x'} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Lighting</label>
          <select
            value={entry.lighting}
            onChange={(e) =>
              onChange({ lighting: (e.target.value || '') as Lighting })
            }
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
          >
            {LIGHTING_OPTIONS.map((o) => (
              <option key={o.value || 'x'} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Latitude</label>
          <input
            type="text"
            value={entry.latitude}
            readOnly
            className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-100 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Longitude</label>
          <input
            type="text"
            value={entry.longitude}
            readOnly
            className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-100 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Height AGL (ft)</label>
          <input
            type="text"
            value={entry.agl}
            readOnly
            className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-100 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Height MSL (ft)</label>
          <input
            type="text"
            value={entry.msl}
            readOnly
            className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-100 text-sm"
          />
        </div>
      </div>
      <div className="mt-3">
        <label className="block text-xs font-medium text-gray-500 mb-1">Notes</label>
        <input
          type="text"
          value={entry.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          placeholder="Distance and bearing from waypoint"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
      </div>
    </div>
  )
}

function MissionSummary({ missionId }: { missionId: string }) {
  const mission = useLiveQuery(() => db.missions.get(missionId), [missionId])
  const towerReports = useLiveQuery(
    async () => {
      if (!missionId) return []
      return db.towerReports.where('missionId').equals(missionId).toArray()
    },
    [missionId]
  )

  if (!mission) return null
  const total = towerReports?.length ?? 0
  const completed = towerReports?.filter((r) => r.estimatedHeight != null && r.estimatedHeight > 0).length ?? 0
  const heights = (towerReports ?? [])
    .map((r) => r.estimatedHeight)
    .filter((h): h is number => h != null && h > 0)
  const avg = heights.length ? heights.reduce((a, b) => a + b, 0) / heights.length : 0
  const max = heights.length ? Math.max(...heights) : 0

  return (
    <section className="p-4 bg-white rounded-xl border border-gray-200">
      <h2 className="font-semibold text-gray-900 mb-4">Mission Summary</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
        <div>
          <span className="text-gray-500">Total Towers:</span> {total}
        </div>
        <div>
          <span className="text-gray-500">Completed:</span>{' '}
          <span className="text-green-600 font-medium">{completed}</span>
        </div>
        <div>
          <span className="text-gray-500">Average Height:</span> {Math.round(avg)} ft
        </div>
        <div>
          <span className="text-gray-500">Max Height:</span> {Math.round(max)} ft
        </div>
      </div>
    </section>
  )
}
