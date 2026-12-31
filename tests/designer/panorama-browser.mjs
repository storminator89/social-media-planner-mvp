import assert from 'node:assert/strict';
// Compare the rendered pixels of the individual slides with a single
// canvas covering their full extent. Tolerate subpixel rounding by the GPU.
export async function assertPanoramaEdges(page) {
  const results = await page.evaluate(async () => {
    const {paint, pictureStore} = await import('/designer/render.js');
    const {createLayer} = await import('/designer/layers.js');
    const pictures = pictureStore(),
      source = 'art:alpinerail';
    await pictures.load(source);
    const results = [];
    for (const [count, flip, tilt, zoom, panX, panY, w, h] of [
      [3, false, 0, 1, 0.5, 0.5, 232, 290],
      [3, false, 0, 1, 0.5, 0.5, 1080, 1350],
      [5, false, 0, 1.3, 1, 0, 205, 256],
      [3, true, -15, 1.1, 0.33, 0.2, 440, 550],
      [4, true, 24, 1.72, 0.44, 0.55, 379, 192],
      [2, false, 180, 1.32, 0.81, 0.21, 335, 404]
    ]) {
      const img = (width, part) => {
        const l = createLayer(
          'photo',
          {x: 0, y: 0, w: width, h},
          {source, flip, tilt, zoom, panX, panY, ...(part != null ? {panorama: {part, count}} : {})}
        );
        const c = document.createElement('canvas');
        paint(c, {background: 'transparent', layers: [l]}, {width, height: h}, pictures);
        return c.getContext('2d').getImageData(0, 0, width, h).data;
      };
      const full = img(count * w);
      let diff = 0,
        n = 0,
        max = 0,
        blank = 0,
        edge = 0,
        en = 0;
      for (let i = 0; i < count; i++) {
        const pixels = img(w, i);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const a = 4 * (y * w + x),
              b = 4 * ((y * count + i) * w + x);
            if (pixels[a + 3] < 252) blank++;
            for (let d = 0; d < 3; d++) {
              const delta = Math.abs(pixels[a + d] - full[b + d]);
              diff += delta;
              n++;
              if (x === 0 || x === w - 1) {
                edge += delta;
                en++;
              }
              max = Math.max(max, delta);
            }
          }
      }
      results.push({count, w, tilt, err: diff / n, blank, max, edge: edge / en});
    }
    pictures.close();
    return results;
  });
  for (const item of results) {
    assert.equal(item.blank, 0, JSON.stringify(item));
    assert.ok(item.err < 1 && item.edge < 4, JSON.stringify(item));
  }
}
