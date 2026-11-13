-- Distinct checks can share an account and timestamp after an offline import.
alter table public.verifications add column id uuid default gen_random_uuid() primary key;
