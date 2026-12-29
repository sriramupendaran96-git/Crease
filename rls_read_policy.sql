-- Run this in Supabase Dashboard -> SQL Editor so the Vercel frontend
-- can safely READ public.matches using the publishable (anon) key.
-- Writes/upserts remain restricted to your Python script using sb_secret_...

alter table public.matches enable row level security;

drop policy if exists "Allow public read access on matches" on public.matches;

create policy "Allow public read access on matches"
  on public.matches
  for select
  to anon, authenticated
  using (true);
