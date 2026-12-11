import { describe, expect, it } from 'vitest'
import type { Feature, Point } from 'geojson'
import { initialState, matches, resolveFilters, type Range } from './filters'

/** A point feature with the given properties; the position is irrelevant here. */
function feature(properties: Record<string, unknown>): Feature<Point> {
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties }
}

const weatherBE = feature({ type: 'weather', country: 'Belgium' })
const weatherNL = feature({ type: 'weather', country: 'Netherlands' })
const birdscanNL = feature({ type: 'birdscan', country: 'Netherlands' })
const unknownNL = feature({ type: null, country: 'Netherlands' })
const all = [weatherBE, weatherNL, birdscanNL, unknownNL]

describe('resolveFilters', () => {
  /**
   * A filter must be usable from just a property name: the options come from
   * the data (distinct, sorted, missing values left out so there is no "null"
   * checkbox) and id and label are derived. This is the "simple deploy" path.
   */
  it('derives id, label and options from a bare property name', () => {
    expect(resolveFilters(all, ['type'])).toEqual([
      { kind: 'categorical', id: 'type', label: 'Type', property: 'type', options: ['birdscan', 'weather'] },
    ])
  })

  /**
   * Explicit id and label override the derived ones, so two filters can target
   * the same property or carry a nicer name ("Radar type") without renaming data.
   */
  it('keeps an explicit id and label', () => {
    const [filter] = resolveFilters(all, [{ property: 'type', id: 'kind', label: 'Radar type' }])
    expect(filter).toMatchObject({ id: 'kind', label: 'Radar type', property: 'type' })
  })
})

describe('matches', () => {
  const filters = resolveFilters(all, ['type', 'country'])
  const select = (state: Record<string, string[]>) =>
    all.filter((f) => matches(f, filters, { ...initialState(filters), ...state }))

  /**
   * The starting state (everything ticked) must show every feature, including
   * the ones with no value for a filtered property. Otherwise adding a filter
   * to the config would silently drop incomplete records from the map.
   */
  it('matches everything while all options are selected', () => {
    expect(select({})).toEqual(all)
  })

  /**
   * Within one filter the selected options are alternatives (OR): ticking both
   * radar types shows both. Once the filter restricts, a feature with no value
   * is excluded, since it is not known to be one of the selected options.
   */
  it('combines options of one filter with OR and drops unknown values when restricting', () => {
    expect(select({ type: ['weather'] })).toEqual([weatherBE, weatherNL])
    expect(select({ country: ['Netherlands'] })).toEqual([weatherNL, birdscanNL, unknownNL])
  })

  /**
   * Different filters narrow each other (AND): "weather" plus "Netherlands"
   * must not return Belgian weather radars or Dutch BirdScans.
   */
  it('combines filters with AND', () => {
    expect(select({ type: ['weather'], country: ['Netherlands'] })).toEqual([weatherNL])
  })

  /**
   * Unticking every option of a filter means "none of these", so nothing
   * matches. It must not be read as "no restriction".
   */
  it('matches nothing when a filter has no option selected', () => {
    expect(select({ type: [] })).toEqual([])
  })
})

describe('numeric filters', () => {
  const low = feature({ elevation: 5 })
  const high = feature({ elevation: 1200.5 })
  const unknown = feature({ elevation: null })
  const points = [low, high, unknown]
  const filters = resolveFilters(points, [{ property: 'elevation', kind: 'numeric' }])
  const select = (range: Range) => points.filter((f) => matches(f, filters, { elevation: range }))

  /**
   * The filter bar shows the lowest and highest value as a hint of the scale,
   * so they must come from the data, ignoring records without a value.
   */
  it('finds the lowest and highest value in the data', () => {
    expect(filters[0]).toMatchObject({ kind: 'numeric', min: 5, max: 1200.5 })
  })

  /**
   * A range filter asks for one value unless told otherwise, and a date
   * filter for a full date: the defaults a host gets by writing only `kind`.
   */
  it('defaults to a single value, and to day precision for dates', () => {
    expect(filters[0]).toMatchObject({ input: 'value' })
    const [date, years] = resolveFilters(points, [
      { property: 'start', kind: 'date' },
      { property: 'start', kind: 'date', input: 'range', precision: 'year' },
    ])
    expect(date).toMatchObject({ input: 'value', precision: 'day' })
    expect(years).toMatchObject({ input: 'range', precision: 'year' })
  })

  /**
   * Like a categorical filter, a range filter that is not set must not drop
   * records without a value: adding the filter to a config hides nothing.
   */
  it('matches everything, also unknown values, while no end is set', () => {
    expect(points.filter((f) => matches(f, filters, initialState(filters)))).toEqual(points)
  })

  /**
   * Each end works on its own and is inclusive ("from 5" keeps 5). Once the
   * filter restricts, a record without a value is dropped: it is not known to
   * lie in the range.
   */
  it('applies each end inclusively and drops unknown values when restricting', () => {
    expect(select({ from: 5 })).toEqual([low, high])
    expect(select({ from: 6 })).toEqual([high])
    expect(select({ to: 1200.5 })).toEqual([low, high])
    expect(select({ from: 6, to: 1000 })).toEqual([])
  })

  /**
   * 0 is a real bound, not "no bound": "up to 0" must not be read as an open
   * range, which a careless truthiness check would do.
   */
  it('treats 0 as a bound', () => {
    expect(select({ to: 0 })).toEqual([])
  })
})

describe('date filters', () => {
  const ended = feature({ start: '2010', end: '2018' })
  const running = feature({ start: '2018-06-15', end: null })
  const future = feature({ start: '2021-03', end: null })
  const unknown = feature({ start: null, end: null })
  const points = [ended, running, future, unknown]
  const period = resolveFilters(points, [{ property: 'start', endProperty: 'end', kind: 'date', id: 'active' }])
  const active = (range: Range) => points.filter((f) => matches(f, period, { active: range }))

  /**
   * The registry question "which radars were active in this period": a point
   * matches when its start-to-end period overlaps the range, touching ends
   * included. A point without an end is still running, one without a start
   * cannot be placed and is dropped.
   */
  it('matches periods that overlap the range, with a missing end meaning still running', () => {
    expect(active({ from: '2019-01-01', to: '2020-12-31' })).toEqual([running])
    expect(active({ from: '2005-01-01', to: '2010-01-01' })).toEqual([ended])
    expect(active({ from: '2021-04-01' })).toEqual([running, future])
    expect(active({ to: '2009-12-31' })).toEqual([])
  })

  /**
   * The registry mostly holds years only. A year stands for the whole year:
   * a deployment that ended in "2018" was still active on 2018-11-01, and one
   * that started in "2021-03" may have been active on 2021-03-02.
   */
  it('reads a partial date as the whole year or month', () => {
    expect(active({ from: '2018-11-01', to: '2018-11-30' })).toEqual([ended, running])
    expect(active({ from: '2019-01-01', to: '2021-03-02' })).toEqual([running, future])
  })

  /**
   * What a single-value year field produces: both ends set to one year. It
   * must mean "active at some point in that year", including a deployment
   * that ended, or one that started on a day, in that year.
   */
  it('answers "active in this year" when both ends are the same year', () => {
    expect(active({ from: '2018', to: '2018' })).toEqual([ended, running])
    expect(active({ from: '2020', to: '2020' })).toEqual([running])
  })

  /**
   * Without `endProperty` the filter is on one date: it must lie in the
   * range, and a later start does not match just because "it is still running".
   */
  it('filters on a single date when there is no end property', () => {
    const single = resolveFilters(points, [{ property: 'start', kind: 'date' }])
    const started = (range: Range) => points.filter((f) => matches(f, single, { start: range }))
    expect(started({ from: '2018-01-01', to: '2018-12-31' })).toEqual([running])
    expect(started({ from: '2019-01-01' })).toEqual([future])
  })
})
