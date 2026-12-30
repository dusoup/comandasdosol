// Regras do sistema. O mesmo arquivo roda no servidor e nos celulares:
// no celular ele mostra o resultado na hora, no servidor ele é a palavra final.
// Valores em dinheiro são sempre em centavos.

export const COLLS = ['settings', 'users', 'categories', 'products', 'tables', 'comandas', 'items', 'notas'];
export const ROLES = {
  admin: 'Administrador', caixa: 'Caixa', garcom: 'Garçom', cozinha: 'Cozinha', balcao: 'Balcão',
};
export const STATIONS = { cozinha: 'Cozinha', balcao: 'Balcão', direto: 'Direto (garçom pega)' };
export const STATUS = { novo: 'Na fila', preparo: 'Preparando', pronto: 'Pronto', retirado: 'Retirado', cancelado: 'Cancelado' };
export const METHODS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', vale: 'Vale-refeição' };
export const CANCEL_REASONS = ['Cliente desistiu', 'Pedido errado', 'Em falta', 'Demorou demais', 'Voltou da mesa'];

export class Erro extends Error {}
const fail = m => { throw new Erro(m); };

export const newId = () => {
  // randomUUID não existe em http na rede local; getRandomValues existe.
  const b = globalThis.crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
};

export const DEFAULT_SETTINGS = {
  id: 'main', name: 'Meu Restaurante', logo: '', theme: 'talao', accent: '',
  servicePct: 10, serviceOn: true, lateMin: 20, pickupMin: 5,
  waiterCloses: false, waiterCancels: true, sound: true,
  address: '', phone: '', cnpj: '', pix: '', footer: 'Obrigado pela preferência!',
};

export const DEFAULT_PRINTERS = {
  id: 'printers', autoOrder: true, autoNota: true, drawer: false,
  caixa: { kind: 'nenhuma', addr: '', cols: 48, accents: false },
  cozinha: { kind: 'nenhuma', addr: '', cols: 48, accents: false },
  balcao: { kind: 'nenhuma', addr: '', cols: 48, accents: false },
};
// Nada aqui substitui o contador: NCM, CFOP e CSOSN vêm dele.
export const DEFAULT_FISCAL = {
  id: 'fiscal', on: false, auto: true, env: 'homologacao', cnpj: '', razao: '', ie: '', service: 'fora',
  ncm: '', cfop: '5102', csosn: '102', origem: '0', cest: '', trib: 0,
  ibsCst: '', ibsClass: '', ibsUf: 0, ibsMun: 0, cbs: 0, ibsRed: 0, tokens: { homologacao: false, producao: false },
};
export const conf = (state, id) => state.settings[id] || { printers: DEFAULT_PRINTERS, fiscal: DEFAULT_FISCAL, main: DEFAULT_SETTINGS }[id];
export const NOTA = { fila: 'Na fila de envio', enviando: 'Enviando', autorizada: 'Autorizada', rejeitada: 'Rejeitada', cancelada: 'Cancelada' };

// CPF, e CNPJ nos dois formatos: só números ou com letras (válido desde julho de 2026)
export const cleanDoc = v => String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const dv = (d, w) => { const r = [...d].reduce((a, ch, i) => a + (ch.charCodeAt(0) - 48) * w[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
export function validDoc(v) {
  const d = cleanDoc(v);
  if (/^(.)\1+$/.test(d)) return false;
  if (/^\d{11}$/.test(d)) { const a = dv(d.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]), b = dv(d.slice(0, 9) + a, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]); return d.endsWith(`${a}${b}`); }
  if (/^[0-9A-Z]{12}\d\d$/.test(d)) { const w = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], a = dv(d.slice(0, 12), w), b = dv(d.slice(0, 12) + a, [6, ...w]); return d.endsWith(`${a}${b}`); }
  return false;
}

export const emptyState = () => Object.fromEntries(COLLS.map(c => [c, {}]));
export const copyState = s => Object.fromEntries(COLLS.map(c => [c, { ...s[c] }]));
export function patch(state, changes) {
  for (const [c, id, doc] of changes) { if (doc) state[c][id] = doc; else delete state[c][id]; }
}

// ---------- contas ----------
export const priceOf = p => (p.promo && p.promoPrice > 0 && p.promoPrice < p.price ? p.promoPrice : p.price);
export const unitOf = i => i.price + (i.extras || []).reduce((a, e) => a + e.price, 0);
export const itemTotal = i => (i.status === 'cancelado' ? 0 : unitOf(i) * i.qty);
export function totals(comanda, items) {
  const sub = items.reduce((a, i) => a + itemTotal(i), 0);
  const d = comanda.discount || { type: 'valor', value: 0 };
  const disc = Math.min(sub, d.type === 'pct' ? Math.round(sub * d.value / 100) : d.value);
  const service = comanda.serviceOn ? Math.round((sub - disc) * (comanda.servicePct || 0) / 100) : 0;
  const total = sub - disc + service;
  const paid = (comanda.payments || []).reduce((a, p) => a + p.value, 0);
  return { sub, disc, service, total, paid, left: Math.max(0, total - paid) };
}
// Atraso automático: passou do tempo de preparo, ou ficou pronto e ninguém buscou.
export function isLate(i, s, now) {
  if (i.status === 'retirado' || i.status === 'cancelado') return false;
  if (i.late) return true;
  if (i.status === 'pronto') return now - i.at.pronto > s.pickupMin * 60e3;
  return now - i.at.novo > (i.prepMin || s.lateMin) * 60e3;
}
export const comandaItems = (state, id) =>
  Object.values(state.items).filter(i => i.comandaId === id).sort((a, b) => a.at.novo - b.at.novo || a.seq - b.seq);

// ---------- quem pode o quê ----------
export function can(role, what, s = DEFAULT_SETTINGS) {
  if (role === 'admin') return true;
  switch (what) {
    case 'order': case 'comanda': return ['caixa', 'garcom', 'balcao'].includes(role);
    case 'status': return true;
    case 'cancel': return role !== 'garcom' || s.waiterCancels;
    case 'cancelDelivered': case 'discount': case 'reopen': case 'nota': return role === 'caixa';
    case 'pay': return role === 'caixa' || (s.waiterCloses && ['garcom', 'balcao'].includes(role));
    case 'available': return role !== 'garcom';
    default: return false; // cardápio, mesas, equipe, aparência, relatórios
  }
}

// ---------- validação ----------
const str = (v, max, name, req) => {
  v = String(v ?? '').trim().slice(0, max);
  if (req && !v) fail(`Preencha: ${name}.`);
  return v;
};
const num = (v, min, max, name) => {
  v = Math.round(Number(v));
  if (!Number.isFinite(v) || v < min || v > max) fail(`Valor inválido em ${name}.`);
  return v;
};
const oneOf = (v, obj, name) => (Object.hasOwn(obj, v) ? v : fail(`${name} inválido.`));
const okId = v => (typeof v === 'string' && /^[\w-]{1,60}$/.test(v) && v !== '__proto__' ? v : fail('Identificador inválido.'));
const imgUrl = v => {
  v = String(v || '');
  if (!v || /^(img|fotos)\/[\w.-]+$/.test(v) || /^data:image\/(png|jpeg|webp);base64,/.test(v)) return v;
  return fail('Imagem inválida.');
};

const digits = (v, sizes, name) => { v = String(v ?? '').replace(/\D/g, ''); return !v || sizes.includes(v.length) ? v : fail(`${name} precisa ter ${sizes.join(' ou ')} números.`); };
const dec = (v, max, name) => { v = Number(String(v ?? 0).replace(',', '.')); return Number.isFinite(v) && v >= 0 && v <= max ? Math.round(v * 1e4) / 1e4 : fail(`Valor inválido em ${name}.`); };
const fiscalOf = f => ({ ncm: digits(f?.ncm, [8], 'O NCM'), cfop: digits(f?.cfop, [4], 'O CFOP'), csosn: digits(f?.csosn, [3], 'O CSOSN'), cest: digits(f?.cest, [7], 'O CEST') });
const newNota = (r, f, now) => ({ id: r.id, ref: `${r.id}-${r.closedAt.toString(36)}`, status: 'fila', env: f.env, at: now, total: r.totals.total, name: r.tableName ? `Mesa ${r.tableName}` : r.comanda.label || 'Viagem', msg: '' });

// ---------- operações ----------
// Devolve { changes, archive, unarchive } sem mexer no estado recebido.
export function apply(state, op, actor, now) {
  const s = copyState(state), changes = [], out = { changes, archive: null };
  const put = (c, doc) => { s[c][doc.id] = doc; changes.push([c, doc.id, doc]); return doc; };
  const del = (c, id) => { delete s[c][id]; changes.push([c, id, null]); };
  const get = (c, id, name) => (Object.hasOwn(s[c], id) ? s[c][id] : fail(`${name} não existe mais.`));
  const cfg = s.settings.main || DEFAULT_SETTINGS;
  const need = w => can(actor.role, w, cfg) || fail('Seu cargo não permite fazer isso.');
  const by = { id: actor.id, name: actor.name };

  const setStatus = (i, status, reason) => {
    if (i.status === status) return;
    const at = { ...i.at, [status]: now }, who = { ...i.who, [status]: by.name };
    const doc = { ...i, status, at, who };
    if (status === 'cancelado') {
      need('cancel');
      if (i.status === 'retirado') need('cancelDelivered');
      doc.reason = str(reason, 120, 'motivo') || 'Sem motivo';
      doc.before = i.status;
    } else if (i.status === 'cancelado') need('cancel');
    if (status === 'retirado') doc.wasLate = isLate(i, cfg, now);
    put('items', doc);
  };

  const ops = {
    'order.send'() {
      need('order');
      if (!Array.isArray(op.items) || !op.items.length || op.items.length > 100) fail('Pedido vazio.');
      const fresh = op.items.filter(l => !Object.hasOwn(s.items, okId(l.id)));
      if (!fresh.length) return; // já tinha chegado
      let c = s.comandas[okId(op.comandaId)];
      if (!c && op.tableId && !op.separate) c = Object.values(s.comandas).find(x => x.tableId === op.tableId);
      if (!c) {
        if (op.tableId) get('tables', op.tableId, 'Essa mesa');
        const seq = { ...(s.settings.seq || { id: 'seq', n: 0 }) }; seq.n++;
        put('settings', seq);
        c = put('comandas', {
          id: op.comandaId, no: seq.n, tableId: op.tableId || null, label: str(op.label, 40, 'nome'),
          people: num(op.people || 1, 1, 99, 'pessoas'), openedAt: now, openedBy: by,
          serviceOn: cfg.serviceOn && !!op.tableId, servicePct: cfg.servicePct,
          discount: { type: 'valor', value: 0 }, payments: [], bill: false,
        });
      } else if (c.bill) c = put('comandas', { ...c, bill: false });
      fresh.forEach((l, n) => {
        const p = get('products', l.productId, 'Esse produto');
        const extras = (Array.isArray(l.extras) ? l.extras : []).map(x => (p.extras || []).find(e => e.id === x)).filter(Boolean);
        const direct = p.station === 'direto', st = direct ? 'retirado' : 'novo';
        put('items', {
          id: l.id, orderId: okId(op.orderId), comandaId: c.id, tableId: c.tableId, seq: n,
          productId: p.id, name: p.name, img: p.img, station: p.station, prepMin: p.prepMin || 0,
          price: priceOf(p), full: p.price, extras: extras.map(({ name, price }) => ({ name, price })),
          qty: num(l.qty, 1, 99, 'quantidade'), note: str(l.note, 160, 'observação'),
          status: st, late: false, by, at: { novo: now, ...(direct && { retirado: now }) }, who: { novo: by.name },
        });
      });
    },
    'item.status'() {
      need('status'); oneOf(op.status, STATUS, 'Status');
      const l = op.ids.map(id => s.items[id]).filter(Boolean);
      if (!l.length) fail('Esse item não está mais aberto.');
      l.forEach(i => setStatus(i, op.status, op.reason));
    },
    'item.late'() {
      need('status');
      op.ids.map(id => s.items[id]).filter(Boolean).forEach(i => put('items', { ...i, late: !!op.late }));
    },
    'comanda.update'() {
      need('comanda');
      const c = { ...get('comandas', op.id, 'Essa comanda') };
      if ('label' in op) c.label = str(op.label, 40, 'nome');
      if ('people' in op) c.people = num(op.people, 1, 99, 'pessoas');
      if ('bill' in op) c.bill = !!op.bill;
      if ('serviceOn' in op) { need('pay'); c.serviceOn = !!op.serviceOn; }
      if ('discount' in op) {
        need('discount');
        const pct = op.discount.type === 'pct';
        c.discount = { type: pct ? 'pct' : 'valor', value: num(op.discount.value, 0, pct ? 100 : 1e8, 'desconto') };
      }
      if ('tableId' in op) {
        if (op.tableId) get('tables', op.tableId, 'Essa mesa');
        c.tableId = op.tableId || null;
        comandaItems(s, c.id).forEach(i => put('items', { ...i, tableId: c.tableId }));
      }
      put('comandas', c);
    },
    'comanda.merge'() {
      need('comanda');
      const from = get('comandas', op.id, 'Essa comanda'), to = get('comandas', op.into, 'A outra comanda');
      if (from.id === to.id) fail('Escolha outra comanda.');
      comandaItems(s, from.id).forEach(i => put('items', { ...i, comandaId: to.id, tableId: to.tableId }));
      put('comandas', { ...to, people: Math.min(99, to.people + from.people), payments: [...to.payments, ...from.payments] });
      del('comandas', from.id);
    },
    'comanda.pay'() {
      need('pay');
      const c = get('comandas', op.id, 'Essa comanda');
      if (c.payments.some(p => p.id === op.payment.id)) return;
      const t = totals(c, comandaItems(s, c.id));
      const value = num(op.payment.value, 1, 1e9, 'pagamento');
      if (value > t.left) fail('O valor passa do que falta pagar.');
      put('comandas', { ...c, payments: [...c.payments, { id: okId(op.payment.id), method: oneOf(op.payment.method, METHODS, 'Pagamento'), value, at: now, by: by.name }] });
    },
    'comanda.unpay'() {
      need('pay');
      const c = get('comandas', op.id, 'Essa comanda');
      put('comandas', { ...c, payments: c.payments.filter(p => p.id !== op.paymentId) });
    },
    'comanda.close'() {
      need('pay');
      const c = get('comandas', op.id, 'Essa comanda'), items = comandaItems(s, c.id), t = totals(c, items);
      if (t.left > 0) fail('Ainda falta receber uma parte da conta.');
      if (t.paid > t.total) fail('Os pagamentos passam do total. Remova um deles.');
      const table = s.tables[c.tableId];
      // o que ainda estava na fila sai da cozinha como retirado
      out.archive = {
        id: c.id, closedAt: now, closedBy: by, tableName: table ? table.name : '', totals: t, comanda: c,
        items: items.map(i => (i.status === 'cancelado' || i.status === 'retirado' ? i : { ...i, status: 'retirado', at: { ...i.at, retirado: now } })),
      };
      if (op.doc) { const d = cleanDoc(op.doc); if (!validDoc(d)) fail('CPF ou CNPJ inválido. Confira os números.'); out.archive.doc = d; }
      const f = conf(s, 'fiscal');
      if (f.on && op.nota && items.some(i => itemTotal(i) > 0)) put('notas', newNota(out.archive, f, now));
      items.forEach(i => del('items', i.id)); del('comandas', c.id);
    },
    'comanda.reopen'() { // o servidor entrega o registro em op.record
      need('reopen');
      const r = op.record || fail('Conta não encontrada.');
      const nota = s.notas[r.id] || r.nota;
      if (nota && (nota.status === 'autorizada' || nota.status === 'enviando' || (nota.status === 'fila' && nota.tried))) fail('Essa conta tem NFC-e. Cancele a nota antes de reabrir.');
      if (s.notas[r.id]) del('notas', r.id);
      const tableId = s.tables[r.comanda.tableId] ? r.comanda.tableId : null;
      put('comandas', { ...r.comanda, tableId, bill: false });
      r.items.forEach(i => put('items', { ...i, tableId }));
      out.unarchive = r.id;
    },
    'nota.emit'() { // também usa op.record
      need('nota');
      const r = op.record || fail('Conta não encontrada.'), f = conf(s, 'fiscal'), n = s.notas[r.id] || r.nota;
      if (!f.on) fail('A NFC-e está desligada em Gestão.');
      if (n && n.status !== 'rejeitada') fail(`Essa conta já tem nota: ${NOTA[n.status].toLowerCase()}.`);
      put('notas', n && n.env === f.env ? { ...n, status: 'fila', msg: '', at: now } : newNota(r, f, now));
    },
    'printers.save'() {
      need('manage');
      const v = op.printers, n = { id: 'printers', autoOrder: !!v.autoOrder, autoNota: !!v.autoNota, drawer: !!v.drawer };
      for (const k of ['caixa', 'cozinha', 'balcao']) {
        const p = v[k] || {}, kind = oneOf(p.kind, { nenhuma: 1, rede: 1, sistema: 1 }, 'Tipo de impressora'), addr = str(p.addr, 120, 'impressora');
        if (kind === 'rede' && !/^[\w.-]+(:\d{1,5})?$/.test(addr)) fail('Escreva o IP da impressora, como 192.168.0.50.');
        if (kind === 'sistema' && !addr) fail('Escolha a impressora instalada no computador.');
        n[k] = { kind, addr, cols: Number(p.cols) === 32 ? 32 : 48, accents: !!p.accents };
      }
      put('settings', n);
    },
    'fiscal.save'() {
      need('manage');
      const v = op.fiscal, cnpj = cleanDoc(v.cnpj), old = conf(s, 'fiscal');
      if ((v.on || cnpj) && !(cnpj.length === 14 && validDoc(cnpj))) fail('CNPJ inválido. Confira os números.');
      const n = {
        id: 'fiscal', on: !!v.on, auto: !!v.auto, env: oneOf(v.env, { homologacao: 1, producao: 1 }, 'Ambiente'), cnpj, razao: str(v.razao, 80, 'razão social', v.on), ie: str(v.ie, 20, 'IE'),
        service: oneOf(v.service, { fora: 1, despesa: 1 }, 'Taxa de serviço'), ...fiscalOf(v), origem: oneOf(String(v.origem), Object.fromEntries([..."012345678"].map(x => [x, 1])), 'Origem'), trib: dec(v.trib, 100, 'tributos aproximados'),
        ibsCst: digits(v.ibsCst, [3], 'O CST do IBS/CBS'), ibsClass: digits(v.ibsClass, [6], 'O cClassTrib'),
        ...Object.fromEntries(['ibsUf', 'ibsMun', 'cbs', 'ibsRed'].map(k => [k, dec(v[k], 100, 'IBS/CBS')])), tokens: { ...old.tokens, ...op.tokens },
      };
      if (!!n.ibsCst !== !!n.ibsClass) fail('Preencha o CST e o cClassTrib do IBS/CBS juntos.');
      if (n.on && !n.tokens[n.env]) fail(`Informe o token de ${n.env === 'producao' ? 'produção' : 'homologação'} da Focus NFe.`);
      put('settings', n);
    },
    'product.available'() {
      need('available');
      put('products', { ...get('products', op.id, 'Esse produto'), available: !!op.available });
    },
    'product.save'() {
      need('manage');
      const p = op.product, price = num(p.price, 0, 1e7, 'preço');
      const promoPrice = p.promo ? num(p.promoPrice, 1, 1e7, 'preço com desconto') : 0;
      if (p.promo && promoPrice >= price) fail('O preço com desconto precisa ser menor que o normal.');
      get('categories', p.categoryId, 'Essa categoria');
      put('products', {
        id: okId(p.id), name: str(p.name, 60, 'nome do produto', true), desc: str(p.desc, 200, 'descrição'), code: str(p.code, 10, 'código'),
        categoryId: p.categoryId, price, promo: !!p.promo, promoPrice, img: imgUrl(p.img), station: oneOf(p.station, STATIONS, 'Setor'),
        prepMin: num(p.prepMin || 0, 0, 240, 'tempo de preparo'), available: p.available !== false, fiscal: fiscalOf(p.fiscal), base: !!s.products[p.id]?.base,
        extras: (p.extras || []).slice(0, 30).map(e => ({ id: okId(e.id), name: str(e.name, 40, 'nome do adicional', true), price: num(e.price, 0, 1e7, 'adicional') })),
      });
    },
    'product.delete'() { need('manage'); put('products', { ...get('products', op.id, 'Esse produto'), deleted: true }); },
    'catalog.clear'() {
      need('manage');
      Object.values(s.products).filter(p => !p.deleted && (op.scope === 'all' || p.base)).forEach(p => put('products', { ...p, deleted: true }));
      const used = new Set(Object.values(s.products).filter(p => !p.deleted).map(p => p.categoryId));
      if (op.scope === 'all') Object.keys(s.categories).filter(c => !used.has(c)).forEach(c => del('categories', c));
    },
    'catalog.restore'() {
      need('manage');
      const b = baseCatalog();
      b.categories.forEach(c => s.categories[c.id] || put('categories', c));
      b.products.forEach(p => (!s.products[p.id] || s.products[p.id].deleted) && put('products', p));
    },
    'category.save'() {
      need('manage');
      const c = op.category;
      put('categories', {
        id: okId(c.id), name: str(c.name, 30, 'nome da categoria', true), order: num(c.order ?? 99, 0, 999, 'ordem'), fiscal: fiscalOf(c.fiscal),
        notes: (c.notes || []).map(n => str(n, 40, 'observação')).filter(Boolean).slice(0, 20),
      });
    },
    'category.delete'() {
      need('manage');
      if (Object.values(s.products).some(p => !p.deleted && p.categoryId === op.id)) fail('Mova ou apague os produtos desta categoria antes.');
      del('categories', op.id);
    },
    'table.save'() {
      need('manage');
      const t = op.table;
      put('tables', { id: okId(t.id), name: str(t.name, 20, 'nome da mesa', true), area: str(t.area, 30, 'ambiente') || 'Salão', seats: num(t.seats || 4, 1, 99, 'lugares'), order: num(t.order ?? 0, 0, 1e6, 'ordem') });
    },
    'table.many'() {
      need('manage');
      const n = num(op.count, 1, 100, 'quantidade'), all = Object.values(s.tables);
      const last = Math.max(0, ...all.map(t => parseInt(t.name, 10) || 0)), ord = Math.max(0, ...all.map(t => t.order));
      for (let i = 1; i <= n; i++) put('tables', { id: okId(op.ids[i - 1]), name: String(last + i), area: str(op.area, 30, 'ambiente') || 'Salão', seats: 4, order: ord + i });
    },
    'table.delete'() {
      need('manage');
      if (Object.values(s.comandas).some(c => c.tableId === op.id)) fail('Essa mesa tem comanda aberta.');
      del('tables', op.id);
    },
    'settings.save'() {
      need('manage');
      const v = op.settings, n = { ...cfg, id: 'main' };
      for (const [k, max] of Object.entries({ name: 60, theme: 20, address: 120, phone: 30, cnpj: 30, pix: 80, footer: 160 })) if (k in v) n[k] = str(v[k], max, k);
      if (!n.name) fail('Preencha o nome da empresa.');
      if ('logo' in v) n.logo = imgUrl(v.logo);
      if ('accent' in v) n.accent = /^#[0-9a-f]{6}$/i.test(v.accent) ? v.accent : '';
      for (const [k, a, b] of [['servicePct', 0, 30], ['lateMin', 1, 240], ['pickupMin', 1, 120]]) if (k in v) n[k] = num(v[k], a, b, k);
      for (const k of ['serviceOn', 'waiterCloses', 'waiterCancels', 'sound']) if (k in v) n[k] = !!v[k];
      put('settings', n);
    },
    'user.save'() {
      need('manage');
      const u = { id: okId(op.user.id), name: str(op.user.name, 30, 'nome', true), role: oneOf(op.user.role, ROLES, 'Cargo'), active: op.user.active !== false };
      if (Object.values(s.users).some(x => x.id !== u.id && x.name.toLowerCase() === u.name.toLowerCase())) fail('Já existe alguém com esse nome.');
      put('users', u);
      if (!Object.values(s.users).some(x => x.role === 'admin' && x.active)) fail('Precisa sobrar pelo menos um administrador ativo.');
    },
    'user.delete'() {
      need('manage');
      if (op.id === actor.id) fail('Você não pode apagar a própria conta.');
      get('users', op.id, 'Essa conta'); del('users', op.id);
    },
  };
  if (!Object.hasOwn(ops, op.type)) fail('Operação desconhecida.');
  ops[op.type]();
  return out;
}

// ---------- relatório ----------
export function report(records) {
  const r = { count: records.length, total: 0, service: 0, disc: 0, people: 0, methods: {}, products: {}, waiters: {}, cancels: [], hours: Array(24).fill(0), prep: 0, late: 0, delivered: 0 };
  let prepSum = 0, prepN = 0;
  for (const a of records) {
    r.total += a.totals.total; r.service += a.totals.service; r.disc += a.totals.disc; r.people += a.comanda.people;
    r.hours[new Date(a.closedAt).getHours()] += a.totals.total;
    for (const p of a.comanda.payments) r.methods[p.method] = (r.methods[p.method] || 0) + p.value;
    for (const i of a.items) {
      if (i.status === 'cancelado') { r.cancels.push({ name: i.name, qty: i.qty, value: unitOf(i) * i.qty, reason: i.reason, who: i.who.cancelado, at: i.at.cancelado }); continue; }
      const p = r.products[i.productId] ||= { name: i.name, qty: 0, value: 0 }; p.qty += i.qty; p.value += itemTotal(i);
      const w = r.waiters[i.by.id] ||= { name: i.by.name, qty: 0, value: 0 }; w.qty += i.qty; w.value += itemTotal(i);
      if (i.station !== 'direto') { r.delivered++; if (i.wasLate || i.late) r.late++; }
      if (i.at.pronto) { prepSum += i.at.pronto - i.at.novo; prepN++; }
    }
  }
  r.prep = prepN ? prepSum / prepN : 0;
  const top = o => Object.values(o).sort((a, b) => b.value - a.value);
  r.products = top(r.products); r.waiters = top(r.waiters); r.cancels.sort((a, b) => b.at - a.at);
  return r;
}

// ---------- cardápio padrão ----------
export const LIBRARY = `hamburguer batata-frita pizza cachorro-quente sanduiche pao baguete croissant queijo carne frango costela bacon ovo salada caldo panela macarrao arroz prato-feito marmita sushi lamen camarao peixe lagosta caranguejo ostra taco burrito pita bolinho pastel espetinho milho mandioca feijao azeitona pimenta tomate chope cerveja vinho caipirinha drink espumante dose refrigerante suco-caixa leite cafe cha coco mate agua gelo laranja limao abacaxi morango uva manga melancia banana maca abacate sorvete casquinha raspadinha bolo cupcake pudim torta rosquinha cookie chocolate panqueca waffle prato sacola`.split(' ');

const BASE = {
  Entradas: ['cozinha', ['Sem pimenta', 'Molho à parte', 'Para dividir'], [
    ['Batata frita', 2800, 'batata-frita', 12], ['Batata com bacon e queijo', 3900, 'batata-frita', 14], ['Pastel de carne', 900, 'pastel', 10],
    ['Pastel de queijo', 900, 'pastel', 10], ['Bolinho de bacalhau (6)', 3400, 'bolinho', 12], ['Croquete de carne (6)', 2600, 'bolinho', 12],
    ['Mandioca frita', 2600, 'mandioca', 12], ['Camarão empanado', 5900, 'camarao', 15], ['Tábua de frios', 5400, 'queijo', 8], ['Caldo de feijão', 1600, 'caldo', 6],
  ]],
  Lanches: ['cozinha', ['Sem cebola', 'Sem tomate', 'Sem maionese', 'Ponto da casa', 'Bem passado', 'Mal passado'], [
    ['Hambúrguer artesanal', 3200, 'hamburguer', 15, 2790], ['X-salada', 2400, 'hamburguer', 12], ['X-bacon', 2700, 'hamburguer', 12],
    ['Misto quente', 1400, 'sanduiche', 8], ['Cachorro-quente', 1500, 'cachorro-quente', 8], ['Beirute', 3600, 'pita', 14],
  ]],
  Pratos: ['cozinha', ['Sem cebola', 'Sem alho', 'Pouco sal', 'Bem passado', 'Ao ponto', 'Mal passado'], [
    ['Prato feito', 2600, 'prato-feito', 12], ['Picanha na chapa', 8900, 'carne', 22], ['Bife à parmegiana', 5200, 'carne', 22], ['Frango grelhado', 3400, 'frango', 18],
    ['Costela no bafo', 6200, 'costela', 18], ['Peixe grelhado', 5400, 'peixe', 20], ['Moqueca', 7800, 'panela', 25], ['Feijoada', 4900, 'panela', 12],
    ['Macarrão à bolonhesa', 3600, 'macarrao', 15], ['Salada da casa', 2400, 'salada', 8], ['Espetinho', 1200, 'espetinho', 10], ['Porção de arroz', 900, 'arroz', 4],
  ]],
  Pizzas: ['cozinha', ['Sem cebola', 'Sem azeitona', 'Massa fina', 'Borda recheada', 'Meio a meio'], [
    ['Pizza mussarela', 5200, 'pizza', 20], ['Pizza calabresa', 5400, 'pizza', 20], ['Pizza portuguesa', 5900, 'pizza', 20], ['Pizza margherita', 5600, 'pizza', 20, 4900],
  ]],
  Bebidas: ['balcao', ['Com gelo', 'Sem gelo', 'Com limão', 'Sem açúcar'], [
    ['Refrigerante lata', 700, 'refrigerante', 3], ['Suco de laranja', 1200, 'laranja', 6], ['Suco de abacaxi', 1200, 'abacaxi', 6], ['Suco de morango', 1400, 'morango', 6],
    ['Limonada', 1100, 'limao', 6], ['Água de coco', 1000, 'coco', 3], ['Água sem gás', 500, 'agua', 2], ['Água com gás', 600, 'agua', 2],
  ]],
  'Cervejas e drinks': ['balcao', ['Copo gelado', 'Sem gelo', 'Pouco açúcar', 'Com cachaça', 'Com vodca'], [
    ['Chope 300 ml', 1100, 'chope', 4, 890], ['Chope 500 ml', 1600, 'chope', 4], ['Cerveja 600 ml', 1800, 'cerveja', 3], ['Caipirinha', 2200, 'caipirinha', 8],
    ['Gin tônica', 2900, 'drink', 8], ['Dose de cachaça', 1000, 'dose', 3], ['Dose de uísque', 2400, 'dose', 3], ['Taça de vinho', 2400, 'vinho', 4], ['Espumante (garrafa)', 8900, 'espumante', 5],
  ]],
  Cafés: ['balcao', ['Sem açúcar', 'Com adoçante', 'Com leite'], [
    ['Café expresso', 600, 'cafe', 4], ['Cappuccino', 1100, 'cafe', 6], ['Chá', 700, 'cha', 5],
  ]],
  Sobremesas: ['balcao', ['Com calda', 'Sem calda', 'Duas colheres'], [
    ['Pudim', 1400, 'pudim', 4], ['Bolo do dia', 1300, 'bolo', 4], ['Sorvete 2 bolas', 1500, 'sorvete', 5], ['Torta de limão', 1600, 'torta', 4], ['Petit gâteau', 2600, 'cupcake', 10],
  ]],
};
const EXTRAS = {
  Lanches: [['Bacon', 500], ['Queijo extra', 400], ['Ovo', 300], ['Hambúrguer extra', 1200]],
  Pizzas: [['Borda de catupiry', 900], ['Queijo extra', 700]],
  Pratos: [['Ovo frito', 300], ['Farofa', 400], ['Porção de fritas', 1200]],
};
const slug = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function baseCatalog() {
  const categories = [], products = []; let code = 0;
  Object.entries(BASE).forEach(([name, [station, notes, list]], n) => {
    const id = 'c-' + slug(name);
    categories.push({ id, name, order: n, notes });
    for (const [pn, price, img, prepMin, promo] of list) {
      code++;
      products.push({
        id: 'b-' + slug(pn), name: pn, desc: '', code: String(code).padStart(2, '0'), categoryId: id, price, promo: !!promo, promoPrice: promo || 0,
        img: `img/${img}.webp`, station, prepMin, available: true, base: true,
        extras: (EXTRAS[name] || []).map(([en, ep]) => ({ id: slug(en), name: en, price: ep })),
      });
    }
  });
  return { categories, products };
}
export function seedState() {
  const s = emptyState(), b = baseCatalog();
  s.settings.main = { ...DEFAULT_SETTINGS };
  b.categories.forEach(c => { s.categories[c.id] = c; });
  b.products.forEach(p => { s.products[p.id] = p; });
  for (let i = 1; i <= 12; i++) s.tables['t-' + i] = { id: 't-' + i, name: String(i), area: i > 8 ? 'Varanda' : 'Salão', seats: 4, order: i };
  return s;
}
