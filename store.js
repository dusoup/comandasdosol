import { DEFAULT_FISCAL, apply, copyState, emptyState, newId, patch, report, seedState } from './core.js';

const mem = {}; // se o navegador negar armazenamento, segue só em memória
export const local = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('comanda:' + k)) ?? d; } catch { return mem[k] ?? d; } },
  set(k, v) { mem[k] = v; try { v == null ? localStorage.removeItem('comanda:' + k) : localStorage.setItem('comanda:' + k, JSON.stringify(v)); } catch { /* sem espaço */ } },
};

class Base {
  subs = new Set(); view = emptyState(); me = null; ready = false; online = true; pending = []; offset = 0; onError = () => {}; onNotice = () => {};
  now() { return Date.now() + this.offset; }
  sub(f) { this.subs.add(f); return () => this.subs.delete(f); }
  emit() { for (const f of this.subs) f(); }
}

// ---------- aparelho ligado ao servidor do restaurante ----------
export class Remote extends Base {
  base = emptyState(); rev = 0;
  async http(p, data) {
    const r = await fetch('api/' + p, data === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Erro no servidor.'), { status: r.status });
    return j;
  }
  async boot() { this.pub = await this.http('public'); if (this.pub.me) this.connect(this.pub.me); this.emit(); }
  connect(me) {
    this.me = me; this.pending = local.get('fila:' + me.id, []); this.open();
    clearInterval(this.dog);
    this.dog = setInterval(() => { // o Wi-Fi pode sumir sem avisar
      if (Date.now() - this.seen > 12e3) { this.setOnline(false); this.open(); } else this.flush();
    }, 4000);
  }
  setOnline(v) { if (this.online !== v) { this.online = v; this.emit(); } }
  open() {
    this.es?.close(); this.seen = Date.now();
    const es = this.es = new EventSource('api/events');
    const on = (t, f) => es.addEventListener(t, e => { this.seen = Date.now(); this.setOnline(true); f(JSON.parse(e.data)); });
    on('snapshot', d => { this.base = d.state; this.rev = d.rev; this.me = d.me; this.offset = d.now - Date.now(); this.ready = true; this.settle(); this.flush(); });
    on('patch', d => { this.base = copyState(this.base); patch(this.base, d.changes); this.rev = d.rev; this.settle(); });
    on('notice', d => { if (d.to.includes(this.me.role)) this.onNotice(d.text); });
    on('ping', d => { this.offset = d.now - Date.now(); });
    on('bye', () => this.leave());
    es.onerror = async () => {
      this.setOnline(false);
      try { const p = await this.http('public'); if (!p.me && this.es === es) this.leave(); } catch { /* servidor fora do ar: o vigia tenta de novo */ }
    };
  }
  settle() {
    this.pending = this.pending.filter(p => !(p.rev && p.rev <= this.rev)); this.save();
    const v = copyState(this.base);
    for (const p of this.pending) try { patch(v, apply(v, p.op, this.me, p.at).changes); } catch { /* o servidor decide */ }
    this.view = v; this.emit();
  }
  save() { local.set('fila:' + this.me.id, this.pending.length ? this.pending : null); }
  // Mostra na hora e envia assim que houver rede.
  send(op) {
    op = { ...op, opId: newId() };
    const at = this.now(); apply(this.view, op, this.me, at);
    this.pending.push({ op, at }); this.settle(); this.flush();
  }
  // Ações de gestão: esperam a resposta do servidor.
  async call(op) {
    try { return await this.http('op', { ...op, opId: newId() }); }
    catch (e) { if (!e.status) throw new Error('Sem conexão com o servidor. Tente de novo.'); throw e; }
  }
  async flush() {
    if (this.busy) return; this.busy = true;
    try {
      for (let p; (p = this.pending.find(x => !x.rev));) {
        try { p.rev = (await this.http('op', p.op)).rev; }
        catch (e) {
          if (e.status !== 400) break; // sem rede, sessão vencida ou servidor reiniciando: guarda e tenta depois
          this.pending = this.pending.filter(x => x !== p); this.onError(e.message);
        }
        this.settle();
      }
    } finally { this.busy = false; }
  }
  async login(user, pin) { await this.http('login', { user, pin }); await this.boot(); }
  async setup(d) { await this.http('setup', d); await this.boot(); }
  leave() { clearInterval(this.dog); this.es?.close(); this.es = null; this.me = null; this.ready = false; this.online = true; this.boot().catch(() => this.emit()); }
  async logout() { if (this.pending.length) throw new Error('Ainda há pedidos esperando o Wi-Fi. Saia depois que forem enviados.'); await this.http('logout', {}); this.leave(); }
  async image(blob) {
    const r = await fetch('api/image', { method: 'POST', body: blob }), j = await r.json();
    if (!r.ok) throw new Error(j.error); return j.url;
  }
  // pede ao servidor algo que não fica na fila (imprimir, cancelar nota)
  async post(p, data) { try { return await this.http(p, data); } catch (e) { if (!e.status) throw new Error('Sem conexão com o servidor. Tente de novo.'); throw e; } }
  printers() { return this.http('printers'); }
  report(from, to) { return this.http(`report?from=${from}&to=${to}`); }
  net() { return this.http('net'); }
}

// ---------- demonstração: tudo dentro da página ----------
export class Demo extends Base {
  demo = true; archive = [];
  async boot() {
    const s = this.view = seedState(), t0 = Date.now(), min = 60e3;
    Object.assign(s.settings.main, { name: 'Bar do Exemplo', sound: false, pix: 'pix@exemplo.com.br', address: 'Rua do Exemplo, 100' });
    s.settings.fiscal = { ...DEFAULT_FISCAL, on: true, cnpj: '11222333000181', razao: 'Bar do Exemplo Ltda', ncm: '21069090', tokens: { homologacao: true, producao: false } };
    [['u1', 'Você', 'admin'], ['u2', 'Ana', 'garcom'], ['u3', 'Rafael', 'garcom'], ['u4', 'Dona Lúcia', 'cozinha'], ['u5', 'Beto', 'balcao'], ['u6', 'Carla', 'caixa']]
      .forEach(([id, name, role]) => { s.users[id] = { id, name, role, active: true }; });
    this.me = s.users.u1;
    const run = (op, u, at) => { const r = apply(s, op, s.users[u], at); patch(s, r.changes); if (r.archive) this.archive.unshift(r.archive); };
    const order = (n, table, u, ago, list, label = '') => run({ type: 'order.send', orderId: 'o' + n, comandaId: 'k' + n, tableId: table, label, people: 2 + (n % 3), items: list.map(([p, qty, note, extras], i) => ({ id: `i${n}-${i}`, productId: 'b-' + p, qty, note, extras })) }, u, t0 - ago * min);
    const mark = (ids, status, u, ago) => run({ type: 'item.status', ids, status }, u, t0 - ago * min);
    // contas já fechadas hoje
    [['picanha-na-chapa', 'pix'], ['hamburguer-artesanal', 'credito'], ['pizza-calabresa', 'debito'], ['feijoada', 'pix'], ['moqueca', 'credito'], ['prato-feito', 'dinheiro']].forEach(([p, method], k) => {
      const n = 50 + k, ago = 40 + k * 22;
      order(n, 't-' + (k + 6), k % 2 ? 'u2' : 'u3', ago + 35, [[p, 1 + (k % 2)], ['chope-300-ml', 2 + k], ['pudim', 1]]);
      mark([`i${n}-0`, `i${n}-1`, `i${n}-2`], 'pronto', 'u4', ago + 18 - k); mark([`i${n}-0`, `i${n}-1`, `i${n}-2`], 'retirado', 'u2', ago + 16 - k);
      const c = s.comandas['k' + n], sub = Object.values(s.items).filter(i => i.comandaId === c.id).reduce((a, i) => a + i.price * i.qty, 0);
      run({ type: 'comanda.pay', id: c.id, payment: { id: 'p' + n, method, value: sub + Math.round(sub / 10) } }, 'u6', t0 - ago * min);
      run({ type: 'comanda.close', id: c.id }, 'u6', t0 - ago * min);
    });
    order(1, 't-2', 'u2', 9, [['hamburguer-artesanal', 2, 'Sem cebola', ['bacon']], ['batata-frita', 1], ['chope-500-ml', 2]]);
    mark(['i1-2'], 'pronto', 'u5', 3); mark(['i1-0'], 'preparo', 'u4', 6);
    order(2, 't-5', 'u3', 27, [['picanha-na-chapa', 1, 'Mal passado'], ['porcao-de-arroz', 2], ['caipirinha', 2]]);
    mark(['i2-2'], 'pronto', 'u5', 20); mark(['i2-2'], 'retirado', 'u3', 19); mark(['i2-0'], 'preparo', 'u4', 22); mark(['i2-1'], 'pronto', 'u4', 2);
    order(3, 't-7', 'u2', 4, [['pizza-margherita', 1, 'Massa fina'], ['suco-de-laranja', 2, 'Sem gelo'], ['agua-com-gas', 1]]);
    order(4, 't-10', 'u3', 52, [['peixe-grelhado', 2], ['taca-de-vinho', 2], ['pudim', 2]]);
    mark(['i4-0', 'i4-1', 'i4-2'], 'pronto', 'u4', 34); mark(['i4-0', 'i4-1', 'i4-2'], 'retirado', 'u3', 32); run({ type: 'comanda.update', id: 'k4', bill: true }, 'u3', t0 - min);
    order(5, null, 'u5', 6, [['x-bacon', 1], ['refrigerante-lata', 1]], 'Marcos');
    this.ready = true; this.emit();
  }
  as(role) { this.me = Object.values(this.view.users).find(u => u.role === role && u.active) || { id: 'x' + role, name: 'Teste', role, active: true }; this.emit(); }
  send(op) {
    if (op.type === 'comanda.reopen' || op.type === 'nota.emit') op = { ...op, record: this.archive.find(a => a.id === op.id) };
    const r = apply(this.view, op, this.me, Date.now()), v = copyState(this.view);
    patch(v, r.changes); this.view = v;
    if (r.archive) this.archive.unshift(r.archive); if (r.unarchive) this.archive = this.archive.filter(a => a.id !== r.unarchive);
    this.me = v.users[this.me.id] || this.me; this.emit();
    for (const [c, id, d] of r.changes) if (c === 'notas' && d?.status === 'fila') setTimeout(() => this.nota(id, { status: 'autorizada', numero: '1', serie: '1', chave: '0'.repeat(44), url: 'endereço de consulta do seu estado', prot: 'simulado' }), 1500);
  }
  nota(id, o) { const v = copyState(this.view), n = v.notas[id]; if (!n) return; v.notas[id] = { ...n, ...o }; this.view = v; const a = this.archive.find(x => x.id === id); if (a) { a.nota = v.notas[id]; const t = a.totals; a.nota.pays = a.comanda.payments.map(p => ({ ...p, value: Math.round(p.value * (t.sub - t.disc) / t.total) })); } this.emit(); }
  async post(p, d) { if (p === 'nota-cancelar') { if (d.reason.trim().length < 15) throw new Error('Explique o motivo com pelo menos 15 letras.'); this.nota(d.id, { status: 'cancelada', msg: d.reason }); } else throw new Error('Na demonstração não há impressora ligada.'); }
  async printers() { return { printers: ['EPSON TM-T20 (exemplo)', 'ELGIN i9 (exemplo)'] }; }
  async call(op) { this.send(op); }
  image(blob) { return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); }); }
  async report(from, to) { const l = this.archive.filter(a => a.closedAt >= from && a.closedAt < to); return { report: report(l), closed: l }; }
  async net() { return { addresses: ['http://192.168.0.10:8090'], clients: 5, version: 'demonstração' }; }
}
