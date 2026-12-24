import QRCode from "qrcode";

export default async function QRCodeDisplay({ url }: { url: string }) {
  const svg = await QRCode.toString(url, {
    type: "svg",
    width: 180,
    margin: 2,
    color: { dark: "#4F5D47", light: "#F7F4EE" },
    errorCorrectionLevel: "M",
  });

  return (
    <div className="flex flex-col items-center gap-4">

      {/* Marco ornamental — ancho y alto fijos para que las esquinas
          envuelvan exactamente el QR sin depender del flujo flex */}
      <div
        className="relative mx-auto flex items-center justify-center"
        style={{ width: 230, height: 230 }}
      >
        {/* Esquinas decorativas */}
        <div className="absolute top-0 left-0   w-5 h-5 border-t-2 border-l-2 border-sage" />
        <div className="absolute top-0 right-0  w-5 h-5 border-t-2 border-r-2 border-sage" />
        <div className="absolute bottom-0 left-0  w-5 h-5 border-b-2 border-l-2 border-sage" />
        <div className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-sage" />

        {/* QR centrado dentro del marco */}
        <div
          className="p-3 bg-ivory rounded-2xl shadow-inner border border-sage/40"
          dangerouslySetInnerHTML={{ __html: svg }}
          style={{ width: 205, height: 205 }}
        />
      </div>

      <p className="text-olive text-sm font-lato">
        Escanea para abrir el álbum desde tu celular
      </p>
      <a href={url} className="inline-flex items-center min-h-11 text-olive text-sm font-lato underline underline-offset-4 break-all">
        {url}
      </a>

    </div>
  );
}
