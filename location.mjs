// Ground-level routes traced on the initiative's aerial photograph and aligned
// to Berlin ALKIS, Wedding, Flur 92, parcels 349 and 12 (WGS84 lat/lon).
// https://fussweg-brunnenviertel.de/img/karte.jpg
// https://gdi.berlin.de/services/wfs/alkis?service=WFS&version=2.0.0&request=GetFeature&typeNames=alkis:flurstuecke&resourceId=flurstuecke.DEBE01YYK0003uWX
// Stop at the parcel's eastern edge and leave the bend between A and B ambiguous.
const paths = {
  path: [[52.54787, 13.39402], [52.54789, 13.39444], [52.54796, 13.39552]],
  bridge: [[52.54805, 13.39349], [52.54809, 13.39366], [52.54810, 13.39380], [52.54807, 13.39390]]
};

const metresPerDegreeLat = 111270;
const metresPerDegreeLon = 111320 * Math.cos(52.548 * Math.PI / 180);
const corridorRadius = 28;
const mapAllowance = 6;

function distanceToPath(points, latitude, longitude) {
  // A local tangent plane is sufficient for these two paths, under 150 m long.
  let distance = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [lat, lon] = points[i - 1];
    const dx = (points[i][1] - lon) * metresPerDegreeLon;
    const dy = (points[i][0] - lat) * metresPerDegreeLat;
    const x = (longitude - lon) * metresPerDegreeLon;
    const y = (latitude - lat) * metresPerDegreeLat;
    const along = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy)));
    distance = Math.min(distance, Math.hypot(x - along * dx, y - along * dy));
  }
  return distance;
}

export function nearestSpot({ latitude, longitude, accuracy }) {
  if (![latitude, longitude, accuracy].every(Number.isFinite) || accuracy < 0 ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return 'uncertain';
  const a = distanceToPath(paths.path, latitude, longitude);
  const b = distanceToPath(paths.bridge, latitude, longitude);
  const nearest = Math.min(a, b);
  const uncertainty = accuracy + mapAllowance;
  if (nearest - uncertainty > corridorRadius) return 'outside';
  // The result only preselects a spot, and the resident is asked to confirm it.
  // So the fix need not rule the other spot out for every point in its accuracy
  // circle, which phones rarely achieve here, least of all under the bridge.
  // It must be no coarser than the corridor, land inside the corridor, and be
  // closer to one path than to the other by more than its own uncertainty.
  if (accuracy > corridorRadius || nearest > corridorRadius || Math.abs(a - b) <= uncertainty) return 'uncertain';
  return a < b ? 'path' : 'bridge';
}
