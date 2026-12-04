import { sortieProgressId } from '@/services/teamPlanProgress'
import { nearestWaypointInfo } from '@/utils/towerWaypointGeometry'
import { parseWaypointCode } from '@/utils/mtrWaypointCode'
import {
  buildRouteSurveyTowerNotes,
  routeSurveyAglField,
  routeSurveyMslField,
} from '@/utils/routeSurveyTowerRow'
import {
  fromPersistedLighting,
  fromPersistedStructure,
  type TowerEntry,
} from '@/types/reportForm'
import type { TowerLocationRecord, WaypointRecord } from '@/db/schema'

/** Crew tower file. Version 1 has no photo bytes. */
export const CREW_TOWER_FILE_VERSION = 1

/** Rows on one Air Force Route Survey form. */
export const TOWERS_PER_AIR_FORCE_FORM = 6

/**
 * Same 30 meter window as the content-pack apply (`DEFAULT_THRESHOLD_M`).
 * Four-decimal-degree rounding used by that pack is a tighter match inside this window.
 */
export const DUPLICATE_TOWER_METERS = 30

export const NEW_MEXICO_WING = 'New Mexico Wing'

export type CrewTowerWaypoint = {
  id: string
  originalName: string
  sequence: number
  latitude: number
  longitude: number
}

export type CrewTowerDraft = {
  latitude: number
  longitude: number
  groundElevationFt: number
  estimatedHeightFt?: number
  structureType?: string
  lighting?: string
  notes?: string
  nearestWaypointId?: string
  waypointName?: string
  distanceNm?: number
  bearingDeg?: number
  noImageGps?: boolean
  towerNotVisibleOnMap?: boolean
  reportTime: string
}

export type CrewTowerFileTower = {
  latitude: number
  longitude: number
  groundElevationFt: number
  estimatedHeightFt?: number
  structureType?: string
  lighting?: string
  notes?: string
  waypointName?: string
  distanceNm?: number
  bearingDeg?: number
  noImageGps?: boolean
  towerNotVisibleOnMap?: boolean
  reportTime: string
}

export type CrewTowerFile = {
  formatVersion: number
  exportId: string
  missionNumber: string
  mtrRoute: string
  flightDate: string
  team?: string
  sortie?: number
  fileDate: string
  towers: CrewTowerFileTower[]
}

export type DispatchPlanSortie = {
  number: number
  fromPt: string
  toPt: string
  offsetsNm: number[]
  returnHomeOnly?: boolean
}

export type DispatchPlanTeam = {
  id: string
  label?: string
  homeIdent?: string
  sorties: DispatchPlanSortie[]
}

export type SortieReceiptRow = {
  id: string
  teamId: string
  crew: string
  /** Name on the Who has reported line. An added aircraft is "Added KABQ", not the home field. */
  lineName?: string
  number: number
  label: string
}

export type SortieReceipt = {
  id: string
  label: string
  status: 'file received' | 'not received'
}

type WaypointHit = {
  waypointName?: string
  sequence?: number
  distanceNm?: number
  bearingDeg?: number
}

export function calendarDate(value: string | Date | undefined): string {
  if (!value) return ''
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function normalizeMissionNumber(value: string): string {
  return value.trim().toUpperCase()
}

export function normalizeMtr(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

function pointLetter(name: string): string {
  const parsed = parseWaypointCode(name)
  return (parsed?.waypointLetter ?? name).trim().toUpperCase()
}

export function resolveTowerWaypoint(tower: CrewTowerDraft, waypoints: CrewTowerWaypoint[]): WaypointHit {
  const byId = tower.nearestWaypointId
    ? waypoints.find((waypoint) => waypoint.id === tower.nearestWaypointId)
    : undefined
  const byName =
    !byId && tower.waypointName
      ? waypoints.find((waypoint) => waypoint.originalName.toUpperCase() === tower.waypointName!.trim().toUpperCase())
      : undefined
  const known = byId ?? byName
  if (known) {
    return {
      waypointName: known.originalName,
      sequence: known.sequence,
      distanceNm: tower.distanceNm,
      bearingDeg: tower.bearingDeg,
    }
  }
  if (waypoints.length === 0) {
    return {
      waypointName: tower.waypointName,
      distanceNm: tower.distanceNm,
      bearingDeg: tower.bearingDeg,
    }
  }
  const info = nearestWaypointInfo(tower.latitude, tower.longitude, waypoints)
  if (!info) {
    return {
      waypointName: tower.waypointName,
      distanceNm: tower.distanceNm,
      bearingDeg: tower.bearingDeg,
    }
  }
  const matched = waypoints.find(
    (waypoint) => waypoint.sequence === info.waypoint.sequence && waypoint.latitude === info.waypoint.latitude
  )
  return {
    waypointName: matched?.originalName ?? tower.waypointName,
    sequence: info.waypoint.sequence,
    distanceNm: tower.distanceNm ?? info.distanceNm,
    bearingDeg: tower.bearingDeg ?? info.bearingDeg,
  }
}

export function compareRouteOrder(
  a: { reportTime: string; sequence?: number; distanceNm?: number },
  b: { reportTime: string; sequence?: number; distanceNm?: number }
): number {
  const seqA = a.sequence ?? Number.POSITIVE_INFINITY
  const seqB = b.sequence ?? Number.POSITIVE_INFINITY
  if (seqA !== seqB) return seqA - seqB
  const distA = a.distanceNm ?? Number.POSITIVE_INFINITY
  const distB = b.distanceNm ?? Number.POSITIVE_INFINITY
  if (distA !== distB) return distA - distB
  return a.reportTime.localeCompare(b.reportTime)
}

export function sortCrewTowerDrafts<T extends CrewTowerDraft>(towers: T[], waypoints: CrewTowerWaypoint[]): T[] {
  return towers
    .map((tower, index) => ({ tower, index, hit: resolveTowerWaypoint(tower, waypoints) }))
    .sort((a, b) => {
      const byRoute = compareRouteOrder(
        { reportTime: a.tower.reportTime, sequence: a.hit.sequence, distanceNm: a.hit.distanceNm ?? a.tower.distanceNm },
        { reportTime: b.tower.reportTime, sequence: b.hit.sequence, distanceNm: b.hit.distanceNm ?? b.tower.distanceNm }
      )
      return byRoute === 0 ? a.index - b.index : byRoute
    })
    .map((row) => row.tower)
}

/** Home crews keep the airport. The added aircraft keeps its own name, even when the home field is the same. */
export function dispatchCrewName(team: DispatchPlanTeam): string {
  const home = team.homeIdent?.trim() || ''
  const label = (team.label ?? '').trim()
  if (team.id === 'team4') {
    if (label && home && label.toUpperCase() !== home.toUpperCase()) return label
    if (label && !home) return label
    return home ? `Added ${home.toUpperCase()}` : label || 'Added aircraft'
  }
  return home || label || team.id
}

function surveySorties(teams: DispatchPlanTeam[]): Array<DispatchPlanSortie & { team: DispatchPlanTeam }> {
  const rows: Array<DispatchPlanSortie & { team: DispatchPlanTeam }> = []
  for (const team of teams) {
    for (const sortie of team.sorties) {
      if (sortie.returnHomeOnly || sortie.offsetsNm.length === 0) continue
      rows.push({ ...sortie, team })
    }
  }
  return rows
}

function lettersAlong(waypoints: CrewTowerWaypoint[]): string[] {
  return [...waypoints].sort((a, b) => a.sequence - b.sequence).map((waypoint) => pointLetter(waypoint.originalName))
}

function spanCovers(sortie: DispatchPlanSortie, letters: string[], letter: string): boolean {
  const start = letters.indexOf(sortie.fromPt.trim().toUpperCase())
  const end = letters.indexOf(sortie.toPt.trim().toUpperCase())
  if (start < 0 || end < 0) return false
  const lo = Math.min(start, end)
  const hi = Math.max(start, end)
  const at = letters.indexOf(letter)
  return at >= lo && at <= hi
}

export function fillDispatchTags(opts: {
  missionDate?: string
  teams: DispatchPlanTeam[] | null
  waypoints: CrewTowerWaypoint[]
  towers: CrewTowerDraft[]
}): { flightDate: string; team?: string; sortie?: number } {
  const flightDate = calendarDate(opts.missionDate)
  const teams = opts.teams ?? []
  const sorties = surveySorties(teams)
  if (sorties.length === 0) return { flightDate }
  const letters = lettersAlong(opts.waypoints)
  const hits: Array<{ team: string; sortie: number }> = []
  for (const tower of opts.towers) {
    const hit = resolveTowerWaypoint(tower, opts.waypoints)
    const letter = hit.waypointName ? pointLetter(hit.waypointName) : ''
    if (!letter) continue
    const matched = sorties.filter((sortie) => spanCovers(sortie, letters, letter))
    if (matched.length !== 1) continue
    hits.push({ team: dispatchCrewName(matched[0].team), sortie: matched[0].number })
  }
  if (hits.length > 0) {
    const first = hits[0]
    if (hits.every((hit) => hit.team.toUpperCase() === first.team.toUpperCase() && hit.sortie === first.sortie)) {
      return { flightDate, team: first.team, sortie: first.sortie }
    }
    return { flightDate }
  }
  if (sorties.length === 1) {
    const only = sorties[0]
    return {
      flightDate,
      team: dispatchCrewName(only.team),
      sortie: only.number,
    }
  }
  return { flightDate }
}

export function dispatchTeamsFromPlan(plan: {
  teams: Array<{
    id: string
    label: string
    departure: { identifier: string } | null
    packedSorties?: DispatchPlanSortie[]
  }>
} | null): DispatchPlanTeam[] | null {
  if (!plan) return null
  return plan.teams.map((team) => ({
    id: team.id,
    label: team.label,
    homeIdent: team.departure?.identifier,
    sorties: team.packedSorties ?? [],
  }))
}

function towerForFile(tower: CrewTowerDraft, hit: WaypointHit): CrewTowerFileTower {
  const row: CrewTowerFileTower = {
    latitude: tower.latitude,
    longitude: tower.longitude,
    groundElevationFt: tower.groundElevationFt,
    reportTime: tower.reportTime,
    noImageGps: !!tower.noImageGps,
    towerNotVisibleOnMap: !!tower.towerNotVisibleOnMap,
  }
  if (tower.estimatedHeightFt != null) row.estimatedHeightFt = tower.estimatedHeightFt
  if (tower.structureType) row.structureType = tower.structureType
  if (tower.lighting) row.lighting = tower.lighting
  if (tower.notes) row.notes = tower.notes
  const waypointName = hit.waypointName ?? tower.waypointName
  if (waypointName) row.waypointName = waypointName
  const distanceNm = hit.distanceNm ?? tower.distanceNm
  const bearingDeg = hit.bearingDeg ?? tower.bearingDeg
  if (distanceNm != null) row.distanceNm = distanceNm
  if (bearingDeg != null) row.bearingDeg = bearingDeg
  return row
}

export function buildCrewTowerFile(opts: {
  exportId: string
  missionNumber: string
  mtrRoute: string
  missionDate?: string
  fileDate?: string
  waypoints: CrewTowerWaypoint[]
  teams: DispatchPlanTeam[] | null
  towers: CrewTowerDraft[]
}): CrewTowerFile {
  const sorted = sortCrewTowerDrafts(opts.towers, opts.waypoints)
  const tags = fillDispatchTags({
    missionDate: opts.missionDate,
    teams: opts.teams,
    waypoints: opts.waypoints,
    towers: sorted,
  })
  const file: CrewTowerFile = {
    formatVersion: CREW_TOWER_FILE_VERSION,
    exportId: opts.exportId,
    missionNumber: opts.missionNumber.trim(),
    mtrRoute: normalizeMtr(opts.mtrRoute),
    flightDate: tags.flightDate,
    fileDate: opts.fileDate ?? calendarDate(new Date()),
    towers: sorted.map((tower) => towerForFile(tower, resolveTowerWaypoint(tower, opts.waypoints))),
  }
  if (tags.team) file.team = tags.team
  if (tags.sortie != null) file.sortie = tags.sortie
  return file
}

export function crewFileName(file: CrewTowerFile): string {
  const mission = file.missionNumber.replace(/[^\w.-]+/g, '') || 'mission'
  const route = file.mtrRoute.replace(/[^\w.-]+/g, '') || 'route'
  return `CrewTowers_${mission}_${route}_${file.exportId.slice(0, 8)}.json`
}

function asFinite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export function parseCrewTowerFile(text: string): { ok: true; file: CrewTowerFile } | { ok: false; message: string } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, message: 'This file is not JSON.' }
  }
  if (!raw || typeof raw !== 'object') return { ok: false, message: 'This file is not a crew tower file.' }
  const record = raw as Record<string, unknown>
  if (record.formatVersion !== CREW_TOWER_FILE_VERSION) {
    return { ok: false, message: 'This crew file version is not supported.' }
  }
  const exportId = asText(record.exportId)
  const missionNumber = asText(record.missionNumber)
  const mtrRoute = asText(record.mtrRoute)
  if (!exportId || !missionNumber || !mtrRoute) {
    return { ok: false, message: 'The crew file is missing its export id, mission number, or route.' }
  }
  if (!Array.isArray(record.towers)) return { ok: false, message: 'The crew file has no tower list.' }
  const towers: CrewTowerFileTower[] = []
  for (const item of record.towers) {
    if (!item || typeof item !== 'object') return { ok: false, message: 'A tower row in the crew file is unreadable.' }
    const tower = item as Record<string, unknown>
    const latitude = asFinite(tower.latitude)
    const longitude = asFinite(tower.longitude)
    const groundElevationFt = asFinite(tower.groundElevationFt)
    const reportTime = asText(tower.reportTime)
    if (latitude == null || longitude == null || groundElevationFt == null || !reportTime) {
      return { ok: false, message: 'A tower row is missing coordinates, elevation, or a report time.' }
    }
    const row: CrewTowerFileTower = {
      latitude,
      longitude,
      groundElevationFt,
      reportTime,
      noImageGps: tower.noImageGps === true,
      towerNotVisibleOnMap: tower.towerNotVisibleOnMap === true,
    }
    const height = asFinite(tower.estimatedHeightFt)
    if (height != null) row.estimatedHeightFt = height
    const structureType = asText(tower.structureType)
    const lighting = asText(tower.lighting)
    const notes = asText(tower.notes)
    const waypointName = asText(tower.waypointName)
    const distanceNm = asFinite(tower.distanceNm)
    const bearingDeg = asFinite(tower.bearingDeg)
    if (structureType) row.structureType = structureType
    if (lighting) row.lighting = lighting
    if (notes) row.notes = notes
    if (waypointName) row.waypointName = waypointName
    if (distanceNm != null) row.distanceNm = distanceNm
    if (bearingDeg != null) row.bearingDeg = bearingDeg
    towers.push(row)
  }
  const sortie = asFinite(record.sortie)
  const file: CrewTowerFile = {
    formatVersion: CREW_TOWER_FILE_VERSION,
    exportId,
    missionNumber,
    mtrRoute: normalizeMtr(mtrRoute),
    flightDate: asText(record.flightDate) ?? '',
    fileDate: asText(record.fileDate) ?? '',
    towers,
  }
  const team = asText(record.team)
  if (team) file.team = team
  if (sortie != null) file.sortie = sortie
  return { ok: true, file }
}

export function reviewCrewUpload(opts: {
  file: CrewTowerFile
  missionNumber: string
  mtrRoute: string
  knownExportIds: string[]
}): { ok: true } | { ok: false; message: string } {
  if (opts.knownExportIds.some((id) => id === opts.file.exportId)) {
    return { ok: false, message: 'This crew file was already uploaded.' }
  }
  const mission = normalizeMissionNumber(opts.missionNumber)
  const route = normalizeMtr(opts.mtrRoute)
  if (!mission || !route) {
    return { ok: false, message: 'Save the mission number, route, and date before uploading a crew file.' }
  }
  if (normalizeMissionNumber(opts.file.missionNumber) !== mission || normalizeMtr(opts.file.mtrRoute) !== route) {
    return {
      ok: false,
      message: `This file is for mission ${opts.file.missionNumber} on ${opts.file.mtrRoute}. The open mission is ${opts.missionNumber} on ${opts.mtrRoute}.`,
    }
  }
  return { ok: true }
}

function metersBetweenTowers(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const earth = 6371000
  const lat1 = (a.latitude * Math.PI) / 180
  const lat2 = (b.latitude * Math.PI) / 180
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * earth * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

export function towersWithinDuplicateRange(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): boolean {
  return metersBetweenTowers(a, b) <= DUPLICATE_TOWER_METERS
}

export function duplicateTowerPairs<T extends { id: string; latitude: number; longitude: number }>(towers: T[]): Array<[T, T]> {
  const pairs: Array<[T, T]> = []
  for (let left = 0; left < towers.length; left += 1) {
    for (let right = left + 1; right < towers.length; right += 1) {
      if (towersWithinDuplicateRange(towers[left], towers[right])) pairs.push([towers[left], towers[right]])
    }
  }
  return pairs
}

/** Append only. A second tower at the same place stays in the list until the Dispatcher deletes one. */
export function appendCrewTowers<T>(existing: T[], incoming: T[]): T[] {
  return [...existing, ...incoming]
}

export function formGroups<T>(items: T[], size = TOWERS_PER_AIR_FORCE_FORM): T[][] {
  if (items.length === 0) return [[]]
  const groups: T[][] = []
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size))
  return groups
}

export function formGroupLabel(index: number, groupCount: number, towerCount: number): string {
  const start = index * TOWERS_PER_AIR_FORCE_FORM + 1
  const end = Math.min(towerCount, (index + 1) * TOWERS_PER_AIR_FORCE_FORM)
  if (towerCount === 0) return `Form ${index + 1} of ${groupCount}`
  return `Form ${index + 1} of ${groupCount} (towers ${start}–${end})`
}

export function sortieReceiptStatus(
  sorties: SortieReceiptRow[],
  files: Array<{ team?: string; sortie?: number }>
): SortieReceipt[] {
  return sorties.map((sortie) => {
    const received = files.some((file) => {
      if (file.sortie == null || !file.team) return false
      if (file.sortie !== sortie.number) return false
      const team = file.team.trim().toUpperCase()
      const name = (sortie.lineName || sortie.crew).trim().toUpperCase()
      return team === name || team === sortie.teamId.toUpperCase()
    })
    return {
      id: sortie.id,
      label: sortie.label,
      status: received ? 'file received' : 'not received',
    }
  })
}

export function catalogReceiptRows(
  catalog: Array<{ id: string; teamId: string; crew: string; lineName?: string; number: number; label: string }>
): SortieReceiptRow[] {
  return catalog.map((row) => ({
    id: row.id,
    teamId: row.teamId,
    crew: row.crew,
    lineName: row.lineName,
    number: row.number,
    label: row.label,
  }))
}

export function sortieReceiptId(teamId: string, sortieNumber: number): string {
  return sortieProgressId(teamId, sortieNumber)
}

function formatCoordinate(value: number, isLatitude: boolean): string {
  const direction = isLatitude ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W'
  const absVal = Math.abs(value)
  const degrees = Math.floor(absVal)
  const minutes = (absVal - degrees) * 60
  return `${direction}${degrees}°${minutes.toFixed(2)}'`
}

export function airForceTowerEntry(
  loc: TowerLocationRecord,
  report: { estimatedHeight?: number; structureType?: string; structureLighting?: string; notes?: string },
  waypoints: WaypointRecord[]
): TowerEntry {
  return {
    structureType: fromPersistedStructure(report.structureType),
    lighting: fromPersistedLighting(report.structureLighting),
    latitude: formatCoordinate(loc.latitude, true),
    longitude: formatCoordinate(loc.longitude, false),
    agl: routeSurveyAglField(loc, report.estimatedHeight),
    msl: routeSurveyMslField(loc),
    notes: buildRouteSurveyTowerNotes(loc, waypoints, report.notes),
  }
}

export function downloadTextFile(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
