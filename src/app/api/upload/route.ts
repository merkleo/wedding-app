import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureFolder, uploadFile, uploadMeta, invalidatePhotosCache } from "@/lib/nextcloud";
import { processPolaroid, generateThumbnail } from "@/lib/imageProcessor";
import { isAllowedImage } from "@/lib/imageTypes";
import { runOnce } from "@/lib/uploadRegistry";
import type { UploadResult } from "@/lib/types";

const MAX_INPUT_SIZE = 50 * 1024 * 1024; // 50 MB (antes de comprimir)

// El cliente envía chunks de 5 fotos; 20 da margen holgado y evita que
// un request malicioso con cientos de archivos agote RAM/CPU del servidor.
const MAX_FILES_PER_REQUEST = 20;

// Coincide con maxLength={300} del textarea — el límite del cliente es
// solo UX, este es el que realmente protege.
const MAX_MESSAGE_LENGTH = 300;

// Con archivos WebP comprimidos en cliente (~400-700 KB), la RAM por foto es mínima.
// 5 permite procesar el chunk entero de una vez sin esperas entre fotos.
const MAX_CONCURRENT = 5;

const CLIENT_ID = /^[\w-]{16,64}$/;

class FormatError extends Error {}

/** Limita cuántas tareas corren a la vez; el turno pasa directo al siguiente. */
function createLimiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    else active++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

export async function POST(req: NextRequest) {
  try {
    const form    = await req.formData();
    const files   = form.getAll("files").filter((f): f is File => f instanceof File);
    const ids     = form.getAll("ids").map(String);
    const message = ((form.get("message") as string | null)?.trim() ?? "")
      .slice(0, MAX_MESSAGE_LENGTH);

    if (!files.length) {
      return NextResponse.json({ error: "No se recibieron archivos" }, { status: 400 });
    }
    if (files.length > MAX_FILES_PER_REQUEST) {
      return NextResponse.json(
        { error: `Máximo ${MAX_FILES_PER_REQUEST} fotos por envío` },
        { status: 400 }
      );
    }

    await ensureFolder();

    // Solo el procesamiento (CPU) ocupa turno. Las subidas a NextCloud corren
    // fuera del límite, así la CPU sigue con otra foto mientras la red trabaja.
    const withCpuSlot = createLimiter(MAX_CONCURRENT);

    const savePhoto = async (file: File, base: string) => {
      const [processed, thumb] = await withCpuSlot(async () => {
        const raw = Buffer.from(await file.arrayBuffer());
        try {
          return await Promise.all([
            processPolaroid(raw, message || undefined),
            generateThumbnail(raw),
          ]);
        } catch (err) {
          console.error("[upload] imagen no procesable", err);
          throw new FormatError();
        }
      });

      const filename = `${base}.webp`;
      await Promise.all([
        uploadFile(filename,             processed, "image/webp"),
        uploadFile(`${base}.thumb.webp`, thumb,     "image/webp"),
        message ? uploadMeta(filename, message) : Promise.resolve(),
      ]);
    };

    // Cada foto informa su propio resultado: el cliente reintenta solo las que
    // fallaron, y runOnce() evita guardar dos veces la misma.
    const results: UploadResult[] = await Promise.all(
      files.map(async (file, i): Promise<UploadResult> => {
        const id = CLIENT_ID.test(ids[i] ?? "") ? ids[i] : randomUUID();

        if (!isAllowedImage(file))      return { id, ok: false, error: "format" };
        if (file.size > MAX_INPUT_SIZE) return { id, ok: false, error: "size" };

        try {
          await runOnce(id, (base) => savePhoto(file, base));
          return { id, ok: true };
        } catch (err) {
          if (err instanceof FormatError) return { id, ok: false, error: "format" };
          // El detalle (URLs internas, respuestas WebDAV) solo va al log
          console.error("[upload]", err);
          return { id, ok: false, error: "server" };
        }
      })
    );

    // Las fotos nuevas deben aparecer de inmediato en el próximo listado
    if (results.some((r) => r.ok)) invalidatePhotosCache();

    return NextResponse.json({ results });
  } catch (err) {
    console.error("[upload]", err);
    return NextResponse.json(
      { error: "No se pudieron procesar las fotos. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
