# deploy-map

JS library to show deployments on a map.

Give it a GeoJSON FeatureCollection of points and it draws them on a map. It is
not tied to a domain: radars, camera traps, sensor networks and sampling sites
all work the same way.

> A map with coloured markers and a legend, a table view, filters, a details
> panel for the selected point, and links to a point. Not on npm yet. Filters
> on yes/no values, free text and lists come next.

[`@aloftdata/radar-registry`](../radar-registry) is an example of a widget
built on this one: it only adds presets.

- Demo: <https://aloftdata.github.io/deploy-map/>
- Quick start tutorial: <https://aloftdata.github.io/deploy-map/demo/tutorial.html>

## Usage

The [quick start tutorial](https://aloftdata.github.io/deploy-map/demo/tutorial.html)
introduces the options one at a time, with live examples.

With a script tag (Vue and Leaflet are included in the bundle):

```html
<link rel="stylesheet" href="dist/deploy-map.css">
<script src="dist/deploy-map.js"></script>

<div id="map" style="height: 600px"></div>
<script>
  DeployMap.mount('#map', { data: 'points.geojson' })
</script>
```

As an ES module, once the package is published. TypeScript types are
included. Vue 3.5 or later is a peer dependency: npm installs it for you, and
an app that already uses Vue shares its copy with the widget.

```js
import { mount } from '@aloftdata/deploy-map'
import '@aloftdata/deploy-map/dist/deploy-map.css'

mount('#map', { data: 'points.geojson' })
```

`mount()` returns a handle. `handle.update({ ... })` changes `matchBehaviour`,
`table`, `filters`, `style`, `valueLabels` or `panel` on the mounted widget,
keeping the selection, the view and the map position (a new `filters` list
starts with everything selected). The other options are read once, when the
widget mounts. `handle.unmount()` removes it.

An option name the widget does not know, such as `colorBy` for `colourBy`, is
reported with a warning in the browser console.

The `DeployMap` Vue component is exported too and takes the same options as
props. Its `panel` slot (slot prop: `feature`) replaces the panel's content.

With `permalink`, the callbacks are also called when a link changes the
selection, the filters or the view. A fragment that is not the widget's, such
as your page's own `#section` anchors, is left alone until the user changes
something in the widget.

### Options

| Option | Description |
|---|---|
| `data` | URL of a GeoJSON FeatureCollection of points, or the collection itself. |
| `tileLayer` | `{ url, attribution, maxZoom }`. Defaults to the Esri Light Gray Canvas layer. |
| `table.columns` | Columns of the table view: property names, or `{ property, label }` to set the header. Defaults to every property holding a plain value, labelled after its name. |
| `filters` | Filters to offer: property names, or objects `{ property, label, id, kind }`. Without `kind`, a filter lists the distinct values of its property as checkboxes; its options combine with OR. `kind: 'numeric'` asks for a number and `kind: 'date'` for a date; both take `input: 'value'` (default, one field) or `input: 'range'` (a "From" and a "To" field, inclusive, each can be left open). A date filter also takes `precision: 'day'` (default) or `'year'` for what its fields ask, and `endProperty` to work on periods: it then keeps the points whose period from `property` to `endProperty` includes the value or overlaps the range, a missing end meaning still running. Dates in the data are written as `2018`, `2018-05` or `2018-05-17`; a year or month stands for the whole of it. Filters combine with AND. Once a filter is narrowed, points without a value for it do not match. Default: none. |
| `style` | `{ colourBy, palette }`. `colourBy` names the property that decides a marker's colour; `palette` maps values to colours, and values it does not list get one from a built-in colour-blind-safe palette. A legend is shown when `colourBy` is set. Default: one colour for all points, no legend. |
| `matchBehaviour` | `'hide'` (default) or `'dim'`: what the map does with points that do not match. The table always lists matching points only. |
| `bootstrap` | Where the Bootstrap styles come from: `'auto'` (default), `'host'` or `'bundled'`. See [Styling](#styling). |
| `scrollZoom` | When the scroll wheel zooms the map: `'afterClick'` (default) only once the map has been clicked and until the pointer leaves it, so scrolling a page past the map is not interrupted; `'always'`; or `'never'`. |
| `valueLabels` | Text to show instead of the data's values, per property: `{ type: { weather: 'Weather radar' } }`. Used by the filters, legend, table and panel; filter state and callbacks keep the data's values. Default: values are shown as they are. |
| `panel` | The panel of a selected point (click a marker or a table row). `titleProperty` names the property used as title; `sections` is a list of `{ title, properties }`, with properties written like table columns; `content` is a function `(feature) => Element` that replaces the sections with your own element. Default: the title "Details" and every property holding a plain value. |
| `permalink` | `true` keeps the selected point, the view and narrowed filters in the page's URL fragment (`#point=...&view=table&f.type=...`) and restores them from it, so a link opens the widget in the same state. A numeric or date filter is written as `f.<filter id>.from` and `f.<filter id>.to`, also when it asks for a single value. The keys `point`, `view` and `f.<filter id>` are stable: links keep working across versions. Use it for one widget per page. Default `false`: the fragment belongs to your page. |
| `idProperty` | Property that identifies a point in links. Default: the GeoJSON `id`, else a property named `id`, else the point's position in the data, which breaks links when the data is reordered. A point without the named property cannot be linked to. |
| `onSelect` | Called with the GeoJSON feature when the user selects a point, and with `null` when the panel is closed. |
| `onFilterChange` | Called with the state of every filter, by filter id, when the user changes one: the list of selected options for a checkbox filter, `{ from, to }` for a numeric or date filter (numbers or date text; an open end is left out, and a single value sets both ends). |
| `onViewChange` | Called with `'map'` or `'table'` when the user switches view. |

Only `data` is required; everything else has a default.

The widget fills its container, with a minimum height of 400px. Several
widgets can live on one page.

## Styling

The widget's markup uses Bootstrap 5.3 classes. With the default
`bootstrap: 'auto'` it works on any page:

- If the page already has Bootstrap 5.3, the widget uses it and follows the
  page's theme. Nothing is added to the page.
- Otherwise the widget adds its own copy of the Bootstrap parts it needs
  (about 9 kB gzipped) in a `<style>` tag. Every rule is scoped to the widget,
  so the rest of the page is not affected.

To decide yourself, set `bootstrap: 'bundled'` (always add the bundled styles)
or `bootstrap: 'host'` (never add anything). With `'host'` on a page without
Bootstrap, for example because inline styles are not allowed there, link the
same styles as a file:

```html
<link rel="stylesheet" href="dist/deploy-map.bootstrap.css">
```

The widget never uses Bootstrap's JavaScript.

## Development

This package is part of an npm workspace. Install at the repository root, then
run the commands here (or at the root, for every package):

```sh
npm install        # at the repository root
npm run build      # dist/: deploy-map.js (IIFE), deploy-map.esm.js, the two CSS files, types/
npm test
npm run typecheck
npx playwright install   # once, downloads the test browsers
npm run test:e2e         # smoke tests of the built bundle in Chromium, Firefox and WebKit
```

`npm run lint` runs at the repository root only.

To see the demo, build, serve this folder with any static server and
open `demo/index.html` (a page with Bootstrap), `demo/bare.html` (a page
without) or `demo/tutorial.html`.
