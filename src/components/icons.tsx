type IconProps = { className?: string; filled?: boolean }

/** One stroke weight and one 24px grid for every icon in the app. */
function Icon({ className, children, filled }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export const HomeIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />
  </Icon>
)
export const CompassIcon = (p: IconProps) => (
  <Icon {...p} filled={false}>
    <circle cx="12" cy="12" r="8.5" fill={p.filled ? 'currentColor' : 'none'} />
    <path
      d="m15.5 8.5-2 5-5 2 2-5z"
      stroke={p.filled ? 'var(--ground)' : 'currentColor'}
      fill={p.filled ? 'var(--ground)' : 'none'}
    />
  </Icon>
)
export const PlusIcon = (p: IconProps) => (
  <Icon {...p} filled={false}>
    <circle cx="12" cy="12" r="8.5" fill={p.filled ? 'currentColor' : 'none'} />
    <path d="M12 8.5v7M8.5 12h7" stroke={p.filled ? 'var(--ground)' : 'currentColor'} />
  </Icon>
)
export const BellIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2h-14z" />
    <path d="M10 20.5a2.2 2.2 0 0 0 4 0" fill="none" />
  </Icon>
)
export const ChatIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 4.5c4.4 0 8 3 8 6.8s-3.600 6.800-8 6.800c-.9 0-1.800-.1-2.600-.4L5 19.500l1-3.400c-1.300-1.200-2-2.900-2-4.800 0-3.800 3.600-6.800 8-6.800z" />
  </Icon>
)
export const SearchIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </Icon>
)
export const ClockIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.500" />
    <path d="M12 7.5V12l3 2" />
  </Icon>
)
export const PinIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 21s6.500-5.600 6.500-10.500a6.500 6.500 0 0 0-13 0C5.500 15.400 12 21 12 21z" />
    <circle cx="12" cy="10.5" r="2.200" />
  </Icon>
)
export const BackIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M14.500 5.500 8 12l6.500 6.500" />
  </Icon>
)
export const ShareIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 15V4.500M8 8l4-3.500L16 8M6 12.500V18a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5.500" />
  </Icon>
)
export const CloseIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m7 7 10 10M17 7 7 17" />
  </Icon>
)
export const TicketIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 8.500A1.500 1.500 0 0 1 5.500 7h13A1.500 1.500 0 0 1 20 8.500V10a2 2 0 0 0 0 4v1.500a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 15.500V14a2 2 0 0 0 0-4z" />
  </Icon>
)
export const PeopleIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="9" cy="9" r="3" />
    <path d="M3.500 18.500c.6-2.900 2.800-4.500 5.500-4.500s4.900 1.600 5.500 4.500M15.500 6.300a3 3 0 0 1 0 5.400M17 14.300c1.900.5 3.100 1.900 3.500 4.200" />
  </Icon>
)
export const UserIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="9" r="3.500" />
    <path d="M5 19.500c.8-3.200 3.500-5 7-5s6.200 1.800 7 5" />
  </Icon>
)
export const ImageIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <circle cx="9" cy="10" r="1.5" />
    <path d="m5 18 5-5 3.5 3.5L16 14l3.5 3.5" />
  </Icon>
)
export const PencilIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z" />
    <path d="m14.5 7.5 3 3" />
  </Icon>
)
export const ChevronIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m9 5 7 7-7 7" />
  </Icon>
)
