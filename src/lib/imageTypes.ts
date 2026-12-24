// Reglas de formato compartidas por el navegador y /api/upload.

const ALLOW_TYPES = new Set([
  "image/jpeg", "image/jpg", "image/png", "image/gif",
  "image/webp", "image/heic", "image/heif", "image/avif",
]);

const IMAGE_EXT = /\.(jpe?g|png|gif|webp|heic|heif|avif)$/i;

type FileInfo = { name: string; type: string };

/** Navegador: filtro permisivo. Algunos sistemas entregan los HEIC sin tipo MIME,
 *  así que también vale la extensión. */
export function looksLikeImage(file: FileInfo): boolean {
  return file.type.startsWith("image/") || IMAGE_EXT.test(file.name);
}

/** Servidor: formatos que se intentan procesar. */
export function isAllowedImage(file: FileInfo): boolean {
  return ALLOW_TYPES.has(file.type) || IMAGE_EXT.test(file.name);
}
