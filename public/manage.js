import { html, useEffect, useState } from './lib/preact.js';
import { DEFAULT_FISCAL, LIBRARY, METHODS, ROLES, STATIONS, conf, newId, priceOf } from './core.js';
import { THEMES, paint } from './themes.js';
import { ColorPicker, Confirm, Field, Flow, Ico, Img, Money, Qr, Seg, Sheet, Toggle, brl, hhmm, mins, norm, pic, plural, toast } from './ui.js';

const vals = o => Object.values(o), byOrder = (a, b) => a.order - b.order;
const live = v => vals(v.products).filter(p => !p.deleted);
// Salva no servidor e avisa. Devolve true se deu certo.
const save = async (store, op, msg) => { try { await store.call(op); if (msg) toast(msg); return true; } catch (e) { toast(e.message, 'bad'); return false; } };

async function shrink(file, max, type) {
  const url = URL.createObjectURL(file);
  try {
    const i = new Image(); i.src = url; await i.decode();
    const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    return await new Promise(ok => c.toBlob(ok, type, 0.85));
  } catch { throw new Error('Não consegui abrir essa imagem. Tente uma foto JPG ou PNG.'); } finally { URL.revokeObjectURL(url); }
}
function Upload({ store, set, label, type = 'image/jpeg', max = 512, camera }) {
  const [busy, setBusy] = useState(false);
  return html`<label class="btn file"><${Ico} n="cam" /> ${busy ? 'Enviando…' : label}<input type="file" accept="image/*" capture=${camera ? 'environment' : null} onChange=${async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return; setBusy(true);
    try { set(await store.image(await shrink(f, max, type))); } catch (x) { toast(x.message || 'Não foi possível enviar.', 'bad'); } setBusy(false);
  }} /></label>`;
}

const Panel = ({ title, sub, children, cls = '' }) => html`<section class=${'panel ' + cls}>${title && html`<h2>${title}</h2>`}${sub && html`<p class="sub">${sub}</p>`}${children}</section>`;
// Códigos fiscais do produto ou da categoria. Vazio herda do nível de cima.
const FiscalFields = ({ x, up, from, id }) => { const f = x.fiscal || {}; return html`<div class="four">${[['ncm', 'NCM', 8], ['cfop', 'CFOP', 4], ['csosn', 'CSOSN', 3], ['cest', 'CEST', 7]].map(([k, n, m]) => html`<${Field} label=${n}><input id=${`${id}-${k}`} inputmode="numeric" maxlength=${m + 3} placeholder=${from[k] || ''} value=${f[k] || ''} onInput=${e => up({ fiscal: { ...f, [k]: e.target.value } })} /><//>`)}</div>`; };

// ---------- cardápio ----------
const blank = (cat, st) => ({ id: newId(), name: '', desc: '', code: '', categoryId: cat, price: 0, promo: false, promoPrice: 0, img: '', station: st || 'cozinha', prepMin: 0, available: true, extras: [] });
function ProductSheet({ ctx, p, close, again }) {
  const { v, store } = ctx, isNew = !v.products[p.id], [x, setX] = useState(p), [lib, setLib] = useState(false), [find, setFind] = useState(''), [del, setDel] = useState(false), up = o => setX(y => ({ ...y, ...o }));
  const submit = async more => { if (await save(store, { type: 'product.save', product: x }, `${x.name || 'Produto'} salvo`)) more ? again(x) : close(); };
  const pct = x.promo && x.price ? Math.round(100 - x.promoPrice * 100 / x.price) : 0;
  return html`<${Sheet} title=${isNew ? 'Novo produto' : 'Editar produto'} wide close=${close}>
    ${lib ? html`<div class="libhead"><button type="button" class="btn ghost" onClick=${() => setLib(false)}><${Ico} n="back" /> Voltar</button><label class="search"><${Ico} n="search" /><input id="lib-find" type="search" placeholder="Buscar imagem" value=${find} onInput=${e => setFind(e.target.value)} /></label></div>
      <div class="lib">${LIBRARY.filter(n => n.includes(norm(find))).map(n => html`<button type="button" class=${x.img === `img/${n}.webp` ? 'on' : ''} onClick=${() => { up({ img: `img/${n}.webp` }); setLib(false); }}><img src=${pic(`img/${n}.webp`)} alt="" loading="lazy" /><small>${n.replace('-', ' ')}</small></button>`)}</div>`
    : html`<form class="stack" onSubmit=${e => { e.preventDefault(); submit(false); }}>
      <div class="photo"><${Img} src=${x.img} name=${x.name} /><div><button type="button" class="btn" onClick=${() => setLib(true)}>Escolher da base</button><${Upload} store=${store} label="Usar foto minha" set=${img => up({ img })} />${x.img && html`<button type="button" class="link" onClick=${() => up({ img: '' })}>Tirar imagem</button>`}</div></div>
      <div class="two"><${Field} label="Nome"><input id="p-name" required maxlength="60" value=${x.name} onInput=${e => up({ name: e.target.value })} /><//><${Field} label="Código (opcional)"><input id="p-code" maxlength="10" value=${x.code} onInput=${e => up({ code: e.target.value })} /><//></div>
      <div class="two"><${Field} label="Preço"><${Money} id="p-price" v=${x.price} set=${price => up({ price })} /><//><${Field} label="Categoria"><select id="p-cat" value=${x.categoryId} onChange=${e => up({ categoryId: e.target.value })}>${vals(v.categories).sort(byOrder).map(c => html`<option value=${c.id}>${c.name}</option>`)}</select><//></div>
      <div class="two"><${Toggle} v=${x.promo} set=${promo => up({ promo, promoPrice: x.promoPrice || Math.round(x.price * 0.9) })} label="Está em desconto" />${x.promo && html`<${Field} label="Preço com desconto" hint=${pct > 0 ? `${pct}% de desconto` : ''}><${Money} id="p-promo" v=${x.promoPrice} set=${promoPrice => up({ promoPrice })} /><//>`}</div>
      <div class="two"><${Field} label="Quem prepara"><select id="p-st" value=${x.station} onChange=${e => up({ station: e.target.value })}>${Object.entries(STATIONS).map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select><//><${Field} label="Tempo de preparo (min)" hint="0 usa o tempo padrão"><input id="p-prep" type="number" min="0" max="240" value=${x.prepMin} onInput=${e => up({ prepMin: e.target.value })} /><//></div>
      <${Field} label="Descrição (opcional)"><input id="p-desc" maxlength="200" value=${x.desc} onInput=${e => up({ desc: e.target.value })} /><//>
      <h3>Adicionais pagos</h3>${x.extras.map((e, n) => html`<div class="row" key=${e.id}><input aria-label="Nome do adicional" placeholder="Ex.: Bacon" value=${e.name} onInput=${z => up({ extras: x.extras.map((q, m) => (m === n ? { ...q, name: z.target.value } : q)) })} /><${Money} label="Preço do adicional" v=${e.price} set=${price => setX(y => ({ ...y, extras: y.extras.map((q, m) => (m === n ? { ...q, price } : q)) }))} /><button type="button" class="icon" aria-label="Tirar adicional" onClick=${() => up({ extras: x.extras.filter((_, m) => m !== n) })}><${Ico} n="trash" /></button></div>`)}
      <button type="button" class="btn" onClick=${() => up({ extras: [...x.extras, { id: newId(), name: '', price: 0 }] })}><${Ico} n="plus" /> Adicional</button>
      ${conf(v, 'fiscal').on && html`<h3>Nota fiscal</h3><p class="sub">Só preencha se for diferente da categoria.</p><${FiscalFields} id="p-f" x=${x} up=${up} from=${{ ...conf(v, 'fiscal'), ...Object.fromEntries(Object.entries(v.categories[x.categoryId]?.fiscal || {}).filter(e => e[1])) }} />`}
      <div class="foot">${!isNew && html`<button type="button" class="btn bad" onClick=${() => setDel(true)}>Apagar</button>`}${isNew && html`<button type="button" class="btn" onClick=${() => submit(true)}>Salvar e criar outro</button>`}<button class="btn main">Salvar</button></div></form>`}
    ${del && html`<${Confirm} title=${`Apagar ${x.name}?`} text="Ele sai do cardápio. As contas antigas não mudam." yes="Apagar" close=${() => setDel(false)} ok=${async () => { if (await save(store, { type: 'product.delete', id: x.id }, 'Produto apagado')) close(); }} />`}<//>`;
}
function CategorySheet({ ctx, c, close }) {
  const { v, store } = ctx, [x, setX] = useState({ ...c, text: (c.notes || []).join('\n') }), isNew = !v.categories[c.id];
  return html`<${Sheet} title=${isNew ? 'Nova categoria' : 'Editar categoria'} close=${close}><form class="stack" onSubmit=${async e => { e.preventDefault(); if (await save(store, { type: 'category.save', category: { ...x, notes: x.text.split('\n') } }, 'Categoria salva')) close(); }}>
    <${Field} label="Nome"><input id="c-name" required maxlength="30" value=${x.name} onInput=${e => setX({ ...x, name: e.target.value })} /><//><${Field} label="Posição no cardápio"><input id="c-order" type="number" min="0" max="999" value=${x.order} onInput=${e => setX({ ...x, order: e.target.value })} /><//>
    <${Field} label="Observações rápidas" hint="Uma por linha. Viram botões para o garçom, como “Sem cebola”."><textarea id="c-notes" rows="5" value=${x.text} onInput=${e => setX({ ...x, text: e.target.value })}></textarea><//>
    ${conf(v, 'fiscal').on && html`<h3>Nota fiscal desta categoria</h3><${FiscalFields} id="c-f" x=${x} up=${o => setX({ ...x, ...o })} from=${conf(v, 'fiscal')} />`}
    <div class="foot">${!isNew && html`<button type="button" class="btn bad" onClick=${async () => { if (await save(store, { type: 'category.delete', id: c.id }, 'Categoria apagada')) close(); }}>Apagar</button>`}<button class="btn main">Salvar</button></div></form><//>`;
}
function Catalog({ ctx }) {
  const { v, store } = ctx, [edit, setEdit] = useState(null), [cat, setCat] = useState(null), [f, setF] = useState(''), [clear, setClear] = useState(false), prods = live(v), cats = vals(v.categories).sort(byOrder), base = prods.filter(p => p.base).length, n = norm(f);
  const add = c => (cats.length ? setEdit(blank(c || cats[0].id, prods.find(p => p.categoryId === c)?.station)) : (toast('Crie uma categoria primeiro.'), setCat({ id: newId(), name: '', order: 0, notes: [] })));
  return html`<div class="bar"><button class="btn main" onClick=${() => add()}><${Ico} n="plus" /> Produto</button><button class="btn" onClick=${() => setCat({ id: newId(), name: '', order: cats.length, notes: [] })}><${Ico} n="plus" /> Categoria</button><label class="search"><${Ico} n="search" /><input id="m-find" type="search" placeholder="Buscar produto" value=${f} onInput=${e => setF(e.target.value)} /></label>
      <button class="btn bad" disabled=${!prods.length} onClick=${() => setClear(true)}>Limpar produtos</button><button class="btn" onClick=${() => save(store, { type: 'catalog.restore' }, 'Produtos padrão de volta')}>Trazer produtos padrão</button></div>
    ${!prods.length && html`<p class="empty">Cardápio vazio. Crie seus produtos ou traga os produtos padrão.</p>`}
    <${Flow} min=${330} list=${cats.map(c => { const l = prods.filter(p => p.categoryId === c.id && norm(p.name).includes(n)).sort((a, b) => a.name.localeCompare(b.name)); return (!n || l.length > 0) && { h: l.length + 1.6, el: html`<section class="panel cat" key=${c.id}><h2>${c.name}<span><button class="link" onClick=${() => setCat(c)}>Editar</button><button class="link" onClick=${() => add(c.id)}>+ Produto</button></span></h2><div class="plist one">${l.map(p => html`<button key=${p.id} class=${p.available ? '' : 'off'} onClick=${() => setEdit(p)}><${Img} src=${p.img} name=${p.name} /><span><b>${p.name}</b><small>${STATIONS[p.station].split(' ')[0]}${p.prepMin ? `, ${p.prepMin} min` : ''}${p.available ? '' : ' · em falta'}</small></span><span class="v">${p.promo && html`<s>${brl(p.price)}</s>`}<b>${brl(priceOf(p))}</b></span></button>`)}${!l.length && html`<p class="empty">Nenhum produto ainda.</p>`}</div></section>` }; })} />
    ${edit && html`<${ProductSheet} key=${edit.id} ctx=${ctx} p=${edit} close=${() => setEdit(null)} again=${x => setEdit(blank(x.categoryId, x.station))} />`}${cat && html`<${CategorySheet} ctx=${ctx} c=${cat} close=${() => setCat(null)} />`}
    ${clear && html`<${Sheet} title="Limpar produtos" close=${() => setClear(false)}><p>Os produtos saem do cardápio. Comandas abertas e contas antigas não mudam.</p><div class="stack">${base > 0 && html`<button class="btn bad" onClick=${() => { setClear(false); save(store, { type: 'catalog.clear', scope: 'base' }, 'Produtos padrão removidos'); }}>Só os produtos padrão (${base})</button>`}<button class="btn bad" onClick=${() => { setClear(false); save(store, { type: 'catalog.clear', scope: 'all' }, 'Cardápio limpo'); }}>Tudo, inclusive os que criei (${prods.length})</button></div><//>`}`;
}
export function Availability({ ctx }) {
  const { v, store } = ctx, [f, setF] = useState(''), l = live(v).filter(p => norm(p.name).includes(norm(f))).sort((a, b) => a.available - b.available || a.name.localeCompare(b.name));
  return html`<main class="page"><div class="head"><h1>Em falta</h1><p>Desligue o que acabou. Os garçons veem na hora.</p><label class="search"><${Ico} n="search" /><input id="a-find" type="search" placeholder="Buscar produto" value=${f} onInput=${e => setF(e.target.value)} /></label></div>
    <div class="plist">${l.map(p => html`<div key=${p.id} class=${p.available ? '' : 'off'}><${Img} src=${p.img} name=${p.name} /><span><b>${p.name}</b><small>${p.available ? 'Disponível' : 'Em falta'}</small></span><${Toggle} v=${p.available} label=${html`<span class="sr">${p.name} disponível</span>`} set=${a => { try { store.send({ type: 'product.available', id: p.id, available: a }); } catch (e) { toast(e.message, 'bad'); } }} /></div>`)}</div></main>`;
}

// ---------- mesas ----------
function TablesAdmin({ ctx }) {
  const { v, store } = ctx, l = vals(v.tables).sort(byOrder), areas = [...new Set(l.map(t => t.area))], [n, setN] = useState(5), [area, setArea] = useState('Salão'), [e, setE] = useState(null);
  return html`<form class="bar short" onSubmit=${x => { x.preventDefault(); save(store, { type: 'table.many', count: n, area, ids: Array.from({ length: Math.min(100, Math.max(0, n)) }, newId) }, 'Mesas criadas'); }}><${Field} label="Criar mesas"><input id="t-n" type="number" min="1" max="100" value=${n} onInput=${x => setN(+x.target.value)} /><//><${Field} label="Ambiente"><input id="t-area" list="areas" maxlength="30" value=${area} onInput=${x => setArea(x.target.value)} /><datalist id="areas">${['Salão', 'Varanda', 'Calçada', 'Mezanino', ...areas].map(a => html`<option value=${a} />`)}</datalist><//><button class="btn main">Criar</button></form>
    <div class="areas">${areas.map(a => html`<section style=${`--n:${l.filter(t => t.area === a).length}`}><h2>${a}</h2><div class="tables">${l.filter(t => t.area === a).map(t => html`<button class="table" onClick=${() => setE(t)}><b>${t.name}</b><span class="st">${plural(t.seats, 'lugar', 'lugares')}</span></button>`)}</div></section>`)}</div>
    ${e && html`<${Sheet} title=${`Mesa ${e.name}`} close=${() => setE(null)}><form class="stack" onSubmit=${async x => { x.preventDefault(); if (await save(store, { type: 'table.save', table: e }, 'Mesa salva')) setE(null); }}><${Field} label="Número ou nome"><input id="t-name" required maxlength="20" value=${e.name} onInput=${x => setE({ ...e, name: x.target.value })} /><//><${Field} label="Ambiente"><input id="t-area2" maxlength="30" value=${e.area} onInput=${x => setE({ ...e, area: x.target.value })} /><//><${Field} label="Lugares"><input id="t-seats" type="number" min="1" max="99" value=${e.seats} onInput=${x => setE({ ...e, seats: x.target.value })} /><//><div class="foot"><button type="button" class="btn bad" onClick=${async () => { if (await save(store, { type: 'table.delete', id: e.id }, 'Mesa apagada')) setE(null); }}>Apagar</button><button class="btn main">Salvar</button></div></form><//>`}`;
}

// ---------- equipe ----------
const WHAT = { admin: 'Faz tudo e vê os relatórios', caixa: 'Recebe, dá desconto e reabre contas', garcom: 'Abre mesas, envia pedidos e retira', cozinha: 'Recebe os pedidos da cozinha', balcao: 'Recebe os pedidos de bebidas e também lança' };
function Team({ ctx }) {
  const { v, store, me } = ctx, l = vals(v.users).sort((a, b) => b.active - a.active || a.name.localeCompare(b.name)), [e, setE] = useState(null), [del, setDel] = useState(false), old = e && v.users[e.id];
  return html`<div class="split"><${Panel}><h2>${plural(l.length, 'conta', 'contas')}<button class="btn main" onClick=${() => setE({ id: newId(), name: '', role: 'garcom', active: true, pin: '' })}><${Ico} n="plus" /> Criar conta</button></h2>
    <div class="plist one">${l.map(u => html`<button key=${u.id} class=${u.active ? '' : 'off'} onClick=${() => setE({ ...u, pin: '' })}><span class="pi none">${u.name[0].toUpperCase()}</span><span><b>${u.name}</b><small>${ROLES[u.role]}${u.active ? '' : ' · desativada'}</small></span><${Ico} n="edit" /></button>`)}</div><//><${Panel} title="O que cada cargo faz"><dl class="defs">${Object.entries(ROLES).map(([k, n]) => html`<div><dt>${n}</dt><dd>${WHAT[k]}</dd></div>`)}</dl><//></div>
    ${e && html`<${Sheet} title=${old ? 'Editar conta' : 'Nova conta'} close=${() => setE(null)}><form class="stack" onSubmit=${async x => { x.preventDefault(); const { pin, ...user } = e; if (await save(store, { type: 'user.save', user, pin }, 'Conta salva')) setE(null); }}>
      <${Field} label="Nome"><input id="u-name" required maxlength="30" value=${e.name} onInput=${x => setE({ ...e, name: x.target.value })} /><//>
      <${Field} label="Cargo" hint=${WHAT[e.role]}><select id="u-role" value=${e.role} onChange=${x => setE({ ...e, role: x.target.value })}>${Object.entries(ROLES).map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select><//>
      <${Field} label=${old ? 'Nova senha (deixe vazio para manter)' : 'Senha'} hint="Pelo menos 4 números ou letras"><input id="u-pin" type="password" autocomplete="new-password" minlength="4" required=${!old && !store.demo} value=${e.pin} onInput=${x => setE({ ...e, pin: x.target.value })} /><//>
      ${old && html`<${Toggle} v=${e.active} set=${active => setE({ ...e, active })} label="Conta ativa" />`}<div class="foot">${old && e.id !== me.id && html`<button type="button" class="btn bad" onClick=${() => setDel(true)}>Apagar</button>`}<button class="btn main">Salvar</button></div></form>
      ${del && html`<${Confirm} title=${`Apagar a conta de ${e.name}?`} text="Os pedidos que essa pessoa fez continuam no histórico." yes="Apagar" close=${() => setDel(false)} ok=${async () => { if (await save(store, { type: 'user.delete', id: e.id }, 'Conta apagada')) setE(null); }} />`}<//>`}`;
}

// ---------- aparência e regras ----------
function Look({ ctx }) {
  const { s, store } = ctx, set = o => save(store, { type: 'settings.save', settings: o }), [name, setName] = useState(s.name), theme = THEMES.find(t => t.id === s.theme) || THEMES[0];
  return html`<div class="look"><${Panel} title="Marca"><div class="plate">${s.logo ? html`<img src=${s.logo} alt="Logo atual" />` : html`<b>${s.name}</b>`}</div><div class="two"><${Upload} store=${store} type="image/webp" label=${s.logo ? 'Trocar logo' : 'Colocar logo'} set=${logo => set({ logo })} />${s.logo && html`<button class="btn" onClick=${() => set({ logo: '' })}>Tirar logo</button>`}</div>
      <${Field} label="Nome da empresa"><input id="s-name" maxlength="60" value=${name} onInput=${e => setName(e.target.value)} onChange=${() => save(store, { type: 'settings.save', settings: { name } }, 'Nome salvo')} /><//><//>
    <${Panel} title="Cor da marca"><${ColorPicker} value=${s.accent || theme.brand} preview=${x => paint({ ...s, accent: x })} set=${accent => set({ accent })} /><button class="btn" disabled=${!s.accent} onClick=${() => set({ accent: '' })}>Voltar à cor do tema</button><//>
    <${Panel} title="Tema"><div class="themes">${THEMES.map(t => html`<button key=${t.id} class=${s.theme === t.id ? 'on' : ''} aria-pressed=${s.theme === t.id} onClick=${() => set({ theme: t.id, accent: '' })}><span class="mini" style=${`background:${t.bg};color:${t.ink}`}><span style=${`background:${t.brand};color:${t.on};font-family:'${t.display}';font-weight:${t.w}`}>${t.name}</span><i style=${`background:${t.card};border-color:${t.line};border-radius:${t.r}px`}></i><i style=${`background:${t.pop};border-color:${t.pop};border-radius:${t.r}px`}></i><i style=${`background:${t.soft};border-color:${t.line};border-radius:${t.r}px`}></i></span><small>${t.desc}</small></button>`)}</div><//></div>`;
}
function Rules({ ctx }) {
  const { s, store } = ctx, [x, setX] = useState(s), up = o => setX({ ...x, ...o }), num = (k, l, h) => html`<${Field} label=${l} hint=${h}><input id=${'r-' + k} type="number" min="0" max="240" value=${x[k]} onInput=${e => up({ [k]: e.target.value })} /><//>`, txt = (k, l, h) => html`<${Field} label=${l} hint=${h}><input id=${'r-' + k} value=${x[k]} onInput=${e => up({ [k]: e.target.value })} /><//>`;
  return html`<form class="stack" onSubmit=${e => { e.preventDefault(); const { name, logo, theme, accent, ...r } = x; save(store, { type: 'settings.save', settings: r }, 'Regras salvas'); }}><div class="panels">
    <${Panel} title="Permissões e avisos"><${Toggle} v=${x.waiterCancels} set=${waiterCancels => up({ waiterCancels })} label="Garçom pode cancelar antes da retirada" /><${Toggle} v=${x.waiterCloses} set=${waiterCloses => up({ waiterCloses })} label="Garçom e balcão podem receber a conta" /><${Toggle} v=${x.sound} set=${sound => up({ sound })} label="Tocar som em pedido novo e item pronto" /><//>
    <${Panel} title="Atraso">${num('lateMin', 'Avisar atraso após (min)', 'Vale para produtos sem tempo próprio')}${num('pickupMin', 'Pronto parado por (min)', 'Depois disso conta como atrasado')}<//>
    <${Panel} title="Taxa de serviço">${num('servicePct', 'Porcentagem')}<${Toggle} v=${x.serviceOn} set=${serviceOn => up({ serviceOn })} label="Já entra na conta das mesas" /><//></div>
    <${Panel} title="O que sai na conta impressa"><div class="three">${txt('address', 'Endereço')}${txt('phone', 'Telefone')}${txt('cnpj', 'CNPJ')}${txt('pix', 'Chave Pix')}${txt('footer', 'Mensagem final')}<button class="btn main">Salvar regras</button></div><//></form>`;
}

// ---------- impressoras ----------
function Printers({ ctx }) {
  const { v, store } = ctx, [x, setX] = useState(() => conf(v, 'printers')), [names, setNames] = useState([]), dirty = JSON.stringify(x) !== JSON.stringify(conf(v, 'printers'));
  useEffect(() => { store.printers().then(r => setNames(r.printers)).catch(() => {}); }, []);
  const one = (k, title, sub) => { const p = x[k], up = o => setX({ ...x, [k]: { ...p, ...o } }); return html`<${Panel} title=${title} sub=${sub}><${Field} label="Ligação"><select id=${`i-${k}`} value=${p.kind} onChange=${e => up({ kind: e.target.value, addr: '' })}><option value="nenhuma">Sem impressora térmica</option><option value="rede">Pela rede (cabo ou Wi-Fi)</option><option value="sistema">Instalada neste computador (USB)</option></select><//>
    ${p.kind === 'rede' && html`<${Field} label="IP da impressora" hint="Aparece no autoteste dela. A porta padrão é 9100."><input id=${`i-${k}-ip`} placeholder="192.168.0.50" value=${p.addr} onInput=${e => up({ addr: e.target.value.trim() })} /><//>`}
    ${p.kind === 'sistema' && html`<${Field} label="Impressora" hint=${names.length ? '' : 'Nenhuma encontrada no computador do Comandas do Sol.'}><select id=${`i-${k}-nome`} value=${p.addr} onChange=${e => up({ addr: e.target.value })}><option value="">Escolha</option>${[...new Set([...names, p.addr].filter(Boolean))].map(n => html`<option value=${n}>${n}</option>`)}</select><//>`}
    ${p.kind !== 'nenhuma' && html`<${Field} label="Largura do papel"><${Seg} v=${String(p.cols)} set=${c => up({ cols: +c })} o=${{ 48: '80 mm', 32: '58 mm' }} /><//><${Toggle} v=${p.accents} set=${accents => up({ accents })} label="Imprimir com acentos" /><button type="button" class="btn" disabled=${dirty} onClick=${() => store.post('print', { what: 'teste', dest: k }).then(() => toast('Teste enviado')).catch(e => toast(e.message, 'bad'))}><${Ico} n="print" /> ${dirty ? 'Salve para testar' : 'Imprimir teste'}</button>`}<//>`; };
  return html`<form class="stack" onSubmit=${e => { e.preventDefault(); save(store, { type: 'printers.save', printers: x }, 'Impressoras salvas'); }}><div class="panels">${one('caixa', 'Caixa', 'Conta do cliente e NFC-e. Sem térmica, imprime pelo navegador.')}${one('cozinha', 'Cozinha', 'Uma via de cada pedido de comida.')}${one('balcao', 'Balcão', 'Uma via de cada pedido de bebida.')}</div>
    <${Panel}><div class="three"><${Toggle} v=${x.autoOrder} set=${autoOrder => setX({ ...x, autoOrder })} label="Imprimir pedido ao chegar" /><${Toggle} v=${x.autoNota} set=${autoNota => setX({ ...x, autoNota })} label="Imprimir NFC-e ao autorizar" /><${Toggle} v=${x.drawer} set=${drawer => setX({ ...x, drawer })} label="Abrir gaveta em dinheiro" /></div><button class="btn main" disabled=${!dirty}>Salvar impressoras</button><//></form>`;
}

// ---------- NFC-e ----------
function Fiscal({ ctx }) {
  const { v, store } = ctx, cur = { ...DEFAULT_FISCAL, ...conf(v, 'fiscal') }, [x, setX] = useState(cur), [tk, setTk] = useState({ homologacao: '', producao: '' }), up = o => setX({ ...x, ...o });
  const txt = (k, l, h, o = {}) => html`<${Field} label=${l} hint=${h}><input id=${'f-' + k} value=${x[k]} onInput=${e => up({ [k]: e.target.value })} ...${o} /><//>`, no = live(v).filter(p => !(p.fiscal?.ncm || v.categories[p.categoryId]?.fiscal?.ncm || x.ncm)).length;
  const token = (k, l) => html`<${Field} label=${l} hint=${cur.tokens[k] ? 'Já salvo. Preencha só para trocar.' : 'Fica guardado só no computador do Comandas do Sol.'}><input id=${'f-token-' + k} type="password" autocomplete="off" disabled=${store.demo} placeholder=${cur.tokens[k] ? '••••••••' : ''} value=${tk[k]} onInput=${e => setTk({ ...tk, [k]: e.target.value })} /><//>`;
  return html`<form class="stack" onSubmit=${async e => { e.preventDefault(); if (await save(store, { type: 'fiscal.save', fiscal: x, newTokens: tk, ...(store.demo && { tokens: { homologacao: true, producao: true } }) }, 'Dados fiscais salvos')) setTk({ homologacao: '', producao: '' }); }}>
    <${Panel} cls="lead"><${Toggle} v=${x.on} set=${on => up({ on })} label=${html`<b>Emitir NFC-e</b>`} /><p>A nota é enviada à Sefaz pela <a href="https://focusnfe.com.br" target="_blank" rel="noreferrer">Focus NFe</a>, serviço pago à parte. É lá que ficam o certificado digital A1 e o CSC. Atende empresas do Simples Nacional e MEI.</p><//>
    <div class="panels"><${Panel} title="Empresa">${txt('razao', 'Razão social')}<div class="two">${txt('cnpj', 'CNPJ')}${txt('ie', 'Inscrição estadual')}</div><//>
      <${Panel} title="Ligação com a Focus NFe"><${Field} label="Ambiente"><${Seg} v=${x.env} set=${env => up({ env })} o=${{ homologacao: 'Teste', producao: 'Produção' }} /><//>${token('homologacao', 'Token de homologação (teste)')}${token('producao', 'Token de produção')}<//>
      <${Panel} title="Emissão"><${Toggle} v=${x.auto} set=${auto => up({ auto })} label="Já deixar marcado ao fechar a conta" /><${Field} label="Taxa de serviço"><select id="f-service" value=${x.service} onChange=${e => up({ service: e.target.value })}><option value="fora">Fica fora da nota</option><option value="despesa">Entra como outras despesas</option></select><//>${txt('trib', 'Tributos aproximados (%)', 'Lei 12.741. Zero não mostra.', { inputmode: 'decimal' })}<//></div>
    <${Panel} title="Códigos padrão dos produtos" sub=${no ? `${plural(no, 'produto ainda está', 'produtos ainda estão')} sem NCM. Preencha aqui, na categoria ou no produto.` : 'Valem para todo produto que não tiver código próprio nem na categoria.'}><div class="five">${txt('ncm', 'NCM')}${txt('cfop', 'CFOP')}${txt('csosn', 'CSOSN')}${txt('cest', 'CEST')}<${Field} label="Origem"><select id="f-origem" value=${x.origem} onChange=${e => up({ origem: e.target.value })}>${['0 Nacional', '1 Importação direta', '2 Estrangeira, comprada aqui', '3 Nacional, 40 a 70% importado', '4 Nacional, processo básico', '5 Nacional, até 40% importado', '6 Importação sem similar', '7 Estrangeira sem similar', '8 Nacional, mais de 70% importado'].map(o => html`<option value=${o[0]}>${o}</option>`)}</select><//></div><//>
    <${Panel} title="IBS e CBS" sub="Reforma tributária: para o Simples, os campos passam a ser exigidos na NFC-e em 1º de março de 2027. Vazio não envia."><div class="six">${txt('ibsCst', 'CST')}${txt('ibsClass', 'cClassTrib')}${txt('ibsUf', 'IBS estadual (%)')}${txt('ibsMun', 'IBS municipal (%)')}${txt('cbs', 'CBS (%)')}${txt('ibsRed', 'Redução (%)')}</div><//>
    <div class="savebar"><p>Peça ao contador os códigos e teste em homologação antes de passar para produção.</p><button class="btn main">Salvar dados fiscais</button></div></form>`;
}

// ---------- relatório ----------
const Bars = ({ l, empty }) => { const m = Math.max(1, ...l.map(x => x.value)); return l.length ? html`<ul class="bars">${l.map(x => html`<li><span>${x.name}</span><b>${x.text}</b><i style=${`width:${Math.max(1, x.value * 100 / m)}%`}></i></li>`)}</ul>` : html`<p class="empty">${empty}</p>`; };
function Report({ ctx }) {
  const { store } = ctx, [d, setD] = useState('1'), [r, setR] = useState(null);
  useEffect(() => { const f = new Date(); f.setHours(0, 0, 0, 0); f.setDate(f.getDate() - (d - 1)); store.report(+f, 9e15).then(x => setR(x.report)).catch(e => toast(e.status ? e.message : 'Sem conexão com o servidor.', 'bad')); }, [d]);
  const csv = () => { const cell = t => { t = String(t); return `"${(/^[=+\-@\t]/.test(t) ? "'" : '') + t.replace(/"/g, '""')}"`; }, rows = [['Produto', 'Quantidade', 'Valor'], ...r.products.map(p => [p.name, p.qty, (p.value / 100).toFixed(2).replace('.', ',')])]; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(x => x.map(cell).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = 'vendas.csv'; a.click(); };
  if (!r) return html`<p class="empty">Carregando…</p>`;
  const hs = r.hours.map((v, h) => ({ name: `${h}h`, value: v, text: brl(v) })).filter(x => x.value);
  return html`<div class="bar"><${Seg} v=${d} set=${setD} o=${{ 1: 'Hoje', 7: '7 dias', 30: '30 dias' }} />${!store.demo && r.products.length > 0 && html`<button class="btn" onClick=${csv}>Baixar planilha</button>`}</div>
    <dl class="kpi"><div class="big"><dt>Vendido</dt><dd>${brl(r.total)}</dd></div><div><dt>Contas fechadas</dt><dd>${r.count}</dd></div><div><dt>Média por conta</dt><dd>${brl(r.count ? r.total / r.count : 0)}</dd></div><div><dt>Tempo médio até ficar pronto</dt><dd>${r.prep ? mins(r.prep) : 'Sem dados'}</dd></div><div><dt>Itens com atraso</dt><dd>${r.delivered ? Math.round(r.late * 100 / r.delivered) : 0}%</dd></div><div><dt>Serviço</dt><dd>${brl(r.service)}</dd></div></dl>
    <${Flow} min=${340} list=${[
      { h: 1 + Math.min(10, r.products.length || 1), el: html`<${Panel} title="Mais vendidos"><${Bars} empty="Nenhuma venda ainda." l=${r.products.slice(0, 10).map(p => ({ name: p.name, value: p.value, text: `${p.qty}x · ${brl(p.value)}` }))} /><//>` },
      { h: 1 + (Object.keys(r.methods).length || 1), el: html`<${Panel} title="Formas de pagamento"><${Bars} empty="Nenhum pagamento ainda." l=${Object.entries(r.methods).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: METHODS[k], value: v, text: brl(v) }))} /><//>` },
      { h: 1 + (hs.length || 1), el: html`<${Panel} title="Por horário de fechamento"><${Bars} empty="Nenhuma venda ainda." l=${hs} /><//>` },
      { h: 1 + (r.waiters.length || 1), el: html`<${Panel} title="Por atendente"><${Bars} empty="Nenhuma venda ainda." l=${r.waiters.map(p => ({ name: p.name, value: p.value, text: brl(p.value) }))} /><//>` },
      { h: 2, el: html`<${Panel} title="Cancelamentos">${r.cancels.length ? html`<ul class="hist">${r.cancels.slice(0, 30).map(c => html`<li><span>${hhmm(c.at)}</span> ${c.qty}x ${c.name}, ${brl(c.value)}. ${c.reason}, por ${c.who}</li>`)}</ul>` : html`<p class="empty">Nenhum cancelamento em contas fechadas.</p>`}<//>` },
    ]} />`;
}

// ---------- aparelhos ----------
function Devices({ ctx }) {
  const { store } = ctx, [n, setN] = useState(null), [stop, setStop] = useState(false);
  useEffect(() => { store.net().then(setN).catch(() => toast('Sem conexão com o servidor.', 'bad')); }, []);
  if (!n) return html`<p class="empty">Carregando…</p>`;
  return html`<div class="split"><${Panel} title="Conectar celular, tablet ou outra tela"><div class="qrs">${n.addresses.map(u => html`<figure><${Qr} t=${u} /><figcaption>${u}</figcaption></figure>`)}<ol><li>Entre no mesmo Wi-Fi deste computador.</li><li>Aponte a câmera para o código.</li><li>No menu do navegador, toque em “Adicionar à tela de início”.</li><li>Escolha seu nome e digite a senha.</li></ol></div>${!n.addresses.length && html`<p class="empty">Este computador não está em nenhuma rede. Ligue no Wi-Fi ou no cabo e abra esta tela de novo.</p>`}${n.addresses.length > 1 && html`<p class="sub">Se um código não abrir, use o outro.</p>`}${store.demo && html`<p class="sub">Nesta demonstração o endereço é só um exemplo.</p>`}<//>
    <div class="stack"><${Panel} title="Este sistema"><dl class="defs"><div><dt>Versão</dt><dd>${n.version}</dd></div><div><dt>Ligados agora</dt><dd>${plural(n.clients, 'aparelho', 'aparelhos')}</dd></div>${n.data && html`<div><dt>Pasta dos dados</dt><dd class="path">${n.data}</dd></div>`}</dl>${n.local && html`<button class="btn bad" onClick=${() => setStop(true)}>Encerrar o Comandas do Sol</button>`}<//>
    <${Panel} title="Cópia de segurança"><p>Uma cópia por dia fica guardada na pasta dos dados, das últimas duas semanas.</p>${!store.demo && html`<a class="btn" href="api/backup">Baixar cópia agora</a>`}<//></div></div>
    ${stop && html`<${Confirm} title="Encerrar o Comandas do Sol?" text="Todos os aparelhos param de receber pedidos até você abrir de novo neste computador." yes="Encerrar" close=${() => setStop(false)} ok=${() => store.post('stop', {}).then(() => toast('Comandas do Sol encerrado')).catch(e => toast(e.message, 'bad'))} />`}`;
}

const SUBS = { cardapio: ['Cardápio', Catalog], mesas: ['Mesas', TablesAdmin], equipe: ['Equipe', Team], aparencia: ['Aparência', Look], regras: ['Regras', Rules], impressoras: ['Impressoras', Printers], nfce: ['NFC-e', Fiscal], relatorio: ['Relatório', Report], sistema: ['Sistema', Devices] };
export function Manage({ ctx }) {
  const [t, setT] = useState('cardapio'), C = SUBS[t][1];
  return html`<main class="page manage"><div class="head"><h1>Gestão</h1><div class="chips tabs">${Object.entries(SUBS).map(([k, [n]]) => html`<button class=${'chip ' + (k === t ? 'on' : '')} aria-pressed=${k === t} onClick=${() => setT(k)}>${n}</button>`)}</div></div><${C} key=${t} ctx=${ctx} /></main>`;
}
