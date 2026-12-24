import { Suspense } from "react";
import PageContent from "@/components/PageContent";
import QRCodeDisplay from "@/components/QRCodeDisplay";

// ─── Divider ornamental ──────────────────────────────────

function OrnamentalDivider() {
  return (
    <div className="flex items-center justify-center gap-4 py-2">
      <div className="h-px flex-1 max-w-xs bg-gradient-to-r from-transparent to-sage" />
      <svg
        className="w-5 h-5 text-sage shrink-0"
        viewBox="0 0 20 20"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M10 2l1.8 5.4H18l-4.9 3.6 1.8 5.4L10 13l-4.9 3.4 1.8-5.4L2 7.4h6.2z" />
      </svg>
      <div className="h-px flex-1 max-w-xs bg-gradient-to-l from-transparent to-sage" />
    </div>
  );
}

// ─── Pétalo decorativo — puramente CSS, sin JS ────────────────────────────────

interface PetalProps {
  left: string;
  width: number;
  height: number;
  rotate: number;
  duration: number;
  delay: number;
}

function Petal({ left, width, height, rotate, duration, delay }: PetalProps) {
  return (
    <div
      className="petal"
      aria-hidden="true"
      style={{
        left,
        bottom: "6%",
        width:  `${width}px`,
        height: `${height}px`,
        transform: `rotate(${rotate}deg)`,
        animationDuration: `${duration}s`,
        animationDelay:    `${delay}s`,
      }}
    />
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────

export default function HomePage() {
  const coupleNames = process.env.COUPLE_NAMES ?? "Los Novios";
  const weddingDate = process.env.WEDDING_DATE ?? "";
  const appUrl      = process.env.APP_URL       ?? "http://localhost:3000";
  const shareText   = `Comparte tus fotos de la boda de ${coupleNames} aquí: ${appUrl}`;

  return (
    <main className="min-h-screen">

      {/* ── Hero ──────────────────────────────────────────────────────────────── */}
      <section className="relative py-12 sm:py-24 px-4 text-center overflow-hidden">

        {/* Anillos concéntricos */}
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center" aria-hidden="true">
          <div className="w-[340px] h-[340px] rounded-full border border-rose/50 absolute" />
          <div className="w-[530px] h-[530px] rounded-full border border-sage/30 absolute" />
          <div className="w-[750px] h-[750px] rounded-full border border-sage/20 absolute" />
        </div>

        {/* Pétalos flotantes — posiciones y tiempos distintos para no sincronizarse */}
        <Petal left="7%"  width={10} height={18} rotate={30}  duration={13} delay={0}   />
        <Petal left="20%" width={8}  height={14} rotate={-20} duration={16} delay={3.5} />
        <Petal left="50%" width={13} height={21} rotate={55}  duration={12} delay={1.5} />
        <Petal left="73%" width={9}  height={16} rotate={-40} duration={15} delay={5}   />
        <Petal left="89%" width={11} height={19} rotate={25}  duration={14} delay={2.5} />
        <Petal left="36%" width={7}  height={13} rotate={70}  duration={18} delay={8}   />

        {/* Contenido — cada elemento entra escalonado con fade-in-up */}
        <div className="relative z-10 max-w-3xl mx-auto space-y-5">

          <p
            className="font-lato text-sm tracking-[0.3em] text-olive uppercase animate-fade-in-up"
            style={{ animationDelay: "0.1s" }}
          >
            ♡ &nbsp;Álbum de Boda&nbsp; ♡
          </p>

          <div className="animate-fade-in-up" style={{ animationDelay: "0.25s" }}>
            <OrnamentalDivider />
          </div>

          <h1
            className="font-playfair text-5xl sm:text-7xl text-olive leading-tight animate-fade-in-up"
            style={{ animationDelay: "0.4s" }}
          >
            {coupleNames}
          </h1>

          {weddingDate && (
            <p
              className="font-lato text-olive tracking-widest text-base animate-fade-in-up"
              style={{ animationDelay: "0.55s" }}
            >
              {weddingDate}
            </p>
          )}

          <div className="animate-fade-in-up" style={{ animationDelay: "0.65s" }}>
            <OrnamentalDivider />
          </div>

          <p
            className="font-lato text-olive text-base max-w-md mx-auto leading-relaxed animate-fade-in-up"
            style={{ animationDelay: "0.8s" }}
          >
            Cada foto que compartas formará parte de nuestro recuerdo más especial.
          </p>

        </div>
      </section>

      {/* ── Upload + Gallery ────────────────────────────────────────────────── */}
      <PageContent />

      {/* ── QR Code ─────────────────────────────────────────────────────────── */}
      <section className="py-16 px-4 text-center border-t border-sage/40">
        <h2 className="font-playfair text-3xl text-olive mb-2">
          Comparte el Álbum
        </h2>
        <p className="font-lato text-olive mb-6 max-w-md mx-auto">
          Envía el enlace a otros invitados o muéstrales el código para que suban sus fotos
        </p>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center min-h-14 px-8 mb-10 rounded-xl bg-olive text-ivory
                     font-lato font-bold text-lg hover:brightness-110 active:scale-[0.98] transition duration-150"
        >
          Compartir por WhatsApp
        </a>
        <Suspense fallback={
          <div className="flex items-center justify-center h-44">
            <span className="inline-block w-8 h-8 border-2 border-sage border-t-olive rounded-full animate-spin" />
          </div>
        }>
          <QRCodeDisplay url={appUrl} />
        </Suspense>
      </section>

      {/* ── Footer ──────────────────────────────────────────────────────────── */}
      <footer className="py-8 text-center border-t border-sage/40">
        <p className="font-playfair text-olive text-sm italic">
          {coupleNames} {weddingDate && `· ${weddingDate}`}
        </p>
      </footer>

    </main>
  );
}
