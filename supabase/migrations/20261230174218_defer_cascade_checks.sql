begin;
-- Auth deletion cascades via both batches and accounts. Check the references
-- once both paths finish, including reversals spanning different batches.
alter table public.postings alter constraint postings_user_id_account_fkey deferrable initially deferred;
alter table public.journals alter constraint journals_user_id_undo_fkey deferrable initially deferred;
commit;
