import {
  Activity,
  Bell,
  ClipboardList,
  House,
  Landmark,
  LayoutDashboard,
  Map,
  MessageSquare,
  Plus,
  ShieldCheck,
  User,
  UsersRound,
  Vote,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = { to: string; labelKey: string; icon: LucideIcon }

export const mainNav: NavItem[] = [
  { to: '/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
  { to: '/explore', labelKey: 'nav.explore', icon: Map },
  { to: '/report', labelKey: 'nav.report', icon: Plus },
  { to: '/neighbourhood', labelKey: 'nav.neighbourhood', icon: House },
  { to: '/areas', labelKey: 'nav.areas', icon: Landmark },
  { to: '/my-reports', labelKey: 'nav.myReports', icon: ClipboardList },
  { to: '/notifications', labelKey: 'nav.notifications', icon: Bell },
  { to: '/surveys', labelKey: 'nav.surveys', icon: Vote },
]

export const secondaryNav: NavItem[] = [
  { to: '/feedback', labelKey: 'nav.feedback', icon: MessageSquare },
  { to: '/status', labelKey: 'nav.status', icon: Activity },
  { to: '/profile', labelKey: 'nav.profile', icon: User },
]

/** Shown only to moderators and admins; the database checks the role again on every action. */
export const moderationNav: NavItem = { to: '/moderation', labelKey: 'nav.moderation', icon: ShieldCheck }

/** Shown only to admins. */
export const adminNav: NavItem = { to: '/team', labelKey: 'nav.team', icon: UsersRound }
