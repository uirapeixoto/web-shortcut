# Software Design Document — Web Shortcut Manager

**Versão:** 1.1  
**Data:** 2026-12-02 (v1.0: 2026-05-26)  
**Autor:** Uira Peixoto  

---

## 1. Visão Geral

O Web Shortcut Manager é um painel pessoal de produtividade self-hosted que centraliza:

- Acesso rápido a links organizados por categoria
- Documentação local: navegação e edição de arquivos `.md` em pastas da máquina
- Visualizador JSON: árvore e tabelas filtráveis, com tabelas dependentes para coleções aninhadas
- Bloco de notas Markdown com suporte a diagramas Mermaid
- Quadro Kanban para gestão de tarefas
- Biblioteca e leitor de livros EPUB, com progresso de leitura
- Agendador de compromissos com alarme sonoro e notificações push

O sistema é composto por uma SPA Vue 3 servida via Nginx e uma API REST FastAPI, comunicando-se internamente via proxy reverso. O acesso é protegido por login de usuário único (sessão em cookie). Funcionalidades que não exigem persistência remota (Kanban, Markdown, Agendador, JSON) usam `localStorage` exclusivamente.

---

## 2. Arquitetura do Sistema

### 2.1 Diagrama de Implantação

```
┌─────────────────────────────────────────────────────────┐
│  Docker Compose                                         │
│                                                         │
│  ┌──────────────────────────────┐                       │
│  │  frontend (Nginx :80)        │  ◄── porta 3000 host  │
│  │                              │                       │
│  │  /          → SPA (Vue 3)    │                       │
│  │  /api/*     → proxy_pass     │──────────────────┐    │
│  └──────────────────────────────┘                  │    │
│                                                    ▼    │
│  ┌──────────────────────────────┐                       │
│  │  backend (uvicorn :8000)     │  ◄── interno only     │
│  │                              │                       │
│  │  FastAPI + SQLAlchemy        │                       │
│  │  SQLite  ← volume db-data    │                       │
│  │  EPUBs   ← volume epub-data  │                       │
│  └──────────────────────────────┘                       │
└─────────────────────────────────────────────────────────┘
```

### 2.2 Fluxo de Dados

```
Browser
  │
  ├─ GET /          →  Nginx serve index.html (SPA)
  │
  ├─ GET /api/...   →  Nginx proxy → FastAPI → SQLite
  │                                              │
  └─ GET /api/ebooks/{id}/book.epub              │
                    →  Nginx proxy → FastAPI → Disco (EPUB)
```

### 2.3 Camadas da Aplicação

```
┌────────────────────────────────────────────────┐
│  Apresentação (Vue 3 Components / Views)       │
├────────────────────────────────────────────────┤
│  Estado (Pinia Stores + composables)           │
├────────────────────────────────────────────────┤
│  Roteamento (Vue Router)                       │
├────────────────────────────────────────────────┤
│  API HTTP (fetch nativo + Nginx proxy)         │
├────────────────────────────────────────────────┤
│  FastAPI Routes → Services → SQLAlchemy ORM   │
├────────────────────────────────────────────────┤
│  SQLite (persistência remota)                  │
│  localStorage (persistência local)             │
└────────────────────────────────────────────────┘
```

---

## 3. Banco de Dados

### 3.1 Modelo Relacional

```
categories
──────────────────────────
id          INTEGER  PK
name        TEXT     NOT NULL
icon        TEXT     DEFAULT '🔗'
color       TEXT     DEFAULT '#6366f1'
order       INTEGER  DEFAULT 0

shortcuts
──────────────────────────
id          INTEGER  PK
name        TEXT     NOT NULL
url         TEXT     NOT NULL
description TEXT     DEFAULT ''
icon        TEXT     DEFAULT '🌐'
color       TEXT     DEFAULT '#6366f1'
order       INTEGER  DEFAULT 0
category_id INTEGER  FK → categories.id  (CASCADE DELETE)

ebooks
──────────────────────────
id            INTEGER  PK
title         TEXT     NOT NULL
author        TEXT     DEFAULT ''
filename      TEXT     NOT NULL        (UUID.epub no disco)
original_name TEXT     NOT NULL
size          INTEGER  DEFAULT 0       (bytes)
created_at    TEXT     DEFAULT ''      (ISO 8601)

reading_progress
──────────────────────────
id          INTEGER  PK
ebook_id    INTEGER  FK → ebooks.id  UNIQUE  (CASCADE DELETE)
cfi         TEXT     DEFAULT ''      (posição exata do epubjs)
percentage  REAL     DEFAULT 0       (0–100)
updated_at  TEXT     DEFAULT ''

projects                              (Documentação Local — ver PR-007)
──────────────────────────
id          INTEGER  PK
name        TEXT     NOT NULL
local_path  TEXT     NOT NULL        (como o usuário digitou: Windows ou Linux/WSL)
description TEXT     DEFAULT ''
created_at  TEXT     DEFAULT ''

wiki_pages                            (Wiki de manuais — ver PR-010)
──────────────────────────
id          INTEGER  PK
title       TEXT     NOT NULL
parent_id   INTEGER  FK → wiki_pages.id  NULL  (hierarquia; exclusão em cascata feita no router)
position    INTEGER  DEFAULT 0       (ordem entre irmãos)
icon        TEXT     DEFAULT ''      (emoji)
content     TEXT     DEFAULT ''      (HTML sanitizado; fluxos como <figure data-flow="{json}">)
created_at  TEXT     DEFAULT ''
updated_at  TEXT     DEFAULT ''      (também usado na detecção de conflito)

wiki_images
──────────────────────────
id          INTEGER  PK
page_id     INTEGER  NULL            (página onde foi enviada)
filename    TEXT     UNIQUE          (UUID.ext em upload/wiki — também é a URL)
mime        TEXT     NOT NULL
size        INTEGER  DEFAULT 0       (≤ 2 MB)
created_at  TEXT     DEFAULT ''
```

Sessões de login **não** ficam no banco: vivem num dicionário em memória do processo (`routes/auth.py`) e se perdem ao reiniciar o backend.

### 3.2 Persistência Local (localStorage)

Chaves usadas no browser:

| Chave | Conteúdo | Gerenciada por |
|---|---|---|
| `kanban-data` | JSON do quadro Kanban (colunas + cards) | `KanbanBoard.vue` |
| `kanban-board-title` | Nome do quadro | `KanbanBoard.vue` |
| `md-editor-content` | Texto do bloco de notas Markdown | `MarkdownEditor.vue` |
| `ws_scheduled_tasks` | Array de tarefas agendadas | `store/scheduler.js` |
| `ws_json_viewer` | Último JSON colado (até 1,5 MB) + visão escolhida | `views/JsonTools.vue` |
| `app-theme` | Tema escolhido (`light`, `dark`, `code`) | `store/theme.js` |
| `app-theme-v2` | Marca que o tema claro novo já foi aplicado uma vez | `store/theme.js` |
| `ws_side_shortcuts` | Grupo "Atalhos" do menu lateral aberto/fechado | `SideMenu.vue` |
| `ebooks_sort` | Ordenação escolhida na biblioteca | `views/Ebooks.vue` |
| `dm-font-size` | Tamanho de fonte do editor da Documentação Local | `DocMarkdownPanel.vue` |
| `ws_wiki_draft_{id}` | Rascunho não salvo de uma página da wiki | `views/Wiki.vue` |
| `ws_wiki_expanded` | Nós abertos na árvore da wiki | `views/Wiki.vue` |

---

## 4. API REST

### 4.1 Endpoints

#### Categorias — `/categories`

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| `GET` | `/` | — | `CategoryOut[]` |
| `POST` | `/` | `CategoryIn` | `CategoryOut` |
| `PUT` | `/{id}` | `CategoryIn` | `CategoryOut` |
| `DELETE` | `/{id}` | — | `{ok: true}` |

```python
# CategoryIn / CategoryOut
{
  "name":  str,
  "icon":  str = "🔗",
  "color": str = "#6366f1",
  "order": int = 0,
  # CategoryOut adiciona:
  "id":    int
}
```

#### Atalhos — `/shortcuts`

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| `GET` | `/` | query `?category_id=N` | `ShortcutOut[]` |
| `POST` | `/` | `ShortcutIn` | `ShortcutOut` |
| `PUT` | `/{id}` | `ShortcutIn` | `ShortcutOut` |
| `DELETE` | `/{id}` | — | `{ok: true}` |

```python
# ShortcutIn
{
  "name":        str,
  "url":         str,
  "description": str = "",
  "icon":        str = "🌐",
  "color":       str = "#6366f1",
  "order":       int = 0,
  "category_id": int
}
```

#### Ebooks — `/ebooks`

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/` | Lista metadados de todos os livros |
| `POST` | `/upload` | Upload multipart de `.epub` |
| `GET` | `/{id}/book.epub` | Serve o arquivo EPUB |
| `DELETE` | `/{id}` | Remove registro + arquivo do disco |
| `GET` | `/progress` | Progresso de todos os livros |
| `GET` `PUT` | `/{id}/progress` | Lê / grava `cfi` + `percentage` de um livro |

#### Autenticação — `/auth` (pública)

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/login` | Valida e-mail/senha e define o cookie `httponly` `ws_session` |
| `POST` | `/logout` | Remove a sessão |
| `GET` | `/me` | Usuário da sessão (401 se não autenticado) |

Todos os demais routers são registrados em `app.py` com `Depends(get_current_user)`, exceto `/wiki`, que usa `get_wiki_user`: cookie **ou** `Authorization: Bearer` com o token de integração do MCP (hash em `WS_WIKI_TOKEN_SHA256`, gerado por `python -m routes.auth --wiki-token`). O token não abre nenhuma outra rota. Ver [PR-011](PR-011-mcp-wiki.md).

#### Documentação Local — `/projects`

CRUD de projetos, árvore de diretórios (`/{id}/tree`) e leitura/escrita de arquivos `.md` (`/{id}/file?path=...`). Todo caminho passa por `_resolve_safe_path()` contra path traversal. Detalhes em [PR-007](PR-007-documentacao-local.md).

#### Wiki — `/wiki`

Páginas hierárquicas (`/pages`, `/pages/{id}`, `/pages/{id}/move`), busca (`/search?q=`) e imagens (`POST /images`, `GET /images/{uuid}.{ext}`). O `PUT` de página recebe `base_updated_at` e responde 409 se a página mudou desde a abertura do editor. Detalhes em [PR-010](PR-010-wiki-manuais.md).

### 4.2 Tratamento de Erros

Todos os endpoints retornam HTTP 404 com `{"detail": "..."}` quando o recurso não existe. Upload valida a extensão `.epub` e retorna 400 em caso inválido.

---

## 5. Frontend

### 5.1 Estrutura de Componentes

```
App.vue
├── TopMenu.vue          # Barra superior: logo, subtítulo da página, Recarregar, tema, usuário
│   └── ThemeSelector.vue
├── SideMenu.vue         # Menu lateral (sempre escuro) + atalhos de teclado
│   └── TaskScheduler.vue    (Teleport → body)
├── router-view
│   ├── Landing.vue      # Página inicial pública
│   ├── Login.vue        # Login (pública)
│   ├── Shortcuts.vue    # Grid de atalhos filtrado por categoria
│   ├── Admin.vue        # Tabelas CRUD de admin
│   ├── Documentation.vue    # Projetos + árvore + editor de .md
│   │   ├── DocTreeNode.vue
│   │   └── DocMarkdownPanel.vue
│   ├── JsonTools.vue    # Visualizador JSON (árvore + tabelas)
│   │   └── JsonTreeNode.vue
│   ├── Wiki.vue         # Wiki de manuais (árvore + leitura + edição + exportação)
│   │   ├── WikiTreeNode.vue
│   │   └── WikiEditor.vue
│   │       └── WikiFlowEditor.vue  (Teleport → body)
│   ├── KanbanBoard.vue  # Quadro Kanban (modal do cartão via Teleport)
│   ├── MarkdownEditor.vue   # Bloco de notas Markdown
│   └── Ebooks.vue       # Biblioteca + leitor EPUB
│       └── EpubFlipReader.vue  (Teleport → body)
└── TaskAlarm.vue        (Teleport → body, sempre montado)
```

### 5.2 Stores Pinia

#### `store/index.js` — Store Principal
- Estado: `categories[]`, `shortcuts[]`, `sideOpen`
- Ações: `fetchCategories()`, `fetchShortcuts()`, `saveCategory()`, `deleteCategory()`, `saveShortcut()`, `deleteShortcut()`
- Persistência: nenhuma (servidor como fonte da verdade)

#### `store/auth.js` — Sessão
- Estado: `user`, `checked` (evita chamar `/auth/me` a cada navegação)
- Ações: `fetchMe()`, `login()`, `logout()`

#### `store/theme.js` — Temas
- Três temas (`light` padrão, `dark`, `code`), cada um um conjunto de tokens aplicados como variáveis CSS em `document.documentElement` + atributo `data-theme`
- Persistência: `app-theme`; migração única para o tema claro via `app-theme-v2`
- Tokens e componentes base descritos em [PR-009](PR-009-redesign-design-system.md)

#### `store/scheduler.js` — Agendador
- Estado: `tasks[]`, `activeAlarms[]`, `notifPerm`
- Computed: `sortedTasks` (ordenado por data)
- Ações: `addTask()`, `updateTask()`, `deleteTask()`, `toggleTask()`, `dismissAlarm()`, `snoozeAlarm()`, `checkAlarms()`, `init()`, `destroy()`
- Persistência: `localStorage` (`ws_scheduled_tasks`)
- Timer: `setInterval(checkAlarms, 30_000)` iniciado em `App.vue:onMounted`

### 5.3 Roteamento

| Rota | Componente | Descrição |
|---|---|---|
| `/` | `Landing.vue` | Página inicial (pública, sem menu) |
| `/login` | `Login.vue` | Login (pública) |
| `/shortcuts` | `Shortcuts.vue` | Todos os atalhos |
| `/shortcuts/:categoryId` | `Shortcuts.vue` | Atalhos filtrados |
| `/admin` | `Admin.vue` | Painel administrativo |
| `/docs` | `Documentation.vue` | Documentação local |
| `/json` | `JsonTools.vue` | Visualizador JSON (carregado sob demanda) |
| `/wiki/:id?` | `Wiki.vue` | Wiki de manuais (carregado sob demanda) |
| `/kanban` | `KanbanBoard.vue` | Quadro Kanban (carregado sob demanda) |
| `/markdown` | `MarkdownEditor.vue` | Bloco de notas Markdown (carregado sob demanda) |
| `/ebooks` | `Ebooks.vue` | Biblioteca EPUB |

O guard `beforeEach` redireciona para `/login?next=...` quando não há sessão. O Agendador não tem rota: é um painel sobreposto aberto pelo menu ou `Ctrl+A`.

### 5.4 Comunicação com a API

Todo `fetch` aponta para `/api/...`. Em produção (Docker), Nginx faz proxy para `http://backend:8000/`. Em desenvolvimento, `vite.config.js` configura proxy para `http://localhost:8001/` (ou a porta em `VITE_BACKEND_PORT`).

---

## 6. Módulos Principais

### 6.1 Leitor EPUB (`EpubFlipReader.vue`)

**Biblioteca:** epubjs 0.3.93

**Fluxo de inicialização:**
1. Recebe `props.url` terminando em `.epub` (ativa archive mode no epubjs)
2. `ePub(url)` → epubjs detecta extensão → baixa como binário → carrega via JSZip
3. `book.renderTo(el, { flow: 'paginated' })` → cria iframe sandboxed
4. `rendition.display()` com timeout de 20s → exibe primeira página
5. `book.locations.generate(1024)` em background → habilita barra de progresso

**Animação de slide:**
- Fase 1: `translateX(-100%)` (saída)
- Fase 2: posiciona nova página oposta (`translateX(100%)`) sem transição
- Fase 3: `translateX(0)` (entrada)

**Tratamento de erros:**
- Timeout de 20s → exibe mensagem de erro com botão "Tentar novamente"
- ESC ou botão fechar cancela o carregamento a qualquer momento
- `try/catch` em navegação e em `percentageFromCfi` para robustez

### 6.2 Agendador (`scheduler.js` + `TaskScheduler.vue` + `TaskAlarm.vue`)

**Modelo de dados (localStorage):**
```json
{
  "id":           "string (uid)",
  "title":        "string",
  "description":  "string",
  "datetime":     "ISO 8601 (próximo disparo)",
  "time":         "HH:MM (para recalcular recorrência)",
  "recurrence":   "none | daily | weekdays | weekly | monthly",
  "notifyBefore": 0,
  "soundEnabled": true,
  "soundType":    "gentle | default | urgent",
  "enabled":      true,
  "createdAt":    "ISO 8601"
}
```

**Cálculo de recorrência:**
- `calcNext` avança o intervalo em loop até a próxima ocorrência futura (`fireAt > now`); após disparo usa `skipCurrent`
- `catchUpRecurrence` no `init`/save/reativação atualiza `datetime` atrasado (> 90s) sem disparar alarmes perdidos
- `weekdays` avança dias pulando sábado (→ +2) e domingo (→ +1)
- Tarefas `none` ficam `enabled: false` após o disparo; editar e salvar reativa (`enabled: true`)

**Pipeline de disparo:**
```
init()
  ├─ catchUpRecurrence (datetime atrasado > 90s → próxima futura, sem alarme)
  └─ checkAlarms()
setInterval (30s)
  └─ checkAlarms()
       ├─ Para cada task enabled
       ├─ fireAt = datetime - notifyBefore min
       ├─ Se (now - fireAt) em [0, 90s]
       │    ├─ Push para activeAlarms[]
       │    ├─ Notification API (se permissão granted)
       │    └─ calcNext skipCurrent até a próxima futura
       └─ _fired Set evita disparo duplo no mesmo ciclo
```

**Som (Web Audio API):**
- Sem arquivos externos — tones gerados via `OscillatorNode` + `GainNode`
- 3 padrões: `gentle` (440Hz, 3 notas, 5s), `default` (880Hz, 5 beeps, 3s), `urgent` (880/1100Hz alternado, 2s)
- Preview ao selecionar tipo no formulário (3 segundos)

### 6.3 Bloco de notas Markdown (`MarkdownEditor.vue`, rota `/markdown`)

- Parse: `marked`; diagramas: `mermaid` (lazy, renderizado após cada parse; tema claro/escuro conforme o tema do app)
- Modos: Split, Edit, Preview
- Persistência: `localStorage` (`md-editor-content`), debounce de 800 ms + gravação ao sair da página
- Exportação: download `.md`
- Independente do editor da Documentação Local (`DocMarkdownPanel.vue`), que grava em arquivos reais — ver PR-007

### 6.4 Kanban Board (`KanbanBoard.vue`, rota `/kanban`)

- Drag & drop nativo HTML5 (`draggable`, `dragover`, `drop`)
- Cards com: título, descrição, checklist, etiquetas coloridas
- Colunas configuráveis com cor de acento; quadro renomeável
- Persistência: `localStorage` (`kanban-data`, `kanban-board-title`)
- Modal de detalhe do cartão via `Teleport → body`

### 6.5 Visualizador JSON (`JsonTools.vue` + `JsonTreeNode.vue` + `utils/json.js`, rota `/json`)

- **Parse em três etapas:** `JSON.parse` estrito → NDJSON → parser tolerante próprio (vírgulas sobrando/faltando, comentários, aspas simples, chaves sem aspas, literais Python/JS), que lista as correções feitas e devolve erros com linha/coluna exatas
- **Visão Objeto:** árvore com expansão por nó, filhos paginados (200), busca em chaves/valores com navegação entre resultados
- **Visão Tabela:** cada coleção do documento vira uma tabela; ordenação tipada, filtro por coluna (contém, `=`, `!=`, `>`, `<`, `/regex/`), busca geral, colunas visíveis, paginação, exportação JSON/CSV
- **Tabelas dependentes:** coleções aninhadas usam caminhos com curinga (`$.users[*].pedidos`, segmento `WILD = Symbol('*')`) que juntam os filhos de todos os registros; a chave da linha compõe as chaves de cada nível (`0 › 1`), o que permite voltar ao registro pai com um filtro na coluna-chave
- **Duplo clique** em qualquer célula abre o conteúdo completo num modal
- O documento parseado é mantido fora da reatividade do Vue (`markRaw`/`shallowRef`) para suportar arquivos de vários MB
- Detalhes em [PR-008](PR-008-visualizador-json.md)

### 6.6 Design System (`store/theme.js` + `style.css`)

- Tokens CSS por tema (`--bg`, `--bg2`, `--bg3`, `--text`, `--text2`, `--accent`, `--accent-soft`, `--border`, `--hover`, `--side-*`…); componentes usam tokens, não cores fixas
- Componentes base: `.btn` (+ `-primary`, `-ghost`, `-icon`, `-compact`), `.seg`, `.card`, `.page-head`/`.page-title`/`.page-actions`, `.input`
- Layout: barra superior clara, menu lateral sempre escuro (recolhível), conteúdo em cartões brancos sobre fundo cinza-claro
- Detalhes em [PR-009](PR-009-redesign-design-system.md)

### 6.7 Wiki de Manuais (`Wiki.vue` + `WikiEditor.vue` + `WikiFlowEditor.vue` + `utils/flow.js`/`image.js`/`wikiHtml.js`, rota `/wiki`)

- **Páginas hierárquicas** no SQLite, árvore com arrastar e soltar, busca sem acento (inclui rótulos dos fluxos), sumário automático, anterior/próxima
- **Editor visual** (`contenteditable`) com atalhos Markdown; listas, tabelas, destaques e fluxos manipulados à mão onde o `execCommand` gera HTML inválido
- **Imagens** por botão, Ctrl+V ou arrastar; reduzidas no navegador para ≤ 2 MB (WebP/JPEG, qualidade e depois resolução) e revalidadas no servidor
- **Fluxos de ações** guardados como JSON em `data-flow`; SVG sempre regerado (`renderFlowSvg`), layout em camadas, nós com link para outras páginas
- **Exportação** em HTML único (imagens em base64) e impressão/PDF
- Detalhes em [PR-010](PR-010-wiki-manuais.md)

---

## 7. Segurança

| Aspecto | Decisão |
|---|---|
| EPUB iframe | `sandbox` sem `allow-scripts` — scripts do epub bloqueados intencionalmente |
| CORS | `allow_origins=["*"]` aceitável para uso self-hosted; restringir em produção compartilhada |
| Upload | Validação de extensão `.epub` no backend; nome de arquivo substituído por UUID |
| Notificações push | Usa Web Notifications API (requer interação do usuário para permissão) — sem backend VAPID |
| Autenticação | Usuário único com credenciais em variáveis de ambiente (`WS_USER_EMAIL`, `WS_PASSWORD_HASH` em PBKDF2-SHA256, via `backend/.env` fora do Git — ver `backend/.env.example`); sessão em memória com cookie `httponly` (`ws_session`); todas as rotas exceto `/auth/*` exigem sessão |
| Documentação Local | Único recurso que lê/grava no disco do host; caminhos validados por `_resolve_safe_path()` (realpath + prefixo) e só `.md`/`.markdown` |
| Visualizador JSON | Processamento 100% no navegador — o JSON colado não é enviado ao backend |
| MCP da wiki | Token próprio (só `/wiki`, só o SHA-256 guardado no servidor, revogável trocando o hash); o conteúdo gerado passa pela mesma sanitização do frontend ao ser exibido |
| Wiki | HTML sanitizado por lista branca ao colar, salvar e exibir; SVG dos fluxos nunca vem do banco (regerado do JSON); imagens limitadas a 2 MB e validadas por assinatura; nomes de arquivo UUID |
| SQLite | Banco local, não exposto; adequado para instância single-user |

---

## 8. Decisões de Design

### Por que Kanban, Markdown e JSON são páginas e o Agendador é painel?
Kanban, Markdown e JSON são ferramentas de uso prolongado que precisam da área inteira da tela; como rotas, entram no histórico do navegador e podem ser abertas por link. O Agendador é consulta rápida e precisa ficar acessível sobre qualquer página, por isso continua sobreposto.

### Por que tokens de design em vez de estilos por tema?
Antes, as cores fixas pensadas para fundo escuro quebravam o tema claro em vários pontos. Com tokens, cada tema define as mesmas variáveis e qualquer tela funciona em qualquer tema sem regras específicas.

### Por que localStorage para Kanban, Markdown, JSON e Agendador?
Essas funcionalidades são inteiramente pessoais e não precisam de sincronização entre dispositivos no escopo atual. Eliminar a dependência da API reduz latência e simplifica o backend.

### Por que epubjs em modo arquivo (archive)?
Epubjs detecta o modo pelo sufixo da URL. Servindo o arquivo como `/{id}/book.epub`, a biblioteca baixa o zip uma única vez e extrai todos os recursos internamente, evitando dezenas de requisições HTTP para cada capítulo/imagem.

### Por que Web Audio API para alarmes?
Elimina a necessidade de arquivos de áudio externos, funciona sem configuração de servidor e permite gerar padrões programáticos com controle preciso de frequência, volume e timing — incluindo preview interativo.

### Por que não Service Worker para o agendador?
Service Workers para push notifications requerem backend próprio com chaves VAPID e uma infraestrutura de subscrição. Para o escopo self-hosted atual, `setInterval` + Web Notifications API (com a aba aberta) é suficiente e muito mais simples de manter.

---

## 9. Limitações Conhecidas e Trabalho Futuro

| Item | Status |
|---|---|
| Multi-usuário / sessões persistentes | Usuário único; sessões perdidas ao reiniciar o backend |
| Sincronização do Kanban/Markdown na API | Apenas localStorage |
| Agendador funciona só com aba aberta | Service Worker futuro |
| EPUB com scripts interativos | Bloqueados pelo sandbox |
| Mobile responsivo | Parcial (sidebar colapsável) |
| Testes automatizados | Não implementados |
| Ordenação drag & drop de atalhos | Não implementada |
| Documentação Local no Docker | `docker-compose.yml` não monta pastas do host |
| JSON muito grande na tabela | Paginação sem rolagem virtual; inteiros > 2^53 perdem precisão |
| Wiki sem histórico de versões | Só rascunho local e detecção de conflito; busca em memória (FTS5 se crescer) |
