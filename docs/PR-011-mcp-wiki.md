# PR-011 — MCP da Wiki (Claude criando manuais)

**Branch:** `feature/fix-scheduler`
**Base:** `main`
**Status:** Em desenvolvimento
**Data:** 2026-12-23

---

## Resumo

Novo servidor **MCP** (`mcp/wiki-mcp.mjs`) que permite ao Claude, rodando no **Windows** (Claude Code ou Claude Desktop) ou no WSL, **criar, ler, buscar, editar, mover e excluir** páginas da Wiki de manuais (PR-010).

O Claude escreve em **Markdown**, e o servidor:

- converte para o HTML aceito pela wiki;
- transforma blocos **Mermaid `flowchart`** em fluxos de ações com layout automático;
- envia as **imagens locais** citadas, reduzindo para ≤ 2 MB as maiores.

O backend ganha um **token de integração restrito às rotas `/wiki`**. Instalação e uso estão em [`mcp/README.md`](../mcp/README.md).

---

## Mudanças

| Arquivo | Mudança |
|---|---|
| `mcp/wiki-mcp.mjs` | Servidor MCP stdio (JSON-RPC 2.0) com 9 ferramentas, upload de imagens e redução via PowerShell |
| `mcp/markdown.mjs` | Conversor puro Markdown → HTML da wiki: destaques `[!WARNING]`, tabelas, listas aninhadas, `[[links]]`, Mermaid → fluxo |
| `mcp/README.md` | Instalação no Claude Code/Desktop (Windows e WSL), dialeto Markdown e solução de problemas |
| `backend/routes/auth.py` | `get_wiki_user` (cookie **ou** `Authorization: Bearer`) e `python -m routes.auth --wiki-token` |
| `backend/app.py` | Router `/wiki` usa `get_wiki_user`; os demais continuam só com cookie |
| `backend/.env.example` | `WS_WIKI_TOKEN_SHA256` |
| `frontend/package.json` | `"type": "module"` — o Node importa `src/utils/flow.js` como ESM sem ambiguidade (o build do Vite não muda) |

### Ferramentas

| Ferramenta | Função |
|---|---|
| `wiki_list_pages` | Árvore com ids |
| `wiki_search` | Busca (`/wiki/search`) |
| `wiki_get_page` | Caminho, subpáginas e HTML |
| `wiki_create_page` | Cria a página; a mãe vem por `parent_id` ou por título/caminho (`"Manual › Capítulo"`) |
| `wiki_create_manual` | Cria a árvore inteira em duas passadas (`[[links]]` entre páginas novas funcionam) |
| `wiki_update_page` | `replace`, `append` ou `prepend`; envia `base_updated_at` (409 se mudou na tela) |
| `wiki_move_page` | `PUT /pages/{id}/move` |
| `wiki_upload_image` | Envio avulso |
| `wiki_delete_page` | Exige `confirm: true`; marcada `destructiveHint` |

---

## Decisões de Design

### Por que um token separado, e não login com e-mail/senha?
A configuração do MCP fica em texto puro no Windows (`.claude.json` / `claude_desktop_config.json`). Por isso o MCP usa um token próprio:

- **não é a senha** de login;
- **só abre `/wiki`**: as outras rotas exigem cookie, e um token vazado não lê atalhos, livros nem arquivos da Documentação Local;
- é **revogável** à parte: basta trocar o hash no `.env`;
- **não expira** com as sessões em memória, que somem quando o backend reinicia.

O backend guarda só o SHA‑256 do token. Como o token é aleatório (256 bits), não precisa de PBKDF2. A comparação usa `secrets.compare_digest`.

### Por que Node sem dependências, e não o SDK oficial ou Python?
O Windows do usuário já tem Node, e o protocolo stdio do MCP (initialize, tools/list, tools/call, ping) é pequeno. Com um arquivo sem `npm install`, o Claude no Windows roda o script direto pelo caminho `\\wsl.localhost\…`, sem instalar nada nem duplicar código. O servidor aceita as versões de protocolo 2024-11-05 a 2025-11-25.

### Por que Markdown e Mermaid como entrada?
São formatos que o modelo escreve com fluência e quase sem erro. Mandar HTML cru ou o JSON de posições dos nós seria verboso e frágil. O conversor gera exatamente o dialeto da lista branca de `utils/wikiHtml.js`; o frontend sanitiza de novo ao exibir, então o MCP não amplia a superfície de XSS. Para quem quer controle total, existem `format: "html"` e blocos ` ```flow ` em JSON.

### Por que reaproveitar `flow.js` do frontend?
O layout dos fluxos criados pelo MCP é calculado por `autoLayout`, a mesma função do botão *Organizar* do editor. Assim fluxos criados pelo Claude e pela tela ficam idênticos e evoluem juntos. Por isso o `frontend/package.json` passou a declarar `"type": "module"`.

### Por que redimensionar com PowerShell?
O navegador redimensiona na wiki, mas o MCP não tem navegador, e o projeto evita dependências nativas (sharp, ImageMagick). O PowerShell do Windows (System.Drawing) existe em todo Windows e também é acessível do WSL por interop (`powershell.exe` + `wslpath -w`). O script é passado via `-EncodedCommand`, sem arquivo `.ps1` nem problemas de política de execução. A estratégia é a mesma do navegador: qualidade em degraus e depois resolução, saída JPEG. Imagens ≤ 2 MB em formato web vão intactas.

### Caminhos de imagem
`C:\…` e `file:///C:/…` são aceitos. Rodando no WSL, o MCP traduz para `/mnt/c/…`; no Windows, usa o caminho direto. Um arquivo ausente não aborta a página: a imagem vira `[imagem: alt]` e o problema aparece em "Observações" na resposta da ferramenta.

---

## Limitações Conhecidas

- `wiki_get_page` devolve HTML, não Markdown. Para editar, o Claude reescreve em Markdown ou reenvia com `format: "html"`.
- Mermaid suportado: subconjunto de `flowchart`/`graph`. `subgraph`, `style` e `classDef` são ignorados; outros diagramas ficam como código.
- Redução de imagens depende de PowerShell (Windows/WSL). Em Linux puro, imagens > 2 MB são recusadas com mensagem.
- Um token só, sem escopo de leitura/escrita separado.

---

## Como testar

1. `python -m routes.auth --wiki-token` → hash no `backend/.env`, reiniciar o backend.
2. `curl -H "Authorization: Bearer <token>" localhost:8001/wiki/pages` deve dar 200, e o mesmo em `/categories/` deve dar 401.
3. Registrar no Claude Code do Windows (`mcp/README.md`) → `/mcp` mostra `wiki` conectado.
4. Pedir: "crie um manual de teste na wiki com duas subpáginas, um fluxo de aprovação e o print `C:\…\tela.png`".
5. Abrir `/wiki` e conferir fluxo organizado, imagem ≤ 2 MB, destaques e links entre as páginas.
