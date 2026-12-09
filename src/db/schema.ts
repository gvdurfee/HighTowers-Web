import Dexie, { type Table } from 'dexie'
import type { SavedOffsetPlan } from '@/services/offsetPlanRecord'
import type { SavedTeamPlan } from '@/services/teamPlanRecord'

/** Airport (departure/destination for flight plan) */
export interface AirportRecord {
  id: string
  identifier: string
  name: string
  latitude: number
  longitude: number
  elevation?: number
}

/** Waypoint along MTR route */
export interface WaypointRecord {
  id: string
  flightPlanId: string
  originalName: string
  g1000Name: string
  latitude: number
  longitude: number
  routeType: 'IR' | 'SR' | 'VR'
  sequence: number
}

/** Pending waypoint: not found in MTR DB, user must supply coordinates */
export interface PendingWaypoint {
  code: string
  sequence: number
}

/** How the plan was created (for reference; export behavior is unified). */
export type FlightPlanCreationLoadMethod =
  | 'route'
  | 'sequence'
  /** Legacy: no longer offered on New Flight Plan; kept so older saved plans still display. */
  | 'sequenceLibrary'
  | 'coordinatorSurvey'

/** Flight plan */
export interface FlightPlanRecord {
  id: string
  name: string
  dateCreated: string
  dateModified: string
  departureAirportId?: string
  destinationAirportId?: string
  isActive: boolean
  /** Waypoints not found during create; user supplies coords on detail page */
  pendingWaypoints?: PendingWaypoint[]
  /** Set when created from New Flight Plan (optional on older records). */
  creationLoadMethod?: FlightPlanCreationLoadMethod
  /** Snapshot of the New Flight Plan form so a sequence error can be corrected without starting over. */
  creationRouteIdentifier?: string
  creationWaypointSequence?: string
  creationRouteInput?: string
  creationEntryWaypoint?: string
  creationExitWaypoint?: string
  /** Sortie 1 flies this side. Sortie 2 flies the other side back to departure. */
  sortie1Side?: 'inner' | 'outer'
  /** Two aircraft the same day. Each departs and returns to the departure airport. Off when unset. */
  twoAircraftSameDay?: boolean
}

/** Tower base location */
export interface TowerLocationRecord {
  id: string
  latitude: number
  longitude: number
  elevation: number
  nearestWaypointId?: string
  distanceFromWaypoint?: number
  bearingFromWaypoint?: number
  /** Photo had no GPS; position set via Look for Tower on Map. */
  noImageGps?: boolean
  /** Tower could not be identified on the map; user recorded best-effort position. */
  towerNotVisibleOnMap?: boolean
}

/** Camera metadata at time of photo */
export interface CameraDataRecord {
  id: string
  latitude: number
  longitude: number
  elevation: number
  focalLength: number
  sensorHeight: number
  timestamp: string
}

/** Tower report (one per surveyed tower) */
export interface TowerReportRecord {
  id: string
  missionId: string
  towerLocationId: string
  cameraDataId: string
  imageDataUrl?: string
  annotatedImageDataUrl?: string
  estimatedHeight?: number
  reportDate: string
  structureType?: string
  structureLighting?: string
  mtrRoute?: string
  notes?: string
  /** Set when a Dispatcher upload appended this tower. Absent on a tower saved in this browser. */
  sourceExportId?: string
  sourceTeam?: string
  sourceSortie?: number
}

/** One accepted crew-file upload. The same export can be on another mission. It cannot be applied twice to this one. */
export interface CrewTowerImportRecord {
  id: string
  exportId: string
  missionId: string
  missionNumber: string
  mtrRoute: string
  flightDate?: string
  team?: string
  sortie?: number
  fileDate: string
  importedAt: string
  towerCount: number
}

/** Mission (Air Force report) */
export interface MissionRecord {
  id: string
  name: string
  date: string
  flightPlanId?: string
  missionNumber?: string
  mtrRoute?: string
  pocName?: string
  capUnit?: string
  phone?: string
  email?: string
  notes?: string
  isCompleted: boolean
  /** Sorties the Dispatcher marked as flown with no towers. Kept on the mission across reloads. */
  noTowerMarks?: Array<{ team: string; sortie: number }>
}

/** Cached server Content Pack list row for offline reference (optional). */
export interface CachedServerContentPackRecord {
  id: string
  name: string
  currentRevision: number
  updatedAt: string
  csvMemberPath: string
  cachedAt: string
  /** `GET /api/content-packs/:id?include=waypoints` JSON stringified, for offline read. */
  detailJson?: string
}

export class HighTowersDB extends Dexie {
  airports!: Table<AirportRecord, string>
  waypoints!: Table<WaypointRecord, string>
  flightPlans!: Table<FlightPlanRecord, string>
  towerLocations!: Table<TowerLocationRecord, string>
  cameraData!: Table<CameraDataRecord, string>
  towerReports!: Table<TowerReportRecord, string>
  missions!: Table<MissionRecord, string>
  cachedServerContentPacks!: Table<CachedServerContentPackRecord, string>
  offsetPlans!: Table<SavedOffsetPlan, string>
  teamPlans!: Table<SavedTeamPlan, string>
  crewTowerImports!: Table<CrewTowerImportRecord, string>

  constructor() {
    super('HighTowersDB')
    this.version(1).stores({
      airports: 'id',
      waypoints: 'id, flightPlanId',
      flightPlans: 'id',
      towerLocations: 'id',
      cameraData: 'id',
      towerReports: 'id, missionId',
      missions: 'id',
    })
    this.version(2).stores({
      airports: 'id',
      waypoints: 'id, flightPlanId',
      flightPlans: 'id',
      towerLocations: 'id',
      cameraData: 'id',
      towerReports: 'id, missionId',
      missions: 'id',
      cachedServerContentPacks: 'id, cachedAt',
    })
    this.version(3).stores({
      airports: 'id',
      waypoints: 'id, flightPlanId',
      flightPlans: 'id',
      towerLocations: 'id',
      cameraData: 'id',
      towerReports: 'id, missionId',
      missions: 'id',
      cachedServerContentPacks: 'id, cachedAt',
      offsetPlans: 'flightPlanId',
    })
    // Adds team plans only. Existing flight plan records are left as they are.
    this.version(4).stores({
      airports: 'id',
      waypoints: 'id, flightPlanId',
      flightPlans: 'id',
      towerLocations: 'id',
      cameraData: 'id',
      towerReports: 'id, missionId',
      missions: 'id',
      cachedServerContentPacks: 'id, cachedAt',
      offsetPlans: 'flightPlanId',
      teamPlans: 'flightPlanId',
    })
    // Import receipts only. Tower source fields live on the existing report rows and are not indexed.
    this.version(5).stores({
      airports: 'id',
      waypoints: 'id, flightPlanId',
      flightPlans: 'id',
      towerLocations: 'id',
      cameraData: 'id',
      towerReports: 'id, missionId',
      missions: 'id',
      cachedServerContentPacks: 'id, cachedAt',
      offsetPlans: 'flightPlanId',
      teamPlans: 'flightPlanId',
      crewTowerImports: 'exportId, missionId',
    })
    // The first crew-file store used exportId as the key for the whole browser.
    // Recreate it so the same practice file can be uploaded to a new mission.
    const crewImportStores = {
      airports: 'id',
      waypoints: 'id, flightPlanId',
      flightPlans: 'id',
      towerLocations: 'id',
      cameraData: 'id',
      towerReports: 'id, missionId',
      missions: 'id',
      cachedServerContentPacks: 'id, cachedAt',
      offsetPlans: 'flightPlanId',
      teamPlans: 'flightPlanId',
    }
    this.version(6).stores({
      ...crewImportStores,
      crewTowerImports: null,
    })
    this.version(7).stores({
      ...crewImportStores,
      crewTowerImports: 'id, exportId, missionId',
    })
  }
}

export const db = new HighTowersDB()
