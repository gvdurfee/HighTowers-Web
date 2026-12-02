import { useState } from 'react'
import { requireDispatchAirport, type DispatchAirport } from '@/services/teamDispatchSorties'
import type { PackedTeamSortie } from '@/services/teamPlanRecord'
import type { WizardAirport } from '@/services/teamDispatchWizard'

const INPUT_CLASS = 'mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm text-gray-900'

export function LongDayAdjustDialog(props: {
  ident: string
  sorties: PackedTeamSortie[]
  defaultSortieNumber: number
  knownRefuel: WizardAirport | null
  lookupAirport: (code: string) => Promise<{ airport: WizardAirport } | { error: string }>
  onClose: () => void
  onSwap: (airport: DispatchAirport & { name: string }, speedKtas: number) => void
  onAdd: (home: DispatchAirport & { name: string }, refuel: DispatchAirport & { name: string }, speedKtas: number, sortieNumber: number) => void
}) {
  const [mode, setMode] = useState<'swap' | 'add'>('swap')
  const [ident, setIdent] = useState('')
  const [refuelIdent, setRefuelIdent] = useState(props.knownRefuel?.identifier ?? '')
  const [speed, setSpeed] = useState('100')
  const [sortieNumber, setSortieNumber] = useState(props.defaultSortieNumber)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const survey = props.sorties.filter((sortie) => !sortie.returnHomeOnly && sortie.offsetsNm.length > 0)

  const readSpeed = (): number | null => {
    const text = speed.trim()
    if (text === '') return 100
    const value = Number(text)
    if (!Number.isFinite(value) || value <= 0) return null
    return value
  }

  const lookup = async (code: string, known: WizardAirport | null) => {
    if (known && code.trim().toUpperCase() === known.identifier.toUpperCase()) {
      return requireDispatchAirport({ airport: known })
    }
    const result = await props.lookupAirport(code)
    return requireDispatchAirport(result)
  }

  const apply = async () => {
    const speedKtas = readSpeed()
    if (speedKtas == null) {
      setError('Enter a speed in KTAS.')
      return
    }
    if (!ident.trim()) {
      setError('Enter an airport identifier.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const home = await lookup(ident, null)
      if ('error' in home) {
        setError(home.error)
        return
      }
      if (mode === 'swap') {
        props.onSwap(home.airport, speedKtas)
        return
      }
      if (!refuelIdent.trim()) {
        setError('Enter a refuel airport.')
        return
      }
      const refuel = await lookup(refuelIdent, props.knownRefuel)
      if ('error' in refuel) {
        setError(refuel.error)
        return
      }
      props.onAdd(home.airport, refuel.airport, speedKtas, sortieNumber)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="long-day-adjust-title" className="mt-16 w-full max-w-md rounded-xl bg-white p-4 text-gray-900 shadow-xl">
        <h3 id="long-day-adjust-title" className="text-base font-semibold">
          {props.ident} is a long day
        </h3>
        <div className="mt-3 space-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="long-day-mode" checked={mode === 'swap'} onChange={() => setMode('swap')} />
            Swap crew/aircraft
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="long-day-mode" checked={mode === 'add'} onChange={() => setMode('add')} />
            Add one more aircraft
          </label>
          <label className="block">
            Home airport
            <input
              aria-label="Home airport"
              value={ident}
              onChange={(event) => setIdent(event.target.value.toUpperCase())}
              className={INPUT_CLASS}
            />
          </label>
          {mode === 'add' && (
            <>
              <label className="block">
                Which sortie
                <select
                  aria-label="Which sortie"
                  value={sortieNumber}
                  onChange={(event) => setSortieNumber(Number(event.target.value))}
                  className={INPUT_CLASS}
                >
                  {survey.map((sortie) => (
                    <option key={sortie.number} value={sortie.number}>
                      Sortie {sortie.number}, {sortie.fromPt}–{sortie.toPt}, {sortie.distanceNm} NM
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                Refuel airport
                <input
                  aria-label="Refuel airport"
                  value={refuelIdent}
                  onChange={(event) => setRefuelIdent(event.target.value.toUpperCase())}
                  className={INPUT_CLASS}
                />
              </label>
            </>
          )}
          <label className="block">
            Speed (KTAS)
            <input
              aria-label="Speed KTAS"
              type="number"
              min={1}
              value={speed}
              onChange={(event) => setSpeed(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          {error && (
            <p className="text-cap-pimento" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={props.onClose} className="px-3 py-1.5 text-sm text-gray-700">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void apply()}
            className="px-3 py-1.5 rounded-lg bg-cap-ultramarine text-sm font-medium text-white disabled:opacity-40"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  )
}
