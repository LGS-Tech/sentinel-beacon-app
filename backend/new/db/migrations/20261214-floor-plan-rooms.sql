ALTER TABLE floor_plans
  ADD COLUMN IF NOT EXISTS room_regions JSONB NOT NULL DEFAULT '[]'::jsonb;
