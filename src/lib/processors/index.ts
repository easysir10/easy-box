import { compressVideo, cutAudio, extractAudio } from "./video";
import { compressImages, renameImages, watermarkImages } from "./images";
import { imagesToPdf, mergePdfs, splitPdf } from "./pdf";

export type ProcessCtx = {
  inputDir: string;
  outputDir: string;
  params: Record<string, string | number>;
  files: { name: string; path: string }[];
};

export async function processTool(toolId: string, ctx: ProcessCtx): Promise<void> {
  switch (toolId) {
    case "video-compress":
      return compressVideo(ctx);
    case "audio-extract":
      return extractAudio(ctx);
    case "audio-cut":
      return cutAudio(ctx);
    case "pdf-merge":
      return mergePdfs(ctx);
    case "pdf-split":
      return splitPdf(ctx);
    case "img2pdf":
      return imagesToPdf(ctx);
    case "image-compress":
      return compressImages(ctx);
    case "image-watermark":
      return watermarkImages(ctx);
    case "image-rename":
      return renameImages(ctx);
    default:
      throw new Error(`未知工具：${toolId}`);
  }
}
