const byId = id => document.getElementById(id);
const tool = byId('photo-tool');
const list = byId('photo-list');
const status = byId('photo-status');
const share = byId('share-photos');
const pasteTarget = byId('photo-paste-target');
const storageKey = 'brunnenweg.photos.v1';
const number = new Intl.NumberFormat(document.documentElement.lang);
let photos = [];
let nextId = 1;
let pending = 0;
let version = 0;
let queue = Promise.resolve();
let stored = true;

export const hasPhotos = () => photos.length > 0 || pending > 0;
export const photosSaved = () => stored && pending === 0;
export const finishPhotos = () => queue;
export const photoSnapshot = () => photos;

function supportsFileSharing() {
  if (!navigator.share || !navigator.canShare) return false;
  try {
    return navigator.canShare({ files: [new File([''], 'brunnenweg.jpg', { type: 'image/jpeg' })] });
  } catch {
    return false;
  }
}
const canShare = supportsFileSharing();

function updateControls() {
  byId('photo-export').hidden = !photos.length;
  share.hidden = !canShare || !photos.length;
  byId('photo-memory').hidden = stored || !photos.length;
  tool.dispatchEvent(new Event('photoschange', { bubbles: true }));
}

function persist() {
  try {
    if (photos.length) sessionStorage.setItem(storageKey, JSON.stringify(photos));
    else sessionStorage.removeItem(storageKey);
    stored = true;
  } catch {
    // After an edit, an older copy could reintroduce a removed photo on reload.
    try { sessionStorage.removeItem(storageKey); } catch {}
    stored = photos.length === 0;
  }
}

function addRow(photo) {
  const name = list.dataset.name.replace('{n}', number.format(photo.id));
  const row = document.createElement('li');
  row.dataset.id = photo.id;
  const image = new Image();
  image.src = photo.src;
  image.alt = '';
  image.width = 64;
  image.height = 64;
  const info = document.createElement('div');
  const label = document.createElement('strong');
  label.textContent = name;
  const size = document.createElement('small');
  size.textContent = photo.width + ' × ' + photo.height + ' px · ' + number.format(Math.ceil(photo.bytes / 1000)) + ' kB';
  const actions = document.createElement('div');
  actions.className = 'photo-row-actions';
  const download = document.createElement('a');
  download.href = photo.src;
  download.download = 'brunnenweg-' + photo.id + '.jpg';
  download.textContent = list.dataset.save;
  download.className = 'text-link';
  download.setAttribute('aria-label', name + ' · ' + list.dataset.save);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'text-link';
  remove.textContent = list.dataset.remove;
  remove.setAttribute('aria-label', name + ' · ' + list.dataset.remove);
  actions.append(download, remove);
  info.append(label, size, actions);
  row.append(image, info);
  list.append(row);
}

export function restorePhotos(transfer) {
  let records = transfer;
  if (!records) {
    try { records = JSON.parse(sessionStorage.getItem(storageKey)); } catch {}
  }
  photos = Array.isArray(records) ? records.filter(p => p && Number.isSafeInteger(p.id) &&
    p.id > 0 && p.width > 0 && p.height > 0 && p.bytes > 0 && typeof p.src === 'string' &&
    p.src.startsWith('data:image/jpeg;base64,')) : [];
  nextId = photos.reduce((max, photo) => Math.max(max, photo.id + 1), 1);
  list.replaceChildren();
  photos.forEach(addRow);
  if (transfer) persist();
  updateControls();
}

export function clearPhotos() {
  version++;
  pending = 0;
  queue = Promise.resolve();
  photos = [];
  nextId = 1;
  list.replaceChildren();
  pasteTarget.value = '';
  pasteTarget.hidden = true;
  status.textContent = '';
  delete tool.dataset.dragging;
  persist();
  updateControls();
}

function readable(file) {
  if (!file || !file.size) return false;
  return file.type ? file.type.startsWith('image/') && file.type !== 'image/svg+xml' :
    /\.(avif|gif|hei[cf]|jpe?g|png|tiff?|webp)$/i.test(file.name || '');
}

async function makeJPEG(file) {
  if (!readable(file)) throw new Error('Unsupported image');
  const original = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const image = new Image();
    image.src = original;
    await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.84));
    if (!jpeg) throw new Error('JPEG encoding failed');
    const src = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(jpeg);
    });
    return { width, height, bytes: jpeg.size, src };
  } finally {
    URL.revokeObjectURL(original);
    canvas.width = canvas.height = 0;
  }
}

function countMessage() {
  return photos.length === 1 ? status.dataset.one : status.dataset.ready.replace('{n}', number.format(photos.length));
}

function addFiles(files) {
  if (!files.length) return;
  const current = version;
  pending++;
  pasteTarget.hidden = true;
  status.textContent = status.dataset.loading;
  updateControls();
  // Decode one full-resolution image at a time, including across input methods.
  queue = queue.then(async () => {
    let failed = false;
    for (const file of files) {
      if (current !== version) return;
      try {
        const photo = await makeJPEG(file);
        if (current !== version) return;
        photo.id = nextId++;
        photos.push(photo);
        addRow(photo);
      } catch {
        failed = true;
      }
    }
    if (current !== version) return;
    pending--;
    persist();
    updateControls();
    status.textContent = failed ? status.dataset.error : pending ? status.dataset.loading : countMessage();
  });
}

for (const id of ['photo-file', 'photo-camera']) {
  byId(id).addEventListener('change', event => {
    addFiles(Array.from(event.target.files));
    event.target.value = '';
  });
}

list.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const row = button.closest('li');
  const focus = (row.nextElementSibling || row.previousElementSibling)?.querySelector('button') || byId('photo-file');
  photos = photos.filter(photo => photo.id !== Number(row.dataset.id));
  row.remove();
  persist();
  updateControls();
  status.textContent = countMessage();
  focus.focus();
});

document.addEventListener('paste', event => {
  const data = event.clipboardData;
  if (!data) return;
  // Rich text can carry both an image and text. Keep ordinary text pastes intact.
  if (event.target !== pasteTarget && event.target instanceof HTMLTextAreaElement && data.types.includes('text/plain')) return;
  const files = Array.from(data.files).filter(readable);
  if (!files.length) {
    for (const item of data.items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
  }
  if (files.length) {
    event.preventDefault();
    addFiles(files);
  } else if (event.target === pasteTarget) {
    event.preventDefault();
    status.textContent = status.dataset.empty;
  }
});

byId('paste-photo').addEventListener('click', async () => {
  const current = version;
  try {
    const items = await navigator.clipboard.read();
    const files = [];
    for (const item of items) {
      const type = item.types.find(type => type.startsWith('image/') && type !== 'image/svg+xml');
      if (type) files.push(await item.getType(type));
    }
    if (current !== version) return;
    if (files.length) return addFiles(files);
    status.textContent = status.dataset.empty;
  } catch {
    if (current !== version) return;
    status.textContent = status.dataset.paste;
  }
  pasteTarget.hidden = false;
  pasteTarget.focus();
});

for (const type of ['dragenter', 'dragover']) {
  tool.addEventListener(type, event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    tool.dataset.dragging = 'true';
  });
}
tool.addEventListener('dragleave', event => {
  if (!tool.contains(event.relatedTarget)) delete tool.dataset.dragging;
});
tool.addEventListener('drop', event => {
  event.preventDefault();
  delete tool.dataset.dragging;
  addFiles(Array.from(event.dataTransfer.files));
});

share.addEventListener('click', async () => {
  try {
    const files = photos.map(photo => {
      const base64 = photo.src.slice(photo.src.indexOf(',') + 1);
      const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
      return new File([bytes], 'brunnenweg-' + photo.id + '.jpg', { type: 'image/jpeg' });
    });
    if (!navigator.canShare({ files })) throw new Error('Cannot share this group of files');
    await navigator.share({ files });
  } catch (error) {
    if (error.name !== 'AbortError') status.textContent = status.dataset.failedShare;
  }
});
