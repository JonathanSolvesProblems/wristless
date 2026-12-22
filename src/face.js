// Where the head points and how open the eyes are, from the SDK's 478-point face mesh.
// Plain geometry with no SDK call in it, so the tests and the rehearsal run without the SDK.
const round = (v, d = 4) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

// Head turn and tilt from the 478-point face mesh (MediaPipe indexes: 1 nose tip,
// 33 and 263 outer eye corners, 152 chin). Ratios, so they do not depend on distance.
export function headPose(points) {
  if (!Array.isArray(points) || points.length <= 263) return null;
  const n = points[1], l = points[33], r = points[263], c = points[152];
  if (!n || !l || !r || !c || r.x === l.x) return null;
  const ey = (l.y + r.y) / 2;
  if (c.y === ey) return null;
  return {
    yaw: round((n.x - l.x) / (r.x - l.x), 3), // 0.5 = facing the camera
    pitch: round((n.y - ey) / (c.y - ey), 3),
    size: round(Math.abs(r.x - l.x), 1), // eye-corner distance in px, a proxy for distance
  };
}

// How open the eyes are, from the same mesh: the eye aspect ratio of Soukupová and Čech
// (2016), averaged over both eyes (about 0.25 to 0.35 open, near 0 shut). A glance down
// at a phone with the head still lowers the lids for a second or more; a blink lasts a
// few frames. iy is where the iris sits between the lids (0 top, 1 bottom), present only
// when the mesh carries the ten iris points (478 points); it is saved for calibration
// and not scored yet.
const EYES = [
  { p: [33, 160, 158, 133, 153, 144], lid: [159, 145], iris: 468 },
  { p: [362, 385, 387, 263, 373, 380], lid: [386, 374], iris: 473 },
];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const avg = (xs) => xs.reduce((p, c) => p + c, 0) / xs.length;

export function eyeOpen(points) {
  if (!Array.isArray(points) || points.length < 468) return null;
  const ears = [], iys = [];
  for (const e of EYES) {
    const [p1, p2, p3, p4, p5, p6] = e.p.map((i) => points[i]);
    if (!(p1 && p2 && p3 && p4 && p5 && p6)) continue;
    const w = dist(p1, p4);
    if (!w) continue;
    ears.push((dist(p2, p6) + dist(p3, p5)) / (2 * w));
    const ir = points[e.iris], up = points[e.lid[0]], lo = points[e.lid[1]];
    if (ir && up && lo && lo.y !== up.y) iys.push((ir.y - up.y) / (lo.y - up.y));
  }
  if (!ears.length) return null;
  const out = { ear: round(avg(ears), 3) };
  if (iys.length) out.iy = round(avg(iys), 3);
  return out;
}
