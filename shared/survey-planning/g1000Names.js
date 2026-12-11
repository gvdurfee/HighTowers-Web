/** Garmin G1000 user waypoint identifiers: 6 characters, A–Z and 0–9. */
export const G1000_USER_WAYPOINT_ID_MAX_LEN = 6

/**
 * G1000 flight-plan catalog shows a short route name. 22 characters is the
 * limit that still displays in full on the G1000.
 */
export const G1000_ROUTE_NAME_MAX_LEN = 22

/** Garmin's .fpl file name, including the extension, fits the card root. */
export const G1000_FPL_FILENAME_MAX_LEN = 32

const ROUTE_NAME_PATTERN = /^[A-Z0-9 /]{1,22}$/

function routeStem(filename) {
  return String(filename ?? '')
    .replace(/\.fpl$/i, '')
    .replace(/_/g, ' ')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/ +/g, ' ')
    .trim()
}

function fitRouteName(stem, tail) {
  const room = Math.max(1, G1000_ROUTE_NAME_MAX_LEN - tail.length)
  const name = `${stem.slice(0, room).trimEnd()}${tail}`
  return ROUTE_NAME_PATTERN.test(name) ? name : name.replace(/[^A-Z0-9 /]/g, '').slice(0, G1000_ROUTE_NAME_MAX_LEN)
}

/**
 * Team Dispatch route name: the file name without .fpl, underscores as spaces.
 * @param {string} filename
 */
export function g1000RouteNameFromFilename(filename) {
  return fitRouteName(routeStem(filename), '')
}

/**
 * Planner route name. I is Inner and O is Outer. A missing side adds no letter.
 * @param {string} filename
 * @param {'inner' | 'outer' | null | undefined} side
 */
export function plannerRouteName(filename, side) {
  const tail = side === 'inner' ? ' I' : side === 'outer' ? ' O' : ''
  return fitRouteName(routeStem(filename), tail)
}

const PLAN_NAME_KEY =
  'Route · Aircraft base · Waypoint series · Sortie number · Side (I = Inner, O = Outer).'

/** The line shown next to a sortie download. It does not change the file. */
export function g1000PlanNameLine(routeName, explain = true) {
  const lead = `Plan name on the G1000: ${routeName}`
  return explain ? `${lead} = ${PLAN_NAME_KEY}` : lead
}

/**
 * Manual export route name. The first file ends in " I" or " O".
 * A repeat keeps the side and adds the count with no extra space: " O2", " I3".
 * If that name is already a planner route name, the counter form is used.
 * @param {string} filename
 * @param {'inner' | 'outer'} side
 * @param {string[]} [reserved]
 */
export function manualRouteName(filename, side, reserved = []) {
  const raw = String(filename ?? '').replace(/\.fpl$/i, '')
  const dup = raw.match(/_(\d+)$/)
  const count = dup && Number(dup[1]) >= 2 ? Number(dup[1]) : 1
  const stem = routeStem(count > 1 ? raw.slice(0, -dup[0].length) : raw)
  const letter = side === 'outer' ? 'O' : 'I'
  const taken = new Set(reserved)
  let number = count === 1 ? 0 : count
  let name = fitRouteName(stem, number === 0 ? ` ${letter}` : ` ${letter}${number}`)
  while (taken.has(name) && number < 99) {
    number = number === 0 ? 2 : number + 1
    name = fitRouteName(stem, ` ${letter}${number}`)
  }
  return name
}

/**
 * Single-aircrew full-route file name. Uppercase letters, digits, and hyphens, at most 32 characters.
 * @param {string} departure
 * @param {string} planName
 * @param {string} destination
 */
export function singleAircrewFullRouteFilename(departure, planName, destination) {
  const token = (value) =>
    String(value ?? '')
      .toUpperCase()
      .replace(/[\s_]+/g, '-')
      .replace(/[^A-Z0-9-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
  const dep = token(departure) || 'UNK'
  const dest = token(destination) || 'UNK'
  const plan = token(planName)
  const room = G1000_FPL_FILENAME_MAX_LEN - '.fpl'.length - dep.length - dest.length - 2
  const middle = room > 0 ? plan.slice(0, room).replace(/-+$/g, '') : ''
  const stem = (middle ? `${dep}-${middle}-${dest}` : `${dep}-${dest}`).slice(0, G1000_FPL_FILENAME_MAX_LEN - 4)
  return `${stem}.fpl`
}

/**
 * @param {string} value
 */
function sanitize(value) {
  return String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

/**
 * Point id from a ForeFlight MTR name or a bare point id. Stars are dropped.
 * @param {string} originalName
 */
export function g1000PointId(originalName) {
  const upper = String(originalName ?? '')
    .toUpperCase()
    .replace(/\*/g, '')
    .trim()
  const parsed = upper.match(/^(?:IR|SR|VR)\d+-?([A-Z0-9]+)$/)
  if (parsed) return parsed[1]
  return sanitize(upper)
}

/**
 * @param {number} sequence
 * @param {number} digits
 */
function sequenceDigits(sequence, digits) {
  return String(sequence).padStart(digits, '0')
}

/**
 * Solo offset name: point letters, route position, then I or O as the last character.
 * A at position 1 on the inner side is A001I. The leading sequence zero drops only when
 * the 3-digit form does not fit in 6 characters (E3X at position 3 is E3X03I).
 * @param {Array<{ originalName: string, side: 'inner' | 'outer', sequence?: number }>} inputs
 * @returns {{ names: Array<{ g1000Name: string }>, error: string | null }}
 */
export function assignOffsetWaypointNames(inputs) {
  const list = inputs ?? []
  if (list.length > 999) {
    return {
      names: [],
      error: `This route has ${list.length} waypoints. G1000 sequence numbers stop at 999, so these names were not created.`,
    }
  }
  /** @type {Array<{ g1000Name: string }>} */
  const names = []
  for (let index = 0; index < list.length; index++) {
    const sequence = list[index].sequence ?? index + 1
    const point = g1000PointId(list[index].originalName)
    const letter = list[index].side === 'outer' ? 'O' : 'I'
    if (!point) return { names: [], error: 'A waypoint has no point id, so its G1000 name was not created.' }
    if (sequence < 1 || sequence > 999) {
      return { names: [], error: `Point ${point} is past the G1000 sequence limit, so these names were not created.` }
    }
    const three = point + sequenceDigits(sequence, 3) + letter
    let name = three
    if (three.length > G1000_USER_WAYPOINT_ID_MAX_LEN) {
      const two = point + sequenceDigits(sequence, 2) + letter
      if (sequence > 99 || two.length > G1000_USER_WAYPOINT_ID_MAX_LEN) {
        return {
          names: [],
          error: `Point ${point} does not fit in a 6-character G1000 name with its sequence number, so these names were not created.`,
        }
      }
      name = two
    }
    if (!/^[A-Z0-9]+$/.test(name) || !/[IO]$/.test(name)) {
      return { names: [], error: `Point ${point} does not fit in a 6-character G1000 name, so these names were not created.` }
    }
    names.push({ g1000Name: name })
  }
  const seen = new Set()
  for (const item of names) {
    if (seen.has(item.g1000Name)) {
      return { names: [], error: `G1000 name ${item.g1000Name} would be used twice, so these names were not created.` }
    }
    seen.add(item.g1000Name)
  }
  return { names, error: null }
}

/**
 * Team lane name: published point letters, lane number counting out from the centerline, then I or O.
 * Point B on the nearest outer lane is B1O. Point XM on inner lane 2 is XM2I.
 * @param {string} originalName
 * @param {'inner' | 'outer'} side
 * @param {number} laneNumber
 * @returns {{ name: string, error: string | null }}
 */
export function laneWaypointName(originalName, side, laneNumber, prefix = '') {
  const point = g1000PointId(originalName)
  const letter = side === 'outer' ? 'O' : 'I'
  const lane = String(laneNumber)
  if (!point) return { name: '', error: 'A waypoint has no point id, so its G1000 name was not created.' }
  if (!/^[1-9]$/.test(lane)) {
    return { name: '', error: `Lane ${laneNumber} does not fit in one G1000 name character.` }
  }
  const mark = /^[A-Z0-9]$/.test(prefix) ? prefix : ''
  let pointId = point
  let separator = /\d$/.test(pointId) ? 'N' : ''
  let name = `${mark}${pointId}${separator}${lane}${letter}`
  while (name.length > G1000_USER_WAYPOINT_ID_MAX_LEN && pointId.length > 1) {
    pointId = pointId.slice(0, -1)
    separator = /\d$/.test(pointId) ? 'N' : ''
    name = `${mark}${pointId}${separator}${lane}${letter}`
  }
  if (name.length > G1000_USER_WAYPOINT_ID_MAX_LEN && separator) {
    name = `${mark}${pointId}${lane}${letter}`
  }
  if (name.length <= G1000_USER_WAYPOINT_ID_MAX_LEN && /^[A-Z0-9]+$/.test(name)) {
    return { name, error: null }
  }
  return {
    name: '',
    error: `Point ${point} does not fit in a 6-character G1000 name for lane ${laneNumber}.`,
  }
}

/**
 * Name = optional L/R prefix + point id + sequence along the centerline (001).
 * A 3-digit sequence that does not fit drops the leading zero (LE3X01).
 * Names that still do not fit, or a route past 99 points in that case or 999 overall, are refused.
 * @param {Array<{ originalName: string, prefix?: string }>} inputs
 * @returns {{ names: Array<{ g1000Name: string }>, error: string | null }}
 */
export function assignG1000WaypointNames(inputs) {
  const list = inputs ?? []
  if (list.length > 999) {
    return {
      names: [],
      error: `This route has ${list.length} waypoints. G1000 sequence numbers stop at 999, so these names were not created.`,
    }
  }
  const parsed = list.map((input) => ({
    prefix: sanitize(input.prefix ?? ''),
    point: g1000PointId(input.originalName),
  }))
  const wide = parsed.find((item) => item.prefix.length + item.point.length + 3 > G1000_USER_WAYPOINT_ID_MAX_LEN)
  if (wide && list.length > 99) {
    const side = wide.prefix ? `${wide.prefix} prefix` : 'centerline'
    return {
      names: [],
      error: `Point ${wide.point} with the ${side} name uses a 2-digit sequence number. This route has ${list.length} waypoints, and a 2-digit sequence stops at 99, so these G1000 names were not created.`,
    }
  }
  /** @type {Array<{ g1000Name: string }>} */
  const names = []
  for (let index = 0; index < parsed.length; index++) {
    const sequence = index + 1
    const { prefix, point } = parsed[index]
    if (!point) {
      return { names: [], error: 'A waypoint has no point id, so its G1000 name was not created.' }
    }
    const three = prefix + point + sequenceDigits(sequence, 3)
    let name = three
    if (three.length > G1000_USER_WAYPOINT_ID_MAX_LEN) {
      const two = prefix + point + sequenceDigits(sequence, 2)
      if (sequence > 99 || two.length > G1000_USER_WAYPOINT_ID_MAX_LEN) {
        return {
          names: [],
          error: `Point ${point} does not fit in a 6-character G1000 name with its sequence number, so these names were not created.`,
        }
      }
      name = two
    }
    if (!/^[A-Z0-9]+$/.test(name)) {
      return {
        names: [],
        error: `Point ${point} does not fit in a 6-character G1000 name, so these names were not created.`,
      }
    }
    names.push({ g1000Name: name })
  }
  const seen = new Set()
  for (const item of names) {
    if (seen.has(item.g1000Name)) {
      return {
        names: [],
        error: `G1000 name ${item.g1000Name} would be used twice, so these names were not created.`,
      }
    }
    seen.add(item.g1000Name)
  }
  return { names, error: null }
}

/**
 * @param {string} routeLabel
 * @param {1 | 2} sortieNumber
 * @param {'inner' | 'outer'} side
 */
export function sortieRouteName(routeLabel, sortieNumber, side) {
  const sideToken = side === 'inner' ? 'INNER' : 'OUTER'
  const tail = ` S${sortieNumber} ${sideToken}`
  const safe = sanitize(routeLabel) || 'RTE'
  const head = safe.slice(0, Math.max(1, G1000_ROUTE_NAME_MAX_LEN - tail.length))
  return (head + tail).slice(0, G1000_ROUTE_NAME_MAX_LEN)
}

/**
 * @param {string} routeLabel
 * @param {1 | 2} sortieNumber
 * @param {'inner' | 'outer'} side
 */
export function sortieFileName(routeLabel, sortieNumber, side) {
  const sideToken = side === 'inner' ? 'INNER' : 'OUTER'
  const safe = sanitize(routeLabel) || 'route'
  return `${safe}-S${sortieNumber}-${sideToken}.fpl`
}
