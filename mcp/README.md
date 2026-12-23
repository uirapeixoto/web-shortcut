# MCP da Wiki — Claude criando manuais

Servidor [MCP](https://modelcontextprotocol.io) que deixa o **Claude** (Claude Code ou Claude Desktop, no Windows ou no WSL) criar e editar manuais na Wiki do Web Shortcut Manager.

O Claude escreve em **Markdown**; o servidor converte para o HTML da wiki, transforma blocos **Mermaid `flowchart`** em **fluxos de ações** (já organizados) e **envia as imagens locais** citadas — reduzindo para até **2 MB** as maiores, via PowerShell.

- Um único arquivo, **sem dependências**: só Node ≥ 18 (`wiki-mcp.mjs` + `markdown.mjs`).
- Autentica com um **token só da wiki**, que não abre as outras rotas da API e não é a sua senha.

## Instalação

### 1. Gerar o token (uma vez)

No WSL:

```bash
cd ~/projetos/web-shortcut/backend
source .venv/bin/activate
python -m routes.auth --wiki-token
```

A saída tem duas linhas importantes:

- `WS_WIKI_TOKEN_SHA256=…` → acrescente ao `backend/.env` e **reinicie o backend**. O servidor guarda só o hash.
- `WIKI_TOKEN=…` → use na configuração do MCP (passo 2). Esse valor não é mostrado de novo; se perder, gere outro.

### 2. Registrar o servidor no Claude (Windows)

**Claude Code** (PowerShell do Windows), tudo em uma linha:

```powershell
claude.cmd --% mcp add wiki --scope user -e WIKI_URL=http://localhost:8001 -e WIKI_TOKEN=<token do passo 1> -e WIKI_APP_URL=http://localhost:5173 -- node \\wsl.localhost\Ubuntu\home\uirapeixoto\projetos\web-shortcut\mcp\wiki-mcp.mjs
```

> Use `claude.cmd --%`, e não `claude`. O `claude` do PowerShell é um script `.ps1`, e o PowerShell **remove o `--`** antes de repassar os argumentos. Sem ele, o `-e` engole o `node` e o caminho, e aparece o erro `missing required argument 'commandOrUrl'`. O `--%` faz o PowerShell repassar o resto da linha sem alterações. No `cmd.exe`, basta `claude mcp add …` normalmente.

Confira com `claude mcp list` (deve aparecer `wiki: ... ✓ Connected`) ou, dentro do Claude Code, com `/mcp`.

**Claude Desktop**: edite `%APPDATA%\Claude\claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "wiki": {
      "command": "node",
      "args": ["\\\\wsl.localhost\\Ubuntu\\home\\uirapeixoto\\projetos\\web-shortcut\\mcp\\wiki-mcp.mjs"],
      "env": {
        "WIKI_URL": "http://localhost:8001",
        "WIKI_TOKEN": "<token do passo 1>",
        "WIKI_APP_URL": "http://localhost:5173"
      }
    }
  }
}
```

**Claude Code dentro do WSL**: o mesmo comando do Claude Code, mas com `node /home/uirapeixoto/projetos/web-shortcut/mcp/wiki-mcp.mjs`.

### Variáveis

| Variável | Padrão | Uso |
|---|---|---|
| `WIKI_URL` | `http://localhost:8001` | Base da API. Backend de desenvolvimento: `http://localhost:8001`. Docker/Nginx: `http://<host>:3000/api` |
| `WIKI_TOKEN` | — (obrigatório) | Token gerado no passo 1 |
| `WIKI_APP_URL` | — | Opcional. Faz as respostas trazerem links clicáveis para as páginas (`http://localhost:5173`, ou `http://<host>:3000` no Docker) |

> O Windows alcança o backend do WSL por `localhost` graças ao encaminhamento de portas do WSL 2.
> No Docker, o token precisa estar no `backend/.env` montado no container. Esse arquivo já é montado pelo `docker-compose.yml`.

## Ferramentas

| Ferramenta | O que faz |
|---|---|
| `wiki_list_pages` | Árvore de páginas com ids |
| `wiki_search` | Busca em títulos, texto e rótulos de fluxos (sem diferenciar acentos) |
| `wiki_get_page` | Lê uma página: caminho, subpáginas e HTML |
| `wiki_create_page` | Cria uma página (manual ou subpágina, por `parent_id` ou pelo título da mãe) |
| `wiki_create_manual` | Cria um manual inteiro: página principal e subpáginas aninhadas, numa chamada só |
| `wiki_update_page` | Troca título/ícone/conteúdo; `mode`: `replace`, `append` ou `prepend` |
| `wiki_move_page` | Move ou reordena na árvore |
| `wiki_upload_image` | Envia uma imagem avulsa e devolve o Markdown para usá-la |
| `wiki_delete_page` | Exclui a página e as subpáginas (exige `confirm: true`) |

## Markdown aceito

````markdown
# Título            ## Seção            ### Subseção
**negrito**, _itálico_, ~~tachado~~, ==realce==, `código`, <kbd>Ctrl</kbd>+<kbd>S</kbd>

1. Passo um
2. Passo dois
   - detalhe
- [ ] tarefa pendente
- [x] tarefa feita

> [!WARNING] Atenção ao prazo        ← também NOTE/INFO, TIP/DICA, DANGER/PERIGO
> Lançamentos após o dia 25 entram no mês seguinte.

| Campo | Obrigatório |
|---|:-:|
| CPF | Sim |

![Tela de clientes](C:\Prints\clientes.png "60% centro")    ← caminho local, enviado e reduzido a ≤ 2 MB

Links internos: [[Contas a Pagar]], [[Contas a Pagar|veja aqui]], [texto](wiki:12)

```mermaid title="Fluxo de aprovação"
flowchart LR
  A([Início]) --> B[Lançar conta]
  B --> C{Aprovada?}
  C -->|Sim| D[Pagar]
  C -- Não --> E[Devolver ao solicitante]
  D & E --> F([Fim])
  B -.-> N>Anexar nota fiscal]
  click B "Contas a Pagar"
```
````

Fluxos (blocos `mermaid`/`flow`/`fluxo`):

- **Formas**:
  - `([…])` ou `((…))`: terminal. Vira **Início** sem setas chegando e **Fim** sem setas saindo; o rótulo "Fim" também vale.
  - `[…]`: ação.
  - `{…}`: decisão.
  - `>…]`: nota.
- **Setas**: `-->`, `-->|rótulo|`, `-- rótulo -->`, `-.->` (tracejada) e `A & B --> C`.
- **Outros recursos**:
  - `click X "Título"` faz o nó abrir outra página.
  - `%% legenda: …` ou `title="…"` define a legenda.
  - A posição dos nós é calculada com o mesmo algoritmo do botão *Organizar* do editor.
- Um bloco ` ```flow ` com JSON (`{nodes, edges}`) dá controle total sobre cores e `pageId`.
- Diagramas Mermaid que não são flowchart ficam como bloco de código.

## Exemplos de pedidos ao Claude

- "Crie na wiki um manual de **Fechamento mensal** com subpáginas Conciliação, Provisões e Relatórios, cada uma com passo a passo e um fluxo de aprovação."
- "Use os prints em `C:\Users\Uira\Pictures\erp\` para documentar o cadastro de clientes na wiki."
- "Leia a página *Contas a Pagar* da wiki e acrescente uma seção de perguntas frequentes."

## Testando sem o Claude

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"t","version":"0"}}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"wiki_list_pages","arguments":{}}}' \
  | WIKI_TOKEN=<token> node mcp/wiki-mcp.mjs
```

O conversor é puro e pode ser testado isoladamente: `import { markdownToWikiHtml } from './mcp/markdown.mjs'`.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| `401 … confira WIKI_TOKEN` | Token errado, hash ausente no `backend/.env` ou backend não reiniciado depois de editar o `.env` |
| `Não consegui falar com a wiki em …` | Backend parado ou `WIKI_URL` errado. No Docker, use `/api` no fim |
| `409 A página foi alterada…` | A página foi salva na tela enquanto o Claude editava. Peça para ele ler de novo e repetir |
| Imagem "não consegui reduzir automaticamente" | Imagem acima de 2 MB ou em formato que o System.Drawing não lê (HEIC, WebP grande). Converta para PNG/JPEG |
