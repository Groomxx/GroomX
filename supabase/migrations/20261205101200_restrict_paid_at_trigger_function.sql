-- Trigger functions are not application RPCs; keep execution limited to the backend role.
revoke all on function public.set_groomx_paid_at()
  from public, anon, authenticated;

grant execute on function public.set_groomx_paid_at()
  to service_role;
