-- PostgreSQL Row Level Security (RLS) Policies for BDTMS
-- Apply in Supabase SQL Editor or via Alembic/psql after tables are created.

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE collectors ENABLE ROW LEVEL SECURITY;
ALTER TABLE sentences ENABLE ROW LEVEL SECURITY;
ALTER TABLE sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE annotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE annotation_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE change_logs ENABLE ROW LEVEL SECURITY;

-- Helper function: current app user role from users table via auth.uid()
CREATE OR REPLACE FUNCTION public.current_app_role() RETURNS text AS $$
  SELECT role FROM public.users WHERE auth_user_id = auth.uid()::text AND is_active = true LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.current_app_user_id() RETURNS text AS $$
  SELECT id FROM public.users WHERE auth_user_id = auth.uid()::text AND is_active = true LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Users: users see self; admin sees all
CREATE POLICY users_select_self_or_admin ON users
  FOR SELECT USING (id = public.current_app_user_id() OR public.current_app_role() = 'admin');

-- Sentences: admin sees all; collectors only see/edit own draft or revision_requested
CREATE POLICY sentences_admin_all ON sentences
  FOR ALL USING (public.current_app_role() = 'admin');

CREATE POLICY sentences_collector_select_own ON sentences
  FOR SELECT USING (
    collector_id IN (SELECT id FROM collectors WHERE user_id = public.current_app_user_id())
  );

CREATE POLICY sentences_collector_insert_own ON sentences
  FOR INSERT WITH CHECK (
    collector_id IN (SELECT id FROM collectors WHERE user_id = public.current_app_user_id())
  );

CREATE POLICY sentences_collector_update_own ON sentences
  FOR UPDATE USING (
    collector_id IN (SELECT id FROM collectors WHERE user_id = public.current_app_user_id())
    AND status IN ('draft', 'revision_requested')
  );

-- Annotations: blind independent annotation — annotator sees own or adjudicated/gold; admin sees all
CREATE POLICY annotations_admin_all ON annotations
  FOR ALL USING (public.current_app_role() = 'admin');

CREATE POLICY annotations_annotator_own ON annotations
  FOR ALL USING (annotator_id = public.current_app_user_id());

-- Change logs: append-only (no UPDATE or DELETE allowed via RLS)
CREATE POLICY change_logs_admin_select ON change_logs
  FOR SELECT USING (public.current_app_role() = 'admin');

CREATE POLICY change_logs_insert_authenticated ON change_logs
  FOR INSERT WITH CHECK (public.current_app_user_id() IS NOT NULL);
