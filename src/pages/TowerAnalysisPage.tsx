import { useState, useEffect, useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/schema'
import type { WaypointRecord } from '@/db/schema'
import { generateId } from '@/utils/id'
import { apiService } from '@/services/api'
import {
  buildCrewTowerFile,
  crewFileName,
  crewFileWithChoice,
  dispatchTeamsFromPlan,
  downloadTextFile,
  prefillCrewFromFlightPlanName,
  saveNearExistingTower,
  sortCrewTowerDrafts,
  type CrewTowerDraft,
  type CrewTowerWaypoint,
} from '@/services/crewTowerExchange'
import { buildCompressedTowerPhotoPdf, downloadPdfFile, towerPhotoFileName } from '@/services/towerPhotoPdf'
import { nearestWaypointInfo } from '@/utils/towerWaypointGeometry'
import { getSensorHeight } from '@/utils/cameraMetadata'
import { calculateTowerHeight, cameraAltitudeForTower } from '@/utils/heightCalculation'
import type { ImageMetadata } from '@/components/TowerImagePicker'
import { TowerImagePicker } from '@/components/TowerImagePicker'
import { SurveyMapModal, type SurveyMapRecordOptions } from '@/components/SurveyMapModal'
import { MeasureLinesPanel } from '@/components/MeasureLinesPanel'
import { GuidedHint } from '@/components/GuidedHint'
import { useHintsSeen } from '@/hooks/useHintsSeen'

function formatCoord(value: number, isLatitude: boolean): string {
  const dir = isLatitude ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W'
  const abs = Math.abs(value)
  const d = Math.floor(abs)
  const m = (abs - d) * 60
  return `${dir}${d}°${m.toFixed(2)}'`
}

/** Save Tower clears the photo. Export stays available once a tower is saved. */
export function exportCrewFileVisible(hasSelectedImage: boolean, savedTowerCount: number): boolean {
  return hasSelectedImage || savedTowerCount > 0
}

/** Re-encodes the analysis image as JPEG; measurement lines are omitted (PDF adds the info overlay). */
function buildAnnotatedImageDataUrl(
  image: HTMLImageElement,
  _baseY: number,
  _measH: number
): string {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return image.src
  ctx.drawImage(image, 0, 0)
  return canvas.toDataURL('image/jpeg', 0.9)
}

export function TowerAnalysisPage() {
  const missions = useLiveQuery(() => db.missions.toArray(), [])
  const activeMission = (missions ?? []).find(
    (m) =>
      m.missionNumber &&
      m.mtrRoute &&
      !m.isCompleted
  )
  const localTowerCount = useLiveQuery(async () => {
    if (!activeMission) return 0
    const reports = await db.towerReports.where('missionId').equals(activeMission.id).toArray()
    return reports.filter((report) => !report.sourceExportId).length
  }, [activeMission?.id])

  const [selectedImage, setSelectedImage] = useState<HTMLImageElement | null>(null)
  const [imageMeta, setImageMeta] = useState<ImageMetadata | null>(null)
  const [towerLat, setTowerLat] = useState(35.0844)
  const [towerLon, setTowerLon] = useState(-106.6504)
  const [groundElevation, setGroundElevation] = useState(5200)
  const [hasLocationData, setHasLocationData] = useState(false)
  const [topSlider, setTopSlider] = useState(0)
  const [baseSlider, setBaseSlider] = useState(0)
  const [measurementHeight, setMeasurementHeight] = useState(0)
  const [estimatedHeight, setEstimatedHeight] = useState(0)
  const [showSurveyMap, setShowSurveyMap] = useState(false)
  const [showNoGpsAlert, setShowNoGpsAlert] = useState(false)
  /** From Fly-Over modal: tower could not be identified on the map. */
  const [surveyTowerNotVisibleOnMap, setSurveyTowerNotVisibleOnMap] = useState(false)
  /** True only after user taps Record Location on the map (required before Save Tower). */
  const [mapLocationRecorded, setMapLocationRecorded] = useState(false)
  const [crewChoice, setCrewChoice] = useState<{ team: string; sortie: string } | null>(null)
  const [duplicateWarning, setDuplicateWarning] = useState(false)
  const [bannerMessage, setBannerMessage] = useState<string | null>(null)
  const [bannerSuccess, setBannerSuccess] = useState(true)
  const [showHelp, setShowHelp] = useState(false)
  const { isSeen, markSeen, resetAll } = useHintsSeen()

  const hints = {
    selectImage: 'towerAnalysis.selectImage',
    flyOverLocation: 'towerAnalysis.flyOverLocation',
    sliders: 'towerAnalysis.sliders',
    clear: 'towerAnalysis.clear',
    save: 'towerAnalysis.saveTower',
  } as const

  /** Sliders tip only after Record Location on the map (same gate as meaningful height workflow). */
  const sliderHintUnlocked = Boolean(selectedImage && mapLocationRecorded)
  const slidersHintStep = 3
  const clearHintStep = sliderHintUnlocked ? 4 : 3
  const saveHintStep = sliderHintUnlocked ? 5 : 4

  const cameraLat = imageMeta?.latitude ?? towerLat
  const cameraLon = imageMeta?.longitude ?? towerLon
  const focalLength = imageMeta?.focalLengthMm ?? 50
  const sensorHeight = getSensorHeight(imageMeta?.cameraModel)
  const cameraAltitude = (() => {
    const override = (window as unknown as { __htCameraAltitudeFt?: number }).__htCameraAltitudeFt
    if (typeof override === 'number' && override > 0) return override
    return cameraAltitudeForTower(imageMeta?.altitudeFt, groundElevation)
  })()

  const recalc = useCallback(() => {
    if (measurementHeight <= 0) {
      setEstimatedHeight(0)
      return
    }
    const h = calculateTowerHeight({
      topSliderValue: topSlider,
      bottomSliderValue: baseSlider,
      measurementAreaHeight: measurementHeight,
      focalLengthMm: focalLength,
      sensorHeightMm: sensorHeight,
      cameraAltitudeFt: cameraAltitude,
      groundElevationFt: groundElevation,
      cameraLat,
      cameraLon,
      towerLat,
      towerLon,
    })
    setEstimatedHeight(h)
  }, [
    topSlider,
    baseSlider,
    measurementHeight,
    focalLength,
    sensorHeight,
    cameraAltitude,
    groundElevation,
    cameraLat,
    cameraLon,
    towerLat,
    towerLon,
  ])

  useEffect(() => {
    recalc()
  }, [recalc, topSlider, baseSlider, measurementHeight])

  // Default: red at top (0), blue at bottom (measurementHeight) when image loads
  useEffect(() => {
    if (selectedImage && measurementHeight > 0) {
      setTopSlider(0)
      setBaseSlider(measurementHeight)
    }
  }, [selectedImage, measurementHeight])

  const handleImageSelect = (meta: ImageMetadata) => {
    setSelectedImage(meta.image)
    setImageMeta(meta)
    setMapLocationRecorded(false)
    if (meta.latitude != null && meta.longitude != null) {
      setTowerLat(meta.latitude)
      setTowerLon(meta.longitude)
      setHasLocationData(true)
      if (meta.altitudeFt != null) {
        setGroundElevation(Math.round(meta.altitudeFt) - 500)
      }
    } else {
      setHasLocationData(false)
      setShowNoGpsAlert(true)
    }
    setSurveyTowerNotVisibleOnMap(false)
    setTopSlider(0)
    setBaseSlider(measurementHeight || 300)
    setEstimatedHeight(0)
  }

  const handleSurveyRecord = (
    lat: number,
    lon: number,
    elev: number,
    options?: SurveyMapRecordOptions
  ) => {
    setTowerLat(lat)
    setTowerLon(lon)
    setGroundElevation(Math.round(elev))
    setHasLocationData(true)
    setSurveyTowerNotVisibleOnMap(!!options?.towerNotVisibleOnMap)
    setMapLocationRecorded(true)
    setShowSurveyMap(false)
  }

  const clearAnalysis = () => {
    setSelectedImage(null)
    setImageMeta(null)
    setTopSlider(0)
    setBaseSlider(0)
    setMeasurementHeight(0)
    setEstimatedHeight(0)
    setHasLocationData(false)
    setSurveyTowerNotVisibleOnMap(false)
    setMapLocationRecorded(false)
    setDuplicateWarning(false)
  }

  const saveTower = async (force = false) => {
    if (!selectedImage) {
      setBannerMessage('No image selected')
      setBannerSuccess(false)
      setTimeout(() => setBannerMessage(null), 3000)
      return
    }
    if (!hasLocationData) {
      setBannerMessage('Tower location not surveyed')
      setBannerSuccess(false)
      setTimeout(() => setBannerMessage(null), 3000)
      return
    }
    if (!mapLocationRecorded) {
      setBannerMessage('Use Look for Tower on Map and tap Record Location before saving.')
      setBannerSuccess(false)
      setTimeout(() => setBannerMessage(null), 4000)
      return
    }
    if (estimatedHeight <= 0) {
      setBannerMessage('Invalid height calculation')
      setBannerSuccess(false)
      setTimeout(() => setBannerMessage(null), 3000)
      return
    }
    if (!activeMission) {
      setBannerMessage('No active mission. Create one in Air Force Report Form first.')
      setBannerSuccess(false)
      setTimeout(() => setBannerMessage(null), 3000)
      return
    }

    if (!force) {
      const reports = await db.towerReports.where('missionId').equals(activeMission.id).toArray()
      const locations = await Promise.all(reports.map((report) => db.towerLocations.get(report.towerLocationId)))
      const saved = locations.flatMap((loc) =>
        loc ? [{ latitude: loc.latitude, longitude: loc.longitude }] : []
      )
      if (saveNearExistingTower({ latitude: towerLat, longitude: towerLon }, saved)) {
        setDuplicateWarning(true)
        return
      }
    }
    setDuplicateWarning(false)

    try {
      const towerLocId = generateId()
      const cameraId = generateId()
      const reportId = generateId()

      let nearestWaypointId: string | undefined
      let distanceFromWaypoint: number | undefined
      let bearingFromWaypoint: number | undefined

      if (activeMission.flightPlanId) {
        const wps = await db.waypoints
          .where('flightPlanId')
          .equals(activeMission.flightPlanId)
          .sortBy('sequence')
        const info = nearestWaypointInfo(towerLat, towerLon, wps)
        if (info) {
          nearestWaypointId = (info.waypoint as WaypointRecord).id
          distanceFromWaypoint = info.distanceNm
          bearingFromWaypoint = info.bearingDeg
        }
      }

      const noImageGps =
        imageMeta?.latitude == null || imageMeta?.longitude == null

      await db.towerLocations.add({
        id: towerLocId,
        latitude: towerLat,
        longitude: towerLon,
        elevation: groundElevation,
        nearestWaypointId,
        distanceFromWaypoint,
        bearingFromWaypoint,
        noImageGps,
        towerNotVisibleOnMap: surveyTowerNotVisibleOnMap || undefined,
      })

      await db.cameraData.add({
        id: cameraId,
        latitude: cameraLat,
        longitude: cameraLon,
        elevation: cameraAltitude,
        focalLength,
        sensorHeight,
        timestamp: new Date().toISOString(),
      })

      const annotatedDataUrl = buildAnnotatedImageDataUrl(
        selectedImage,
        baseSlider,
        measurementHeight
      )

      await db.towerReports.add({
        id: reportId,
        missionId: activeMission.id,
        towerLocationId: towerLocId,
        cameraDataId: cameraId,
        annotatedImageDataUrl: annotatedDataUrl,
        estimatedHeight,
        reportDate: new Date().toISOString(),
        mtrRoute: activeMission.mtrRoute ?? undefined,
      })

      setBannerMessage(`Tower saved to ${activeMission.missionNumber ?? 'mission'}!`)
      setBannerSuccess(true)
      setTimeout(() => setBannerMessage(null), 3000)
      clearAnalysis()
    } catch (e) {
      setBannerMessage(e instanceof Error ? e.message : 'Failed to save tower')
      setBannerSuccess(false)
      setTimeout(() => setBannerMessage(null), 3000)
    }
  }

  const exportCrewFile = async () => {
    if (!activeMission) {
      setBannerMessage('No active mission. Create one in Air Force Report Form first.')
      setBannerSuccess(false)
      setTimeout(() => setBannerMessage(null), 3000)
      return
    }
    const reports = (await db.towerReports.where('missionId').equals(activeMission.id).toArray()).filter(
      (report) => !report.sourceExportId
    )
    if (reports.length === 0) {
      setBannerMessage('Save a tower on this mission before exporting a crew file.')
      setBannerSuccess(false)
      setTimeout(() => setBannerMessage(null), 3000)
      return
    }
    const locations = await Promise.all(reports.map((report) => db.towerLocations.get(report.towerLocationId)))
    const waypoints: CrewTowerWaypoint[] = activeMission.flightPlanId
      ? (await db.waypoints.where('flightPlanId').equals(activeMission.flightPlanId).sortBy('sequence')).map(
          (waypoint) => ({
            id: waypoint.id,
            originalName: waypoint.originalName,
            sequence: waypoint.sequence,
            latitude: waypoint.latitude,
            longitude: waypoint.longitude,
          })
        )
      : []
    const teamPlan = activeMission.flightPlanId ? (await db.teamPlans.get(activeMission.flightPlanId)) ?? null : null
    const drafts = reports.flatMap((report, index) => {
      const loc = locations[index]
      if (!loc) return []
      const draft: CrewTowerDraft & { imageDataUrl?: string; aglFt?: number; mslFt?: number } = {
        latitude: loc.latitude,
        longitude: loc.longitude,
        groundElevationFt: loc.elevation,
        estimatedHeightFt: report.estimatedHeight,
        structureType: report.structureType,
        lighting: report.structureLighting,
        notes: report.notes,
        nearestWaypointId: loc.nearestWaypointId,
        distanceNm: loc.distanceFromWaypoint,
        bearingDeg: loc.bearingFromWaypoint,
        noImageGps: loc.noImageGps,
        towerNotVisibleOnMap: loc.towerNotVisibleOnMap,
        reportTime: report.reportDate,
        imageDataUrl: report.annotatedImageDataUrl,
        aglFt: report.estimatedHeight,
        mslFt: loc.elevation,
      }
      return [draft]
    })
    const sorted = sortCrewTowerDrafts(drafts, waypoints)
    const built = buildCrewTowerFile({
      exportId: generateId(),
      missionNumber: activeMission.missionNumber ?? '',
      mtrRoute: activeMission.mtrRoute ?? '',
      missionDate: activeMission.date,
      waypoints,
      teams: dispatchTeamsFromPlan(teamPlan),
      towers: sorted,
    })
    const sortieNumber = Number(crewChoice?.sortie)
    const choice =
      crewChoice && crewChoice.team.trim() && Number.isInteger(sortieNumber) && sortieNumber >= 1
        ? { team: crewChoice.team, sortie: sortieNumber }
        : null
    const file = crewFileWithChoice(built, choice)
    if (!file.team || file.sortie == null) {
      setCrewChoice((current) => current ?? { team: '', sortie: '' })
      setBannerMessage('Choose the team and sortie for this crew file, then export again.')
      setBannerSuccess(false)
      setTimeout(() => setBannerMessage(null), 4000)
      return
    }
    downloadTextFile(crewFileName(file), JSON.stringify(file, null, 2))
    let photos = 0
    let photoFailed = false
    for (let index = 0; index < sorted.length; index += 1) {
      const image = sorted[index].imageDataUrl
      if (!image) continue
      try {
        const pdf = await buildCompressedTowerPhotoPdf({
          imageDataUrl: image,
          latitude: sorted[index].latitude,
          longitude: sorted[index].longitude,
          aglFt: sorted[index].aglFt,
          mslFt: sorted[index].mslFt,
        })
        await new Promise((resolve) => setTimeout(resolve, 250))
        downloadPdfFile(towerPhotoFileName(file.missionNumber, index + 1), pdf)
        photos += 1
      } catch {
        photoFailed = true
      }
    }
    const tagged = file.team && file.sortie != null ? ` Tagged ${file.team} sortie ${file.sortie}.` : ''
    const photoPart = photos === 0 ? '' : ` and ${photos} tower photo PDF${photos === 1 ? '' : 's'}`
    setBannerMessage(
      photoFailed
        ? `Crew file saved to your Downloads folder.${tagged} A tower photo PDF could not be built.`
        : `Crew file saved to your Downloads folder.${tagged} Email the JSON${photoPart} to the Dispatcher.`
    )
    setBannerSuccess(!photoFailed)
    setTimeout(() => setBannerMessage(null), 5000)
  }

  const savedTowerCount = localTowerCount ?? 0
  const exportCrewSection = (
    <>
      <button
        type="button"
        onClick={exportCrewFile}
        disabled={!activeMission || savedTowerCount === 0}
        className="w-full py-2 border border-cap-ultramarine text-cap-ultramarine rounded-lg font-medium hover:bg-blue-50 disabled:opacity-50"
      >
        Export crew file
      </button>
      <p className="text-xs text-gray-600">
        Email the crew file (JavaScript Object Notation, .json) and each tower photo PDF
        (Portable Document Format) to your Dispatcher. If you found no towers, email the
        Dispatcher to say so. Don&apos;t send the Air Force report PDF.
      </p>
      {crewChoice && (
        <div className="space-y-2 text-sm">
          <label className="block">
            Team
            <input
              value={crewChoice.team}
              onChange={(event) => setCrewChoice({ ...crewChoice, team: event.target.value })}
              aria-label="Crew team"
              className="mt-1 w-full px-2 py-1 border border-gray-300 rounded-lg"
            />
          </label>
          <label className="block">
            Sortie
            <input
              value={crewChoice.sortie}
              onChange={(event) => setCrewChoice({ ...crewChoice, sortie: event.target.value })}
              inputMode="numeric"
              aria-label="Crew sortie"
              className="mt-1 w-full px-2 py-1 border border-gray-300 rounded-lg"
            />
          </label>
          <label className="block text-xs text-gray-600">
            Flight plan file name
            <input
              type="file"
              accept=".fpl"
              aria-label="Flight plan file name"
              className="mt-1 block w-full"
              onChange={(event) => {
                const name = event.target.files?.[0]?.name
                event.target.value = ''
                if (!name) return
                const prefill = prefillCrewFromFlightPlanName(name)
                if (!prefill) return
                setCrewChoice({ team: prefill.team, sortie: String(prefill.sortie) })
              }}
            />
          </label>
        </div>
      )}
    </>
  )

  return (
    <div className="app-page-shell overflow-hidden relative">
      <div className="app-panel flex flex-col flex-1 min-h-0 overflow-hidden p-0 shadow-xl">
      <div className="flex flex-col flex-1 min-h-0">
      <div className="flex-1 flex min-h-0">
        {/* Left panel - compact to maximize image area */}
        <div className="w-56 flex-shrink-0 p-4 border-r border-gray-200 bg-slate-50 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <h1 className="text-lg font-bold text-gray-900 leading-tight">
              Tower Data
              <br />
              Analysis
            </h1>
            <div className="flex items-center gap-1.5">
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
                className="p-1.5 text-cap-pimento hover:bg-red-50 rounded-full flex-shrink-0"
                aria-label="Help"
              >
                ❓
              </button>
            </div>
          </div>
          {!selectedImage ? (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="font-semibold text-gray-900">Tower Image</h2>
                <GuidedHint
                  hintId={hints.selectImage}
                  stepNumber={1}
                  title="Select a tower photo"
                  body="Choose a clear photo. If it has GPS metadata, the app can prefill camera location; you'll set tower base location using Look for Tower on Map."
                  isSeen={isSeen(hints.selectImage)}
                  onDismiss={markSeen}
                  surface="light"
                />
              </div>
              <TowerImagePicker onSelect={handleImageSelect} />
              {exportCrewFileVisible(false, savedTowerCount) ? (
                <div className="mt-4 flex flex-col gap-2">{exportCrewSection}</div>
              ) : null}
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h2 className="font-semibold text-gray-900">Tower Location</h2>
                  <GuidedHint
                    hintId={hints.flyOverLocation}
                    stepNumber={2}
                    title="Look for Tower on Map"
                    body="Open the map and place the crosshair on the tower base (or best estimate). Record Location fetches ground elevation and saves the coordinates for the report."
                    isSeen={isSeen(hints.flyOverLocation)}
                    onDismiss={markSeen}
                    surface="light"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowSurveyMap(true)}
                  className="w-full py-2 px-3 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 text-sm"
                >
                  Look for Tower on Map
                </button>
                {hasLocationData && (
                  <div className="mt-3 text-sm space-y-1">
                    <p>
                      <span className="text-gray-500">Lat:</span>{' '}
                      {formatCoord(towerLat, true)}
                    </p>
                    <p>
                      <span className="text-gray-500">Lon:</span>{' '}
                      {formatCoord(towerLon, false)}
                    </p>
                    <p>
                      <span className="text-gray-500">Elevation:</span>{' '}
                      {Math.round(groundElevation)} ft
                    </p>
                  </div>
                )}
              </div>
              <div>
                <h2 className="font-semibold text-gray-900 mb-2">Heights</h2>
                <p className="text-sm">
                  <span className="text-gray-500">AGL:</span>{' '}
                  <span className="font-medium">{Math.round(estimatedHeight)} ft</span>
                </p>
                <p className="text-sm">
                  <span className="text-gray-500">MSL (terrain):</span>{' '}
                  <span className="font-medium">{Math.round(groundElevation)} ft</span>
                </p>
              </div>
              <div className="mt-auto flex flex-col gap-2">
                <div className="flex justify-end">
                  <GuidedHint
                    hintId={hints.clear}
                    stepNumber={clearHintStep}
                    title="Clear"
                    body="Clears the current image, location, and measurements so you can start the next tower."
                    isSeen={isSeen(hints.clear)}
                    onDismiss={markSeen}
                    surface="light"
                  />
                </div>
                <button
                  type="button"
                  onClick={clearAnalysis}
                  className="w-full py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Clear
                </button>
                <div className="flex justify-end">
                  <GuidedHint
                    hintId={hints.save}
                    stepNumber={saveHintStep}
                    title="Save Tower"
                    body="Saves this tower to the active mission so it appears in the Air Force Report Form and PDF export."
                    isSeen={isSeen(hints.save)}
                    onDismiss={markSeen}
                    surface="light"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => saveTower()}
                  disabled={
                    estimatedHeight <= 0 ||
                    !hasLocationData ||
                    !mapLocationRecorded
                  }
                  className="w-full py-2 bg-cap-ultramarine text-white rounded-lg font-medium hover:bg-cap-ultramarine/90 disabled:opacity-50"
                >
                  Save Tower
                </button>
                {duplicateWarning && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-gray-800 space-y-2">
                    <p>A tower already saved on this mission is within 30 meters of this one.</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => saveTower(true)}
                        className="flex-1 py-1.5 bg-cap-ultramarine text-white rounded-lg font-medium"
                      >
                        Save anyway
                      </button>
                      <button
                        type="button"
                        onClick={() => setDuplicateWarning(false)}
                        className="flex-1 py-1.5 border border-gray-300 rounded-lg bg-white"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                {exportCrewSection}
              </div>
            </>
          )}
        </div>

        {/* Right panel - measurement; maximize image + sliders */}
        <div className="flex-1 flex flex-col min-w-0 p-4 min-h-0 bg-white">
          <div className="flex items-center justify-between gap-3 mb-1">
            <h2 className="font-semibold text-gray-900 text-sm">Height Measurement</h2>
            {sliderHintUnlocked ? (
              <GuidedHint
                hintId={hints.sliders}
                stepNumber={slidersHintStep}
                title="Align the sliders"
                body="Red line = top of tower. Blue line = base. Drag the sliders to match the photo; height updates automatically."
                isSeen={isSeen(hints.sliders)}
                onDismiss={markSeen}
                surface="light"
              />
            ) : null}
          </div>
          {sliderHintUnlocked ? (
            <p className="text-xs text-gray-500 mb-2">
              Red = top. Blue = bottom. Drag sliders to align.
            </p>
          ) : null}
          <MeasureLinesPanel
            image={selectedImage}
            topSlider={topSlider}
            baseSlider={baseSlider}
            measurementHeight={measurementHeight}
            onTopChange={setTopSlider}
            onBaseChange={setBaseSlider}
            onHeightMeasured={setMeasurementHeight}
          />
        </div>
      </div>
      </div>
      </div>

      {!activeMission && (
        <div className="absolute top-20 right-4 max-w-sm p-4 bg-cap-yellow/20 border border-cap-yellow rounded-lg shadow-lg">
          <p className="font-semibold text-gray-900">No Active Mission</p>
          <p className="text-sm text-gray-700 mt-1">
            Create a mission in Air Force Report Form (Mission Number, MTR Route, Date)
            before saving towers.
          </p>
        </div>
      )}

      {bannerMessage && (
        <div
          className={`fixed bottom-8 left-1/2 -translate-x-1/2 px-6 py-3 rounded-lg shadow-lg ${
            bannerSuccess ? 'bg-green-600 text-white' : 'bg-cap-pimento text-white'
          }`}
        >
          {bannerMessage}
        </div>
      )}

      {showNoGpsAlert && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 max-w-md">
            <p className="text-gray-700">
              This image has no GPS metadata. Use Look for Tower on Map to set the tower
              position manually.
            </p>
            <button
              type="button"
              onClick={() => setShowNoGpsAlert(false)}
              className="mt-4 px-4 py-2 bg-cap-ultramarine text-white rounded-lg"
            >
              OK
            </button>
          </div>
        </div>
      )}

      <SurveyMapModal
        isOpen={showSurveyMap}
        onClose={() => setShowSurveyMap(false)}
        initialLat={towerLat}
        initialLon={towerLon}
        onRecord={handleSurveyRecord}
        fetchElevation={apiService.fetchElevation}
      />

      {showHelp && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-2xl max-h-[80vh] overflow-y-auto">
            <h2 className="text-xl font-bold mb-4">Tower Data Analysis Help</h2>
            <div className="space-y-4 text-sm text-gray-700">
              <div>
                <h3 className="font-semibold">What is Tower Analysis?</h3>
                <p>
                  Tower Analysis measures obstruction heights along MTRs using a photo
                  and triangulation to estimate height in feet AGL and MSL.
                </p>
              </div>
              <div>
                <h3 className="font-semibold">Look for Tower on Map</h3>
                <p>
                  Pan the map so the crosshair is on the tower base (or best position), then
                  record to fetch ground elevation. Drag the map panel by its top grip bar to move
                  it aside and keep the tower photo visible for reference. If the photo has no GPS,
                  the map supplies the tower coordinates for the survey form. If the tower cannot
                  be seen on the map, use the checkbox before recording — MSL/AGL will read “See
                  Notes” with an explanation and bearing/distance from the route.
                </p>
              </div>
              <div>
                <h3 className="font-semibold">Height Measurement</h3>
                <p>
                  Red line = top of tower, blue line = base. Drag the sliders to align
                  each line with the tower. Height updates automatically.
                </p>
              </div>
              <div>
                <h3 className="font-semibold">Save Tower</h3>
                <p>
                  Saves the tower report to your active mission. Create a mission in
                  Air Force Report Form first.
                </p>
              </div>
              <div>
                <h3 className="font-semibold">ForeFlight content pack</h3>
                <p>
                  After you save towers with photos, update the pack you used on the mission from{' '}
                  <strong>Export Reported Data</strong> when coordinates need to reach next
                  season&apos;s crews. Baseline packs come from Wing storage during flight planning.
                </p>
              </div>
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
