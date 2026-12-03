// Backward-compatible alias. Provider routing now happens from the local
// parent record so an in-flight GRS-AI task can switch to KIE transparently.
export const runtime = "nodejs";
export { GET } from "@/app/api/image-generation-status/route";
