"use client";

import { useState, useRef, useEffect, DragEvent, ChangeEvent } from "react";
import { looksLikeImage } from "@/lib/imageTypes";
import type { UploadErrorCode, UploadResult } from "@/lib/types";

interface Props {
  onSuccess: () => void;
}

interface Preview {
  /** Identifica la foto ante el servidor: un reintento con el mismo id no duplica */
  id: string;
  file: File;
  url: string;
  error?: UploadErrorCode;
  /** El navegador no sabe mostrar este formato (p. ej. HEIC en Chrome de escritorio) */
  noPreview?: boolean;
}

type Status = { kind: "ok" | "err"; text: string } | null;

// ─── Constantes ───────────────────────────────────────────────────────────────

const MAX_DIM        = 2048; // px — Sharp reduce aún más en el servidor (≤ 1414)
const CHUNK_SIZE     = 5;    // fotos por request al servidor
const CHUNK_PARALLEL = 2;    // requests enviados simultáneamente
                             // (2 chunks × 5 fotos = 10 fotos procesándose a la vez en servidor)

const ERROR_LABEL: Record<UploadErrorCode, string> = {
  format: "Formato no compatible",
  size:   "Supera los 50 MB",
  server: "No se subió",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const plural = (n: number) => `${n} foto${n === 1 ? "" : "s"}`;

// crypto.randomUUID() solo existe en HTTPS; getRandomValues funciona siempre
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Intenta codificar un Canvas al formato/calidad dados.
 *  Devuelve null si el browser no soporta ese formato. */
function tryEncode(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b && b.size > 0 ? b : null), mime, quality)
  );
}

// ─── Compresión cliente ───────────────────────────────────────────────────────
//
// Pipeline: cualquier formato → WebP 92% (cliente) → servidor → WebP 87% (final)
//
// Beneficios:
//   • Una sola codificación lossy significativa (el servidor solo re-codifica
//     WebP→WebP, mucho menos destructivo que JPEG→JPEG o JPEG→WebP)
//   • WebP no usa bloques DCT fijos de 8×8 → sin el "efecto cuadrícula" de JPEG
//   • Archivos 3-4× más pequeños que el original → upload y servidor más rápidos
//   • { imageOrientation: "from-image" } aplica EXIF antes del draw:
//     el resultado ya está orientado correctamente, Sharp no necesita releer EXIF
//
// HEIC/HEIF:
//   • iOS (Safari / Chrome / Firefox) → todos usan WebKit → createImageBitmap
//     soporta HEIC → se comprime igual que el resto
//   • Desktop Chrome/Firefox → createImageBitmap lanza error → catch →
//     se envía el original; si el servidor tampoco puede leerlo, lo indica en esa foto
//
async function compressImage(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = bitmap;

    // Redimensionar solo si supera MAX_DIM; si ya es pequeña se mantiene resolución
    const scale = Math.min(1, MAX_DIM / Math.max(width, height));
    const w = Math.round(width  * scale);
    const h = Math.round(height * scale);

    const canvas = document.createElement("canvas");
    canvas.width  = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();

    // WebP 92% primero; fallback a JPEG 95% para browsers sin soporte WebP toBlob
    const blob = await tryEncode(canvas, "image/webp", 0.92)
               ?? await tryEncode(canvas, "image/jpeg", 0.95);

    // Si el blob es más grande que el original (raro, pero posible en PNGs muy simples)
    // → enviar el original directamente
    if (!blob || blob.size >= file.size) return file;

    const ext = blob.type === "image/webp" ? ".webp" : ".jpg";
    return new File(
      [blob],
      file.name.replace(/\.[^.]+$/, ext),
      { type: blob.type }
    );
  } catch {
    return file; // ante cualquier error, se envía el original
  }
}

// ─── Envío ────────────────────────────────────────────────────────────────────

type Outgoing = { id: string; file: File };

/** Envía un grupo y devuelve siempre un resultado por foto, incluso sin conexión. */
async function sendChunk(chunk: Outgoing[], message: string): Promise<UploadResult[]> {
  let results: UploadResult[] = [];
  try {
    const form = new FormData();
    chunk.forEach(({ id, file }) => {
      form.append("files", file);
      form.append("ids", id);
    });
    if (message) form.append("message", message);

    const res = await fetch("/api/upload", { method: "POST", body: form });
    if (res.ok) results = ((await res.json()) as { results?: UploadResult[] }).results ?? [];
  } catch {
    /* red caída o respuesta ilegible: se tratan como no subidas, abajo */
  }
  const byId = new Map(results.map((r) => [r.id, r]));
  return chunk.map(({ id }) => byId.get(id) ?? { id, ok: false, error: "server" });
}

function failureText(saved: number, failed: UploadErrorCode[]): string {
  const retry   = failed.filter((e) => e === "server").length;
  const blocked = failed.length - retry;
  const parts: string[] = [];
  if (saved)   parts.push(`${plural(saved)} ya ${saved === 1 ? "está" : "están"} en el álbum.`);
  if (retry)   parts.push(`${plural(retry)} no se ${retry === 1 ? "subió" : "subieron"}. Revisa tu conexión y reintenta.`);
  if (blocked) parts.push(`${plural(blocked)} no se ${blocked === 1 ? "puede" : "pueden"} subir: el motivo aparece sobre ${blocked === 1 ? "la foto" : "cada foto"}.`);
  return parts.join(" ");
}

// ─── Componente ───────────────────────────────────────────────────────────────

export default function UploadZone({ onSuccess }: Props) {
  const [previews,  setPreviews]  = useState<Preview[]>([]);
  const [message,   setMessage]   = useState("");
  const [dragging,  setDragging]  = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progText,  setProgText]  = useState("");
  const [progPct,   setProgPct]   = useState(0);
  const [status,    setStatus]    = useState<Status>(null);
  const pickRef   = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);

  // "format" y "size" fallarían siempre: no se vuelven a enviar
  const pending  = previews.filter((p) => !p.error || p.error === "server");
  const retrying = pending.length > 0 && pending.every((p) => p.error === "server");

  // Al terminar desaparecen las miniaturas y la página se encoge:
  // sin esto, el agradecimiento quedaría fuera de la vista
  useEffect(() => {
    if (status?.kind === "ok") statusRef.current?.scrollIntoView({ block: "center" });
  }, [status]);

  function addFiles(files: File[]) {
    if (!files.length) return;
    const images   = files.filter(looksLikeImage);
    const rejected = files.filter((f) => !looksLikeImage(f));

    setPreviews((prev) => [
      ...prev,
      ...images.map((file) => ({ id: newId(), file, url: URL.createObjectURL(file) })),
    ]);

    if (!rejected.length) { setStatus(null); return; }
    const names = rejected.slice(0, 3).map((f) => f.name).join(", ");
    const more  = rejected.length > 3 ? ` y ${rejected.length - 3} más` : "";
    setStatus({ kind: "err", text: `Solo se aceptan fotos. No añadimos: ${names}${more}.` });
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    // Copiar antes de vaciar el input; vaciarlo permite volver a elegir la misma foto
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    addFiles(files);
  }

  function removePreview(id: string) {
    const target = previews.find((p) => p.id === id);
    if (target) URL.revokeObjectURL(target.url);
    setPreviews((prev) => prev.filter((p) => p.id !== id));
    setStatus(null);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (!uploading) addFiles(Array.from(e.dataTransfer.files));
  }

  async function handleUpload() {
    if (!pending.length || uploading) return;
    setUploading(true);
    setStatus(null);

    const total = pending.length;
    const text  = message.trim();

    // ── Fase 1 (0 → 50 %): compresión en el browser ────────────────────────
    const outgoing: Outgoing[] = [];
    for (const [i, { id, file }] of pending.entries()) {
      setProgText(`Preparando ${i + 1} de ${total}…`);
      setProgPct(Math.round(((i + 0.5) / total) * 50));
      outgoing.push({ id, file: await compressImage(file) });
    }

    // ── Fase 2 (50 → 100 %): grupos de CHUNK_SIZE, CHUNK_PARALLEL a la vez ──
    // Si un grupo falla, los demás continúan.
    const chunks: Outgoing[][] = [];
    for (let c = 0; c < outgoing.length; c += CHUNK_SIZE) {
      chunks.push(outgoing.slice(c, c + CHUNK_SIZE));
    }

    const results = new Map<string, UploadResult>();
    const report = () => {
      setProgText(`Subiendo… ${results.size} de ${total}`);
      setProgPct(Math.round(50 + (results.size / total) * 50));
    };

    for (let g = 0; g < chunks.length; g += CHUNK_PARALLEL) {
      report();
      await Promise.all(chunks.slice(g, g + CHUNK_PARALLEL).map(async (chunk) => {
        (await sendChunk(chunk, text)).forEach((r) => results.set(r.id, r));
        report();
      }));
    }

    // ── Resultado: solo quedan en pantalla las fotos que no se guardaron ────
    const isSaved = (p: Preview) => results.get(p.id)?.ok === true;
    const saved   = pending.filter(isSaved);
    const left    = previews
      .filter((p) => !isSaved(p))
      .map((p) => ({ ...p, error: results.get(p.id)?.error ?? p.error }));

    saved.forEach(({ url }) => URL.revokeObjectURL(url));
    setPreviews(left);

    if (left.length) {
      setStatus({ kind: "err", text: failureText(saved.length, left.map((p) => p.error ?? "server")) });
    } else {
      setMessage("");
      setStatus({
        kind: "ok",
        text: saved.length === 1
          ? "¡Gracias! Tu foto ya está en el álbum."
          : `¡Gracias! Tus ${saved.length} fotos ya están en el álbum.`,
      });
    }

    setUploading(false);
    setProgText("");
    setProgPct(0);
    if (saved.length) onSuccess();
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="w-full max-w-2xl mx-auto space-y-5">

      {/* Elegir fotos */}
      <div
        onDrop={onDrop}
        onDragOver={(e) => { e.preventDefault(); if (!uploading) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        className={[
          "rounded-2xl border-2 border-dashed p-6 sm:p-10 text-center",
          "transition-colors duration-200",
          dragging ? "border-olive bg-champagne/50" : "border-sage bg-white/50",
          uploading && "opacity-60",
        ].filter(Boolean).join(" ")}
      >
        <input ref={pickRef}   type="file" accept="image/*" multiple className="hidden"
               aria-label="Elegir fotos" onChange={onPick} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden"
               aria-label="Tomar foto" onChange={onPick} />

        <div className="flex flex-col sm:flex-row sm:justify-center gap-3">
          <button
            type="button"
            disabled={uploading}
            onClick={() => pickRef.current?.click()}
            className={[
              "min-h-14 px-8 rounded-xl font-lato font-bold text-lg",
              "flex items-center justify-center gap-3",
              "transition duration-150 active:scale-[0.98]",
              // Con fotos ya elegidas, la acción principal pasa a ser "Compartir"
              previews.length
                ? "border border-olive text-olive hover:bg-olive/10"
                : "bg-olive text-ivory hover:brightness-110",
            ].join(" ")}
          >
            <svg className="w-6 h-6 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"
                 strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2.5" />
              <circle cx="8.5" cy="9.5" r="1.5" />
              <path d="M21 16l-5-5L5 20" />
            </svg>
            {previews.length ? "Añadir más fotos" : "Elegir fotos"}
          </button>

          {/* En computadora `capture` se ignora y abriría el mismo selector */}
          <button
            type="button"
            disabled={uploading}
            onClick={() => cameraRef.current?.click()}
            className="hidden pointer-coarse:flex min-h-14 px-8 rounded-xl font-lato font-bold text-lg
                       items-center justify-center gap-3 border border-olive text-olive
                       hover:bg-olive/10 transition duration-150 active:scale-[0.98]"
          >
            <svg className="w-6 h-6 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"
                 strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h3l2-3h6l2 3h3a1 1 0 011 1v11a1 1 0 01-1 1H4a1 1 0 01-1-1V8a1 1 0 011-1z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            Tomar foto
          </button>
        </div>

        <p className="mt-4 text-sm text-olive hidden pointer-fine:block">
          También puedes arrastrarlas aquí
        </p>
      </div>

      {previews.length > 0 && (
        <>
          {/* Dedicatoria — 16px: con menos, iOS hace zoom al enfocar */}
          <div>
            <label htmlFor="dedicatoria" className="block mb-1.5 font-lato font-bold text-olive">
              Dedicatoria <span className="font-normal">(opcional)</span>
            </label>
            <textarea
              id="dedicatoria"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={uploading}
              placeholder="Escribe unas palabras para los novios…"
              maxLength={300}
              rows={2}
              className="block w-full rounded-xl border border-olive/60 bg-white/70 px-4 py-3
                         font-lato text-base text-olive placeholder:text-olive/80
                         resize-none disabled:opacity-60"
            />
            <p className="mt-1 flex justify-between gap-4 text-xs text-olive">
              <span>Aparecerá en todas las fotos de este envío.</span>
              <span>{message.length}/300</span>
            </p>
          </div>

          {/* Fotos elegidas */}
          <ul className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {previews.map((p, i) => (
              <li key={p.id} className="relative aspect-square rounded-xl overflow-hidden bg-champagne/50">
                {p.noPreview ? (
                  <span className="block p-2 pr-10 text-xs text-olive break-all line-clamp-3">
                    {p.file.name}
                  </span>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={p.url}
                    alt={`Foto elegida ${i + 1}`}
                    className="w-full h-full object-cover"
                    onError={() => setPreviews((prev) =>
                      prev.map((x) => (x.id === p.id ? { ...x, noPreview: true } : x)))}
                  />
                )}

                {p.error && (
                  <span className="absolute inset-x-0 bottom-0 bg-red-800 text-white text-xs
                                   leading-tight text-center px-1 py-1.5">
                    {ERROR_LABEL[p.error]}
                  </span>
                )}

                {/* Área táctil de 44px; el círculo visible es menor para no tapar la foto */}
                {!uploading && (
                  <button
                    type="button"
                    aria-label={`Quitar foto ${i + 1}`}
                    onClick={() => removePreview(p.id)}
                    className="group absolute top-0 right-0 w-11 h-11 flex items-center justify-center"
                  >
                    <span className="w-7 h-7 rounded-full bg-olive-deep/85 text-ivory
                                     flex items-center justify-center group-active:scale-90 transition-transform">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                           strokeWidth={3} strokeLinecap="round" aria-hidden="true">
                        <path d="M5 5l14 14M19 5L5 19" />
                      </svg>
                    </span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {/* Estado + compartir. `sticky` mantiene el botón a mano aunque haya muchas
          fotos, y al llegar al final vuelve a su sitio sin tapar nada. */}
      <div
        className={previews.length
          ? "sticky bottom-3 z-20 space-y-3 rounded-2xl border border-sage bg-ivory p-3 shadow-lg shadow-olive/15"
          : ""}
      >
        <div ref={statusRef} role="status">
          {status && (
            <p className={[
              "py-3 px-4 rounded-xl font-lato text-center animate-slide-up-fade",
              status.kind === "ok" ? "bg-sage/30 text-olive-deep" : "bg-red-50 text-red-800",
            ].join(" ")}>
              {status.text}
            </p>
          )}
        </div>

        {uploading && (
          <div
            role="progressbar"
            aria-label="Progreso de la subida"
            aria-valuenow={progPct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="w-full h-2 rounded-full overflow-hidden bg-champagne"
          >
            <div
              className="h-full bg-olive rounded-full transition-[width] duration-500 ease-out"
              style={{ width: `${progPct}%` }}
            />
          </div>
        )}

        {(pending.length > 0 || uploading) && (
          <button
            type="button"
            onClick={handleUpload}
            disabled={uploading}
            className="w-full min-h-14 rounded-xl bg-olive font-lato font-bold text-ivory text-lg
                       hover:brightness-110 active:scale-[0.99] transition duration-150
                       disabled:cursor-default"
          >
            {uploading ? (
              <span className="flex items-center justify-center gap-3">
                <span className="w-5 h-5 border-2 border-ivory/40 border-t-ivory
                                 rounded-full animate-spin shrink-0" aria-hidden="true" />
                {progText || "Preparando…"}
              </span>
            ) : (
              `${retrying ? "Reintentar" : "Compartir"} ${plural(pending.length)}`
            )}
          </button>
        )}
      </div>
    </div>
  );
}
