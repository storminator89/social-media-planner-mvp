// Product examples shared by campaign tiles, circulars and exact-name CSV
// matching. The low-price reference is deliberately never inferred.
export const seasonStock = [
  ['stollen', 'Christstollen', '500 g mit Marzipan', '9,99 €', '7,49 €', '14,98 €/kg'],
  ['bunny', 'Schokohase', 'Vollmilch · 150 g', '4,49 €', '2,99 €', '19,93 €/kg'],
  ['krapfen', 'Berliner', '2 Stück mit Füllung', '3,80 €', '2,80 €'],
  ['pumpkin', 'Schnitzkürbis', 'Groß · je Stück', '6,99 €', '4,99 €'],
  ['sorbet', 'Zwei Kugeln', 'In der Waffel', '3,60 €', '2,50 €'],
  ['tulips', 'Frische Tulpen', '12 Stiele · je Bund', '12,90 €', '8,90 €'],
  ['apples', 'Elstar-Äpfel', '2 kg · aus der Region', '5,99 €', '3,99 €', '2,00 €/kg'],
  ['cinnamonstars', 'Zimtsterne', '200 g', '3,99 €', '2,99 €', '14,95 €/kg'],
  ['gingerbread', 'Lebkuchen', '300 g', '5,49 €', '3,99 €', '13,30 €/kg'],
  ['braid', 'Hefezopf', '450 g', '4,49 €', '3,49 €', '7,76 €/kg'],
  ['chocoeggs', 'Schokoeier', '200 g', '3,69 €', '2,79 €', '13,95 €/kg'],
  ['lemonade', 'Orangenlimonade', '0,5 l', '1,49 €', '0,99 €', '1,98 €/l'],
  ['crisps', 'Paprikachips', '150 g', '2,19 €', '1,49 €', '9,93 €/kg'],
  ['cupcake', 'Grusel-Cupcake', 'pro Stück', '2,99 €', '1,99 €'],
  ['sweets', 'Fruchtbonbons', '300 g', '2,99 €', '1,99 €', '6,63 €/kg'],
  ['melon', 'Wassermelone', 'pro kg', '1,99 €', '1,29 €'],
  ['asparagus', 'Grüner Spargel', '500 g', '5,99 €', '3,99 €', '7,98 €/kg'],
  ['squash', 'Hokkaido', 'pro kg', '2,49 €', '1,79 €'],
  ['mushrooms', 'Champignons', '250 g', '2,49 €', '1,79 €', '7,16 €/kg']
].map(([key, name, unit, old, price, base = '']) => ({source: 'art:' + key, name, unit, old, price, base}));
export const seasonalProduct = key => seasonStock.find(p => p.source === 'art:' + key);
