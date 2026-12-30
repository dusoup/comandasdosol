import { html, render, useEffect, useLayoutEffect, useRef, useState } from './lib/preact.js';
import qrcode from './lib/qrcode.js';

export const brl = c => 'R$ ' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const hhmm = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const mins = ms => { const m = Math.max(0, Math.floor(ms / 60e3)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
export const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

export const toasts = {
  list: [], subs: new Set(), sub(f) { this.subs.add(f); return () => this.subs.delete(f); },
  emit() { for (const f of this.subs) f(); }, drop(id) { this.list = this.list.filter(t => t.id !== id); this.emit(); },
};
export function toast(text, kind = '', undo) {
  const id = Math.random(); toasts.list = [{ id, text, kind, undo }]; toasts.emit();
  setTimeout(() => toasts.drop(id), undo ? 6000 : 3800);
}
export const go = fn => { try { fn(); return true; } catch (e) { toast(e.message, 'bad'); return false; } };

let audio;
const wake = () => { try { audio ||= new AudioContext(); if (audio.state === 'suspended') audio.resume(); } catch { /* sem som */ } };
addEventListener('pointerdown', wake);
export function beep(n) {
  if (!audio) return;
  for (let k = 0; k < n; k++) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + k * 0.22;
    o.frequency.value = k % 2 ? 1175 : 880; g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2);
  }
}

const P = {
  back: 'M15 5l-7 7 7 7', check: 'M5 12.5l4.5 4.5L19 7', plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4.5 4.5', x: 'M6 6l12 12M18 6L6 18',
  table: 'M3 9h18M5 9l-1 10M19 9l1 10M8 9V5h8v4', pot: 'M4 10h16v6a4 4 0 01-4 4H8a4 4 0 01-4-4zM2 12h2M20 12h2M9 6c0-1 1-1 1-2M14 6c0-1 1-1 1-2', glass: 'M6 4h12l-6 8zM12 12v7M8 20h8',
  bell: 'M4 17h16M6 17a6 6 0 0112 0M12 11V8M10 8h4M4 20h16', cash: 'M3 7h18v11H3zM12 10a2.5 2.5 0 100 5 2.5 2.5 0 000-5M6 10v0M18 15v0', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', off: 'M12 4a8 8 0 100 16 8 8 0 000-16zM6.5 6.5l11 11',
  repeat: 'M4 11a6 6 0 016-6h8M15 2l3 3-3 3M20 13a6 6 0 01-6 6H6M9 22l-3-3 3-3', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', cam: 'M4 8h4l2-3h4l2 3h4v11H4zM12 10.5a3 3 0 100 6 3 3 0 000-6', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
};
export const Ico = ({ n }) => html`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d=${P[n]} /></svg>`;
// A demonstração traz as imagens da base num arquivo só.
export const pic = s => globalThis.COMANDA_IMG?.[s] || s;
export const Img = ({ src, name }) => (src ? html`<img class="pi" src=${pic(src)} alt="" loading="lazy" />` : html`<span class="pi none" aria-hidden="true">${(name || '?')[0].toUpperCase()}</span>`);
export const Field = ({ label, hint, children }) => html`<label class="field"><span>${label}</span>${children}${hint && html`<small>${hint}</small>`}</label>`;
export const Seg = ({ v, set, o }) => html`<div class="seg">${Object.entries(o).map(([k, n]) => html`<button type="button" class=${k === v ? 'on' : ''} aria-pressed=${k === v} onClick=${() => set(k)}>${n}</button>`)}</div>`;
export const Toggle = ({ v, set, label }) => html`<label class="tog"><input type="checkbox" checked=${v} onChange=${e => set(e.target.checked)} /><i></i><span>${label}</span></label>`;

// Digita só números: 2790 vira 27,90
export function Money({ v, set, id, label }) {
  const [t, setT] = useState(null), f = c => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }), raw = x => Math.min(1e7, parseInt(x.replace(/\D/g, ''), 10) || 0);
  return html`<span class="money"><i>R$</i><input id=${id} aria-label=${label} inputmode="numeric" value=${t === null ? f(v) : f(t)} onFocus=${e => e.target.select()} onInput=${e => { const n = raw(e.target.value); e.target.value = f(n); setT(n); }} onBlur=${() => { if (t !== null) { if (t !== v) set(t); setT(null); } }} onKeyDown=${e => e.key === 'Enter' && e.target.blur()} /></span>`;
}
// Distribui blocos de alturas diferentes em colunas, sempre na mais curta, para não sobrar buraco.
export function Flow({ list, min = 300, gap = 18, cls = '' }) {
  const r = useRef(), [w, setW] = useState(0);
  useLayoutEffect(() => { const e = r.current, o = new ResizeObserver(() => setW(e.clientWidth)); o.observe(e); setW(e.clientWidth); return () => o.disconnect(); }, []);
  const items = list.filter(Boolean), n = Math.max(1, Math.min(items.length || 1, Math.floor((w + gap) / (min + gap)))), cols = Array.from({ length: n }, () => ({ h: 0, l: [] }));
  for (const x of items) { const c = cols.reduce((a, b) => (b.h < a.h - 0.01 ? b : a)); c.l.push(x.el); c.h += x.h; }
  return html`<div ref=${r} class=${'flow ' + cls} style=${`gap:${gap}px;--cols:${n}`}>${w > 0 && cols.map((c, i) => html`<div key=${i} style=${`gap:${gap}px`}>${c.l}</div>`)}</div>`;
}
const hsvHex = (h, s, v) => '#' + [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
const hexHsv = x => { const [r, g, b] = [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16) / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b), h = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, v ? d / v : 0, v]; };
const SWATCH = ['#c0201d', '#e4572e', '#f29f05', '#ffd23f', '#5a8f29', '#0b5a3a', '#00757a', '#1d7fbf', '#2340b8', '#5b3fa8', '#a3275f', '#5e1429', '#6b4226', '#3d4148', '#111111'];
export function ColorPicker({ value, set, preview }) {
  const [c, setC] = useState(() => hexHsv(value)), [t, setT] = useState(value), sent = useRef(value), hex = hsvHex(...c);
  useEffect(() => { if (value !== sent.current) { sent.current = value; setC(hexHsv(value)); setT(value); } }, [value]);
  const move = n => { setC(n); const x = hsvHex(...n); setT(x); preview(x); return x; }, done = x => { if (x !== sent.current) { sent.current = x; set(x); } };
  const clamp = n => Math.max(0, Math.min(1, n)), at = e => { const b = e.currentTarget.getBoundingClientRect(); return [clamp((e.clientX - b.left) / b.width), clamp((e.clientY - b.top) / b.height)]; };
  const drag = f => ({ onPointerDown: e => { e.currentTarget.setPointerCapture(e.pointerId); move(f(at(e))); }, onPointerMove: e => e.currentTarget.hasPointerCapture(e.pointerId) && move(f(at(e))), onPointerUp: e => done(move(f(at(e)))) });
  const keys = f => e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { e.preventDefault(); done(move(f(d))); } };
  const type = x => { setT(x); const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(x.trim()); if (!m) return; const h = '#' + (m[1].length === 3 ? [...m[1]].map(y => y + y).join('') : m[1]).toLowerCase(); setC(hexHsv(h)); preview(h); if (m[1].length === 6) done(h); };
  return html`<div class="picker"><div class="sv" tabindex="0" role="slider" aria-label="Intensidade e brilho" aria-valuetext=${hex} style=${`--h:${hsvHex(c[0], 1, 1)}`} ...${drag(([x, y]) => [c[0], x, 1 - y])} onKeyDown=${keys(([x, y]) => [c[0], clamp(c[1] + x * 0.03), clamp(c[2] + y * 0.03)])}><i style=${`left:${c[1] * 100}%;top:${100 - c[2] * 100}%;background:${hex}`}></i></div>
    <div class="hue" tabindex="0" role="slider" aria-label="Matiz" aria-valuemin="0" aria-valuemax="359" aria-valuenow=${Math.round(c[0])} ...${drag(([x]) => [x * 359, c[1], c[2]])} onKeyDown=${keys(([x, y]) => [Math.max(0, Math.min(359, c[0] + (x || y) * 4)), c[1], c[2]])}><i style=${`left:${c[0] / 3.59}%;background:${hsvHex(c[0], 1, 1)}`}></i></div>
    <div class="hex"><span style=${`background:${hex}`}></span><input id="hex" aria-label="Código hexadecimal da cor" spellcheck="false" autocapitalize="off" maxlength="7" value=${t} onInput=${e => type(e.target.value)} onBlur=${() => setT(hex)} /></div>
    <div class="sws">${SWATCH.map(x => html`<button type="button" aria-label=${`Cor ${x}`} class=${x === hex ? 'on' : ''} style=${`background:${x}`} onClick=${() => type(x)}></button>`)}</div></div>`;
}
// Desenha na tela a mesma lista de linhas que vai para a impressora térmica.
export const Slip = ({ doc }) => html`<div class="slip">${doc.map(x => { const c = (x.b ? 'b ' : '') + (x.big ? 'big' : ''); return x.k === 'hr' ? html`<hr />` : x.k === 'logo' ? html`<img src=${x.src} alt="" />` : x.k === 'qr' ? html`<${Qr} t=${x.t} />` : x.k === 'lr' ? html`<p class=${'li ' + c}><span>${x.a}</span><span>${x.z}</span></p>` : html`<p class=${(x.k === 'c' ? 'ce ' : 'pre ') + c}>${x.t}</p>`; })}</div>`;
export function Qr({ t }) {
  const q = qrcode(0, 'M'); q.addData(t); q.make(); const c = q.getModuleCount(); let d = ''; for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) if (q.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  return html`<svg class="qr" viewBox=${`0 0 ${c + 4} ${c + 4}`} role="img" aria-label=${`Código QR: ${t}`}><path d=${d} /></svg>`;
}
export function Sheet({ title, close, children, wide }) {
  const r = useRef();
  useEffect(() => { const d = r.current, old = document.activeElement; d.showModal(); return () => { d.close(); old?.focus?.({ preventScroll: true }); }; }, []);
  return html`<dialog ref=${r} class=${wide ? 'wide' : ''} aria-label=${title} onCancel=${e => { e.preventDefault(); close(); }} onClick=${e => e.target === r.current && close()}><div class="in"><header><h2>${title}</h2><button type="button" class="icon" aria-label="Fechar" onClick=${close}><${Ico} n="x" /></button></header>${children}</div></dialog>`;
}
export const Confirm = ({ title, text, yes, ok, close }) => html`<${Sheet} title=${title} close=${close}><p>${text}</p><div class="two"><button class="btn" onClick=${close}>Voltar</button><button class="btn bad" onClick=${() => { close(); ok(); }}>${yes}</button></div><//>`;
export function printNode(node) {
  let p = document.getElementById('print'); if (!p) { p = document.createElement('div'); p.id = 'print'; document.body.append(p); }
  render(node, p); const im = [...p.querySelectorAll('img')];
  Promise.all(im.map(i => i.decode().catch(() => {}))).then(() => { print(); });
}
