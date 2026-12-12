ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_media_assets_user_id ON media_assets(user_id);
