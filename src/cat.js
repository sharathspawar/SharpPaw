// Draws the kitten from a pose. The body is a 3D skeleton of round shapes,
// turned to the heading and flattened onto the screen, so every direction
// comes from the same model.

const TILT = 0.5; // camera looks down by this angle (radians)
const SIN = Math.sin(TILT), COS = Math.cos(TILT);
export const GROUND = SIN; // how flat the ground looks from here
const ROLL_PIVOT = 8;

export const PALETTES = {
  smoke: { fur: '#66758a', far: '#526075', sock: '#f6efe2', outline: '#fffdf7', ear: '#eeaaa5',
    eye: '#b9ec9b', pupil: '#18202b', nose: '#e88b88', collar: '#d8432f', bell: '#f5c242',
    yarn: '#e9a92c', strand: '#b0760f' },
};

const lerp3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

// Outline of two circles joined together: a limb that can taper.
function limb(ctx, a, ra, b, rb) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  ctx.beginPath();
  if (d <= Math.abs(ra - rb) + 0.01) {
    const big = ra >= rb ? a : b;
    ctx.arc(big.x, big.y, Math.max(ra, rb), 0, Math.PI * 2);
  } else {
    const dir = Math.atan2(dy, dx), phi = Math.acos((ra - rb) / d);
    ctx.arc(a.x, a.y, ra, dir + phi, dir - phi + Math.PI * 2);
    ctx.arc(b.x, b.y, rb, dir - phi, dir + phi);
    ctx.closePath();
  }
  ctx.fill();
}

/** The exact click point: always on top, small enough to read around. */
export function drawLaser(ctx, x, y) {
  for (const [r, color] of [[8, 'rgba(255, 40, 30, 0.14)'], [5, 'rgba(255, 40, 30, 0.28)'],
    [3.2, 'rgba(255, 255, 255, 0.85)'], [2.4, '#f5150c']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawCat(ctx, { x, y, scale = 1.5, heading, pose: o, palette = PALETTES.smoke, t = 0 }) {
  const angle = heading + o.spin;
  const ch = Math.cos(angle), sh = Math.sin(angle);
  const cr = Math.cos(o.roll), sr = Math.sin(o.roll);

  // Body direction -> world direction (X right, Y towards the viewer, Z up).
  const turn = ([f, s, u]) => {
    const s2 = s * cr - u * sr, u2 = s * sr + u * cr;
    return [f * ch - s2 * sh, f * sh + s2 * ch, u2];
  };
  const flat = ([X, Y, Z]) => ({ x: X, y: Y * SIN - Z * COS, depth: Y * COS + Z * SIN });
  const at = ([f, s, u]) => {
    const [X, Y, Z] = turn([f, s, u - ROLL_PIVOT]);
    return flat([X, Y, Z + ROLL_PIVOT + o.offZ]);
  };

  const parts = [];
  const add = (a, ra, b, rb, color, bias = 0) => {
    const pa = at(a), pb = at(b);
    parts.push({ pa, ra, pb, rb, color, depth: (pa.depth + pb.depth) / 2 + bias });
  };

  // Body
  const hip = [o.hipF, 0, o.hipU], chest = [o.chestF, 0, o.chestU], head = [o.headF, o.headS, o.headU];
  add(hip, 6.6, chest, 6, palette.fur);
  add(chest, 5.4, head, 5, palette.fur);
  const neck = lerp3(chest, head, 0.36);
  add(neck, 6.2, neck, 6.2, palette.collar, 0.5);
  if (flat(turn([1, 0, 0])).depth > 0.15 && o.roll < 0.5) {
    const bell = [neck[0] + 5.2, neck[1], neck[2] - 4.6];
    add(bell, 1.8, bell, 1.8, palette.bell, 0.5);
  }

  // Legs: hip or shoulder, a joint that bends when the leg is short, paw
  const bodyDepth = (at(hip).depth + at(chest).depth) / 2;
  const leg = (key, root, bendDir, r) => {
    const paw = [o[key + 'F'], o[key + 'S'], o[key + 'U']];
    const gap = Math.hypot(paw[0] - root[0], paw[1] - root[1], paw[2] - root[2]);
    const bend = Math.sqrt(Math.max(0, 121 - gap * gap)) / 2;
    const mid = lerp3(root, paw, 0.5);
    mid[0] += bendDir * bend;
    const far = at(mid).depth < bodyDepth - 1.5;
    const color = far ? palette.far : palette.fur;
    add(root, r, mid, 2.7, color);
    add(mid, 2.7, paw, 2.3, color);
    add(lerp3(mid, paw, 0.75), 2.5, paw, 2.8, palette.sock, 0.2);
  };
  leg('fl', [o.chestF, 3.2, o.chestU - 2], -0.6, 3.2);
  leg('fr', [o.chestF, -3.2, o.chestU - 2], -0.6, 3.2);
  leg('bl', [o.hipF, 3.4, o.hipU - 1], 0.8, 4.2);
  leg('br', [o.hipF, -3.4, o.hipU - 1], 0.8, 4.2);

  // Ball of yarn
  const yarnR = 5 * o.yarn;
  const yarn = [o.yarnF, o.yarnS, o.yarnU];
  if (yarnR > 0.3) {
    add(yarn, yarnR, yarn, yarnR, palette.yarn, 0.3);
    parts[parts.length - 1].strands = t * 5 * (o.offX || o.offY ? 1 : 0) + o.yarnF * 0.2;
  }

  // Tail: a chain of short pieces, each turned a little from the last
  let joint = [o.hipF - 4.5, 0, o.hipU + 1.5], lift = o.tailLift, sway = 0;
  for (let i = 0; i < 7; i++) {
    lift += o.tailCurl; sway += o.tailSway;
    const next = [joint[0] - Math.cos(lift) * Math.cos(sway) * 3.3, joint[1] + Math.sin(sway) * 3.3,
      Math.max(2.2, joint[2] + (o.tailLift === 0 ? -2 : Math.sin(lift) * Math.cos(sway) * 3.3))];
    add(joint, 2.3 - i * 0.07, next, 2.2 - i * 0.07, i > 4 ? palette.sock : palette.fur);
    joint = next;
  }

  // Head: its own directions, so it can look around. Seen side-on it also turns
  // a little towards the viewer, otherwise the face disappears.
  const yaw = o.headYaw + 0.5 * ch * cr;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(o.headPitch), sp = Math.sin(o.headPitch);
  const hF = [cy * cp, sy * cp, sp], hS = [-sy, cy, 0], hU = [-cy * sp, -sy * sp, cp];
  const onHead = (f, s, u) => head.map((v, i) => v + hF[i] * f + hS[i] * s + hU[i] * u);
  const HEAD_R = 8.4;
  add(head, HEAD_R, onHead(1.2, 0, -1.2), HEAD_R - 0.6, palette.fur, 1);
  for (const side of [1, -1]) {
    add(onHead(-0.5, side * 4.6, 5), 3.5, onHead(-1, side * 6.6, 12.6), 0.8, palette.fur, 0.6);
  }

  ctx.save();
  ctx.translate(x + Math.sin(t * 46) * 0.7 * o.shiver + o.offX * scale, y + o.offY * SIN * scale);
  ctx.scale(scale, scale);

  // Shadow
  ctx.fillStyle = 'rgba(30, 45, 40, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 15, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  if (yarnR > 0.3) {
    const g = at([o.yarnF, o.yarnS, -o.offZ]);
    ctx.beginPath();
    ctx.ellipse(g.x, g.y, yarnR, yarnR * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  parts.sort((a, b) => a.depth - b.depth);
  ctx.fillStyle = palette.outline;
  for (const p of parts) limb(ctx, p.pa, p.ra + 1.5, p.pb, p.rb + 1.5);
  for (const p of parts) {
    ctx.fillStyle = p.color;
    limb(ctx, p.pa, p.ra, p.pb, p.rb);
    if (p.strands === undefined) continue;
    ctx.save();
    ctx.translate(p.pa.x, p.pa.y);
    const c = Math.cos(p.strands), s = Math.sin(p.strands);
    ctx.transform(c, s, -s, c, 0, 0); // rolls
    ctx.strokeStyle = palette.strand;
    ctx.lineWidth = 0.7;
    for (const bend of [0.25, 0.6, 0.95]) {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.ra * 0.92, p.ra * 0.92 * bend, 0.6, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw on the surface of the head. az, el: angles from the nose direction.
  const onFace = (az, el, draw, r = HEAD_R, minFacing = 0.12) => {
    const local = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
    const toBody = (v) => hF.map((_, i) => hF[i] * v[0] + hS[i] * v[1] + hU[i] * v[2]);
    const normal = flat(turn(toBody(local)));
    if (normal.depth < minFacing) return;
    const across = flat(turn(toBody([-Math.sin(az), Math.cos(az), 0])));
    const up = flat(turn(toBody([-Math.sin(el) * Math.cos(az), -Math.sin(el) * Math.sin(az), Math.cos(el)])));
    const c = at(onHead(local[0] * r, local[1] * r, local[2] * r));
    ctx.save();
    // Local x runs to the kitten's S side, which is screen left when it faces us.
    ctx.transform(-across.x, -across.y, -up.x, -up.y, c.x, c.y);
    draw();
    ctx.restore();
  };

  // Inner ears
  if (flat(turn(hF)).depth > 0.1) {
    ctx.fillStyle = palette.ear;
    for (const side of [1, -1]) limb(ctx, at(onHead(1.6, side * 4.9, 6.8)), 1.7, at(onHead(0, side * 6.3, 11)), 0.4);
  }

  onFace(0, -0.42, () => {
    ctx.fillStyle = palette.sock;
    ctx.beginPath(); ctx.ellipse(0, 0, 4.1, 2.9, 0, 0, Math.PI * 2); ctx.fill();
  });
  onFace(0, -0.3, () => {
    ctx.fillStyle = palette.nose;
    ctx.beginPath(); ctx.moveTo(-1.1, -0.7); ctx.lineTo(1.1, -0.7); ctx.lineTo(0, 0.6); ctx.fill();
    ctx.strokeStyle = palette.pupil; ctx.lineWidth = 0.55; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-0.95, 1.1, 0.95, 0.1, Math.PI - 0.3); ctx.stroke();
    ctx.beginPath(); ctx.arc(0.95, 1.1, 0.95, 0.3, Math.PI - 0.1); ctx.stroke();
  }, HEAD_R + 0.5);

  for (const side of [1, -1]) {
    onFace(side * 0.5, 0.1, () => {
      ctx.strokeStyle = palette.pupil; ctx.lineWidth = 0.95; ctx.lineCap = 'round';
      if (o.dizzy > 0.5) {
        ctx.beginPath(); ctx.moveTo(-1.6, -1.6); ctx.lineTo(1.6, 1.6); ctx.moveTo(1.6, -1.6); ctx.lineTo(-1.6, 1.6); ctx.stroke();
      } else if (o.happy > 0.5) {
        ctx.beginPath(); ctx.arc(0, 1.1, 1.9, Math.PI + 0.25, -0.25); ctx.stroke();
      } else if (o.eyes < 0.3) {
        ctx.beginPath(); ctx.arc(0, -0.9, 1.9, 0.35, Math.PI - 0.35); ctx.stroke();
      } else {
        ctx.fillStyle = palette.eye;
        ctx.beginPath(); ctx.ellipse(0, 0, 2.35, 2.5 * o.eyes, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = palette.pupil;
        ctx.beginPath(); ctx.ellipse(0, 0, 1.35, 1.95 * o.eyes, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(0.5, -0.8, 0.55, 0, Math.PI * 2); ctx.fill();
      }
    });
  }

  drawEffects(ctx, at(head), o, t, palette);
  ctx.restore();
}

function drawEffects(ctx, head, o, t, palette) {
  const top = head.y - 15;
  if (o.hearts > 0.05) {
    ctx.fillStyle = palette.collar;
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.9 + i / 3) % 1;
      ctx.globalAlpha = o.hearts * Math.sin(k * Math.PI);
      heart(ctx, head.x + [-9, 1, 10][i] + Math.sin(t * 3 + i) * 1.5, top - k * 11, 2.2 + i * 0.4);
    }
  }
  if (o.zzz > 0.05) {
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.35 + i / 3) % 1;
      ctx.globalAlpha = o.zzz * Math.sin(k * Math.PI) * 0.75;
      ctx.font = `700 ${6 + k * 6}px system-ui, sans-serif`;
      const zx = head.x + 6 + k * 11, zy = top + 5 - k * 17;
      ctx.fillStyle = '#ffffff'; // white edge, so it shows on dark windows too
      for (const [ex, ey] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.fillText('z', zx + ex, zy + ey);
      ctx.fillStyle = palette.pupil;
      ctx.fillText('z', zx, zy);
    }
  }
  if (o.stars > 0.05) {
    ctx.fillStyle = palette.bell;
    ctx.globalAlpha = o.stars;
    for (let i = 0; i < 4; i++) {
      const a = t * 4 + (i * Math.PI) / 2;
      star(ctx, head.x + Math.cos(a) * 11, head.y - 13 + Math.sin(a) * 3.2, 2.5);
    }
  }
  ctx.globalAlpha = 1;
}

function heart(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y + r);
  ctx.bezierCurveTo(x - r * 2, y - r * 0.4, x - r * 0.8, y - r * 1.5, x, y - r * 0.4);
  ctx.bezierCurveTo(x + r * 0.8, y - r * 1.5, x + r * 2, y - r * 0.4, x, y + r);
  ctx.fill();
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.fill();
}
