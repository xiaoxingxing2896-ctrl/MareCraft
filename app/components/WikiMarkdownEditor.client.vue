<template>
  <div class="markdown-editor">
    <div class="mode-row">
      <h2>正文</h2>
      <t-radio-group v-model="mode" variant="default-filled" size="small" aria-label="正文编辑模式">
        <t-radio-button value="rich">富文本</t-radio-button>
        <t-radio-button value="markdown">Markdown</t-radio-button>
        <t-radio-button value="preview">预览</t-radio-button>
      </t-radio-group>
    </div>
    <div class="editor-frame">
      <template v-if="editor && mode === 'rich'">
        <div class="format-bar" role="toolbar" aria-label="文字格式">
          <t-button
            v-for="tool in tools"
            :key="tool.label"
            variant="text"
            shape="square"
            :title="tool.label"
            :aria-label="tool.label"
            :aria-pressed="tool.active"
            :theme="tool.active ? 'primary' : 'default'"
            @mousedown.prevent
            @click="tool.run"
          >
            <t-icon v-if="tool.icon" :name="tool.icon" />
            <span v-else>{{ tool.text }}</span>
          </t-button>
        </div>
        <div v-if="editor.isActive('table')" class="format-bar">
          <t-button size="small" variant="text" @click="editor.chain().focus().addRowAfter().run()">插入行</t-button>
          <t-button size="small" variant="text" @click="editor.chain().focus().addColumnAfter().run()">插入列</t-button>
          <t-button size="small" variant="text" @click="removeRow">删除行</t-button>
          <t-button size="small" variant="text" @click="editor.chain().focus().deleteColumn().run()">删除列</t-button>
          <t-button size="small" theme="danger" variant="text" @click="editor.chain().focus().deleteTable().run()"
            >删除表格</t-button
          >
        </div>
        <EditorContent :editor="editor" class="visual" />
      </template>
      <template v-else-if="mode === 'markdown'">
        <div class="format-bar">
          <t-button variant="text" @mousedown.prevent @click="openLink(true)">
            <template #icon><t-icon name="image" /></template>插入图片
          </t-button>
        </div>
        <div class="source-layout">
          <textarea
            ref="source"
            v-model="markdown"
            class="source"
            aria-label="Markdown 源码"
            placeholder="在此输入 Markdown 正文…"
            spellcheck="false"
            @paste="pasteImage"
          />
          <WikiMarkdown class="rendered" :source="markdown" preview />
        </div>
      </template>
      <WikiMarkdown v-else-if="mode === 'preview'" class="rendered" :source="markdown" preview />
      <t-loading v-else />
    </div>
    <div class="editor-note">
      <span>{{
        mode === 'rich'
          ? '可使用 Markdown 快捷输入，如 ## 加空格创建二级标题。'
          : '支持标题、列表、链接、图片、表格和代码块。'
      }}</span>
      <span>{{ markdown.length }} 字符</span>
    </div>
    <WikiLinkDialog ref="linkDialog" @apply="applyLink" @unlink="editor?.chain().focus().unsetLink().run()" />
  </div>
</template>
<script setup lang="ts">
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { StarterKit } from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { Image } from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import { Selection } from '@tiptap/pm/state'

const markdown = defineModel<string>({ required: true })
const mode = ref('rich')
const source = useTemplateRef('source')
const linkDialog = useTemplateRef('linkDialog')

function escapeAlt(text: string) {
  return text.replace(/[\r\n]+/g, ' ').replace(/[\\[\]]/g, '\\$&')
}

const editor = useEditor({
  extensions: [
    StarterKit.configure({ underline: false, link: { openOnClick: false, autolink: false } }),
    TableKit,
    Image.extend({
      renderMarkdown(node, helpers, context) {
        const attrs = { ...node.attrs, alt: escapeAlt(node.attrs?.alt ?? '') }
        return this.parent!({ ...node, attrs }, helpers, context)
      },
      parseMarkdown(token, helpers) {
        // Marked unescapes brackets in alt text but leaves paired backslashes intact.
        return this.parent!({ ...token, text: token.text?.replaceAll('\\\\', '\\') }, helpers)
      }
    }),
    Markdown
  ],
  content: markdown.value,
  contentType: 'markdown',
  editorProps: {
    attributes: { class: 'wiki-prose', role: 'textbox', 'aria-label': '文章正文', 'aria-multiline': 'true' },
    handlePaste: (_, event) => pasteImage(event),
    handleDrop(view, event) {
      const files = event.dataTransfer?.files
      if (!files?.length || view.dragging) return false
      const target = view.posAtCoords({ left: event.clientX, top: event.clientY })
      if (target) {
        const selection = Selection.near(view.state.doc.resolve(target.pos))
        view.dispatch(view.state.tr.setSelection(selection))
      }
      openLink(true, files)
      return true
    }
  },
  onUpdate({ editor }) {
    markdown.value = editor.getMarkdown()
  }
})
watch([markdown, mode], ([value, current]) => {
  const instance = editor.value
  if (current === 'rich' && instance && value !== instance.getMarkdown()) {
    instance.commands.setContent(value, { contentType: 'markdown', emitUpdate: false })
  }
})

function removeRow() {
  const instance = editor.value!
  const header = instance.isActive('tableHeader')
  const chain = instance.chain().focus().deleteRow()
  // Markdown tables require a header. Promote the next row instead of serializing an extra blank row.
  if (header) chain.toggleHeaderRow()
  chain.run()
}
function pasteImage(event: ClipboardEvent) {
  if (!event.clipboardData?.files.length) return false
  event.preventDefault()
  openLink(true, event.clipboardData.files)
  return true
}
function openLink(image: boolean, files?: FileList) {
  const field = source.value
  if (field) {
    const label = field.value.slice(field.selectionStart, field.selectionEnd)
    linkDialog.value?.open({ image, label, files })
    return
  }
  const instance = editor.value!
  const editing = !image && instance.isActive('link')
  if (editing) instance.commands.extendMarkRange('link')
  const { doc, selection } = instance.state
  const label = doc.textBetween(selection.from, selection.to)
  const href = editing ? instance.getAttributes('link').href : undefined
  linkDialog.value?.open({ image, label, href, files })
}
function applyLink(image: boolean, href: string, label: string) {
  const field = source.value
  if (field) {
    field.setRangeText(`![${escapeAlt(label)}](${href})`, field.selectionStart, field.selectionEnd, 'end')
    markdown.value = field.value
    field.focus()
    return
  }
  const chain = editor.value!.chain().focus()
  if (image) chain.setImage({ src: href, alt: label }).run()
  else chain.insertContent({ type: 'text', text: label || href, marks: [{ type: 'link', attrs: { href } }] }).run()
}
const tools = computed(() => {
  const e = editor.value!
  const edit = () => e.chain().focus()
  return [
    {
      label: '二级标题',
      text: 'H2',
      active: e.isActive('heading', { level: 2 }),
      run: () => edit().toggleHeading({ level: 2 }).run()
    },
    {
      label: '三级标题',
      text: 'H3',
      active: e.isActive('heading', { level: 3 }),
      run: () => edit().toggleHeading({ level: 3 }).run()
    },
    { label: '加粗', icon: 'textformat-bold', active: e.isActive('bold'), run: () => edit().toggleBold().run() },
    { label: '斜体', icon: 'textformat-italic', active: e.isActive('italic'), run: () => edit().toggleItalic().run() },
    {
      label: '删除线',
      icon: 'textformat-strikethrough',
      active: e.isActive('strike'),
      run: () => edit().toggleStrike().run()
    },
    {
      label: '无序列表',
      icon: 'root-list',
      active: e.isActive('bulletList'),
      run: () => edit().toggleBulletList().run()
    },
    {
      label: '有序列表',
      icon: 'list-numbered',
      active: e.isActive('orderedList'),
      run: () => edit().toggleOrderedList().run()
    },
    { label: '引用', icon: 'quote', active: e.isActive('blockquote'), run: () => edit().toggleBlockquote().run() },
    { label: '行内代码', icon: 'code', active: e.isActive('code'), run: () => edit().toggleCode().run() },
    { label: '代码块', icon: 'file-code', active: e.isActive('codeBlock'), run: () => edit().toggleCodeBlock().run() },
    { label: '链接', icon: 'link', active: e.isActive('link'), run: () => openLink(false) },
    { label: '图片', icon: 'image', run: () => openLink(true) },
    {
      label: '表格',
      icon: 'table',
      active: e.isActive('table'),
      run: () => edit().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
    },
    { label: '清除格式', icon: 'clear-formatting', run: () => edit().clearNodes().unsetAllMarks().run() },
    { label: '撤销', icon: 'rollback', run: () => edit().undo().run() },
    { label: '重做', icon: 'refresh', run: () => edit().redo().run() }
  ]
})
</script>

<style scoped>
.markdown-editor {
  margin-top: 22px;
}
.mode-row,
.editor-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.mode-row h2 {
  font: var(--td-font-title-medium);
  margin: 0;
}
.editor-frame {
  border-radius: var(--td-radius-medium);
  border: 1px solid var(--td-component-border);
  margin: 12px 0 6px;
  overflow: hidden;
}
.editor-frame:focus-within {
  border-color: var(--td-brand-color);
}
.format-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  padding: 6px;
  border-bottom: 1px solid var(--td-component-border);
  background: var(--td-bg-color-secondarycontainer);
}
.format-bar [aria-pressed='true'] {
  background: var(--td-brand-color-light);
}
.visual :deep(.tiptap),
.rendered,
.source {
  display: block;
  padding: 18px;
  min-height: 340px;
  max-height: 60vh;
  overflow: auto;
  outline: 0;
  min-width: 0;
}
.visual :deep(.tiptap > :first-child),
.rendered :deep(> :first-child) {
  margin-top: 0;
}
.visual :deep(.tiptap .selectedCell) {
  background: var(--td-brand-color-light);
}
.visual :deep(.tiptap .ProseMirror-selectednode) {
  outline: 2px solid var(--td-brand-color);
}
.source-layout {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.source {
  width: 100%;
  font: 14px/1.8 monospace;
  resize: vertical;
  border: 0;
  color: var(--td-text-color-primary);
  background: var(--td-bg-color-secondarycontainer);
  border-right: 1px solid var(--td-component-border);
}
.editor-note {
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
}
@media (max-width: 1150px) {
  .source-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .source {
    border-right: 0;
    border-bottom: 1px solid var(--td-component-border);
    min-height: 220px;
  }
  .source-layout .rendered {
    min-height: 140px;
  }
}
</style>
