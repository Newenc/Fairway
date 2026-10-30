import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

// Off-chain relay for pickup address and chat. Never holds keys or funds.
// null until the project's .env.local is filled in.
export const supabase = url && key ? createClient(url, key) : null;
