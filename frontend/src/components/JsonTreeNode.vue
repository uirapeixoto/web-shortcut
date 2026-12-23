<template>
  <div class="jv-node">
    <div
      class="jv-line"
      :class="{ 'jv-hit': tree.hits.value.has(id), 'jv-focus': tree.focusId.value === id }"
      :style="{ paddingLeft: depth * 16 + 8 + 'px' }"
      :data-jv-id="id"
    >
      <span v-if="container && count" class="jv-toggle" @click="tree.toggle(id)">{{ expanded ? '▾' : '▸' }}</span>
      <span v-else class="jv-toggle jv-toggle--empty"></span>

      <template v-if="name !== undefined">
        <span
          class="jv-key"
          :class="{ 'jv-key--idx': typeof name === 'number' }"
          title="Clique para copiar o caminho"
          @click="tree.copyPath(path)"
        >{{ name }}</span><span class="jv-colon">:</span>
      </template>

      <template v-if="container">
        <span class="jv-brace" @click="count && tree.toggle(id)">{{ open1 }}</span>
        <template v-if="!expanded || !count">
          <span v-if="count" class="jv-summary" @click="tree.toggle(id)">{{ summary }}</span>
          <span class="jv-brace">{{ close1 }}</span>
        </template>
        <span class="jv-count">{{ count }} {{ isArray ? (count === 1 ? 'item' : 'itens') : (count === 1 ? 'chave' : 'chaves') }}</span>
        <span class="jv-actions">
          <button title="Copiar JSON deste nó" @click="tree.copyValue(value)">copiar</button>
          <button v-if="count" title="Abrir este nó na visão de tabela" @click="tree.openAsTable(path)">tabela</button>
          <button title="Ver conteúdo em modal" @click="tree.openValue(path, value)">ver</button>
        </span>
      </template>
      <span
        v-else
        class="jv-val"
        :class="'jv-t-' + type"
        :title="isLong ? 'Duplo clique para ver o conteúdo completo' : ''"
        @dblclick="tree.openValue(path, value)"
      >{{ display }}</span>
    </div>

    <template v-if="container && expanded && count">
      <JsonTreeNode
        v-for="[k, v] in visibleEntries"
        :key="k"
        :name="k"
        :value="v"
        :path="[...path, k]"
        :id="id + formatSegment(k)"
        :depth="depth + 1"
      />
      <div
        v-if="hiddenCount > 0"
        class="jv-more"
        :style="{ paddingLeft: (depth + 1) * 16 + 24 + 'px' }"
        @click="shown += PAGE"
      >
        … mostrar mais {{ Math.min(PAGE, hiddenCount) }} de {{ hiddenCount }} restantes
      </div>
      <div class="jv-line" :style="{ paddingLeft: depth * 16 + 24 + 'px' }">
        <span class="jv-brace">{{ close1 }}</span>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, inject, ref } from 'vue'
import { formatSegment, isContainer, summarize, typeOf } from '../utils/json.js'

const PAGE = 200
const MAX_INLINE = 300

const props = defineProps({
  name: { type: [String, Number], default: undefined },
  value: { required: true },
  path: { type: Array, required: true },
  id: { type: String, required: true },
  depth: { type: Number, default: 0 },
})

const tree = inject('jvTree')
const shown = ref(PAGE)

const type = computed(() => typeOf(props.value))
const container = computed(() => isContainer(props.value))
const isArray = computed(() => Array.isArray(props.value))
const count = computed(() => (container.value ? (isArray.value ? props.value.length : Object.keys(props.value).length) : 0))
const expanded = computed(() => tree.expanded.has(props.id))
const open1 = computed(() => (isArray.value ? '[' : '{'))
const close1 = computed(() => (isArray.value ? ']' : '}'))
const summary = computed(() => {
  const s = summarize(props.value)
  return isArray.value ? s.replace(/^\[\d+\]\s?/, '').replace(/^\[(.*)\]$/, '$1') : s.replace(/^\{\s?|\s?\}$/g, '')
})

const isLong = computed(() => type.value === 'string' && props.value.length > MAX_INLINE)
const display = computed(() => {
  const v = props.value
  if (type.value === 'string') return JSON.stringify(isLong.value ? v.slice(0, MAX_INLINE) + '…' : v)
  return String(v)
})

const entries = computed(() =>
  isArray.value ? props.value.map((v, i) => [i, v]) : Object.entries(props.value)
)

// Exibe os primeiros `shown` filhos + qualquer filho além disso que contenha
// um resultado da busca (para a navegação entre resultados funcionar).
const visibleEntries = computed(() => {
  const all = entries.value
  if (all.length <= shown.value) return all
  const out = all.slice(0, shown.value)
  const pinned = tree.pinned.value
  if (pinned.size) {
    for (let i = shown.value; i < all.length; i++) {
      if (pinned.has(props.id + formatSegment(all[i][0]))) out.push(all[i])
    }
  }
  return out
})
const hiddenCount = computed(() => Math.max(0, entries.value.length - shown.value))
</script>
