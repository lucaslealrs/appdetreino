// Função serverless (Vercel) que faz a ponte entre o app e o Notion.
// A chave do Notion fica só aqui no servidor (variável NOTION_TOKEN).
// Rotas:  GET  /api/app?op=catalog
//         GET  /api/app?op=series&since=ISO
//         POST /api/app?op=exercicio   { nome, grupo?, equipamento? }
//         POST /api/app?op=treino      TreinoPayload

const NOTION_VERSION = '2025-09-03';

// IDs das fontes de dados no Notion (não são segredos).
export const DS = {
  exercicios: process.env.DS_EXERCICIOS || '425fd0e2-4310-8173-8be0-000bcb4c8359',
  fichas: process.env.DS_FICHAS || '425fd0e2-4310-8153-946a-000bc02e4bd1',
  itens: process.env.DS_ITENS || '425fd0e2-4310-8132-8149-000b92e79fef',
  series: process.env.DS_SERIES || '425fd0e2-4310-814d-8090-000b97a1eb93',
  registro: process.env.DS_REGISTRO || '31afd0e2-4310-8049-b8b5-000b072055b5',
};

type Json = any;

export interface SeriePayload {
  uid: string;
  exercicioId: string;
  exercicioNome: string;
  n: number;
  carga: number;
  reps: number;
  rpe?: number | null;
  tipo: string;
  pr: boolean;
}

export interface TreinoPayload {
  uid: string;
  data: string; // YYYY-MM-DD
  divisao: string;
  duracaoMin: number;
  obs?: string;
  academia?: string | null;
  peso?: number | null;
  sets: number;
  prs: number;
  series: SeriePayload[];
}

// ---------- cliente Notion mínimo ----------

export function makeNotion(token: string, fetchImpl: typeof fetch = fetch) {
  async function call(path: string, method = 'GET', body?: Json): Promise<Json> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(`https://api.notion.com/v1${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Notion-Version': NOTION_VERSION,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        const wait = Number(res.headers.get('retry-after')) || 0.5 * 2 ** attempt;
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new HttpError(502, `Notion ${res.status}: ${data?.message || res.statusText}`);
      }
      return data;
    }
  }

  async function queryAll(dataSourceId: string, body: Json = {}): Promise<Json[]> {
    const out: Json[] = [];
    let cursor: string | undefined;
    do {
      const data = await call(`/data_sources/${dataSourceId}/query`, 'POST', {
        ...body,
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      out.push(...data.results);
      cursor = data.has_more ? data.next_cursor : undefined;
    } while (cursor);
    return out;
  }

  return { call, queryAll };
}

export type Notion = ReturnType<typeof makeNotion>;

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---------- leitura de propriedades ----------

const p = (page: Json, name: string) => page.properties?.[name];
const text = (page: Json, name: string): string => {
  const prop = p(page, name);
  const arr = prop?.title ?? prop?.rich_text ?? [];
  return arr.map((t: Json) => t.plain_text).join('');
};
const select = (page: Json, name: string): string | null => p(page, name)?.select?.name ?? null;
const num = (page: Json, name: string): number | null => p(page, name)?.number ?? null;
const check = (page: Json, name: string): boolean => !!p(page, name)?.checkbox;
const rel = (page: Json, name: string): string[] =>
  (p(page, name)?.relation ?? []).map((r: Json) => r.id);
const date = (page: Json, name: string): string | null => p(page, name)?.date?.start ?? null;

const rt = (s: string) => [{ type: 'text', text: { content: s.slice(0, 2000) } }];

// ---------- operações ----------

export async function getCatalog(n: Notion) {
  const [exs, fichas, itens] = await Promise.all([
    n.queryAll(DS.exercicios),
    n.queryAll(DS.fichas),
    n.queryAll(DS.itens),
  ]);

  const exercicios = exs
    .filter((e) => !check(e, 'Arquivado'))
    .map((e) => ({
      id: e.id,
      nome: text(e, 'Nome').trim(),
      grupo: select(e, 'Grupo muscular'),
      equipamento: select(e, 'Equipamento'),
    }))
    .filter((e) => e.nome)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  const itensPorFicha = new Map<string, Json[]>();
  for (const it of itens) {
    const exId = rel(it, 'Exercício')[0];
    if (!exId) continue;
    for (const fichaId of rel(it, 'Ficha')) {
      const list = itensPorFicha.get(fichaId) ?? [];
      list.push({
        exercicioId: exId,
        ordem: num(it, 'Ordem') ?? 999,
        series: num(it, 'Séries') ?? 3,
        reps: text(it, 'Reps') || null,
        descanso: num(it, 'Descanso (s)') ?? 90,
        obs: text(it, 'Obs') || null,
      });
      itensPorFicha.set(fichaId, list);
    }
  }

  const fichasOut = fichas
    .filter((f) => !check(f, 'Arquivada'))
    .map((f) => ({
      id: f.id,
      nome: text(f, 'Nome').trim() || 'Sem nome',
      divisao: select(f, 'Divisão') ?? 'Treino',
      ordem: num(f, 'Ordem') ?? 999,
      obs: text(f, 'Obs') || null,
      itens: (itensPorFicha.get(f.id) ?? []).sort((a, b) => a.ordem - b.ordem),
    }))
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));

  return { exercicios, fichas: fichasOut };
}

export async function getSeries(n: Notion, since?: string | null) {
  const now = new Date().toISOString();
  const pages = await n.queryAll(DS.series, since
    ? { filter: { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } } }
    : {});
  const series = pages
    .map((s) => ({
      id: s.id,
      appId: text(s, 'App ID') || null,
      exercicioId: rel(s, 'Exercício')[0] ?? null,
      treinoId: rel(s, 'Treino')[0] ?? null,
      data: date(s, 'Data'),
      n: num(s, 'Nº') ?? 0,
      carga: num(s, 'Carga (kg)') ?? 0,
      reps: num(s, 'Reps') ?? 0,
      rpe: num(s, 'RPE'),
      tipo: select(s, 'Tipo') ?? 'Normal',
      pr: check(s, 'PR'),
    }))
    .filter((s) => s.exercicioId && s.data);
  return { series, now };
}

export async function createExercicio(n: Notion, body: Json) {
  const nome = String(body?.nome ?? '').trim();
  if (!nome) throw new HttpError(400, 'Nome obrigatório');
  const props: Json = { Nome: { title: rt(nome) } };
  if (body.grupo) props['Grupo muscular'] = { select: { name: body.grupo } };
  if (body.equipamento) props['Equipamento'] = { select: { name: body.equipamento } };
  const page = await n.call('/pages', 'POST', {
    parent: { type: 'data_source_id', data_source_id: DS.exercicios },
    properties: props,
  });
  return { id: page.id, nome, grupo: body.grupo ?? null, equipamento: body.equipamento ?? null };
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<unknown>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      while (queue.length) await fn(queue.shift()!);
    }),
  );
}

export async function saveTreino(n: Notion, t: TreinoPayload) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t?.data ?? '')) throw new HttpError(400, 'Data inválida');
  if (!Array.isArray(t.series)) throw new HttpError(400, 'Séries inválidas');

  // 1) Linha do dia em "Registro de Exercícios": reaproveita a do mesmo dia
  //    (mesma divisão, ou uma linha sem divisão, ex.: só cardio). Senão cria.
  const doDia = await n.queryAll(DS.registro, {
    filter: { property: 'Data', date: { equals: t.data } },
  });
  let row =
    doDia.find((r) => select(r, 'Divisão de Treino') === t.divisao) ??
    doDia.find((r) => !select(r, 'Divisão de Treino'));

  const props: Json = {
    Data: { date: { start: t.data } },
    'Divisão de Treino': { select: { name: t.divisao } },
    Sets: { number: t.sets },
    PRs: { number: t.prs },
    'Duração Musculação (Minutos)': { number: Math.round(t.duracaoMin) },
  };
  if (t.obs) props.Obs = { rich_text: rt(t.obs) };
  if (t.peso) props.Peso = { number: t.peso };
  if (t.academia) props.Academia = { select: { name: t.academia } };

  if (row) {
    row = await n.call(`/pages/${row.id}`, 'PATCH', { properties: props });
  } else {
    row = await n.call('/pages', 'POST', {
      parent: { type: 'data_source_id', data_source_id: DS.registro },
      properties: props,
    });
  }
  const treinoId: string = row.id;

  // 2) Séries: pula as que já existem (reenvio após falha de rede).
  const existentes = new Set(
    (
      await n.queryAll(DS.series, { filter: { property: 'Treino', relation: { contains: treinoId } } })
    ).map((s) => text(s, 'App ID')),
  );
  const novas = t.series.filter((s) => !existentes.has(s.uid));

  await pool(novas, 3, (s) =>
    n.call('/pages', 'POST', {
      parent: { type: 'data_source_id', data_source_id: DS.series },
      properties: {
        Série: { title: rt(`${s.exercicioNome} · ${s.n}`) },
        Exercício: { relation: [{ id: s.exercicioId }] },
        Treino: { relation: [{ id: treinoId }] },
        Data: { date: { start: t.data } },
        Nº: { number: s.n },
        'Carga (kg)': { number: s.carga },
        Reps: { number: s.reps },
        RPE: { number: s.rpe ?? null },
        Tipo: { select: { name: s.tipo || 'Normal' } },
        PR: { checkbox: !!s.pr },
        'App ID': { rich_text: rt(s.uid) },
      },
    }),
  );

  return { treinoId, criadas: novas.length, ignoradas: t.series.length - novas.length };
}

export async function getDias(n: Notion, ano: number) {
  const rows = await n.queryAll(DS.registro, {
    filter: { and: [
      { property: 'Data', date: { on_or_after: `${ano}-01-01` } },
      { property: 'Data', date: { on_or_before: `${ano}-12-31` } },
    ] },
  });
  const dias = new Set<string>();
  for (const r of rows) {
    if (select(r, 'Divisão de Treino') || num(r, 'Duração Musculação (Minutos)')) {
      const d = date(r, 'Data');
      if (d) dias.add(d.slice(0, 10));
    }
  }
  return { dias: [...dias].sort() };
}

// ---------- roteamento ----------

export async function handle(req: Request, env = process.env, fetchImpl: typeof fetch = fetch) {
  try {
    if (!env.NOTION_TOKEN || !env.APP_PASSWORD) {
      throw new HttpError(500, 'Servidor sem NOTION_TOKEN/APP_PASSWORD configurados');
    }
    if (req.headers.get('x-app-key') !== env.APP_PASSWORD) {
      throw new HttpError(401, 'Senha incorreta');
    }
    const url = new URL(req.url);
    const op = url.searchParams.get('op');
    const n = makeNotion(env.NOTION_TOKEN, fetchImpl);

    let result: Json;
    if (req.method === 'GET' && op === 'catalog') result = await getCatalog(n);
    else if (req.method === 'GET' && op === 'series') result = await getSeries(n, url.searchParams.get('since'));
    else if (req.method === 'GET' && op === 'dias') result = await getDias(n, Number(url.searchParams.get('ano')));
    else if (req.method === 'POST' && op === 'exercicio') result = await createExercicio(n, await req.json());
    else if (req.method === 'POST' && op === 'treino') result = await saveTreino(n, await req.json());
    else throw new HttpError(404, 'Rota desconhecida');

    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e: any) {
    const status = e instanceof HttpError ? e.status : 500;
    return Response.json({ error: e?.message ?? 'Erro' }, { status });
  }
}

export const GET = (req: Request) => handle(req);
export const POST = (req: Request) => handle(req);
