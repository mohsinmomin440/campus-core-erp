-- Revoke direct RPC execution on auth trigger function from public/anon/authenticated
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
