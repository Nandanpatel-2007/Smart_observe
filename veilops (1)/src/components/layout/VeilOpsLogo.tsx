export function VeilOpsLogo({ showText = true }: { showText?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0 shrink-0">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <path
          d="M16 3L27 7.5V15.2C27 21.8 22.3 27.6 16 29.5C9.7 27.6 5 21.8 5 15.2V7.5L16 3Z"
          className="fill-[#0EA5C6]/12 dark:fill-[#35C6D8]/14 stroke-[#0EA5C6] dark:stroke-[#35C6D8]"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M11.5 13L16 20.5L20.5 13"
          className="stroke-[#3B66F5] dark:stroke-[#648BFF]"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {showText && (
        <span className="font-display text-base font-bold tracking-tight text-[#172033] dark:text-[#F3F6FC] whitespace-nowrap">
          VEILOPS
        </span>
      )}
    </div>
  );
}
