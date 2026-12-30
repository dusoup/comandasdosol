import { html, render, useState, useEffect, useRef } from './lib/preact.js';
import { CANCEL_REASONS, METHODS, NOTA, ROLES, STATUS, can, conf, validDoc, comandaItems, isLate, itemTotal, newId, priceOf, totals, unitOf } from './core.js';
import { billDoc, danfeDoc, orderDoc } from './receipt.js';
import { Demo, Remote, local } from './store.js';
import { paint } from './themes.js';
import { Manage, Availability } from './manage.js';
import { Confirm, Field, Flow, Slip, Ico, Img, Money, Seg, Sheet, Toggle, beep, brl, go, hhmm, mins, norm, plural, printNode, toast, toasts } from './ui.js';

const store = globalThis.COMANDA_DEMO ? new Demo() : new Remote();
export const vals = o => Object.values(o);
const byTable = (a, b) => a.order - b.order;

// ---------- entrada ----------
function Brand({ s }) { return html`<div class="brand">${s?.logo && html`<img src=${s.logo} alt="" />`}<b>${s?.name || 'Comandas do Sol'}</b></div>`; }

function Entry() {
  const p = store.pub, [who, setWho] = useState(null), [pin, setPin] = useState(''), [err, setErr] = useState(''), [f, setF] = useState({ company: '', name: '', pin: '' });
  if (!p) return html`<main class="entry"><div class="box"><h1>Sem conexão com o servidor</h1><p>Confira se o computador do restaurante está ligado e se este aparelho está no mesmo Wi-Fi.</p><button class="btn main" onClick=${() => store.boot().catch(() => toast('Ainda sem conexão.', 'bad'))}>Tentar de novo</button></div></main>`;
  const act = async fn => { setErr(''); try { await fn(); } catch (e) { setErr(e.status ? e.message : 'Sem conexão com o servidor.'); setPin(''); } };
  if (p.setup) return html`<main class="entry"><form class="box" onSubmit=${e => { e.preventDefault(); act(() => store.setup(f)); }}>
    <h1>Vamos começar</h1><p>Crie a conta do administrador. As contas dos garçons, da cozinha e do balcão você cria depois, em Gestão.</p>
    <${Field} label="Nome do restaurante"><input id="s-company" required maxlength="60" value=${f.company} onInput=${e => setF({ ...f, company: e.target.value })} /><//>
    <${Field} label="Seu nome"><input id="s-name" required maxlength="30" value=${f.name} onInput=${e => setF({ ...f, name: e.target.value })} /><//>
    <${Field} label="Sua senha" hint="Pelo menos 4 números ou letras"><input id="s-pin" type="password" autocomplete="new-password" required minlength="4" value=${f.pin} onInput=${e => setF({ ...f, pin: e.target.value })} /><//>
    ${err && html`<p class="err" role="alert">${err}</p>`}<button class="btn main big">Criar e entrar</button></form></main>`;
  const enter = v => act(() => store.login(who.id, v)), key = k => setPin(x => (k === '<' ? x.slice(0, -1) : x + k));
  return html`<main class="entry"><${Brand} s=${p.settings} />
    ${!who ? html`<div class="box"><h1>Quem está usando?</h1><div class="people">${p.users.sort((a, b) => a.name.localeCompare(b.name)).map(u => html`<button key=${u.id} onClick=${() => { setWho(u); setPin(''); }}><b>${u.name}</b><small>${ROLES[u.role]}</small></button>`)}</div></div>`
      : html`<form class="box pin" onSubmit=${e => { e.preventDefault(); enter(pin); }}><button type="button" class="btn ghost back" onClick=${() => { setWho(null); setErr(''); }}><${Ico} n="back" /> Trocar</button>
      <h1>Olá, ${who.name}</h1><input id="pin" type="password" aria-label="Senha" autocomplete="current-password" placeholder="Senha" autofocus value=${pin} onInput=${e => setPin(e.target.value)} />
      <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '<', 0].map(k => html`<button type="button" aria-label=${k === '<' ? 'Apagar' : k} onClick=${() => key(k)}>${k === '<' ? html`<${Ico} n="back" />` : k}</button>`)}<button class="ok" aria-label="Entrar"><${Ico} n="check" /></button></div>
      ${err && html`<p class="err" role="alert">${err}</p>`}</form>`}</main>`;
}

// ---------- item de pedido ----------
const act = (op, msg, undo) => { if (go(() => store.send(op)) && msg) toast(msg, '', undo && (() => go(() => store.send(undo)))); };
export const setStatus = (items, status, reason) => {
  const l = items.filter(i => i.status !== status); if (!l.length) return;
  const prev = l[0].status, same = l.every(i => i.status === prev);
  const what = l.length === 1 ? `${l[0].qty}x ${l[0].name}` : plural(l.length, 'item', 'itens');
  act({ type: 'item.status', ids: l.map(i => i.id), status, reason }, `${what}: ${STATUS[status].toLowerCase()}`, same && { type: 'item.status', ids: l.map(i => i.id), status: prev });
};
export const where = (v, i) => { const t = v.tables[i.tableId], c = v.comandas[i.comandaId]; return (t ? `Mesa ${t.name}` : 'Viagem') + (c?.label ? ` · ${c.label}` : ''); };
const Tag = ({ i, late }) => html`<span class=${`tag ${late ? 'late' : i.status}`}>${late ? (i.status === 'pronto' ? 'Pronto, atrasado' : 'Atrasado') : STATUS[i.status]}</span>`;
const Lines = ({ i }) => html`${(i.extras || []).map(e => html`<small class="ex">+ ${e.name}</small>`)}${i.note && html`<small class="note">${i.note}</small>`}`;

function ItemSheet({ i, ctx, close }) {
  const { v, s, me, now } = ctx, [cancel, setCancel] = useState(false), [why, setWhy] = useState(''), late = isLate(i, s, now);
  const done = i.status === 'cancelado', canCancel = can(me.role, 'cancel', s) && (i.status !== 'retirado' || can(me.role, 'cancelDelivered', s));
  const to = (st, r) => { setStatus([i], st, r); close(); };
  return html`<${Sheet} title=${`${i.qty}x ${i.name}`} close=${close}>
    <p class="sub">${where(v, i)} · ${brl(itemTotal(i) || unitOf(i) * i.qty)} · <${Tag} i=${i} late=${late} /></p><${Lines} i=${i} />
    ${cancel ? html`<h3>Por que cancelar?</h3><div class="chips">${CANCEL_REASONS.map(r => html`<button class="chip" onClick=${() => to('cancelado', r)}>${r}</button>`)}</div>
      <form class="row" onSubmit=${e => { e.preventDefault(); to('cancelado', why); }}><input id="why" aria-label="Outro motivo" placeholder="Outro motivo" value=${why} onInput=${e => setWhy(e.target.value)} /><button class="btn bad">Cancelar item</button></form>`
    : html`<div class="stack">
      ${done ? html`<button class="btn" onClick=${() => to(i.before || 'novo')}>Desfazer cancelamento</button>` : html`
      ${i.status !== 'retirado' && html`<button class="btn main big" onClick=${() => to('retirado')}><${Ico} n="check" /> Marcar como retirado</button>`}
      <div class="two">${['novo', 'preparo', 'pronto'].filter(x => x !== i.status).map(x => html`<button class="btn" onClick=${() => to(x)}>${x === 'novo' ? 'Voltar para a fila' : STATUS[x]}</button>`)}
      ${i.status !== 'retirado' && html`<button class="btn warn" onClick=${() => { act({ type: 'item.late', ids: [i.id], late: !i.late }, i.late ? 'Marcação de atraso removida' : 'Marcado como atrasado'); close(); }}>${i.late ? 'Tirar atraso' : 'Marcar atrasado'}</button>`}
      ${canCancel && html`<button class="btn bad" onClick=${() => setCancel(true)}>Cancelar item</button>`}</div>`}</div>`}
    <ul class="hist">${Object.entries(i.at).sort((a, b) => a[1] - b[1]).map(([k, t]) => html`<li><span>${hhmm(t)}</span> ${k === 'novo' ? 'Pedido' : STATUS[k]} por ${i.who[k] || i.by.name}${k === 'cancelado' && i.reason ? ` (${i.reason})` : ''}</li>`)}</ul><//>`;
}

// ---------- mesas ----------
function Tables({ ctx, open }) {
  const { v, s, now } = ctx, tabs = vals(v.tables).sort(byTable), areas = [...new Set(tabs.map(t => t.area))], [find, setFind] = useState('');
  const info = cs => {
    const items = cs.flatMap(c => comandaItems(v, c.id)), ready = items.filter(i => i.status === 'pronto').length, late = items.some(i => isLate(i, s, now));
    return { total: cs.reduce((a, c) => a + totals(c, comandaItems(v, c.id)).total, 0), ready, late, bill: cs.some(c => c.bill), since: Math.min(...cs.map(c => c.openedAt)) };
  };
  const Tile = ({ name, cs, click, label }) => {
    const x = cs.length && info(cs), st = !x ? '' : x.late ? 'late' : x.ready ? 'pronto' : x.bill ? 'bill' : 'busy';
    return html`<button class=${'table ' + st} onClick=${click}><b>${name}</b>${x ? html`<span class="st">${x.late ? 'Atrasado' : x.ready ? plural(x.ready, 'pronto', 'prontos') : x.bill ? 'Pediu a conta' : label || (cs.length > 1 ? `${cs.length} comandas` : cs[0].label || 'Ocupada')}</span><span class="ft"><span>${brl(x.total)}</span><span>${mins(now - x.since)}</span></span>` : html`<span class="st">Livre</span>`}</button>`;
  };
  const go2 = vals(v.comandas).filter(c => !c.tableId).sort((a, b) => a.no - b.no), n = norm(find), hit = t => !n || norm(t.name).includes(n) || vals(v.comandas).some(c => c.tableId === t.id && norm(c.label).includes(n));
  const busy = new Set(vals(v.comandas).map(c => c.tableId));
  return html`<main class="page"><div class="head"><h1>Mesas</h1><p>${tabs.filter(t => busy.has(t.id)).length} ocupadas, ${tabs.filter(t => !busy.has(t.id)).length} livres</p>
    <label class="search"><${Ico} n="search" /><input id="find" type="search" placeholder="Mesa ou cliente" value=${find} onInput=${e => setFind(e.target.value)} /></label></div>
    <div class="areas">${areas.map(a => { const l = tabs.filter(t => t.area === a && hit(t)); return l.length > 0 && html`<section key=${a} style=${`--n:${l.length}`}>${areas.length > 1 && html`<h2>${a}</h2>`}<div class="tables">${l.map(t => html`<${Tile} key=${t.id} name=${t.name} cs=${vals(v.comandas).filter(c => c.tableId === t.id)} click=${() => open({ tableId: t.id })} />`)}</div></section>`; })}
    ${!tabs.length && html`<p class="empty">Nenhuma mesa cadastrada. O administrador cria em Gestão, Mesas.</p>`}
    <section style=${`--n:${go2.length + 1}`}><h2>Viagem e balcão</h2><div class="tables go">${go2.map(c => html`<${Tile} key=${c.id} name=${c.label || `Nº ${c.no}`} label=${`Comanda ${c.no}`} cs=${[c]} click=${() => open({ comandaId: c.id })} />`)}<button class="table add" onClick=${() => open({})}><${Ico} n="plus" /><span class="st">Novo pedido</span></button></div></section></div></main>`;
}

// ---------- pedido ----------
const lineKey = l => l.productId + '|' + l.note + '|' + l.extras.join();
function Order({ ctx, target, close, bill }) {
  const { v, s, me, now } = ctx, table = v.tables[target.tableId];
  const cs = table ? vals(v.comandas).filter(c => c.tableId === table.id).sort((a, b) => a.no - b.no) : vals(v.comandas).filter(c => c.id === target.comandaId);
  const [sel, setSel] = useState(target.comandaId || cs[0]?.id || 'nova'), c = cs.find(x => x.id === sel) || null;
  const key = 'carrinho:' + (c?.id || 'nova-' + (table?.id || 'viagem'));
  const [cart, setCartRaw] = useState(() => local.get(key, [])), [label, setLabel] = useState(''), [people, setPeople] = useState(2);
  const [tab, setTab] = useState(cs.length && !local.get(key, []).length ? 'conta' : 'menu'), [cat, setCat] = useState('all'), [find, setFind] = useState(''), [edit, setEdit] = useState(null), [item, setItem] = useState(null), [more, setMore] = useState(false);
  useEffect(() => { setCartRaw(local.get(key, [])); }, [key]);
  const setCart = f => setCartRaw(old => { const n = f(old).filter(l => l.qty > 0); local.set(key, n.length ? n : null); return n; });
  const prods = vals(v.products).filter(p => !p.deleted), cats = vals(v.categories).filter(x => prods.some(p => p.categoryId === x.id)).sort(byTable), n = norm(find);
  const list = prods.filter(p => (n ? norm(p.name).includes(n) || p.code === find.trim() : cat === 'all' || (cat === 'promo' ? p.promo : p.categoryId === cat)))
    .sort((a, b) => (n ? (b.code === find.trim()) - (a.code === find.trim()) : 0) || (v.categories[a.categoryId]?.order ?? 99) - (v.categories[b.categoryId]?.order ?? 99) || (a.code || 'z').localeCompare(b.code || 'z', 'pt', { numeric: true }) || a.name.localeCompare(b.name));
  const lines = cart.filter(l => v.products[l.productId] && !v.products[l.productId].deleted), qty = lines.reduce((a, l) => a + l.qty, 0);
  const lineUnit = l => { const p = v.products[l.productId]; return priceOf(p) + l.extras.reduce((a, x) => a + (p.extras.find(e => e.id === x)?.price || 0), 0); };
  const sum = lines.reduce((a, l) => a + lineUnit(l) * l.qty, 0);
  const add = p => { if (!p.available) return toast(`${p.name} está em falta.`, 'bad'); navigator.vibrate?.(12); const l = { id: newId(), productId: p.id, qty: 1, note: '', extras: [] }; setCart(o => { const x = o.find(y => lineKey(y) === lineKey(l)); return x ? o.map(y => (y === x ? { ...y, qty: Math.min(99, y.qty + 1) } : y)) : [...o, l]; }); };
  const step = (l, d) => setCart(o => o.map(x => (x.id === l.id ? { ...x, qty: Math.min(99, x.qty + d) } : x)));
  const send = () => {
    const out = lines.find(l => !v.products[l.productId].available); if (out) return toast(`${v.products[out.productId].name} acabou. Tire do pedido para enviar.`, 'bad');
    const st = k => lines.filter(l => v.products[l.productId].station === k).reduce((a, l) => a + l.qty, 0);
    const msg = [st('cozinha') && `${st('cozinha')} na cozinha`, st('balcao') && `${st('balcao')} no balcão`, st('direto') && `${st('direto')} direto`].filter(Boolean).join(', ');
    if (go(() => store.send({ type: 'order.send', orderId: newId(), comandaId: c?.id || newId(), tableId: table?.id || null, separate: !c && cs.length > 0, label, people, items: lines }))) { setCart(() => []); toast(store.online ? `Pedido enviado: ${msg}` : 'Pedido guardado. Vai para o preparo quando o Wi-Fi voltar.'); close(); }
  };
  const items = c ? comandaItems(v, c.id) : [], t = c && totals(c, items);
  const free = vals(v.tables).sort(byTable), upd = (o, m) => act({ type: 'comanda.update', id: c.id, ...o }, m);
  const title = table ? `Mesa ${table.name}` : c ? c.label || `Comanda ${c.no}` : 'Viagem e balcão';
  return html`<div class="order"><header class="obar"><button class="icon" aria-label="Voltar" onClick=${close}><${Ico} n="back" /></button><h1>${title}</h1>
      ${(cs.length > 0 && table) && html`<div class="chips tabs">${cs.map(x => html`<button class=${'chip ' + (x.id === sel ? 'on' : '')} onClick=${() => setSel(x.id)}>${x.label || `Comanda ${x.no}`}</button>`)}<button class=${'chip ' + (!c ? 'on' : '')} onClick=${() => { setSel('nova'); setTab('menu'); }}>+ Separada</button></div>`}
      <div class="only-s"><${Seg} v=${tab} set=${setTab} o=${{ menu: 'Cardápio', conta: `Comanda${items.length ? ` (${items.length})` : ''}` }} /></div></header>
    <div class=${'cols show-' + tab}>
      <section class="menu"><label class="search"><${Ico} n="search" /><input id="find-p" type="search" placeholder="Nome ou código" value=${find} onInput=${e => setFind(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter' && list[0]) { add(list[0]); setFind(''); } }} /></label>
        <div class="chips cats">${[{ id: 'all', name: 'Tudo' }, ...(prods.some(p => p.promo) ? [{ id: 'promo', name: 'Ofertas' }] : []), ...cats].map(x => html`<button class=${'chip ' + (cat === x.id && !n ? 'on' : '')} onClick=${() => { setCat(x.id); setFind(''); }}>${x.name}</button>`)}</div>
        <div class="prods">${list.map(p => { const q = lines.filter(l => l.productId === p.id).reduce((a, l) => a + l.qty, 0); return html`<button key=${p.id} class=${'prod ' + (p.available ? '' : 'off')} onClick=${() => add(p)}><${Img} src=${p.img} name=${p.name} /><span class="pn">${p.name}</span><span class="pp">${p.available ? html`${p.promo && html`<s>${brl(p.price)}</s> `}<b class=${p.promo ? 'promo' : ''}>${brl(priceOf(p))}</b>` : 'Em falta'}</span>${p.code && html`<i class="code">${p.code}</i>`}${q > 0 && html`<i class="q">${q}</i>`}</button>`; })}</div>
        ${!list.length && html`<p class="empty">${prods.length ? 'Nada encontrado.' : 'O cardápio está vazio. O administrador cadastra em Gestão, Cardápio.'}</p>`}</section>
      <aside class="ticket"><div class="paper">
        ${!c && html`<div class="new"><${Field} label=${table ? 'Nome do cliente (opcional)' : 'Nome do cliente'}><input id="label" maxlength="40" value=${label} onInput=${e => setLabel(e.target.value)} /><//>${table && html`<${Field} label="Pessoas"><div class="stepper"><button aria-label="Menos" onClick=${() => setPeople(Math.max(1, people - 1))}>−</button><b>${people}</b><button aria-label="Mais" onClick=${() => setPeople(people + 1)}>+</button></div><//>`}</div>`}
        ${lines.length > 0 && html`<h2>A enviar</h2><ul class="lines">${lines.map(l => { const p = v.products[l.productId]; return html`<li key=${l.id}><div class="stepper"><button aria-label="Menos" onClick=${() => step(l, -1)}>−</button><b>${l.qty}</b><button aria-label="Mais" onClick=${() => step(l, 1)}>+</button></div><button class="ln" onClick=${() => setEdit(l)}><span>${p.name}</span>${l.extras.map(x => html`<small class="ex">+ ${p.extras.find(e => e.id === x)?.name}</small>`)}${l.note ? html`<small class="note">${l.note}</small>` : html`<small class="hint">Toque para observação</small>`}</button><span class="v">${brl(lineUnit(l) * l.qty)}</span></li>`; })}</ul>`}
        ${c && html`<h2>${lines.length ? 'Já pedido' : 'Pedido'}</h2><ul class="lines">${items.map(i => html`<li key=${i.id} class=${i.status}><b class="qt">${i.qty}x</b><button class="ln" onClick=${() => setItem(i.id)}><span>${i.name}</span><${Lines} i=${i} /><${Tag} i=${i} late=${isLate(i, s, now)} /></button><span class="v">${brl(itemTotal(i))}</span>${i.status !== 'cancelado' && html`<button class="icon rep" aria-label=${`Repetir ${i.name}`} title="Repetir" onClick=${() => { const p = v.products[i.productId]; p && !p.deleted ? add(p) : toast('Esse produto saiu do cardápio.', 'bad'); }}><${Ico} n="repeat" /></button>`}</li>`)}</ul>
          <dl class="sum"><div><dt>Subtotal</dt><dd>${brl(t.sub)}</dd></div>${t.disc > 0 && html`<div><dt>Desconto</dt><dd>− ${brl(t.disc)}</dd></div>`}${t.service > 0 && html`<div><dt>Serviço ${c.servicePct}%</dt><dd>${brl(t.service)}</dd></div>`}<div class="tot"><dt>Total</dt><dd>${brl(t.total)}</dd></div>${c.people > 1 && html`<div><dt>Por pessoa (${c.people})</dt><dd>${brl(Math.ceil(t.total / c.people))}</dd></div>`}</dl>
          <div class="two">${can(me.role, 'pay', s) ? html`<button class="btn main" onClick=${() => bill(c.id)}>Receber conta</button>` : html`<button class="btn main" onClick=${() => { upd({ bill: !c.bill }, c.bill ? 'Pedido de conta desfeito' : 'O caixa foi avisado'); }}>${c.bill ? 'Desfazer pedido de conta' : 'Pedir a conta'}</button>`}<button class="btn" onClick=${() => setMore(true)}>Mais opções</button></div>`}
        ${!c && !lines.length && html`<p class="empty">Toque nos produtos para montar o pedido.</p>`}</div></aside></div>
    ${qty > 0 && html`<div class="sendbar"><button class="peek only-s" onClick=${() => setTab(tab === 'menu' ? 'conta' : 'menu')}>${tab === 'menu' ? 'Ver pedido' : 'Cardápio'}</button><button class="btn send" onClick=${send}><span>Enviar ${plural(qty, 'item', 'itens')}</span><b>${brl(sum)}</b></button></div>`}
    ${edit && html`<${LineSheet} l=${edit} p=${v.products[edit.productId]} notes=${v.categories[v.products[edit.productId].categoryId]?.notes || []} close=${() => setEdit(null)} save=${l => { setCart(o => o.map(x => (x.id === l.id ? l : x))); setEdit(null); }} />`}
    ${item && v.items[item] && html`<${ItemSheet} i=${v.items[item]} ctx=${ctx} close=${() => setItem(null)} />`}
    ${more && c && html`<${Sheet} title="Opções da comanda" close=${() => setMore(false)}>
      <${Field} label="Nome do cliente"><input id="c-label" maxlength="40" value=${c.label} onChange=${e => upd({ label: e.target.value })} /><//>
      <${Field} label="Pessoas"><div class="stepper"><button aria-label="Menos" onClick=${() => c.people > 1 && upd({ people: c.people - 1 })}>−</button><b>${c.people}</b><button aria-label="Mais" onClick=${() => upd({ people: c.people + 1 })}>+</button></div><//>
      <${Field} label="Mudar de mesa"><select id="c-table" value=${c.tableId || ''} onChange=${e => { upd({ tableId: e.target.value || null }, 'Comanda transferida'); close(); }}><option value="">Viagem e balcão</option>${free.map(x => html`<option value=${x.id}>Mesa ${x.name}${vals(v.comandas).some(y => y.tableId === x.id) ? ' (ocupada)' : ''}</option>`)}</select><//>
      <${Field} label="Juntar com outra comanda"><select id="c-merge" value="" onChange=${e => { act({ type: 'comanda.merge', id: c.id, into: e.target.value }, 'Comandas juntas'); close(); }}><option value="">Escolha</option>${vals(v.comandas).filter(x => x.id !== c.id).map(x => html`<option value=${x.id}>${x.tableId ? 'Mesa ' + v.tables[x.tableId]?.name : 'Viagem'} · ${x.label || 'comanda ' + x.no}</option>`)}</select><//><//>`}</div>`;
}
function LineSheet({ l, p, notes, close, save }) {
  const [x, set] = useState(l), parts = x.note.split(', ').filter(Boolean), flip = n => set({ ...x, note: (parts.includes(n) ? parts.filter(y => y !== n) : [...parts, n]).join(', ') });
  return html`<${Sheet} title=${p.name} close=${close}>${p.desc && html`<p class="sub">${p.desc}</p>`}
    ${p.extras.length > 0 && html`<h3>Adicionais</h3><div class="chips">${p.extras.map(e => html`<button class=${'chip ' + (x.extras.includes(e.id) ? 'on' : '')} onClick=${() => set({ ...x, extras: x.extras.includes(e.id) ? x.extras.filter(y => y !== e.id) : [...x.extras, e.id] })}>${e.name} + ${brl(e.price)}</button>`)}</div>`}
    <h3>Observação</h3>${notes.length > 0 && html`<div class="chips">${notes.map(n => html`<button class=${'chip ' + (parts.includes(n) ? 'on' : '')} onClick=${() => flip(n)}>${n}</button>`)}</div>`}
    <textarea id="l-note" rows="2" maxlength="160" aria-label="Observação" placeholder="Escreva aqui" value=${x.note} onInput=${e => set({ ...x, note: e.target.value })}></textarea>
    <div class="two"><button class="btn bad" onClick=${() => save({ ...x, qty: 0 })}>Tirar do pedido</button><button class="btn main" onClick=${() => save(x)}>Salvar</button></div><//>`;
}

// ---------- cozinha e balcão ----------
const printTicket = (ctx, l, st) => output(ctx, 'pedido', l[0].orderId, orderDoc(where(ctx.v, l[0]), l), st);
function Station({ ctx, st }) {
  const { v, s, now } = ctx, [open, setOpen] = useState(null), [tab, setTab] = useState('fila');
  const all = vals(v.items).filter(i => i.station === st), groups = {};
  for (const i of all.filter(i => i.status === 'novo' || i.status === 'preparo').sort((a, b) => a.at.novo - b.at.novo || a.seq - b.seq)) (groups[i.orderId] ||= []).push(i);
  const ready = all.filter(i => i.status === 'pronto').sort((a, b) => a.at.pronto - b.at.pronto), q = Object.values(groups);
  return html`<main class=${'page kds show-' + tab}><div class="head"><h1>${st === 'cozinha' ? 'Cozinha' : 'Balcão'}</h1><p>${plural(q.length, 'pedido na fila', 'pedidos na fila')}</p><div class="only-s"><${Seg} v=${tab} set=${setTab} o=${{ fila: `Na fila (${q.length})`, prontos: `Prontos (${ready.length})` }} /></div></div>
    <div class="kcols"><div class="tickets"><${Flow} min=${290} list=${q.map(l => { const late = l.some(i => isLate(i, s, now)); return { h: 2 + l.length + l.filter(i => i.note).length * 0.4, el: html`<article key=${l[0].orderId} class=${'paper kt ' + (late ? 'late' : '')}><header><b>${where(v, l[0])}</b><time>${mins(now - l[0].at.novo)}</time><small>${l[0].by.name}, ${hhmm(l[0].at.novo)}${late ? ' · atrasado' : ''}</small></header>
      <ul>${l.map(i => html`<li key=${i.id} class=${i.status}><button class="ln" onClick=${() => setOpen(i.id)}><b>${i.qty}x ${i.name}</b><${Lines} i=${i} /></button><button class=${'btn step ' + i.status} onClick=${() => setStatus([i], i.status === 'novo' ? 'preparo' : 'pronto')}>${i.status === 'novo' ? 'Preparar' : 'Pronto'}</button></li>`)}</ul>
      <footer>${!store.demo && html`<button class="icon" aria-label="Imprimir" onClick=${() => printTicket(ctx, l, st)}><${Ico} n="print" /></button>`}${l.length > 1 && html`<button class="btn main" onClick=${() => setStatus(l, 'pronto')}>Tudo pronto</button>`}</footer></article>` }; })} />
      ${!q.length && html`<p class="empty">Nenhum pedido na fila. Os novos aparecem aqui sozinhos, com aviso sonoro.</p>`}</div>
    <aside class="ready"><h2>Esperando o garçom</h2>${ready.map(i => html`<${Row} key=${i.id} i=${i} ctx=${ctx} open=${setOpen} />`)}${!ready.length && html`<p class="empty">Nada esperando.</p>`}</aside></div>
    ${open && v.items[open] && html`<${ItemSheet} i=${v.items[open]} ctx=${ctx} close=${() => setOpen(null)} />`}</main>`;
}
const Row = ({ i, ctx, open }) => { const late = isLate(i, ctx.s, ctx.now); return html`<div class=${'rowi ' + (late ? 'late' : '')}><button class="ln" onClick=${() => open(i.id)}><small>${where(ctx.v, i)} · ${mins(ctx.now - (i.at.pronto || i.at.novo))}</small><b>${i.qty}x ${i.name}</b><${Lines} i=${i} /></button>${i.status === 'pronto' ? html`<button class="btn main" onClick=${() => setStatus([i], 'retirado')}>Retirado</button>` : html`<${Tag} i=${i} late=${late} />`}</div>`; };

// ---------- retirada ----------
function Pickup({ ctx }) {
  const { v, s, now, me } = ctx, [open, setOpen] = useState(null), [mine, setMine] = useState(local.get('minhas', false));
  const own = i => !mine || i.by.id === me.id || v.comandas[i.comandaId]?.openedBy.id === me.id;
  const ready = vals(v.items).filter(i => i.status === 'pronto' && own(i)).sort((a, b) => a.at.pronto - b.at.pronto), groups = {};
  for (const i of ready) (groups[i.comandaId] ||= []).push(i);
  const wait = vals(v.items).filter(i => ['novo', 'preparo'].includes(i.status) && own(i)).sort((a, b) => isLate(b, s, now) - isLate(a, s, now) || a.at.novo - b.at.novo);
  const late = i => act({ type: 'item.late', ids: [i.id], late: !i.late }, i.late ? 'Marcação de atraso removida' : `${i.name}: atrasado`);
  return html`<main class="page"><div class="head"><h1>Retirada</h1><p>${ready.length ? plural(ready.length, 'item pronto', 'itens prontos') : 'Nada pronto agora'}</p><${Seg} v=${mine ? 'm' : 't'} set=${x => { setMine(x === 'm'); local.set('minhas', x === 'm'); }} o=${{ t: 'Todas as mesas', m: 'Só as minhas' }} /></div>
    <div class="tickets"><${Flow} min=${290} list=${Object.values(groups).map(l => ({ h: 1 + l.length * 1.6, el: html`<article key=${l[0].comandaId} class="paper kt rd"><header><b>${where(v, l[0])}</b><time>${mins(now - l[0].at.pronto)}</time><small>Pronto desde ${hhmm(l[0].at.pronto)}</small></header>
      <ul>${l.map(i => html`<li key=${i.id}><button class="ln" onClick=${() => setOpen(i.id)}><b>${i.qty}x ${i.name}</b><${Lines} i=${i} /><small>${i.station === 'cozinha' ? 'Na cozinha' : 'No balcão'}${isLate(i, s, now) ? ' · atrasado' : ''}</small></button><div class="acts"><button class="btn main" onClick=${() => setStatus([i], 'retirado')}>Retirado</button><button class="btn warn" aria-pressed=${i.late} onClick=${() => late(i)}>Atrasado</button><button class="btn bad" onClick=${() => setOpen(i.id)}>Cancelar</button></div></li>`)}</ul>
      ${l.length > 1 && html`<footer><button class="btn main" onClick=${() => setStatus(l, 'retirado')}>Retirar tudo</button></footer>`}</article>` }))} /></div>
    ${wait.length > 0 && html`<section><h2>Ainda em preparo</h2><div class="rows">${wait.map(i => html`<${Row} key=${i.id} i=${i} ctx=${ctx} open=${setOpen} />`)}</div></section>`}
    ${open && v.items[open] && html`<${ItemSheet} i=${v.items[open]} ctx=${ctx} close=${() => setOpen(null)} />`}</main>`;
}

// ---------- caixa ----------
// Usa a impressora térmica configurada; sem ela, abre a impressão do navegador.
export async function output(ctx, what, id, doc, dest = 'caixa') {
  if (conf(ctx.v, 'printers')[dest].kind === 'nenhuma') return printNode(html`<${Slip} doc=${doc} />`);
  try { await store.post('print', { what, id, dest }); toast('Enviado para a impressora'); } catch (e) { toast(e.message, 'bad'); }
}
const NotaTag = ({ n }) => html`<span class=${'tag ' + { fila: 'preparo', enviando: 'preparo', autorizada: 'pronto', rejeitada: 'late', cancelada: '' }[n.status]}>NFC-e ${NOTA[n.status].toLowerCase()}${n.env === 'homologacao' ? ' (teste)' : ''}</span>`;
function Closed({ ctx, r, close, reload }) {
  const { s, v } = ctx, f = conf(v, 'fiscal'), n = v.notas[r.id] || r.nota, [why, setWhy] = useState(null), rec = { ...r, nota: n, items: r.items.map(i => ({ ...i, code: v.products[i.productId]?.code })) }, ok = n?.status === 'autorizada', [see, setSee] = useState(ok ? 'nota' : 'conta');
  const bill = billDoc(s, r.comanda, r.items, r.tableName, r.closedAt), doc = ok && see === 'nota' ? danfeDoc(s, f, rec, n) : bill;
  const act2 = async (fn, msg, end) => { try { await fn(); toast(msg); reload(); if (end) close(); } catch (e) { toast(e.message, 'bad'); } };
  return html`<${Sheet} title=${r.tableName ? `Mesa ${r.tableName}` : 'Viagem'} close=${close}>${n && html`<p><${NotaTag} n=${n} /> ${n.msg}</p>`}
    ${ok && html`<${Seg} v=${see} set=${setSee} o=${{ nota: 'NFC-e', conta: 'Conta' }} />`}<${Slip} doc=${doc} />
    ${!store.demo && html`<button class="btn main big" onClick=${() => output(ctx, ok && see === 'nota' ? 'nota' : 'conta', r.id, doc)}><${Ico} n="print" /> Imprimir</button>`}
    ${why === null ? html`<div class="two">${f.on && (!n || n.status === 'rejeitada') && html`<button class="btn" onClick=${() => act2(() => store.call({ type: 'nota.emit', id: r.id }), 'Nota na fila de envio')}>${n ? 'Enviar NFC-e de novo' : 'Emitir NFC-e'}</button>`}
      ${ok ? html`<button class="btn bad" onClick=${() => setWhy('')}>Cancelar NFC-e</button>` : html`<button class="btn" onClick=${() => act2(() => store.call({ type: 'comanda.reopen', id: r.id }), 'Conta reaberta', true)}>Reabrir conta</button>`}</div>`
    : html`<form class="stack" onSubmit=${e => { e.preventDefault(); act2(() => store.post('nota-cancelar', { id: r.id, reason: why }), 'NFC-e cancelada'); }}><${Field} label="Motivo do cancelamento" hint="Pelo menos 15 letras. O prazo costuma ser de 30 minutos após a emissão."><input id="n-why" required minlength="15" maxlength="255" value=${why} onInput=${e => setWhy(e.target.value)} /><//><div class="two"><button type="button" class="btn" onClick=${() => setWhy(null)}>Voltar</button><button class="btn bad">Cancelar na Sefaz</button></div></form>`}<//>`;
}
function Bill({ ctx, id, close }) {
  const { v, s, me, now } = ctx, c = v.comandas[id], [method, setMethod] = useState('pix'), [val, setVal] = useState(null), [parts, setParts] = useState(1), [got, setGot] = useState(null), [see, setSee] = useState(false), [warn, setWarn] = useState(false), fis = conf(v, 'fiscal'), [doc, setDoc] = useState(''), [nota, setNota] = useState(fis.auto);
  if (!c) return null;
  const items = comandaItems(v, id), t = totals(c, items), table = v.tables[c.tableId], open = items.filter(i => !['retirado', 'cancelado'].includes(i.status)), up = o => act({ type: 'comanda.update', id, ...o });
  const amount = Math.min(t.left, val ?? Math.ceil(t.total / parts)), change = method === 'dinheiro' && got > amount ? got - amount : 0;
  const pay = () => { if (go(() => store.send({ type: 'comanda.pay', id, payment: { id: newId(), method, value: amount } }))) { toast(change ? `Recebido. Troco: ${brl(change)}` : `Recebido: ${brl(amount)}`); setVal(null); setGot(null); } };
  const finish = () => { if (go(() => store.send({ type: 'comanda.close', id, doc, nota: fis.on && nota }))) { toast('Conta fechada'); close?.(); } };
  return html`<div class="bill"><div class="paper"><header><b>${table ? `Mesa ${table.name}` : 'Viagem'}</b><small>Comanda ${c.no}${c.label ? ` · ${c.label}` : ''} · aberta às ${hhmm(c.openedAt)} por ${c.openedBy.name}</small></header>
    <ul class="lines">${items.map(i => html`<li key=${i.id} class=${i.status}><b class="qt">${i.qty}x</b><div class="ln"><span>${i.name}</span><${Lines} i=${i} />${i.status !== 'retirado' && html`<${Tag} i=${i} late=${isLate(i, s, now)} />`}</div><span class="v">${brl(itemTotal(i))}</span></li>`)}</ul>
    <dl class="sum"><div><dt>Subtotal</dt><dd>${brl(t.sub)}</dd></div>
      ${can(me.role, 'discount', s) && html`<div class="edit"><dt>Desconto</dt><dd><select id="d-type" aria-label="Tipo de desconto" value=${c.discount.type} onChange=${e => up({ discount: { type: e.target.value, value: 0 } })}><option value="valor">R$</option><option value="pct">%</option></select>${c.discount.type === 'pct' ? html`<input id="d-pct" aria-label="Desconto em porcentagem" inputmode="numeric" value=${c.discount.value} onChange=${e => up({ discount: { type: 'pct', value: parseInt(e.target.value, 10) || 0 } })} />` : html`<${Money} id="d-val" label="Desconto em reais" v=${c.discount.value} set=${x => up({ discount: { type: 'valor', value: x } })} />`}</dd></div>`}
      <div><dt><${Toggle} v=${c.serviceOn} set=${x => up({ serviceOn: x })} label=${`Serviço ${c.servicePct}%`} /></dt><dd>${brl(t.service)}</dd></div>
      <div class="tot"><dt>Total</dt><dd>${brl(t.total)}</dd></div>
      ${c.payments.map(p => html`<div><dt>${METHODS[p.method]}, ${hhmm(p.at)} <button class="link" onClick=${() => act({ type: 'comanda.unpay', id, paymentId: p.id }, 'Pagamento removido')}>Remover</button></dt><dd>− ${brl(p.value)}</dd></div>`)}
      ${t.paid > 0 && html`<div class="tot"><dt>Falta</dt><dd>${brl(t.left)}</dd></div>`}</dl></div>
    <div class="pay">${t.left > 0 ? html`<h2>Receber</h2><div class="chips">${Object.entries(METHODS).map(([k, n]) => html`<button class=${'chip ' + (k === method ? 'on' : '')} onClick=${() => setMethod(k)}>${n}</button>`)}</div>
      <div class="two"><${Field} label="Dividir por"><div class="stepper"><button aria-label="Menos" onClick=${() => { setParts(Math.max(1, parts - 1)); setVal(null); }}>−</button><b>${parts}</b><button aria-label="Mais" onClick=${() => { setParts(parts + 1); setVal(null); }}>+</button></div><//>
      <${Field} label="Valor a receber"><${Money} id="p-val" v=${amount} set=${setVal} /><//></div>
      ${method === 'dinheiro' && html`<${Field} label="Cliente deu" hint=${change ? `Troco: ${brl(change)}` : 'Para calcular o troco'}><${Money} id="p-got" v=${got || 0} set=${setGot} /><//>`}${method === 'pix' && s.pix && html`<p class="sub">Chave Pix: ${s.pix}</p>`}
      <button class="btn main big" onClick=${pay}>Receber ${brl(amount)}</button>`
      : html`${fis.on && html`<h2>Nota fiscal</h2><${Toggle} v=${nota} set=${setNota} label=${`Emitir NFC-e${fis.env === 'homologacao' ? ' (ambiente de teste)' : ''}`} />${nota && html`<${Field} label="CPF ou CNPJ na nota (opcional)" hint=${doc && !validDoc(doc) ? 'Ainda incompleto ou inválido' : ''}><input id="b-doc" autocomplete="off" maxlength="18" value=${doc} onInput=${e => setDoc(e.target.value)} /><//>`}`}
        <button class="btn main big" disabled=${fis.on && nota && !!doc && !validDoc(doc)} onClick=${() => (open.length ? setWarn(true) : finish())}><${Ico} n="check" /> Fechar conta e liberar</button>`}
      <button class="btn" onClick=${() => setSee(true)}><${Ico} n="print" /> Ver conta para imprimir</button></div>
    ${see && html`<${Sheet} title="Conta" close=${() => setSee(false)}><${Slip} doc=${billDoc(s, c, items, table?.name)} />${store.demo ? html`<p class="sub">Na demonstração a impressão fica desligada.</p>` : html`<button class="btn main big" onClick=${() => output(ctx, 'conta', id, billDoc(s, c, items, table?.name))}>Imprimir</button>`}<//>`}
    ${warn && html`<${Confirm} title="Fechar mesmo assim?" text=${`${plural(open.length, 'item ainda não foi retirado', 'itens ainda não foram retirados')}. Ao fechar, saem da fila como retirados.`} yes="Fechar conta" close=${() => setWarn(false)} ok=${finish} />`}</div>`;
}
function Cashier({ ctx, bill, setBill }) {
  const { v, me } = ctx, [tab, setTab] = useState('abertas'), [closed, setClosed] = useState(null), [see, setSee] = useState(null);
  const list = vals(v.comandas).sort((a, b) => b.bill - a.bill || a.openedAt - b.openedAt), day = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return +d; };
  const load = () => store.report(day(), 9e15).then(r => setClosed(r.closed)).catch(e => toast(e.status ? e.message : 'Sem conexão com o servidor.', 'bad'));
  useEffect(() => { if (tab === 'fechadas') load(); }, [tab, list.length, v.notas]);
  const sum = list.reduce((a, c) => a + totals(c, comandaItems(v, c.id)).total, 0), cur = v.comandas[bill];
  return html`<main class=${'page cash ' + (cur ? 'has' : '')}><div class="head"><h1>Caixa</h1><p>${plural(list.length, 'comanda aberta', 'comandas abertas')}, ${brl(sum)}</p>${can(me.role, 'reopen') && html`<${Seg} v=${tab} set=${x => { setTab(x); setBill(null); }} o=${{ abertas: 'Abertas', fechadas: 'Fechadas hoje' }} />`}</div>
    ${tab === 'abertas' ? html`<div class="ccols"><div class="clist">${list.map(c => { const t = totals(c, comandaItems(v, c.id)); return html`<button key=${c.id} class=${(c.id === bill ? 'on ' : '') + (c.bill ? 'ask' : '')} onClick=${() => setBill(c.id)}><b>${c.tableId ? `Mesa ${v.tables[c.tableId]?.name}` : 'Viagem'}</b><span class="v">${brl(t.left)}</span><small>${c.label || `Comanda ${c.no}`}${c.bill ? ' · pediu a conta' : ''}</small></button>`; })}${!list.length && html`<p class="empty">Nenhuma comanda aberta.</p>`}</div>
      ${cur ? html`<div class="cbill"><button class="btn ghost only-s" onClick=${() => setBill(null)}><${Ico} n="back" /> Todas as contas</button><${Bill} key=${bill} ctx=${ctx} id=${bill} close=${() => setBill(null)} /></div>` : html`<p class="empty wide">Escolha uma comanda para receber.</p>`}</div>`
      : html`<div class="rows">${(closed || []).map(r => html`<div class="rowi" key=${r.id}><button class="ln" onClick=${() => setSee(r)}><small>${hhmm(r.closedAt)} · ${r.closedBy.name}</small><b>${r.tableName ? `Mesa ${r.tableName}` : 'Viagem'}${r.comanda.label ? ` · ${r.comanda.label}` : ''}</b>${(v.notas[r.id] || r.nota) && html`<${NotaTag} n=${v.notas[r.id] || r.nota} />`}</button><b>${brl(r.totals.total)}</b><button class="btn" onClick=${() => setSee(r)}>Abrir</button></div>`)}${closed && !closed.length && html`<p class="empty">Nenhuma conta fechada hoje.</p>`}</div>`}
    ${see && html`<${Closed} ctx=${ctx} r=${(closed || []).find(x => x.id === see.id) || see} close=${() => setSee(null)} reload=${load} />`}</main>`;
}

// ---------- aplicativo ----------
const NAV = { mesas: ['Mesas', 'table'], cozinha: ['Cozinha', 'pot'], balcao: ['Balcão', 'glass'], retirada: ['Retirada', 'bell'], caixa: ['Caixa', 'cash'], falta: ['Em falta', 'off'], gestao: ['Gestão', 'gear'] };
const TABS = { admin: ['mesas', 'cozinha', 'balcao', 'retirada', 'caixa', 'gestao'], garcom: ['mesas', 'retirada'], cozinha: ['cozinha', 'falta'], balcao: ['balcao', 'mesas', 'retirada', 'falta'], caixa: ['caixa', 'mesas', 'retirada', 'falta'] };

function App() {
  const [, tick] = useState(0), [tab, setTab] = useState(local.get('aba', '')), [target, setTarget] = useState(null), [bill, setBill] = useState(null), [out, setOut] = useState(false), seen = useRef(null);
  useEffect(() => { const re = () => tick(n => n + 1), u = store.sub(re), t = setInterval(re, 10e3), o = toasts.sub(re); re(); return () => { u(); clearInterval(t); o(); }; }, []);
  const v = store.view, s = (store.ready ? v.settings.main : store.pub?.settings) || null, me = store.me;
  useEffect(() => { if (s) { paint(s); document.title = s.name; } }, [s]);
  // avisos: pedido novo para o setor, item pronto para o garçom
  useEffect(() => {
    if (!store.ready || !me) { seen.current = null; return; }
    const cur = new Map(vals(v.items).map(i => [i.id, i.status])), old = seen.current; seen.current = cur;
    if (!old || store.demo) return;
    const fresh = vals(v.items).filter(i => i.status === 'novo' && !old.has(i.id) && i.station === me.role);
    const done = me.role === 'garcom' ? vals(v.items).filter(i => i.status === 'pronto' && old.get(i.id) !== 'pronto' && old.has(i.id) && (i.by.id === me.id || v.comandas[i.comandaId]?.openedBy.id === me.id)) : [];
    if (fresh.length) { toast(`Pedido novo: ${where(v, fresh[0])}`); if (s.sound) beep(2); }
    if (done.length) { toast(`Pronto: ${done[0].qty}x ${done[0].name}, ${where(v, done[0])}`); if (s.sound) beep(3); navigator.vibrate?.([200, 80, 200]); }
  }, [v]);
  if (!store.ready) return me || (!store.pub && !store.failed) ? html`<p class="boot">Conectando…</p>` : html`<${Entry} /><${Toasts} />`;
  let tabs = TABS[me.role]; if (can(me.role, 'pay', s) && !tabs.includes('caixa')) tabs = [...tabs, 'caixa'];
  const at = tabs.includes(tab) ? tab : tabs[0], ctx = { v, s, me, store, now: store.now() }, items = vals(v.items);
  const count = { cozinha: items.filter(i => i.station === 'cozinha' && i.status === 'novo').length, balcao: items.filter(i => i.station === 'balcao' && i.status === 'novo').length, retirada: items.filter(i => i.status === 'pronto').length, caixa: vals(v.comandas).filter(c => c.bill).length + vals(v.notas).filter(n => n.status === 'rejeitada').length };
  const to = x => { setTab(x); local.set('aba', x); setTarget(null); scrollTo(0, 0); };
  const wait = store.pending.length;
  return html`${store.demo && html`<div class="demo"><span>Demonstração com dados de exemplo. Ver como</span><div class="chips">${Object.entries(ROLES).map(([k, n]) => html`<button class=${'chip ' + (me.role === k ? 'on' : '')} onClick=${() => { store.as(k); setTarget(null); setBill(null); setTab(''); }}>${n}</button>`)}</div>${globalThis.COMANDA_BAIXAR && html`<a href=${globalThis.COMANDA_BAIXAR}>Baixar para Windows</a>`}</div>`}
    <header class="top"><${Brand} s=${s} /><nav>${tabs.map(k => html`<button key=${k} class=${k === at ? 'on' : ''} aria-current=${k === at ? 'page' : null} onClick=${() => to(k)}><${Ico} n=${NAV[k][1]} /><span>${NAV[k][0]}</span>${count[k] > 0 && html`<i>${count[k]}</i>`}</button>`)}</nav>
      <button class="who" onClick=${() => setOut(true)}><b>${me.name}</b><small>${ROLES[me.role]}</small></button></header>
    ${(!store.online || wait > 0) && html`<p class=${'net ' + (store.online ? '' : 'bad')} role="status">${store.online ? 'Enviando…' : 'Sem ligação com o servidor.'} ${wait > 0 && !store.online ? `${plural(wait, 'ação guardada', 'ações guardadas')} neste aparelho, vai sozinho quando o Wi-Fi voltar.` : !store.online ? 'Pode continuar anotando.' : ''}</p>`}
    ${target ? html`<${Order} key=${JSON.stringify(target)} ctx=${ctx} target=${target} close=${() => setTarget(null)} bill=${id => { setBill(id); to('caixa'); }} />`
      : at === 'mesas' ? html`<${Tables} ctx=${ctx} open=${setTarget} />` : at === 'cozinha' || at === 'balcao' ? html`<${Station} key=${at} ctx=${ctx} st=${at} />`
      : at === 'retirada' ? html`<${Pickup} ctx=${ctx} />` : at === 'caixa' ? html`<${Cashier} ctx=${ctx} bill=${bill} setBill=${setBill} />` : at === 'falta' ? html`<${Availability} ctx=${ctx} />` : html`<${Manage} ctx=${ctx} />`}
    ${out && html`<${Sheet} title=${me.name} close=${() => setOut(false)}><p class="sub">${ROLES[me.role]}</p>${store.demo ? html`<p>Na versão instalada, cada pessoa entra com a própria senha.</p>` : html`<button class="btn main big" onClick=${() => store.logout().then(() => setOut(false)).catch(e => toast(e.status || store.pending.length ? e.message : 'Sem conexão com o servidor.', 'bad'))}>Sair desta conta</button>`}<//>`}<${Toasts} />`;
}
function Toasts() { return html`<div class="toasts" role="status">${toasts.list.map(t => html`<div key=${t.id} class=${t.kind}><span>${t.text}</span>${t.undo && html`<button onClick=${() => { toasts.drop(t.id); t.undo(); }}>Desfazer</button>`}</div>`)}</div>`; }

store.onError = store.onNotice = m => toast(m, 'bad');
const root = document.getElementById('app'); root.textContent = '';
render(html`<${App} />`, root);
store.boot().catch(() => { store.failed = true; store.emit(); });
