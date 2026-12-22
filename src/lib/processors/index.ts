import { compressVideo, convertAudio, convertVideo, cutAudio, cutVideo, extractAudio, makeGif } from "./video";
import { compressImages, convertImages, mergeImages, renameImages, resizeImages, shrinkToSize, splitImage, watermarkImages } from "./images";
import { imagesToPdf, mergePdfs, splitPdf, stampPdf } from "./pdf";
import { makeIdPhoto } from "./idphoto";
import { mattingImages } from "./matting";
import { runOcr } from "./ocr";
import { convertOfficeToPdf } from "./office";
import { transcribeSubtitle } from "./subtitle";
import { convertPdfToWord } from "./pdf2word";
import { compressPdf } from "./pdfcompress";
import { organizePdf, pdfToImages } from "./pdfTools";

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
    case "video-convert":
      return convertVideo(ctx);
    case "video-cut":
      return cutVideo(ctx);
    case "gif-maker":
      return makeGif(ctx);
    case "audio-extract":
      return extractAudio(ctx);
    case "audio-cut":
      return cutAudio(ctx);
    case "audio-convert":
      return convertAudio(ctx);
    case "pdf-merge":
      return mergePdfs(ctx);
    case "pdf-split":
      return splitPdf(ctx);
    case "pdf-stamp":
      return stampPdf(ctx);
    case "pdf-organize":
      return organizePdf(ctx);
    case "pdf-to-images":
      return pdfToImages(ctx);
    case "pdf-compress":
      return compressPdf(ctx);
    case "img2pdf":
      return imagesToPdf(ctx);
    case "image-compress":
      return compressImages(ctx);
    case "image-watermark":
      return watermarkImages(ctx);
    case "image-rename":
      return renameImages(ctx);
    case "image-convert":
      return convertImages(ctx);
    case "image-shrink":
      return shrinkToSize(ctx);
    case "image-resize":
      return resizeImages(ctx);
    case "image-merge":
      return mergeImages(ctx);
    case "image-split":
      return splitImage(ctx);
    case "idphoto":
      return makeIdPhoto(ctx);
    case "image-matting":
      return mattingImages(ctx);
    case "ocr":
      return runOcr(ctx);
    case "office2pdf":
      return convertOfficeToPdf(ctx);
    case "video-subtitle":
      return transcribeSubtitle(ctx);
    case "pdf2word":
      return convertPdfToWord(ctx);
    default:
      throw new Error(`未知工具：${toolId}`);
  }
}
