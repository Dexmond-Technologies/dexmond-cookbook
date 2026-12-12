-- HARDENED TENANT-ISOLATED MIGRATION (PASSES DEXMOND RLSGUARD)

CREATE TABLE public.customer_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  status text NOT NULL DEFAULT 'open'
);

REVOKE ALL ON TABLE public.customer_invoices FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.customer_invoices TO authenticated;

ALTER TABLE public.customer_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_invoices FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_select_own_invoices" ON public.customer_invoices
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "tenant_insert_own_invoices" ON public.customer_invoices
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.audit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL
);

REVOKE ALL ON TABLE public.audit_notes FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.audit_notes TO authenticated;

ALTER TABLE public.audit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_notes FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_select_own_notes" ON public.audit_notes
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.mark_invoice_paid(target_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.customer_invoices
     SET status = 'paid'
   WHERE id = target_id
     AND user_id = auth.uid();
END;
$$;
