-- NetBridge AI — Non-destructive Row Level Security (RLS) Migration
-- Enables RLS on all 23 tables in public schema and enforces strict
-- user-ownership policies using Supabase Auth (`auth.uid()`).
-- Existing rows (including `usr-demo-kaviya`) are NOT modified or deleted.

-- 1. Enable RLS on every public table
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trusted_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journey_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journey_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_statistics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_sos_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_delivery_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_postcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_privacy_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_theme_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_coverage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_dead_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.signal_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_measurements ENABLE ROW LEVEL SECURITY;

-- 2. Users table (owner only via `id`)
DROP POLICY IF EXISTS "users_select_own" ON public.users;
DROP POLICY IF EXISTS "users_insert_own" ON public.users;
DROP POLICY IF EXISTS "users_update_own" ON public.users;
DROP POLICY IF EXISTS "users_delete_own" ON public.users;

CREATE POLICY "users_select_own" ON public.users
  FOR SELECT TO authenticated
  USING ((select auth.uid())::text = id);

CREATE POLICY "users_insert_own" ON public.users
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid())::text = id);

CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE TO authenticated
  USING ((select auth.uid())::text = id)
  WITH CHECK ((select auth.uid())::text = id);

CREATE POLICY "users_delete_own" ON public.users
  FOR DELETE TO authenticated
  USING ((select auth.uid())::text = id);

-- 3. User-owned tables (15 tables keyed by `user_id`)
DO $$
DECLARE
  tbl text;
  user_tables text[] := ARRAY[
    'user_profiles',
    'trusted_contacts',
    'saved_routes',
    'journey_history',
    'journey_checkins',
    'travel_statistics',
    'network_alerts',
    'emergency_sos_records',
    'emergency_events',
    'achievements',
    'travel_memories',
    'travel_postcards',
    'notifications',
    'user_privacy_settings',
    'user_theme_settings'
  ];
BEGIN
  FOREACH tbl IN ARRAY user_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_select_own" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_insert_own" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_update_own" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_delete_own" ON public.%I', tbl, tbl);

    EXECUTE format(
      'CREATE POLICY "%s_select_own" ON public.%I FOR SELECT TO authenticated USING ((select auth.uid())::text = user_id)',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_insert_own" ON public.%I FOR INSERT TO authenticated WITH CHECK ((select auth.uid())::text = user_id)',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_update_own" ON public.%I FOR UPDATE TO authenticated USING ((select auth.uid())::text = user_id) WITH CHECK ((select auth.uid())::text = user_id)',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY "%s_delete_own" ON public.%I FOR DELETE TO authenticated USING ((select auth.uid())::text = user_id)',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 4. Emergency delivery status (owned via parent `emergency_sos_records.user_id`)
DROP POLICY IF EXISTS "emergency_delivery_status_select_own" ON public.emergency_delivery_status;
DROP POLICY IF EXISTS "emergency_delivery_status_insert_own" ON public.emergency_delivery_status;
DROP POLICY IF EXISTS "emergency_delivery_status_update_own" ON public.emergency_delivery_status;
DROP POLICY IF EXISTS "emergency_delivery_status_delete_own" ON public.emergency_delivery_status;

CREATE POLICY "emergency_delivery_status_select_own" ON public.emergency_delivery_status
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.emergency_sos_records s
      WHERE s.id = emergency_delivery_status.sos_record_id
        AND s.user_id = (select auth.uid())::text
    )
  );

CREATE POLICY "emergency_delivery_status_insert_own" ON public.emergency_delivery_status
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.emergency_sos_records s
      WHERE s.id = emergency_delivery_status.sos_record_id
        AND s.user_id = (select auth.uid())::text
    )
  );

CREATE POLICY "emergency_delivery_status_update_own" ON public.emergency_delivery_status
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.emergency_sos_records s
      WHERE s.id = emergency_delivery_status.sos_record_id
        AND s.user_id = (select auth.uid())::text
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.emergency_sos_records s
      WHERE s.id = emergency_delivery_status.sos_record_id
        AND s.user_id = (select auth.uid())::text
    )
  );

CREATE POLICY "emergency_delivery_status_delete_own" ON public.emergency_delivery_status
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.emergency_sos_records s
      WHERE s.id = emergency_delivery_status.sos_record_id
        AND s.user_id = (select auth.uid())::text
    )
  );

-- 5. Shared read-only network reference tables (authenticated read; backend DB-owner writes)
DO $$
DECLARE
  tbl text;
  ref_tables text[] := ARRAY[
    'network_operators',
    'network_coverage_records',
    'network_dead_zones',
    'signal_history',
    'community_measurements'
  ];
BEGIN
  FOREACH tbl IN ARRAY ref_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_select_authenticated" ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "%s_select_authenticated" ON public.%I FOR SELECT TO authenticated USING (true)',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 6. schema_migrations has RLS enabled with NO client policies (internal backend only).
