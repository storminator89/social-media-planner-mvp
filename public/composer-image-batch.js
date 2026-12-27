import {PLANNER_IMAGE_BYTES} from './data-client/planner-targets.mjs';

export function validateImageFile(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file?.type))
    throw Error('Bitte wähle ein JPG-, PNG- oder WebP-Bild.');
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > PLANNER_IMAGE_BYTES)
    throw Error('Bitte wähle ein Bild mit höchstens 8 MiB.');
}

function fileError(file, error) {
  return Error(`${file?.name || 'Bild'}: ${error.message || 'Dieses Bild konnte nicht geladen werden.'}`);
}

export function validateImageBatch(files, count) {
  if (!Array.isArray(files) || !files.length || !Number.isInteger(count) || count < 0 || count + files.length > 10)
    throw Error('Ein Beitrag erlaubt höchstens 10 Bilder.');
  for (const file of files) {
    try {
      validateImageFile(file);
    } catch (error) {
      throw fileError(file, error);
    }
  }
}

// FileReader and Image expose separate event sources. Both need cleanup
// when the dialog closes, the selection changes or a decoder stalls.
function awaitMedia(node, {start, stop, timeout, failure}, {signal, runtime}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, interrupt = false) => {
      if (settled) return;
      settled = true;
      runtime.clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      node.onload = node.onerror = node.onabort = null;
      if (interrupt) {
        try {
          stop();
        } catch {
          /* Already detached from the browser. */
        }
      }
      if (error) reject(error);
      else resolve();
    };
    const cancel = () => finish(Error('Dateiauswahl wurde abgebrochen.'), true);
    const timer = runtime.setTimeout(() => finish(Error(timeout), true), 15000);
    if (signal?.aborted) return cancel();
    signal?.addEventListener('abort', cancel, {once: true});
    node.onload = () => finish();
    node.onerror = () => finish(Error(failure), true);
    node.onabort = () => finish(Error('Dateiauswahl wurde abgebrochen.'));
    try {
      start();
    } catch (error) {
      finish(error, true);
    }
  });
}

function validDimensions({naturalWidth: width, naturalHeight: height}) {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0 &&
    width <= 16384 &&
    height <= 16384 &&
    width * height <= 40_000_000
  );
}

export async function decodeComposerImage(file, {current = () => true, signal, runtime = globalThis} = {}) {
  const reader = new runtime.FileReader();
  await awaitMedia(
    reader,
    {
      start: () => reader.readAsDataURL(file),
      stop: () => reader.abort?.(),
      timeout: 'Das Bild konnte nicht rechtzeitig gelesen werden.',
      failure: 'Das Bild konnte nicht gelesen werden.'
    },
    {runtime, signal}
  );
  if (!current() || signal?.aborted) return null;
  const dataUrl = reader.result;
  const image = new runtime.Image();
  await awaitMedia(
    image,
    {
      start: () => {
        image.src = dataUrl;
      },
      stop: () => {
        image.src = '';
      },
      timeout: 'Das Bild konnte nicht rechtzeitig geladen werden.',
      failure: 'Dieses Bild konnte nicht geladen werden.'
    },
    {runtime, signal}
  );
  if (!current() || signal?.aborted) return null;
  if (!validDimensions(image)) {
    image.src = '';
    throw Error('Dieses Bild ist zu groß oder kann nicht gelesen werden.');
  }
  return {dataUrl, name: file.name, type: file.type, alt: ''};
}

// Validate the entire selection before reading bytes. Never upload or apply
// part of a batch, and decode only one file at a time.
export async function prepareImageBatch(
  files,
  {count, current = () => true, decode = decodeComposerImage, signal}
) {
  const selected = Array.from(files || []);
  validateImageBatch(selected, count);
  const items = [];
  for (const file of selected) {
    if (!current() || signal?.aborted) return null;
    try {
      const item = await decode(file, {current, signal});
      if (!item || !current() || signal?.aborted) return null;
      items.push(item);
    } catch (error) {
      if (!current() || signal?.aborted) return null;
      throw fileError(file, error);
    }
  }
  return items;
}
