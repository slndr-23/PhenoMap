function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo procesar la imagen.'))), 'image/jpeg', quality),
  );
}

async function resize(bmp: ImageBitmap, max: number, quality: number) {
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * scale);
  const height = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Tu navegador no permite procesar imágenes.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bmp, 0, 0, width, height);
  return { blob: await toBlob(canvas, quality), width, height };
}

/** Reduce la foto (máx. 1600 px) y genera una miniatura. Todo ocurre en el dispositivo. */
export async function processPhoto(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('El archivo seleccionado no es una imagen.');
  const bmp = await createImageBitmap(file);
  try {
    const main = await resize(bmp, 1600, 0.82);
    const thumb = await resize(bmp, 360, 0.75);
    return { blob: main.blob, thumb: thumb.blob, width: main.width, height: main.height };
  } finally {
    bmp.close();
  }
}

export function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
