// Database types for supabase-js, in the shape that `supabase gen types typescript` writes.
// Keep in step with supabase/migrations/. Regenerate with:
//   npx supabase gen types typescript --local > src/db-types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      progress: {
        Row: {
          user_id: string;
          game: string;
          guesses: Json;
          solved_at: string | null;
          gave_up_at: string | null;
          updated_at: string;
        };
        Insert: {
          user_id?: string;
          game: string;
          guesses?: Json;
          solved_at?: string | null;
          gave_up_at?: string | null;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          game?: string;
          guesses?: Json;
          solved_at?: string | null;
          gave_up_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          user_id: string;
          nickname: string;
          updated_at: string;
        };
        Insert: {
          user_id?: string;
          nickname: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          nickname?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      delete_my_account: {
        Args: { [_ in never]: never };
        Returns: undefined;
      };
      game_stats: {
        Args: { p_game: string };
        Returns: Json;
      };
      player_ranking: {
        Args: { [_ in never]: never };
        Returns: Json;
      };
      ping: {
        Args: { [_ in never]: never };
        Returns: number;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
}
