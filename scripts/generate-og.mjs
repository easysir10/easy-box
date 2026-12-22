import sharp from "sharp";

const output = "public/og-image.png";
const svg = Buffer.from(`
<svg width="1280" height="640" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/>
      <stop offset="0.58" stop-color="#0b4a6f"/>
      <stop offset="1" stop-color="#0284c7"/>
    </linearGradient>
    <linearGradient id="card" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#e0f2fe"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#001b33" flood-opacity="0.28"/>
    </filter>
  </defs>
  <rect width="1280" height="640" fill="url(#bg)"/>
  <circle cx="1105" cy="90" r="230" fill="#38bdf8" opacity="0.13"/>
  <circle cx="1180" cy="560" r="260" fill="#22d3ee" opacity="0.10"/>

  <g transform="translate(72 62)">
    <rect width="64" height="64" rx="16" fill="#38bdf8"/>
    <path d="M32 12 51 23v22L32 56 13 45V23Z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>
    <path d="M13 23 32 34l19-11M32 34v22" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>
    <text x="84" y="42" fill="#ffffff" font-size="38" font-weight="700" font-family="Microsoft YaHei, Segoe UI, sans-serif">EasyBox</text>
  </g>

  <text x="72" y="232" fill="#ffffff" font-size="58" font-weight="700" font-family="Microsoft YaHei, Segoe UI, sans-serif">免费在线文件处理工具箱</text>
  <text x="74" y="292" fill="#dbeafe" font-size="28" font-family="Microsoft YaHei, Segoe UI, sans-serif">视频 · PDF · 图片 · OCR · 字幕 · Office 转换</text>

  <g transform="translate(72 345)">
    <rect width="194" height="48" rx="24" fill="#0ea5e9"/>
    <text x="97" y="32" text-anchor="middle" fill="#ffffff" font-size="21" font-weight="600" font-family="Microsoft YaHei, Segoe UI, sans-serif">全部工具免费</text>
    <rect x="210" width="194" height="48" rx="24" fill="#ffffff" opacity="0.14"/>
    <text x="307" y="32" text-anchor="middle" fill="#e0f2fe" font-size="21" font-weight="600" font-family="Microsoft YaHei, Segoe UI, sans-serif">每日免费额度</text>
    <rect x="420" width="224" height="48" rx="24" fill="#ffffff" opacity="0.14"/>
    <text x="532" y="32" text-anchor="middle" fill="#e0f2fe" font-size="21" font-weight="600" font-family="Microsoft YaHei, Segoe UI, sans-serif">文件自动清理</text>
  </g>

  <text x="74" y="466" fill="#7dd3fc" font-size="23" font-weight="600" font-family="Segoe UI, sans-serif">开源 · 可自托管 · AGPL-3.0</text>
  <text x="74" y="548" fill="#ffffff" font-size="27" font-weight="700" font-family="Segoe UI, sans-serif">box.easysir10.com</text>

  <g transform="translate(878 98)" filter="url(#shadow)">
    <rect width="328" height="444" rx="32" fill="url(#card)"/>
    <rect x="24" y="28" width="280" height="54" rx="16" fill="#0ea5e9"/>
    <text x="164" y="63" text-anchor="middle" fill="#ffffff" font-size="25" font-weight="700" font-family="Microsoft YaHei, Segoe UI, sans-serif">28 款工具在线可用</text>

    <g font-family="Microsoft YaHei, Segoe UI, sans-serif">
      <rect x="24" y="108" width="280" height="76" rx="18" fill="#ffffff"/>
      <circle cx="56" cy="146" r="16" fill="#dcfce7"/>
      <text x="56" y="152" text-anchor="middle" fill="#15803d" font-size="18">✓</text>
      <text x="86" y="140" fill="#0f172a" font-size="21" font-weight="700">视频与音频</text>
      <text x="86" y="166" fill="#64748b" font-size="16">压缩、转码、提取、字幕</text>

      <rect x="24" y="200" width="280" height="76" rx="18" fill="#ffffff"/>
      <circle cx="56" cy="238" r="16" fill="#dbeafe"/>
      <text x="56" y="244" text-anchor="middle" fill="#0369a1" font-size="18">✓</text>
      <text x="86" y="232" fill="#0f172a" font-size="21" font-weight="700">PDF 文档</text>
      <text x="86" y="258" fill="#64748b" font-size="16">合并、拆分、压缩、转 Word</text>

      <rect x="24" y="292" width="280" height="76" rx="18" fill="#ffffff"/>
      <circle cx="56" cy="330" r="16" fill="#ede9fe"/>
      <text x="56" y="336" text-anchor="middle" fill="#6d28d9" font-size="18">✓</text>
      <text x="86" y="324" fill="#0f172a" font-size="21" font-weight="700">图片与文字识别</text>
      <text x="86" y="350" fill="#64748b" font-size="16">抠图、证件照、OCR、改尺寸</text>

      <rect x="24" y="384" width="280" height="38" rx="12" fill="#bae6fd"/>
      <text x="164" y="411" text-anchor="middle" fill="#075985" font-size="18" font-weight="700">无需安装 · 自动清理</text>
    </g>
  </g>
</svg>`);

await sharp(svg).png({ compressionLevel: 9 }).toFile(output);
console.log(`generated ${output}`);
