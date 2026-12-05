import { isE2E } from '../design/environment';
import { loadChoice } from '../features/your-mp/choice-store';
import type { Point } from './choreography';
import { launchMap } from './map.generated';

/**
 * The reader's saved seat, for the end of the launch exit (timing.ts
 * `splash.seat`): where it is on the mark's square, and its outline.
 *
 * The seat is the House of Representatives division the reader chose in
 * Your MP, read from the same file on the device (`your-mp/choice-store`).
 * It needs no account and is sent nowhere: the outlines are bundled
 * (`seat-outlines.generated.json`, scripts/generate-launch-map.mjs), so the
 * launch asks the network for nothing. No saved seat, a seat with no
 * bundled outline, or an e2e build: null, and the exit flies straight in.
 */
export interface LaunchSeat {
  /** The middle of the seat on the mark's square. */
  target: Point;
  /**
   * The outline as a path about its own middle, the longer side one unit
   * long, y down. East and west are narrowed to the seat's own latitude, so
   * its shape is true wherever it is.
   */
  d: string;
}

interface Outlines {
  precision: number;
  seats: Record<string, number[][] | undefined>;
}

/** Rings of longitude and latitude from the file's integer deltas. */
function decode(ring: readonly number[], precision: number): Point[] {
  const out: Point[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    x += ring[i]!;
    y += ring[i + 1]!;
    out.push({ x: x / precision, y: y / precision });
  }
  return out;
}

/** The drawing of one seat from its bundled rings, or null if it has none. */
export function seatDrawing(
  rings: readonly (readonly number[])[],
  precision: number,
): LaunchSeat | null {
  const decoded = rings
    .map((ring) => decode(ring, precision))
    .filter((ring) => ring.length >= 3);
  const points = decoded.flat();
  if (!points.length || !(precision > 0)) return null;
  const lons = points.map((p) => p.x);
  const lats = points.map((p) => p.y);
  const west = Math.min(...lons);
  const east = Math.max(...lons);
  const south = Math.min(...lats);
  const north = Math.max(...lats);
  const lon = (west + east) / 2;
  const lat = (south + north) / 2;
  const narrow = Math.cos((lat * Math.PI) / 180);
  const longer = Math.max((east - west) * narrow, north - south);
  if (![lon, lat, longer].every(Number.isFinite) || longer <= 0) return null;
  const place = (value: number) => Number(value.toFixed(4));
  const d = decoded
    .map(
      (ring) =>
        'M' +
        ring
          .map(
            (p) =>
              `${place(((p.x - lon) * narrow) / longer)} ${place((lat - p.y) / longer)}`,
          )
          .join('L') +
        'Z',
    )
    .join('');
  const { ax, bx, ay, by } = launchMap.project;
  return { target: { x: ax * lon + bx, y: ay * lat + by }, d };
}

/** The saved seat's drawing, read once per launch (splash.ts). */
export async function loadLaunchSeat(): Promise<LaunchSeat | null> {
  if (isE2E) return null;
  const choice = await loadChoice().catch(() => null);
  if (!choice) return null;
  // Read only when a seat is saved: most launches never touch the file.
  const outlines = require('./seat-outlines.generated.json') as Outlines;
  const rings = outlines.seats[choice.seatId];
  return rings ? seatDrawing(rings, outlines.precision) : null;
}
