/**
 * The app's icons: Tabler, one stroke weight. Use `<Icon name="map-pin" />`; the names
 * are listed in src/lib/icon-names.ts. An icon inherits the text colour and, by default,
 * the text size (1.25em), like the icon font in the design reference.
 */
import type { Icon as TablerIcon } from '@tabler/icons-react'
import {
  IconAd,
  IconAdjustments,
  IconAlarm,
  IconAlertTriangle,
  IconArrowsExchange,
  IconArrowsShuffle,
  IconAward,
  IconBan,
  IconBell,
  IconBook,
  IconBookmark,
  IconBookmarkFilled,
  IconBookmarks,
  IconBooks,
  IconCalendar,
  IconCalendarEvent,
  IconCalendarOff,
  IconCalendarPlus,
  IconCamera,
  IconCash,
  IconChartBar,
  IconChartPie,
  IconCheck,
  IconCheckbox,
  IconChevronLeft,
  IconChevronRight,
  IconCircle,
  IconCircleCheck,
  IconCirclePlus,
  IconClock,
  IconClockCheck,
  IconCompass,
  IconConfetti,
  IconCopy,
  IconCreditCard,
  IconCrown,
  IconDeviceMobile,
  IconDots,
  IconDownload,
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconFeather,
  IconFlag,
  IconFlame,
  IconGift,
  IconHandFinger,
  IconHeart,
  IconHeartFilled,
  IconHelpCircle,
  IconHome,
  IconHourglass,
  IconIdBadge2,
  IconInfoCircle,
  IconLanguage,
  IconLayoutGrid,
  IconLink,
  IconList,
  IconListDetails,
  IconLock,
  IconLogout,
  IconMail,
  IconMapPin,
  IconMedal,
  IconMessage,
  IconMessageCircle,
  IconMessagePlus,
  IconMessages,
  IconMicrophone2,
  IconMinus,
  IconMoodEmpty,
  IconMoodKid,
  IconPalette,
  IconPencil,
  IconPhoto,
  IconPin,
  IconPlug,
  IconPlus,
  IconQrcode,
  IconQuote,
  IconReceipt,
  IconRefresh,
  IconRepeat,
  IconRosette,
  IconScan,
  IconSearch,
  IconSend,
  IconSettings,
  IconShare,
  IconShieldCheck,
  IconSparkles,
  IconSpeakerphone,
  IconStar,
  IconStarFilled,
  IconTicket,
  IconTrash,
  IconTrophy,
  IconUpload,
  IconUser,
  IconUserCheck,
  IconUserPlus,
  IconUsers,
  IconUsersGroup,
  IconVideo,
  IconWorld,
  IconWriting,
  IconX,
} from '@tabler/icons-react'
import type { IconName } from '#/lib/icon-names'

const ICONS: Record<IconName, TablerIcon> = {
  ad: IconAd,
  adjustments: IconAdjustments,
  alarm: IconAlarm,
  'alert-triangle': IconAlertTriangle,
  'arrows-exchange': IconArrowsExchange,
  'arrows-shuffle': IconArrowsShuffle,
  award: IconAward,
  ban: IconBan,
  bell: IconBell,
  book: IconBook,
  bookmark: IconBookmark,
  'bookmark-filled': IconBookmarkFilled,
  bookmarks: IconBookmarks,
  books: IconBooks,
  calendar: IconCalendar,
  'calendar-event': IconCalendarEvent,
  'calendar-off': IconCalendarOff,
  'calendar-plus': IconCalendarPlus,
  camera: IconCamera,
  cash: IconCash,
  'chart-bar': IconChartBar,
  'chart-pie': IconChartPie,
  check: IconCheck,
  checkbox: IconCheckbox,
  'chevron-left': IconChevronLeft,
  'chevron-right': IconChevronRight,
  circle: IconCircle,
  'circle-check': IconCircleCheck,
  'circle-plus': IconCirclePlus,
  clock: IconClock,
  'clock-check': IconClockCheck,
  compass: IconCompass,
  confetti: IconConfetti,
  copy: IconCopy,
  'credit-card': IconCreditCard,
  crown: IconCrown,
  'device-mobile': IconDeviceMobile,
  dots: IconDots,
  download: IconDownload,
  'external-link': IconExternalLink,
  eye: IconEye,
  'eye-off': IconEyeOff,
  feather: IconFeather,
  flag: IconFlag,
  flame: IconFlame,
  gift: IconGift,
  'hand-finger': IconHandFinger,
  heart: IconHeart,
  'heart-filled': IconHeartFilled,
  'help-circle': IconHelpCircle,
  home: IconHome,
  hourglass: IconHourglass,
  'id-badge-2': IconIdBadge2,
  'info-circle': IconInfoCircle,
  language: IconLanguage,
  'layout-grid': IconLayoutGrid,
  link: IconLink,
  list: IconList,
  'list-details': IconListDetails,
  lock: IconLock,
  logout: IconLogout,
  mail: IconMail,
  'map-pin': IconMapPin,
  medal: IconMedal,
  message: IconMessage,
  'message-circle': IconMessageCircle,
  'message-plus': IconMessagePlus,
  messages: IconMessages,
  'microphone-2': IconMicrophone2,
  minus: IconMinus,
  'mood-empty': IconMoodEmpty,
  'mood-kid': IconMoodKid,
  palette: IconPalette,
  pencil: IconPencil,
  photo: IconPhoto,
  pin: IconPin,
  plug: IconPlug,
  plus: IconPlus,
  qrcode: IconQrcode,
  quote: IconQuote,
  receipt: IconReceipt,
  refresh: IconRefresh,
  repeat: IconRepeat,
  rosette: IconRosette,
  scan: IconScan,
  search: IconSearch,
  send: IconSend,
  settings: IconSettings,
  share: IconShare,
  'shield-check': IconShieldCheck,
  sparkles: IconSparkles,
  speakerphone: IconSpeakerphone,
  star: IconStar,
  'star-filled': IconStarFilled,
  ticket: IconTicket,
  trash: IconTrash,
  trophy: IconTrophy,
  upload: IconUpload,
  user: IconUser,
  'user-check': IconUserCheck,
  'user-plus': IconUserPlus,
  users: IconUsers,
  'users-group': IconUsersGroup,
  video: IconVideo,
  world: IconWorld,
  writing: IconWriting,
  x: IconX,
}

export type { IconName }

export function Icon({
  name,
  size = '1.25em',
  className,
  label,
}: {
  name: IconName
  /** Any CSS length, or a number of pixels. */
  size?: number | string
  className?: string
  /** Set only when the icon stands alone and carries meaning; otherwise it is decorative. */
  label?: string
}) {
  const Drawn = ICONS[name]
  return (
    <Drawn
      size={size}
      stroke={1.75}
      className={className ? `ic ${className}` : 'ic'}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
    />
  )
}

// Named icons used by screens written before the icon set moved to Tabler.
type LegacyProps = { className?: string; filled?: boolean }
const legacy = (name: IconName) => (props: LegacyProps) => (
  <Icon name={name} size={24} className={props.className} />
)
export const HomeIcon = legacy('home')
export const CompassIcon = legacy('compass')
export const PlusIcon = legacy('circle-plus')
export const BellIcon = legacy('bell')
export const ChatIcon = legacy('message-circle')
export const BackIcon = legacy('chevron-left')
export const ClockIcon = legacy('clock')
export const PinIcon = legacy('map-pin')
export const SearchIcon = legacy('search')
export const CloseIcon = legacy('x')
export const ImageIcon = legacy('photo')
export const PencilIcon = legacy('pencil')
export const ShareIcon = legacy('share')
export const TicketIcon = legacy('ticket')
export const PeopleIcon = legacy('users')
export const UserIcon = legacy('user')
export const ChevronIcon = legacy('chevron-right')
