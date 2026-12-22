"use client";

import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  wrapperClassName?: string;
};

/** 带显示/隐藏按钮的密码输入框；不改变原有 name、autocomplete 与键盘提交行为。 */
export default function PasswordInput({
  className = "",
  wrapperClassName = "",
  style,
  ...props
}: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={`relative ${wrapperClassName}`}>
      <input
        {...props}
        type={visible ? "text" : "password"}
        className={className}
        style={{ ...style, paddingRight: "2.75rem" }}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        onMouseDown={(e) => e.preventDefault()}
        aria-label={visible ? "隐藏密码" : "显示密码"}
        aria-pressed={visible}
        title={visible ? "隐藏密码" : "显示密码"}
        data-password-toggle
        className="absolute inset-y-0 right-1 flex w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40"
      >
        {visible ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-[18px] w-[18px]"
            aria-hidden="true"
          >
            <path d="M3 3l18 18" />
            <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
            <path d="M9.9 4.2A10.7 10.7 0 0 1 12 4c5.5 0 9.5 5.1 9.5 8 0 1.1-.7 2.6-1.9 4.1" />
            <path d="M6.3 6.3C4.2 7.9 2.5 10.2 2.5 12c0 2.9 4 8 9.5 8 1.6 0 3.1-.4 4.4-1.1" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-[18px] w-[18px]"
            aria-hidden="true"
          >
            <path d="M2.5 12C2.5 9.1 6.5 4 12 4s9.5 5.1 9.5 8-4 8-9.5 8-9.5-5.1-9.5-8Z" />
            <circle cx="12" cy="12" r="2.6" />
          </svg>
        )}
      </button>
    </div>
  );
}
