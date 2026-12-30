export const ToolButton = ({ children, disabled = false, onClick }: { children: string; disabled?: boolean; onClick: () => void }) => (
  <button
    type="button"
    disabled={disabled}
    title={children}
    onClick={onClick}
    className="nodrag h-[25px] min-w-0 flex-1 truncate rounded-[6px] bg-[#252a33] px-[9px] text-[12px] leading-[16px] text-gray-100 transition-colors hover:bg-[#313845] focus-visible:outline-2 focus-visible:outline-sky-300/70 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#252a33]"
  >
    {children}
  </button>
);
