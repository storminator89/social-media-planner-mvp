import {designFonts, qrContrast} from '../workflows/design-model.mjs';
import {dataSeries, totalLabel} from './chart-data.js';

const contrast = bg => (qrContrast('#000000', bg) >= 4.58 ? '#11111e' : '#ffffff');
export function drawChart(ctx, layer) {
  const {w, h, ink, paper, font, labelScale, swatches, emphasis, chart, legend, numbers, cells, tableStyle} =
    layer;
  const short = Math.min(w, h),
    unit = short * 0.081;
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    function rect(x, y, width, height, color, r = 0, a = 1) {
      if (width <= 0 || height <= 0) return;
      ctx.save();
      ctx.globalAlpha *= a;
      ctx.fillStyle = color;
      if (r > 0) {
        ctx.beginPath();
        ctx.roundRect(x, y, width, height, Math.min(r, width / 2, height / 2));
        ctx.fill();
      } else ctx.fillRect(x, y, width, height);
      ctx.restore();
    }
    const setFace = (size, bold) => {
      ctx.font =
        (bold ? '700' : '400') + ' ' + Math.max(0.05, size) + 'px "' + designFonts[font] + '",sans-serif';
    };
    function label(value, x, y, width, height, size, align = 'left', bold = false, color = ink) {
      if (!value || width <= 0 || height <= 0) return;
      const px = Math.min(size * labelScale, height * 0.82);
      setFace(px, bold);
      const measured = ctx.measureText(value).width;
      if (measured > width) setFace((px * width) / measured, bold);
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = align;
      ctx.fillText(value, align === 'center' ? x + width / 2 : align === 'right' ? x + width : x, y, width);
    }
    if (paper !== 'transparent') rect(0, 0, w, h, paper, unit * 0.68);
    const inset = paper === 'transparent' ? 0 : short * 0.051;
    const W = w - 2 * inset,
      H = h - 2 * inset;
    ctx.translate(inset, inset);
    const color = i => swatches[i % swatches.length];
    const rows = legend ? cells : cells.slice(1);
    if (chart === 'table') {
      const cols = cells[0].length,
        n = rows.length,
        rowH = H / n;
      const gap = tableStyle === 'cards' ? rowH * 0.115 : 0,
        pad = Math.min(rowH * 0.32, (W / cols) * 0.085);
      const target = Math.min(rowH * 0.5, (W / cols) * 0.168);
      setFace(target, true);
      // Let short prices and long product names share the available space.
      const widths = Array.from(
        {length: cols},
        (_, i) => Math.max(...rows.map(row => ctx.measureText(row[i]).width), target * 2) + pad * 2
      );
      const total = widths.reduce((a, b) => a + b, 0);
      const stretch = W - (cols - 1) * gap * 0.55;
      const sizes = widths.map(v => stretch * ((0.79 * v) / total + 0.21 / cols));
      for (const [i, row] of rows.entries()) {
        const isHead = i === 0 && legend,
          high = i + (legend ? 0 : 1) === emphasis && emphasis > 0;
        const top = i * rowH + gap / 2,
          bottom = (i + 1) * rowH - gap / 2;
        const band = high ? color(1) : color(0),
          text = high || isHead ? contrast(band) : ink;
        if (isHead || high) rect(0, top, W, rowH - gap, band, gap);
        else if (tableStyle === 'cards' || (tableStyle === 'band' && i % 2 === 0))
          rect(0, top, W, rowH - gap, ink, gap, 0.074);
        if (!gap && i < n - 1 && !isHead && !high)
          rect(0, bottom - short * 0.0015, W, short * 0.0028, ink, 0, tableStyle === 'lines' ? 0.44 : 0.2);
        let pos = 0;
        for (const [j, value] of row.entries()) {
          if (j && tableStyle === 'box' && !isHead && !high) rect(pos, top, short * 0.002, rowH, ink, 0, 0.2);
          label(
            value,
            pos + pad,
            top + (rowH - gap) / 2,
            sizes[j] - pad * 2,
            rowH - gap,
            target * (isHead ? 0.86 : 1),
            j === 0 ? 'left' : j === cols - 1 ? 'right' : 'center',
            high || isHead || j === cols - 1,
            text
          );
          pos += sizes[j] + gap * 0.55;
        }
      }
      return;
    }
    const {header, body, values, min, max, span, total} = dataSeries(layer);
    const n = body.length,
      series = header.length - 1,
      flat = series === 1;
    const paint = (i, j) =>
      flat ? (emphasis ? (emphasis === i + 1 ? color(1) : color(0)) : color(i)) : color(j);
    const mark = (x, y, r, c) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = c;
      ctx.fill();
    };
    function keyItem(x, y, width, height, i) {
      const block = Math.min(height * 0.32, width * 0.055, unit * 0.63),
        row = body[i],
        bold = i + 1 === emphasis;
      const left = x + block * 1.65;
      const amount = numbers ? width * 0.29 : 0,
        fs = Math.min(unit * 1.17, height * 0.49);
      rect(x, y - block / 2, block, block, color(i), block * 0.28);
      if (legend) label(row[0], left, y, width - block * 1.65 - amount, height, fs, 'left', bold);
      if (numbers) label(row[1], x + width - amount, y, amount * 0.93, height, fs, 'right', true);
    }
    if (chart === 'ring' || chart === 'pie' || chart === 'stack') {
      const ring = chart === 'ring',
        stack = chart === 'stack',
        side = W >= H * 1.25 && !stack;
      const list = legend || (numbers && !stack);
      const spanX = list && side ? W * 0.49 : W,
        spanY = list && !side ? H * (stack ? 0.3 : Math.max(0.39, 0.67 - n * 0.022)) : H;
      const cx = spanX / 2,
        cy = spanY / 2,
        R = Math.min(spanX, spanY) * 0.477;
      const bandH = Math.min(spanY * 0.78, W * 0.29);
      let progress = 0;
      for (const [i, v] of values.entries()) {
        const share = v[0] / total;
        if (!share) continue;
        if (stack) {
          const from = progress * W,
            width = share * W;
          rect(from, cy - bandH / 2, width, bandH, color(i));
          if (numbers && width > unit * 1.51)
            label(
              body[i][1],
              from + unit * 0.15,
              cy,
              width - unit * 0.3,
              bandH,
              unit * 1.28,
              'center',
              true,
              contrast(color(i))
            );
        } else {
          const start = (progress - 0.25) * Math.PI * 2,
            end = start + share * 2 * Math.PI;
          ctx.beginPath();
          ctx.arc(cx, cy, R, start, end);
          if (ring) ctx.arc(cx, cy, R * 0.66, end, start, true);
          else ctx.lineTo(cx, cy);
          ctx.closePath();
          ctx.fillStyle = color(i);
          ctx.fill();
        }
        progress += share;
      }
      if (ring) {
        const sum = totalLabel(body, total);
        if (numbers)
          label(
            sum,
            cx - R * 0.57,
            cy - (legend ? R * 0.09 : 0),
            R * 1.14,
            R * 0.52,
            R * 0.39,
            'center',
            true
          );
        if (legend)
          label(
            header[1],
            cx - R * 0.48,
            cy + (numbers ? R * 0.205 : 0),
            R * 0.96,
            R * 0.3,
            R * 0.155,
            'center'
          );
      }
      if (list) {
        const left = side ? spanX + W * 0.046 : 0,
          top = side ? 0 : spanY + H * 0.026;
        const cols = !side && n > 4 && W > (H - top) * 0.98 ? 2 : 1,
          lines = Math.ceil(n / cols);
        const slot = (W - left) / cols;
        const ry = Math.min((H - top) / lines, unit * 2.35);
        for (let i = 0; i < n; i++)
          keyItem(
            left + (i % cols) * slot,
            top + (H - top - lines * ry) / 2 + (Math.floor(i / cols) + 0.5) * ry,
            slot * (cols > 1 ? 0.925 : 1),
            ry,
            i
          );
      }
      return;
    }
    const bars = chart === 'bars',
      columns = chart === 'columns';
    const keyH = legend && (!flat || header[1]) ? Math.min(unit * 1.65, H * 0.115) : 0;
    if (keyH) {
      const kw = W / series;
      for (let j = 0; j < series; j++) {
        const bullet = flat ? 0 : Math.min(kw * 0.13, keyH * 0.36),
          pad = bullet * 1.5;
        if (bullet) mark(j * kw + bullet / 2, keyH * 0.36, bullet / 2, color(j));
        label(
          header[j + 1],
          kw * j + pad,
          keyH * 0.36,
          kw * 0.95 - pad,
          keyH * 0.72,
          unit * 0.8,
          'left',
          true
        );
      }
    }
    const left = bars ? W * 0.285 : 0,
      top = keyH,
      height = H - top;
    if (bars) {
      const track = height / n,
        group = track * 0.71,
        barH = group / series;
      const width = W - left - (numbers ? W * 0.17 : 0),
        zero = left - (min * width) / span;
      if (min < 0) rect(zero - short * 0.001, top, short * 0.002, height, ink, 0, 0.45);
      for (const [i, row] of body.entries()) {
        const middle = top + track * (i + 0.5);
        label(
          row[0],
          0,
          middle,
          left * 0.92,
          track * 0.85,
          Math.min(track * 0.51, unit * 1.14),
          'left',
          i + 1 === emphasis
        );
        for (let j = 0; j < series; j++) {
          const length = (values[i][j] * width) / span,
            y = middle - group / 2 + barH * (j + 0.5);
          rect(left, y - barH * 0.418, width, barH * 0.836, ink, barH * 0.15, 0.073);
          rect(
            Math.min(zero, zero + length),
            y - barH * 0.418,
            Math.abs(length),
            barH * 0.836,
            paint(i, j),
            barH * 0.15
          );
          if (numbers)
            label(
              row[j + 1],
              left + width + W * 0.02,
              y,
              W * 0.15,
              barH,
              Math.min(barH * 0.68, unit * 1.19),
              'right',
              true
            );
        }
      }
      return;
    }
    const labelH = Math.min(unit * 1.8, height * 0.16);
    const slot = W / n,
      valueH = numbers ? Math.min(unit * 1.36, height * 0.144) : unit * 0.27;
    const baseline = top + valueH;
    const plot = height - labelH - valueH - (min < 0 ? valueH : 0);
    const yOf = value => baseline + (max === min ? plot : (plot * (max - value)) / span);
    const bottom = yOf(0);
    rect(0, bottom, W, short * 0.003, ink, 0, 0.34);
    const xOf = i => slot * (i + 0.5);
    // Keep numbers outside the sloping segment under their full width.
    const valueY = (i, j, y, value) => {
      const direction = value < 0 ? 1 : -1;
      const slope = columns
        ? 0
        : Math.max(0, ...[i - 1, i + 1].filter(k => values[k]).map(k => direction * (yOf(values[k][j]) - y)));
      return y + direction * (valueH * 0.57 + slope * 0.4);
    };
    for (let i = 0; i < n; i++)
      label(
        body[i][0],
        slot * i + slot * 0.043,
        H - labelH * 0.36,
        slot * 0.914,
        labelH * 0.77,
        unit * 0.81,
        'center',
        i + 1 === emphasis
      );
    for (let j = 0; j < series; j++) {
      if (!columns) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(xOf(0), yOf(values[0][j]));
        for (let i = 1; i < n; i++) ctx.lineTo(xOf(i), yOf(values[i][j]));
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.min(unit * 0.21, slot * 0.17);
        ctx.strokeStyle = color(j);
        ctx.stroke();
        if (chart === 'area') {
          ctx.lineTo(xOf(n - 1), bottom);
          ctx.lineTo(xOf(0), bottom);
          ctx.closePath();
          ctx.globalAlpha *= 0.22;
          ctx.fillStyle = color(j);
          ctx.fill();
        }
        ctx.restore();
      }
      for (const [i, row] of body.entries()) {
        const value = values[i][j],
          y = yOf(value),
          width = (slot * 0.78) / series,
          x = xOf(i) + (j - (series - 1) / 2) * width;
        if (columns)
          rect(
            x - width * 0.44,
            Math.min(y, bottom),
            width * 0.88,
            Math.abs(bottom - y),
            paint(i, j),
            unit * 0.18
          );
        else mark(xOf(i), y, Math.min(slot * 0.19, unit * (i + 1 === emphasis ? 0.32 : 0.196)), color(j));
        if (numbers)
          label(
            row[j + 1],
            x - width * 0.52,
            valueY(i, j, y, value),
            width * 1.04,
            valueH * 0.75,
            unit * 0.875,
            'center',
            true
          );
      }
    }
  } finally {
    ctx.restore();
  }
}
