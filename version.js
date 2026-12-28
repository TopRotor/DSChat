// version.js — единый источник версии
// Меняется вручную (или CI/pre-commit hook'ом)
window.APP_VERSION = {
  version: '1.9.0-dev',
  build:   '2026-12-27T00:00:00Z',   // ISO, обновляй при релизе
  commit:  'dev'                      // опционально: git short hash
};
