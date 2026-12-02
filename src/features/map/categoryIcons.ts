import {
  Building2, CircleHelp, Construction, Droplet, Droplets, Footprints, Lightbulb, Route, Trash2, Truck, Waves,
  type LucideIcon,
} from 'lucide-react'
import type { IssueCategory } from '@/lib/database.types'

/** One symbol per category, so markers can be told apart without relying on colour. */
export const categoryIcons: Record<IssueCategory, LucideIcon> = {
  pothole: Construction,
  damaged_road: Route,
  garbage: Trash2,
  illegal_dumping: Truck,
  blocked_drain: Droplets,
  waterlogging: Waves,
  streetlight: Lightbulb,
  footpath: Footprints,
  water_supply: Droplet,
  infrastructure_damage: Building2,
  other: CircleHelp,
}
