-- Refresh PostgREST's schema cache after confirming database objects and grants.
-- This does not change tables, policies, functions, or user data.
NOTIFY pgrst, 'reload schema';
