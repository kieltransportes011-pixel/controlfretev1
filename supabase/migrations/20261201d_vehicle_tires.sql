-- Controle de pneus (aplicada em 29/11/2026).
-- Tabela nova, aditiva: não muda nada do que já existe. Mesmo padrão de segurança das outras tabelas da Frota
-- (cada pessoa só vê e mexe nos próprios pneus).

CREATE TABLE IF NOT EXISTS public.vehicle_tires (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  position text NOT NULL,
  brand text,
  fire_number text,                 -- número de fogo
  installed_km integer NOT NULL CHECK (installed_km >= 0),
  installed_date date NOT NULL DEFAULT current_date,
  last_rotation_km integer,
  recaps integer NOT NULL DEFAULT 0 CHECK (recaps >= 0),
  status text NOT NULL DEFAULT 'em_uso' CHECK (status IN ('em_uso', 'estoque', 'descartado')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.vehicle_tires ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own vehicle tires" ON public.vehicle_tires
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_vehicle_tires_vehicle_id ON public.vehicle_tires(vehicle_id);
