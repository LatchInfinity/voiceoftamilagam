import { ILLUSTRATION_KEYS, renderIllustrationSvg } from "@/lib/illustrations/scenes";

// Every scene is prerendered at build time as /illustrations/<key>.svg; unknown names get a 404 below.
export const dynamic = "force-static";

export function generateStaticParams() {
  return ILLUSTRATION_KEYS.map((key) => ({ file: `${key}.svg` }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const svg = file.endsWith(".svg") ? renderIllustrationSvg(file.slice(0, -4)) : null;
  if (!svg) return new Response("Not found", { status: 404 });

  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
