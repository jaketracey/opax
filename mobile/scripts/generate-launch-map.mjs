// Regenerate from checked-in files only: `node scripts/generate-launch-map.mjs`
// from mobile/, after `swift scripts/render-splash.swift`. Never fetches.
//
// The launch exit flies into the mark's land (src/launch/LaunchHandoff.tsx).
// This writes what it draws on the way in:
//
// 1. src/launch/map.generated.ts: the land as triangles, the state and
//    territory borders on the mark's square, and the plain longitude and
//    latitude grid that puts a place on that square. The borders are the
//    shared edges of the bundled Australia drawing
//    (src/features/today/australia-outline.json, ABS ASGS 2021, CC BY 4.0).
//    The mark's land is a simplified copy of that drawing's coast, so the
//    drawing is fitted to it by the mainland's bounding box.
//
//    Triangles and plain line strips, not paths: the exit draws the land a
//    dozen times a frame, and large anti-aliased paths and path clips are
//    rasterised on the CPU each time (build 94 stalled for 350 ms on them).
//    So the land is cut into triangles here, and the borders are cut to the
//    coast here, and nothing is clipped while it draws.
// 2. src/launch/seat-outlines.generated.json: every current House of
//    Representatives division's outline from the dated electorate release in
//    portal/public, heavily simplified, for drawing the reader's saved seat
//    at the end of the zoom. The seat is read on the device and never leaves
//    it (control hub privacy rule, 10 Oct), so the outlines are bundled.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicRoot = resolve(mobile, '../portal/public');
const mapOutput = resolve(mobile, 'src/launch/map.generated.ts');
const seatOutput = resolve(mobile, 'src/launch/seat-outlines.generated.json');
const text = (path) => readFileSync(resolve(mobile, path), 'utf8');
const fail = (message) => {
  throw new Error(`generate-launch-map: ${message}`);
};
const n = (value, places = 3) => Number(value.toFixed(places));

// MARK: The drawing, fitted to the mark's land

/** The rings of an absolute M/L/Z path. */
function rings(d) {
  const out = [];
  for (const part of d.split(/(?=M)/)) {
    const nums = part.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    const ring = [];
    for (let i = 0; i + 1 < nums.length; i += 2)
      ring.push([nums[i], nums[i + 1]]);
    if (ring.length >= 3) out.push(ring);
  }
  return out;
}
const area = (ring) =>
  Math.abs(
    ring.reduce((sum, [x, y], i) => {
      const [x1, y1] = ring[(i + 1) % ring.length];
      return sum + x * y1 - x1 * y;
    }, 0),
  ) / 2;
const largest = (list) => list.reduce((a, b) => (area(b) > area(a) ? b : a));
function bounds(points) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

const geometry = text('src/launch/geometry.generated.ts');
const landD = geometry.match(/land:\s*'([^']+)'/)?.[1];
if (!landD) fail('geometry.generated.ts has no art.land path');
// The land's curves are none: every command is M, L or Z.
if (/[CQ]/.test(landD)) fail('the land path is no longer straight lines');
const landRings = rings(landD);
const markLand = largest(landRings);

const drawing = JSON.parse(text('src/features/today/australia-outline.json'));
if (drawing.source?.licence !== 'CC BY 4.0')
  fail('the Australia drawing or its licence changed: review it.');
const states = drawing.states.map((state) => ({
  code: state.code,
  name: state.name,
  ring: largest(rings(state.d)),
}));
// Tasmania (6) is off the mainland; the ACT (8) is inside New South Wales.
const mainland = states.filter((state) => !['6', '8'].includes(state.code));
if (mainland.length !== 6) fail('expected six mainland states and territories');
const from = bounds(mainland.flatMap((state) => state.ring));
const to = bounds(markLand);
const fit = {
  sx: (to.maxX - to.minX) / (from.maxX - from.minX),
  sy: (to.maxY - to.minY) / (from.maxY - from.minY),
};
fit.tx = to.minX - fit.sx * from.minX;
fit.ty = to.minY - fit.sy * from.minY;
const onSquare = ([x, y]) => [fit.sx * x + fit.tx, fit.sy * y + fit.ty];

function segmentDistance([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  const t =
    length === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
const ringDistance = (point, ring) =>
  Math.min(
    ...ring.map((a, i) =>
      segmentDistance(point, a, ring[(i + 1) % ring.length]),
    ),
  );
// How well the mark's land follows the drawing's coast, in points on the
// mark's square: every vertex of the land, measured to the fitted drawing.
const coast = mainland.map((state) => state.ring.map(onSquare));
const misses = markLand.map((point) =>
  Math.min(...coast.map((ring) => ringDistance(point, ring))),
);
const worst = Math.max(...misses);
// The land is a simplified copy, so some drift is its design: past 3% of
// its width it is no longer the same coast.
if (worst > 0.03 * (to.maxX - to.minX))
  fail(`the mark's land is ${worst.toFixed(2)}pt off the drawing: refit it`);

// MARK: Borders: the edges two states share

// The drawing simplifies each state on its own, so a shared river border is
// two slightly different lines. An edge of one state is a border when both
// its ends and its middle lie within `near` units of the neighbour.
const near = 1;
const borders = [];
const lineDistance = (point, line) =>
  Math.min(
    ...line.slice(0, -1).map((a, i) => segmentDistance(point, a, line[i + 1])),
  );
/** The runs of `a`'s edges that lie along `b`, skipping any `skip` accepts. */
function sharedRuns(a, b, skip = () => false) {
  const size = a.ring.length;
  const shared = a.ring.map((p, i) => {
    const q = a.ring[(i + 1) % size];
    const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    return (
      [p, q, mid].every((point) => ringDistance(point, b.ring) <= near) &&
      !skip(mid)
    );
  });
  // Start after an edge that is not shared, so a run never wraps the seam.
  const start = shared.indexOf(false);
  if (start < 0) return [];
  const runs = [];
  let run = [];
  const flush = () => {
    if (run.length >= 2) runs.push(run);
    run = [];
  };
  for (let k = 1; k <= size; k++) {
    const i = (start + k) % size;
    if (!shared[i]) {
      flush();
      continue;
    }
    if (!run.length) run.push(a.ring[i]);
    run.push(a.ring[(i + 1) % size]);
  }
  flush();
  return runs;
}
const pairs = states
  .filter((state) => state.code !== '8')
  .flatMap((a, i, list) => list.slice(i + 1).map((b) => [a, b]));
for (const [a, b] of pairs) borders.push(...sharedRuns(a, b));
// A long straight border is one edge of the state on one side and several
// states on the other (129°E is one edge of Western Australia), so it is
// only found from the other side: take those, less what is already drawn.
const drawn = borders.slice();
for (const [a, b] of pairs)
  borders.push(
    ...sharedRuns(b, a, (mid) =>
      drawn.some((line) => lineDistance(mid, line) <= near),
    ),
  );
// A border that reaches the drawing's coast can stop just short of the mark's
// simpler coast. Carry those ends on a little; the land clips what overshoots.
// An end that meets another border is a corner and stays where it is.
const reach = 15;
const open = borders.slice();
const carried = open.map((line, index) => {
  const others = open.filter((_, i) => i !== index);
  const beyond = (points) => {
    const tip = points[points.length - 1];
    if (others.some((other) => lineDistance(tip, other) <= 1.5 * near))
      return [];
    // Aim from a point a few units back, so a river's last wiggle does not
    // decide the direction.
    let back = points[points.length - 2];
    for (let i = points.length - 2; i >= 0; i--) {
      back = points[i];
      if (Math.hypot(tip[0] - back[0], tip[1] - back[1]) >= 3) break;
    }
    const length = Math.hypot(tip[0] - back[0], tip[1] - back[1]) || 1;
    return [
      [
        tip[0] + ((tip[0] - back[0]) / length) * reach,
        tip[1] + ((tip[1] - back[1]) / length) * reach,
      ],
    ];
  };
  return [...beyond(line.slice().reverse()), ...line, ...beyond(line)];
});
borders.splice(0, borders.length, ...carried);
// The ACT is drawn whole: its outline is its border.
const act = states.find((state) => state.code === '8');
if (!act) fail('the drawing has no ACT');
const closed = (ring) => [...ring, ring[0]];
borders.push(closed(act.ring));
if (borders.length < 10) fail(`only ${borders.length} borders found`);
// Cut the borders to the mark's coast, so nothing has to clip them as they
// draw: a piece of a border is kept where its middle is on the land.
const inRing = ([x, y], ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
      inside = !inside;
  }
  return inside;
};
const onLand = (point) => landRings.some((ring) => inRing(point, ring));
const landEdges = landRings.flatMap((ring) =>
  ring.map((a, i) => [a, ring[(i + 1) % ring.length]]),
);
/** Where segment a-b crosses c-d, as the fraction along a-b, or null. */
function crossing(a, b, c, d) {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const denominator = rx * sy - ry * sx;
  if (denominator === 0) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / denominator;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / denominator;
  return t > 0 && t < 1 && u >= 0 && u <= 1 ? t : null;
}
const strips = [];
for (const line of borders.map((border) => border.map(onSquare))) {
  let strip = [];
  const flush = () => {
    if (strip.length >= 2) strips.push(strip);
    strip = [];
  };
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    const cuts = [
      0,
      ...landEdges
        .map(([c, d]) => crossing(a, b, c, d))
        .filter((t) => t !== null)
        .sort((x, y) => x - y),
      1,
    ];
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let k = 0; k + 1 < cuts.length; k++) {
      if (cuts[k + 1] - cuts[k] < 1e-9) continue;
      if (!onLand(at((cuts[k] + cuts[k + 1]) / 2))) {
        flush();
        continue;
      }
      if (!strip.length) strip.push(at(cuts[k]));
      strip.push(at(cuts[k + 1]));
    }
  }
  flush();
}
if (strips.length < 10) fail(`only ${strips.length} border strips on the land`);

// MARK: The land as triangles

/** Ear clipping: the indices of a simple ring's triangles. */
function triangulate(ring, offset) {
  const cross = (a, b, c) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const signed = ring.reduce((sum, [x, y], i) => {
    const [x1, y1] = ring[(i + 1) % ring.length];
    return sum + x * y1 - x1 * y;
  }, 0);
  const left = ring.map((_, i) => i);
  if (signed < 0) left.reverse();
  const within = (p, a, b, c) =>
    cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  const triangles = [];
  while (left.length > 3) {
    let ear = -1;
    for (let i = 0; i < left.length && ear < 0; i++) {
      const ia = left[(i + left.length - 1) % left.length];
      const ib = left[i];
      const ic = left[(i + 1) % left.length];
      if (cross(ring[ia], ring[ib], ring[ic]) <= 0) continue;
      if (
        left.some(
          (j) =>
            j !== ia &&
            j !== ib &&
            j !== ic &&
            within(ring[j], ring[ia], ring[ib], ring[ic]),
        )
      )
        continue;
      triangles.push(ia, ib, ic);
      ear = i;
    }
    if (ear < 0) fail('the land cannot be cut into triangles');
    left.splice(ear, 1);
  }
  triangles.push(...left);
  return triangles.map((index) => index + offset);
}
const landPoints = landRings.flat();
const landTriangles = [];
let ringStart = 0;
for (const ring of landRings) {
  landTriangles.push(...triangulate(ring, ringStart));
  ringStart += ring.length;
}
// The triangles are the land: no more of it and no less.
const triangleArea = (i) =>
  area([0, 1, 2].map((k) => landPoints[landTriangles[i + k]]));
let cut = 0;
for (let i = 0; i < landTriangles.length; i += 3) cut += triangleArea(i);
const whole = landRings.reduce((sum, ring) => sum + area(ring), 0);
if (Math.abs(cut - whole) > 1e-6 * whole)
  fail(`the triangles cover ${cut}, the land ${whole}`);

// MARK: Longitude and latitude to the square

// The drawing is a plain longitude and latitude grid (electorate-map/locator.ts).
const locator = text('src/features/electorate-map/locator.ts');
const constant = (name) => {
  const value = locator.match(new RegExp(`const ${name} = (-?[0-9.]+);`))?.[1];
  if (value === undefined) fail(`locator.ts no longer defines ${name}`);
  return Number(value);
};
const project = {
  ax: fit.sx * constant('LON_SCALE'),
  bx: fit.sx * constant('LON_OFFSET') + fit.tx,
  ay: -fit.sy * constant('LAT_SCALE'),
  by: fit.sy * constant('LAT_OFFSET') + fit.ty,
};

writeFileSync(
  mapOutput,
  `// The launch exit's map. Generated by scripts/generate-launch-map.mjs from
// the mark's land (geometry.generated.ts) and the bundled Australia drawing
// (features/today/australia-outline.json, ${drawing.source.label},
// ${drawing.source.licence}); never edit by hand.
//
// Coordinates are points on the mark's square, y down, as
// geometry.generated.ts \`art\`. The mark's land follows the fitted drawing
// to within ${worst.toFixed(2)}pt.

export const launchMap = {
  /**
   * A place on the square, from degrees: x = ax * longitude + bx and
   * y = ay * latitude + by.
   */
  project: { ax: ${n(project.ax, 6)}, bx: ${n(project.bx, 4)}, ay: ${n(project.ay, 6)}, by: ${n(project.by, 4)} },
  /**
   * The land as triangles: \`points\` are x then y for each vertex of the
   * mark's land (geometry.generated.ts \`art.land\`), \`triangles\` three
   * indices into them for each triangle.
   */
  land: {
    points: [${landPoints.map(([x, y]) => `${n(x)}, ${n(y)}`).join(', ')}],
    triangles: [${landTriangles.join(', ')}],
  },
  /**
   * State and territory borders, cut to the land's coast: each is one line
   * strip, x then y for each point.
   */
  borders: [
${strips.map((strip) => `    [${strip.map(([x, y]) => `${n(x)}, ${n(y)}`).join(', ')}],`).join('\n')}
  ],
} as const;
`,
);

// MARK: Seat outlines

const hashes = {};
const read = (path) => {
  const bytes = readFileSync(resolve(publicRoot, path.replace(/^\//, '')));
  hashes[path] = createHash('sha256').update(bytes).digest('hex');
  return JSON.parse(bytes);
};
const precision = 1e4;
const manifest = read('/electorates/manifest.json');
const index = read(manifest.index_url);
if (index.meta.release_id !== manifest.release_id)
  fail('the seat index does not match its manifest.');

/** Douglas-Peucker on a closed ring, in degrees with longitude narrowed. */
function simplify(ring, tolerance) {
  const open = ring.slice(0, -1);
  if (open.length < 8) return ring;
  // Split at the two points furthest apart, so neither half is degenerate.
  let far = 0;
  for (let i = 1; i < open.length; i++)
    if (
      Math.hypot(open[i][0] - open[0][0], open[i][1] - open[0][1]) >
      Math.hypot(open[far][0] - open[0][0], open[far][1] - open[0][1])
    )
      far = i;
  const half = (points) => {
    const keep = new Array(points.length).fill(false);
    keep[0] = keep[points.length - 1] = true;
    const stack = [[0, points.length - 1]];
    while (stack.length) {
      const [lo, hi] = stack.pop();
      let worstAt = -1;
      let worstBy = tolerance;
      for (let i = lo + 1; i < hi; i++) {
        const by = segmentDistance(points[i], points[lo], points[hi]);
        if (by > worstBy) {
          worstBy = by;
          worstAt = i;
        }
      }
      if (worstAt < 0) continue;
      keep[worstAt] = true;
      stack.push([lo, worstAt], [worstAt, hi]);
    }
    return points.filter((_, i) => keep[i]);
  };
  const first = half(open.slice(0, far + 1));
  const second = half([...open.slice(far), open[0]]);
  return [...first, ...second.slice(1)];
}
const encode = (positions) => {
  const flat = [];
  let x0 = 0;
  let y0 = 0;
  for (const [x, y] of positions) {
    const x1 = Math.round(x * precision);
    const y1 = Math.round(y * precision);
    flat.push(x1 - x0, y1 - y0);
    x0 = x1;
    y0 = y1;
  }
  return flat;
};

const seats = {};
const vintages = new Set();
let sourceIds = null;
let points = 0;
for (const seat of index.electorates) {
  if (seat.status !== 'current' || seat.chamber !== 'representatives') continue;
  const detail = read(seat.detail_url);
  if (detail.electorate_id !== seat.electorate_id)
    fail(`mismatched outline: ${seat.electorate_id}`);
  // The ABS statistical approximation, as the state finder bundles: its
  // licence is plain CC BY 4.0 and a drawing this coarse needs no more.
  const boundary = (detail.boundaries ?? []).find(
    (b) =>
      b.geometry && b.crs === 'EPSG:4326' && b.geometry_kind === 'statistical',
  );
  if (!boundary) fail(`no outline: ${seat.name}`);
  vintages.add(boundary.vintage);
  sourceIds = sourceIds
    ? new Set(boundary.sources.filter((id) => sourceIds.has(id)))
    : new Set(boundary.sources);
  const polygons =
    boundary.geometry.type === 'Polygon'
      ? [boundary.geometry.coordinates]
      : boundary.geometry.coordinates;
  // Outer rings only, longitude narrowed to the seat's latitude so the
  // tolerance means the same east and west as north and south.
  const outers = polygons.map((polygon) => polygon[0]);
  const lat = outers[0][0][1];
  const narrow = Math.cos((lat * Math.PI) / 180);
  const flat = outers.map((ring) => ring.map(([x, y]) => [x * narrow, y]));
  // Islands and slivers under 3% of the seat's largest part are not drawn
  // (Lingiari's Christmas and Cocos Islands would shrink the Territory to a
  // dot), and never more than six parts.
  const biggest = Math.max(...flat.map(area));
  const kept = flat
    .filter((ring) => area(ring) >= 0.03 * biggest)
    .sort((a, b) => area(b) - area(a))
    .slice(0, 6);
  const box = bounds(kept.flat());
  const tolerance =
    0.006 * Math.hypot(box.maxX - box.minX, box.maxY - box.minY);
  seats[seat.electorate_id] = kept.map((ring) => {
    const simple = simplify(ring, tolerance).map(([x, y]) => [x / narrow, y]);
    points += simple.length;
    return encode(simple);
  });
}
const count = Object.keys(seats).length;
if (count !== 150) fail(`expected 150 current divisions, found ${count}`);
if (vintages.size !== 1) fail(`mixed vintages: ${[...vintages]}`);
const sources = manifest.sources
  .filter((s) => sourceIds.has(s.source_id))
  .map(({ label, url, licence }) => ({ label, url, licence }));
if (sources.length !== 1 || sources[0].licence !== 'CC BY 4.0')
  fail(
    `the outline source or its licence changed: review it (${JSON.stringify(sources)}).`,
  );
writeFileSync(
  seatOutput,
  JSON.stringify({
    schema: 1,
    release_id: manifest.release_id,
    vintage: [...vintages][0],
    geometry_kind: 'statistical',
    note: 'ABS statistical approximations of Commonwealth electoral divisions, outer rings only and heavily simplified, for the launch drawing only. Not for address allocation.',
    source: sources[0],
    precision,
    inputs: Object.fromEntries(
      Object.entries(hashes).sort(([a], [b]) => a.localeCompare(b)),
    ),
    seats,
  }) + '\n',
);

// The repository's prettier, so the generated module reads like the rest of
// src/. A missing node_modules only skips this.
try {
  execFileSync(
    resolve(mobile, 'node_modules/.bin/prettier'),
    ['--log-level', 'warn', '--write', mapOutput],
    { stdio: 'inherit' },
  );
} catch {
  console.log('warning: prettier not run; format map.generated.ts by hand');
}
console.log(
  `${strips.length} border strips, ${landTriangles.length / 3} land triangles, land within ${worst.toFixed(2)}pt → ${mapOutput}`,
);
console.log(
  `${count} divisions, ${points} points, ${readFileSync(seatOutput).length} bytes → ${seatOutput}`,
);
