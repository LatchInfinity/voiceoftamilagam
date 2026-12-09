import { authorizeMedia } from "@/lib/auth/media-access";
import { jsonError } from "@/lib/auth/http";
import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { randomUUID } from "node:crypto";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    await authorizeMedia(request, "upload");
  } catch (error) {
    return jsonError(error);
  }
  // Reject oversized or unsized (chunked) bodies before formData() buffers them in memory.
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (!Number.isFinite(declaredLength) || declaredLength <= 0 || declaredLength > MAX_SIZE + 64 * 1024) {
    return NextResponse.json({ error: "File too large. Maximum 5MB" }, { status: 413 });
  }
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!(file instanceof File)) return NextResponse.json({ error: "No file provided" }, { status: 400 });

    if (!ALLOWED.includes(file.type)) {
      return NextResponse.json({ error: "Invalid file type. Allowed: jpg, jpeg, png, webp" }, { status: 400 });
    }
    if (file.size > MAX_SIZE) {
      return NextResponse.json({ error: "File too large. Maximum 5MB" }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const valid = file.type === "image/webp"
      ? bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
      : file.type === "image/png"
        ? bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
        : bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
    if (!valid) return NextResponse.json({ error: "Invalid image data" }, { status: 400 });
    if (isPrismaConfigured() || process.env.VERCEL) {
      const key = `profile-${randomUUID()}`;
      await getPrisma().mediaAsset.create({ data: { key, bytes, size: bytes.length, contentType: file.type } });
      return NextResponse.json({ url: `/api/upload/profile/${key}` });
    }
    const uploadDir = path.join(process.cwd(), "public", "uploads", "profile");
    await mkdir(uploadDir, { recursive: true });

    const ext = file.type === "image/webp" ? "webp" : file.type === "image/png" ? "png" : "jpg";
    const filename = `profile-${randomUUID()}.${ext}`;
    await writeFile(path.join(uploadDir, filename), bytes);

    return NextResponse.json({ url: `/uploads/profile/${filename}` });
  } catch (err) {
    console.error("[Upload] Error:", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
