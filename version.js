// version.js — единый источник версии
// Меняется вручную (или CI/pre-commit hook'ом)
window.APP_VERSION = {
  version: '1.5.1',
  build:   '2026-12-09T00:00:00Z',   // ISO, обновляй при релизе
  commit:  'dev'                      // опционально: git short hash
};
