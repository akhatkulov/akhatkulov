import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const cardsDir = path.join(here, 'cards');

const config = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));
const fontRegular = await readFile(path.join(here, 'fonts', 'JetBrainsMono-Regular.ttf'));
const fontBold = await readFile(path.join(here, 'fonts', 'JetBrainsMono-Bold.ttf'));

let github = null;
try {
  const parsed = JSON.parse(await readFile(path.join(here, 'data', 'github.json'), 'utf8'));
  if (parsed?.contributions?.weeks?.length && Array.isArray(parsed.languages)) github = parsed;
} catch {}
const sample = github === null;

const THEMES = {
  light: {
    bg: '#FBF3EC',
    border: '#EAD3CC',
    text: '#1E0B0C',
    muted: '#7A5E5A',
    squares: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
    photo: ['#F1E2DD', '#F7C6BF', '#F5AFA7', '#F08A80', '#E1141A', '#B60F15', '#9A0B10'],
    accent: '#E1141A',
    full: '#9A0B10',
    tileBg: '#F5E8E2',
    lang: ['#9A0B10', '#E1141A', '#F08A80', '#F7C6BF', '#7A5E5A', '#EAD3CC'],
    sweep: 0.65,
    streakStroke: '#FFFFFF',
    tagText: '#7A5E5A',
  },
  dark: {
    bg: '#140A0B',
    border: '#2E1A1C',
    text: '#FBF3EC',
    muted: '#A98F8B',
    squares: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
    photo: ['#24100F', '#5A0D12', '#7C0F15', '#9A1218', '#C81319', '#E1141A', '#FF5A5E'],
    accent: '#FF5A5E',
    full: '#FF5A5E',
    tileBg: '#1D0F10',
    lang: ['#FF5A5E', '#E1141A', '#9A1218', '#5A0D12', '#A98F8B', '#7A5E5A'],
    sweep: 0.32,
    streakStroke: '#FBF3EC',
    tagText: '#A98F8B',
  },
};

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (x) => (Math.round(x * 10) / 10).toString();
const fmt = (x) => Number(x).toLocaleString('en-US');

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Anim {
  constructor(duration, clearStart, clearEnd) {
    this.D = duration;
    this.cs = clearStart;
    this.ce = clearEnd;
    this.map = new Map();
    this.rules = [];
    this.count = 0;
  }

  add(kind, t, dur = 0.4, opts = {}) {
    const key = `${kind}|${t.toFixed(3)}|${dur.toFixed(3)}|${JSON.stringify(opts)}`;
    const cached = this.map.get(key);
    if (cached) return cached;

    const id = this.count++;
    const kname = `k${id}`;
    const D = this.D;
    const cs = this.cs;
    const ce = this.ce;
    const p = (x) => Math.round(Math.max(0, Math.min(1, x / D)) * 10000) / 100;
    const t1 = t + dur;
    const stops = new Map();
    const put = (pct, decl) => stops.set(pct, decl);

    if (kind === 'pop') {
      const h = 'opacity:0;transform:scale(.25)';
      put(0, h);
      put(p(t), h);
      put(p(t + dur * 0.55), 'opacity:1;transform:scale(1.12)');
      put(p(t1), 'opacity:1;transform:scale(1)');
      put(p(cs), 'opacity:1;transform:scale(1)');
      put(p(ce), 'opacity:0;transform:scale(.35)');
      put(100, 'opacity:0;transform:scale(.35)');
    } else if (kind === 'fade') {
      put(0, 'opacity:0');
      put(p(t), 'opacity:0');
      put(p(t1), 'opacity:1');
      put(p(cs), 'opacity:1');
      put(p(ce), 'opacity:0');
      put(100, 'opacity:0');
    } else if (kind === 'rise') {
      const h = 'opacity:0;transform:translateY(10px)';
      put(0, h);
      put(p(t), h);
      put(p(t1), 'opacity:1;transform:translateY(0)');
      put(p(cs), 'opacity:1;transform:translateY(0)');
      put(p(ce), 'opacity:0;transform:translateY(-6px)');
      put(100, 'opacity:0;transform:translateY(-6px)');
    } else if (kind === 'drop') {
      const h = 'opacity:0;transform:translateY(-34px) scale(.85)';
      put(0, h);
      put(p(t), h);
      put(p(t + dur * 0.6), 'opacity:1;transform:translateY(4px) scale(1.02)');
      put(p(t1), 'opacity:1;transform:translateY(0) scale(1)');
      put(p(cs), 'opacity:1;transform:translateY(0) scale(1)');
      put(p(ce), 'opacity:0;transform:translateY(-10px) scale(.9)');
      put(100, 'opacity:0;transform:translateY(-10px) scale(.9)');
    } else if (kind === 'flip') {
      const h = 'opacity:0;transform:scaleX(.06)';
      put(0, h);
      put(p(t), h);
      put(p(t + dur * 0.6), 'opacity:1;transform:scaleX(1.06)');
      put(p(t1), 'opacity:1;transform:scaleX(1)');
      put(p(cs), 'opacity:1;transform:scaleX(1)');
      put(p(ce), 'opacity:0;transform:scaleX(.06)');
      put(100, 'opacity:0;transform:scaleX(.06)');
    } else if (kind === 'grow') {
      put(0, 'transform:scaleY(0)');
      put(p(t), 'transform:scaleY(0)');
      put(p(t1), 'transform:scaleY(1)');
      put(p(cs), 'transform:scaleY(1)');
      put(p(ce), 'transform:scaleY(0)');
      put(100, 'transform:scaleY(0)');
    } else if (kind === 'popdim') {
      const dimStart = opts.dimStart ?? 1.7;
      const dimDur = opts.dimDur ?? 0.3;
      const dimTo = opts.dimTo ?? 0.16;
      const h = 'opacity:0;transform:scale(.25)';
      put(0, h);
      put(p(t), h);
      put(p(t + dur * 0.55), 'opacity:1;transform:scale(1.12)');
      put(p(t1), 'opacity:1;transform:scale(1)');
      put(p(dimStart), 'opacity:1;transform:scale(1)');
      put(p(dimStart + dimDur), `opacity:${dimTo};transform:scale(1)`);
      put(p(cs), `opacity:${dimTo};transform:scale(1)`);
      put(p(ce), 'opacity:0;transform:scale(.4)');
      put(100, 'opacity:0;transform:scale(.4)');
    } else {
      throw new Error(`Unknown animation kind: ${kind}`);
    }

    const body = [...stops.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([pct, decl]) => `${pct}%{${decl}}`)
      .join('');

    this.rules.push(`@keyframes ${kname}{${body}}`);
    this.rules.push(
      `.a${id}{animation:${kname} ${D}s cubic-bezier(.22,.8,.25,1) infinite both}`,
    );
    const cls = kind === 'grow' ? `an at a${id}` : `an a${id}`;
    this.map.set(key, cls);
    return cls;
  }

  css() {
    return this.rules.join('\n');
  }
}

const fontCache = new Map();

async function svgCard({ mode, w, h, title, body, anim, texts, extraCss = '' }) {
  const charset = [...new Set((texts.join('') + ' ').split(''))]
    .filter((c) => c >= ' ')
    .sort()
    .join('');
  let fonts = fontCache.get(charset);
  if (!fonts) {
    const reg = await subsetFont(fontRegular, charset, { targetFormat: 'woff2' });
    const bold = await subsetFont(fontBold, charset, { targetFormat: 'woff2' });
    fonts = { reg: reg.toString('base64'), bold: bold.toString('base64') };
    fontCache.set(charset, fonts);
  }
  const style = `
@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${fonts.reg}) format('woff2');}
@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;src:url(data:font/woff2;base64,${fonts.bold}) format('woff2');}
text{font-family:'JetBrains Mono',ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;}
.an{transform-box:fill-box;transform-origin:center}
.at{transform-origin:50% 0%}
${anim.css()}
${extraCss}
@media (prefers-reduced-motion: reduce){.an{animation:none !important}}
`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<style><![CDATA[${style}]]></style>
${body}
</svg>
`;
}

function cardBg(mode, w, h, rx = 20) {
  const t = THEMES[mode];
  return `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${rx}" fill="${t.bg}" stroke="${t.border}" stroke-width="1.5"/>`;
}

function samplePill(t, right, text) {
  const pw = Math.ceil(text.length * 7.2) + 26;
  const x = right - pw;
  const y = 30;
  return {
    x,
    svg: `<rect x="${x}" y="${y}" width="${pw}" height="26" rx="13" fill="${t.squares[0]}" stroke="${t.border}"/><text x="${n(x + pw / 2)}" y="${y + 17}" text-anchor="middle" font-size="12" fill="${t.muted}">${esc(text)}</text>`,
  };
}

function sampleData() {
  const start = Date.UTC(2025, 11, 14);
  const end = Date.UTC(2026, 11, 15);
  let seed = 20261216;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const weeks = [];
  let cur = [];
  for (let ms = start; ms <= end; ms += 86400000) {
    const d = new Date(ms);
    const date = d.toISOString().slice(0, 10);
    const weekday = d.getUTCDay();
    let count;
    if (date >= '2026-11-28' && date <= '2026-12-15') {
      count = 3 + Math.floor(rnd() * 7);
    } else if (date >= '2026-08-01' && date <= '2026-09-27') {
      count = 2 + Math.floor(rnd() * 6);
    } else {
      count = rnd() < 0.42 ? 0 : 1 + Math.floor(rnd() * 8);
    }
    cur.push({ date, count, weekday });
    if (weekday === 6) {
      weeks.push(cur);
      cur = [];
    }
  }
  if (cur.length) weeks.push(cur);
  return {
    fetchedAt: null,
    login: config.username,
    name: config.name,
    followers: 58,
    stars: 412,
    repos: 24,
    contributions: {
      total: 1284,
      commits: 842,
      pullRequests: 37,
      issues: 22,
      repositories: 14,
      restricted: 0,
      weeks,
    },
    languages: [
      { name: 'Python', size: 412 },
      { name: 'JavaScript', size: 228 },
      { name: 'Kotlin', size: 124 },
      { name: 'PHP', size: 89 },
      { name: 'Go', size: 71 },
      { name: 'HTML', size: 43 },
      { name: 'Bash', size: 33 },
    ],
  };
}

function calcStreaks(days) {
  const sorted = [...days].sort((a, b) => (a.date < b.date ? -1 : 1));
  const contiguous = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) === 1;
  let longest = { len: 0, start: null, end: null };
  let len = 0;
  let prev = null;
  let runStart = null;
  for (const d of sorted) {
    if (d.count > 0) {
      if (prev && contiguous(prev, d.date)) {
        len += 1;
      } else {
        len = 1;
        runStart = d.date;
      }
      if (len > longest.len) longest = { len, start: runStart, end: d.date };
      prev = d.date;
    } else {
      len = 0;
      prev = null;
      runStart = null;
    }
  }
  let current = { len: 0, start: null, end: null };
  let i = sorted.length - 1;
  if (i >= 0 && sorted[i].count === 0) i -= 1;
  if (i >= 0 && sorted[i].count > 0) {
    let j = i;
    let l = 1;
    while (j > 0 && sorted[j - 1].count > 0 && contiguous(sorted[j - 1].date, sorted[j].date)) {
      j -= 1;
      l += 1;
    }
    current = { len: l, start: sorted[j].date, end: sorted[i].date };
  }
  return { longest, current, sorted };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseYMD(s) {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

function fmtRange(start, end) {
  if (!start || !end) return '—';
  const a = parseYMD(start);
  const b = parseYMD(end);
  return `${MONTHS[a.m - 1]} ${a.d}, ${a.y} – ${MONTHS[b.m - 1]} ${b.d}, ${b.y}`;
}

function buildLanguages(list) {
  const clean = list.filter((l) => l.size > 0).sort((a, b) => b.size - a.size);
  const total = clean.reduce((s, l) => s + l.size, 0) || 1;
  const top = clean.slice(0, 5).map((l) => ({ ...l }));
  const rest = clean.slice(5);
  if (rest.length) top.push({ name: 'Other', size: rest.reduce((s, l) => s + l.size, 0), other: true });
  const raw = top.map((l) => ({ ...l, pct: (l.size / total) * 100 }));
  const squares = raw.map((l) => Math.floor(l.pct));
  let remaining = 100 - squares.reduce((a, b) => a + b, 0);
  const order = raw
    .map((l, i) => ({ i, rem: l.pct - Math.floor(l.pct) }))
    .sort((a, b) => b.rem - a.rem);
  for (let k = 0; remaining > 0 && order.length; k += 1, remaining -= 1) {
    squares[order[k % order.length].i] += 1;
  }
  return raw.map((l, i) => ({
    name: l.name,
    pct: l.pct,
    squares: squares[i],
    colorIndex: i,
    size: l.size,
  }));
}

function wrapText(str, maxChars) {
  const words = str.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function levelThresholds(days) {
  const nz = days
    .map((d) => d.count)
    .filter((c) => c > 0)
    .sort((a, b) => a - b);
  if (!nz.length) return [1, 2, 3];
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))];
  return [q(0.25), q(0.5), q(0.75)];
}

function levelOf(count, th) {
  if (count <= 0) return 0;
  if (count <= th[0]) return 1;
  if (count <= th[1]) return 2;
  if (count <= th[2]) return 3;
  return 4;
}

const PIXEL = {
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  N: ['10001', '11001', '10101', '10101', '10011', '10001', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
};
const PIXEL_FALLBACK = ['11111', '10001', '10001', '10001', '10001', '10001', '11111'];

async function loadPhotoGrid() {
  const avatarPath = path.resolve(root, config.photo);
  const meta = await sharp(avatarPath).metadata();
  const crop = { left: 42, top: 26, width: 332, height: 332 };
  const size = Math.min(crop.width, crop.height, meta.width - crop.left, meta.height - crop.top);
  const { data } = await sharp(avatarPath)
    .extract({ left: crop.left, top: crop.top, width: size, height: size })
    .resize(40, 40, { fit: 'cover' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const grid = [];
  for (let i = 0; i < 1600; i += 1) {
    const lum = data[i];
    let idx;
    if (lum >= 236) idx = 0;
    else {
      idx = 1 + Math.round(((236 - lum) / 236) * 5);
      idx = Math.max(1, Math.min(6, idx));
    }
    grid.push(idx);
  }
  return grid;
}

async function renderHeader(mode, photoGrid) {
  const t = THEMES[mode];
  const W = 1280;
  const H = 420;
  const D = 13;
  const anim = new Anim(D, 11.2, 12.0);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };

  const pPitch = 9;
  const pCell = 7;
  const pX = 46;
  const pY = 31;
  let photoCells = '';
  for (let r = 0; r < 40; r += 1) {
    for (let c = 0; c < 40; c += 1) {
      const idx = photoGrid[r * 40 + c];
      const bucket = Math.round(((c + r) * 0.013) / 0.06);
      const cls = anim.add('pop', +(0.08 + bucket * 0.06).toFixed(3), 0.32);
      photoCells += `<rect class="${cls}" x="${pX + c * pPitch}" y="${pY + r * pPitch}" width="${pCell}" height="${pCell}" rx="1.8" fill="${t.photo[idx]}"/>`;
    }
  }

  const name = (config.name || 'ME262').toUpperCase();
  const letters = [...name];
  const rows = 7;
  const cols = letters.length * 6 - 1;
  const nPitch = 23;
  const nCell = 18;
  const gridW = cols * nPitch - (nPitch - nCell);
  const gridH = rows * nPitch - (nPitch - nCell);
  const areaX = pX + 40 * pPitch - 2 + 46;
  const nX = Math.round(areaX + (W - 44 - areaX - gridW) / 2);
  const nY = 78;
  const centerX = nX + gridW / 2;

  const nameSet = new Set();
  letters.forEach((ch, li) => {
    const pat = PIXEL[ch] ?? PIXEL_FALLBACK;
    for (let rr = 0; rr < 7; rr += 1) {
      for (let cc = 0; cc < 5; cc += 1) {
        if (pat[rr][cc] === '1') nameSet.add(`${li * 6 + cc},${rr}`);
      }
    }
  });

  const rnd = mulberry32(0xc0ffee);
  let baseSvg = '';
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const v = rnd();
      const level = v < 0.34 ? 0 : v < 0.64 ? 1 : v < 0.84 ? 2 : v < 0.95 ? 3 : 4;
      const bucket = Math.round(((c + r) * 0.012) / 0.05);
      const cls = anim.add('popdim', +(0.12 + bucket * 0.05).toFixed(3), 0.3, {
        dimStart: 1.75,
        dimDur: 0.35,
        dimTo: 0.16,
      });
      baseSvg += `<rect class="${cls}" opacity="0.16" x="${nX + c * nPitch}" y="${nY + r * nPitch}" width="${nCell}" height="${nCell}" rx="4" fill="${t.squares[level]}"/>`;
    }
  }

  let litSvg = '';
  letters.forEach((ch, li) => {
    const pat = PIXEL[ch] ?? PIXEL_FALLBACK;
    for (let rr = 0; rr < 7; rr += 1) {
      for (let cc = 0; cc < 5; cc += 1) {
        if (pat[rr][cc] !== '1') continue;
        const c = li * 6 + cc;
        const r = rr;
        const delay = 1.35 + Math.round((c * 0.032 + r * 0.004) / 0.04) * 0.04;
        const cls = anim.add('pop', +delay.toFixed(3), 0.3);
        litSvg += `<rect class="${cls}" x="${nX + c * nPitch}" y="${nY + r * nPitch}" width="${nCell}" height="${nCell}" rx="4" fill="${t.full}"/>`;
      }
    }
  });

  const sweepW = 140;
  const sweepCss = `@keyframes sweepband{0%,11.9%{opacity:0;transform:translateX(-150px)}13.8%{opacity:1}19.6%{opacity:1;transform:translateX(${gridW - 4}px)}21.9%,100%{opacity:0;transform:translateX(${gridW - 4}px)}}.sw{animation:sweepband ${D}s cubic-bezier(.3,.7,.3,1) infinite both;transform-box:fill-box;transform-origin:center}`;
  const defs = `<defs><linearGradient id="sweepGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="${t.sweep}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="nameClip"><rect x="${nX}" y="${nY}" width="${gridW}" height="${gridH}" rx="6"/></clipPath></defs>`;

  const roleCls = anim.add('rise', 2.45, 0.4);
  const locCls = anim.add('rise', 2.6, 0.4);
  const role = T(config.role);
  const location = T(config.location);
  const role2 = config.role2 ? T(config.role2) : '';
  const roleLine2 = role2
    ? `<tspan fill="${t.accent}" font-weight="700">${esc(role2)}</tspan><tspan> · ${esc(location)}</tspan>`
    : esc(location);

  const body = `${defs}
${cardBg(mode, W, H)}
<g>${photoCells}</g>
<g>${baseSvg}</g>
<g>${litSvg}</g>
<g clip-path="url(#nameClip)"><rect class="an sw" x="${nX}" y="${nY}" width="${sweepW}" height="${gridH}" fill="url(#sweepGrad)" opacity="0"/></g>
<text class="${roleCls}" x="${n(centerX)}" y="${nY + gridH + 58}" text-anchor="middle" font-size="21" font-weight="700" fill="${t.text}">${esc(role)}</text>
<text class="${locCls}" x="${n(centerX)}" y="${nY + gridH + 94}" text-anchor="middle" font-size="17" fill="${t.muted}">${roleLine2}</text>`;

  const fullRole = `${config.role}${config.role2 ? ` · ${config.role2}` : ''}`;
  const title = `${config.name} — ${fullRole}, ${config.location}`;
  const svg = await svgCard({
    mode,
    w: W,
    h: H,
    title,
    body,
    anim,
    texts,
    extraCss: sweepCss,
  });
  return { svg, alt: `${config.name} — ${fullRole} from ${config.location}. A contribution-square portrait beside the name ${name} in a pixel grid.` };
}

async function renderAbout(mode) {
  const t = THEMES[mode];
  const W = 1280;
  const H = 350;
  const D = 12;
  const anim = new Anim(D, 10.4, 11.2);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const lines = config.about.slice(0, 4);
  const baseY = 112;
  const lh = 56;
  const graphX = 68;
  const centers = lines.map((_, i) => baseY + i * lh - 7);
  const top = centers[0];
  const bottom = centers[centers.length - 1];
  const lineCls = anim.add('grow', 0.12, 1.3);
  let commitSvg = '';
  lines.forEach((item, i) => {
    const y = baseY + i * lh;
    const t0 = 0.38 + i * 0.28;
    const hash = crypto.createHash('sha1').update(item.message).digest('hex').slice(0, 7);
    const msg = T(item.message);
    const date = T(item.date);
    T(hash);
    const nodeCls = anim.add('pop', +t0.toFixed(3), 0.3);
    const rowCls = anim.add('rise', +(t0 + 0.06).toFixed(3), 0.32);
    const isHead = i === 0;
    const msgX = 200;
    let headSvg = '';
    if (isHead) {
      const headText = T('(HEAD -> main)');
      headSvg = `<text x="${n(msgX + item.message.length * 12 + 14)}" y="${y}" font-size="17" fill="${t.muted}">${esc(headText)}</text>`;
    }
    commitSvg += `<rect class="${nodeCls}" x="${graphX - 7}" y="${y - 14}" width="14" height="14" rx="4" fill="${t.full}"/>
<g class="${rowCls}">
<text x="100" y="${y}" font-size="20" font-weight="700" fill="${t.accent}">${esc(hash)}</text>
<text x="${msgX}" y="${y}" font-size="20" font-weight="${isHead ? 700 : 400}" fill="${t.text}">${esc(msg)}</text>
${headSvg}
<text x="1232" y="${y}" font-size="16" text-anchor="end" fill="${t.muted}">${esc(date)}</text>
</g>
`;
  });

  const titleText = T('git log --graph --oneline --decorate');
  const body = `${cardBg(mode, W, H)}
<circle cx="46" cy="35" r="6" fill="${t.squares[2]}"/><circle cx="66" cy="35" r="6" fill="${t.squares[3]}"/><circle cx="86" cy="35" r="6" fill="${t.squares[4]}"/>
<text x="112" y="40" font-size="14" fill="${t.muted}">${esc(titleText)}</text>
<line x1="24" y1="60" x2="1256" y2="60" stroke="${t.border}" stroke-width="1.5"/>
<rect class="${lineCls}" x="${graphX - 2}" y="${top}" width="4" height="${bottom - top}" rx="2" fill="${t.border}"/>
${commitSvg}`;
  const title = 'About — git log';
  const svg = await svgCard({ mode, w: W, h: H, title, body, anim, texts });
  return {
    svg,
    alt: `About ${config.name} as a git log: ${config.about.map((a) => `${a.message} (${a.date})`).join('; ')}.`,
  };
}

async function renderRecognition(mode) {
  const t = THEMES[mode];
  const rec = config.recognition;
  const W = 1280;
  const H = 250;
  const D = 13;
  const anim = new Anim(D, 11.2, 12.0);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const word = rec.word.toUpperCase();
  const letters = [...word];
  const rows = 7;
  const cols = letters.length * 6 - 1;
  const pitch = 20;
  const cell = 16;
  const gridW = cols * pitch - (pitch - cell);
  const gridH = rows * pitch - (pitch - cell);
  const gx = 48;
  const gy = Math.round((H - gridH) / 2);
  const tx = gx + gridW + 44;

  const rnd = mulberry32(0x4e415341);
  let baseSvg = '';
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const v = rnd();
      const level = v < 0.34 ? 0 : v < 0.64 ? 1 : v < 0.84 ? 2 : v < 0.95 ? 3 : 4;
      const bucket = Math.round(((c + r) * 0.012) / 0.05);
      const cls = anim.add('popdim', +(0.1 + bucket * 0.05).toFixed(3), 0.28, {
        dimStart: 1.05,
        dimDur: 0.3,
        dimTo: 0.16,
      });
      baseSvg += `<rect class="${cls}" opacity="0.16" x="${gx + c * pitch}" y="${gy + r * pitch}" width="${cell}" height="${cell}" rx="4" fill="${t.squares[level]}"/>`;
    }
  }

  let litSvg = '';
  letters.forEach((ch, li) => {
    const pat = PIXEL[ch] ?? PIXEL_FALLBACK;
    for (let rr = 0; rr < 7; rr += 1) {
      for (let cc = 0; cc < 5; cc += 1) {
        if (pat[rr][cc] !== '1') continue;
        const c = li * 6 + cc;
        const r = rr;
        const delay = 0.55 + Math.round((c * 0.03 + r * 0.004) / 0.04) * 0.04;
        const cls = anim.add('pop', +delay.toFixed(3), 0.3);
        litSvg += `<rect class="${cls}" x="${gx + c * pitch}" y="${gy + r * pitch}" width="${cell}" height="${cell}" rx="4" fill="${t.full}"/>`;
      }
    }
  });

  const defs = `<defs><linearGradient id="recSweepGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="${t.sweep}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="recClip"><rect x="${gx}" y="${gy}" width="${gridW}" height="${gridH}" rx="6"/></clipPath></defs>`;
  const sweepCss = `@keyframes recsweep{0%,6.9%{opacity:0;transform:translateX(-120px)}8.4%{opacity:1}15%{opacity:1;transform:translateX(${gridW + 6}px)}16.2%,100%{opacity:0;transform:translateX(${gridW + 6}px)}}.sw2{animation:recsweep ${D}s cubic-bezier(.3,.7,.3,1) infinite both;transform-box:fill-box;transform-origin:center}`;

  const eyebrow = T(rec.eyebrow);
  const dateLabel = T(rec.dateLabel);
  const title = T(rec.title);
  const issuer = T(rec.issuer);
  const descLines = wrapText(rec.description, 74).slice(0, 2);
  const cta = T(rec.cta);

  const eyebrowCls = anim.add('fade', 0.15, 0.3);
  const dateCls = anim.add('fade', 0.25, 0.3);
  const titleCls = anim.add('rise', 1.05, 0.4);
  const issuerCls = anim.add('rise', 1.2, 0.35);
  const ctaCls = anim.add('fade', 1.72, 0.35);

  let descSvg = '';
  descLines.forEach((line, i) => {
    T(line);
    const cls = anim.add('rise', +(1.38 + i * 0.12).toFixed(3), 0.32);
    descSvg += `<text class="${cls}" x="${tx}" y="${168 + i * 22}" font-size="15" fill="${t.muted}">${esc(line)}</text>\n`;
  });

  const body = `${defs}
${cardBg(mode, W, H)}
<g>${baseSvg}</g>
<g>${litSvg}</g>
<g clip-path="url(#recClip)"><rect class="an sw2" x="${gx}" y="${gy}" width="110" height="${gridH}" fill="url(#recSweepGrad)" opacity="0"/></g>
<text class="${eyebrowCls}" x="${tx}" y="58" font-size="13" font-weight="700" letter-spacing="1.5" fill="${t.muted}">${esc(eyebrow)}</text>
<text class="${dateCls}" x="1232" y="58" text-anchor="end" font-size="13" fill="${t.muted}">${esc(dateLabel)}</text>
<text class="${titleCls}" x="${tx}" y="104" font-size="28" font-weight="700" fill="${t.text}">${esc(title)}</text>
<text class="${issuerCls}" x="${tx}" y="136" font-size="15" fill="${t.muted}">${esc(issuer)}</text>
${descSvg}
<text class="${ctaCls}" x="${tx}" y="224" font-size="14" font-weight="700" fill="${t.accent}">${esc(cta)}</text>`;
  const svg = await svgCard({
    mode,
    w: W,
    h: H,
    title: rec.title,
    body,
    anim,
    texts,
    extraCss: sweepCss,
  });
  return {
    svg,
    alt: `${rec.title} — ${rec.issuer}, ${rec.dateLabel}. ${rec.description} ${rec.cta.replace(' →', '')} (PDF).`,
  };
}

function iconSvg(iconName, t) {
  const key = `si${iconName[0].toUpperCase()}${iconName.slice(1)}`;
  const icon = simpleIcons[key];
  if (icon) return `<path d="${icon.path}" fill="${t.accent}"/>`;
  return '';
}

function customStackIcon(icon, t) {
  const stroke = `fill="none" stroke="${t.accent}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"`;
  if (icon === 'nmap') {
    return `<circle cx="12" cy="12" r="8.5" ${stroke}/><path d="M12 1.2v4.6M12 18.2v4.6M1.2 12h4.6M18.2 12h4.6" ${stroke}/><circle cx="12" cy="12" r="2.1" fill="${t.accent}"/>`;
  }
  if (icon === 'semgrep') {
    return `<circle cx="10.5" cy="10.5" r="6.6" ${stroke}/><path d="M15.4 15.4L21 21" ${stroke}/><path d="M8.4 8.7l-2 1.9 2 1.9M12.4 8.7l2 1.9-2 1.9" fill="none" stroke="${t.accent}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (icon === 'mobsf') {
    return `<rect x="7" y="2.4" width="10" height="19.2" rx="2.4" ${stroke}/><path d="M10.6 18.4h2.8M9.4 11.4l1.8 1.8 3.4-3.7" ${stroke}/>`;
  }
  if (icon === 'defectdojo') {
    return `<circle cx="12" cy="13.2" r="5.2" ${stroke}/><path d="M12 8v10.4M8.4 9.2L7 6.4M15.6 9.2L17 6.4M6.8 11.6L3.6 10.4M17.2 11.6l3.2-1.2M6.8 15H3.4M17.2 15h3.4M8.8 17.8l-2.2 2.2M15.2 17.8l2.2 2.2" ${stroke}/>`;
  }
  if (icon === 'gitleaks') {
    return `<rect x="5.2" y="10.4" width="13.6" height="10.2" rx="2.4" ${stroke}/><path d="M8.2 10.4V7.9a3.8 3.8 0 0 1 7.6 0v2.5" ${stroke}/><circle cx="12" cy="15" r="1.3" fill="${t.accent}"/><path d="M12 15.8v2.1" ${stroke}/>`;
  }
  if (icon === 'cyclonedx') {
    return `<path d="M12 2.6l8.2 4.4v10l-8.2 4.4-8.2-4.4v-10z" ${stroke}/><path d="M3.8 7l8.2 4.5L20.2 7M12 11.5v9.9" ${stroke}/>`;
  }
  if (icon === 'sigstore') {
    return `<circle cx="12" cy="9.6" r="6" ${stroke}/><path d="M9.2 9.7l2 2 3.7-3.9" ${stroke}/><path d="M8.5 14.8l-1.5 5.6 5-2.4 5 2.4-1.5-5.6" ${stroke}/>`;
  }
  if (icon === 'frida') {
    return `<rect x="6.6" y="2.2" width="10.8" height="19.6" rx="2.4" ${stroke}/><path d="M12 6.8v4.5a2 2 0 0 0 2 2h1.7" ${stroke}/><circle cx="12" cy="6.8" r="1.1" fill="${t.accent}"/>`;
  }
  return '';
}

async function renderStack(mode) {
  const t = THEMES[mode];
  const W = 1280;
  const tileW = 108;
  const tileH = 108;
  const tileGap = 12;
  const rowGap = 14;
  const cols = 8;
  const padX = 44;
  const tilesTop = 68;
  const tilesAreaW = cols * tileW + (cols - 1) * tileGap;
  const tilesX = W - padX - tilesAreaW;
  const totalTools = config.stackGroups.reduce((s, g) => s + g.tools.length, 0);
  const rows = config.stackGroups.reduce((s, g) => s + Math.ceil(g.tools.length / cols), 0);
  const H = tilesTop + rows * tileH + (rows - 1) * rowGap + 34;
  const D = 12;
  const anim = new Anim(D, 10.4, 11.2);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const heading = T('STACK');
  const summary = T(`${totalTools} tools · ${config.stackGroups.length} roles`);
  let startRow = 0;
  let idx = 0;
  let colsSvg = '';
  config.stackGroups.slice(0, 4).forEach((group, gi) => {
    const groupRows = Math.ceil(group.tools.length / cols);
    const rowY = tilesTop + startRow * (tileH + rowGap);
    const headerCls = anim.add('rise', +(0.12 + gi * 0.06).toFixed(3), 0.35);
    const role = T(group.role);
    const note = T(group.note);
    colsSvg += `<g class="${headerCls}">
<rect x="${padX}" y="${rowY + 39}" width="10" height="10" rx="2" fill="${t.accent}"/>
<text x="${padX + 18}" y="${rowY + 50}" font-size="15" font-weight="700" letter-spacing="0.3" fill="${t.accent}">${esc(role)}</text>
<text x="${padX}" y="${rowY + 72}" font-size="11" fill="${t.muted}">${esc(note)}</text>
</g>
`;
    group.tools.forEach((item, ti) => {
      const r = Math.floor(ti / cols);
      const c = ti % cols;
      const x = tilesX + c * (tileW + tileGap);
      const y = rowY + r * (tileH + tileGap);
      const t0 = 0.3 + idx * 0.045;
      const cls = anim.add('flip', +t0.toFixed(3), 0.45);
      const name = T(item.name);
      const iconCls = anim.add('pop', +(t0 + 0.12).toFixed(3), 0.3);
      const custom = customStackIcon(item.icon, t);
      const logo = `<g transform="translate(${n(x + 36)},${n(y + 22)}) scale(1.5)"><g class="${iconCls}">${custom || iconSvg(item.icon, t)}</g></g>`;
      colsSvg += `<g class="${cls}">
<rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="14" fill="${t.tileBg}" stroke="${t.border}" stroke-width="1.5"/>
${logo}
<text x="${n(x + tileW / 2)}" y="${y + 90}" text-anchor="middle" font-size="12" font-weight="700" fill="${t.text}">${esc(name)}</text>
</g>
`;
      idx += 1;
    });
    startRow += groupRows;
  });
  const body = `${cardBg(mode, W, H)}
<text x="${padX}" y="42" font-size="13" font-weight="700" letter-spacing="1.5" fill="${t.muted}">${esc(heading)}</text>
<text x="${W - padX}" y="42" text-anchor="end" font-size="12" fill="${t.muted}">${esc(summary)}</text>
${colsSvg}`;
  const svg = await svgCard({ mode, w: W, h: H, title: 'Stack by role', body, anim, texts });
  const altStack = config.stackGroups
    .map((g) => `${g.role}: ${g.tools.map((x) => x.name).join(', ')}`)
    .join('. ');
  return { svg, alt: `Stack by role — ${altStack}.` };
}

function followersLabel(rawData) {
  return `${fmt(rawData.followers)} followers`;
}

async function renderStats(mode, rawData) {
  const t = THEMES[mode];
  const W = 630;
  const H = 390;
  const D = 12;
  const anim = new Anim(D, 10.3, 11.1);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const heading = T('GITHUB STATS');
  const values = [
    { label: 'commits', value: rawData.contributions.commits },
    { label: 'PRs', value: rawData.contributions.pullRequests },
    { label: 'issues', value: rawData.contributions.issues },
    { label: 'stars', value: rawData.stars },
    { label: 'repos', value: rawData.repos },
  ];
  values.forEach((v) => {
    T(fmt(v.value));
    T(v.label);
  });

  let topRight = '';
  if (sample) {
    const pill = samplePill(t, W - 36, 'Sample data');
    T('Sample data');
    topRight = pill.svg;
  } else {
    const fl = T(followersLabel(rawData));
    topRight = `<text x="${W - 36}" y="46" text-anchor="end" font-size="13" fill="${t.muted}">${esc(fl)}</text>`;
  }

  const baseline = 326;
  const maxBlocks = 12;
  const blockW = 56;
  const blockH = 12;
  const blockGap = 5;
  const areaL = 36;
  const areaR = W - 36;
  const colW = (areaR - areaL) / values.length;
  const maxVal = Math.max(...values.map((v) => v.value), 1);

  let towers = '';
  values.forEach((v, i) => {
    const cx = Math.round(areaL + colW * (i + 0.5));
    const t0 = 0.35 + i * 0.14;
    const blocks =
      v.value <= 0 ? 0 : Math.max(1, Math.round((maxBlocks * Math.log10(1 + v.value)) / Math.log10(1 + maxVal)));
    for (let j = 0; j < blocks; j += 1) {
      const y = baseline - (j + 1) * blockH - j * blockGap;
      const cls = anim.add('drop', +(t0 + j * 0.035).toFixed(3), 0.34);
      towers += `<rect class="${cls}" x="${cx - blockW / 2}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${t.full}"/>\n`;
    }
    const topY = blocks > 0 ? baseline - blocks * blockH - (blocks - 1) * blockGap : baseline;
    const numCls = anim.add('rise', +(t0 + blocks * 0.035 + 0.1).toFixed(3), 0.28);
    const labelCls = anim.add('fade', +(0.2 + i * 0.05).toFixed(3), 0.3);
    towers += `<text class="${numCls}" x="${cx}" y="${topY - 12}" text-anchor="middle" font-size="24" font-weight="700" fill="${t.text}">${esc(fmt(v.value))}</text>\n`;
    towers += `<text class="${labelCls}" x="${cx}" y="${baseline + 28}" text-anchor="middle" font-size="13" fill="${t.muted}">${esc(v.label)}</text>\n`;
  });

  const body = `${cardBg(mode, W, H)}
<text x="36" y="46" font-size="13" font-weight="700" letter-spacing="1.5" fill="${t.muted}">${esc(heading)}</text>
${topRight}
<line x1="${areaL}" y1="${baseline}" x2="${areaR}" y2="${baseline}" stroke="${t.border}" stroke-width="1.5"/>
${towers}`;
  const svg = await svgCard({ mode, w: W, h: H, title: 'GitHub stats', body, anim, texts });
  return {
    svg,
    alt: `${sample ? 'Sample ' : ''}GitHub stats: ${fmt(values[0].value)} commits, ${fmt(values[1].value)} pull requests, ${fmt(values[2].value)} issues, ${fmt(values[3].value)} stars, ${fmt(values[4].value)} repos.`,
  };
}

async function renderLanguages(mode, rawData, langEntries) {
  const t = THEMES[mode];
  const W = 630;
  const H = 390;
  const D = 12;
  const anim = new Anim(D, 10.4, 11.2);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const heading = T('LANGUAGES');

  let topRight = '';
  if (sample) {
    const pill = samplePill(t, W - 36, 'Sample data');
    T('Sample data');
    topRight = pill.svg;
  }

  const colors = [];
  langEntries.forEach((l) => {
    for (let k = 0; k < l.squares; k += 1) colors.push(t.lang[l.colorIndex % t.lang.length]);
  });
  while (colors.length < 100) colors.push(t.squares[0]);

  const gx = 40;
  const gy = 84;
  const pitch = 25;
  const cell = 21;
  let gridBase = '';
  let gridFill = '';
  for (let k = 0; k < 100; k += 1) {
    const col = k % 10;
    const row = Math.floor(k / 10);
    const x = gx + col * pitch;
    const y = gy + row * pitch;
    gridBase += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${t.squares[0]}"/>`;
    const cls = anim.add('pop', +(0.25 + k * 0.02).toFixed(3), 0.24);
    gridFill += `<rect class="${cls}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${colors[k]}"/>`;
  }

  let legend = '';
  let cumulative = 0;
  langEntries.forEach((l, i) => {
    const yText = 112 + i * 36;
    const cls = anim.add('rise', +(0.35 + cumulative * 0.02 + 0.08).toFixed(3), 0.3);
    const pct = `${l.pct.toFixed(1)}%`;
    const name = T(l.name);
    T(pct);
    legend += `<g class="${cls}">
<rect x="322" y="${yText - 14}" width="15" height="15" rx="3" fill="${t.lang[l.colorIndex % t.lang.length]}"/>
<text x="348" y="${yText}" font-size="15" fill="${t.text}">${esc(name)}</text>
<text x="594" y="${yText}" text-anchor="end" font-size="14" fill="${t.muted}">${esc(pct)}</text>
</g>
`;
    cumulative += l.squares;
  });

  const body = `${cardBg(mode, W, H)}
<text x="36" y="46" font-size="13" font-weight="700" letter-spacing="1.5" fill="${t.muted}">${esc(heading)}</text>
${topRight}
${gridBase}
${gridFill}
${legend}`;
  const svg = await svgCard({ mode, w: W, h: H, title: 'Most used languages', body, anim, texts });
  return {
    svg,
    alt: `${sample ? 'Sample ' : ''}Most used languages: ${langEntries.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(', ')}.`,
  };
}

async function renderStreak(mode, rawData, streaks) {
  const t = THEMES[mode];
  const W = 1280;
  const H = 370;
  const D = 12;
  const anim = new Anim(D, 10.3, 11.1);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const weeks = rawData.contributions.weeks;
  const days = weeks.flat();
  const th = levelThresholds(days);
  const heading = T('CONTRIBUTIONS');

  let topRight = '';
  if (sample) {
    const pill = samplePill(t, W - 44, 'Sample data');
    T('Sample data');
    topRight = pill.svg;
  }

  const x0 = 44;
  const y0 = 118;
  const pitch = 17;
  const cell = 14;

  let months = '';
  weeks.forEach((week, wi) => {
    for (const d of week) {
      if (d.date.slice(8) === '01') {
        const label = T(MONTHS[Number(d.date.slice(5, 7)) - 1]);
        months += `<text x="${x0 + wi * pitch}" y="104" font-size="11" fill="${t.muted}">${esc(label)}</text>`;
        break;
      }
    }
  });

  let cells = '';
  weeks.forEach((week, wi) => {
    week.forEach((d) => {
      const lvl = levelOf(d.count, th);
      const bucket = Math.round((wi * 0.022 + d.weekday * 0.004) / 0.05);
      const cls = anim.add('pop', +(0.2 + bucket * 0.05).toFixed(3), 0.25);
      cells += `<rect class="${cls}" x="${x0 + wi * pitch}" y="${y0 + d.weekday * pitch}" width="${cell}" height="${cell}" rx="3" fill="${t.squares[lvl]}"/>\n`;
    });
  });

  const longest = streaks.longest;
  let overlays = '';
  if (longest.len > 0) {
    const streakDays = streaks.sorted.filter(
      (d) => d.count > 0 && d.date >= longest.start && d.date <= longest.end,
    );
    const step = Math.min(0.05, 2.4 / Math.max(streakDays.length, 1));
    const indexByDate = new Map();
    streakDays.forEach((d, k) => indexByDate.set(d.date, k));
    weeks.forEach((week, wi) => {
      week.forEach((d) => {
        if (!indexByDate.has(d.date)) return;
        const k = indexByDate.get(d.date);
        const delay = 1.9 + Math.round((k * step) / 0.02) * 0.02;
        const cls = anim.add('pop', +delay.toFixed(3), 0.25);
        overlays += `<rect class="${cls}" x="${x0 + wi * pitch}" y="${y0 + d.weekday * pitch}" width="${cell}" height="${cell}" rx="3" fill="${t.accent}" stroke="${t.streakStroke}" stroke-width="1.2"/>\n`;
      });
    });
  }

  const legendY = 296;
  const less = T('Less');
  const more = T('More');
  let legendSquares = '';
  for (let i = 0; i < 5; i += 1) {
    legendSquares += `<rect x="${90 + i * 19}" y="${legendY - 11}" width="15" height="15" rx="3" fill="${t.squares[i]}"/>`;
  }

  const total = rawData.contributions.total;
  const range = `${days[0].date} … ${days[days.length - 1].date}`;
  const totalLabel = T('TOTAL CONTRIBUTIONS');
  const totalVal = T(fmt(total));
  const totalSub = T(fmtRange(days[0].date, days[days.length - 1].date));
  const curLabel = T('CURRENT STREAK');
  const curVal = T(`${fmt(streaks.current.len)} day${streaks.current.len === 1 ? '' : 's'}`);
  const curSub = T(streaks.current.len ? fmtRange(streaks.current.start, streaks.current.end) : '—');
  const lonLabel = T('LONGEST STREAK');
  const lonVal = T(`${fmt(longest.len)} day${longest.len === 1 ? '' : 's'}`);
  const lonSub = T(longest.len ? fmtRange(longest.start, longest.end) : '—');

  const s1 = anim.add('rise', 0.55, 0.35);
  const s2 = anim.add('rise', 0.78, 0.35);
  const s3 = anim.add('rise', 1.01, 0.35);

  const body = `${cardBg(mode, W, H)}
<text x="${x0}" y="48" font-size="13" font-weight="700" letter-spacing="1.5" fill="${t.muted}">${esc(heading)}</text>
${topRight}
${months}
${cells}
${overlays}
<text x="${x0}" y="${legendY}" font-size="11" fill="${t.muted}">${esc(less)}</text>
${legendSquares}
<text x="192" y="${legendY}" font-size="11" fill="${t.muted}">${esc(more)}</text>
<line x1="960" y1="76" x2="960" y2="316" stroke="${t.border}" stroke-width="1.5"/>
<g class="${s1}">
<text x="986" y="84" font-size="11" font-weight="700" letter-spacing="1" fill="${t.muted}">${esc(totalLabel)}</text>
<text x="986" y="122" font-size="30" font-weight="700" fill="${t.text}">${esc(totalVal)}</text>
<text x="986" y="144" font-size="11" fill="${t.muted}">${esc(totalSub)}</text>
</g>
<g class="${s2}">
<text x="986" y="184" font-size="11" font-weight="700" letter-spacing="1" fill="${t.muted}">${esc(curLabel)}</text>
<text x="986" y="222" font-size="30" font-weight="700" fill="${t.text}">${esc(curVal)}</text>
<text x="986" y="244" font-size="11" fill="${t.muted}">${esc(curSub)}</text>
</g>
<g class="${s3}">
<text x="986" y="284" font-size="11" font-weight="700" letter-spacing="1" fill="${t.muted}">${esc(lonLabel)}</text>
<text x="986" y="322" font-size="30" font-weight="700" fill="${t.text}">${esc(lonVal)}</text>
<text x="986" y="344" font-size="11" fill="${t.muted}">${esc(lonSub)}</text>
</g>`;
  const svg = await svgCard({ mode, w: W, h: H, title: 'Contributions', body, anim, texts });
  return {
    svg,
    alt: `${sample ? 'Sample ' : ''}Contribution graph: ${fmt(total)} contributions, current streak ${streaks.current.len} days, longest streak ${longest.len} days.`,
  };
}

async function renderProjectsHead(mode) {
  const t = THEMES[mode];
  const W = 1280;
  const H = 150;
  const D = 12;
  const anim = new Anim(D, 10.4, 11.2);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const levels = [
    [1, 2, 3],
    [2, 3, 4],
    [3, 4, 4],
  ];
  let icon = '';
  let idx = 0;
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      const cls = anim.add('pop', +(0.15 + idx * 0.05).toFixed(3), 0.3);
      icon += `<rect class="${cls}" x="${48 + c * 19}" y="${48 + r * 19}" width="15" height="15" rx="3" fill="${t.squares[levels[r][c]]}"/>`;
      idx += 1;
    }
  }
  const heading = T('PROJECTS');
  const sub = T('selected work · open source');
  const clsTitle = anim.add('rise', 0.3, 0.4);
  const clsSub = anim.add('fade', 0.5, 0.35);
  const body = `${cardBg(mode, W, H)}
${icon}
<text class="${clsTitle}" x="124" y="88" font-size="36" font-weight="700" letter-spacing="1" fill="${t.text}">${esc(heading)}</text>
<text class="${clsSub}" x="1232" y="88" text-anchor="end" font-size="14" fill="${t.muted}">${esc(sub)}</text>`;
  const svg = await svgCard({ mode, w: W, h: H, title: 'Projects', body, anim, texts });
  return { svg, alt: 'Projects — selected work and open source repositories.' };
}

async function renderProject(mode, project, idx) {
  const t = THEMES[mode];
  const W = 630;
  const H = 240;
  const D = 12;
  const anim = new Anim(D, 10.4, 11.2);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const name = T(project.name);
  const number = T(String(idx + 1).padStart(2, '0'));
  const nameCls = anim.add('pop', 0.2, 0.35);
  const numCls = anim.add('fade', 0.25, 0.3);
  const descLines = wrapText(project.description, 60);
  let desc = '';
  descLines.slice(0, 2).forEach((line, i) => {
    T(line);
    const cls = anim.add('rise', +(0.32 + i * 0.08).toFixed(3), 0.3);
    desc += `<text class="${cls}" x="32" y="${108 + i * 24}" font-size="15" fill="${t.muted}">${esc(line)}</text>\n`;
  });

  const lang = T(project.language);
  const langCls = anim.add('rise', 0.58, 0.3);
  let tags = '';
  let cursor = 598;
  const tagsReversed = [...project.tags].reverse();
  tagsReversed.forEach((tag, i) => {
    const tw = Math.ceil(tag.length * 7.2) + 22;
    const x = cursor - tw;
    cursor = x - 8;
    const tagText = T(tag);
    const cls = anim.add('rise', +(0.64 + (tagsReversed.length - 1 - i) * 0.06).toFixed(3), 0.3);
    tags += `<g class="${cls}">
<rect x="${x}" y="176" width="${tw}" height="28" rx="14" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1.2"/>
<text x="${n(x + tw / 2)}" y="195" text-anchor="middle" font-size="12" fill="${t.muted}">${esc(tagText)}</text>
</g>
`;
  });

  const body = `${cardBg(mode, W, H, 18)}
<g class="${nameCls}">
<rect x="32" y="44" width="12" height="12" rx="3" fill="${t.accent}"/>
<text x="54" y="62" font-size="24" font-weight="700" fill="${t.text}">${esc(name)}</text>
</g>
<text class="${numCls}" x="598" y="52" text-anchor="end" font-size="13" fill="${t.muted}">${esc(number)}</text>
${desc}
<g class="${langCls}">
<circle cx="38" cy="190" r="6" fill="${t.accent}"/>
<text x="52" y="195" font-size="15" fill="${t.text}">${esc(lang)}</text>
</g>
${tags}`;
  const svg = await svgCard({ mode, w: W, h: H, title: `${project.name} — ${project.language}`, body, anim, texts });
  return {
    svg,
    alt: `${project.name} — ${project.description} Main language: ${project.language}. Tags: ${project.tags.join(', ')}.`,
  };
}

function customLinkIcon(icon, t) {
  if (icon === 'linkedin') {
    return `<rect x="2.2" y="2.2" width="19.6" height="19.6" rx="4.5" fill="none" stroke="${t.accent}" stroke-width="2"/><circle cx="7.3" cy="7.4" r="1.25" fill="${t.accent}"/><path d="M7.3 10.6v6.3" fill="none" stroke="${t.accent}" stroke-width="2" stroke-linecap="round"/><path d="M11.4 16.9v-6.3M11.4 13.6c0-1.7 1.2-3 3-3s3 1.3 3 3v3.3" fill="none" stroke="${t.accent}" stroke-width="2" stroke-linecap="round"/>`;
  }
  if (icon === 'email') {
    return `<rect x="2.2" y="4.6" width="19.6" height="14.8" rx="3" fill="none" stroke="${t.accent}" stroke-width="2"/><path d="M3.4 6.6l8.6 6.6 8.6-6.6" fill="none" stroke="${t.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return '';
}

async function renderLink(mode, link) {
  const t = THEMES[mode];
  const W = 300;
  const H = 116;
  const D = 11;
  const anim = new Anim(D, 9.6, 10.3);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const tileCls = anim.add('pop', 0.1, 0.35);
  const iconCls = anim.add('pop', 0.22, 0.3);
  const labelCls = anim.add('rise', 0.3, 0.3);
  const label = T(link.label);
  let icon;
  if (link.icon === 'linkedin' || link.icon === 'email') {
    icon = `<g transform="translate(33,45) scale(1.0833)"><g class="${iconCls}">${customLinkIcon(link.icon, t)}</g></g>`;
  } else {
    icon = `<g transform="translate(33,45) scale(1.0833)"><g class="${iconCls}">${iconSvg(link.icon, t)}</g></g>`;
  }
  const body = `${cardBg(mode, W, H, 18)}
<rect class="${tileCls}" x="22" y="34" width="48" height="48" rx="12" fill="${t.squares[0]}" stroke="${t.border}" stroke-width="1.5"/>
${icon}
<text class="${labelCls}" x="86" y="67" font-size="18" font-weight="700" fill="${t.text}">${esc(label)}</text>`;
  const svg = await svgCard({ mode, w: W, h: H, title: link.label, body, anim, texts });
  return { svg, alt: `${link.label}: ${link.url}` };
}

async function renderFooter(mode) {
  const t = THEMES[mode];
  const W = 1280;
  const H = 190;
  const D = 12;
  const anim = new Anim(D, 10.4, 11.2);
  const texts = [];
  const T = (s) => {
    texts.push(String(s));
    return s;
  };
  const line = T('$ git push origin main');
  const done = T('Everything up-to-date');
  const lineCls = anim.add('rise', 0.1, 0.35);
  const doneCls = anim.add('rise', 1.95, 0.35);
  const count = 46;
  const size = 20;
  const gap = 5;
  const x0 = 48;
  const y0 = 88;
  let bar = '';
  for (let k = 0; k < count; k += 1) {
    const x = x0 + k * (size + gap);
    bar += `<rect x="${x}" y="${y0}" width="${size}" height="${size}" rx="4" fill="${t.squares[0]}"/>`;
    const cls = anim.add('pop', +(0.35 + k * 0.028).toFixed(3), 0.22);
    bar += `<rect class="${cls}" x="${x}" y="${y0}" width="${size}" height="${size}" rx="4" fill="${t.accent}"/>`;
  }
  const body = `${cardBg(mode, W, H)}
<text class="${lineCls}" x="48" y="64" font-size="22" fill="${t.text}"><tspan fill="${t.accent}">$</tspan><tspan font-weight="700"> git push origin main</tspan></text>
${bar}
<g class="${doneCls}">
<rect x="48" y="141" width="10" height="10" rx="2" fill="${t.accent}"/>
<text x="66" y="152" font-size="20" font-weight="700" fill="${t.text}">${esc(done)}</text>
</g>`;
  const svg = await svgCard({ mode, w: W, h: H, title: 'git push origin main', body, anim, texts });
  return { svg, alt: 'git push origin main — a bar of squares fills up — Everything up-to-date.' };
}

async function main() {
  await mkdir(cardsDir, { recursive: true });
  const rawData = github ?? sampleData();
  const days = rawData.contributions.weeks.flat();
  const streaks = calcStreaks(days);
  const langEntries = buildLanguages(rawData.languages);
  const photoGrid = await loadPhotoGrid();

  const outputs = new Map();
  const cardJobs = [
    ['header', (mode) => renderHeader(mode, photoGrid)],
    ['about', (mode) => renderAbout(mode)],
    ['recognition', (mode) => renderRecognition(mode)],
    ['stack', (mode) => renderStack(mode)],
    ['stats', (mode) => renderStats(mode, rawData)],
    ['languages', (mode) => renderLanguages(mode, rawData, langEntries)],
    ['streak', (mode) => renderStreak(mode, rawData, streaks)],
    ['projects-head', (mode) => renderProjectsHead(mode)],
    ...config.projects.map((p, i) => [`project-${p.slug}`, (mode) => renderProject(mode, p, i)]),
    ...config.links.map((l) => [`link-${l.icon}`, (mode) => renderLink(mode, l)]),
    ['footer', (mode) => renderFooter(mode)],
  ];

  for (const [name, job] of cardJobs) {
    for (const mode of ['light', 'dark']) {
      const out = await job(mode);
      outputs.set(`${name}-${mode}`, out);
      await writeFile(path.join(cardsDir, `${name}-${mode}.svg`), out.svg, 'utf8');
    }
  }

  const alt = (name) => outputs.get(`${name}-light`).alt;
  const full = (name, url = null) => ({
    type: 'full',
    cards: [{ name, alt: alt(name), ...(url ? { url } : {}) }],
  });
  const pair = (cards) => ({ type: 'pair', cards });
  const projectCards = config.projects.map((p) => ({
    name: `project-${p.slug}`,
    alt: alt(`project-${p.slug}`),
    url: p.url,
  }));
  const linkCards = config.links.map((l) => ({
    name: `link-${l.icon}`,
    alt: alt(`link-${l.icon}`),
    url: l.url,
  }));

  const items = [
    full('header'),
    full('about'),
    full('recognition', config.recognition.url),
    full('stack'),
    pair([
      { name: 'stats', alt: alt('stats') },
      { name: 'languages', alt: alt('languages') },
    ]),
    full('streak'),
    full('projects-head'),
    pair(projectCards.slice(0, 2)),
    pair(projectCards.slice(2, 4)),
    { type: 'links', cards: linkCards },
    full('footer'),
  ];

  const pic = (name, altText, width) =>
    `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img alt="${esc(altText)}" src="profile/cards/${name}-light.svg" width="${width}"></picture>`;

  const linkedPic = (url, name, altText, width) =>
    `<a href="${esc(url)}">${pic(name, altText, width)}</a>`;

  const readmeParts = items.map((item) => {
    if (item.type === 'full') {
      const c = item.cards[0];
      return c.url ? linkedPic(c.url, c.name, c.alt, '100%') : pic(c.name, c.alt, '100%');
    }
    if (item.type === 'pair') {
      return item.cards
        .map((c) => (c.url ? linkedPic(c.url, c.name, c.alt, '49%') : pic(c.name, c.alt, '49%')))
        .join(' ');
    }
    return item.cards.map((c) => linkedPic(c.url, c.name, c.alt, '23%')).join(' ');
  });

  const readme = `<!-- Generated by profile/render.mjs — edit profile/config.json instead. -->\n\n${readmeParts.join('\n\n')}\n`;
  await writeFile(path.join(root, 'README.md'), readme, 'utf8');

  const previewColumn = (mode) => {
    const parts = items.map((item) => {
      if (item.type === 'full') {
        const c = item.cards[0];
        const img = `<img class="full" src="cards/${c.name}-${mode}.svg" alt="${esc(c.alt)}">`;
        return c.url
          ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${img}</a>`
          : img;
      }
      if (item.type === 'pair') {
        const imgs = item.cards
          .map((c) => `<img src="cards/${c.name}-${mode}.svg" alt="${esc(c.alt)}">`)
          .join('\n    ');
        return `<div class="pair">\n    ${imgs}\n  </div>`;
      }
      const imgs = item.cards
        .map((c) => `<img src="cards/${c.name}-${mode}.svg" alt="${esc(c.alt)}">`)
        .join('\n    ');
      return `<div class="links">\n    ${imgs}\n  </div>`;
    });
    return parts.join('\n  ');
  };

  const preview = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(config.name)} — GitHub README preview</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px 32px 60px; background: #d9d9d9; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  h1 { font-size: 16px; margin: 0 0 16px; color: #222; font-weight: 600; }
  .wrap { display: flex; gap: 32px; align-items: flex-start; overflow-x: auto; }
  .col { flex: 0 0 896px; width: 896px; }
  .col h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 1px; color: #444; margin: 0 0 10px; }
  .sheet { width: 896px; padding: 24px 20px; border-radius: 8px; }
  .sheet.light { background: #ffffff; }
  .sheet.dark { background: #0d1117; }
  img { display: block; max-width: 100%; height: auto; }
  img.full { width: 100%; margin: 0 0 16px; }
  .pair, .links { display: flex; justify-content: space-between; margin: 0 0 16px; }
  .pair img { width: 49%; }
  .links img { width: 23%; }
  .sheet.light a, .sheet.dark a { text-decoration: none; }
</style>
</head>
<body>
<h1>GitHub README preview — width 896px (light / dark)${sample ? ' · SAMPLE DATA' : ''}</h1>
<div class="wrap">
  <div class="col"><h2>Light</h2><div class="sheet light">
  ${previewColumn('light')}
  </div></div>
  <div class="col"><h2>Dark</h2><div class="sheet dark">
  ${previewColumn('dark')}
  </div></div>
</div>
</body>
</html>
`;
  await writeFile(path.join(here, 'preview.html'), preview, 'utf8');

  console.log(
    `Rendered ${cardJobs.length} cards x2 (light/dark) into profile/cards/ ${sample ? 'using SAMPLE data' : `using live data from ${rawData.fetchedAt}`}. Wrote README.md and profile/preview.html.`,
  );
}

await main();
