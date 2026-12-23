#!/usr/bin/env node
// Servidor MCP (stdio) da Wiki do Web Shortcut Manager — sem dependências (Node >= 18).
//
// Permite que o Claude (Claude Code / Claude Desktop, no Windows ou no WSL) crie e
// edite manuais na wiki: escreve em Markdown, o servidor converte para o HTML da
// wiki, transforma blocos Mermaid em fluxos de ações e envia imagens locais
// (redimensionando para <= 2 MB quando preciso).
//
// Variáveis de ambiente:
//   WIKI_URL      base da API (padrão http://localhost:8001; atrás do Nginx: http://host:3000/api)
//   WIKI_TOKEN    token gerado por `python -m routes.auth --wiki-token` (obrigatório)
//   WIKI_APP_URL  (opcional) endereço do app, para devolver links clicáveis (ex.: http://localhost:5173)
//
// Protocolo: JSON-RPC 2.0, uma mensagem por linha em stdin/stdout. Logs vão para stderr.

import { createInterface } from 'node:readline'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { markdownToWikiHtml, localImageSources, fold } from './markdown.mjs'

const run = promisify(execFile)
const BASE = (process.env.WIKI_URL || 'http://localhost:8001').replace(/\/+$/, '')
const TOKEN = (process.env.WIKI_TOKEN || '').trim()
const APP_URL = (process.env.WIKI_APP_URL || '').replace(/\/+$/, '')
const MAX_IMAGE_BYTES = 2 * 1024 * 1024
const VERSION = '1.0.0'
const log = (...a) => console.error('[wiki-mcp]', ...a)

// ── API da wiki ──────────────────────────────────────────────────────

async function api(method, url, body) {
  if (!TOKEN) throw new Error('WIKI_TOKEN não configurado. Gere com `cd backend && python -m routes.auth --wiki-token` e veja mcp/README.md.')
  let r
  try {
    r = await fetch(`${BASE}/wiki${url}`, {
      method,
      headers: { Authorization: `Bearer ${TOKEN}`, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    })
  } catch (e) {
    throw new Error(`Não consegui falar com a wiki em ${BASE} (${e.cause?.code || e.message}). O backend está rodando? Confira WIKI_URL.`)
  }
  const data = await r.json().catch(() => ({}))
  if (!r.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail ?? data)
    throw new Error(`${r.status} ${detail}${r.status === 401 ? ' — confira WIKI_TOKEN e WS_WIKI_TOKEN_SHA256 no backend/.env (reinicie o backend após mudar)' : ''}`)
  }
  return data
}

const pageLink = id => APP_URL ? `${APP_URL}/wiki/${id}` : `/wiki/${id}`

function pageIndex(pages) {
  const byId = new Map(pages.map(p => [p.id, p]))
  const kids = new Map()
  for (const p of pages) {
    const k = p.parent_id ?? null
    if (!kids.has(k)) kids.set(k, [])
    kids.get(k).push(p)
  }
  for (const l of kids.values()) l.sort((a, b) => a.position - b.position || a.id - b.id)
  const pathOf = id => { const out = []; for (let p = byId.get(id), g = 0; p && g < 50; p = byId.get(p.parent_id), g++) out.unshift(p.title); return out }
  return { byId, kids, pathOf }
}

/** "12", "wiki:12", "Título" ou "Manual › Capítulo" → id (null se ausente ou ambíguo). */
function makeResolver(pages) {
  const { byId, pathOf } = pageIndex(pages)
  return (ref) => {
    const r = String(ref).trim().replace(/^wiki:/i, '')
    if (/^\d+$/.test(r)) return byId.has(+r) ? +r : null
    const want = fold(r)
    const byPath = pages.filter(p => fold(pathOf(p.id).join(' › ')) === want || fold(pathOf(p.id).join(' > ')) === want)
    if (byPath.length === 1) return byPath[0].id
    const exact = pages.filter(p => fold(p.title) === want)
    if (exact.length === 1) return exact[0].id
    return null
  }
}

// ── Imagens locais ───────────────────────────────────────────────────

const IS_WSL = process.platform === 'linux' && /microsoft/i.test(os.release())

/** Caminho como o Claude no Windows escreveria → caminho que este processo consegue abrir. */
function toLocalPath(src) {
  let p = src.replace(/^file:\/\/\/?/i, '')
  try { p = decodeURIComponent(p) } catch { /* mantém */ }
  const win = p.match(/^([a-zA-Z]):[\\/](.*)$/)
  if (win && process.platform !== 'win32') return `/mnt/${win[1].toLowerCase()}/${win[2].replace(/\\/g, '/')}`
  return path.resolve(p)
}

function sniff(buf) {
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg'
  if (buf.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif'
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp'
  return null
}

async function winPath(p) {
  if (process.platform === 'win32') return p
  return (await run('wslpath', ['-w', p])).stdout.trim()
}

/** Redimensiona para JPEG <= 2 MB com System.Drawing (PowerShell do Windows — existe em todo Windows e no WSL via interop). */
async function shrinkWithPowerShell(inFile, outFile) {
  const ps = process.platform === 'win32' ? 'powershell.exe' : (IS_WSL ? 'powershell.exe' : null)
  if (!ps) throw new Error('sem PowerShell')
  const q = s => `'${s.replace(/'/g, "''")}'`
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile(${q(await winPath(inFile))})
$out = ${q(await winPath(outFile))}
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$scale = [Math]::Min(1.0, 3840 / [Math]::Max($img.Width, $img.Height))
for ($a = 0; $a -lt 10; $a++) {
  $w = [int][Math]::Max(1, $img.Width * $scale); $h = [int][Math]::Max(1, $img.Height * $scale)
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::White)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($img, 0, 0, $w, $h); $g.Dispose()
  foreach ($quality in 90, 82, 74, 66) {
    $p = New-Object System.Drawing.Imaging.EncoderParameters 1
    $p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$quality)
    $bmp.Save($out, $codec, $p)
    if ((Get-Item $out).Length -le ${MAX_IMAGE_BYTES * 0.97 | 0}) { $bmp.Dispose(); $img.Dispose(); Write-Output "$w x $h, qualidade $quality"; exit 0 }
  }
  $bmp.Dispose(); $scale *= 0.8
}
$img.Dispose(); exit 2`
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  const { stdout } = await run(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { timeout: 120_000 })
  return stdout.trim()
}

/** Lê, valida/reduz e envia uma imagem; devolve { url, note }. */
async function uploadImage(src, pageId) {
  let buf, name, file = null
  const data = src.match(/^data:image\/[\w.+-]+;base64,(.+)$/i)
  if (data) {
    buf = Buffer.from(data[1], 'base64')
    name = 'colada'
  } else {
    file = toLocalPath(src)
    if (!existsSync(file)) throw new Error(`arquivo não encontrado: ${src}${file !== src ? ` (procurei em ${file})` : ''}`)
    buf = await fs.readFile(file)
    name = path.basename(file)
  }
  let ext = sniff(buf)
  let note = ''
  if (buf.length > MAX_IMAGE_BYTES || !ext) {
    // grava em arquivo temporário (dados colados) e reduz para JPEG <= 2 MB
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wiki-mcp-'))
    try {
      const inFile = file || path.join(tmpDir, 'in')
      if (!file) await fs.writeFile(inFile, buf)
      const outFile = path.join(tmpDir, 'out.jpg')
      let info
      try { info = await shrinkWithPowerShell(inFile, outFile) } catch (e) {
        throw new Error(`"${name}" tem ${(buf.length / 1048576).toFixed(1)} MB${ext ? '' : ' (formato não suportado)'} e não consegui reduzir automaticamente (${e.message.split('\n')[0]}). ` +
          'Reduza para até 2 MB em PNG/JPEG/GIF/WebP.')
      }
      const before = buf.length
      buf = await fs.readFile(outFile)
      ext = 'jpg'
      name = name.replace(/\.[^.]+$/, '') + '.jpg'
      note = `redimensionada ${(before / 1048576).toFixed(1)} MB → ${(buf.length / 1048576).toFixed(1)} MB (${info})`
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  }
  const fd = new FormData()
  fd.append('file', new Blob([buf], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` }), name.replace(/\.[^.]+$/, '') + '.' + ext)
  if (pageId) fd.append('page_id', String(pageId))
  const res = await api('POST', '/images', fd)
  return { url: res.url, note }
}

/** Markdown (ou HTML) → HTML da wiki, enviando as imagens locais antes. */
async function renderContent(content, format, pageId, pages) {
  if (!content) return { html: '', notes: [] }
  if (format === 'html') return { html: content, notes: [] }
  const notes = []
  const urls = new Map()
  for (const src of localImageSources(content)) {
    try {
      const { url, note } = await uploadImage(src, pageId)
      urls.set(src, url)
      if (note) notes.push(`imagem ${path.basename(src.slice(0, 200))}: ${note}`)
    } catch (e) {
      notes.push(`⚠ ${e.message}`)
    }
  }
  const { html, warnings } = markdownToWikiHtml(content, {
    resolvePage: makeResolver(pages),
    imageUrl: src => urls.has(src) ? urls.get(src) : /^(https?:|\/api\/wiki\/images\/)/i.test(src) ? src : null,
  })
  return { html, notes: [...notes, ...warnings.map(w => `⚠ ${w}`)] }
}

async function savePage(page, { title, icon, html }) {
  return api('PUT', `/pages/${page.id}`, {
    title: title ?? page.title,
    icon: icon ?? page.icon ?? '',
    content: html,
    base_updated_at: page.updated_at, // se você editou na tela ao mesmo tempo, o servidor recusa (409) em vez de sobrescrever
  })
}

function resolveParent(args, pages) {
  if (args.parent_id != null) return +args.parent_id
  if (args.parent) {
    const id = makeResolver(pages)(args.parent)
    if (!id) throw new Error(`página-mãe "${args.parent}" não encontrada (use o id de wiki_list_pages)`)
    return id
  }
  return null
}

const text = (s) => ({ content: [{ type: 'text', text: s }] })
const withNotes = (s, notes) => notes.length ? `${s}\n\nObservações:\n- ${notes.join('\n- ')}` : s

// ── Ferramentas ──────────────────────────────────────────────────────

const GUIDE = `Wiki de manuais do Web Shortcut Manager. Escreva o conteúdo em Markdown (format "markdown", padrão):
- Títulos #..####, **negrito**, _itálico_, ~~tachado~~, ==realce==, \`código\`, <kbd>Ctrl</kbd>, listas (aninhadas, numeradas, - [ ] tarefas), tabelas, > citações, blocos \`\`\`código\`\`\`, ---.
- Destaques: "> [!NOTE]" (informação), "> [!TIP]" (dica), "> [!WARNING]" (atenção), "> [!DANGER]" (perigo); texto após o marcador vira o título do destaque.
- Fluxo de ações: bloco \`\`\`mermaid com "flowchart LR" (ou TD). Formas: A([Início]) / A([Fim]) terminal, B[Ação], C{Decisão?}, D>Nota]. Conexões: -->, -->|rótulo|, -- rótulo -->, -.-> (tracejada), "A & B --> C". "click B \\"Título da página\\"" faz o nó abrir outra página. Legenda: \`\`\`mermaid title="Fluxo de cadastro". A posição dos nós é calculada automaticamente.
- Imagens: ![texto alternativo](C:\\caminho\\print.png "50% centro") — caminhos locais (Windows ou Linux) ou data:image/... são enviados automaticamente e reduzidos a até 2 MB; o título aceita largura (25%–100%) e alinhamento (esquerda, centro, direita).
- Links internos: [[Título da página]], [[Título|texto]] ou [texto](wiki:12).
Organize manuais longos em subpáginas (wiki_create_manual cria a árvore inteira de uma vez). Para editar uma página existente, leia com wiki_get_page e reenvie o conteúdo completo com wiki_update_page (ou use mode "append").`

const contentProps = {
  content: { type: 'string', description: 'Conteúdo da página (Markdown por padrão — veja as instruções do servidor).' },
  format: { type: 'string', enum: ['markdown', 'html'], default: 'markdown', description: '"html" envia HTML da wiki como está (ex.: reenviando o que wiki_get_page devolveu).' },
  icon: { type: 'string', description: 'Emoji opcional exibido ao lado do título (ex.: "📘").' },
}

const TOOLS = [
  {
    name: 'wiki_list_pages',
    title: 'Listar páginas da wiki',
    description: 'Mostra a árvore de páginas (manuais e subpáginas) com seus ids.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
    async handler() {
      const pages = await api('GET', '/pages')
      if (!pages.length) return text('A wiki está vazia. Crie um manual com wiki_create_page ou wiki_create_manual.')
      const { kids } = pageIndex(pages)
      const lines = []
      const walk = (pid, d) => (kids.get(pid) || []).forEach(p => { lines.push(`${'  '.repeat(d)}- [${p.id}] ${p.icon ? p.icon + ' ' : ''}${p.title}`); walk(p.id, d + 1) })
      walk(null, 0)
      return text(`${pages.length} página(s):\n${lines.join('\n')}`)
    },
  },
  {
    name: 'wiki_search',
    title: 'Buscar na wiki',
    description: 'Busca em títulos, texto e rótulos de fluxos (sem diferenciar acentos).',
    inputSchema: { type: 'object', properties: { query: { type: 'string', minLength: 2 } }, required: ['query'] },
    annotations: { readOnlyHint: true },
    async handler({ query }) {
      const res = await api('GET', `/search?q=${encodeURIComponent(query)}`)
      if (!res.length) return text(`Nada encontrado para "${query}".`)
      return text(res.map(r => `- [${r.id}] ${r.title}${r.snippet ? `\n  ${r.snippet}` : ''}`).join('\n'))
    },
  },
  {
    name: 'wiki_get_page',
    title: 'Ler página da wiki',
    description: 'Devolve uma página: caminho, subpáginas e o conteúdo em HTML da wiki (fluxos aparecem como <figure class="wiki-flow" data-flow="{json}">).',
    inputSchema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    annotations: { readOnlyHint: true },
    async handler({ id }) {
      const [p, pages] = await Promise.all([api('GET', `/pages/${id}`), api('GET', '/pages')])
      const { kids, pathOf } = pageIndex(pages)
      const children = (kids.get(p.id) || []).map(c => `[${c.id}] ${c.title}`).join(', ') || '—'
      return text(`# [${p.id}] ${p.icon ? p.icon + ' ' : ''}${p.title}\nCaminho: ${pathOf(p.id).join(' › ')}\nSubpáginas: ${children}\nAtualizada: ${p.updated_at} UTC\nLink: ${pageLink(p.id)}\n\n${p.content || '(página vazia)'}`)
    },
  },
  {
    name: 'wiki_create_page',
    title: 'Criar página na wiki',
    description: 'Cria uma página (um manual no nível principal, ou subpágina de parent_id/parent) com conteúdo em Markdown.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1 },
        parent_id: { type: 'integer', description: 'Id da página-mãe (omitir = manual no nível principal).' },
        parent: { type: 'string', description: 'Alternativa a parent_id: título (ou "Manual › Capítulo") da página-mãe.' },
        ...contentProps,
      },
      required: ['title'],
    },
    async handler(args) {
      const pages = await api('GET', '/pages')
      const parentId = resolveParent(args, pages)
      let page = await api('POST', '/pages', { title: args.title, parent_id: parentId, icon: args.icon || '' })
      const { html, notes } = await renderContent(args.content, args.format, page.id, [...pages, page])
      if (html) page = await savePage(page, { html })
      return text(withNotes(`Página criada: [${page.id}] ${page.title} — ${pageLink(page.id)}`, notes))
    },
  },
  {
    name: 'wiki_update_page',
    title: 'Atualizar página da wiki',
    description: 'Altera título/ícone e/ou conteúdo. mode "replace" (padrão) troca o conteúdo; "append"/"prepend" acrescenta ao fim/início.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'integer' },
        title: { type: 'string' },
        mode: { type: 'string', enum: ['replace', 'append', 'prepend'], default: 'replace' },
        ...contentProps,
      },
      required: ['id'],
    },
    annotations: { idempotentHint: false },
    async handler(args) {
      const [page, pages] = await Promise.all([api('GET', `/pages/${args.id}`), api('GET', '/pages')])
      let html = page.content || ''
      let notes = []
      if (args.content != null) {
        const r = await renderContent(args.content, args.format, page.id, pages)
        notes = r.notes
        html = args.mode === 'append' ? html + r.html : args.mode === 'prepend' ? r.html + html : r.html
      }
      const saved = await savePage(page, { title: args.title, icon: args.icon, html })
      return text(withNotes(`Página atualizada: [${saved.id}] ${saved.title} — ${pageLink(saved.id)}`, notes))
    },
  },
  {
    name: 'wiki_create_manual',
    title: 'Criar manual completo',
    description: 'Cria um manual inteiro de uma vez: página principal + subpáginas (aninháveis). Links [[Título]] entre as páginas do próprio manual funcionam.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1 },
        icon: { type: 'string' },
        content: { type: 'string', description: 'Conteúdo da página principal (Markdown).' },
        parent_id: { type: 'integer', description: 'Opcional: criar o manual dentro de outra página.' },
        sections: {
          type: 'array',
          description: 'Subpáginas, na ordem. Cada uma: { title, icon?, content?, sections? } — sections aninha mais níveis.',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', minLength: 1 },
              icon: { type: 'string' },
              content: { type: 'string' },
              sections: { type: 'array', items: { type: 'object' }, description: 'Mesmo formato, um nível abaixo.' },
            },
            required: ['title'],
          },
        },
      },
      required: ['title'],
    },
    async handler(args) {
      let pages = await api('GET', '/pages')
      const created = []
      // 1ª passada: cria toda a árvore (para que [[Título]] entre páginas do manual resolva)
      const create = async (node, parentId, depth) => {
        const p = await api('POST', '/pages', { title: node.title, parent_id: parentId, icon: node.icon || '' })
        created.push({ page: p, node, depth })
        for (const s of node.sections || []) await create(s, p.id, depth + 1)
      }
      await create(args, args.parent_id ?? null, 0)
      pages = await api('GET', '/pages')
      // 2ª passada: conteúdo
      const notes = []
      for (const c of created) {
        if (!c.node.content) continue
        const r = await renderContent(c.node.content, 'markdown', c.page.id, pages)
        notes.push(...r.notes.map(n => `${c.page.title}: ${n}`))
        await savePage(c.page, { html: r.html })
      }
      const tree = created.map(c => `${'  '.repeat(c.depth)}- [${c.page.id}] ${c.page.title}`).join('\n')
      return text(withNotes(`Manual criado (${created.length} página(s)) — ${pageLink(created[0].page.id)}\n${tree}`, notes))
    },
  },
  {
    name: 'wiki_move_page',
    title: 'Mover página',
    description: 'Muda a página de lugar na árvore (parent_id null = nível principal) e/ou a posição entre irmãs (index, 0 = primeira).',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'integer' }, parent_id: { type: ['integer', 'null'] }, index: { type: 'integer', minimum: 0 } },
      required: ['id', 'parent_id'],
    },
    async handler({ id, parent_id, index }) {
      await api('PUT', `/pages/${id}/move`, { parent_id, index: index ?? 1_000_000 })
      return text(`Página ${id} movida.`)
    },
  },
  {
    name: 'wiki_upload_image',
    title: 'Enviar imagem',
    description: 'Envia uma imagem local (caminho Windows ou Linux) e devolve o Markdown para usá-la. Normalmente desnecessário: wiki_create_page/update já enviam as imagens citadas no Markdown.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' }, page_id: { type: 'integer' }, alt: { type: 'string' } },
      required: ['path'],
    },
    async handler({ path: p, page_id, alt }) {
      const { url, note } = await uploadImage(p, page_id)
      return text(`Enviada${note ? ` (${note})` : ''}. Use no Markdown:\n![${alt || ''}](${url})`)
    },
  },
  {
    name: 'wiki_delete_page',
    title: 'Excluir página',
    description: 'Exclui a página, TODAS as subpáginas e as imagens delas. Irreversível — só use se o usuário pediu explicitamente.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'integer' }, confirm: { type: 'boolean', description: 'Precisa ser true.' } },
      required: ['id', 'confirm'],
    },
    annotations: { destructiveHint: true },
    async handler({ id, confirm }) {
      if (confirm !== true) throw new Error('confirm precisa ser true')
      const r = await api('DELETE', `/pages/${id}`)
      return text(`Excluída(s) ${r.deleted} página(s).`)
    },
  },
]

// ── JSON-RPC sobre stdio ─────────────────────────────────────────────

const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n')

async function handle(msg) {
  const { id, method, params } = msg
  if (id === undefined || id === null) return // notificações (initialized, cancelled…)
  try {
    let result
    switch (method) {
      case 'initialize':
        result = {
          protocolVersion: PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'web-shortcut-wiki', title: 'Wiki de manuais', version: VERSION },
          instructions: GUIDE,
        }
        break
      case 'ping': result = {}; break
      case 'tools/list': result = { tools: TOOLS.map(({ handler, ...t }) => t) }; break
      case 'resources/list': result = { resources: [] }; break
      case 'prompts/list': result = { prompts: [] }; break
      case 'tools/call': {
        const tool = TOOLS.find(t => t.name === params?.name)
        if (!tool) return send({ jsonrpc: '2.0', id, error: { code: -32602, message: `Ferramenta desconhecida: ${params?.name}` } })
        try {
          result = await tool.handler(params.arguments || {})
        } catch (e) {
          log(params.name, e.message)
          result = { ...text(`Erro: ${e.message}`), isError: true }
        }
        break
      }
      default:
        return send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Método não suportado: ${method}` } })
    }
    send({ jsonrpc: '2.0', id, result })
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } })
  }
}

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return
  let msg
  try { msg = JSON.parse(line) } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }) }
  if (Array.isArray(msg)) msg.forEach(handle)
  else handle(msg)
})
log(`v${VERSION} — API ${BASE}${TOKEN ? '' : ' — ATENÇÃO: WIKI_TOKEN vazio'}`)
