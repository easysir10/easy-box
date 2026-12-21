import fs from "fs";
import path from "path";

const CANDIDATES: { file: string; name: string }[] = [
  { file: "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", name: "Noto Sans CJK SC" },
  { file: "/usr/share/fonts/opentype/noto-cjk/NotoSansCJK-Regular.ttc", name: "Noto Sans CJK SC" },
  { file: "/usr/share/fonts/truetype/noto-cjk/NotoSansCJK-Regular.ttc", name: "Noto Sans CJK SC" },
  { file: "/usr/share/fonts/opentype/noto/NotoSansCJKsc-Regular.otf", name: "Noto Sans CJK SC" },
  { file: "C:\\Windows\\Fonts\\msyh.ttc", name: "Microsoft YaHei" },
  { file: "C:\\Windows\\Fonts\\msyh.ttf", name: "Microsoft YaHei" },
  { file: "C:\\Windows\\Fonts\\simhei.ttf", name: "SimHei" },
];

export type CjkFont = { file: string; name: string; dir: string };

/** 找一款中文字体，供 ffmpeg libass 烧录字幕 */
export function findCjkFont(): CjkFont | null {
  for (const c of CANDIDATES) {
    if (fs.existsSync(c.file)) return { ...c, dir: path.dirname(c.file) };
  }
  return null;
}

/** ffmpeg subtitles 滤镜路径：正斜杠、转义冒号与单引号 */
export function escapeFfFilterPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}
