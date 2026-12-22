import type { ToolCategory } from "@/lib/pricing";

export type CategoryTheme = {
  iconBg: string;
  iconText: string;
  badgeBg: string;
  badgeText: string;
  hoverBorder: string;
  label: string;
};

export function getCategoryTheme(category: ToolCategory): CategoryTheme {
  switch (category) {
    case "media":
      return {
        iconBg: "bg-sky-50",
        iconText: "text-sky-600",
        badgeBg: "bg-sky-50",
        badgeText: "text-sky-700",
        hoverBorder: "hover:border-sky-300",
        label: "音视频",
      };
    case "pdf":
      return {
        iconBg: "bg-blue-50",
        iconText: "text-blue-600",
        badgeBg: "bg-blue-50",
        badgeText: "text-blue-700",
        hoverBorder: "hover:border-sky-300",
        label: "PDF 文档",
      };
    case "image":
      return {
        iconBg: "bg-cyan-50",
        iconText: "text-cyan-600",
        badgeBg: "bg-cyan-50",
        badgeText: "text-cyan-700",
        hoverBorder: "hover:border-sky-300",
        label: "图片处理",
      };
    default:
      return {
        iconBg: "bg-slate-100",
        iconText: "text-slate-600",
        badgeBg: "bg-slate-100",
        badgeText: "text-slate-600",
        hoverBorder: "hover:border-sky-300",
        label: "效率工具",
      };
  }
}

export default function ToolIcon({
  id,
  className = "h-5 w-5",
}: {
  id: string;
  className?: string;
}) {
  const props = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };

  switch (id) {
    case "video-compress":
      return (
        <svg {...props}>
          <rect x="2" y="5" width="15" height="14" rx="2.5" />
          <path d="m17 10 5-3v10l-5-3" />
          <path d="M6.5 12h6" />
          <path d="m8.5 10-2 2 2 2" />
          <path d="m10.5 10 2 2-2 2" />
        </svg>
      );
    case "audio-extract":
      return (
        <svg {...props}>
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      );
    case "audio-cut":
      return (
        <svg {...props}>
          <circle cx="6" cy="6" r="3" />
          <circle cx="6" cy="18" r="3" />
          <path d="M20 4 8.12 15.88" />
          <path d="M14.47 14.48 20 20" />
          <path d="M8.12 8.12 12 12" />
        </svg>
      );
    case "pdf-merge":
      return (
        <svg {...props}>
          <path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3" />
          <path d="M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3" />
          <path d="M12 7v10" />
          <path d="m9 10 3-3 3 3" />
          <path d="m9 14 3 3 3-3" />
        </svg>
      );
    case "pdf-split":
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8" />
          <path d="M8 17h5" />
        </svg>
      );
    case "img2pdf":
      return (
        <svg {...props}>
          <rect x="3" y="3" width="18" height="18" rx="2.5" />
          <circle cx="9" cy="9" r="1.5" />
          <path d="m21 15-4.5-4.5a2 2 0 0 0-2.83 0L6 18" />
        </svg>
      );
    case "image-compress":
      return (
        <svg {...props}>
          <path d="M4 14h6v6" />
          <path d="M20 10h-6V4" />
          <path d="m14 10 7-7" />
          <path d="m3 21 7-7" />
        </svg>
      );
    case "image-watermark":
      return (
        <svg {...props}>
          <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
          <path d="M9.5 14.5 14.5 9.5" />
        </svg>
      );
    case "image-rename":
      return (
        <svg {...props}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      );
    case "video-convert":
      return (
        <svg {...props}>
          <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
          <path d="M21 3v5h-5" />
          <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
          <path d="M3 21v-5h5" />
        </svg>
      );
    case "video-cut":
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M7 4v16" />
          <path d="M17 4v16" />
          <path d="M3 9h4" />
          <path d="M3 15h4" />
          <path d="M17 9h4" />
          <path d="M17 15h4" />
        </svg>
      );
    case "gif-maker":
      return (
        <svg {...props}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m10 9 5 3-5 3z" />
        </svg>
      );
    case "audio-convert":
      return (
        <svg {...props}>
          <path d="M3 18v-4a9 9 0 0 1 18 0v4" />
          <rect x="3" y="14" width="4" height="6" rx="2" />
          <rect x="17" y="14" width="4" height="6" rx="2" />
        </svg>
      );
    case "image-convert":
      return (
        <svg {...props}>
          <rect x="8" y="8" width="12" height="12" rx="2" />
          <path d="M4 16V4a2 2 0 0 1 2-2h12" />
          <path d="m11 15 2-3 2 2 2-3" />
        </svg>
      );
    case "image-shrink":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5" />
          <circle cx="12" cy="12" r="1" />
        </svg>
      );
    case "image-resize":
      return (
        <svg {...props}>
          <path d="M15 3h6v6" />
          <path d="M9 21H3v-6" />
          <path d="m21 3-7 7" />
          <path d="m3 21 7-7" />
        </svg>
      );
    case "image-merge":
      return (
        <svg {...props}>
          <path d="m12 3 8 4.5-8 4.5L4 7.5z" />
          <path d="m4 12.5 8 4.5 8-4.5" />
          <path d="m4 17 8 4.5 8-4.5" />
        </svg>
      );
    case "image-split":
      return (
        <svg {...props}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M12 3v18" />
          <path d="M3 12h18" />
        </svg>
      );
    case "pdf-stamp":
      return (
        <svg {...props}>
          <path d="M4 9h16" />
          <path d="M4 15h16" />
          <path d="M10 3 8 21" />
          <path d="M16 3l-2 18" />
        </svg>
      );
    case "pdf-organize":
      return (
        <svg {...props}>
          <rect x="4" y="3" width="12" height="16" rx="2" />
          <path d="M8 8h4M8 12h4" />
          <path d="M18 8h2v12a1 1 0 0 1-1 1h-8" />
          <path d="m6 18 2 2-2 2" />
        </svg>
      );
    case "pdf-to-images":
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <circle cx="9" cy="13" r="1.5" />
          <path d="m19 20-4-4-3 3-1-1-3 3" />
        </svg>
      );
    case "pdf2word":
      return (
        <svg {...props}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="m8 13 1.5 5 1.5-3.5 1.5 3.5L14 13" />
        </svg>
      );
    case "monitor-subscription":
      return (
        <svg {...props}>
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
      );
    case "invite-maker":
      return (
        <svg {...props}>
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </svg>
      );
    case "idphoto":
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9.5" cy="10.5" r="2" />
          <path d="M6.5 16c.6-1.5 1.8-2.2 3-2.2s2.4.7 3 2.2" />
          <path d="M15 9h3" />
          <path d="M15 13h3" />
        </svg>
      );
    case "video-subtitle":
      return (
        <svg {...props}>
          <rect x="2" y="4" width="20" height="16" rx="2.5" />
          <path d="M7 13h4" />
          <path d="M15 13h2" />
          <path d="M7 16h2" />
          <path d="M13 16h4" />
        </svg>
      );
    case "image-matting":
      return (
        <svg {...props}>
          <path d="m5 19 8-8" />
          <path d="M13.5 3.5v4" />
          <path d="M11.5 5.5h4" />
          <path d="m18.5 12.5 3 3-6 6-4-1-1-4z" />
        </svg>
      );
    case "ocr":
      return (
        <svg {...props}>
          <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8" />
          <path d="M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8" />
          <path d="M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16" />
          <path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
          <path d="M8 9.5h8" />
          <path d="M8 13h2.5" />
          <path d="M13.5 13H16" />
          <path d="M8 16.5h5" />
        </svg>
      );
    case "office2pdf":
      return (
        <svg {...props}>
          <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
          <path d="M14 3v6h6" />
          <path d="M8 15.5h8" />
          <path d="M12 12.5v6" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M9 12h6" />
          <path d="M12 9v6" />
        </svg>
      );
  }
}
