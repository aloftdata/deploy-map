import type { Feature, Point } from 'geojson'
import { defaultLabel } from './table'

/**
 * A filter as given in the config. A bare property name is enough; `id` defaults
 * to the property and `label` to a readable form of it. `kind` is never guessed
 * from the data: a value like 2018 could be a number or a date.
 *
 * A numeric or date filter asks for one value by default (`input: 'value'`);
 * `input: 'range'` asks for a from and a to.
 */
export type FilterConfig =
  | string
  | { property: string; id?: string; label?: string; kind?: 'categorical' }
  | { property: string; id?: string; label?: string; kind: 'numeric'; input?: RangeInput }
  | {
      property: string
      /**
       * Makes the filter one on periods: `property` holds the start and this
       * one the end. A point without an end is still running.
       */
      endProperty?: string
      /** What the fields ask for: a full date (default) or a year. */
      precision?: 'day' | 'year'
      input?: RangeInput
      id?: string
      label?: string
      kind: 'date'
    }

/** One field for a single value, or two for a from/to range. */
export type RangeInput = 'value' | 'range'

interface FilterBase {
  id: string
  label: string
  property: string
}

export interface CategoricalFilter extends FilterBase {
  kind: 'categorical'
  /** The distinct values found in the data, sorted. */
  options: string[]
}

/**
 * A filter on numbers, or on ISO 8601 dates ("2018", "2018-05", "2018-05-17").
 * Its state is always a range; with `input: 'value'` both ends are the same.
 */
export interface RangeFilter extends FilterBase {
  kind: 'numeric' | 'date'
  input: RangeInput
  /** Date only. */
  precision?: 'day' | 'year'
  endProperty?: string
  /** Numeric only: the lowest and highest value in the data, to show the scale. */
  min?: number
  max?: number
}

export type Filter = CategoricalFilter | RangeFilter

/** Both ends are inclusive; a missing end leaves that side open. Numbers for numeric filters, ISO dates for date filters. */
export interface Range {
  from?: number | string
  to?: number | string
}

/** Per filter id: the selected options of a categorical filter, the range of the others. */
export type FilterState = Record<string, string[] | Range>

function present(value: unknown): boolean {
  return value !== null && value !== undefined && value !== ''
}

export function resolveFilters(features: Feature<Point>[], config: FilterConfig[] = []): Filter[] {
  return config.map((entry) => {
    const given = typeof entry === 'string' ? { property: entry } : entry
    const { property, id = property, label = defaultLabel(property) } = given
    const values = features.map((feature) => feature.properties?.[property]).filter(present)
    if (given.kind === 'numeric') {
      const numbers = values.map(Number).filter(Number.isFinite)
      const bounds = numbers.length ? { min: Math.min(...numbers), max: Math.max(...numbers) } : {}
      return { kind: 'numeric', id, label, property, input: given.input ?? 'value', ...bounds }
    }
    if (given.kind === 'date') {
      const period = given.endProperty === undefined ? {} : { endProperty: given.endProperty }
      const { input = 'value', precision = 'day' } = given
      return { kind: 'date', id, label, property, input, precision, ...period }
    }
    const options = [...new Set(values.map(String))].sort((a, b) => a.localeCompare(b))
    return { kind: 'categorical', id, label, property, options }
  })
}

/** Everything selected and no range set: the state in which no filter restricts anything. */
export function initialState(filters: Filter[]): FilterState {
  return Object.fromEntries(
    filters.map((filter) => [filter.id, filter.kind === 'categorical' ? [...filter.options] : {}]),
  )
}

/** The selected options of a categorical filter; all of them when the state has none. */
export function selectedOptions(filter: CategoricalFilter, state: FilterState): string[] {
  const selected = state[filter.id]
  return Array.isArray(selected) ? selected : filter.options
}

/** The range of a range filter; open on both sides when the state has none. */
export function rangeOf(filter: RangeFilter, state: FilterState): Range {
  const range = state[filter.id]
  return range === undefined || Array.isArray(range) ? {} : range
}

/** A filter restricts when some of its options are deselected, or its range has an end set. */
export function isRestricting(filter: Filter, state: FilterState): boolean {
  if (filter.kind === 'categorical') {
    return selectedOptions(filter, state).length < filter.options.length
  }
  const { from, to } = rangeOf(filter, state)
  return present(from) || present(to)
}

/**
 * Compares two ISO dates at the precision of the coarser one, so "2018" is
 * neither before nor after "2018-05-17": a year stands for the whole year.
 */
function compareDates(a: string, b: string): number {
  const length = Math.min(a.length, b.length)
  const [x, y] = [a.slice(0, length), b.slice(0, length)]
  return x < y ? -1 : x > y ? 1 : 0
}

function inRange(feature: Feature<Point>, filter: RangeFilter, { from, to }: Range): boolean {
  const start = feature.properties?.[filter.property]
  if (!present(start)) return false
  if (filter.kind === 'numeric') {
    const value = Number(start)
    return (!present(from) || value >= Number(from)) && (!present(to) || value <= Number(to))
  }
  // A single date is a period that starts and ends on the same day.
  const end = filter.endProperty === undefined ? start : feature.properties?.[filter.endProperty]
  return (
    (!present(to) || compareDates(String(start), String(to)) <= 0) &&
    (!present(from) || !present(end) || compareDates(String(end), String(from)) >= 0)
  )
}

/**
 * OR within a categorical filter (any selected option), AND across filters.
 * A feature without a value for the property passes a filter only while that
 * filter is not restricting: it cannot be said to be one of the selected
 * options, or to lie in the range. A period matches when it overlaps the range.
 */
export function matches(feature: Feature<Point>, filters: Filter[], state: FilterState): boolean {
  return filters.every((filter) => {
    if (!isRestricting(filter, state)) return true
    if (filter.kind !== 'categorical') return inRange(feature, filter, rangeOf(filter, state))
    const value = feature.properties?.[filter.property]
    return present(value) && selectedOptions(filter, state).includes(String(value))
  })
}
