import { SITE } from "@/lib/site";

export function BrandMark({ className = "h-8.5 w-8.5" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="eb-logo-bg" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#eb-logo-bg)" />
      <path d="M16 6.5L24.5 11.2L16 15.9L7.5 11.2L16 6.5Z" fill="#FFFFFF" />
      <path d="M7.5 12.6L15.2 16.9V25.5L7.5 21.2V12.6Z" fill="#E0F2FE" />
      <path d="M24.5 12.6L16.8 16.9V25.5L24.5 21.2V12.6Z" fill="#BAE6FD" />
    </svg>
  );
}

export default function BrandLogo() {
  const isDefault = SITE.name === "EasyBox";
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandMark className="h-8.5 w-8.5 shrink-0" />
      <span className="text-[20px] font-bold tracking-[-0.025em] text-slate-900">
        {isDefault ? (
          <>
            Easy<span className="text-sky-600">Box</span>
          </>
        ) : (
          SITE.name
        )}
      </span>
    </span>
  );
}
