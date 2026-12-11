import { describe, expect, it } from 'vitest'
import type { Feature, Point } from 'geojson'
import type { Filter } from './filters'
import { decodeLink, encodeLink, featureId, isLink } from './permalink'

const FILTERS: Filter[] = [
  { kind: 'categorical', id: 'type', label: 'Type', property: 'type', options: ['birdscan', 'weather'] },
  { kind: 'categorical', id: 'country', label: 'Country', property: 'country', options: ['Belgium', 'C\u00f4te d\'Ivoire'] },
]
const ALL = { type: ['birdscan', 'weather'], country: ['Belgium', 'C\u00f4te d\'Ivoire'] }

/** A point feature with the given properties and optional GeoJSON id. */
function feature(properties: Record<string, unknown>, id?: string | number): Feature<Point> {
  return { type: 'Feature', id, geometry: { type: 'Point', coordinates: [0, 0] }, properties }
}

describe('featureId', () => {
  /**
   * Links must work without configuration, so the id is found in the usual
   * places in order of how deliberate they are: the configured property, the
   * GeoJSON id, a property called "id", and only then the position.
   */
  it('prefers the configured property, then the GeoJSON id, then "id", then the position', () => {
    expect(featureId(feature({ code: 'nldhl', id: 'p' }, 'g'), 4, 'code')).toBe('nldhl')
    expect(featureId(feature({ code: 'nldhl', id: 'p' }, 'g'), 4)).toBe('g')
    expect(featureId(feature({ code: 'nldhl', id: 'p' }), 4)).toBe('p')
    expect(featureId(feature({ code: 'nldhl' }), 4)).toBe('4')
  })

  /**
   * A numeric id of 0 is a valid id; it must not be mistaken for "no id" and
   * silently replaced by the position.
   */
  it('accepts 0 as an id', () => {
    expect(featureId(feature({}, 0), 7)).toBe('0')
  })

  /**
   * With an explicit id property, a point that lacks it must get no id at all.
   * Falling back to its position ("3") could collide with another point whose
   * real id is 3, and a link would then open the wrong point.
   */
  it('gives no id to a point without the configured property', () => {
    expect(featureId(feature({ id: 'p' }, 'g'), 3, 'code')).toBeUndefined()
    expect(featureId(feature({ code: null }), 3, 'code')).toBeUndefined()
  })
})

describe('isLink', () => {
  /**
   * The fragment belongs to the host page. Its own anchors ("#contact") and an
   * empty fragment say nothing about the widget: treating them as "default
   * state" made any anchor link on the page close the panel and clear the
   * filters. Only fragments carrying one of the widget's keys count.
   */
  it('recognises only fragments that carry the widget keys', () => {
    expect(isLink('#contact', FILTERS)).toBe(false)
    expect(isLink('', FILTERS)).toBe(false)
    expect(isLink('#f.unknown=x', FILTERS)).toBe(false)
    expect(isLink('#point=nldhl-1', FILTERS)).toBe(true)
    expect(isLink('#view=table', FILTERS)).toBe(true)
    expect(isLink('#f.type=weather', FILTERS)).toBe(true)
  })
})

describe('encodeLink / decodeLink', () => {
  /**
   * A widget nobody touched must not put anything in the page's address:
   * the untouched state encodes to nothing, and an empty or foreign fragment
   * (the host page's own "#section" anchor) decodes back to that state.
   */
  it('keeps the untouched state out of the URL', () => {
    const untouched = { view: 'map' as const, filters: ALL }
    expect(encodeLink(untouched, FILTERS)).toBe('')
    expect(decodeLink('', FILTERS)).toEqual({ point: undefined, ...untouched })
    expect(decodeLink('#section', FILTERS)).toEqual({ point: undefined, ...untouched })
  })

  /**
   * The point of a permalink: whatever the user set up comes back exactly,
   * including values with spaces, accents and quotes, and the distinction
   * between "everything selected" (not written) and "nothing selected".
   */
  it('round-trips selection, view and filters', () => {
    const state = {
      point: 'nldhl-1',
      view: 'table' as const,
      filters: { type: [], country: ['C\u00f4te d\'Ivoire'] },
    }
    const fragment = encodeLink(state, FILTERS)
    expect(fragment).toContain('point=nldhl-1')
    expect(decodeLink(`#${fragment}`, FILTERS)).toEqual(state)
  })

  /**
   * Links outlive the data they were made for. A filter option that no longer
   * exists, or a mistyped view, must be dropped instead of producing a state
   * the widget cannot show.
   */
  it('ignores options and views that do not exist', () => {
    expect(decodeLink('#view=globe&f.type=weather&f.type=airport', FILTERS)).toEqual({
      point: undefined,
      view: 'map',
      filters: { type: ['weather'], country: ALL.country },
    })
  })

  /**
   * An old link may name only filter options that were since renamed. Narrowing
   * to "none of them" would open the widget with every point hidden and no hint
   * why; such a filter is left open instead. An explicit empty selection
   * (`f.type=`) still means "nothing selected".
   */
  it('does not narrow a filter whose listed options have all disappeared', () => {
    expect(decodeLink('#f.type=renamed', FILTERS).filters.type).toEqual(ALL.type)
    expect(decodeLink('#f.type=', FILTERS).filters.type).toEqual([])
  })

  const RANGES: Filter[] = [
    { kind: 'numeric', input: 'range', id: 'elevation', label: 'Elevation', property: 'elevation' },
    { kind: 'date', input: 'range', id: 'active', label: 'Active', property: 'start', endProperty: 'end' },
  ]

  /**
   * A range comes back as it was set: numbers as numbers (0 included), dates
   * as text, and an end that was left open stays open instead of becoming an
   * empty bound. Unset ranges write nothing to the address.
   */
  it('round-trips ranges and keeps unset ones out of the URL', () => {
    const filters = { elevation: { from: 0 }, active: { from: '2019-01-01', to: '2020-12-31' } }
    const fragment = encodeLink({ view: 'map', filters }, RANGES)
    expect(fragment).toBe('f.elevation.from=0&f.active.from=2019-01-01&f.active.to=2020-12-31')
    expect(isLink(`#${fragment}`, RANGES)).toBe(true)
    expect(decodeLink(`#${fragment}`, RANGES).filters).toEqual(filters)
    expect(encodeLink({ view: 'map', filters: { elevation: {}, active: {} } }, RANGES)).toBe('')
  })

  /**
   * Links are typed by hand and edited. A bound that is not a number or not
   * an ISO date is dropped, leaving that side open, instead of hiding every
   * point behind a comparison with NaN or with arbitrary text.
   */
  it('drops range ends that are not a number or an ISO date', () => {
    const link = decodeLink('#f.elevation.from=high&f.elevation.to=&f.active.from=last-year&f.active.to=2020', RANGES)
    expect(link.filters).toEqual({ elevation: {}, active: { to: '2020' } })
  })

  /**
   * A single-value filter has one field, so its state must have equal ends.
   * A link edited by hand, or made when the filter was still a range, may
   * carry two different ends or only one: the widget keeps one value for
   * both instead of filtering on a range its field cannot show.
   */
  it('reads a single-value filter from whichever end the link has', () => {
    const single: Filter[] = [
      { kind: 'date', input: 'value', precision: 'year', id: 'active', label: 'Active in', property: 'start' },
    ]
    const filters = (fragment: string) => decodeLink(fragment, single).filters
    expect(filters('#f.active.from=2019&f.active.to=2021')).toEqual({ active: { from: '2019', to: '2019' } })
    expect(filters('#f.active.to=2021')).toEqual({ active: { from: '2021', to: '2021' } })
    expect(filters('#view=table')).toEqual({ active: {} })
  })
})
