// Only small raster images are stored in Realtime Database, never original files.
export const MAX_AVATAR_LENGTH = 60000;

export function isAvatar(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_AVATAR_LENGTH &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export async function encodeAvatar(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type))
    throw new Error('Обери фото у форматі JPG, PNG, WebP, GIF або AVIF.');
  if (file.size > 10 * 1024 * 1024)
    throw new Error('Фото має важити не більше 10 МБ.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error('Не вдалося відкрити це зображення.'); });
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error('Некоректне зображення.');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Браузер не підтримує обробку фото.');
    for (const size of [256, 192, 128]) {
      canvas.width = canvas.height = size;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, (image.naturalWidth-side)/2, (image.naturalHeight-side)/2, side, side, 0, 0, size, size);
      for (const quality of [0.85, 0.7, 0.55, 0.4]) {
        const data = canvas.toDataURL('image/jpeg', quality);
        if (isAvatar(data)) return data;
      }
    }
    throw new Error('Не вдалося достатньо стиснути фото. Обери інше зображення.');
  } finally { URL.revokeObjectURL(url); }
}
