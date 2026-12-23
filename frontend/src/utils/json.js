// Utilitários puros do visualizador de JSON (views/JsonTools.vue / components/JsonTreeNode.vue).
// Nada aqui depende de Vue: os dados parseados são mantidos "raw" (sem proxies
// reativos) para que JSONs grandes não paguem o custo de reatividade profunda.

export const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export const isContainer = (v) => v !== null && typeof v === 'object'

export function typeOf(v) {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'array'
  return typeof v
}

// ── Parse ────────────────────────────────────────────────────────────────

/**
 * Faz o parse do texto colado, nesta ordem:
 *   1. JSON estrito (JSON.parse — rápido);
 *   2. NDJSON / JSON Lines (um valor por linha → array);
 *   3. parser tolerante, que aceita o "JSON do mundo real" e lista o que corrigiu:
 *      vírgula sobrando antes de ] ou }, vírgula faltando entre itens, comentários
 *      // e /* *\/, aspas simples, chaves sem aspas, None/True/False (Python),
 *      NaN/Infinity/undefined, quebras de linha dentro de strings e vários
 *      valores na raiz (agrupados num array).
 * Se nem o tolerante conseguir, o erro vem dele, com linha/coluna exatas
 * (o JSON.parse do Chrome nem sempre informa a posição).
 */
export function parseJson(text) {
  const src = (text || '').replace(/^﻿/, '')
  if (!src.trim()) return { ok: false, empty: true }
  const t0 = performance.now()
  const ok = (data, format, fixes = []) => ({
    ok: true, data, format, fixes, ms: performance.now() - t0, bigNumbers: hasUnsafeNumbers(src),
  })
  try {
    return ok(JSON.parse(src), 'json')
  } catch {
    /* tenta os formatos alternativos */
  }
  const nd = tryNdjson(src)
  if (nd) return ok(nd, 'ndjson')
  try {
    const { data, fixes } = lenientParse(src)
    return ok(data, 'json', fixes)
  } catch (err) {
    if (err instanceof LenientError) return { ok: false, error: describeAt(src, err.pos, err.message) }
    throw err
  }
}

function tryNdjson(src) {
  const lines = src.split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) return null
  try {
    return lines.map((l) => JSON.parse(l))
  } catch {
    return null
  }
}

// Inteiros com 16+ dígitos fora de strings (ex.: IDs de 64 bits) perdem precisão no JSON.parse.
function hasUnsafeNumbers(src) {
  if (src.length > 5_000_000) return false
  return /[:[,]\s*-?\d{16,}(?=\s*[,\]}])/.test(src)
}

function describeAt(src, pos, message) {
  const before = src.slice(0, pos)
  const line = before.split('\n').length
  const col = pos - before.lastIndexOf('\n')
  const lines = src.split('\n')
  const from = Math.max(0, line - 3)
  const width = String(line + 1).length
  const out = []
  for (let i = from; i < line && i < lines.length; i++) {
    out.push(`${String(i + 1).padStart(width)} │ ${lines[i].slice(0, 200)}`)
  }
  out.push(`${' '.repeat(width)} │ ${' '.repeat(Math.max(0, Math.min(col - 1, 200)))}^`)
  if (line < lines.length) out.push(`${String(line + 1).padStart(width)} │ ${lines[line].slice(0, 200)}`)
  return { message, line, col, snippet: out.join('\n') }
}

class LenientError extends Error {
  constructor(message, pos) {
    super(message)
    this.pos = pos
  }
}

const FIX = {
  trailing: 'vírgula sobrando antes de ] ou }',
  missingComma: 'vírgula faltando entre itens',
  comments: 'comentários removidos',
  singleQuote: 'strings com aspas simples',
  bareKey: 'chaves sem aspas',
  literal: 'literais não-JSON (None/True/False/NaN/Infinity/undefined)',
  newline: 'quebra de linha dentro de string',
  multiRoot: 'vários valores na raiz agrupados em array',
  number: 'número em formato não-JSON (+1, .5, 0x1F)',
}

const LITERALS = {
  true: true, false: false, null: null,
  True: true, False: false, None: null,
  NaN: NaN, Infinity: Infinity, undefined: null,
}
const STRICT_LITERALS = new Set(['true', 'false', 'null'])
const NUM_RE = /[+-]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|Infinity)/y
const IDENT_RE = /[A-Za-z_$][\w$]*/y
const ESC = { '"': '"', "'": "'", '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', 0: '\0' }

function lenientParse(src) {
  let i = 0
  const n = src.length
  const fixes = new Set()
  const fail = (msg, pos = i) => {
    throw new LenientError(msg, pos)
  }
  const show = (pos) => (pos >= n ? 'fim do texto' : `'${src[pos]}'`)

  function ws() {
    while (i < n) {
      const c = src[i]
      if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '﻿' || c === ' ') i++
      else if (c === '/' && src[i + 1] === '/') {
        fixes.add(FIX.comments)
        while (i < n && src[i] !== '\n') i++
      } else if (c === '/' && src[i + 1] === '*') {
        fixes.add(FIX.comments)
        const end = src.indexOf('*/', i + 2)
        if (end < 0) fail('Comentário /* não fechado')
        i = end + 2
      } else break
    }
  }

  const startsValue = (c) => c !== undefined && /[{["'\-+.\dA-Za-z_$]/.test(c)

  function value() {
    ws()
    const c = src[i]
    if (c === '{') return object()
    if (c === '[') return array()
    if (c === '"' || c === "'") return string()
    if (c === '-' || c === '+' || c === '.' || (c >= '0' && c <= '9')) return number()
    IDENT_RE.lastIndex = i
    const m = IDENT_RE.exec(src)
    if (m) {
      const w = m[0]
      if (w in LITERALS) {
        if (!STRICT_LITERALS.has(w)) fixes.add(FIX.literal)
        i += w.length
        return LITERALS[w]
      }
      fail(`Valor inesperado '${w}' — strings precisam estar entre aspas`)
    }
    fail(`Esperado um valor, encontrado ${show(i)}`)
  }

  function number() {
    const start = i
    NUM_RE.lastIndex = i
    const m = NUM_RE.exec(src)
    if (!m) fail(`Número inválido`)
    const t = m[0]
    i += t.length
    const strict = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(t)
    if (!strict) fixes.add(/Infinity/.test(t) ? FIX.literal : FIX.number)
    const neg = t[0] === '-'
    const body = t.replace(/^[+-]/, '')
    let v = /^0[xX]/.test(body) ? parseInt(body, 16) : Number(body)
    if (Number.isNaN(v)) fail('Número inválido', start)
    return neg ? -v : v
  }

  function string() {
    const q = src[i]
    if (q === "'") fixes.add(FIX.singleQuote)
    const start = i
    i++
    let out = ''
    let chunk = i
    while (true) {
      if (i >= n) fail('String não fechada (faltam aspas)', start)
      const c = src[i]
      if (c === q) {
        out += src.slice(chunk, i)
        i++
        return out
      }
      if (c === '\n') fixes.add(FIX.newline)
      if (c === '\\') {
        out += src.slice(chunk, i)
        const e = src[i + 1]
        if (e === 'u') {
          const hex = src.slice(i + 2, i + 6)
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('Escape \\u inválido')
          out += String.fromCharCode(parseInt(hex, 16))
          i += 6
        } else if (e === '\n') {
          i += 2 // continuação de linha
        } else {
          out += e in ESC ? ESC[e] : e
          i += 2
        }
        chunk = i
        continue
      }
      i++
    }
  }

  function key() {
    ws()
    const c = src[i]
    if (c === '"' || c === "'") return string()
    IDENT_RE.lastIndex = i
    const m = IDENT_RE.exec(src) || /^\d+/.exec(src.slice(i, i + 32))
    if (m) {
      fixes.add(FIX.bareKey)
      i += m[0].length
      return m[0]
    }
    fail(`Esperado o nome de uma chave entre aspas, encontrado ${show(i)}`)
  }

  function object() {
    const open = i
    i++
    const obj = {}
    ws()
    if (src[i] === '}') {
      i++
      return obj
    }
    while (true) {
      ws()
      if (i >= n) fail("Objeto não fechado — falta '}'", open)
      const k = key()
      ws()
      if (src[i] !== ':') fail(`Esperado ':' após a chave "${k}", encontrado ${show(i)}`)
      i++
      obj[k] = value()
      ws()
      const c = src[i]
      if (c === ',') {
        i++
        ws()
        if (src[i] === '}') {
          fixes.add(FIX.trailing)
          i++
          return obj
        }
        continue
      }
      if (c === '}') {
        i++
        return obj
      }
      if (c === '"' || c === "'" || (c && /[A-Za-z_$]/.test(c))) {
        fixes.add(FIX.missingComma)
        continue
      }
      if (i >= n) fail("Objeto não fechado — falta '}'", open)
      fail(`Esperado ',' ou '}' no objeto, encontrado ${show(i)}`)
    }
  }

  function array() {
    const open = i
    i++
    const arr = []
    ws()
    if (src[i] === ']') {
      i++
      return arr
    }
    while (true) {
      ws()
      if (i >= n) fail("Array não fechado — falta ']'", open)
      if (src[i] === ',') fail('Item vazio no array (duas vírgulas seguidas)')
      arr.push(value())
      ws()
      const c = src[i]
      if (c === ',') {
        i++
        ws()
        if (src[i] === ']') {
          fixes.add(FIX.trailing)
          i++
          return arr
        }
        continue
      }
      if (c === ']') {
        i++
        return arr
      }
      if (startsValue(c)) {
        fixes.add(FIX.missingComma)
        continue
      }
      if (i >= n) fail("Array não fechado — falta ']'", open)
      fail(`Esperado ',' ou ']' no array, encontrado ${show(i)}`)
    }
  }

  const roots = [value()]
  ws()
  while (i < n) {
    if (src[i] === ',') {
      i++
      ws()
      if (i >= n) break
    }
    if (src[i] === ']' || src[i] === '}') fail(`'${src[i]}' sem a abertura correspondente`)
    roots.push(value())
    ws()
  }
  if (roots.length > 1) fixes.add(FIX.multiRoot)
  return { data: roots.length > 1 ? roots : roots[0], fixes: [...fixes] }
}

// ── Caminhos ($.a[0]["b c"]) ─────────────────────────────────────────────

const IDENT = /^[A-Za-z_$][\w$]*$/

/** Segmento curinga em caminhos de tabela: "todos os itens desta coleção" ($.users[*].pedidos). */
export const WILD = Symbol('*')

export function formatSegment(k) {
  if (k === WILD) return '[*]'
  if (typeof k === 'number') return `[${k}]`
  return IDENT.test(k) ? `.${k}` : `[${JSON.stringify(k)}]`
}

export function formatPath(path) {
  let out = '$'
  for (const k of path) out += formatSegment(k)
  return out
}

export function getIn(obj, path) {
  let cur = obj
  for (const k of path) {
    if (cur === null || typeof cur !== 'object') return undefined
    cur = cur[k]
  }
  return cur
}

/** Ids ($...) de todos os ancestrais de um caminho, incluindo a raiz. */
export function ancestorIds(path) {
  const out = []
  let id = '$'
  out.push(id)
  for (let i = 0; i < path.length - 1; i++) {
    id += formatSegment(path[i])
    out.push(id)
  }
  return out
}

// ── Árvore ───────────────────────────────────────────────────────────────

/** Ids dos containers (objetos/arrays) para "expandir tudo", com limite. */
export function collectContainerIds(data, cap = 5000) {
  const ids = []
  const stack = [[data, '$']]
  while (stack.length && ids.length < cap) {
    const [v, id] = stack.pop()
    if (!isContainer(v)) continue
    ids.push(id)
    const keys = Array.isArray(v) ? v.map((_, i) => i) : Object.keys(v)
    for (let i = keys.length - 1; i >= 0; i--) {
      const child = v[keys[i]]
      if (isContainer(child)) stack.push([child, id + formatSegment(keys[i])])
    }
  }
  return { ids, capped: stack.length > 0 }
}

/**
 * Busca textual na árvore (chaves e valores primitivos), em ordem de documento.
 * Retorna [{ id, path }] limitado a maxHits.
 */
export function searchTree(data, term, maxHits = 1000, maxNodes = 300_000) {
  const q = normalize(term)
  const hits = []
  if (!q) return { hits, capped: false }
  let visited = 0
  const stack = [[data, []]]
  while (stack.length) {
    if (hits.length >= maxHits || ++visited > maxNodes) return { hits, capped: true }
    const [v, path] = stack.pop()
    const last = path[path.length - 1]
    const keyHit = typeof last === 'string' && normalize(last).includes(q)
    const valHit = !isContainer(v) && normalize(toText(v)).includes(q)
    if (path.length && (keyHit || valHit)) hits.push({ id: formatPath(path), path })
    if (isContainer(v)) {
      const keys = Array.isArray(v) ? v.map((_, i) => i) : Object.keys(v)
      for (let i = keys.length - 1; i >= 0; i--) stack.push([v[keys[i]], [...path, keys[i]]])
    }
  }
  return { hits, capped: false }
}

// ── Tabela ───────────────────────────────────────────────────────────────

const SAMPLE = 1000

/**
 * Lista as coleções do documento que podem virar tabela, em ordem de árvore
 * (cada dependente logo após a tabela pai). Uma coleção é um array não vazio
 * ou um objeto cujos valores são todos objetos (dicionário de registros).
 * Coleções dentro de itens de outra coleção viram caminhos com curinga
 * ($.users[*].pedidos) — a tabela junta as coleções de todos os registros pai.
 * `level` = profundidade na hierarquia de tabelas (para indentação).
 */
export function findTableSources(data, maxDepth = 6, max = 80) {
  const out = []
  const seen = new Set()
  const add = (path, count, approx, level, single = false) => {
    const id = formatPath(path)
    if (seen.has(id) || out.length >= max) return false
    seen.add(id)
    out.push({ ...makeSource(path, null, count, approx, single), level })
    return true
  }

  // records: amostra de objetos localizados em basePath; level: nível da tabela que os contém
  const discover = (records, basePath, level, depth) => {
    if (depth > maxDepth || out.length >= max) return
    const keys = new Set()
    for (const r of records) for (const k of Object.keys(r)) if (keys.size < 300) keys.add(k)
    for (const k of keys) {
      const vals = []
      for (const r of records) if (isContainer(r[k])) vals.push(r[k])
      if (!vals.length) continue
      const path = [...basePath, k]
      const arrs = vals.filter((v) => Array.isArray(v) && v.length)
      if (arrs.length) {
        const count = arrs.reduce((n, a) => n + a.length, 0)
        if (!add(path, count, records.length >= SAMPLE, level + 1)) continue
        const child = []
        for (const a of arrs) for (const x of a) if (isPlainObject(x) && child.length < SAMPLE) child.push(x)
        if (child.length) discover(child, [...path, WILD], level + 1, depth + 1)
        continue
      }
      const objs = vals.filter(isPlainObject)
      if (!objs.length) continue
      if (objs.every(isRecordDict)) {
        const count = objs.reduce((n, o) => n + Object.keys(o).length, 0)
        if (!add(path, count, records.length >= SAMPLE, level + 1)) continue
        const child = []
        for (const o of objs) for (const x of Object.values(o)) if (child.length < SAMPLE) child.push(x)
        discover(child, [...path, WILD], level + 1, depth + 1)
      } else if (!basePath.includes(WILD) && objs.length === 1) {
        // objeto isolado fora de coleções (ex.: "meta": {...}) → tabela de 1 registro
        const added = add(path, 1, false, level + 1, true)
        discover(objs, path, added ? level + 1 : level, depth + 1)
      } else {
        // objeto 1:1 dentro de registros (ex.: users[*].endereco) — vira colunas a.b;
        // procura coleções dentro dele
        discover(objs.slice(0, SAMPLE), path, level, depth + 1)
      }
    }
  }

  if (Array.isArray(data)) {
    add([], data.length, false, 0)
    discover(data.filter(isPlainObject).slice(0, SAMPLE), [WILD], 0, 1)
  } else if (isPlainObject(data)) {
    if (isRecordDict(data)) {
      add([], Object.keys(data).length, false, 0)
      discover(Object.values(data).slice(0, SAMPLE), [WILD], 0, 1)
    } else {
      // Objeto "envelope" ({ entities: [...], meta: {...} }): as tabelas são os filhos;
      // a raiz só entra se não houver nenhum filho tabulável.
      discover([data], [], -1, 1)
      if (!out.length) add([], 1, false, 0, true)
    }
  } else {
    add([], 1, false, 0)
  }
  return out
}

function isRecordDict(o) {
  const vals = Object.values(o)
  return vals.length > 1 && vals.every(isPlainObject)
}

export function makeSource(path, v, count, approx = false, single = false) {
  if (count === undefined) {
    count = Array.isArray(v) ? v.length : isPlainObject(v) ? Object.keys(v).length : 1
  }
  const wildcard = path.includes(WILD)
  return {
    id: formatPath(path),
    path,
    count,
    approx,
    wildcard,
    single,
    level: 0,
    label: `${formatPath(path)}  (${count}${approx ? '+' : ''} ${count === 1 ? 'linha' : 'linhas'})`,
  }
}

/** Escolhe a tabela padrão: raiz se for array; senão a 1ª coleção de objetos. */
export function defaultTableSource(data, sources) {
  if (Array.isArray(data) || !sources.length) return sources[0]
  return sources.find((s) => !s.single && resolveRows(data, s.path, 50).some((r) => isPlainObject(r.item))) || sources[0]
}

/**
 * Linhas de uma tabela: { key, item, path, parentKey }.
 *  - key: índice/chave do item; com curinga, as chaves de cada nível unidas por " › "
 *  - path: caminho absoluto do item no documento
 *  - parentKey: chave da linha pai na tabela pai (só em caminhos com curinga)
 */
export const KEY_SEP = ' › '
export function resolveRows(data, path, cap = Infinity, single = false) {
  let frontier = [{ keys: [], path: [], v: data }]
  for (const seg of path) {
    const next = []
    for (const f of frontier) {
      if (seg === WILD) {
        if (Array.isArray(f.v)) f.v.forEach((x, i) => next.push({ keys: [...f.keys, i], path: [...f.path, i], v: x }))
        else if (isPlainObject(f.v)) for (const k of Object.keys(f.v)) next.push({ keys: [...f.keys, k], path: [...f.path, k], v: f.v[k] })
      } else if (isContainer(f.v) && Object.prototype.hasOwnProperty.call(f.v, seg)) {
        next.push({ keys: f.keys, path: [...f.path, seg], v: f.v[seg] })
      }
    }
    frontier = next
  }
  const rows = []
  if (single) {
    // o próprio objeto é o (único) registro
    for (const f of frontier) {
      if (rows.length >= cap) break
      const k = path.length ? path[path.length - 1] : '$'
      rows.push({ key: f.keys.length ? f.keys.join(KEY_SEP) : k, item: f.v, path: f.path, parentKey: null })
    }
    return rows
  }
  for (const f of frontier) {
    const parentKey = f.keys.length ? f.keys.join(KEY_SEP) : null
    const mk = (k, item) => ({
      key: parentKey === null ? k : parentKey + KEY_SEP + k,
      item,
      path: [...f.path, k],
      parentKey,
    })
    if (Array.isArray(f.v)) {
      for (let i = 0; i < f.v.length && rows.length < cap; i++) rows.push(mk(i, f.v[i]))
    } else if (isPlainObject(f.v)) {
      for (const k of Object.keys(f.v)) {
        if (rows.length >= cap) break
        rows.push(mk(k, f.v[k]))
      }
    } else if (!path.length && f.v !== undefined) {
      rows.push({ key: 0, item: f.v, path: [], parentKey: null })
    }
    if (rows.length >= cap) break
  }
  return rows
}

/** Caminho da tabela pai de uma tabela com curinga (tudo antes do último [*]). */
export function parentSourcePath(path) {
  const i = path.lastIndexOf(WILD)
  return i < 0 ? null : path.slice(0, i)
}

/**
 * Colunas = união das chaves dos itens. Com `flatten`, objetos aninhados viram
 * colunas "a.b.c". Cada coluna guarda o caminho dentro do item (não o texto),
 * então chaves contendo "." não colidem.
 */
export function buildColumns(rows, flatten, isArraySource) {
  const map = new Map()
  let hasPrimitive = false
  const walk = (obj, prefix, depth) => {
    for (const k of Object.keys(obj)) {
      const v = obj[k]
      const p = [...prefix, k]
      if (flatten && isPlainObject(v) && depth < 4 && Object.keys(v).length) {
        walk(v, p, depth + 1)
      } else {
        const id = JSON.stringify(p)
        if (!map.has(id)) map.set(id, { id, path: p, label: p.join('.'), kind: 'field' })
      }
    }
  }
  for (const r of rows) {
    if (isPlainObject(r.item)) walk(r.item, [], 0)
    else hasPrimitive = true
  }
  const cols = [{ id: '__key', path: null, label: isArraySource ? '#' : '(chave)', kind: 'key' }]
  if (hasPrimitive) cols.push({ id: '__value', path: null, label: '(valor)', kind: 'value' })
  return cols.concat([...map.values()])
}

export function cellValue(row, col) {
  if (col.kind === 'key') return row.key
  if (col.kind === 'value') return isPlainObject(row.item) ? undefined : row.item
  return isPlainObject(row.item) ? getIn(row.item, col.path) : undefined
}

/** Caminho absoluto (no documento) do valor de uma célula. */
export function cellPath(row, col) {
  if (col.kind === 'field') return [...row.path, ...col.path]
  return row.path
}

// ── Ordenação / filtro ───────────────────────────────────────────────────

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })
const TYPE_RANK = { number: 0, string: 1, boolean: 2, object: 3, array: 3 }

/** Comparação tipada; null/undefined ficam sempre no fim, em qualquer direção. */
export function compareValues(a, b, dir = 1) {
  const an = a === null || a === undefined
  const bn = b === null || b === undefined
  if (an || bn) return an === bn ? 0 : an ? 1 : -1
  const ta = typeOf(a)
  const tb = typeOf(b)
  if (ta !== tb) {
    // número vs string numérica: compara como número
    const na = toNumber(a)
    const nb = toNumber(b)
    if (na !== null && nb !== null) return dir * (na - nb)
    return dir * (TYPE_RANK[ta] - TYPE_RANK[tb])
  }
  if (ta === 'number') return dir * (a - b)
  if (ta === 'boolean') return dir * (Number(a) - Number(b))
  if (ta === 'string') return dir * collator.compare(a, b)
  if (ta === 'array') return dir * (a.length - b.length)
  return dir * collator.compare(JSON.stringify(a), JSON.stringify(b))
}

function toNumber(v) {
  if (typeof v === 'number') return v
  if (typeof v === 'string' && v.trim() !== '' && !isNaN(v)) return Number(v)
  return null
}

export function toText(v) {
  if (v === undefined) return ''
  if (v === null) return 'null'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

export function normalize(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/**
 * Converte a expressão digitada no filtro de coluna em um predicado.
 *   texto      contém (sem diferenciar maiúsculas/acentos)
 *   !texto     não contém
 *   =valor     igual        !=valor  diferente      =   vazio
 *   >10  >=10  <10  <=10    numérico (ou textual/data ISO se não for número)
 *   /regex/    expressão regular (case-insensitive)
 */
export function buildMatcher(raw) {
  const expr = (raw || '').trim()
  if (!expr) return null
  let m
  if ((m = expr.match(/^\/(.+)\/([gimsuy]*)$/))) {
    try {
      const re = new RegExp(m[1], m[2].includes('i') ? m[2] : m[2] + 'i')
      return (v) => re.test(toText(v))
    } catch {
      return null
    }
  }
  if ((m = expr.match(/^(>=|<=|>|<)\s*(.+)$/))) {
    const op = m[1]
    const target = m[2].trim()
    const tn = toNumber(target)
    return (v) => {
      if (v === null || v === undefined || typeof v === 'object') return false
      let c
      if (tn !== null) {
        const vn = toNumber(v)
        if (vn === null) return false
        c = vn - tn
      } else {
        c = collator.compare(String(v), target)
      }
      return op === '>' ? c > 0 : op === '>=' ? c >= 0 : op === '<' ? c < 0 : c <= 0
    }
  }
  if (expr === '=') return (v) => v === null || v === undefined || v === ''
  if (expr === '!=') return (v) => !(v === null || v === undefined || v === '')
  if (expr.startsWith('!=')) {
    const t = normalize(expr.slice(2).trim())
    return (v) => normalize(toText(v)) !== t
  }
  if (expr.startsWith('=')) {
    const t = normalize(expr.slice(1).trim())
    return (v) => normalize(toText(v)) === t
  }
  if (expr.startsWith('!') && expr.length > 1) {
    const t = normalize(expr.slice(1))
    return (v) => !normalize(toText(v)).includes(t)
  }
  const t = normalize(expr)
  return (v) => normalize(toText(v)).includes(t)
}

// ── Exportação / formatação ──────────────────────────────────────────────

/** CSV com ";" e BOM — abre direto no Excel em pt-BR com acentuação correta. */
export function toCsv(rows, cols) {
  const esc = (v) => {
    const s = toText(v)
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [cols.map((c) => esc(c.label)).join(';')]
  for (const r of rows) lines.push(cols.map((c) => esc(cellValue(r, c))).join(';'))
  return '﻿' + lines.join('\r\n')
}

export function sortKeysDeep(v) {
  if (Array.isArray(v)) return v.map(sortKeysDeep)
  if (isPlainObject(v)) {
    const out = {}
    for (const k of Object.keys(v).sort(collator.compare)) out[k] = sortKeysDeep(v[k])
    return out
  }
  return v
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

export function summarize(v) {
  if (Array.isArray(v)) {
    if (!v.length) return '[]'
    if (v.every((x) => !isContainer(x))) {
      const s = v.slice(0, 5).map((x) => toText(x)).join(', ')
      return `[${v.length}] ${s}${v.length > 5 ? ', …' : ''}`
    }
    return `[${v.length} ${v.length === 1 ? 'item' : 'itens'}]`
  }
  if (isPlainObject(v)) {
    const keys = Object.keys(v)
    if (!keys.length) return '{}'
    return `{ ${keys.slice(0, 4).join(', ')}${keys.length > 4 ? ', …' : ''} }`
  }
  return toText(v)
}
