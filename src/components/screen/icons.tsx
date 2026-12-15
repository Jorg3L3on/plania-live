import type { ReactNode, SVGProps } from "react";

// The handful of icons Light draws, inline: no icon package in the bundle. All are decorative (aria-hidden); the
// control that holds one carries the name.
function Icon({ children, size = 16, ...props }: SVGProps<SVGSVGElement> & { size?: number; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}
type P = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number };

export const SearchIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Icon>
);
export const StreamIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3 7h18M3 12h18M3 17h18" />
    <circle cx="15" cy="7" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="8" cy="12" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="17" cy="17" r="1.6" fill="currentColor" stroke="none" />
  </Icon>
);
export const IdeaIcon = (p: P) => (
  <Icon {...p}>
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />
  </Icon>
);
export const HealthIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
  </Icon>
);
export const PlusIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const CloseIcon = (p: P) => (
  <Icon {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
);
export const CheckIcon = (p: P) => (
  <Icon {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);
