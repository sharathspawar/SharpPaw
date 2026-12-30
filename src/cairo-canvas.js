// GNOME draws with Cairo; cat.js draws with the browser's canvas API. This
// translates the canvas calls cat.js uses, so one drawing works in both places.

import Cairo from 'cairo';

const TAU = Math.PI * 2;
const colors = new Map();

function parseColor(text) {
  let c = colors.get(text);
  if (!c) {
    if (text.startsWith('#')) {
      const hex = text.length === 4 ? [...text.slice(1)].map((d) => d + d).join('') : text.slice(1);
      c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).concat(1);
    } else {
      const n = text.match(/[\d.]+/g).map(Number);
      c = [n[0] / 255, n[1] / 255, n[2] / 255, n[3] ?? 1];
    }
    colors.set(text, c);
  }
  return c;
}

export class CairoCanvas {
  constructor(cr) {
    this.cr = cr;
    cr.setTolerance(0.25); // a quarter of a pixel, too little to see, and less work
    this.stack = [];
    this.m = [1, 0, 0, 1, 0, 0]; // Cairo's JS binding has no transform(), so we keep our own matrix
    this.fillStyle = this.strokeStyle = '#000000';
    this.globalAlpha = 1;
    this.lineWidth = 1;
    this.lineCap = 'butt';
    this.font = '10px sans-serif';
  }

  save() {
    const { m, fillStyle, strokeStyle, globalAlpha, lineWidth, lineCap, font } = this;
    this.stack.push({ m, fillStyle, strokeStyle, globalAlpha, lineWidth, lineCap, font });
  }
  restore() { Object.assign(this, this.stack.pop()); }

  transform(a, b, c, d, e, f) {
    const m = this.m;
    this.m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d,
      m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]];
  }
  translate(x, y) { this.transform(1, 0, 0, 1, x, y); }
  scale(x, y) { this.transform(x, 0, 0, y, 0, 0); }
  point(x, y) { const m = this.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  get size() { const m = this.m; return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); }

  beginPath() { this.cr.newPath(); }
  closePath() { this.cr.closePath(); }
  moveTo(x, y) { this.cr.moveTo(...this.point(x, y)); }
  lineTo(x, y) { this.cr.lineTo(...this.point(x, y)); }
  bezierCurveTo(a, b, c, d, e, f) { this.cr.curveTo(...this.point(a, b), ...this.point(c, d), ...this.point(e, f)); }
  arc(x, y, r, from, to) {
    const [a, b, c, d] = this.m;
    if (b || c || a !== d || a <= 0) this.ellipse(x, y, r, r, 0, from, to); // turned or stretched
    else this.cr.arc(...this.point(x, y), r * a, from, Math.min(to, from + TAU)); // Cairo's own circle is faster
  }

  ellipse(x, y, rx, ry, rotation, from, to) {
    const sweep = to - from >= TAU ? TAU : (((to - from) % TAU) + TAU) % TAU;
    const n = Math.max(1, Math.ceil(sweep / (Math.PI / 2))), step = sweep / n;
    const k = (4 / 3) * Math.tan(step / 4);
    const c = Math.cos(rotation), s = Math.sin(rotation);
    const at = (px, py) => [x + px * rx * c - py * ry * s, y + px * rx * s + py * ry * c];
    this.lineTo(...at(Math.cos(from), Math.sin(from)));
    for (let i = 0; i < n; i++) {
      const a = from + i * step, b = a + step;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      this.bezierCurveTo(...at(ca - k * sa, sa + k * ca), ...at(cb + k * sb, sb - k * cb), ...at(cb, sb));
    }
  }

  ink(style) {
    const [r, g, b, a] = parseColor(style);
    this.cr.setSourceRGBA(r, g, b, a * this.globalAlpha);
  }
  fill() { this.ink(this.fillStyle); this.cr.fillPreserve(); }
  stroke() {
    this.ink(this.strokeStyle);
    this.cr.setLineWidth(this.lineWidth * this.size);
    this.cr.setLineCap(this.lineCap === 'round' ? Cairo.LineCap.ROUND : Cairo.LineCap.BUTT);
    this.cr.strokePreserve();
  }
  fillText(text, x, y) {
    this.ink(this.fillStyle);
    this.cr.selectFontFace('sans-serif', Cairo.FontSlant.NORMAL, Cairo.FontWeight.BOLD);
    this.cr.setFontSize(parseFloat(this.font.match(/([\d.]+)px/)[1]) * this.size);
    this.cr.newPath();
    this.moveTo(x, y);
    this.cr.showText(text);
  }
}
