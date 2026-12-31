// Keep the corner visible above a finger. For new scenes sample the original
// photo directly, so both sides of the print edge stay visible under the proof.
export function cornerLens(surface, canvas, image) {
  const lens = document.createElement('canvas');
  lens.className = 'gd-corner-lens';
  lens.setAttribute('aria-hidden', 'true');
  lens.width = lens.height = 240;
  lens.hidden = true;
  surface.parentElement.append(lens);
  const c = lens.getContext('2d');
  return (point, paper) => {
    if (!point || !paper.clientWidth || !paper.clientHeight) {
      lens.hidden = true;
      return;
    }
    const source = image || canvas;
    const w = source.naturalWidth || source.width,
      h = source.naturalHeight || source.height;
    const u = point[0] / paper.clientWidth,
      v = point[1] / paper.clientHeight;
    if (!w || !h || u < 0 || v < 0 || u > 1 || v > 1) {
      lens.hidden = true;
      return;
    }
    lens.hidden = false;
    lens.style.left = u < 0.5 ? 'auto' : '10px';
    lens.style.right = u < 0.5 ? '10px' : 'auto';
    const pw = (w * lens.clientWidth) / (paper.clientWidth * 3.5);
    const ph = (h * lens.clientHeight) / (paper.clientHeight * 3.5);
    if (!pw || !ph) return;
    c.fillStyle = '#dedfea';
    c.fillRect(0, 0, 240, 240);
    c.drawImage(source, u * w - pw / 2, v * h - ph / 2, pw, ph, 0, 0, 240, 240);
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      c.moveTo(120, 50);
      c.lineTo(120, 112);
      c.translate(120, 120);
      c.rotate(Math.PI / 2);
      c.translate(-120, -120);
    }
    c.strokeStyle = '#18192d';
    c.lineWidth = 5;
    c.stroke();
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = '#7450ff';
    c.beginPath();
    c.arc(120, 120, 4, 0, Math.PI * 2);
    c.fill();
    c.setTransform(1, 0, 0, 1, 0, 0);
  };
}
