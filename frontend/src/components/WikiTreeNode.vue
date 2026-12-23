<template>
  <li class="wt-item">
    <div class="wt-row" :class="rowClass" :style="{ paddingLeft: `${6 + depth * 14}px` }" draggable="true"
         @click="tree.open(node.page.id)" @dragstart="onDragStart" @dragend="tree.dragId.value = null"
         @dragover="onDragOver" @dragleave="dropPos = null" @drop="onDrop">
      <button v-if="node.children.length" class="wt-chevron" :class="{ open: isOpen }" @click.stop="tree.toggle(node.page.id)" :title="isOpen ? 'Recolher' : 'Expandir'">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6" /></svg>
      </button>
      <span v-else class="wt-spacer"></span>
      <span class="wt-icon">{{ node.page.icon || (node.children.length ? '📘' : '📄') }}</span>
      <span class="wt-title" :title="node.page.title">{{ node.page.title }}</span>
      <button class="wt-add" title="Nova subpágina" @click.stop="tree.add(node.page.id)">+</button>
    </div>
    <ul v-if="isOpen && node.children.length" class="wt-children">
      <WikiTreeNode v-for="c in node.children" :key="c.page.id" :node="c" :depth="depth + 1" />
    </ul>
  </li>
</template>

<script setup>
import { ref, computed, inject } from 'vue'

defineOptions({ name: 'WikiTreeNode' })
const props = defineProps({ node: { type: Object, required: true }, depth: { type: Number, default: 0 } })
// estado compartilhado da árvore, fornecido por views/Wiki.vue
const tree = inject('wikiTree')
const dropPos = ref(null)

const isOpen = computed(() => tree.expanded.has(props.node.page.id))
const rowClass = computed(() => ({
  active: tree.activeId.value === props.node.page.id,
  dragging: tree.dragId.value === props.node.page.id,
  [`drop-${dropPos.value}`]: !!dropPos.value,
}))

function onDragStart(e) {
  tree.dragId.value = props.node.page.id
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', String(props.node.page.id))
}

function onDragOver(e) {
  const dragId = tree.dragId.value
  if (!dragId || dragId === props.node.page.id || tree.isDescendant(props.node.page.id, dragId)) return
  e.preventDefault()
  const r = e.currentTarget.getBoundingClientRect()
  const y = (e.clientY - r.top) / r.height
  dropPos.value = y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside'
}

function onDrop(e) {
  e.preventDefault()
  const pos = dropPos.value
  dropPos.value = null
  if (pos && tree.dragId.value) tree.drop(tree.dragId.value, props.node.page.id, pos)
}
</script>

<style scoped>
.wt-item { list-style: none; }
.wt-row { display: flex; align-items: center; gap: .3rem; height: 32px; padding-right: .3rem; border-radius: var(--radius-sm); cursor: pointer; color: var(--text); font-size: .86rem; position: relative; border: 1px solid transparent; }
.wt-row:hover { background: var(--hover); }
.wt-row.active { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
.wt-row.dragging { opacity: .4; }
.wt-row.drop-inside { border-color: var(--accent); background: var(--accent-soft); }
.wt-row.drop-before::before, .wt-row.drop-after::after { content: ''; position: absolute; left: 8px; right: 4px; height: 2px; background: var(--accent); border-radius: 2px; }
.wt-row.drop-before::before { top: -1px; }
.wt-row.drop-after::after { bottom: -1px; }
.wt-chevron { width: 18px; height: 18px; display: flex; align-items: center; justify-content: center; border: 0; background: none; color: var(--text2); cursor: pointer; border-radius: 4px; flex-shrink: 0; }
.wt-chevron:hover { background: var(--hover); color: var(--text); }
.wt-chevron svg { transition: transform var(--trans); }
.wt-chevron.open svg { transform: rotate(90deg); }
.wt-spacer { width: 18px; flex-shrink: 0; }
.wt-icon { font-size: .9rem; width: 18px; text-align: center; flex-shrink: 0; }
.wt-title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wt-add { opacity: 0; width: 22px; height: 22px; border: 0; border-radius: 4px; background: none; color: var(--text2); cursor: pointer; font-size: 1rem; line-height: 1; flex-shrink: 0; }
.wt-row:hover .wt-add { opacity: 1; }
.wt-add:hover { background: var(--hover); color: var(--accent); }
.wt-children { padding: 0; margin: 0; }
</style>
