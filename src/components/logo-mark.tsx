export function LogoMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M12 2.5 21 7v10l-9 4.5L3 17V7l9-4.5Z"
        fill="#ff5a1f"
        fillOpacity="0.14"
      />
      <path
        d="M12 2.5 21 7v10l-9 4.5L3 17V7l9-4.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M3 7l9 4.5L21 7" stroke="currentColor" strokeWidth="1.4" />
      <path d="M12 11.5v10" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
