// ─── Registro de subidas (idempotencia) ───────────────────────────────────────
//
// El móvil asigna un id a cada foto y lo reenvía si tiene que reintentar.
// Aquí recordamos qué nombre de archivo recibió cada id, de modo que:
//   • si la foto ya se guardó pero la respuesta se perdió, no se guarda otra vez
//   • si quedó a medias, el reintento sobrescribe el mismo archivo
//   • si el primer envío sigue en curso, el segundo espera su resultado
//
// Vive en memoria: tras reiniciar el contenedor se olvida, lo cual solo afecta a
// un reintento que coincida justo con el reinicio.

interface Entry {
  base: string;
  done: boolean;
  running: Promise<void> | null;
}

const MAX_ENTRIES = 5_000;

const g = globalThis as typeof globalThis & { __uploadRegistry?: Map<string, Entry> };

function registry(): Map<string, Entry> {
  return (g.__uploadRegistry ??= new Map());
}

function newBase(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Ejecuta `work` como máximo una vez con éxito por id.
 *  `base` es el nombre de archivo sin extensión, estable entre reintentos. */
export function runOnce(id: string, work: (base: string) => Promise<void>): Promise<void> {
  const map = registry();
  let entry = map.get(id);

  if (!entry) {
    if (map.size >= MAX_ENTRIES) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    entry = { base: newBase(), done: false, running: null };
    map.set(id, entry);
  }

  if (entry.done) return Promise.resolve();
  if (entry.running) return entry.running;

  const current = entry;
  current.running = work(current.base)
    .then(() => { current.done = true; })
    .finally(() => { current.running = null; });
  return current.running;
}
