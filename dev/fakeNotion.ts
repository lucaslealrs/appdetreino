// Notion falso em memória, usado só em `npm run dev:mock` para testar o app
// sem chave real. Implementa o subconjunto da API que api/app.ts usa.
import { DS } from '../api/app';

type Page = { id: string; parent: string; last_edited_time: string; properties: Record<string, any> };
const pages = new Map<string, Page>();
let seq = 0;
const uid = () => `fake-${(++seq).toString().padStart(6, '0')}`;

function normalize(props: Record<string, any>) {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(props)) {
    const fix = (arr: any[]) => arr.map((t) => ({ ...t, plain_text: t.text?.content ?? '' }));
    if (v?.title) out[k] = { title: fix(v.title) };
    else if (v?.rich_text) out[k] = { rich_text: fix(v.rich_text) };
    else out[k] = v;
  }
  return out;
}

function put(parent: string, properties: Record<string, any>, when = new Date()) {
  const page = { id: uid(), parent, last_edited_time: when.toISOString(), properties: normalize(properties) };
  pages.set(page.id, page);
  return page;
}

const T = (s: string) => ({ title: [{ text: { content: s } }] });
const R = (s: string) => ({ rich_text: [{ text: { content: s } }] });

// ---------- dados de exemplo ----------
function seed() {
  const ex: Record<string, string> = {};
  const add = (nome: string, grupo: string, equip: string) =>
    (ex[nome] = put(DS.exercicios, {
      Nome: T(nome),
      'Grupo muscular': { select: { name: grupo } },
      Equipamento: { select: { name: equip } },
    }).id);
  add('Supino reto', 'Peito', 'Barra');
  add('Supino inclinado com halteres', 'Peito', 'Halter');
  add('Desenvolvimento militar', 'Ombros', 'Barra');
  add('Elevação lateral', 'Ombros', 'Halter');
  add('Tríceps corda', 'Tríceps', 'Polia');
  add('Puxada frontal', 'Costas', 'Polia');
  add('Remada curvada', 'Costas', 'Barra');
  add('Rosca direta', 'Bíceps', 'Barra');
  add('Agachamento livre', 'Quadríceps', 'Barra');
  add('Leg press', 'Quadríceps', 'Máquina');
  add('Mesa flexora', 'Posterior', 'Máquina');

  const ficha = (nome: string, divisao: string, ordem: number, itens: [string, number, string, number][]) => {
    const f = put(DS.fichas, { Nome: T(nome), 'Divisão': { select: { name: divisao } }, Ordem: { number: ordem } });
    itens.forEach(([exNome, series, reps, desc], i) =>
      put(DS.itens, {
        Item: T(`${nome} · ${exNome}`),
        Ficha: { relation: [{ id: f.id }] },
        'Exercício': { relation: [{ id: ex[exNome] }] },
        Ordem: { number: i + 1 },
        'Séries': { number: series },
        Reps: R(reps),
        'Descanso (s)': { number: desc },
      }),
    );
  };
  ficha('Push', 'Push', 1, [
    ['Supino reto', 4, '6-8', 150],
    ['Supino inclinado com halteres', 3, '8-10', 120],
    ['Desenvolvimento militar', 3, '6-8', 120],
    ['Elevação lateral', 3, '12-15', 60],
    ['Tríceps corda', 3, '10-12', 60],
  ]);
  ficha('Pull', 'Pull', 2, [
    ['Puxada frontal', 4, '8-10', 120],
    ['Remada curvada', 3, '6-8', 120],
    ['Rosca direta', 3, '8-12', 60],
  ]);
  ficha('Legs', 'Legs/Lower', 3, [
    ['Agachamento livre', 4, '5-8', 180],
    ['Leg press', 3, '10-12', 120],
    ['Mesa flexora', 3, '10-12', 90],
  ]);

  // histórico: 8 semanas de Push com progressão leve
  const hoje = new Date();
  for (let w = 8; w >= 1; w--) {
    const d = new Date(hoje);
    d.setDate(d.getDate() - w * 7);
    const data = d.toISOString().slice(0, 10);
    const reg = put(DS.registro, {
      Data: { date: { start: data } },
      'Divisão de Treino': { select: { name: 'Push' } },
      Sets: { number: 10 },
      PRs: { number: 2 },
      'Duração Musculação (Minutos)': { number: 55 },
    }, d);
    const prog = 8 - w;
    const sets: [string, number, number][] = [
      ['Supino reto', 70 + prog * 2.5, 8],
      ['Supino reto', 70 + prog * 2.5, 7],
      ['Supino reto', 70 + prog * 2.5, 6],
      ['Desenvolvimento militar', 40 + prog, 8],
      ['Desenvolvimento militar', 40 + prog, 7],
      ['Elevação lateral', 10 + Math.floor(prog / 3) * 2, 14],
      ['Elevação lateral', 10 + Math.floor(prog / 3) * 2, 12],
    ];
    const count: Record<string, number> = {};
    for (const [nome, carga, reps] of sets) {
      count[nome] = (count[nome] ?? 0) + 1;
      put(DS.series, {
        'Série': T(`${nome} · ${count[nome]}`),
        'Exercício': { relation: [{ id: ex[nome] }] },
        Treino: { relation: [{ id: reg.id }] },
        Data: { date: { start: data } },
        'Nº': { number: count[nome] },
        'Carga (kg)': { number: carga },
        Reps: { number: reps },
        Tipo: { select: { name: 'Normal' } },
        PR: { checkbox: count[nome] === 1 },
      }, d);
    }
  }
}
seed();

// ---------- filtros suportados ----------
function matches(page: Page, f: any): boolean {
  if (!f) return true;
  if (f.timestamp === 'last_edited_time') return page.last_edited_time >= f.last_edited_time.on_or_after;
  const prop = page.properties[f.property];
  if (f.date?.equals) return prop?.date?.start === f.date.equals;
  if (f.relation?.contains) return (prop?.relation ?? []).some((r: any) => r.id === f.relation.contains);
  throw new Error('Filtro não suportado no fake: ' + JSON.stringify(f));
}

export const fakeFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const path = url.pathname.replace('/v1', '');
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const json = (data: any, status = 200) => new Response(JSON.stringify(data), { status });
  await new Promise((r) => setTimeout(r, 30));

  let m = path.match(/^\/data_sources\/([^/]+)\/query$/);
  if (m && init?.method === 'POST') {
    const all = [...pages.values()].filter((p) => p.parent === m![1] && matches(p, body.filter));
    const start = body.start_cursor ? Number(body.start_cursor) : 0;
    const size = body.page_size ?? 100;
    const results = all.slice(start, start + size);
    const more = start + size < all.length;
    return json({ results, has_more: more, next_cursor: more ? String(start + size) : null });
  }
  if (path === '/pages' && init?.method === 'POST') {
    return json(put(body.parent.data_source_id, body.properties));
  }
  m = path.match(/^\/pages\/([^/]+)$/);
  if (m && init?.method === 'PATCH') {
    const page = pages.get(m[1]);
    if (!page) return json({ message: 'not found' }, 404);
    Object.assign(page.properties, normalize(body.properties));
    page.last_edited_time = new Date().toISOString();
    return json(page);
  }
  return json({ message: `fake: rota ${init?.method} ${path} não implementada` }, 400);
};

export const fakeDump = () => [...pages.values()];
