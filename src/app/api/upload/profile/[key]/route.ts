import { getPrisma } from "@/lib/prisma";

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!/^profile-[a-f0-9-]{36}$/.test(key)) return new Response(null, { status: 404 });
  const media = await getPrisma().mediaAsset.findUnique({ where: { key } });
  if (!media) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(media.bytes), {
    headers: { "Content-Type": media.contentType, "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
