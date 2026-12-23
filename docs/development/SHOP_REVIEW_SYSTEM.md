# GroomX Shop Review System

## Implemented

- Added additive `shop_reviews` migration.
- Removed dummy review names, comments, counts, and partner review placeholders.
- Added public review retrieval.
- Added customer-authenticated submit/update/delete endpoints.
- Added one-review-per-shop-per-customer database uniqueness.
- Added 1–5 rating database validation.
- Added dynamic average rating and review count in the customer shop details view.
- Added read-only genuine customer reviews to partner shop management.

## Database

Migration:

- `supabase/migrations/20261223143000_groomx_shop_reviews.sql`

Table fields:

- `id`
- `shop_id`
- `customer_id`
- `rating`
- `review_text`
- `created_at`
- `updated_at`

Policies:

- Public read for reviews belonging to verified shops.
- Authenticated customers insert/update/delete only their own rows.
- Unique `(shop_id, customer_id)` prevents duplicate reviews.
- Backend derives customer identity from the authenticated Supabase user.

## API

- `GET /shops/:shopId/reviews`
- `POST /shops/:shopId/reviews`
- `DELETE /shops/:shopId/reviews?reviewId=:reviewId`

## Testing

Passed:

- Frontend lint.
- Frontend TypeScript.
- Backend TypeScript.
- 26 backend tests.
- Dummy-review source search returned no matches.
- Supabase dry run identified the pending review migration and did not apply it.

## Remaining manual verification

- Apply migration only after explicit approval.
- Test customer submit/edit/delete and duplicate prevention.
- Test another customer cannot modify existing reviews.
- Test partner read-only review visibility.
- Test Android submit/reload behavior.
