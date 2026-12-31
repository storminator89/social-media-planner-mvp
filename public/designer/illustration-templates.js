import {template} from './artboard.js';
import {illustrations} from './illustration-index.js';
import {printBoard, printColors} from './illustration-layout.js';
import {editorialPrints} from './illustration-editorial.js';
import {posterPrints} from './illustration-posters.js';
import {retailPrint} from './illustration-retail.js';

const layouts = {
  ...editorialPrints,
  ...posterPrints,
  market: retailPrint,
  label: retailPrint,
  burst: retailPrint
};

export const illustrationTemplates = illustrations.map(entry => {
  const draw = layouts[entry.layout];
  return template(
    'motiv-' + entry.id,
    entry.title + ' · ' + entry.label,
    'Illustrationen',
    printColors(entry).bg,
    board => draw(printBoard(board, entry)),
    {
      tags: [entry.tags, entry.title, entry.sub, entry.brand, entry.hint, 'SVG Illustration Vektor'].join(
        ' '
      ),
      topic: entry.topic,
      ...(draw === retailPrint ? {retail: true} : {})
    }
  );
});
