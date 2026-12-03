import { runAgnesQueue } from "@/services/agnes-video-queue";
export async function POST(request: Request) {
  const secret = process.env.AGNES_RECONCILE_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json(await runAgnesQueue());
}
