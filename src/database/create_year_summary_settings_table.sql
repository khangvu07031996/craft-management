CREATE TABLE IF NOT EXISTS year_summary_settings (
    department VARCHAR(255) PRIMARY KEY,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO year_summary_settings (department, is_published)
VALUES ('Xưởng sắt', FALSE)
ON CONFLICT (department) DO NOTHING;

COMMENT ON TABLE year_summary_settings IS 'Cờ công khai hành trình nhìn lại năm theo xưởng';
COMMENT ON COLUMN year_summary_settings.is_published IS 'TRUE khi admin công khai cho nhân viên xem hành trình của chính họ';
