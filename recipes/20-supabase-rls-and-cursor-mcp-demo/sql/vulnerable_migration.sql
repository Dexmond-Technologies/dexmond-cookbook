-- INTENTIONALLY VULNERABLE EXAMPLE (DO NOT DEPLOY)
-- Demonstrates 4 common AI-generated Supabase/PostgreSQL security bugs caught by Dexmond RLSGuard.

-- Bug 1: Public table created WITHOUT `ENABLE ROW LEVEL SECURITY`
CREATE TABLE public.customer_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  amount_cents integer NOT NULL,
  status text NOT NULL DEFAULT 'open'
);

-- Bug 2: Direct privilege grant to anonymous role
GRANT SELECT, INSERT ON TABLE public.customer_invoices TO anon;

-- Bug 3: Permissive USING (true) policy exposes every tenant's rows
CREATE TABLE public.audit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  body text NOT NULL
);
ALTER TABLE public.audit_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "allow_all_select" ON public.audit_notes
  FOR SELECT USING (true);

-- Bug 4: SECURITY DEFINER function missing locked `SET search_path`
CREATE OR REPLACE FUNCTION public.mark_invoice_paid(target_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.customer_invoices SET status = 'paid' WHERE id = target_id;
END;
$$;
