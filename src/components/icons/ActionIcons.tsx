import React from "react";

// Small line icons for menus, buttons and badges. One style for all of them: 24px grid,
// 1.8 stroke, round joins, drawn in currentColor so they follow the theme. Always next to
// a text label, so they are hidden from screen readers.

const Line = ({ children }: { readonly children: React.ReactNode }) => (
  <svg
    className="ui-icon"
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

const STAR = "M12 6.6l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z";

// Close Friends: a white star on a green disc, the mark people know from their stories.
export const CloseFriendsIcon = () => (
  <svg className="ui-icon icon-close-friends" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="var(--close-friends)" />
    <path d={STAR} fill="#fff" />
  </svg>
);

export const CloseFriendsRemoveIcon = () => (
  <Line>
    <circle cx="12" cy="12" r="9.2" />
    <path d={STAR} />
    <path d="M5.5 18.5l13-13" />
  </Line>
);

export const EyeIcon = () => (
  <Line>
    <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="2.8" />
  </Line>
);

export const EyeOffIcon = () => (
  <Line>
    <path d="M9.9 5.7A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a15.6 15.6 0 0 1-2.6 3.4M6.3 7.3C3.9 8.9 2.5 12 2.5 12s3.5 6.5 9.5 6.5c1.6 0 3-.4 4.2-1" />
    <path d="M9.9 10a2.8 2.8 0 0 0 4 4" />
    <path d="M3.5 3.5l17 17" />
  </Line>
);

export const TagIcon = () => (
  <Line>
    <path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l7.9 7.9a1 1 0 0 1 0 1.4l-7.7 7.7a1 1 0 0 1-1.4 0z" />
    <circle cx="8.2" cy="8.2" r="1.5" />
  </Line>
);

export const UserMinusIcon = () => (
  <Line>
    <circle cx="9.5" cy="8" r="3.8" />
    <path d="M2.5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6" />
    <path d="M16 11h6" />
  </Line>
);

export const ClearIcon = () => (
  <Line>
    <path d="M6 6l12 12M18 6L6 18" />
  </Line>
);

export const PageIcon = () => (
  <Line>
    <rect x="4" y="3.5" width="16" height="17" rx="2" />
    <path d="M8 8.5h8M8 12h8M8 15.5h5" />
  </Line>
);

export const ListIcon = () => (
  <Line>
    <path d="M9 6.5h11M9 12h11M9 17.5h11" />
    <path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" strokeWidth="2.6" />
  </Line>
);

export const VerifiedIcon = () => (
  <Line>
    <path d="M12 2.8l2.2 1.6 2.7-.1.9 2.6 2.2 1.6-.8 2.6.8 2.6-2.2 1.6-.9 2.6-2.7-.1L12 21.2l-2.2-1.6-2.7.1-.9-2.6L4 15.5l.8-2.6L4 10.3l2.2-1.6.9-2.6 2.7.1z" />
    <path d="M8.8 12.2l2.2 2.2 4.3-4.6" />
  </Line>
);

export const LockIcon = () => (
  <Line>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
    <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
  </Line>
);

export const NoPhotoIcon = () => (
  <Line>
    <circle cx="12" cy="12" r="9.2" />
    <circle cx="12" cy="10" r="3" />
    <path d="M6.5 18.2c1.2-2 3.2-3 5.5-3s4.3 1 5.5 3" />
  </Line>
);

export const CopyIcon = () => (
  <Line>
    <rect x="8.5" y="8.5" width="12" height="12" rx="2" />
    <path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" />
  </Line>
);

export const FileCodeIcon = () => (
  <Line>
    <path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z" />
    <path d="M14 3.5v5h5" />
    <path d="M10.5 12.5l-2 2 2 2M13.5 12.5l2 2-2 2" />
  </Line>
);

export const TableIcon = () => (
  <Line>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10" />
  </Line>
);

// Pending requests: cancel a request and send it again.
export const RecycleIcon = () => (
  <Line>
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
    <path d="M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
    <path d="M20 20v-4h-4" />
  </Line>
);

// Pending requests: a request that is waiting (clock).
export const ClockIcon = () => (
  <Line>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Line>
);

// Pending requests: load the export file.
export const FileUploadIcon = () => (
  <Line>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
    <path d="M12 17v-6M9.5 13.5L12 11l2.5 2.5" />
  </Line>
);
