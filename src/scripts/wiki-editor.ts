function csrfToken(form: HTMLFormElement): string {
  return form.querySelector<HTMLInputElement>('input[name="csrfToken"]')?.value ?? '';
}

function showError(form: HTMLFormElement, message: string): void {
  const error = form.querySelector<HTMLElement>('[data-wiki-form-error]');
  if (!error) return;
  error.textContent = message;
  error.hidden = message.length === 0;
}

const markdownFormats: Record<string, [string, string, string]> = {
  bold: ['**', '**', '粗体文本'],
  italic: ['*', '*', '斜体文本'],
  strike: ['~~', '~~', '删除线文本'],
  link: ['[', '](https://)', '链接文字'],
  image: ['![', '](/media/wiki/)', '图片描述'],
  code: ['`', '`', '代码'],
};

const markdownPrefixes: Record<string, string> = {
  h1: '# ',
  h2: '## ',
  h3: '### ',
  quote: '> ',
  ul: '- ',
  ol: '1. ',
  task: '- [ ] ',
};

const markdownBlocks: Record<string, string> = {
  hr: '---',
  table: '| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |',
};

function prefixMarkdownLine(input: HTMLTextAreaElement, prefix: string, start: number, end: number): void {
  const value = input.value;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = value.indexOf('\n', start);
  const line = value.slice(lineStart, lineEnd === -1 ? value.length : lineEnd);
  const existing = prefix.startsWith('#') ? line.match(/^#{1,6}\s+/) : null;
  if (existing) {
    const removeLength = existing[0].length;
    input.setRangeText(prefix, lineStart, lineStart + removeLength, 'preserve');
    const delta = prefix.length - removeLength;
    input.selectionStart = Math.max(lineStart, start + delta);
    input.selectionEnd = Math.max(lineStart, end + delta);
    return;
  }
  input.setRangeText(prefix, lineStart, lineStart, 'preserve');
  input.selectionStart = start + prefix.length;
  input.selectionEnd = end + prefix.length;
}

function insertMarkdownBlock(input: HTMLTextAreaElement, block: string, start: number, end: number): void {
  const before = input.value.slice(0, start);
  const after = input.value.slice(end);
  const leading = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
  const trailing = after.length > 0 && !after.startsWith('\n') ? '\n' : '';
  input.setRangeText(`${leading}${block}${trailing}`, start, end, 'end');
}

function insertMarkdown(input: HTMLTextAreaElement, action: string): void {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  const selected = input.value.slice(start, end);
  const format = markdownFormats[action];
  if (format) {
    const [before, after, placeholder] = format;
    input.setRangeText(`${before}${selected || placeholder}${after}`, start, end, 'end');
  } else if (markdownPrefixes[action]) {
    prefixMarkdownLine(input, markdownPrefixes[action], start, end);
  } else if (action === 'codeblock') {
    insertMarkdownBlock(input, `\`\`\`\n${selected || '代码块'}\n\`\`\``, start, end);
  } else if (markdownBlocks[action]) {
    insertMarkdownBlock(input, markdownBlocks[action], start, end);
  } else {
    return;
  }
  input.focus();
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function setupMarkdownEditor(form: HTMLFormElement): void {
  const input = form.querySelector<HTMLTextAreaElement>('textarea[name="body_md"]');
  const editor = form.querySelector<HTMLElement>('[data-md-editor]');
  if (!input || !editor) return;

  const preview = editor.querySelector<HTMLElement>('[data-wiki-preview]');
  const lines = editor.querySelector<HTMLElement>('[data-md-lines]');
  const count = editor.querySelector<HTMLElement>('[data-md-count]');
  const toolbar = editor.querySelector<HTMLElement>('[data-md-toolbar]');
  const help = editor.querySelector<HTMLElement>('[data-md-help]');
  const helpButton = editor.querySelector<HTMLButtonElement>('[data-md-help-toggle]');
  const fullscreenButton = editor.querySelector<HTMLButtonElement>('[data-md-fullscreen]');
  const syncButton = editor.querySelector<HTMLButtonElement>('[data-md-scroll-sync]');
  const topButton = editor.querySelector<HTMLButtonElement>('[data-md-top]');
  const viewButtons = [...editor.querySelectorAll<HTMLButtonElement>('[data-md-view]')];

  let previewTimer: number | undefined;
  let previewController: AbortController | undefined;
  let syncEnabled = true;
  let syncing = false;

  const updateMeta = (): void => {
    if (lines) {
      const total = Math.max(1, input.value.split('\n').length);
      lines.textContent = Array.from({ length: total }, (_, index) => String(index + 1)).join('\n');
      lines.scrollTop = input.scrollTop;
    }
    if (count) count.textContent = String(input.value.length);
  };

  const renderPreview = async (): Promise<void> => {
    if (!preview) return;
    if (!input.value.trim()) {
      preview.innerHTML = '';
      const empty = document.createElement('p');
      empty.className = 'md-preview-empty';
      empty.textContent = '在左侧输入 Markdown，预览会显示在这里。';
      preview.append(empty);
      return;
    }
    previewController?.abort();
    const controller = new AbortController();
    previewController = controller;
    try {
      const response = await fetch('/api/wiki/preview', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'x-csrf-token': csrfToken(form),
        },
        body: JSON.stringify({ bodyMd: input.value }),
      });
      const data = (await response.json().catch(() => null)) as {
        html?: string;
        error?: { message?: string };
      } | null;
      if (!response.ok || typeof data?.html !== 'string') {
        throw new Error(data?.error?.message ?? '预览失败，请稍后重试。');
      }
      preview.innerHTML = data.html;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      preview.innerHTML = '';
      const failed = document.createElement('p');
      failed.className = 'md-preview-error';
      failed.textContent = error instanceof Error ? error.message : '预览失败，请稍后重试。';
      preview.append(failed);
    }
  };

  const schedulePreview = (): void => {
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => void renderPreview(), 260);
  };

  const syncScroll = (source: HTMLElement, target: HTMLElement): void => {
    if (!syncEnabled || syncing) return;
    const sourceRange = source.scrollHeight - source.clientHeight;
    const targetRange = target.scrollHeight - target.clientHeight;
    if (sourceRange <= 0 || targetRange <= 0) return;
    syncing = true;
    target.scrollTop = (source.scrollTop / sourceRange) * targetRange;
    window.setTimeout(() => {
      syncing = false;
    }, 80);
  };

  const setView = (view: string): void => {
    editor.dataset.view = view;
    for (const button of viewButtons) {
      const active = button.dataset.mdView === view;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  };

  const setFullscreen = (enabled: boolean): void => {
    editor.classList.toggle('is-fullscreen', enabled);
    fullscreenButton?.setAttribute('aria-pressed', String(enabled));
    if (fullscreenButton) fullscreenButton.title = enabled ? '退出全屏' : '全屏编辑';
    document.documentElement.classList.toggle('md-editor-lock', enabled);
    if (enabled) input.focus();
  };

  input.addEventListener('input', () => {
    updateMeta();
    schedulePreview();
  });

  input.addEventListener('scroll', () => {
    if (lines) lines.scrollTop = input.scrollTop;
    if (preview) syncScroll(input, preview);
  });

  preview?.addEventListener('scroll', () => {
    syncScroll(preview, input);
  });

  toolbar?.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const actionButton = target?.closest<HTMLButtonElement>('[data-md-action]');
    if (actionButton) {
      insertMarkdown(input, actionButton.dataset.mdAction ?? '');
      return;
    }
    const viewButton = target?.closest<HTMLButtonElement>('[data-md-view]');
    if (viewButton) setView(viewButton.dataset.mdView ?? 'split');
  });

  fullscreenButton?.addEventListener('click', () => {
    setFullscreen(!editor.classList.contains('is-fullscreen'));
  });

  helpButton?.addEventListener('click', () => {
    if (!help) return;
    const show = help.hidden;
    help.hidden = !show;
    helpButton.setAttribute('aria-expanded', String(show));
  });

  syncButton?.addEventListener('click', () => {
    syncEnabled = !syncEnabled;
    syncButton.textContent = syncEnabled ? '禁用滚动同步' : '启用滚动同步';
    syncButton.setAttribute('aria-pressed', String(syncEnabled));
  });

  topButton?.addEventListener('click', () => {
    input.scrollTop = 0;
    if (lines) lines.scrollTop = 0;
    if (preview) preview.scrollTop = 0;
    input.focus({ preventScroll: true });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && editor.classList.contains('is-fullscreen')) setFullscreen(false);
  });

  updateMeta();
  setView(editor.dataset.view ?? 'split');
  void renderPreview();
}

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-wiki-page-form]')) {
  const mode = form.dataset.mode ?? 'update';
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError(form, '');
    if (submit) submit.disabled = true;
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'x-csrf-token': csrfToken(form),
        },
        body: new FormData(form),
      });
      const body = (await response.json().catch(() => null)) as {
        page?: { slug?: string };
        error?: { message?: string; fields?: Record<string, string>; errors?: string[] };
      } | null;
      if (!response.ok) {
        const detail =
          body?.error?.errors?.join('；') ||
          Object.values(body?.error?.fields ?? {}).filter(Boolean).join(' ') ||
          '';
        const conflict = body?.error?.fields?.currentVersion
          ? `服务器当前为 v${body.error.fields.currentVersion}。请复制当前正文，刷新后合并再保存。`
          : '';
        showError(form, [body?.error?.message ?? '保存失败，请稍后重试。', detail, conflict].filter(Boolean).join(' '));
        return;
      }
      const slug = body?.page?.slug;
      if (slug) {
        window.location.assign(`/wiki/edit/${encodeURIComponent(slug)}?${mode === 'create' ? 'created' : 'saved'}=1`);
      } else {
        window.location.reload();
      }
    } catch {
      showError(form, '网络错误，页面没有保存；当前输入仍保留。');
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  setupMarkdownEditor(form);
}

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-wiki-confirm]')) {
  form.addEventListener('submit', (event) => {
    if (!window.confirm('确定执行这个操作？此操作可能无法撤销。')) event.preventDefault();
  });
}

export {};
