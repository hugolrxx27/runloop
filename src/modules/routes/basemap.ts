import L from 'leaflet';
import type { StyleSpecification } from 'maplibre-gl';
import { colors } from '../../design/colors';
import { shade } from '../../design/theme';

const HOST = 'https://tiles.openfreemap.org';
const OSM = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';

const cls = (...v: string[]) => ['match', ['get', 'class'], v, true, false] as never;
const w = (...stops: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as never;
const name = ['coalesce', ['get', 'name'], ['get', 'name:latin']] as never;
const src = { source: 'm' } as const, round = { 'line-cap': 'round', 'line-join': 'round' } as const;
const LABELS = { 'text-field': name, 'text-font': ['Noto Sans Regular'] };

/** Our own drawing of OpenStreetMap, by day or by night: streets first, few names, violet left to the route. `mini`: small pictures, without names. */
export const drawing = (mini = false): StyleSpecification => {
  const c = colors[shade()], halo = { 'text-color': c['map-text'], 'text-halo-color': c['map-halo'], 'text-halo-width': 1.6 }, quiet = { ...halo, 'text-color': c.dim };
  const road = { ...src, type: 'line', 'source-layer': 'transportation', layout: round } as const;
  const MAIN = cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), MINOR = cls('minor', 'service', 'track'), soft = ['interpolate', ['linear'], ['zoom'], 12.5, 0.4, 14.5, 1] as never;
  return {
    version: 8, glyphs: `${HOST}/fonts/{fontstack}/{range}.pbf`, sources: { m: { type: 'vector', url: `${HOST}/planet` } },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c['map-land'] } },
      { id: 'wood', type: 'fill', ...src, 'source-layer': 'landcover', filter: cls('wood', 'grass'), paint: { 'fill-color': c['map-park'] } },
      { id: 'park', type: 'fill', ...src, 'source-layer': 'landuse', filter: cls('cemetery', 'pitch', 'park', 'track'), paint: { 'fill-color': c['map-park'] } },
      { id: 'water', type: 'fill', ...src, 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': c['map-water'] } },
      { id: 'river', type: 'line', ...src, 'source-layer': 'waterway', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': c['map-water'], 'line-width': w(12, 1, 18, 8) } },
      // Each street has a rim, so it reads on a light ground; side streets lie under the main ones.
      { id: 'path', ...road, minzoom: 14.5, filter: cls('path'), paint: { 'line-color': c['map-rim'], 'line-opacity': 0.55, 'line-width': w(15, 0.9, 18, 3), 'line-dasharray': [2, 1.6] } },
      { id: 'minor-rim', ...road, minzoom: 13.5, filter: MINOR, paint: { 'line-color': c['map-edge'], 'line-width': w(13, 1.4, 14, 2.8, 16, 8, 18, 19), 'line-opacity': soft } },
      { id: 'main-rim', ...road, filter: MAIN, paint: { 'line-color': c['map-rim'], 'line-width': w(9, 1.2, 13, 3.4, 16, 11.5, 18, 26) } },
      { id: 'minor', ...road, minzoom: 12.5, filter: MINOR, paint: { 'line-color': c['map-road'], 'line-width': w(13, 0.7, 14, 1.4, 16, 6, 18, 16), 'line-opacity': soft } },
      { id: 'main', ...road, filter: MAIN, paint: { 'line-color': c['map-main'], 'line-width': w(9, 0.6, 13, 2, 16, 9, 18, 22) } },
      // A slim shadow lifts the buildings off the ground.
      { id: 'build-shade', type: 'fill', ...src, 'source-layer': 'building', minzoom: 15, paint: { 'fill-color': c['map-shade'], 'fill-translate': [1.5, 2] } },
      { id: 'build', type: 'fill', ...src, 'source-layer': 'building', minzoom: 14.5, paint: { 'fill-color': c['map-build'], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.2, 1] } },
      ...(mini ? [] : [
        // Names appear by importance: large streets first, side streets only once the runner is close enough to need them.
        { id: 'street-main', type: 'symbol', ...src, 'source-layer': 'transportation_name', minzoom: 13.5, filter: cls('trunk', 'primary', 'secondary', 'tertiary'), layout: { ...LABELS, 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 17, 15] }, paint: halo },
        { id: 'street', type: 'symbol', ...src, 'source-layer': 'transportation_name', minzoom: 15.5, filter: cls('minor', 'service', 'path', 'track'), layout: { ...LABELS, 'symbol-placement': 'line', 'symbol-spacing': 420, 'text-size': ['interpolate', ['linear'], ['zoom'], 15.5, 11, 18, 15] }, paint: halo },
        { id: 'city', type: 'symbol', ...src, 'source-layer': 'place', filter: cls('city'), maxzoom: 12, layout: { ...LABELS, 'text-size': 14 }, paint: quiet },
        { id: 'place', type: 'symbol', ...src, 'source-layer': 'place', filter: cls('town', 'village', 'suburb'), maxzoom: 15, layout: { ...LABELS, 'text-size': 13, 'text-max-width': 8 }, paint: quiet },
      ] as StyleSpecification['layers']),
    ],
  };
};

/** The map library, loaded only when a map is shown. */
export const library = async () => {
  const [gl, { default: worker }] = await Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?url')]);
  gl.setWorkerUrl(worker);
  return gl;
};

/** Draws our map, or the plain OpenStreetMap tiles when the phone or the server cannot. */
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
    const [, plugin] = await Promise.all([library(), import('@maplibre/maplibre-gl-leaflet')]);
    if (!alive()) return;
    const gl = new plugin.MaplibreGL({ style: drawing(), attributionControl: false, fadeDuration: 0 } as never).addTo(m), g = gl.getMaplibreMap();
    credit('OpenFreeMap © OpenMapTiles');
    const repaint = () => { if (alive()) g.setStyle(drawing()); };
    addEventListener('runloop:theme', repaint); m.on('unload', () => removeEventListener('runloop:theme', repaint));
    let ready = false;
    const drop = () => { if (ready || !alive()) return; m.removeLayer(gl); fallback(); };
    const late = setTimeout(drop, 12000);
    g.on('data', (e) => { if (e.dataType === 'source' && 'tile' in e && e.tile) { ready = true; clearTimeout(late); if (alive()) onTiles(true); } });
    g.on('error', () => { if (!alive()) return; if (ready) onTiles(navigator.onLine); else { clearTimeout(late); drop(); } });
  })().catch(fallback);
}
