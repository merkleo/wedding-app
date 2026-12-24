"use client";

import { useState, useEffect, useLayoutEffect, useRef } from "react";
import Image from "next/image";
import type { Photo } from "@/lib/types";

interface Props {
  photos: Photo[];
  /** Foto que se abre ampliada de entrada; sin ella se muestra la cuadrícula */
  startAt?: Photo;
  onClose: () => void;
}

// ─── Constantes ───────────────────────────────────────────────────────────────

const PAGE_SIZE = 20;
const SWIPE_PX  = 50;

// ─── URLs ─────────────────────────────────────────────────────────────────────

function thumbUrl(photo: Photo): string {
  const file = photo.thumbFilename ?? photo.filename;
  return `/api/proxy/${encodeURIComponent(file)}`;
}

function fullUrl(photo: Photo): string {
  return `/api/proxy/${encodeURIComponent(photo.filename)}`;
}

// ─── Iconos SVG ──────────────────────────────────────────────────────────────

function Icon({ d }: { d: string }) {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"
         strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const CHEVRON_LEFT  = "M15 19l-7-7 7-7";
const CHEVRON_RIGHT = "M9 5l7 7-7 7";
const CROSS         = "M6 6l12 12M18 6L6 18";

const ROUND_BUTTON =
  "w-12 h-12 shrink-0 rounded-full bg-ivory/15 text-ivory flex items-center justify-center " +
  "hover:bg-ivory/25 active:scale-95 transition duration-150 disabled:opacity-30 disabled:cursor-default";

// ─── Foto ampliada ────────────────────────────────────────────────────────────

function Lightbox({ photos, index, onIndex, onClose }: {
  photos:  Photo[];
  index:   number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const touch    = useRef<{ x: number; y: number } | null>(null);
  const photo    = photos[index];
  const last     = photos.length - 1;

  useEffect(() => { closeRef.current?.focus(); }, []);

  // Precargar las vecinas para que al deslizar aparezcan sin espera
  useEffect(() => {
    [photos[index + 1], photos[index - 1]].forEach((p) => {
      if (p) new window.Image().src = fullUrl(p);
    });
  }, [photos, index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && index < last) onIndex(index + 1);
      if (e.key === "ArrowLeft"  && index > 0)    onIndex(index - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, last, onIndex]);

  const onTouchStart = (e: React.TouchEvent) => {
    // Dos dedos = zoom del sistema, no deslizar
    touch.current = e.touches.length === 1
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
      : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0 && index < last) onIndex(index + 1);
    if (dx > 0 && index > 0)    onIndex(index - 1);
  };

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-olive-deep">
      <div className="flex-none flex justify-end p-2">
        <button ref={closeRef} type="button" aria-label="Cerrar foto" onClick={onClose} className={ROUND_BUTTON}>
          <Icon d={CROSS} />
        </button>
      </div>

      {/* La foto usa todo el ancho; los controles van debajo en el móvil */}
      <div
        className="relative flex-1 min-h-0 select-none"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="absolute inset-0 sm:inset-x-20 flex items-center justify-center">
          <span className="absolute w-8 h-8 border-2 border-ivory/30 border-t-ivory rounded-full animate-spin"
                aria-hidden="true" />
          {/* `key` evita ver la foto anterior mientras carga la nueva */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={photo.filename}
            src={fullUrl(photo)}
            alt={photo.message ? `Foto con dedicatoria: ${photo.message}` : "Foto de la boda"}
            className="relative max-w-full max-h-full object-contain"
            draggable={false}
          />
        </div>
      </div>

      <div className="flex-none px-4 pt-3 pb-5">
        {photo.message && (
          <p className="mx-auto mb-3 max-w-lg max-h-24 overflow-y-auto text-center font-lato text-ivory leading-relaxed">
            {photo.message}
          </p>
        )}
        <div className="flex items-center justify-between sm:justify-center">
          <button type="button" aria-label="Foto anterior" disabled={index === 0}
                  onClick={() => onIndex(index - 1)}
                  className={`${ROUND_BUTTON} sm:absolute sm:left-4 sm:top-1/2`}>
            <Icon d={CHEVRON_LEFT} />
          </button>
          <p className="font-lato text-sm text-ivory" aria-live="polite">
            {index + 1} de {photos.length}
          </p>
          <button type="button" aria-label="Foto siguiente" disabled={index === last}
                  onClick={() => onIndex(index + 1)}
                  className={`${ROUND_BUTTON} sm:absolute sm:right-4 sm:top-1/2`}>
            <Icon d={CHEVRON_RIGHT} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Galería ──────────────────────────────────────────────────────────────────
//
// <dialog> nativo: el navegador encierra el foco, lo devuelve al cerrar y
// convierte Escape y el botón "atrás" de Android en un evento `cancel`.

export default function GalleryModal({ photos, startAt, onClose }: Props) {
  const startIdx = startAt ? photos.findIndex((p) => p.filename === startAt.filename) : -1;

  const [lightboxIdx, setLightboxIdx] = useState<number | null>(startIdx >= 0 ? startIdx : null);
  const [page, setPage] = useState(startIdx >= 0 ? Math.floor(startIdx / PAGE_SIZE) : 0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const gridRef   = useRef<HTMLDivElement>(null);

  const totalPages = Math.ceil(photos.length / PAGE_SIZE);
  const pagePhotos = photos.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = "";
    };
  }, []);

  function goToPage(p: number) {
    setPage(p);
    gridRef.current?.scrollTo({ top: 0 });
  }

  /** Vuelve a la cuadrícula, en la página y sobre la foto que se estaba viendo */
  function closeLightbox() {
    if (lightboxIdx === null) return;
    const idx = lightboxIdx;
    setPage(Math.floor(idx / PAGE_SIZE));
    setLightboxIdx(null);
    requestAnimationFrame(() =>
      gridRef.current?.querySelector<HTMLElement>(`[data-index="${idx}"]`)?.focus()
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="galeria-titulo"
      onCancel={(e) => {
        e.preventDefault();
        if (lightboxIdx !== null) closeLightbox();
        else onClose();
      }}
      // Chrome puede cerrar el diálogo por su cuenta aunque se cancele el evento
      onClose={(e) => { if (!e.currentTarget.open) onClose(); }}
      className="fixed inset-0 m-0 p-0 border-0 w-full h-dvh max-w-none max-h-none
                 bg-olive-deep text-ivory animate-modal-enter"
    >
      <div className="h-full flex flex-col" inert={lightboxIdx !== null}>
        <div className="flex-none flex items-center justify-between px-5 py-3 border-b border-sage/40">
          <div>
            <h2 id="galeria-titulo" className="font-playfair text-2xl leading-tight">
              Galería de Momentos
            </h2>
            <p className="font-lato text-sm text-champagne mt-0.5">
              {photos.length} {photos.length === 1 ? "foto" : "fotos"}
            </p>
          </div>
          <button type="button" aria-label="Cerrar galería" onClick={onClose} className={ROUND_BUTTON}>
            <Icon d={CROSS} />
          </button>
        </div>

        <div ref={gridRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-4 sm:px-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 max-w-7xl mx-auto">
            {pagePhotos.map((photo, i) => {
              const idx = page * PAGE_SIZE + i;
              return (
                <button
                  key={photo.filename}
                  type="button"
                  data-index={idx}
                  aria-label={`Ampliar foto ${idx + 1}${photo.message ? `: ${photo.message}` : ""}`}
                  onClick={() => setLightboxIdx(idx)}
                  className="group relative aspect-square overflow-hidden rounded-lg bg-ivory/10
                             active:scale-[0.98] transition-transform duration-150"
                >
                  <Image
                    src={thumbUrl(photo)}
                    alt=""
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                    sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                    unoptimized
                  />
                  {photo.message && (
                    <span className="absolute inset-x-0 bottom-0 px-2.5 pt-8 pb-2 text-left
                                     bg-gradient-to-t from-black/85 via-black/60 to-transparent">
                      <span className="font-lato text-sm text-white leading-snug line-clamp-2">
                        {photo.message}
                      </span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {totalPages > 1 && (
          <div className="flex-none flex items-center justify-center gap-4 px-5 py-3 border-t border-sage/40">
            <button type="button" disabled={page === 0} onClick={() => goToPage(page - 1)}
                    className="min-h-11 px-5 rounded-full border border-sage font-lato text-sm
                               disabled:opacity-40 hover:bg-ivory/10 transition-colors">
              Anterior
            </button>
            <span className="font-lato text-sm">{page + 1} de {totalPages}</span>
            <button type="button" disabled={page === totalPages - 1} onClick={() => goToPage(page + 1)}
                    className="min-h-11 px-5 rounded-full border border-sage font-lato text-sm
                               disabled:opacity-40 hover:bg-ivory/10 transition-colors">
              Siguiente
            </button>
          </div>
        )}
      </div>

      {lightboxIdx !== null && photos[lightboxIdx] && (
        <Lightbox photos={photos} index={lightboxIdx} onIndex={setLightboxIdx} onClose={closeLightbox} />
      )}
    </dialog>
  );
}
