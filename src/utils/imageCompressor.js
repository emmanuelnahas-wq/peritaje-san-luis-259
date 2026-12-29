// Compresión de imágenes en cliente mediante Canvas API (máx. 2048px de lado mayor, JPEG calidad 0.85)

async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, cleanup: () => bitmap.close() };
    } catch (_err) {
      // Fallback si el navegador no soporta imageOrientation en createImageBitmap
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, cleanup: () => bitmap.close() };
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        resolve({ source: img, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, cleanup: () => {} });
      };
      img.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageFile(file, { maxSide = 2048, quality = 0.85 } = {}) {
  const decoded = await decodeImageSource(file);
  try {
    const srcW = decoded.width;
    const srcH = decoded.height;
    if (!srcW || !srcH) {
      throw new Error('Dimensiones de imagen inválidas.');
    }

    const largest = Math.max(srcW, srcH);
    const scale = largest > maxSide ? maxSide / largest : 1;
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D no disponible en este dispositivo.');
    }

    // Fondo blanco para evitar fondos negros si se sube PNG con transparencia
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(decoded.source, 0, 0, targetW, targetH);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('No se pudo comprimir la imagen a JPEG.'));
        },
        'image/jpeg',
        quality
      );
    });

    return {
      blob,
      width: targetW,
      height: targetH,
      sizeKB: Math.max(1, Math.round(blob.size / 1024))
    };
  } finally {
    decoded.cleanup();
  }
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo convertir el archivo a base64.'));
    reader.readAsDataURL(blob);
  });
}

export function stringToBase64(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}
