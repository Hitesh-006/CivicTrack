/** Hand-written to match supabase/migrations. Regenerate with the Supabase CLI later. */
export type AppRole = 'moderator' | 'admin'

type ProfileRow = {
  id: string
  display_name: string
  home_locality_id: string | null
  home_locality_text: string | null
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
          Pick<ProfileRow, 'display_name' | 'home_locality_id' | 'home_locality_text'>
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
    Functions: Record<never, never>
    Enums: { app_role: AppRole }
    CompositeTypes: Record<never, never>
  }
}
