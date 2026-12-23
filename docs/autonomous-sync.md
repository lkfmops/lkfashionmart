# Autonomous sync — single source of truth

Admin catalog + storefront settings + delivery tariff (server DB) are the
only inputs. Everything customer/channel-facing derives from them; no
product, price, category, FAQ, delivery or brand value is hardcoded.

| Surface                                      | Derived from                               | Sync                                                                        |
| -------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------- |
| Storefront, PDP meta/schema, sitemap, robots | Catalog + settings + tariff                | 60s revalidate + cache tags                                                 |
| Google Merchant feed + shipping              | Catalog + settings + tariff zones          | Scheduled fetch (daily) + automatic item updates from PDP structured data   |
| Meta / TikTok catalog feeds                  | Same mapped items                          | Scheduled fetch                                                             |
| Feed completeness                            | `GET /api/v1/storefront/feeds/health.json` | Scheduled check; `ok:false` lists exclusions and unconfirmed zone estimates |
| Delivery page + shippingDetails              | Active tariff zones/estimates              | Blank estimate = unpublished, never invented                                |

## Official-rule gates that cannot be automated yet

- Google Business Profile posts via API require Google-approved Basic API
  access (verified profile 60+ days, owner/manager email, Cloud project);
  quota is 0 until approved. Until then GBP products come from Merchant
  Center; do not scrape or automate the GBP web UI.
- `handlingTime` and the suburban estimate stay unpublished until the
  owner confirms them in admin (tariff estimates).
- Review/aggregateRating schema only from genuine visible reviews.
- Social posts/reels stay preview-gated by owner rule; the system prepares
  data-driven drafts, a human approves the exact creative.
