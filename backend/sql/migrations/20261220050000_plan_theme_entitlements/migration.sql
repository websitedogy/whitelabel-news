ALTER TABLE "Plan"
  ADD COLUMN "allowedThemeIds" TEXT[] NOT NULL DEFAULT
    ARRAY['modern','classic','magazine'];

UPDATE "Plan"
SET "allowedThemeIds" =
  CASE
    WHEN slug = 'free' THEN ARRAY['modern']
    WHEN slug = 'starter' THEN ARRAY['modern','classic']
    ELSE ARRAY['modern','classic','magazine']
  END;
