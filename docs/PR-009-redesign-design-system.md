# PR-009 — Reformulação Visual (Design System) e Páginas para Kanban/Markdown

**Branch:** `feature/fix-scheduler`
**Base:** `main`
**Status:** Em desenvolvimento
**Data:** 2026-12-02

---

## Resumo

Nova identidade visual para todo o painel, inspirada num layout de ferramenta interna limpa:

- **Tema claro como padrão**: fundo cinza-claro, cartões brancos, **destaque verde-petróleo** (`#1f6f68`) e **menu lateral azul-marinho** (sempre escuro, em qualquer tema).
- **Barra superior** e **menu lateral** redesenhados (seções em maiúsculas, grupo "Atalhos" retrátil, modo recolhido só com ícones).
- **Tokens de tema** (variáveis CSS) e **componentes base** reutilizáveis (`.btn`, `.seg`, `.card`, `.page-head`…), substituindo cores fixas espalhadas pelos componentes.
- **Kanban** (`/kanban`), **Markdown** (`/markdown`) e **JSON** (`/json`) deixam de ser painéis sobrepostos e viram **páginas**.
- **Biblioteca EPUB** com capas de "livro antigo" (couro marrom, detalhes dourados) e títulos legíveis.

---

## Motivação

O visual anterior era um tema escuro com gradientes roxos, e a maioria dos componentes tinha cores fixas pensadas para fundo escuro (`#ffffff10`, `#0d0d20`, `#e2e8f0`…). Por isso o tema `light` já existente ficava quebrado em vários pontos, e cada tela tinha seu próprio estilo de botão e cabeçalho. A reformulação centraliza as decisões visuais em tokens e componentes base, para que todas as telas sigam o mesmo padrão e qualquer tema funcione em qualquer tela.

Kanban e Markdown abriam por cima da página atual; como ferramentas de uso prolongado, faz mais sentido que sejam destinos de navegação com a área inteira da tela.

---

## Mudanças

### Frontend — arquivos modificados

| Arquivo | Mudança |
|---|---|
| `src/store/theme.js` | Paleta nova no tema `light` (padrão); tokens adicionais em todos os temas; migração única para o tema claro (`app-theme-v2`) |
| `src/style.css` | Tokens padrão em `:root`; componentes base; barra superior, menu lateral e layout novos; Kanban e Markdown como página; cores fixas trocadas por tokens |
| `src/components/TopMenu.vue` | Reescrito: logo "W", nome + subtítulo da página atual, **Recarregar**, tema, configurações (→ Gerenciar), usuário, sair |
| `src/components/SideMenu.vue` | Reescrito: Documentação, Kanban, Atalhos (retrátil, com categorias e Gerenciar), JSON, Livros EPUB, Agendador, Markdown; atalhos de teclado navegam para as páginas |
| `src/components/KanbanBoard.vue` | Vira página: cabeçalho com nome do quadro (renomeável), resumo e **Nova coluna**; modal do cartão via `Teleport` |
| `src/components/MarkdownEditor.vue` | Vira página: Split/Edit/Preview segmentado, **Novo / Copiar / Baixar .md**, editor em cartão; Mermaid segue o tema claro/escuro |
| `src/components/DocMarkdownPanel.vue` | Split/Edit/Preview segmentado e barra de formatação com botões contornados |
| `src/views/Documentation.vue` | Página ocupa a largura toda; botões no padrão novo |
| `src/views/Ebooks.vue` | Capas de couro com título na capa; progresso em faixa na base; cores por tokens; remoção da regra `prefers-color-scheme` |
| `src/components/ThemeSelector.vue`, `TaskScheduler.vue`, `TaskAlarm.vue`, `EpubFlipReader.vue` | Cores fixas trocadas por tokens |
| `src/router/index.js` | Rotas `/kanban` e `/markdown` (carregadas sob demanda) |

---

## Design System

### Tokens (`store/theme.js` → variáveis CSS em `document.documentElement`)

| Token | Uso | `light` |
|---|---|---|
| `--bg` | Fundo da página | `#eef1f0` |
| `--bg2` | Superfícies (cartões, painéis, campos) | `#ffffff` |
| `--bg3` | Cabeçalhos, áreas sutis | `#f5f7f6` |
| `--accent` / `--accent2` | Ação principal / hover | `#1f6f68` / `#2b8a7e` |
| `--accent-soft` / `--accent-border` | Fundo e borda de itens selecionados | `#1f6f6814` / `#1f6f6855` |
| `--text` / `--text2` | Texto principal / secundário | `#1f2a33` / `#5f6b73` |
| `--border` / `--border-strong` | Bordas | `#dde3e1` / `#c9d1ce` |
| `--hover` | Realce sutil em hover | `#0000000a` |
| `--side-bg`, `--side-text`, `--side-text2`, `--side-hover`, `--side-active` | Menu lateral (sempre escuro) | `#1f2d3d`… |
| `--top-bg` | Barra superior | `#f8faf9` |

Os temas `dark` e `code` definem os mesmos tokens. **Regra:** CSS de componente usa tokens, nunca hexadecimais fixos para fundo, texto ou borda.

### Componentes base (`style.css`)

| Classe | Uso |
|---|---|
| `.btn`, `.btn-primary`, `.btn-ghost`, `.btn-icon`, `.btn-compact` | Botões (contornado, primário verde, sem borda, só ícone, pequeno) |
| `.seg` | Botões de alternância (Objeto/Tabela, Split/Edit/Preview) |
| `.card` | Superfície branca com borda e sombra leve |
| `.page`, `.page-head`, `.page-title`, `.page-sub`, `.page-actions` | Cabeçalho de página: título à esquerda, ações à direita |
| `.field-label`, `.input` | Rótulo e campo de formulário |

### Layout
- **Barra superior**: logo, nome do app e subtítulo da página atual (mapa de rotas em `TopMenu.vue`).
- **Menu lateral**: seções em maiúsculas com ícone; "Atalhos" abre/fecha a lista de categorias (estado em `ws_side_shortcuts`); recolhido, mostra só os ícones, com o nome ao passar o mouse.
- Páginas de altura total (Kanban, Markdown, Documentação) usam `height: calc(100vh - var(--top-h) - 3.75rem)` para descontar a barra superior e o padding do conteúdo.

---

## Kanban e Markdown como páginas

| | Antes | Agora |
|---|---|---|
| Kanban | Overlay `Teleport → body`, `Ctrl+K` abre/fecha | Rota `/kanban`; `Ctrl+K` navega (repetido na página, volta a `/shortcuts`) |
| Markdown | Overlay, `Ctrl+M` abre/fecha | Rota `/markdown`; `Ctrl+M` idem |
| JSON | Overlay (versão inicial) | Rota `/json`; `Ctrl+J` idem |

Continuam como overlay: **Agendador** (`Ctrl+A`), **Alarme**, **leitor EPUB** e os modais (detalhe do cartão, conteúdo JSON).

Os dados não mudaram: Kanban em `kanban-data` / `kanban-board-title`, Markdown em `md-editor-content`. O Markdown agora também grava o conteúdo ao sair da página (o salvamento normal tem debounce de 800 ms).

---

## Biblioteca EPUB

- Capas de couro com textura, moldura dourada dupla, lombada com nervuras e borda das páginas em creme.
- Cor da capa estável por livro (hash do `id`) entre marrom, conhaque, chocolate, caramelo, tabaco, bordô envelhecido e um **verde-petróleo** de tecido que conversa com o destaque do app.
- Título e autor também **na capa**, em serifa dourada clara.
- Progresso de leitura em faixa na base da capa ("12% lido" + barra dourada), sem cobrir o título.
- Ações (Ler, ordenação, upload) usam o verde do design.

---

## Correções incluídas

**Títulos ilegíveis na Biblioteca EPUB.** `Ebooks.vue` tinha um bloco `@media (prefers-color-scheme: dark)` que seguia o modo escuro do **sistema operacional**, não o tema do app: com o macOS/Windows em modo escuro, o cartão ficava escuro (`#1e1e2e`) com o texto escuro do tema claro. O bloco foi removido; a página segue só os tokens do tema do app.

**Kanban em branco em navegador sem dados.** Num perfil sem `kanban-data`, o setup criava o quadro de exemplo e chamava `save()`, que lê `boardTitle` — declarado mais abaixo no `<script setup>` (TDZ). O erro derrubava a renderização da aplicação inteira. `boardTitle` agora é declarado antes da inicialização.

---

## Decisões de Design

**Tema claro vira o padrão uma única vez.** `initTheme()` grava `app-theme-v2` na primeira execução e define `light`; depois disso respeita a escolha salva em `app-theme`. Assim todos veem o design novo, mas quem voltar para `dark`/`code` não é forçado de novo.

**Menu lateral sempre escuro.** Faz parte da identidade do layout de referência e dá contraste com o conteúdo claro; tem tokens próprios (`--side-*`) para não depender de `--bg`.

**Tokens em vez de tema por componente.** Trocar as cores fixas por variáveis fez os três temas funcionarem em todas as telas sem regras específicas por tema.

**Rotas carregadas sob demanda.** `/json`, `/kanban` e `/markdown` usam `() => import(...)`; o código só é baixado ao abrir a página.

---

## Limitações Conhecidas

| Item | Observação |
|---|---|
| Mermaid e troca de tema | O tema do Mermaid é definido no primeiro carregamento da página Markdown; trocar de tema exige recarregar |
| Seletor de projeto global | O layout de referência tem seletor de projeto na barra superior; aqui projetos existem só em `/docs` |
| Árvore da documentação no menu | A referência mostra os arquivos `.md` do projeto no menu lateral; aqui a árvore fica dentro de `/docs` |
| Agendador | Continua como painel sobreposto, só recolorido |

---

## Como Testar

1. Abra o app: tema claro, menu lateral azul-marinho, botões verdes.
2. Recolha o menu (botão ☰): só ícones, com nome ao passar o mouse.
3. `Ctrl+K` → `/kanban`; arraste um cartão; clique num cartão (modal); `Esc` fecha.
4. `Ctrl+M` → `/markdown`; alterne Split/Edit/Preview; confira um diagrama Mermaid.
5. `/ebooks`: capas marrons com título; livro em leitura mostra a faixa de progresso.
6. Coloque o sistema operacional em modo escuro: títulos da biblioteca continuam legíveis.
7. Troque para os temas `dark` e `code` no seletor: telas sem trechos ilegíveis.
