# PR-008 — Visualizador JSON (Objeto e Tabelas)

**Branch:** `feature/fix-scheduler`
**Base:** `main`
**Status:** Em desenvolvimento
**Data:** 2026-12-02

---

## Resumo

Nova página **JSON** (`/json`, atalho `Ctrl+J`): o usuário cola um JSON (ou carrega/arrasta um arquivo) e o vê de duas formas:

- **Objeto** — árvore navegável, com busca em chaves e valores.
- **Tabela** — cada coleção do documento vira uma tabela com **ordenação e filtro por coluna**. Coleções aninhadas viram **tabelas dependentes**, com navegação pai ↔ filho.

Conteúdo grande demais para a célula é aberto num **modal com duplo clique**. Tudo roda no navegador: não há endpoint de backend.

---

## Motivação

Inspecionar respostas de API, logs e payloads em JSON é uma tarefa diária. Ferramentas online exigem colar dados (possivelmente sensíveis) em sites de terceiros, e a maioria mostra só a árvore. Ver coleções como tabelas filtráveis — e seguir de um registro para seus filhos — resolve a maior parte das perguntas do tipo "quais itens têm X?" sem escrever código.

---

## Mudanças

### Frontend — novos arquivos

| Arquivo | Descrição |
|---|---|
| `src/views/JsonTools.vue` | Página completa: entrada, visão Objeto, visão Tabela, modal de conteúdo |
| `src/components/JsonTreeNode.vue` | Nó recursivo da árvore (expansão, paginação de filhos, ações por nó) |
| `src/utils/json.js` | Funções puras (sem Vue): parse tolerante, descoberta de tabelas, linhas/colunas, filtros, ordenação, CSV |

### Frontend — arquivos modificados

| Arquivo | Mudança |
|---|---|
| `src/router/index.js` | Rota `/json` (carregada sob demanda — chunk próprio) |
| `src/components/SideMenu.vue` | Item "JSON" + atalho `Ctrl+J` |
| `src/components/TopMenu.vue` | Subtítulo "Visualizador JSON" |

---

## Funcionalidades

### Entrada
- Colar no campo, colar com `Ctrl+V` em qualquer ponto da página (sem foco em campo), **Carregar arquivo** ou arrastar e soltar um `.json`/`.ndjson`/`.jsonl` (até 50 MB).
- Ao colar substituindo todo o conteúdo, a visão é escolhida automaticamente: array de objetos → **Tabela**; resto → **Objeto**.
- Ações: **Formatar**, **Minificar**, **Ordenar chaves** (A→Z, recursivo), **Copiar**, **Limpar**.
- O último JSON (até 1,5 MB) e a visão escolhida ficam em `localStorage` (`ws_json_viewer`).

### Parse tolerante
Ordem de tentativa: `JSON.parse` estrito → NDJSON (um valor por linha) → **parser tolerante próprio**. O tolerante aceita e **lista o que corrigiu**:

| Caso | Exemplo |
|---|---|
| Vírgula sobrando | `[1, 2,]`, `{"a": 1,}` |
| Vírgula faltando entre itens | `[{"a":1} {"a":2}]` |
| Comentários | `// ...` e `/* ... */` |
| Aspas simples / chaves sem aspas | `{ nome: 'Ana' }` |
| Literais Python / JS | `None`, `True`, `False`, `NaN`, `Infinity`, `undefined` |
| Números fora do padrão | `+1`, `.5`, `0x1F` |
| Quebra de linha dentro de string | — |
| Vários valores na raiz | `{...}, {...}` → array |

A página mostra "JSON corrigido automaticamente: …" e o botão **Aplicar correção** (substitui o texto pelo JSON estrito equivalente). Erros reais vêm do parser tolerante com **mensagem em português, linha, coluna e trecho com `^`** — o `JSON.parse` do Chrome nem sempre informa a posição.

Inteiros com 16+ dígitos geram aviso (perdem precisão no `Number` do JavaScript — comum em IDs de 64 bits).

### Visão Objeto
- Expandir/recolher por nó, **Expandir tudo** (limite de 5.000 nós) e **Recolher**.
- Filhos paginados de 200 em 200 ("mostrar mais").
- Busca em chaves e valores (sem diferenciar maiúsculas/acentos), com contador, `Enter`/`Shift+Enter` para navegar e `Ctrl+F` para focar. A navegação abre os ancestrais do resultado e exibe filhos fora da página atual.
- Clique na chave copia o caminho (`$.users[0]["nome completo"]`). Por nó: **copiar**, **tabela** (abre o nó como tabela) e **ver** (modal).

### Visão Tabela
- **Tabelas encontradas** como botões no topo, na ordem da hierarquia; dependentes marcadas com `↳`.
- Cabeçalho: nome da tabela, "N de M registros · K colunas", busca em todas as colunas, **Exportar JSON** e **Exportar CSV** (das linhas filtradas/ordenadas e colunas visíveis).
- **Colunas visíveis**: painel recolhível para ocultar/mostrar colunas; opção **achatar objetos** (objetos aninhados viram colunas `a.b.c`).
- Por coluna: clique no título alterna ordem crescente → decrescente → nenhuma; botões `↑`/`↓`; campo **Filtrar** com mini-linguagem:

  | Expressão | Significado |
  |---|---|
  | `texto` | contém (sem diferenciar maiúsculas/acentos) |
  | `!texto` | não contém |
  | `=valor` / `!=valor` | igual / diferente |
  | `=` / `!=` | vazio / preenchido |
  | `>10` `>=10` `<10` `<=10` | comparação numérica (ou textual/data ISO) |
  | `/regex/` | expressão regular |

- Ordenação tipada (números como números, `null` sempre no fim, collator `pt-BR` numérico).
- Paginação: 25/50/100/500 linhas por página.
- **Duplo clique** em qualquer célula abre o conteúdo completo num modal (JSON formatado, botão copiar). Se a célula contém um JSON dentro de uma string, o modal oferece **Formatar JSON embutido**; se contém uma coleção, oferece **Abrir como tabela**.

### Tabelas dependentes (coleções aninhadas)
A descoberta (`findTableSources`) percorre o documento e gera caminhos com curinga:

```
$.entities                    4 linhas
  ↳ $.entities[*].changes     3 linhas   ← changes de TODOS os registros, numa tabela só
$.meta                        1 linha    ← objeto isolado = tabela de 1 registro
```

- Coleção = array não vazio **ou** objeto cujos valores são todos objetos (dicionário de registros).
- Objeto isolado fora de coleções (`"meta": {...}`) vira tabela de 1 registro. Objeto 1:1 dentro de registros (`users[*].endereco`) vira colunas `endereco.uf`.
- Quando a raiz é só um "envelope" (`{ entities: [...], meta: {...} }`), ela não aparece como tabela.
- Navegação **pai → filho**: `↳` no cabeçalho da coluna abre a dependente de todos os registros; `↳` na célula abre só a coleção daquele registro (`$.entities[3].changes`).
- Navegação **filho → pai**: a coluna-chave mostra `↑0 › 1` (registro de origem); o clique volta à tabela pai **já filtrada** nele. Há também **↑ Tabela pai** e o caminho clicável (`$ › entities › [*] › changes`).
- Filtros, ordenação e colunas ocultas são **guardados por tabela** ao navegar entre pai e dependentes.

---

## Decisões de Design

**Página, não painel sobreposto.** Começou como overlay (padrão de Kanban/Markdown na época) e virou rota na reformulação visual (PR-009): tabelas largas precisam da área inteira, e um link/rota permite voltar ao estado com o histórico do navegador.

**Utilitários puros em `utils/json.js`.** Parse, descoberta de tabelas, filtros e ordenação não dependem de Vue — testáveis com `node` direto e reaproveitáveis.

**Dados "raw" (`markRaw`/`shallowRef`).** O documento parseado não passa pela reatividade profunda do Vue; para JSONs de vários MB isso é a diferença entre instantâneo e travado.

**Curinga como `Symbol`.** O segmento `[*]` é `WILD = Symbol('*')`, não a string `'*'`, para não colidir com uma chave real chamada `"*"`.

**Chave da linha composta.** Em tabelas com curinga a chave é a junção das chaves de cada nível (`0 › 1`); a chave do pai é o prefixo. Isso torna "voltar ao pai filtrado" um filtro `=0` comum na coluna-chave, sem estrutura extra.

**Parser tolerante próprio em vez de JSON5.** Cobre os casos reais (vírgulas, comentários, Python, JS) com ~200 linhas, informa exatamente o que foi corrigido e devolve posição de erro precisa — sem nova dependência.

**CSV com `;` e BOM.** Abre direto no Excel pt-BR com acentuação correta.

**Coluna `#` começa em 0.** Mantém coerência com os caminhos exibidos e copiados (`$.entities[0]`).

---

## Limitações Conhecidas

| Item | Observação |
|---|---|
| Inteiros > 2^53 | Arredondados pelo `JSON.parse`; a página só avisa |
| Tabelas muito grandes | Paginação, sem rolagem virtual; ordenar/filtrar 100k+ linhas pode demorar |
| Descoberta por amostragem | Coleções aninhadas são detectadas nos primeiros 1.000 registros; contagens marcadas com `+` são estimativas |
| Persistência | Só o último JSON, até 1,5 MB, em `localStorage` |
| Sem consultas | Não há JSONPath/`jq`; o filtro é por coluna |

---

## Como Testar

1. Abra `/json` (menu **JSON** ou `Ctrl+J`).
2. Cole:
   ```json
   {"entities":[{"id":"A","type":"UPDATE","changes":[{"field":"email"},{"field":"uf"}]},
                {"id":"B","type":"INSERT","changes":[]}],
    "meta":{"requestId":"x-1","httpStatus":"200 - OK"}}
   ```
3. Em **Tabela**, confira os botões `entities 2`, `↳ changes 2`, `meta 1`.
4. Filtre `type` com `=insert`; ordene `id` com `↓`.
5. Clique em `↳` na célula de `changes` da linha `A` → abre `$.entities[0].changes`.
6. Abra `↳ changes`, clique em `↑0` na coluna-chave → volta a `entities` filtrado no registro 0.
7. Dê duplo clique numa célula → modal com o conteúdo completo.
8. Cole `[1, 2,]` → aviso "JSON corrigido automaticamente" e botão **Aplicar correção**.
9. Cole `{"a": [1, 2}` → erro com linha, coluna e `^` no ponto do problema.
