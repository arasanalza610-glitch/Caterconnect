import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://fjnnvcxwrhxqdynqsvdg.supabase.co";
// Public anon key. Safe in the browser because every table is protected by RLS.
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZqbm52Y3h3cmh4cWR5bnFzdmRnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcyNjI3OTEsImV4cCI6MjExMjgzODc5MX0.GB7F64EJJ-48kHrtqbhs3AlZYUKcJDPQ7LBr19sEcbo";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
