import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chartIssue,
  chartNumber,
  chartLimits,
  chartTypes,
  inspectDesign
} from '../../modules/workflows/design-model.mjs';
import {designFormats} from '../../modules/workflows/design-formats.mjs';
import {newDesign, templateById, resizeDesign} from '../../public/designer/templates.js';
import {tableTemplates} from '../../public/designer/templates-tables.js';
import {chartTemplates} from '../../public/designer/templates-charts.js';
import {
  chartDefaults,
  chartRows,
  chartValues,
  editRows,
  sortCells,
  pasteCells,
  dataSeries,
  totalLabel
} from '../../public/designer/chart-data.js';
import {chartCaption} from '../../public/designer/chart-captions.js';
import {styleCatalog} from '../../public/designer/style-catalog.js';
import {styledPage} from '../../public/designer/style-engine.js';
import {layerStyle, applyStyle} from '../../public/designer/styling.js';
import {searchTemplates, templatePreferences} from '../../public/designer/template-search.js';
import {editorState} from '../../public/designer/state.js';
const doc = id => newDesign(templateById(id));
const graph = page => page.layers.find(l => l.type === 'chart');
const create = () => doc('table-market');

test('German labels and optional units stay distinct from geometry', () => {
  for (const [text, expected] of [
    ['−2,5 kg', -2.5],
    ['1.288,04 €', 1288.04],
    ['+10%', 10],
    ['0', 0],
    ['£ 20.25', 20.25],
    ['42 km/h', 42]
  ])
    assert.equal(chartNumber(text), expected);
  for (const malformed of [
    '',
    'not numeric',
    '1e55',
    '-',
    'NaN',
    '€ 18 $',
    '12:00',
    '1,000.00',
    '1€ + 2€',
    '=A2*B3',
    '1'.repeat(43),
    {}
  ])
    assert.equal(chartNumber(malformed), null);
  const body = [
    ['a', '10,2 %'],
    ['b', '89,8 %']
  ];
  assert.equal(totalLabel(body, 100), '100 %');
  assert.equal(
    totalLabel(
      [
        ['a', '0,1 €'],
        ['b', '0,2 €']
      ],
      0.1 + 0.2
    ),
    '0,3 €'
  );
  assert.equal(
    totalLabel(
      [
        ['a', '4'],
        ['b', '8']
      ],
      12
    ),
    '12'
  );
});
test('tables keep literal text while charts reject ambiguous data and invalid shares', () => {
  const cells = chartRows('Tag;Umsatz\nFr;42,90 €\nSa;−20,00 €');
  const data = dataSeries({cells});
  assert.deepEqual(data.values, [[42.9], [-20]]);
  assert.equal(data.span, 62.9);
  for (const chart of ['bars', 'line', 'columns', 'area']) assert.equal(chartIssue({cells, chart}), '');
  for (const chart of ['pie', 'ring', 'stack']) {
    assert.match(chartIssue({cells, chart}), /negativ/);
    assert.match(
      chartIssue({
        cells: [
          ['a', 'b'],
          ['X', '0']
        ],
        chart
      }),
      /größer/
    );
    assert.match(
      chartIssue({
        cells: [
          ['a', 'b', 'c'],
          ['X', '2', '3']
        ],
        chart
      }),
      /zwei/
    );
    assert.match(chartIssue({cells: Array.from({length: 8}, (_, i) => ['X', String(i)]), chart}), /sechs/);
  }
  const text = chartRows('Tag\tZeit\nFr\t08:20\nSa\t=2+2');
  assert.equal(chartIssue({cells: text, chart: 'table'}), '');
  assert.equal(text[2][1], '=2+2');
  assert.match(chartIssue({cells: text, chart: 'line'}), /B2/);
  assert.match(chartIssue({chart: 'line', cells: chartRows('a;b\na;20 kg\nb;20 €')}), /Einheit/);
});
test('sheet paste extends only the selected cells, reports overflow and preserves input', () => {
  const old = [
    ['Tag', 'Preis'],
    ['Fr', '3 €']
  ];
  assert.deepEqual(pasteCells(old, 1, 1, '4 €\t8\n7 €\t12'), [
    ['Tag', 'Preis', ''],
    ['Fr', '4 €', '8'],
    ['', '7 €', '12']
  ]);
  assert.equal(old[1][1], '3 €');
  assert.deepEqual(chartRows('A;B;C\nM;1\nFr;2;3'), [
    ['A', 'B', 'C'],
    ['M', '1', ''],
    ['Fr', '2', '3']
  ]);
  assert.throws(() => pasteCells(old, 2, chartLimits.columns, 'too many'));
  assert.throws(() => chartRows('a;b\nx;' + 'a'.repeat(81)));
  assert.throws(() => chartRows('a;b\n' + 'Fr;1\n'.repeat(chartLimits.rows)));
});
test('row controls and numerical sorting follow the highlighted record', () => {
  const l = chartDefaults();
  l.emphasis = 4;
  const row = l.cells[4];
  editRows(l, 'up', 4);
  assert.equal(l.emphasis, 3);
  editRows(l, 'duplicate', 1);
  assert.equal(l.emphasis, 4);
  editRows(l, 'remove', 1);
  assert.equal(l.emphasis, 3);
  editRows(l, 'column');
  assert.equal(l.cells[0].length, 3);
  editRows(l, 'remove-col', 2);
  editRows(l, 'row');
  sortCells(l, 1, true);
  assert.equal(l.cells[1][1], '0');
  sortCells(l, 1, false);
  assert.equal(l.cells[1][1], '72');
  assert.equal(l.cells[l.emphasis], row);
  editRows(l, 'remove', l.emphasis);
  assert.equal(l.emphasis, 0);
  assert.throws(() => editRows(l, 'remove-col', 1));
  assert.equal(chartIssue(l), '');
});
test('all data templates and chart types fit the document model at every built-in size', () => {
  const cards = [...tableTemplates, ...chartTemplates];
  assert.equal(cards.length, 14);
  const seen = new Set();
  for (const t of cards)
    for (const size of designFormats) {
      const data = newDesign(t, size),
        item = graph(data.pages[0]);
      inspectDesign(data);
      seen.add(item.chart);
      assert.ok(
        item.x >= 0 && item.y >= 0 && item.x + item.w <= size.width + 1 && item.y + item.h <= size.height + 1
      );
    }
  assert.deepEqual(seen, new Set(Object.keys(chartTypes)));
  assert.ok(
    searchTemplates({size: create().size, category: 'Alle', query: 'Pistazie'}, templatePreferences()).some(
      t => t.id === 'chart-scoop'
    )
  );
});
test('saved chart data stays bounded and cannot introduce another asset or invalid rendering property', () => {
  const invalid = [
    {chart: 'unknown'},
    {cells: [['A', 'B'], ['x']]},
    {
      cells: [
        ['a', 'b'],
        ['k', 'absolute\nurl']
      ]
    },
    {labelScale: 0},
    {swatches: ['#aaa']},
    {paper: 'https://example.org/'},
    {font: 'remote'},
    {emphasis: 42},
    {legend: 'false'},
    {
      cells: [
        ['a', 'b'],
        ['x', {}]
      ]
    },
    {
      chart: 'ring',
      cells: [
        ['A', 'B'],
        ['x', '<span>123</span>']
      ]
    },
    {source: 'media:owner'}
  ];
  for (const changes of invalid) {
    const data = create();
    Object.assign(graph(data.pages[0]), changes);
    assert.throws(() => inspectDesign(data));
  }
});
test('style transfer, resizing and undo keep data, styles and source independent', () => {
  const data = create(),
    copy = structuredClone(data),
    a = graph(data.pages[0]);
  const source = graph(doc('chart-hit').pages[0]);
  const style = layerStyle(source);
  applyStyle(a, style);
  assert.equal(a.chart, 'table');
  assert.deepEqual(a.cells, graph(copy.pages[0]).cells);
  a.swatches[0] = '#222222';
  assert.notEqual(source.swatches[0], a.swatches[0]);
  const branded = styledPage(data.pages[0], styleCatalog[0]);
  assert.deepEqual(graph(branded).cells, a.cells);
  const next = resizeDesign(
    data,
    designFormats.find(s => s.id === 'instagram-story')
  );
  inspectDesign(next);
  assert.deepEqual(graph(next.pages[0]).cells, a.cells);
  const s = editorState({data}, 0),
    edits = chartValues(a);
  edits.cells[1][2] = '1,99 €';
  assert.notEqual(a.cells[1][2], edits.cells[1][2]);
  s.change(() => Object.assign(a, edits));
  s.travel('undo');
  assert.equal(graph(s.data.pages[0]).cells[1][2], '2,49 €');
});
test('growth and ranking follow edits without overwriting custom or locked captions', () => {
  const page = doc('chart-growth').pages[0],
    original = graph(page),
    edited = chartValues(original);
  edited.cells.at(-1)[1] = '1400';
  assert.equal(chartCaption(page, original, edited).text, '+ 75 %');
  edited.cells.at(-1)[1] = '400';
  assert.equal(chartCaption(page, original, edited).text, '− 50 %');
  edited.cells[1][1] = '0';
  assert.equal(chartCaption(page, original, edited).text, '–');
  const tag = page.layers.find(l => l.id === 'tag');
  assert.equal(tag.text, '+ 50 %');
  tag.locked = true;
  assert.equal(chartCaption(page, original, edited), null);
  tag.locked = false;
  tag.text = 'Danke!';
  assert.equal(chartCaption(page, original, edited), null);
  const ranking = doc('chart-hit').pages[0],
    after = chartValues(graph(ranking));
  editRows(after, 'row');
  assert.equal(chartCaption(ranking, graph(ranking), after).text, 'TOP 5');
});
