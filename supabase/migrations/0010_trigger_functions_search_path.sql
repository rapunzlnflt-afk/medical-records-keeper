-- Pin search_path on the 7 trigger helpers flagged by the Supabase advisor
-- (function_search_path_mutable). Behavior is unchanged: they only use
-- auth.uid() (schema-qualified) and now() (pg_catalog, always searched).
--
-- The project (mpanuzarzcfgjbheepmj) is shared with Pawfolio, so this also
-- covers the two pawfolio_* helpers from pet-care-planner's migrations.
-- Applied live 2026-12-07 as migration "trigger_functions_search_path".
alter function public.set_updated_at()                 set search_path = '';
alter function public.pawfolio_set_updated_at()        set search_path = '';
alter function public.devices_set_user_id()            set search_path = '';
alter function public.reminders_set_user_id()          set search_path = '';
alter function public.daily_nudges_set_user_id()       set search_path = '';
alter function public.pawfolio_devices_set_user_id()   set search_path = '';
alter function public.pawfolio_reminders_set_user_id() set search_path = '';
