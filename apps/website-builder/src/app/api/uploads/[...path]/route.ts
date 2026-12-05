import { NextRequest } from "next/server";
import path from "path";
import { promises as fs } from "fs";

import { getUploadsDir, isSafeUploadFilename, contentTypeFor } from "@/lib/uploads";
import { isR2Configured, getObject, getPublicUrl } from "@/lib/r2";

// GET /api/uploads/<filename> — serves a runtime-uploaded image.
//
// Next.js only serves public/ files that existed at BUILD time, so uploaded
// images cannot be served as static assets. next.config.ts rewrites
// /uploads/:path* here (as an afterFiles rewrite, so genuine build-time files
// in public/uploads still win and are served statically as before).
//
// Lookup order:
//   1. R2_PUBLIC_BASE_URL set → 302 to Cloudflare's CDN, so image bytes never
//      pass through this server at all.
//   2. R2 configured → stream the object back through this route (keeps the
//      bucket private; no public bucket setup needed).
//   3. Otherwise → read from the local uploads directory.
//
// Step 3 also runs as a fallback when step 2 finds nothing in R2, so images
// uploaded to disk BEFORE R2 was switched on keep resolving.
//
// That fallback does NOT apply to step 1. Redirecting is unconditional and
// deliberately so — checking the object exists first would mean a round-trip
// to R2 on every image request, which is exactly the cost the CDN redirect
// exists to avoid. The consequence: on a host WITH a persistent disk, setting
// R2_PUBLIC_BASE_URL orphans any image still only on disk. Upload those to the
// bucket before setting it. On an ephemeral host there is nothing to orphan.
//
// This route is PUBLIC: storefront product images must be visible to
// customers who are not logged in. It only ever returns uploaded media
// (images, and since BS.6 a brand's background video).
//
// BS.6 — BYTE RANGES. Safari/iOS will not play a <video> from a server that
// ignores `Range`, so a request carrying one gets a 206 with just that slice
// (R2 cuts it, so a 30 MB file is never read whole for 64 KB). One range per
// request, which is all a browser asks for when streaming media.

/** "bytes=START-END" / "bytes=START-" / "bytes=-SUFFIX" → inclusive [start, end] within size, or null. */
function parseRange(header: string | null, size: number): [number, number] | null {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start: number;
  let end: number;
  if (m[1] === "") {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start <= end && start < size ? [start, end] : null;
}

const MEDIA_HEADERS = {
  "Accept-Ranges": "bytes",
  // Filenames are UUIDs and content never changes for a given name, so this
  // is safe to cache aggressively.
  "Cache-Control": "public, max-age=31536000, immutable",
};

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const { path: segments } = await params;

    /* PM.2 — A NESTED KEY IS THE NORMAL CASE NOW, AND THIS REFUSED IT.
     *
     * This route was written when uploads were flat — one directory, one
     * `<uuid>.<ext>` per file — and it rejected anything that was not a single
     * segment, on the sound reasoning that a nested path could only be a
     * traversal attempt or a bad record. Then the platform port changed the
     * WRITER: `POST /api/builder/upload` has stored
     * `tenants/<tenantId>/<uuid>.<ext>` ever since, so one tenant's uploads are
     * a distinct prefix in the bucket rather than loose files sharing a
     * namespace.
     *
     * The two halves have disagreed since. Every image uploaded through the
     * console 404s here unless `R2_PUBLIC_BASE_URL` is set — and even the
     * private-bucket branch looked the object up under the bare filename rather
     * than the key it was stored at. It is invisible on a deployment with a
     * public bucket and total on every other one, which is why four audits
     * walked past it: the writer, the storage and the URL are all correct, and
     * only the reader disagrees. Found by uploading a real file through the
     * running console and asking for it back.
     *
     * The traversal guard is kept and applied per SEGMENT, which is stricter
     * than a normalise-and-hope: `isSafeUploadFilename` already refuses `..`,
     * slashes and anything outside `[A-Za-z0-9._-]`, so a segment that passes
     * cannot escape the directory it is joined into. The depth cap is there so
     * a malformed record cannot turn into an unbounded directory walk.
     */
    if (!segments || segments.length < 1 || segments.length > 4) {
      return new Response("Not found", { status: 404 });
    }
    if (!segments.every(isSafeUploadFilename)) {
      return new Response("Not found", { status: 404 });
    }

    const filename = segments[segments.length - 1];
    // The object key is the path as stored — `tenants/<id>/<uuid>.<ext>` — and
    // it is always `/`-joined, including on Windows, because it is a bucket key
    // rather than a filesystem path.
    const key = segments.join("/");

    // 1. Public bucket / custom domain — hand the browser straight to
    //    Cloudflare so this server never carries the image bytes.
    const publicUrl = getPublicUrl(key);
    if (publicUrl) {
      return Response.redirect(publicUrl, 302);
    }

    // 2. Private R2 bucket — proxy the object through this route.
    if (isR2Configured()) {
      const range = req.headers.get("range");
      const ranged = range && /^bytes=\d*-\d*$/.test(range) ? range : undefined;
      const object = await getObject(key, ranged);
      if (object) {
        const partial = Boolean(ranged && object.contentRange);
        return new Response(new Uint8Array(object.body), {
          status: partial ? 206 : 200,
          headers: {
            ...MEDIA_HEADERS,
            "Content-Type": object.contentType ?? contentTypeFor(filename),
            "Content-Length": String(object.body.byteLength),
            ...(partial ? { "Content-Range": object.contentRange! } : {}),
          },
        });
      }
      // Not in R2 — fall through to disk, which covers images uploaded
      // before R2 was enabled.
    }

    // 3. Local disk.
    const uploadsDir = getUploadsDir();
    const filePath = path.join(uploadsDir, ...segments);

    // Defence in depth: even after the per-segment check, confirm the resolved
    // path really is inside the uploads directory before reading it.
    const resolvedDir = path.resolve(uploadsDir);
    const resolvedFile = path.resolve(filePath);
    if (
      resolvedFile !== resolvedDir &&
      !resolvedFile.startsWith(resolvedDir + path.sep)
    ) {
      return new Response("Not found", { status: 404 });
    }

    let file: Buffer;
    try {
      file = await fs.readFile(resolvedFile);
    } catch {
      return new Response("Not found", { status: 404 });
    }

    const span = parseRange(req.headers.get("range"), file.byteLength);
    if (span) {
      const [start, end] = span;
      const slice = file.subarray(start, end + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: {
          ...MEDIA_HEADERS,
          "Content-Type": contentTypeFor(filename),
          "Content-Length": String(slice.byteLength),
          "Content-Range": `bytes ${start}-${end}/${file.byteLength}`,
        },
      });
    }

    return new Response(new Uint8Array(file), {
      status: 200,
      headers: {
        ...MEDIA_HEADERS,
        "Content-Type": contentTypeFor(filename),
        "Content-Length": String(file.byteLength),
      },
    });
  } catch (error) {
    console.error("[api/uploads] error:", error);
    return new Response("Not found", { status: 404 });
  }
}
