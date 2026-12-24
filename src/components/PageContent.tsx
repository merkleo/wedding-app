"use client";

import { useState, useEffect, useCallback } from "react";
import UploadZone from "./UploadZone";
import AnimatedMosaic from "./AnimatedMosaic";
import GalleryModal from "./GalleryModal";
import type { Photo } from "@/lib/types";

// ─── Helpers visuales ─────────────────────────────────────────────────────────

function Divider() {
  return (
    <div className="flex items-center justify-center gap-3 mt-4" aria-hidden="true">
      <div className="h-px w-20 bg-gradient-to-r from-transparent to-sage" />
      <span className="text-sage text-sm select-none">❖</span>
      <div className="h-px w-20 bg-gradient-to-l from-transparent to-sage" />
    </div>
  );
}

// ─── Componente principal ────────────────────────────────────────────────────

export default function PageContent() {
  const [photos,  setPhotos]  = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed,  setFailed]  = useState(false);
  const [gallery, setGallery] = useState<{ startAt?: Photo } | null>(null);

  const fetchPhotos = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/photos");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as { photos: Photo[] };
      setPhotos(data.photos ?? []);
      setFailed(false);
    } catch (err) {
      // Las fotos ya cargadas se conservan; el aviso ofrece reintentar
      console.error("No se pudo cargar la galería", err);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchPhotos(); }, [fetchPhotos]);

  const closeGallery = useCallback(() => setGallery(null), []);

  return (
    <>
      {/* ── Sección de carga ─────────────────────────────────────────────── */}
      <section className="px-4 py-8 sm:py-12">
        <div className="text-center mb-6 sm:mb-8">
          <h2 className="font-playfair text-3xl text-olive">Comparte tu Momento</h2>
          <Divider />
        </div>
        <UploadZone onSuccess={fetchPhotos} />
      </section>

      {/* ── Sección de galería ───────────────────────────────────────────── */}
      <section className="px-4 py-12 bg-white/40">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-8">
            <h2 className="font-playfair text-3xl text-olive">Galería de Momentos</h2>
            <Divider />
          </div>

          {failed && (
            <div role="alert" className="max-w-md mx-auto mb-8 p-5 rounded-2xl border border-rose bg-ivory text-center">
              <p className="font-lato text-olive">
                {photos.length
                  ? "No pudimos actualizar la galería. Puede que falten las fotos más recientes."
                  : "No pudimos cargar las fotos. Revisa tu conexión e inténtalo de nuevo."}
              </p>
              <button
                type="button"
                onClick={fetchPhotos}
                disabled={loading}
                className="mt-4 min-h-11 px-6 rounded-full bg-olive text-ivory font-lato font-bold
                           hover:brightness-110 active:scale-[0.98] transition duration-150 disabled:opacity-60"
              >
                {loading ? "Cargando…" : "Reintentar"}
              </button>
            </div>
          )}

          {photos.length > 0 ? (
            <AnimatedMosaic photos={photos} onOpenGallery={(startAt) => setGallery({ startAt })} />
          ) : loading && !failed ? (
            <div className="flex justify-center py-20" role="status" aria-label="Cargando fotos">
              <div className="w-8 h-8 border-2 border-olive border-t-transparent rounded-full animate-spin" />
            </div>
          ) : !failed && (
            <p className="text-center py-16 font-lato text-lg text-olive">
              Aún no hay fotos. ¡Comparte la primera!
            </p>
          )}
        </div>
      </section>

      {/* ── Galería completa ─────────────────────────────────────────────── */}
      {gallery && (
        <GalleryModal photos={photos} startAt={gallery.startAt} onClose={closeGallery} />
      )}
    </>
  );
}
