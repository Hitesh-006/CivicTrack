import {
  Activity,
  ClipboardList,
  House,
  LayoutDashboard,
  Map,
  MessageSquare,
  Plus,
  User,
  Vote,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = { to: string; label: string; icon: LucideIcon }

export const mainNav: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/explore', label: 'Explore map', icon: Map },
  { to: '/report', label: 'Report issue', icon: Plus },
  { to: '/neighbourhood', label: 'My neighbourhood', icon: House },
  { to: '/my-reports', label: 'My reports', icon: ClipboardList },
  { to: '/surveys', label: 'Surveys', icon: Vote },
]

export const secondaryNav: NavItem[] = [
  { to: '/feedback', label: 'Feedback', icon: MessageSquare },
  { to: '/status', label: 'System status', icon: Activity },
  { to: '/profile', label: 'Profile', icon: User },
]
