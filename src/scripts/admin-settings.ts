function csrfToken(form: HTMLFormElement): string {
  return form.querySelector<HTMLInputElement>('input[name="csrfToken"]')?.value ?? '';
}

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-site-settings-form]')) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const error = form.querySelector<HTMLElement>('[data-settings-error]');
    if (error) {
      error.textContent = '';
      error.hidden = true;
    }
    if (submit) submit.disabled = true;
    const fields = Object.fromEntries(new FormData(form).entries());
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'x-csrf-token': csrfToken(form),
        },
        body: JSON.stringify(fields),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string; fields?: Record<string, string> };
      } | null;
      if (!response.ok) {
        const details = body?.error?.fields ? Object.values(body.error.fields) : [];
        if (error) {
          error.textContent = [body?.error?.message ?? '保存失败，请稍后重试。', ...details]
            .filter(Boolean)
            .join(' ');
          error.hidden = false;
        }
        return;
      }
      window.location.assign('/admin/settings?saved=1');
    } catch {
      if (error) {
        error.textContent = '网络错误，配置没有保存；当前输入仍保留。';
        error.hidden = false;
      }
    } finally {
      if (submit) submit.disabled = false;
    }
  });
}

export {};
