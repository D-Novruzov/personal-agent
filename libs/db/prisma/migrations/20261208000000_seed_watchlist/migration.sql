-- Seed the watchlist. Idempotent: tickers already on the list are left as they are
-- (including any per-ticker threshold). No per-ticker overrides: the default applies.
INSERT INTO "watchlist_items" ("ticker") VALUES
  ('AAPL'), ('MSFT'), ('GOOGL'), ('AMZN'), ('META'),
  ('NVDA'), ('AMD'), ('AVGO'), ('TSM'), ('MU'),
  ('INTC'), ('ASML'), ('QCOM'), ('SPY'), ('SMH')
ON CONFLICT ("ticker") DO NOTHING;
