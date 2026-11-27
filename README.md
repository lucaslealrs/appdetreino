# Treino 🏋️

App pessoal (PWA) para registrar treinos de musculação, com os dados salvos no Notion
(página **Saúde → Musculação 2026**).

## Como funciona

```
Celular (PWA, funciona offline)  ──►  /api/app (função Vercel)  ──►  API do Notion
   IndexedDB: histórico, fila           guarda NOTION_TOKEN
   de envio, treino em andamento        valida APP_PASSWORD
```

Ao finalizar um treino o app:
1. cria/atualiza a linha do dia em **Registro de Exercícios** (Divisão, Sets, PRs, Duração) —
   o painel de gráficos existente continua funcionando;
2. cria uma página por série em **Séries** (exercício, carga, reps, RPE, tipo, PR),
   ligada à linha do dia.

Sem internet, o treino fica na fila do aparelho e é enviado quando a conexão volta
(sem duplicar, graças ao campo `App ID`).

### Bancos no Notion
| Banco | Uso |
|---|---|
| Exercícios | catálogo (marque *Arquivado* para esconder) |
| Fichas | Push, Pull, Legs… (nome, divisão, ordem) |
| Itens da Ficha | exercícios de cada ficha: ordem, séries, faixa de reps, descanso (s) |
| Séries | cada série registrada pelo app |
| Registro de Exercícios | já existia — uma linha por dia de treino |

**PR** = nunca antes você fez carga ≥ e reps ≥ nesse exercício (a 1ª vez não conta).
Aquecimentos não contam em Sets nem PRs.

## Versão dentro do Claude (recomendada)

`npm run build:artifact` gera `dist-artifact/treino.html`, publicado como artifact no Claude.
Lá o app usa o conector do Notion do próprio usuário (sem servidor, sem chave). Ver `src/backend.ts`.

Recursos: fichas editáveis no app, catálogo de exercícios, cronômetro de descanso, sugestão de
progressão de carga, PRs, meta anual de 260 dias (lida do Registro), frequência de 16 semanas,
séries por grupo muscular, gráficos por exercício, academia e peso corporal no Registro.

## Publicar na Vercel (alternativa)

1. **Integração do Notion**: em <https://www.notion.so/profile/integrations> crie uma
   integração interna, copie o token. Na página *Musculação 2026* → `•••` → *Conexões* →
   adicione a integração.
2. **Vercel**: importe este repositório (framework: Vite). Em *Settings → Environment
   Variables* crie:
   - `NOTION_TOKEN` = token da integração
   - `APP_PASSWORD` = uma senha sua (o app pede no primeiro acesso)
3. Abra a URL no celular → *Compartilhar* → **Adicionar à Tela de Início**.

## Desenvolvimento

```bash
npm install
npm run dev:mock   # app + API local contra um Notion falso (senha: dev)
npm run build
```
