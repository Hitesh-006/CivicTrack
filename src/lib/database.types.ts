/** Hand-written to match supabase/migrations. Regenerate with the Supabase CLI later. */
export type AppRole = 'moderator' | 'admin'
export type IssueCategory =
  | 'pothole' | 'damaged_road' | 'garbage' | 'illegal_dumping' | 'blocked_drain' | 'waterlogging'
  | 'streetlight' | 'footpath' | 'water_supply' | 'infrastructure_damage' | 'other'
export type IssueStatus =
  | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'IN_PROGRESS'
  | 'RESOLUTION_PENDING_VERIFICATION' | 'RESOLVED' | 'RECURRING'

/** What the public map functions return. */
export type IssueSummary = {
  id: string
  category: IssueCategory
  title: string
  description: string | null
  status: IssueStatus
  severity: number | null
  lat: number
  lng: number
  created_at: string
}
export type NearbyIssue = IssueSummary & { distance_m: number }

/** One of the signed-in user's own reports, including ones still awaiting review. */
export type MyIssue = {
  id: string
  category: IssueCategory
  title: string
  description: string | null
  severity: number | null
  status: IssueStatus
  place_label: string | null
  lat: number
  lng: number
  created_at: string
  image_paths: string[]
  moderation_note: string | null
  duplicate_of: string | null
}

export type QueueItem = {
  id: string
  category: IssueCategory
  title: string
  description: string | null
  severity: number | null
  place_label: string | null
  lat: number
  lng: number
  created_at: string
  image_paths: string[]
  reporter_name: string | null
  reporter_approved: number
  reporter_rejected: number
}

export type Decision = {
  id: string
  category: IssueCategory
  title: string
  status: IssueStatus
  severity: number | null
  moderation_note: string | null
  duplicate_of: string | null
  reviewed_at: string
  reviewer_name: string | null
}

export type DuplicateCandidate = {
  id: string
  category: IssueCategory
  title: string
  status: IssueStatus
  severity: number | null
  distance_m: number
  created_at: string
}

type ProfileRow = {
  id: string
  display_name: string
  home_locality_id: string | null
  home_locality_text: string | null
  home_place_ref: string | null
  home_lat: number | null
  home_lng: number | null
  home_city: string | null
  home_country_code: string | null
  created_at: string
  updated_at: string
}

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow
        Insert: never
        Update: Partial<
          Pick<
            ProfileRow,
            | 'display_name' | 'home_locality_id' | 'home_locality_text' | 'home_place_ref'
            | 'home_lat' | 'home_lng' | 'home_city' | 'home_country_code'
          >
        >
        Relationships: []
      }
      user_roles: {
        Row: { user_id: string; role: AppRole; granted_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: Record<never, never>
    Functions: {
      issues_in_bounds: {
        Args: {
          min_lng: number; min_lat: number; max_lng: number; max_lat: number
          categories?: IssueCategory[] | null; min_severity?: number | null; max_rows?: number
        }
        Returns: IssueSummary[]
      }
      submit_issue: {
        Args: {
          p_category: IssueCategory; p_title: string; p_description: string | null
          p_lat: number; p_lng: number; p_severity?: number | null
          p_place_label?: string | null; p_image_paths?: string[]
        }
        Returns: string
      }
      my_issues: { Args: Record<never, never>; Returns: MyIssue[] }
      moderation_queue: { Args: { p_limit?: number }; Returns: QueueItem[] }
      moderation_history: { Args: { p_limit?: number }; Returns: Decision[] }
      duplicate_candidates: { Args: { p_issue: string }; Returns: DuplicateCandidate[] }
      moderate_issue: {
        Args: {
          p_issue: string; p_decision: 'approve' | 'reject'; p_note?: string | null
          p_category?: IssueCategory | null; p_severity?: number | null; p_duplicate_of?: string | null
        }
        Returns: IssueStatus
      }
      issues_nearby: {
        Args: {
          center_lat: number; center_lng: number; radius_m?: number
          categories?: IssueCategory[] | null; min_severity?: number | null; max_rows?: number
        }
        Returns: NearbyIssue[]
      }
    }
    Enums: { app_role: AppRole; issue_category: IssueCategory; issue_status: IssueStatus }
    CompositeTypes: Record<never, never>
  }
}
