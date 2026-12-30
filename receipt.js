// Monta os cupons como uma lista de linhas. A impressora térmica e a tela desenham a mesma lista.
import { METHODS, itemTotal, totals, unitOf } from './core.js';
const m = c => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const c = (t, o) => ({ k: 'c', t, ...o }), l = (t, o) => ({ k: 'l', t, ...o }), lr = (a, z, o) => ({ k: 'lr', a, z, ...o }), hr = { k: 'hr' };
const when = t => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });
const fmtDoc = d => (d.length === 11 ? d.replace(/(...)(...)(...)(..)/, '$1.$2.$3-$4') : d.replace(/(..)(...)(...)(....)(..)/, '$1.$2.$3/$4-$5'));
const sold = items => items.filter(i => i.status !== 'cancelado');

export function billDoc(s, k, items, table, at) {
  const t = totals(k, items);
  return [
    ...(s.logo ? [{ k: 'logo', src: s.logo }] : []), c(s.name, { big: 1, b: 1 }), ...[s.address, s.phone, s.cnpj && `CNPJ ${s.cnpj}`].filter(Boolean).map(x => c(x)),
    c(`${table ? `Mesa ${table}, ` : ''}comanda ${k.no}${k.label ? `, ${k.label}` : ''}`), c(when(at || Date.now())), hr,
    ...sold(items).flatMap(i => [lr(`${i.qty}x ${i.name}`, m(itemTotal(i))), ...i.extras.map(e => l(`   + ${e.name}`))]), hr,
    lr('Subtotal', m(t.sub)), ...(t.disc ? [lr('Desconto', '-' + m(t.disc))] : []), ...(t.service ? [lr(`Serviço ${k.servicePct}% (opcional)`, m(t.service))] : []), lr('TOTAL R$', m(t.total), { big: 1, b: 1 }),
    ...(k.people > 1 ? [lr(`Por pessoa (${k.people})`, m(Math.ceil(t.total / k.people)))] : []), ...k.payments.map(p => lr(METHODS[p.method], m(p.value))),
    ...(s.pix ? [c(`Pix: ${s.pix}`)] : []), hr, c(s.footer), c('Não é documento fiscal'),
  ];
}
export const orderDoc = (title, items) => [
  c(title, { big: 1, b: 1 }), c(`${when(items[0].at.novo)}, ${items[0].by.name}`), hr,
  ...items.flatMap(i => [l(`${i.qty}x ${i.name}`, { big: 1, b: 1 }), ...i.extras.map(e => l(`  + ${e.name}`, { b: 1 })), ...(i.note ? [l(`  >> ${i.note}`, { b: 1 })] : [])]), hr,
];
export function danfeDoc(s, f, rec, n) {
  const t = rec.totals, its = sold(rec.items).filter(i => itemTotal(i) > 0), off = f.service === 'fora', total = off ? t.sub - t.disc : t.total, hom = n.env !== 'producao';
  const warn = [...(hom ? [c('EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO', { b: 1 }), c('SEM VALOR FISCAL', { b: 1 })] : []), ...(n.cont ? [c('EMITIDA EM CONTINGÊNCIA', { b: 1 }), c('Pendente de autorização')] : [])];
  return [
    c(f.razao || s.name, { b: 1 }), c(`CNPJ ${fmtDoc(f.cnpj)}${f.ie ? `  IE ${f.ie}` : ''}`), ...(s.address ? [c(s.address)] : []), c('Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica', { b: 1 }), ...warn, hr,
    ...its.flatMap(i => [l(`${i.code || ''} ${i.name}${i.extras.length ? ` + ${i.extras.map(e => e.name).join(', ')}` : ''}`.trim()), lr(`   ${i.qty} UN x ${m(unitOf(i))}`, m(itemTotal(i)))]), hr,
    lr('Qtde. total de itens', String(its.length)), lr('Valor total R$', m(t.sub)), ...(t.disc ? [lr('Desconto R$', '-' + m(t.disc))] : []), ...(!off && t.service ? [lr('Outras despesas R$', m(t.service))] : []), lr('VALOR A PAGAR R$', m(total), { b: 1, big: 1 }),
    ...(n.pays || []).map(p => lr(METHODS[p.method], m(p.value))), hr,
    c('Consulte pela chave de acesso em', { b: 1 }), c(n.url || ''), c((n.chave || '').replace(/(\d{4})(?=\d)/g, '$1 ')),
    c(rec.doc ? `CONSUMIDOR ${rec.doc.length === 11 ? 'CPF' : 'CNPJ'} ${fmtDoc(rec.doc)}` : 'CONSUMIDOR NÃO IDENTIFICADO', { b: 1 }), c(`NFC-e nº ${n.numero || ''}  Série ${n.serie || ''}`, { b: 1 }), c(when(n.issued || n.at)), ...(n.prot ? [c(`Protocolo ${n.prot}`)] : []),
    ...(n.qr ? [{ k: 'qr', t: n.qr }] : []), ...(f.trib ? [c(`Tributos aproximados R$ ${m(Math.round(total * f.trib / 100))} (Lei 12.741/2012)`)] : []), ...(off && t.service ? [hr, lr('Taxa de serviço, fora da nota', m(t.service))] : []),
  ];
}
export const testDoc = (s, name) => [c(s.name, { big: 1, b: 1 }), c(`Teste da impressora: ${name}`), hr, lr('Esquerda', 'Direita'), l('Acentos: ação, pão, café, três'), hr, { k: 'qr', t: 'https://github.com/dusoup/comandasdosol' }, c('Se o corte e o QR saíram bem, está pronta.')];
