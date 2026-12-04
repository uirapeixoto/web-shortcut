# PR-010 — Wiki de Manuais (HTML, imagens e fluxos de ações)

**Branch:** `feature/fix-scheduler`
**Base:** `main`
**Status:** Em desenvolvimento
**Data:** 2026-12-04

---

## Resumo

Nova página **Wiki** (`/wiki`, `/wiki/:id`) para escrever **manuais em HTML**: páginas hierárquicas (manual → capítulos → seções) editadas num editor visual, com **imagens enviadas, coladas (Ctrl+V) ou arrastadas** no ponto do texto e **fluxos de ações** (estilo fluxograma / mapa mental) ligando os passos. Imagens maiores que **2 MB são redimensionadas no navegador** antes do envio. Um manual inteiro pode ser **exportado como um único arquivo HTML autocontido** ou impresso/salvo em PDF.

---

## Motivação

A Documentação Local (PR-007) edita Markdown em disco — ótima para docs de código, ruim para manuais de procedimento, que vivem de **prints de tela** e de **sequências de passos com decisões**. Escrever isso em Markdown exige salvar arquivos de imagem à mão e desenhar fluxos em Mermaid. A wiki resolve o caso "documentar como se faz X" para quem não quer escrever código: cola o print, escreve, desenha o fluxo, exporta e envia.

---

## Ajustes e melhorias sobre a ideia original

| Ideia original | Como ficou |
|---|---|
| Manuais em HTML | Páginas **hierárquicas** com árvore lateral (arrastar e soltar para reorganizar), trilha de navegação, "Nesta seção", anterior/próxima e sumário automático pelos títulos |
| Incluir imagens por upload ou colando | Também **arrastar e soltar**, e imagens `data:` que vêm dentro de HTML colado (Word, sites) viram uploads normais. Placeholder imediato enquanto envia; largura (25–100%), alinhamento (centro / texto ao lado) e texto alternativo |
| Redimensionar para não passar de 2 MB | Feito **no navegador** (WebP com transparência, ou JPEG), reduzindo qualidade e depois resolução até caber; o limite é **revalidado no servidor** (413) junto com os *magic bytes* do arquivo |
| Fluxo de ações tipo mapa mental | Editor visual com tipos **Início / Ação / Decisão / Fim / Nota**, conexões com rótulo ("Sim", "Não") e tracejadas, **auto-organizar** (→ ou ↓), atalhos de mapa mental (**Tab** = filho, **Shift+Enter** = irmão) e **nós que abrem outra página** da wiki |
| — | **Exportação HTML autocontida** (imagens em base64, fluxos em SVG, sumário com âncoras) e **Imprimir/PDF** |
| — | **Busca** em títulos, texto e rótulos dos fluxos, sem diferenciar acentos |
| — | **Rascunho local automático**, aviso de saída com alterações e **detecção de conflito** quando a página foi salva em outra aba |
| — | Destaques (Informação, Dica, Atenção, Perigo), tabelas editáveis, código, tecla (`kbd`), realce e links internos entre páginas |

---

## Mudanças

### Backend

| Arquivo | Mudança |
|---|---|
| `database.py` | Modelos `WikiPage` (`parent_id`, `position`, `icon`, `content` HTML) e `WikiImage`; cria `upload/wiki/` |
| `routes/wiki.py` | Novo router `/wiki` (páginas, mover, busca, imagens) |
| `app.py` | Registra o router com `Depends(get_current_user)` |

**Endpoints**

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/wiki/pages` | Lista resumida (sem conteúdo) para a árvore |
| `POST` | `/wiki/pages` | Cria página `{title, parent_id?}` (vai para o fim dos irmãos) |
| `GET` | `/wiki/pages/{id}` | Página completa |
| `PUT` | `/wiki/pages/{id}` | Salva `{title, content, icon, base_updated_at, force}` — **409** se `base_updated_at` não bate (editada em outra aba) |
| `PUT` | `/wiki/pages/{id}/move` | `{parent_id, index}` — reordena irmãos; **400** se o destino é a própria página ou uma descendente |
| `DELETE` | `/wiki/pages/{id}` | Remove a página, as subpáginas e as imagens que não são usadas por outras páginas |
| `GET` | `/wiki/search?q=` | Busca sem acento em título, texto e rótulos dos fluxos; devolve trecho |
| `POST` | `/wiki/images` | Upload multipart (`file`, `page_id`) — máx. 2 MB, PNG/JPEG/GIF/WebP por assinatura |
| `GET` | `/wiki/images/{uuid}.{ext}` | Serve a imagem com `Cache-Control: private, max-age=31536000, immutable` |

### Frontend — novos arquivos

| Arquivo | Papel |
|---|---|
| `views/Wiki.vue` | Página: árvore, busca, início (manuais + recentes), leitura, edição, exportação, rascunho, avisos, *lightbox* |
| `components/WikiEditor.vue` | Editor `contenteditable`: barra de formatação, atalhos Markdown, colar/arrastar imagens, tabelas, destaques, links, fluxos |
| `components/WikiFlowEditor.vue` | Editor visual do fluxo (SVG): arrastar, conectar, zoom/pan, auto-organizar, painel de propriedades |
| `components/WikiTreeNode.vue` | Nó recursivo da árvore com arrastar e soltar (antes / dentro / depois) |
| `utils/flow.js` | Funções puras do fluxo: normalização, tamanhos, formas, arestas (bezier + seta), layout em camadas, SVG estático |
| `utils/image.js` | `prepareImage()` (≤ 2 MB) e `uploadWikiImage()` |
| `utils/wikiHtml.js` | Sanitização por lista branca, hidratação dos fluxos, serialização do editor, sumário, exportação |
| `styles/wiki-content.css` | Estilo do conteúdo — usado na leitura, no editor e embutido (`?raw`) no HTML exportado |

### Frontend — alterados

- `router/index.js`: rota `/wiki/:id(\d+)?` (carregada sob demanda)
- `components/SideMenu.vue`: item **Wiki** (ativo em qualquer `/wiki/*`)

---

## Uso

- **Criar:** "+ Manual" (nível principal) ou "+" ao lado de uma página / "+ Subpágina" (filha). A página nova já abre em edição com o título selecionado.
- **Editar:** botão *Editar* ou tecla **E**. **Ctrl+S** salva e continua editando; *Concluir* salva e volta à leitura.
- **Atalhos de digitação:** `# `, `## `, `### ` títulos · `- ` / `* ` lista · `1. ` numerada · `> ` citação · ` ``` ` código. **Tab** em lista recua; em tabela vai para a próxima célula (cria linha no fim); em código insere espaços. **Ctrl+K** cria link (os atalhos globais Ctrl+K/M/J/A não disparam dentro do editor).
- **Imagens:** botão, **Ctrl+V** de um print ou arrastar o arquivo para o ponto desejado. Clique na imagem para largura/alinhamento/alt.
- **Fluxo:** botão *Fluxo*. No editor: duplo clique no fundo cria ação; passe o mouse num nó e arraste a bolinha até outro nó (ou para o vazio, criando um nó já ligado); **Tab** filho, **Shift+Enter** irmão, **F2** editar texto, **Delete** remove, **Ctrl+Enter** aplica. Clique no fluxo dentro da página para editá-lo de novo.
- **Exportar:** *Exportar ▾* → HTML desta página, HTML com subpáginas (manual completo) ou Imprimir/PDF.

---

## Decisões de Design

### Por que um editor visual próprio e não Markdown ou uma biblioteca (TipTap, Quill)?
O pedido é "manuais em HTML" com imagens no ponto do texto — um editor WYSIWYG é o natural para quem documenta procedimentos. `contenteditable` + `execCommand` cobre o necessário sem dependências novas (o projeto evita pacotes pesados; ver `manualChunks`). Onde o `execCommand` do Chrome gera HTML inválido, a operação é feita à mão: **listas** (`insertUnorderedList` num `<p>` produz `<p><ul>…</ul></p>`), **tabelas**, **destaques** e **fluxos**. A página é carregada sob demanda (~29 KB gzip).

### Por que redimensionar no navegador?
O backend não tem Pillow e não precisa: o navegador já decodifica qualquer formato que consegue exibir (inclusive HEIC/AVIF/BMP, que viram WebP/JPEG), economiza upload e o usuário vê o resultado ("22,8 MB → 1,8 MB"). Imagens já pequenas em formato web vão **intactas** (sem perda e sem quebrar GIF animado). O servidor só confere tamanho e assinatura.

### Por que o fluxo é JSON e não SVG salvo?
O fluxo vive em `<figure class="wiki-flow" data-flow="{json}">` e o SVG é **regerado** a cada exibição por `renderFlowSvg()`. Assim: (1) nunca se confia em SVG vindo do banco ou de HTML colado (vetor clássico de XSS); (2) melhorias de desenho valem para fluxos antigos; (3) o fluxo continua editável; (4) os rótulos ficam pesquisáveis pela busca do backend. O editor e a leitura usam a mesma geometria de `utils/flow.js`.

### Por que sanitizar no cliente?
O HTML passa pela lista branca de `sanitizeWikiHtml()` ao **colar**, ao **salvar** e ao **exibir** — esta última garante a segurança mesmo que algo inválido chegue ao banco. `DOMParser` não executa scripts nem carrega recursos durante a análise. Só são aceitos `href` `http(s)`/`mailto`/`tel`/relativos, `src` de imagens da própria wiki, `http(s)` ou `data:image/*`, classes conhecidas e `style` apenas para a largura de imagens. HTML do Google Docs/Word é normalizado (negrito/itálico via estilo viram `<strong>`/`<em>`; o `<b style="font-weight:normal">` que embrulha tudo é removido).

### Por que URL da imagem com UUID e não id?
O SQLite reaproveita ids depois de exclusões; com cache `immutable`, `/images/5` poderia mostrar a imagem antiga do cache. O nome UUID do arquivo nunca se repete.

### Limpeza de imagens órfãs
Ao salvar uma página, imagens dela que **nenhuma** página referencia e têm mais de 24 h são apagadas (o prazo permite desfazer/restaurar rascunho). Ao excluir páginas, as imagens só são apagadas se nenhuma página restante as usa (HTML copiado entre páginas continua funcionando).

### Rascunho e conflito
O editor grava um rascunho em `localStorage` (`ws_wiki_draft_{id}`) 1 s após cada alteração; ao reabrir a edição, um aviso oferece restaurar. O `PUT` leva o `updated_at` que o editor abriu; se a página mudou nesse meio tempo (outra aba), o servidor responde 409 e o usuário decide se sobrescreve.

### Por que o fluxo tem "links para páginas"?
Manuais costumam ter um fluxo geral e páginas detalhando cada passo. O nó com página vinculada mostra "↗" e navega ao ser clicado; na exportação, vira texto (ou âncora, se a página estiver no arquivo).

---

## Limitações Conhecidas

- `document.execCommand` é obsoleto, embora suportado por todos os navegadores atuais; o desfazer (Ctrl+Z) não cobre as operações feitas à mão (listas, tabelas, destaques, fluxos).
- Sem histórico de versões das páginas (só o rascunho local e a detecção de conflito).
- Imagens externas (`http(s)`) coladas continuam apontando para o site de origem; não são copiadas para o servidor.
- Busca carrega todas as páginas em memória (adequado para uso pessoal; para milhares de páginas, usar SQLite FTS5).
- O fluxo não tem roteamento de arestas que desvie de nós; em fluxos densos use *Organizar* ou mova os nós.
- Sem realce de sintaxe nos blocos de código (a Documentação Local tem; poderia reaproveitar o `highlight.js` sob demanda).
- Ao imprimir, o navegador precisa permitir pop-ups.

---

## Como testar

1. `/wiki` → **+ Novo manual** → dar título → Enter.
2. Digitar `## Visão geral` + Enter, `- item` + Enter (lista), colar um print com **Ctrl+V** — o aviso mostra o redimensionamento quando > 2 MB.
3. Clicar na imagem → 50% / centralizar.
4. *Destaque* → Atenção; *Tabela* → navegar com Tab.
5. *Fluxo* → selecionar um nó → **Tab** (filho) / **Shift+Enter** (irmão) → ⇢ Organizar → rotular uma conexão → *Aplicar*.
6. *Concluir* → conferir sumário, *lightbox* na imagem, fluxo renderizado.
7. **+ Subpágina**; voltar ao manual, editar o fluxo e vincular um nó à subpágina; clicar no nó na leitura.
8. Buscar por um rótulo do fluxo, sem acento.
9. *Exportar ▾* → HTML com subpáginas → abrir o arquivo offline.
10. Editar, digitar e recarregar a página sem salvar → reabrir a edição → *Restaurar*.
