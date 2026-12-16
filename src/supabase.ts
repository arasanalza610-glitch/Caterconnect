import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://fjnnvcxwrhxqdynqsvdg.supabase.co";
// Public key. Safe in the browser because every table is protected by RLS.
const SUPABASE_ANON_KEY = "sb_publishable_jIx3NMT9SAuij6Qm2C56UQ_J5i_1WU3";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
