import L from 'leaflet';
import type { StyleSpecification } from 'maplibre-gl';
import { colors as c } from '../../design/colors';

const HOST = 'https://tiles.openfreemap.org';
const OSM = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';

const cls = (...v: string[]) => ['match', ['get', 'class'], v, true, false] as never;
const w = (...stops: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as never;
const name = ['coalesce', ['get', 'name'], ['get', 'name:latin']] as never;
const src = { source: 'm' } as const, round = { 'line-cap': 'round', 'line-join': 'round' } as const;
const halo = { 'text-color': c['map-text'], 'text-halo-color': c['map-land'], 'text-halo-width': 1.6 };

/** Our own dark drawing of OpenStreetMap: few layers, streets and their names first, violet left to the route. */
const style: StyleSpecification = {
  version: 8, glyphs: `${HOST}/fonts/{fontstack}/{range}.pbf`, sources: { m: { type: 'vector', url: `${HOST}/planet` } },
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': c['map-land'] } },
    { id: 'wood', type: 'fill', ...src, 'source-layer': 'landcover', filter: cls('wood', 'grass'), paint: { 'fill-color': c['map-park'] } },
    { id: 'park', type: 'fill', ...src, 'source-layer': 'landuse', filter: cls('cemetery', 'pitch', 'park', 'track'), paint: { 'fill-color': c['map-park'] } },
    { id: 'water', type: 'fill', ...src, 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': c['map-water'] } },
    { id: 'river', type: 'line', ...src, 'source-layer': 'waterway', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': c['map-water'], 'line-width': w(12, 1, 18, 8) } },
    { id: 'build', type: 'fill', ...src, 'source-layer': 'building', minzoom: 15.5, paint: { 'fill-color': c['map-build'] } },
    { id: 'path', type: 'line', ...src, 'source-layer': 'transportation', minzoom: 15, filter: cls('path'), layout: round, paint: { 'line-color': c['map-road'], 'line-width': w(15, 1, 18, 4) } },
    { id: 'minor', type: 'line', ...src, 'source-layer': 'transportation', minzoom: 12.5, filter: cls('minor', 'service', 'track'), layout: round, paint: { 'line-color': c['map-road'], 'line-width': w(13, 0.7, 14, 1.4, 16, 6, 18, 16), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 12.5, 0.4, 14.5, 1] } },
    { id: 'main', type: 'line', ...src, 'source-layer': 'transportation', filter: cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), layout: round, paint: { 'line-color': c['map-main'], 'line-width': w(9, 0.6, 13, 2, 16, 9, 18, 22) } },
    // Names appear by importance: large streets first, side streets only once the runner is close enough to need them.
    { id: 'street-main', type: 'symbol', ...src, 'source-layer': 'transportation_name', minzoom: 13.5, filter: cls('trunk', 'primary', 'secondary', 'tertiary'), layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 17, 15] }, paint: halo },
    { id: 'street', type: 'symbol', ...src, 'source-layer': 'transportation_name', minzoom: 15.5, filter: cls('minor', 'service', 'path', 'track'), layout: { 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 15.5, 11, 18, 15] }, paint: halo },
    { id: 'city', type: 'symbol', ...src, 'source-layer': 'place', filter: cls('city'), maxzoom: 12, layout: { 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': 14 }, paint: { ...halo, 'text-color': c.dim } },
    { id: 'place', type: 'symbol', ...src, 'source-layer': 'place', filter: cls('town', 'village', 'suburb'), maxzoom: 15, layout: { 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-max-width': 8 }, paint: { ...halo, 'text-color': c.dim } },
  ],
};

/** Draws the dark map, or the plain OpenStreetMap tiles when the phone or the server cannot. */
export function addBasemap(m: L.Map, alive: () => boolean, onTiles: (ok: boolean) => void) {
  let plain = false;
  const credit = (s: string) => m.attributionControl.addAttribution(s);
  const fallback = () => {
    if (plain || !alive()) return;
    plain = true;
    const t = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'osm' }).addTo(m);
    t.on('tileerror', () => onTiles(false)); t.on('tileload', () => onTiles(true));
  };
  credit(OSM);
  if (!document.createElement('canvas').getContext('webgl2')) return fallback();
  (async () => {
    const [{ setWorkerUrl }, { default: worker }, plugin] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?url'), import('@maplibre/maplibre-gl-leaflet')]);
    if (!alive()) return;
    setWorkerUrl(worker);
    const gl = new plugin.MaplibreGL({ style, attributionControl: false, fadeDuration: 0 } as never).addTo(m), g = gl.getMaplibreMap();
    credit('OpenFreeMap © OpenMapTiles');
    let ready = false;
    const drop = () => { if (ready || !alive()) return; m.removeLayer(gl); fallback(); };
    const late = setTimeout(drop, 12000);
    g.on('data', (e) => { if (e.dataType === 'source' && 'tile' in e && e.tile) { ready = true; clearTimeout(late); if (alive()) onTiles(true); } });
    g.on('error', () => { if (!alive()) return; if (ready) onTiles(navigator.onLine); else { clearTimeout(late); drop(); } });
  })().catch(fallback);
}
