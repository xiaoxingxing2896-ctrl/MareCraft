function fallbackCopy(text: string): boolean {
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.top = '-1000px';
  document.body.appendChild(helper);
  helper.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  helper.remove();
  return ok;
}

async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back for browsers or contexts that block the Clipboard API.
    }
  }
  return fallbackCopy(text);
}

let resetTimer: number | undefined;

for (const button of document.querySelectorAll<HTMLElement>('[data-copy-address]')) {
  button.addEventListener('click', async () => {
    const address = button.dataset.copyAddress;
    if (!address) return;
    const ok = await copyText(address);
    for (const label of document.querySelectorAll<HTMLElement>('[data-copy-label]')) {
      if (label.closest('[data-copy-address]') === button) {
        label.textContent = ok ? '已复制' : '复制失败';
      }
    }
    button.dataset.copyState = ok ? 'copied' : 'failed';
    const status = document.querySelector<HTMLElement>('[data-copy-status]');
    if (status) {
      status.textContent = ok ? `已复制服务器地址：${address}` : '复制失败，请手动选择地址复制。';
      status.hidden = false;
    }
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      for (const label of document.querySelectorAll<HTMLElement>('[data-copy-label]')) {
        if (label.closest('[data-copy-address]') === button) label.textContent = '复制';
      }
      delete button.dataset.copyState;
      if (status) {
        status.hidden = true;
        status.textContent = '';
      }
    }, 2400);
  });
}
