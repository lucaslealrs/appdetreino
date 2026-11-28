# Acervo GTA 🚗

Busca de carros do GTA (V / Online): digite o nome do carro do jogo e veja o carro real que o inspirou;
digite uma marca do jogo (ex.: *Pegassi*) e veja a marca real (*Lamborghini*) e todos os carros dela.
Também acha pelo nome real (ex.: *Ferrari* → todos os carros inspirados em Ferrari).

## Dados no Notion
Página **Acervo GTA** (privada no seu workspace) com dois bancos:

| Banco | Colunas |
|---|---|
| Carros GTA | Carro GTA, Marca GTA, Carro real, Marca real, Classe |
| Marcas GTA | Marca GTA, Marca real, Observação |

O app lê os dois bancos pelo conector do Notion do próprio usuário (sem chave/servidor), paginando as views
padrão. Para adicionar ou corrigir carros, edite no Notion e recarregue o app.

## Arquivos
- `template.html` — o app (HTML + CSS + JS, sem dependências).
- `seed.json` — cópia local dos dados (usada se o Notion não responder; também foi a carga inicial do Notion).
- `build.mjs` — gera `index.html` juntando os dois: `node gta-acervo/build.mjs`.
- `index.html` — arquivo publicado como artifact no Claude.
