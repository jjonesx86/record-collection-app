/**
 * Turn a photo the user picked (or took) into an album cover: centre square
 * crop, at most 1000×1000, JPEG. Phone photos are often 3–5 MB at 12 MP; the
 * result is typically 100–250 KB. Runs in the browser with a canvas.
 * Profile photos use it too, at 512 px (the photo bucket's limit is 2 MB).
 */
const MAX_SIZE = 1000;

function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't read that image. Try a JPEG or PNG photo."));
    img.src = uri;
  });
}

export async function prepareCoverPhoto(uri: string, maxSize = MAX_SIZE): Promise<Blob> {
  const img = await loadImage(uri);
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  if (!side) throw new Error("Couldn't read that image.");
  const size = Math.min(side, maxSize);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not process the image.');
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not prepare the image.'))),
      'image/jpeg',
      0.85
    );
  });
}
