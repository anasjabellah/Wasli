export type IconName =
  | 'overview'
  | 'pickups'
  | 'students'
  | 'parents'
  | 'teachers'
  | 'reception'
  | 'classes'
  | 'rooms'
  | 'schedules'
  | 'history'
  | 'reports'
  | 'settings'
  | 'logout'
  | 'menu'
  | 'close'
  | 'bell'
  | 'search'
  | 'plus'
  | 'calendar'
  | 'check'
  | 'view'
  | 'edit'
  | 'archive'
  | 'remove'
  | 'link'
  | 'manage'
  | 'assign'
  | 'deactivate'
  | 'alert'
  | 'info'
  | 'mail'
  | 'phone'
  | 'chevron'
  | 'arrow'
  | 'clock'
  | 'bolt';

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  };
  if (name === 'overview') {
    return (
      <svg {...props}>
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </svg>
    );
  }
  if (name === 'pickups') {
    return (
      <svg {...props}>
        <path d="M4 7h16M4 12h16M4 17h10" />
      </svg>
    );
  }
  if (name === 'students') {
    return (
      <svg {...props}>
        <circle cx="12" cy="8" r="3" />
        <path d="M5 19c1.2-3 3.4-4.5 7-4.5S17.8 16 19 19" />
      </svg>
    );
  }
  if (name === 'parents') {
    return (
      <svg {...props}>
        <circle cx="9" cy="8" r="2.5" />
        <circle cx="16" cy="9" r="2" />
        <path d="M3.5 19c.8-2.6 2.4-4 5.5-4s4.7 1.4 5.5 4" />
        <path d="M15 15.2c1.6-.4 3-.2 4.2 1.3.6.8 1 1.6 1.3 2.5" />
      </svg>
    );
  }
  if (name === 'teachers') {
    return (
      <svg {...props}>
        <circle cx="12" cy="7.5" r="2.6" />
        <path d="M6 19c.9-2.8 2.7-4.2 6-4.2s5.1 1.4 6 4.2" />
        <path d="M8 11.5h8" />
      </svg>
    );
  }
  if (name === 'reception') {
    return (
      <svg {...props}>
        <circle cx="12" cy="6.5" r="2.3" />
        <path d="M8 12.2c.6-1.4 1.8-2.1 4-2.1s3.4.7 4 2.1" />
        <path d="M4.5 19.5h15" />
        <path d="M6.5 19.5v-3.2h11v3.2" />
      </svg>
    );
  }
  if (name === 'classes') {
    return (
      <svg {...props}>
        <path d="M4 19V6.5L12 3l8 3.5V19" />
        <path d="M9 19v-5h6v5" />
      </svg>
    );
  }
  if (name === 'rooms') {
    return (
      <svg {...props}>
        <rect x="4" y="3" width="16" height="18" rx="1.5" />
        <path d="M12 3v18M15.5 12h.01" />
      </svg>
    );
  }
  if (name === 'schedules' || name === 'calendar') {
    return (
      <svg {...props}>
        <rect x="3.5" y="5" width="17" height="15" rx="2" />
        <path d="M8 3.5V7M16 3.5V7M3.5 10h17" />
      </svg>
    );
  }
  if (name === 'history') {
    return (
      <svg {...props}>
        <path d="M4 12a8 8 0 1 0 2.2-5.5" />
        <path d="M4 4v4h4M12 8v5l3 2" />
      </svg>
    );
  }
  if (name === 'reports') {
    return (
      <svg {...props}>
        <path d="M4 19V10M10 19V5M16 19v-7M22 19H2" />
      </svg>
    );
  }
  if (name === 'settings') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.5 1.5M16.5 16.5 18 18M18 6l-1.5 1.5M7.5 16.5 6 18" />
      </svg>
    );
  }
  if (name === 'logout') {
    return (
      <svg {...props}>
        <path d="M9 6H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3M14 16l4-4-4-4M9 12h9" />
      </svg>
    );
  }
  if (name === 'menu') {
    return (
      <svg {...props}>
        <path d="M4 7h16M4 12h16M4 17h16" />
      </svg>
    );
  }
  if (name === 'close') {
    return (
      <svg {...props}>
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    );
  }
  if (name === 'check') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="8" />
        <path d="m8.5 12.2 2.3 2.3 4.7-5" />
      </svg>
    );
  }
  if (name === 'bell') {
    return (
      <svg {...props}>
        <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2H4.5L6 16" />
        <path d="M10 19a2 2 0 0 0 4 0" />
      </svg>
    );
  }
  if (name === 'view') {
    return (
      <svg {...props}>
        <path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12" />
        <circle cx="12" cy="12" r="2.6" />
      </svg>
    );
  }
  if (name === 'edit') {
    return (
      <svg {...props}>
        <path d="M4 20h4L19.2 8.8a2.1 2.1 0 0 0-3-3L5 17v3Z" />
        <path d="m13.2 6.8 3 3" />
      </svg>
    );
  }
  if (name === 'archive') {
    return (
      <svg {...props}>
        <path d="M4 8h16v10.5A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5V8Z" />
        <path d="M3 4.5h18V8H3z" />
        <path d="M10 12.5h4" />
      </svg>
    );
  }
  if (name === 'remove') {
    return (
      <svg {...props}>
        <path d="M5 7h14" />
        <path d="M9 7V5h6v2" />
        <path d="M7.5 7 8.4 19h7.2l.9-12" />
      </svg>
    );
  }
  if (name === 'link') {
    return (
      <svg {...props}>
        <path d="M10 13.5a3.5 3.5 0 0 0 5 0l1.8-1.8a3.5 3.5 0 0 0-5-5L10.5 8" />
        <path d="M14 10.5a3.5 3.5 0 0 0-5 0L7.2 12.3a3.5 3.5 0 0 0 5 5l1.3-1.3" />
      </svg>
    );
  }
  if (name === 'manage') {
    return (
      <svg {...props}>
        <path d="M4 7h4M13 7h7M4 12h8M16 12h4M4 17h2M11 17h9" />
        <circle cx="10" cy="7" r="1.7" />
        <circle cx="14" cy="12" r="1.7" />
        <circle cx="8" cy="17" r="1.7" />
      </svg>
    );
  }
  if (name === 'assign') {
    return (
      <svg {...props}>
        <circle cx="9" cy="8" r="2.5" />
        <path d="M4 18.5c.8-2.6 2.3-3.8 5-3.8 1.1 0 2.1.3 2.9.8" />
        <path d="M16 11v6M13 14h6" />
      </svg>
    );
  }
  if (name === 'deactivate') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="8" />
        <path d="M8 12h8" />
      </svg>
    );
  }
  if (name === 'alert') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v5" />
        <path d="M12 16.2h.01" />
      </svg>
    );
  }
  if (name === 'info') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 11v5" />
        <path d="M12 8h.01" />
      </svg>
    );
  }
  if (name === 'mail') {
    return (
      <svg {...props}>
        <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
        <path d="m4 7 8 6 8-6" />
      </svg>
    );
  }
  if (name === 'phone') {
    return (
      <svg {...props}>
        <path d="M8 3.5h8A1.5 1.5 0 0 1 17.5 5v14a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V5A1.5 1.5 0 0 1 8 3.5Z" />
        <path d="M11 17.5h2" />
      </svg>
    );
  }
  if (name === 'plus') {
    return (
      <svg {...props}>
        <path d="M12 5v14M5 12h14" />
      </svg>
    );
  }
  if (name === 'chevron') {
    return (
      <svg {...props}>
        <path d="m14.5 6-5.5 6 5.5 6" />
      </svg>
    );
  }
  if (name === 'arrow') {
    return (
      <svg {...props}>
        <path d="M7 17 17 7" />
        <path d="M9 7h8v8" />
      </svg>
    );
  }
  if (name === 'clock') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v4.5L15 15" />
      </svg>
    );
  }
  if (name === 'bolt') {
    return (
      <svg {...props}>
        <path d="m13 2-7 11h6l-1 9 8-12h-6l0-8Z" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="11" cy="11" r="6" />
      <path d="M16 16l4 4" />
    </svg>
  );
}
