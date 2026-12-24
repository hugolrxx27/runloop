/** Which OSM ways a runner may legally and sensibly use, and how pleasant each one is. */
export type Tags = Record<string, string>;
export interface OsmNode { type: 'node'; id: number; lat: number; lon: number; tags?: Tags }
export interface OsmWay { type: 'way'; id: number; nodes: number[]; tags?: Tags }
export type OsmElement = OsmNode | OsmWay;

const FOOT_OK = new Set(['yes', 'designated', 'permissive', 'official']);
const FOOT_NO = new Set(['no', 'private', 'use_sidepath', 'discouraged', 'customers', 'delivery', 'agricultural', 'forestry', 'permit', 'military', 'emergency']);
const ALLOWED = new Set([
  'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential',
  'living_street', 'pedestrian', 'service', 'road', 'track', 'path', 'footway', 'steps', 'cycleway', 'bridleway',
]);
const HARD_HIKING = new Set(['demanding_mountain_hiking', 'alpine_hiking', 'demanding_alpine_hiking', 'difficult_alpine_hiking']);
const PRIVATE_SERVICE = new Set(['driveway', 'parking_aisle', 'drive-through', 'emergency_access', 'emergency_bay']);

export const MAJOR = 1, STEPS = 2, QUIET = 4;

export interface WayProfile { cost: number; flags: number; label: string }

const hasSidewalk = (t: Tags) =>
  [t.sidewalk, t['sidewalk:both'], t['sidewalk:left'], t['sidewalk:right']].some((v) => v && !['no', 'none'].includes(v));

/** null = never route here. cost is a multiplier >= 1 on the real length. */
export function wayProfile(t: Tags): WayProfile | null {
  const hw = t.highway;
  if (!hw || !ALLOWED.has(hw)) return null;
  const footOk = FOOT_OK.has(t.foot);
  if (FOOT_NO.has(t.foot)) return null;
  if (!footOk && FOOT_NO.has(t.access)) return null;
  if (t.motorroad === 'yes' || t.indoor === 'yes' || t.area === 'yes') return null;
  if (t.construction && t.construction !== 'no' && t.construction !== 'minor') return null;
  // Without an explicit pedestrian tag, these are not guaranteed to be open to runners.
  if ((hw === 'cycleway' || hw === 'bridleway') && !footOk) return null;
  if (hw === 'service' && PRIVATE_SERVICE.has(t.service) && !footOk) return null;
  if (HARD_HIKING.has(t.sac_scale) || t.trail_visibility === 'no' || t.trail_visibility === 'horrible') return null;

  const sw = hasSidewalk(t);
  let cost = 1, flags = 0, label = 'Rue';
  switch (hw) {
    case 'primary': case 'primary_link': cost = sw ? 3.5 : 7; flags = MAJOR; label = 'Route principale'; break;
    case 'secondary': case 'secondary_link': cost = sw ? 2.3 : 4; flags = MAJOR; label = 'Route'; break;
    case 'tertiary': case 'tertiary_link': cost = sw ? 1.4 : 1.8; label = 'Route'; break;
    case 'unclassified': case 'road': cost = 1.25; label = 'Petite route'; break;
    case 'residential': cost = 1.1; flags = QUIET; break;
    case 'living_street': flags = QUIET; break;
    case 'service': cost = t.service === 'alley' ? 1.2 : 1.35; flags = QUIET; label = 'Voie de desserte'; break;
    case 'steps': cost = 3; flags = STEPS | QUIET; label = 'Escaliers'; break;
    case 'track': flags = QUIET; label = 'Chemin'; break;
    case 'path': flags = QUIET; label = 'Sentier'; break;
    case 'cycleway': flags = QUIET; label = 'Voie verte'; break;
    default:
      flags = QUIET;
      label = t.footway === 'sidewalk' ? 'Trottoir' : t.footway === 'crossing' ? 'Passage piéton' : 'Chemin piéton';
      if (t.footway === 'sidewalk') cost = 1.1;
  }
  const v = parseInt(t.maxspeed ?? '', 10);
  if (v >= 70 && !sw && !(flags & QUIET)) cost *= 2;
  if (t.tunnel === 'yes' && !(flags & QUIET)) cost *= 2;
  if (t.trail_visibility === 'bad' || t.ford === 'yes') cost *= 2.5;
  if (t.sac_scale === 'mountain_hiking' || t.smoothness === 'horrible' || t.smoothness === 'very_horrible') cost *= 1.6;
  if (t.surface === 'mud' || t.surface === 'sand') cost *= 1.4;
  return { cost, flags, label };
}

export function nodeBlocks(t: Tags | undefined): boolean {
  if (!t) return false;
  if (FOOT_OK.has(t.foot)) return false;
  if (FOOT_NO.has(t.foot)) return true;
  if (!t.barrier) return false;
  return t.access === 'private' || t.access === 'no' || t.locked === 'yes' || t.barrier === 'wall' || t.barrier === 'fence' || t.barrier === 'debris';
}
