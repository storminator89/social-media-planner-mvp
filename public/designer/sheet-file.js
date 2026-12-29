import {excelWorkbook} from './excel-reader.js';
import {sheetLimit} from './sheet-table.js';
import {btn, popup} from './ui.js';

async function chooseSheet(root, names) {
  if (names.length === 1) return 0;
  if (!root.isConnected) return null;
  const modal = popup(
    root,
    'Tabellenblatt wählen',
    `<div class="gd-pop-body gd-book-sheets">${names.map((name, i) => btn('load-sheet', 'table', name, 'gd-outline', String(i))).join('')}</div>`,
    'gd-book'
  );
  modal.addEventListener('click', e => {
    const button = e.target.closest('[data-gd="load-sheet"]');
    if (button) modal.close(button.dataset.value);
  });
  return new Promise(resolve => {
    modal.onclose = () => resolve(modal.returnValue === '' ? null : Number(modal.returnValue));
  });
}

// Parsing stays local. Only values used in finished designs are saved.
export async function sheetFile(root, file) {
  try {
    if (/\.xlsx$/i.test(file.name)) {
      const book = await excelWorkbook(file);
      const index = await chooseSheet(root, book.names);
      if (index === null) return null;
      return await book.read(index);
    }
    if (/\.(?:xls|xlsm|xlsb|ods)$/i.test(file.name)) throw Error('Bitte als XLSX oder CSV speichern.');
    if (file.size <= sheetLimit * 4) {
      const text = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer());
      if (text.length <= sheetLimit) return text;
    }
    throw Error('Bitte eine Datei mit maximal 64.000 Zeichen wählen.');
  } catch (error) {
    if (error?.constructor === Error) throw error;
    throw Error('Bitte eine gültige XLSX-Datei oder eine Tabelle in UTF-8 wählen.');
  }
}
