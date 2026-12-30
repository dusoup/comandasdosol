// Temas. "brand" é a faixa do topo e os botões; "pop" é o destaque.
export const THEMES = [
  { id: 'talao', name: 'Talão', desc: 'Azul de carbono e amarelo canário', bg: '#ffffff', card: '#ffffff', soft: '#f1f3fa', ink: '#13182b', mute: '#5b6278', line: '#d5d9e6', brand: '#2340b8', on: '#ffffff', pop: '#ffe04a', onPop: '#1b1b00', r: 10, display: 'Archivo', wide: 118, w: 800, body: 'Figtree' },
  { id: 'simples', name: 'Simples', desc: 'Branco, preto e nada mais', bg: '#ffffff', card: '#ffffff', soft: '#f4f4f4', ink: '#111111', mute: '#616161', line: '#dddddd', brand: '#111111', on: '#ffffff', pop: '#e6e6e6', onPop: '#111111', r: 6, display: 'Figtree', w: 700, body: 'Figtree' },
  { id: 'noturno', name: 'Noturno', desc: 'Escuro neutro, descansa a vista', dark: 1, bg: '#121315', card: '#1d1f22', soft: '#27292d', ink: '#f2f2f0', mute: '#a4a7ad', line: '#373a40', brand: '#2b2e33', on: '#ffffff', pop: '#ff8261', onPop: '#2a0b02', r: 12, display: 'Figtree', w: 700, body: 'Figtree' },
  { id: 'maison', name: 'Maison', desc: 'Verde profundo e linho, para salão fino', bg: '#eff2ec', card: '#fbfcfa', soft: '#e3e8de', ink: '#14241d', mute: '#54645b', line: '#c8d0c4', brand: '#17382c', on: '#f1f5ea', pop: '#c9d8a4', onPop: '#17260f', r: 2, display: 'Marcellus', w: 400, body: 'Figtree' },
  { id: 'adega', name: 'Adega', desc: 'Vinho escuro com rosé', dark: 1, bg: '#200a12', card: '#30121d', soft: '#401a28', ink: '#fbe9ea', mute: '#cfa5ae', line: '#5a2a3a', brand: '#5e1429', on: '#ffeef0', pop: '#f0b9b0', onPop: '#3a0c18', r: 4, display: 'Fraunces', w: 500, body: 'Figtree' },
  { id: 'cantina', name: 'Cantina', desc: 'Tomate, manjericão e letra de trattoria', bg: '#ffffff', card: '#ffffff', soft: '#f3f6ef', ink: '#23150f', mute: '#6a5a52', line: '#dcdfd3', brand: '#b2221f', on: '#ffffff', pop: '#2f6d3c', onPop: '#ffffff', r: 8, display: 'Josefin Sans', w: 700, body: 'Figtree' },
  { id: 'brasa', name: 'Brasa', desc: 'Carvão e fogo, para churrascaria', dark: 1, bg: '#171413', card: '#241f1d', soft: '#312a27', ink: '#fbf1ea', mute: '#bda99e', line: '#463b36', brand: '#c63d10', on: '#ffffff', pop: '#ffb35c', onPop: '#351400', r: 4, display: 'Oswald', w: 600, body: 'Figtree' },
  { id: 'boteco', name: 'Boteco', desc: 'Verde-garrafa, amarelo e letreiro pintado', bg: '#fffef6', card: '#ffffff', soft: '#fff3bf', ink: '#0d2c1f', mute: '#4e6558', line: '#dcd9b8', brand: '#0b5a3a', on: '#fff7cf', pop: '#ffcb1f', onPop: '#2b2000', r: 14, display: 'Chango', w: 400, body: 'Nunito' },
  { id: 'praia', name: 'Praia', desc: 'Mar e coral, para quiosque', bg: '#f0fbfa', card: '#ffffff', soft: '#d9f3f0', ink: '#06302f', mute: '#47696a', line: '#bfe0dd', brand: '#00757a', on: '#ffffff', pop: '#ff7d66', onPop: '#3a0d04', r: 20, display: 'Nunito', w: 900, body: 'Nunito' },
  { id: 'contraste', name: 'Alto contraste', desc: 'Preto e amarelo, lê de longe', dark: 1, bg: '#000000', card: '#000000', soft: '#1c1c1c', ink: '#ffffff', mute: '#dddddd', line: '#8c8c8c', brand: '#ffe600', on: '#000000', pop: '#ffffff', onPop: '#000000', r: 4, display: 'Archivo', wide: 100, w: 800, body: 'Figtree' },
];
const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const themeOf = s => {
  const t = { ...(THEMES.find(x => x.id === s?.theme) || THEMES[0]) };
  if (s?.accent) { t.brand = s.accent; t.on = lum(s.accent) > 0.36 ? '#111111' : '#ffffff'; }
  return t;
};
export function paint(s) {
  const t = themeOf(s), e = document.documentElement.style;
  for (const k of ['bg', 'card', 'soft', 'ink', 'mute', 'line', 'brand', 'on', 'pop']) e.setProperty('--' + k, t[k]);
  e.setProperty('--on-pop', t.onPop); e.setProperty('--r', t.r + 'px'); e.setProperty('--display', `"${t.display}"`); e.setProperty('--body', `"${t.body}"`);
  e.setProperty('--dw', t.w); e.setProperty('--dx', (t.wide || 100) + '%'); e.colorScheme = t.dark ? 'dark' : 'light';
  // "forte" é a cor da marca quando usada como texto sobre o fundo
  e.setProperty('--strong', Math.abs(lum(t.brand) - lum(t.bg)) > 0.3 ? t.brand : t.dark ? t.pop : t.ink);
  const st = t.dark ? ['#8cb8ff', '#ffc35c', '#6fdc9a', '#ff8f8a'] : ['#2456c7', '#8a5200', '#0f7040', '#c0201d'];
  ['novo', 'preparo', 'pronto', 'late'].forEach((k, i) => e.setProperty('--' + k, st[i]));
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t.brand);
}
