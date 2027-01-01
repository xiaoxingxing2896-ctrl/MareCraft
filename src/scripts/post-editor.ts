const MAX_PHOTOS = 12;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const previewUrls = new WeakMap<HTMLFormElement, string[]>();

function formElement<T extends Element>(form: HTMLFormElement, selector: string): T | null {
  return form.querySelector<T>(selector);
}

function setFormError(form: HTMLFormElement, message: string): void {
  const error = formElement<HTMLElement>(form, '[data-form-error]');
  if (!error) return;
  error.textContent = message;
  error.hidden = message.length === 0;
}

function setFormStatus(form: HTMLFormElement, message: string): void {
  const status = formElement<HTMLElement>(form, '[data-photo-status]');
  if (status) status.textContent = message;
}

function csrfToken(form: HTMLFormElement): string {
  return formElement<HTMLInputElement>(form, 'input[name="csrfToken"]')?.value ?? '';
}

function setBusy(form: HTMLFormElement, busy: boolean): void {
  for (const button of form.querySelectorAll<HTMLButtonElement>('button[type="submit"]')) {
    button.disabled = busy;
  }
}

function readableSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function clearPreview(form: HTMLFormElement): void {
  const urls = previewUrls.get(form) ?? [];
  for (const url of urls) URL.revokeObjectURL(url);
  previewUrls.set(form, []);
  const preview = formElement<HTMLElement>(form, '[data-photo-preview]');
  if (preview) {
    preview.replaceChildren();
    preview.hidden = true;
  }
}

function validateSelectedFiles(form: HTMLFormElement, files: File[]): string | null {
  const existing = Number(form.dataset.existingCount ?? '0');
  if (files.length > 1) return '每次只能上传一张图片。';
  if (existing + files.length > MAX_PHOTOS) return `每篇帖子最多 ${MAX_PHOTOS} 张图片。`;
  for (const file of files) {
    if (file.size === 0) return '图片不能是空文件。';
    if (file.size > MAX_PHOTO_BYTES) return `每张图片不能超过 ${MAX_PHOTO_BYTES / 1024 / 1024} MB。`;
    if (file.type && !ALLOWED_TYPES.has(file.type)) return '只接受 PNG、JPEG 或 WebP 图片。';
  }
  return null;
}

function renderPreview(form: HTMLFormElement, files: File[]): void {
  clearPreview(form);
  const preview = formElement<HTMLElement>(form, '[data-photo-preview]');
  if (!preview) return;
  if (files.length === 0) {
    preview.hidden = true;
    return;
  }
  const urls: string[] = [];
  for (const file of files) {
    const url = URL.createObjectURL(file);
    urls.push(url);
    const figure = document.createElement('figure');
    figure.className = 'photo-preview-item';
    const image = document.createElement('img');
    image.src = url;
    image.alt = `待上传预览：${file.name}`;
    image.loading = 'lazy';
    const caption = document.createElement('figcaption');
    caption.textContent = `${file.name} · ${readableSize(file.size)}`;
    figure.append(image, caption);
    preview.append(figure);
  }
  previewUrls.set(form, urls);
  preview.hidden = false;
}

function sendForm(
  form: HTMLFormElement,
  method: string,
  url: string,
  formData: FormData,
): Promise<{ post?: { id?: string }; [key: string]: unknown }> {
  type ApiBody = { error?: { message?: string; fields?: Record<string, string> }; post?: { id?: string } };
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('x-csrf-token', csrfToken(form));
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        setFormStatus(form, `正在上传图片：${Math.round((event.loaded / event.total) * 100)}%`);
      } else {
        setFormStatus(form, '正在保存…');
      }
    };
    xhr.onload = () => {
      let body: ApiBody | null = null;
      try {
        body = JSON.parse(xhr.responseText) as ApiBody;
      } catch {
        body = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve((body ?? {}) as { post?: { id?: string }; [key: string]: unknown });
        return;
      }
      const fieldMessage = body?.error?.fields ? Object.values(body.error.fields).filter(Boolean).join(' ') : '';
      const message = [body?.error?.message ?? '操作没有成功，请稍后重试。', fieldMessage]
        .filter(Boolean)
        .join(' ');
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error('网络错误，上传没有完成，请重试。'));
    xhr.send(formData);
  });
}

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-post-editor]')) {
  const mode = form.dataset.mode ?? 'create';
  const fileInput = formElement<HTMLInputElement>(form, '[data-photo-input]');

  fileInput?.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []);
    const message = validateSelectedFiles(form, files);
    if (message) {
      setFormError(form, message);
      fileInput.value = '';
      setFormStatus(form, '');
      clearPreview(form);
      return;
    }
    setFormError(form, '');
    renderPreview(form, files);
    setFormStatus(
      form,
      files.length === 0 ? '' : `已选择 ${files.length} 张图片，提交后开始上传。`,
    );
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setFormError(form, '');
    const files = Array.from(fileInput?.files ?? []);
    if (mode !== 'update') {
      const message = validateSelectedFiles(form, files);
      if (message) {
        setFormError(form, message);
        setFormStatus(form, '');
        return;
      }
      if (mode === 'append' && files.length === 0) {
        setFormError(form, '请至少选择一张图片。');
        setFormStatus(form, '');
        return;
      }
    }

    const formData = new FormData(form);
    const method = mode === 'update' ? 'PATCH' : 'POST';
    setBusy(form, true);
    setFormStatus(form, mode === 'update' ? '正在保存…' : '正在上传…');
    try {
      const result = await sendForm(form, method, form.action, formData);
      const successUrl =
        mode === 'create' && result.post?.id
          ? `/history/${encodeURIComponent(result.post.id)}`
          : form.dataset.successUrl;
      if (successUrl) window.location.assign(successUrl);
      else window.location.reload();
    } catch (error) {
      setBusy(form, false);
      setFormStatus(form, '');
      setFormError(form, error instanceof Error ? error.message : '操作失败，请稍后重试。');
    }
  });
}

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-photo-delete]')) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!window.confirm('删除这张图片？删除后它将不再出现在记录中。')) return;
    setBusy(form, true);
    try {
      const response = await fetch(form.action, {
        method: 'DELETE',
        headers: { accept: 'application/json', 'x-csrf-token': csrfToken(form) },
      });
      type DeleteBody = { error?: { message?: string } };
      let body: DeleteBody | null = null;
      try {
        body = (await response.json()) as DeleteBody;
      } catch {
        body = null;
      }
      if (!response.ok) throw new Error(body?.error?.message ?? '删除失败，请稍后重试。');
      window.location.assign(form.dataset.successUrl ?? window.location.href);
    } catch (error) {
      setBusy(form, false);
      window.alert(error instanceof Error ? error.message : '删除失败，请稍后重试。');
    }
  });
}

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-post-delete]')) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!window.confirm('删除整篇建设记录及其全部图片？此操作不可撤销。')) return;
    setBusy(form, true);
    try {
      const response = await fetch(form.action, {
        method: 'DELETE',
        headers: { accept: 'application/json', 'x-csrf-token': csrfToken(form) },
      });
      type DeleteBody = { error?: { message?: string } };
      let body: DeleteBody | null = null;
      try {
        body = (await response.json()) as DeleteBody;
      } catch {
        body = null;
      }
      if (!response.ok) throw new Error(body?.error?.message ?? '删除失败，请稍后重试。');
      window.location.assign(form.dataset.successUrl ?? '/history');
    } catch (error) {
      setBusy(form, false);
      window.alert(error instanceof Error ? error.message : '删除失败，请稍后重试。');
    }
  });
}

export {};
