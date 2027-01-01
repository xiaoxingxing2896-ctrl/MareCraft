const gallery = document.querySelector<HTMLElement>('[data-gallery]');
const dialog = document.querySelector<HTMLDialogElement>('#lightbox');
const image = document.querySelector<HTMLImageElement>('#lightbox-image');
const caption = document.querySelector<HTMLElement>('#lightbox-caption');
const closeButton = document.querySelector<HTMLButtonElement>('#lightbox-close');
const prevButton = document.querySelector<HTMLButtonElement>('#lightbox-prev');
const nextButton = document.querySelector<HTMLButtonElement>('#lightbox-next');

if (gallery && dialog && image) {
  const links = Array.from(gallery.querySelectorAll<HTMLAnchorElement>('a[data-photo-index]'));
  let current = 0;

  function showPhoto(index: number): void {
    if (links.length === 0) return;
    if (!image) return;
    current = (index + links.length) % links.length;
    const link = links[current];
    image.src = link.dataset.photoUrl ?? link.href;
    image.alt = link.dataset.photoAlt ?? '';
    if (caption) {
      caption.textContent = `${current + 1} / ${links.length} · ${link.dataset.photoAlt ?? ''}`;
    }
  }

  for (const [index, link] of links.entries()) {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      showPhoto(index);
      dialog.showModal();
    });
  }

  closeButton?.addEventListener('click', () => dialog.close());
  prevButton?.addEventListener('click', () => showPhoto(current - 1));
  nextButton?.addEventListener('click', () => showPhoto(current + 1));
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showPhoto(current - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      showPhoto(current + 1);
    }
  });
}
