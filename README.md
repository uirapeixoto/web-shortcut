# Web Shortcut Manager

Painel pessoal de produtividade — organize links, navegue e edite a documentação Markdown dos seus projetos, escreva manuais em HTML com imagens e fluxos de ações, inspecione JSON como árvore ou tabelas, leia EPUBs, escreva em Markdown, gerencie tarefas no Kanban e receba alertas de compromissos, tudo em um único lugar.

```
web-shortcut/
├── backend/          # API REST — FastAPI + SQLAlchemy + SQLite
├── frontend/         # SPA — Vue 3 + Vite + Pinia
├── docs/             # Documentação técnica (SDD + PRs)
└── docker-compose.yml
```

---

## Funcionalidades

| Módulo | Rota | Descrição | Atalho |
|---|---|---|---|
| **Atalhos** | `/shortcuts` | Links por categoria, com ícone e cor | — |
| **Gerenciar** | `/admin` | CRUD de categorias e atalhos | — |
| **Documentação Local** | `/docs` | Projetos apontando para pastas locais; árvore + editor de `.md` gravando no disco | — |
| **Wiki** | `/wiki` | Manuais em HTML com páginas hierárquicas, imagens (upload, colar, arrastar — reduzidas a ≤ 2 MB), fluxos de ações estilo mapa mental e exportação em HTML único | — |
| **JSON** | `/json` | Cole um JSON e veja como árvore ou como tabelas filtráveis/ordenáveis, com tabelas dependentes para coleções aninhadas | `Ctrl+J` |
| **Kanban** | `/kanban` | Quadro drag & drop com checklists e etiquetas (localStorage) | `Ctrl+K` |
| **Markdown** | `/markdown` | Bloco de notas com Mermaid, split view e localStorage | `Ctrl+M` |
| **Biblioteca EPUB** | `/ebooks` | Upload e leitura de livros `.epub` com virada de página | — |
| **Agendador** | painel | Tarefas com alarme sonoro, notificações e soneca | `Ctrl+A` |

Acesso protegido por login (usuário único, sessão em cookie). Três temas — **light** (padrão, verde-petróleo e azul-marinho), **dark** e **code** — no seletor da barra superior.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | Vue 3 · Vite · Pinia · Vue Router · epubjs · marked · mermaid · highlight.js |
| Backend | FastAPI · SQLAlchemy · Pydantic v2 · Python 3.12 |
| Banco | SQLite (volume Docker persistido) |
| Infra | Nginx (proxy + SPA) · Docker Compose |

---

## Rodando com Docker

```bash
git clone <url>
cd web-shortcut
docker compose up --build
```

Disponível em **http://localhost:3000**.

```bash
docker compose down        # para
docker compose down -v     # para + apaga dados
```

## Desenvolvimento local

**Backend**
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --port 8001
```
Swagger: `http://localhost:8001/docs`. O proxy do Vite aponta para a porta `8001` por padrão; para outra porta, use `VITE_BACKEND_PORT=8010 npm run dev`.

**Frontend**
```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

---

## API — referência rápida

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/auth/login` | Login (define o cookie de sessão) |
| `POST` | `/auth/logout` | Encerra a sessão |
| `GET` | `/auth/me` | Usuário da sessão atual |
| `GET` | `/categories/` | Lista categorias |
| `POST` | `/categories/` | Cria categoria |
| `PUT` | `/categories/{id}` | Atualiza categoria |
| `DELETE` | `/categories/{id}` | Remove categoria e atalhos |
| `GET` | `/shortcuts/` | Lista atalhos (`?category_id=N`) |
| `POST` | `/shortcuts/` | Cria atalho |
| `PUT` | `/shortcuts/{id}` | Atualiza atalho |
| `DELETE` | `/shortcuts/{id}` | Remove atalho |
| `GET` | `/ebooks/` | Lista livros |
| `POST` | `/ebooks/upload` | Upload de `.epub` |
| `GET` | `/ebooks/{id}/book.epub` | Serve o arquivo epub |
| `DELETE` | `/ebooks/{id}` | Remove livro e arquivo |
| `GET` | `/ebooks/progress` | Progresso de leitura de todos os livros |
| `GET` `PUT` | `/ebooks/{id}/progress` | Lê / grava o progresso de um livro |
| `GET` `POST` | `/projects` | Lista / cria projetos de documentação |
| `GET` `PUT` `DELETE` | `/projects/{id}` | Detalhe / edita / remove (só o registro) |
| `GET` | `/projects/{id}/tree` | Árvore de pastas e arquivos `.md` |
| `GET` `PUT` | `/projects/{id}/file?path=...` | Lê / grava um arquivo `.md` |
| `GET` `POST` | `/wiki/pages` | Lista (árvore) / cria página da wiki |
| `GET` `PUT` `DELETE` | `/wiki/pages/{id}` | Página completa / salva (409 em conflito) / remove com subpáginas |
| `PUT` | `/wiki/pages/{id}/move` | Move/reordena na árvore |
| `GET` | `/wiki/search?q=` | Busca em títulos, texto e fluxos |
| `POST` | `/wiki/images` | Upload de imagem (≤ 2 MB) |
| `GET` | `/wiki/images/{uuid}.{ext}` | Serve imagem da wiki |

Todas as rotas, exceto `/auth/*`, exigem sessão. As rotas `/wiki/*` também aceitam `Authorization: Bearer <token>` (token do MCP, ver [`mcp/README.md`](mcp/README.md)). Atrás do Nginx/Vite o prefixo é `/api` (ex.: `/api/categories/`).

---

## Documentação técnica

| Documento | Descrição |
|---|---|
| [`docs/SDD.md`](docs/SDD.md) | Software Design Document — arquitetura, modelos, decisões |
| [`docs/PR-001-shortcuts-categories.md`](docs/PR-001-shortcuts-categories.md) | PR: Atalhos e categorias |
| [`docs/PR-002-markdown-editor.md`](docs/PR-002-markdown-editor.md) | PR: Editor Markdown + Mermaid |
| [`docs/PR-003-kanban-board.md`](docs/PR-003-kanban-board.md) | PR: Quadro Kanban |
| [`docs/PR-004-epub-reader.md`](docs/PR-004-epub-reader.md) | PR: Biblioteca e leitor EPUB |
| [`docs/PR-005-task-scheduler.md`](docs/PR-005-task-scheduler.md) | PR: Agendador com alarmes |
| [`docs/PR-006-admin-panel.md`](docs/PR-006-admin-panel.md) | PR: Painel administrativo |
| [`docs/PR-007-documentacao-local.md`](docs/PR-007-documentacao-local.md) | PR: Documentação local (projetos + editor de `.md`) |
| [`docs/PR-008-visualizador-json.md`](docs/PR-008-visualizador-json.md) | PR: Visualizador JSON (árvore e tabelas dependentes) |
| [`docs/PR-009-redesign-design-system.md`](docs/PR-009-redesign-design-system.md) | PR: Reformulação visual, design system e páginas Kanban/Markdown |
| [`docs/PR-010-wiki-manuais.md`](docs/PR-010-wiki-manuais.md) | PR: Wiki de manuais (HTML, imagens ≤ 2 MB, fluxos de ações, exportação) |
| [`docs/PR-011-mcp-wiki.md`](docs/PR-011-mcp-wiki.md) | PR: MCP da wiki — Claude (Windows/WSL) criando manuais; instalação em [`mcp/README.md`](mcp/README.md) |

---

## Estrutura de arquivos

```
backend/
├── app.py               # Ponto de entrada FastAPI (rotas protegidas por sessão)
├── database.py          # Modelos SQLAlchemy + init_db
├── requirements.txt
├── routes/
│   ├── auth.py          # Login/logout/me (usuário único, sessão em memória)
│   ├── categories.py    # CRUD categorias
│   ├── shortcuts.py     # CRUD atalhos
│   ├── ebooks.py        # Upload/serve EPUBs
│   └── projects.py      # Documentação local: projetos, árvore, leitura/escrita de .md
├── data/                # shortcuts.db (gerado em runtime)
└── upload/ebook/epub/   # EPUBs enviados (gerado em runtime)

frontend/src/
├── App.vue              # Root: layout + inicialização do tema e do scheduler
├── main.js
├── style.css            # Tokens padrão, componentes base (.btn, .seg, .card, .page-head…), layout
├── router/index.js
├── store/
│   ├── index.js         # Categorias e atalhos (API)
│   ├── auth.js          # Sessão do usuário
│   ├── theme.js         # Temas light/dark/code (tokens CSS)
│   └── scheduler.js     # Agendador (localStorage)
├── composables/
│   └── useAlarmSound.js # Alarme via Web Audio API
├── utils/
│   ├── json.js          # Funções puras do visualizador JSON (parse tolerante, tabelas, filtros)
│   ├── flow.js          # Wiki: geometria, layout e SVG dos fluxos de ações
│   ├── image.js         # Wiki: redimensionamento (≤ 2 MB) e upload de imagens
│   └── wikiHtml.js      # Wiki: sanitização, sumário e exportação HTML
├── styles/
│   └── wiki-content.css # Estilo do conteúdo da wiki (leitura, editor e exportação)
├── components/
│   ├── TopMenu.vue      # Barra superior
│   ├── SideMenu.vue     # Menu lateral + atalhos de teclado
│   ├── ThemeSelector.vue
│   ├── ShortcutCard.vue
│   ├── KanbanBoard.vue  # Página /kanban
│   ├── MarkdownEditor.vue # Página /markdown
│   ├── JsonTreeNode.vue # Nó recursivo da árvore JSON
│   ├── DocTreeNode.vue  # Nó recursivo da árvore de documentação
│   ├── DocMarkdownPanel.vue # Editor de arquivo .md em disco
│   ├── WikiEditor.vue   # Editor visual das páginas da wiki
│   ├── WikiFlowEditor.vue # Editor do fluxo de ações / mapa mental
│   ├── WikiTreeNode.vue # Nó recursivo da árvore da wiki
│   ├── EpubFlipReader.vue
│   ├── TaskScheduler.vue
│   └── TaskAlarm.vue
└── views/
    ├── Landing.vue
    ├── Login.vue
    ├── Shortcuts.vue
    ├── Admin.vue
    ├── Documentation.vue
    ├── JsonTools.vue    # Página /json
    ├── Wiki.vue         # Página /wiki
    └── Ebooks.vue
```

## Atalhos de teclado

| Atalho | Ação |
|---|---|
| `Ctrl+J` | Abre a página JSON (de novo: volta aos Atalhos) |
| `Ctrl+K` | Abre a página Kanban (de novo: volta aos Atalhos) |
| `Ctrl+M` | Abre a página Markdown (de novo: volta aos Atalhos) |
| `Ctrl+A` | Abre / fecha o Agendador |
| `Ctrl+F` | Na visão Objeto do JSON, foca a busca |
| `Ctrl+S` | Salva o arquivo aberto na Documentação Local |
| `Esc` | Fecha o modal/painel ativo / cancela carregamento do EPUB |
| `← →` | Navega páginas no leitor EPUB |
