import {
  MAX_TILE_BYTES,
  TILE_DIMENSION,
  parseTileFilename,
  type TileLayer,
} from '../lib/tile-validation';

interface TileMeta {
  layer: TileLayer;
  x: number;
  z: number;
  etag: string;
}

const uploadForm = document.querySelector<HTMLFormElement>('[data-tile-upload-form]');
if (uploadForm) {
  const fileInput = uploadForm.querySelector<HTMLInputElement>('[data-tile-file]');
  const layerSelect = uploadForm.querySelector<HTMLSelectElement>('[data-tile-layer]');
  const preview = uploadForm.querySelector<HTMLElement>('[data-tile-preview]');
  const previewImage = uploadForm.querySelector<HTMLImageElement>('[data-tile-preview-image]');
  const previewName = uploadForm.querySelector<HTMLElement>('[data-tile-preview-name]');
  const previewCoords = uploadForm.querySelector<HTMLElement>('[data-tile-preview-coords]');
  const previewDimensions = uploadForm.querySelector<HTMLElement>('[data-tile-preview-dimensions]');
  const previewAction = uploadForm.querySelector<HTMLElement>('[data-tile-preview-action]');
  const expectedInput = uploadForm.querySelector<HTMLInputElement>('[data-tile-expected-etag]');
  const xInput = uploadForm.querySelector<HTMLInputElement>('[data-tile-x]');
  const zInput = uploadForm.querySelector<HTMLInputElement>('[data-tile-z]');
  const errorBox = uploadForm.querySelector<HTMLElement>('[data-tile-local-error]');
  const noticeBox = uploadForm.querySelector<HTMLElement>('[data-tile-local-notice]');
  const submitButton = uploadForm.querySelector<HTMLButtonElement>('[data-tile-submit]');

  let tiles: TileMeta[] = [];
  try {
    const parsed = JSON.parse(uploadForm.dataset.tiles ?? '[]');
    if (Array.isArray(parsed)) tiles = parsed as TileMeta[];
  } catch {
    tiles = [];
  }

  let objectUrl: string | null = null;
  let refreshToken = 0;

  const setHidden = (element: HTMLElement | null, hidden: boolean) => {
    if (element) element.hidden = hidden;
  };
  const setText = (element: HTMLElement | null, text: string) => {
    if (element) element.textContent = text;
  };
  const showError = (message: string) => {
    setText(errorBox, message);
    setHidden(errorBox, false);
  };
  const showNotice = (message: string) => {
    setText(noticeBox, message);
    setHidden(noticeBox, false);
  };
  const clearMessages = () => {
    setHidden(errorBox, true);
    setHidden(noticeBox, true);
    setText(errorBox, '');
    setText(noticeBox, '');
  };
  const resetPreview = () => {
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = '上传瓦片';
    }
    if (expectedInput) expectedInput.value = '';
    if (xInput) xInput.value = '';
    if (zInput) zInput.value = '';
    setHidden(preview, true);
    clearMessages();
    if (previewImage) previewImage.removeAttribute('src');
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  };

  const decode = (url: string) =>
    new Promise<{ width: number; height: number }>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => reject(new Error('decode failed'));
      image.src = url;
    });

  const inspectFile = async () => {
    const token = ++refreshToken;
    clearMessages();
    setHidden(preview, true);
    if (expectedInput) expectedInput.value = '';
    if (xInput) xInput.value = '';
    if (zInput) zInput.value = '';
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = '上传瓦片';
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    const file = fileInput?.files?.[0];
    if (!file) return;
    if (file.size === 0) {
      showError('瓦片文件不能为空。');
      return;
    }
    if (file.size > MAX_TILE_BYTES) {
      showError('瓦片文件不能超过 8 MB。');
      return;
    }
    const parsed = parseTileFilename(file.name);
    if (!parsed) {
      showError('文件名必须为 x<X>_z<Z>.png（支持负数），且坐标在合法范围内。');
      return;
    }
    if (!layerSelect) return;
    const layer = layerSelect.value === 'overlay' ? 'overlay' : 'base';
    const existing = tiles.find(
      (tile) => tile.layer === layer && tile.x === parsed.x && tile.z === parsed.z,
    );

    objectUrl = URL.createObjectURL(file);
    if (previewImage) {
      previewImage.src = objectUrl;
      previewImage.alt = `${file.name} 的本地预览`;
    }
    setText(previewName, file.name);
    setText(previewCoords, `x ${parsed.x} / z ${parsed.z}`);
    setText(previewAction, existing ? '将替换已有同层瓦片' : '将新增瓦片');
    setHidden(preview, false);
    showNotice(existing ? '已找到同坐标、同层级的瓦片；提交时将携带当前 ETag 防止并发覆盖。' : '当前坐标与层级尚无同层瓦片，将新增。');

    const url = objectUrl;
    try {
      const dimensions = await decode(url);
      if (token !== refreshToken) return;
      setText(previewDimensions, `${dimensions.width} × ${dimensions.height}`);
      if (dimensions.width !== TILE_DIMENSION || dimensions.height !== TILE_DIMENSION) {
        showError(`瓦片尺寸必须为 ${TILE_DIMENSION}×${TILE_DIMENSION}，当前为 ${dimensions.width}×${dimensions.height}。`);
        return;
      }
    } catch {
      if (token !== refreshToken) return;
      showError('浏览器无法解码这张图片，请确认它是结构合法的 PNG。');
      return;
    }
    if (token !== refreshToken) return;
    if (expectedInput) expectedInput.value = existing?.etag ?? '';
    if (xInput) xInput.value = String(parsed.x);
    if (zInput) zInput.value = String(parsed.z);
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = existing ? '替换瓦片' : '上传瓦片';
    }
  };

  resetPreview();
  fileInput?.addEventListener('change', () => {
    void inspectFile();
  });
  layerSelect?.addEventListener('change', () => {
    if (fileInput?.files?.[0]) void inspectFile();
  });
  uploadForm.addEventListener('reset', () => {
    refreshToken += 1;
    resetPreview();
  });
  window.addEventListener('pagehide', () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  });
}

const deleteForms = document.querySelectorAll<HTMLFormElement>('[data-tile-delete-form]');
for (const form of deleteForms) {
  form.addEventListener('submit', (event) => {
    const label = form.dataset.tileDeleteLabel ?? '这张瓦片';
    if (!window.confirm(`确定删除 ${label}？此操作不可撤销。`)) {
      event.preventDefault();
      return;
    }
    const confirmInput = form.querySelector<HTMLInputElement>('[data-tile-delete-confirm]');
    if (confirmInput) confirmInput.value = '1';
  });
}
