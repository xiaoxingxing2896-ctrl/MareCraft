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
  link: ['[', '](https://)', '链接文字'],
  code: ['`', '`', '代码'],
};

const markdownPrefixes: Record<string, string> = {
  heading: '## ',
  list: '- ',
  quote: '> ',
};

function insertMarkdown(input: HTMLTextAreaElement, action: string): void {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  const format = markdownFormats[action];
  if (format) {
    const [before, after, placeholder] = format;
    const text = input.value.slice(start, end) || placeholder;
    input.setRangeText(before + text + after, start, end, 'end');
  } else {
    const prefix = markdownPrefixes[action];
    if (!prefix) return;
    const lineStart = input.value.lastIndexOf('\n', start - 1) + 1;
    input.setRangeText(prefix, lineStart, lineStart, 'end');
  }
  input.focus();
  input.dispatchEvent(new Event('input', { bubbles: true }));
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

  const previewButton = form.querySelector<HTMLButtonElement>('[data-wiki-preview-button]');
  form.querySelector<HTMLElement>('[data-md-toolbar]')?.addEventListener('click', (event) => {
    const button =
      event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-md-action]') : null;
    const input = form.querySelector<HTMLTextAreaElement>('textarea[name="body_md"]');
    if (!button || !input) return;
    insertMarkdown(input, button.dataset.mdAction ?? '');
  });
  previewButton?.addEventListener('click', async () => {
    showError(form, '');
    const bodyInput = form.querySelector<HTMLTextAreaElement>('textarea[name="body_md"]');
    const preview = form.querySelector<HTMLElement>('[data-wiki-preview]');
    if (!bodyInput || !preview) return;
    try {
      const response = await fetch('/api/wiki/preview', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'x-csrf-token': csrfToken(form),
        },
        body: JSON.stringify({ bodyMd: bodyInput.value }),
      });
      const data = (await response.json().catch(() => null)) as {
        html?: string;
        error?: { message?: string };
      } | null;
      if (!response.ok || typeof data?.html !== 'string') {
        throw new Error(data?.error?.message ?? '预览失败，请稍后重试。');
      }
      preview.innerHTML = data.html;
      preview.hidden = false;
      preview.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (error) {
      showError(form, error instanceof Error ? error.message : '预览失败，请稍后重试。');
    }
  });
}

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-wiki-confirm]')) {
  form.addEventListener('submit', (event) => {
    if (!window.confirm('确定执行这个操作？此操作可能无法撤销。')) event.preventDefault();
  });
}

export {};
