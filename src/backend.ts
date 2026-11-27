// Duas formas de falar com o Notion, com a mesma interface:
//  - HTTP: função /api/app na Vercel (precisa de NOTION_TOKEN e APP_PASSWORD)
//  - MCP:  dentro do Claude, pela conexão do Notion do próprio usuário (sem chave)
import type { Catalog, Exercicio, Ficha, FichaDraft, FichaItem, SerieHist, TreinoPayload } from './types';

export interface Backend {
  kind: 'http' | 'mcp';
  catalog(): Promise<Catalog>;
  series(since: string | null): Promise<{ series: SerieHist[]; now: string }>;
  createExercicio(e: Omit<Exercicio, 'id'>): Promise<Exercicio>;
  saveTreino(t: TreinoPayload): Promise<unknown>;
  /** Datas (YYYY-MM-DD) com treino registrado no ano, vindas do Registro de Exercícios. */
  diasTreino(ano: number): Promise<string[]>;
  saveFicha(f: FichaDraft, anterior: Ficha | null): Promise<void>;
  arquivarFicha(id: string): Promise<void>;
}

export class ApiError extends Error {
  constructor(public status: number, msg: string, public code?: string) {
    super(msg);
  }
}

// ---------------------------------------------------------------- HTTP

export function httpBackend(getKey: () => string): Backend {
  async function api<T>(op: string, opts: { method?: string; body?: unknown; query?: string } = {}): Promise<T> {
    const res = await fetch(`/api/app?op=${op}${opts.query ?? ''}`, {
      method: opts.method ?? 'GET',
      headers: { 'x-app-key': getKey(), 'Content-Type': 'application/json' },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, data.error ?? `Erro ${res.status}`);
    return data as T;
  }
  return {
    kind: 'http',
    catalog: () => api('catalog'),
    series: (since) => api('series', { query: since ? `&since=${encodeURIComponent(since)}` : '' }),
    createExercicio: (e) => api('exercicio', { method: 'POST', body: e }),
    saveTreino: (t) => api('treino', { method: 'POST', body: t }),
    diasTreino: (ano) => api<{ dias: string[] }>('dias', { query: `&ano=${ano}` }).then((r) => r.dias),
    async saveFicha() {
      throw new ApiError(400, 'Edição de fichas está disponível na versão do app dentro do Claude.');
    },
    async arquivarFicha() {
      throw new ApiError(400, 'Edição de fichas está disponível na versão do app dentro do Claude.');
    },
  };
}

// ---------------------------------------------------------------- MCP (Notion connector)

const DS = {
  exercicios: 'collection://425fd0e2-4310-8173-8be0-000bcb4c8359',
  fichas: 'collection://425fd0e2-4310-8153-946a-000bc02e4bd1',
  itens: 'collection://425fd0e2-4310-8132-8149-000b92e79fef',
  series: 'collection://425fd0e2-4310-814d-8090-000b97a1eb93',
  registro: 'collection://31afd0e2-4310-8049-b8b5-000b072055b5',
};
const SERVER = 'Notion';

type Row = Record<string, any> & { url: string };
type Filter = Record<string, any>;

/** Normaliza qualquer URL/ID do Notion para os 32 caracteres hex sem hífens. */
export const nid = (s: string) => {
  const m = String(s).replace(/-/g, '').match(/[0-9a-f]{32}(?!.*[0-9a-f]{32})/i);
  return m ? m[0].toLowerCase() : String(s);
};
/** Relações chegam como lista de URLs (ou como texto JSON dessa lista). */
const rel = (v: unknown): string[] => {
  if (v == null || v === '') return [];
  let arr: unknown = v;
  if (typeof v === 'string') {
    try {
      arr = JSON.parse(v);
    } catch {
      arr = [v];
    }
  }
  return (Array.isArray(arr) ? arr : [arr]).map((x: any) => nid(typeof x === 'string' ? x : x?.url ?? x?.id ?? ''));
};
/** ID no formato com hífens (8-4-4-4-12), aceito por todas as ferramentas do Notion. */
const dashed = (id: string) => {
  const h = nid(id);
  return h.length === 32 ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : id;
};
const num = (v: unknown) => (typeof v === 'number' ? v : v == null || v === '' ? null : Number(v));
const yes = (v: unknown) => v === '__YES__' || v === true;
const dateF = (op: string, value: string) => ({
  type: 'property', property: 'Data', propertyType: 'date', operator: op, value: { type: 'exact', value },
});

function mcpError(e: any): ApiError {
  const code: string = e?.code ?? 'upstream_error';
  const msg: Record<string, string> = {
    needs_reauth: 'A conexão com o Notion expirou. Reconecte o Notion em claude.ai → Configurações → Conectores.',
    server_not_connected: 'Notion não está conectado. Adicione em claude.ai → Configurações → Conectores.',
    selection_required: 'Escolha qual conexão do Notion usar (o Claude deve mostrar um aviso).',
    not_in_manifest: 'O acesso ao Notion foi recusado para esta página. Abra o menu de permissões do app para liberar.',
    approval_required: 'O app precisa da sua aprovação para usar o Notion.',
    not_granted: 'Esta visualização não tem acesso ao Notion.',
    capability_disabled: 'Esta visualização não tem acesso ao Notion.',
    blocked_by_policy: 'A política da sua conta bloqueia esta ação no Notion.',
    server_unavailable: 'O Notion não respondeu. Tente de novo em instantes.',
    tool_error: `O Notion recusou a operação: ${String(e?.message ?? '').slice(0, 200)}`,
  };
  return new ApiError(0, msg[code] ?? `Erro ao falar com o Notion (${code}).`, code);
}

export function mcpBackend(mcp: any): Backend {
  async function call(tool: string, input: unknown): Promise<any> {
    try {
      const r = await mcp.callTool(SERVER, tool, input, { cache: false });
      return r.payload ?? r;
    } catch (e) {
      throw mcpError(e);
    }
  }

  async function rows(ds: string, filters: Filter[] = [], sort?: { property: string; direction: string }[]) {
    const p = await call('notion-query-data-sources', {
      data: {
        mode: 'rows',
        data_source_url: ds,
        limit: 100,
        ...(filters.length ? { filter: { type: 'group', operator: 'and', filters } } : {}),
        ...(sort ? { sort } : {}),
      },
    });
    return { results: (p?.results ?? []) as Row[], hasMore: !!p?.has_more };
  }

  /** Busca séries paginando "para trás" pela data (a consulta devolve no máximo 100). */
  async function seriesSince(since: string | null) {
    const byUrl = new Map<string, Row>();
    let before: string | null = null;
    for (let guard = 0; guard < 200; guard++) {
      const filters: Filter[] = [];
      if (since) filters.push(dateF('date_is_on_or_after', since));
      if (before) filters.push(dateF('date_is_on_or_before', before));
      const { results, hasMore } = await rows(DS.series, filters, [{ property: 'Data', direction: 'descending' }]);
      let novos = 0;
      for (const r of results) if (!byUrl.has(r.url)) (byUrl.set(r.url, r), novos++);
      if (!hasMore || !results.length || !novos) break;
      before = results[results.length - 1]['date:Data:start'];
    }
    return [...byUrl.values()];
  }

  async function seriesDoDia(data: string) {
    return (await rows(DS.series, [dateF('date_is', data)])).results;
  }

  return {
    kind: 'mcp',

    async catalog() {
      const [exs, fichas, itens] = await Promise.all([rows(DS.exercicios), rows(DS.fichas), rows(DS.itens)]);
      const exercicios: Exercicio[] = exs.results
        .filter((e) => !yes(e['Arquivado']) && String(e['Nome'] ?? '').trim())
        .map((e) => ({
          id: nid(e.url),
          nome: String(e['Nome']).trim(),
          grupo: e['Grupo muscular'] || null,
          equipamento: e['Equipamento'] || null,
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      const porFicha = new Map<string, FichaItem[]>();
      for (const it of itens.results) {
        const exId = rel(it['Exercício'])[0];
        if (!exId) continue;
        for (const f of rel(it['Ficha'])) {
          const list = porFicha.get(f) ?? [];
          list.push({
            id: nid(it.url),
            exercicioId: exId,
            ordem: num(it['Ordem']) ?? 999,
            series: num(it['Séries']) ?? 3,
            reps: it['Reps'] || null,
            descanso: num(it['Descanso (s)']) ?? 90,
            obs: it['Obs'] || null,
          });
          porFicha.set(f, list);
        }
      }
      const fichasOut = fichas.results
        .filter((f) => !yes(f['Arquivada']))
        .map((f) => ({
          id: nid(f.url),
          nome: String(f['Nome'] ?? '').trim() || 'Sem nome',
          divisao: f['Divisão'] || 'Treino',
          ordem: num(f['Ordem']) ?? 999,
          obs: f['Obs'] || null,
          itens: (porFicha.get(nid(f.url)) ?? []).sort((a, b) => a.ordem - b.ordem),
        }))
        .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
      return { exercicios, fichas: fichasOut };
    },

    async series(since) {
      // `since` aqui é uma data ISO; recuamos 7 dias para pegar edições recentes.
      const now = new Date().toISOString();
      let desde: string | null = null;
      if (since) {
        const d = new Date(Date.parse(since) - 7 * 86400_000);
        desde = d.toISOString().slice(0, 10);
      }
      const rs = await seriesSince(desde);
      const series: SerieHist[] = rs
        .map((s) => ({
          id: nid(s.url),
          appId: s['App ID'] || null,
          exercicioId: rel(s['Exercício'])[0] ?? '',
          treinoId: rel(s['Treino'])[0] ?? null,
          data: s['date:Data:start'] ?? '',
          n: num(s['Nº']) ?? 0,
          carga: num(s['Carga (kg)']) ?? 0,
          reps: num(s['Reps']) ?? 0,
          rpe: num(s['RPE']),
          tipo: s['Tipo'] || 'Normal',
          pr: yes(s['PR']),
        }))
        .filter((s) => s.exercicioId && s.data);
      return { series, now, partial: !!desde } as any;
    },

    async createExercicio(e) {
      const criado = await call('notion-create-pages', {
        parent: { type: 'data_source_id', data_source_id: DS.exercicios.replace('collection://', '') },
        allow_async: false,
        pages: [{
          properties: {
            Nome: e.nome,
            ...(e.grupo ? { 'Grupo muscular': e.grupo } : {}),
            ...(e.equipamento ? { Equipamento: e.equipamento } : {}),
          },
        }],
      });
      const idCriado = criado?.pages?.[0]?.id;
      if (idCriado) return { id: nid(idCriado), nome: e.nome, grupo: e.grupo, equipamento: e.equipamento };
      // relê para descobrir o id da página criada
      const { results } = await rows(DS.exercicios, [{
        type: 'property', property: 'Nome', propertyType: 'title', operator: 'string_is', value: { type: 'exact', value: e.nome },
      }]);
      const row = results[results.length - 1];
      if (!row) throw new ApiError(0, 'Exercício criado, mas não consegui lê-lo de volta. Sincronize.');
      return { id: nid(row.url), nome: e.nome, grupo: e.grupo, equipamento: e.equipamento };
    },

    async saveTreino(t) {
      // 1) linha do dia em "Registro de Exercícios"
      const props: Record<string, unknown> = {
        'date:Data:start': t.data,
        'date:Data:is_datetime': 0,
        'Divisão de Treino': t.divisao,
        Sets: t.sets,
        PRs: t.prs,
        'Duração Musculação (Minutos)': Math.round(t.duracaoMin),
        ...(t.obs ? { Obs: t.obs } : {}),
        ...(t.academia ? { Academia: t.academia } : {}),
        ...(t.peso ? { Peso: t.peso } : {}),
      };
      const acharLinha = async () => {
        const doDia = (await rows(DS.registro, [dateF('date_is', t.data)])).results;
        return doDia.find((r) => r['Divisão de Treino'] === t.divisao) ?? doDia.find((r) => !r['Divisão de Treino']);
      };
      let linha = await acharLinha();
      if (linha) {
        await call('notion-update-page', { page_id: dashed(linha.url), command: 'update_properties', properties: props, allow_async: false });
      } else {
        await call('notion-create-pages', {
          parent: { type: 'data_source_id', data_source_id: DS.registro.replace('collection://', '') },
          allow_async: false,
          pages: [{ properties: props }],
        });
        linha = await acharLinha();
        if (!linha) throw new ApiError(0, 'Criei o dia no Registro mas não consegui lê-lo de volta. Tente sincronizar.');
      }
      const treinoUrl = linha.url;

      // 2) séries (pula as que já existem — reenvio depois de falha)
      const existentes = new Set((await seriesDoDia(t.data)).map((s) => s['App ID']).filter(Boolean));
      const novas = t.series.filter((s) => !existentes.has(s.uid));
      for (let i = 0; i < novas.length; i += 50) {
        await call('notion-create-pages', {
          parent: { type: 'data_source_id', data_source_id: DS.series.replace('collection://', '') },
          allow_async: false,
          pages: novas.slice(i, i + 50).map((s) => ({
            properties: {
              'Série': `${s.exercicioNome} · ${s.n}`,
              'Exercício': [dashed(s.exercicioId)],
              Treino: [treinoUrl],
              'date:Data:start': t.data,
              'date:Data:is_datetime': 0,
              'Nº': s.n,
              'Carga (kg)': s.carga,
              Reps: s.reps,
              ...(s.rpe != null ? { RPE: s.rpe } : {}),
              Tipo: s.tipo || 'Normal',
              PR: s.pr ? '__YES__' : '__NO__',
              'App ID': s.uid,
            },
          })),
        });
      }
      return { criadas: novas.length };
    },

    async diasTreino(ano) {
      const dias = new Set<string>();
      let before: string | null = `${ano}-12-31`;
      for (let guard = 0; guard < 20; guard++) {
        const { results, hasMore } = await rows(
          DS.registro,
          [dateF('date_is_on_or_after', `${ano}-01-01`), dateF('date_is_on_or_before', before!)],
          [{ property: 'Data', direction: 'descending' }],
        );
        const antes = dias.size;
        for (const r of results) {
          // conta só dias de musculação (tem divisão ou duração)
          if (r['Divisão de Treino'] || num(r['Duração Musculação (Minutos)'])) dias.add(r['date:Data:start']);
        }
        if (!hasMore || !results.length) break;
        const ultimo = results[results.length - 1]['date:Data:start'];
        if (ultimo === before && dias.size === antes) break;
        before = ultimo;
      }
      return [...dias].sort();
    },

    async saveFicha(f, anterior) {
      const fichaProps = { Nome: f.nome, 'Divisão': f.divisao, Ordem: f.ordem, Arquivada: '__NO__' };
      let fichaId = f.id;
      if (fichaId) {
        await call('notion-update-page', { page_id: dashed(fichaId), command: 'update_properties', properties: fichaProps, allow_async: false });
      } else {
        const r = await call('notion-create-pages', {
          parent: { type: 'data_source_id', data_source_id: DS.fichas.replace('collection://', '') },
          allow_async: false,
          pages: [{ properties: fichaProps }],
        });
        fichaId = r?.pages?.[0]?.id;
        if (!fichaId) {
          const { results } = await rows(DS.fichas, [{
            type: 'property', property: 'Nome', propertyType: 'title', operator: 'string_is', value: { type: 'exact', value: f.nome },
          }]);
          fichaId = results[results.length - 1]?.url;
        }
        if (!fichaId) throw new ApiError(0, 'Criei a ficha mas não consegui lê-la de volta. Sincronize e tente de novo.');
      }
      // reaproveita os itens que já existiam (na ordem); cria os que faltam; desliga os que sobraram
      const antigos = (anterior?.itens ?? []).filter((i) => i.id);
      const itemProps = (it: FichaItem, i: number) => ({
        Item: `${f.nome} · ${i + 1}`,
        Ficha: [dashed(fichaId!)],
        'Exercício': [dashed(it.exercicioId)],
        Ordem: i + 1,
        'Séries': it.series,
        Reps: it.reps ?? '',
        'Descanso (s)': it.descanso,
        Obs: it.obs ?? '',
      });
      const novos: Record<string, unknown>[] = [];
      for (let i = 0; i < f.itens.length; i++) {
        const antigo = antigos[i];
        if (antigo?.id) {
          await call('notion-update-page', { page_id: dashed(antigo.id), command: 'update_properties', properties: itemProps(f.itens[i], i), allow_async: false });
        } else {
          novos.push({ properties: itemProps(f.itens[i], i) });
        }
      }
      if (novos.length) {
        await call('notion-create-pages', {
          parent: { type: 'data_source_id', data_source_id: DS.itens.replace('collection://', '') },
          allow_async: false,
          pages: novos,
        });
      }
      for (const sobra of antigos.slice(f.itens.length)) {
        await call('notion-update-page', { page_id: dashed(sobra.id!), command: 'update_properties', properties: { Ficha: [] }, allow_async: false });
      }
    },

    async arquivarFicha(id) {
      await call('notion-update-page', { page_id: dashed(id), command: 'update_properties', properties: { Arquivada: '__YES__' }, allow_async: false });
    },
  };
}
