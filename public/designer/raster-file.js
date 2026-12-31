export async function inspectFile(file) {
  if (
    !file?.size ||
    file.size > 20 * 1024 * 1024 ||
    !['image/png', 'image/webp', 'image/jpeg'].includes(file.type)
  )
    throw Error('Bitte JPEG, PNG oder WebP mit höchstens 20 MB auswählen.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (
      !img.naturalWidth ||
      !img.naturalHeight ||
      img.naturalWidth * img.naturalHeight > 40_000_000 ||
      Math.max(img.naturalWidth, img.naturalHeight) > 16384
    )
      throw Error();
    return img;
  } catch {
    throw Error('Das Bild ist beschädigt oder zu groß. Bitte maximal 40 Megapixel wählen.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
