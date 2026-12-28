// Small line icons for the sidebar nav, drawn in the same stroke style as the brand mark.
function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

export const DashboardIcon = () => (
  <Icon>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="4" rx="1.5" />
    <rect x="13" y="11" width="7" height="9" rx="1.5" />
    <rect x="4" y="14" width="7" height="6" rx="1.5" />
  </Icon>
);

export const LeadsIcon = () => (
  <Icon>
    <circle cx="9" cy="8" r="3" />
    <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
    <path d="M16 8.5a2.5 2.5 0 1 0 0-5" />
    <path d="M14.5 20c.2-3 1.6-5.3 4-6" />
  </Icon>
);

export const InboxIcon = () => (
  <Icon>
    <path d="M4 5h16v11H9l-5 4z" />
  </Icon>
);

export const FollowUpIcon = () => (
  <Icon>
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l3 2" />
    <path d="M9 2h6" />
  </Icon>
);

export const TeamIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="3.2" />
    <circle cx="17" cy="9" r="2.6" />
    <path d="M2.5 20c0-3.3 2.5-6 5.5-6s5.5 2.7 5.5 6" />
    <path d="M14.5 14.3c2.6.3 4.5 2.6 4.5 5.7" />
  </Icon>
);

export const ReportsIcon = () => (
  <Icon>
    <path d="M4 20V10" />
    <path d="M11 20V4" />
    <path d="M18 20v-7" />
    <path d="M3 20h18" />
  </Icon>
);

export const IntegrationIcon = () => (
  <Icon>
    <path d="M9 2v4" />
    <path d="M15 2v4" />
    <rect x="6" y="6" width="12" height="7" rx="2" />
    <path d="M12 13v4" />
    <circle cx="12" cy="20" r="2" />
  </Icon>
);
