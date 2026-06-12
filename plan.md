# Smart Tourist Discovery App — Production-Ready Product & Engineering Plan

## 1. Product Summary

Build a premium mobile app for tourists who arrive in a new city, share their location, and instantly get the best nearby places to visit, eat, explore, photograph, and experience. The app should feel like a smart local guide: fast, trustworthy, beautiful, personalized, and useful even when the user has no plan.

The product is not a generic map clone. Its value is ranking, curation, context, personalization, and tourist-focused decision support. The app combines real place data, geospatial search, AI-assisted descriptions, user preferences, real-time context, popularity/trending signals, and safety/practical information.

**Core promise:**

> “Open the app anywhere, and it shows the best places around you right now.”

## 2. Non-Negotiable Product Requirements

- No mock data in production.
- No fake persistence.
- No placeholder APIs.
- No hardcoded place lists as the main source of truth.
- Real user accounts, real location permissions, real place providers, real database storage, real analytics, real moderation, real observability.
- The app must work globally, but the first launch should focus on a strong city/country wedge to control quality.
- The app must be useful without AI, and better with AI.
- AI must never invent place facts. It can summarize, classify, explain, and personalize only from trusted retrieved data.
- Ranking must be deterministic and explainable before adding ML.
- User privacy and location safety must be treated as core product features.

## 3. Target Users

### Primary User

Tourists who are currently in an unfamiliar area and want quick, reliable recommendations without researching for hours.

### Secondary Users

- Solo travelers who need safe and practical suggestions.
- Couples looking for romantic, scenic, or food-focused experiences.
- Families looking for kid-friendly and low-stress places.
- Digital nomads exploring a city over several days.
- Local visitors on day trips.

## 4. Best First Market Wedge

Start with **tourists in high-density travel cities** where nearby discovery matters and place data is rich.

Recommended first wedge:

**“Best places near me for tourists in Tel Aviv, Jerusalem, Athens, Rome, Barcelona, Paris, or London.”**

For the first production launch, choose one or two cities only. This lets the product team tune ranking, categories, content quality, safety notes, and UX before scaling globally.

Do not start with every country and every category equally. Start narrow, become excellent, then expand.

## 5. Product Positioning

### Simple Positioning

A smart tourist discovery app that shows the best nearby places based on your location, time, interests, popularity, quality, and real-world practicality.

### Why Users Choose It

- Faster than searching Google Maps manually.
- More tourist-focused than generic local search.
- More curated than browsing random reviews.
- More personalized than static travel blogs.
- More practical than AI chat alone because it uses real map/place data.

## 6. Core User Experience

### First Open Flow

1. User opens the app.
2. App explains value in one screen: “Find the best places around you.”
3. User grants location permission.
4. App asks lightweight preference questions:
   - Travel style: culture, food, nightlife, nature, hidden gems, shopping, family, romantic, budget.
   - Pace: quick stop, half-day, full-day.
   - Budget: free, budget, mid-range, premium.
   - Walking preference: nearby only, okay with transit, okay with taxi.
5. App shows a ranked feed of nearby places.
6. User can open a place, save it, navigate to it, or ask “why this place?”

### Returning User Flow

1. App opens directly to “Best Near You Now.”
2. App refreshes recommendations based on:
   - Current location.
   - Time of day.
   - Opening hours.
   - Weather context if enabled.
   - User preferences.
   - Past saves, skips, visits, likes, and ratings.
   - Trending signals.
3. User gets better recommendations over time.

## 7. Main App Sections

### 7.1 Best Near Me

The primary home screen. Shows ranked nearby places with cards.

Each card includes:

- Place name.
- Category.
- Distance.
- Rating and review count when available.
- Open/closed status.
- Short tourist-focused description.
- Estimated visit duration.
- Price level when available.
- Safety/practical note when relevant.
- “Why recommended” explanation.
- Save button.
- Directions button.

### 7.2 Map View

A map-based version of the ranked list.

Requirements:

- Pins grouped by category.
- Cluster pins at low zoom.
- Current location marker.
- Bottom sheet preview.
- Filter by category, distance, open now, budget, rating, walkable.
- Do not overload the map with every possible place. Show curated ranked results.

### 7.3 Place Details

Detailed page for a place.

Required sections:

- Hero image.
- Name, category, address, distance.
- Rating, review count, price level.
- Opening hours.
- Description.
- Why tourists like it.
- Best time to visit.
- Estimated visit duration.
- Practical info.
- Nearby related places.
- Directions.
- Save.
- Share.
- Report inaccurate info.

### 7.4 Smart Filters

Filters should be simple and tourist-oriented:

- Near me.
- Open now.
- Free.
- Walkable.
- Top rated.
- Hidden gems.
- Food.
- Culture.
- Views/photos.
- Nightlife.
- Family friendly.
- Rainy day.
- Romantic.
- Short visit.

### 7.5 Saved Places

Users can save places into collections:

- Want to visit.
- Favorites.
- Today.
- Custom trip list.

### 7.6 Preferences

Users can update interests anytime.

Preferences should include:

- Interests.
- Budget.
- Mobility/walking distance.
- Food restrictions.
- Travel pace.
- Avoided categories.
- Language.
- Accessibility needs.

### 7.7 Smart Itinerary Lite

Not a full travel planner in v1. Keep it focused.

User can select saved places and tap “Plan route.”

The app suggests:

- Best order.
- Estimated walking/transit time.
- Closed/open warnings.
- Too many places warning.

This should not become the main app in v1. The main app is discovery.

## 8. Features To Include In Production V1

### Must-Have V1 Features

- Account creation and guest mode.
- Location permission flow.
- Current location discovery.
- Manual city/location search fallback.
- Nearby ranked feed.
- Map view.
- Place detail page.
- Save/unsave places.
- Preference onboarding.
- Personalized ranking.
- Open-now awareness.
- Category filters.
- Real place data integration.
- AI-generated tourist summaries based only on retrieved place data.
- Explainable recommendations.
- Report inaccurate place information.
- Basic analytics and event tracking.
- Admin dashboard for moderation and quality control.
- Production authentication.
- Production database.
- Production observability.
- Production rate limiting.
- Privacy controls.

### Not V1 Unless Needed

Avoid scattering into too many products at once. Do not include these in the first build unless core discovery is already excellent:

- Social feed.
- Public user profiles.
- Influencer marketplace.
- Hotel booking.
- Flight booking.
- Paid creator guides.
- In-app chat community.
- Complex multi-day itinerary builder.
- Restaurant reservation marketplace.
- AR navigation.
- Gamification.

These can come later.

## 9. Real Data Sources

The app needs real place data. Use provider integrations, not mock places.

### Primary Place Provider

Use **Google Places API** as the first production provider because it supports nearby search, text search, place details, photos, ratings, reviews, opening hours, categories, and formatted place data. Google’s Nearby Search and Text Search APIs require selecting response fields with field masks, which is important for cost and latency control. Place Details can retrieve deeper information like address, phone number, rating, reviews, and opening hours. Sources: Google Places API Nearby Search, field masks, data fields, Text Search, and Place Details documentation.

### Provider Abstraction

Create a provider abstraction so the app is not locked to one source forever.

Supported provider interface:

```ts
export type PlaceProvider = 'google_places' | 'foursquare' | 'internal_curated';

export type SearchNearbyPlacesInput = {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  includedTypes: string[];
  languageCode: string;
  openNow?: boolean;
  maxResults: number;
};

export type ExternalPlaceResult = {
  provider: PlaceProvider;
  providerPlaceId: string;
  name: string;
  latitude: number;
  longitude: number;
  categories: string[];
  rating?: number;
  reviewCount?: number;
  priceLevel?: string;
  address?: string;
  openingHours?: unknown;
  photos?: ExternalPlacePhoto[];
  websiteUri?: string;
  phoneNumber?: string;
  rawProviderPayload: unknown;
};
```

### Internal Curated Layer

The app should maintain its own internal place table that stores normalized provider data plus product-specific metadata.

Internal metadata examples:

- touristQualityScore.
- safetyScore.
- editorialTags.
- estimatedVisitMinutes.
- bestTimeToVisit.
- familyFriendly.
- rainyDayFriendly.
- hiddenGemScore.
- photoSpotScore.
- accessibilityNotes.
- moderationStatus.

This internal layer is not mock data. It is a production enrichment layer over real external data and admin-reviewed content.

## 10. AI Usage Policy

AI should improve the product, not replace reliable data.

### Allowed AI Use

- Summarize place information.
- Generate short tourist-friendly descriptions.
- Explain why a place matches the user.
- Classify place tags from retrieved factual data.
- Translate descriptions.
- Generate itinerary explanations.
- Normalize messy provider fields.

### Not Allowed

- Inventing opening hours.
- Inventing prices.
- Inventing safety claims.
- Inventing reviews.
- Inventing whether a place is open.
- Inventing facts not present in provider/internal data.
- Ranking solely by LLM opinion.

### AI Output Contract

Use structured JSON outputs for all AI-generated enrichment. OpenAI Structured Outputs are designed to make model responses follow a supplied JSON Schema, which is useful for production validation and avoiding unparseable AI output.

Example schema:

```json
{
  "summary": "string",
  "touristAppeal": "string",
  "bestFor": ["string"],
  "estimatedVisitMinutes": 90,
  "practicalNotes": ["string"],
  "confidence": "high | medium | low",
  "sourceFieldsUsed": ["string"]
}
```

All AI output must be validated with Zod/Pydantic before saving.

## 11. Recommendation System

### V1 Ranking Philosophy

Use deterministic ranking first. Do not start with ML before collecting real user behavior.

The ranking engine should be transparent, tunable, testable, and explainable.

### Ranking Pipeline

1. Get candidate places from providers and internal DB.
2. Normalize and deduplicate results.
3. Remove invalid or low-quality candidates.
4. Apply hard eligibility filters.
5. Score candidates.
6. Apply personalization.
7. Apply diversity rules.
8. Return ranked feed with explanation.

### Hard Filters

Remove or downgrade places that are:

- Permanently closed.
- Temporarily closed when open-now is required.
- Too far from user’s selected radius.
- Below minimum quality threshold.
- Missing essential coordinates.
- Flagged by moderation.
- Not relevant to tourists.

### Scoring Formula

Initial score:

```txt
final_score =
  quality_score * 0.28 +
  tourist_relevance_score * 0.22 +
  distance_score * 0.14 +
  open_now_score * 0.10 +
  preference_match_score * 0.14 +
  popularity_score * 0.06 +
  novelty_score * 0.03 +
  diversity_score * 0.03
```

### Score Components

#### Quality Score

Based on:

- Rating.
- Review count.
- Photo availability.
- Provider confidence.
- Admin/editorial validation.
- Report accuracy.

#### Tourist Relevance Score

Based on:

- Known attraction type.
- Historical/cultural value.
- Scenic/photo value.
- Uniqueness.
- Suitability for short tourist visit.
- Internal curated tags.

#### Distance Score

Use a curve, not a simple linear score.

Nearby should matter strongly for tourists, but excellent places slightly farther away should still compete.

Example:

```txt
0-500m: excellent
500m-1500m: strong
1500m-3000m: medium
3000m+: depends on user transport preference
```

#### Open Now Score

- Strong boost if open now.
- Penalty if closing soon.
- Penalty if opening much later.
- Hard remove if user selected open-now and place is closed.

#### Preference Match Score

Based on user interests:

- Food.
- Culture.
- Nature.
- Nightlife.
- Shopping.
- Hidden gems.
- Family.
- Romantic.
- Budget.
- Photo spots.

#### Popularity Score

Use:

- Saves.
- Clicks.
- Direction taps.
- Positive ratings.
- Recent engagement velocity.
- Provider review volume.

#### Novelty Score

Avoid showing the same type of place repeatedly.

#### Diversity Score

Ensure the top results are not all restaurants or all museums unless the user explicitly filters that category.

### Recommendation Explanation

Every result should include a simple reason:

- “Highly rated, 8 minutes away, open now, and matches your interest in culture.”
- “Great for photos, close by, and popular with visitors this week.”
- “Good rainy-day option near you.”

## 12. Personalization

### Signals To Track

Track only useful product signals:

- Place impression.
- Card open.
- Save.
- Unsave.
- Directions tap.
- Share.
- Skip/hide.
- Category filter selected.
- Time spent on place page.
- User rating after visit.
- Report inaccurate info.

### User Preference Model

Store explicit and implicit preferences separately.

Explicit:

- Onboarding selections.
- Manual settings.

Implicit:

- Saves.
- Opens.
- Direction taps.
- Skips.
- Ratings.

Do not over-personalize too early. A tourist still wants important landmarks even if they usually like food.

### Cold Start

For new users:

- Use location.
- Use time of day.
- Use top tourist relevance.
- Use global quality score.
- Use simple onboarding preferences.

## 13. Trending System

Trending should be based on recent real engagement, not fake popularity.

Signals:

- Saves in last 24h/7d.
- Direction taps in last 24h/7d.
- Place detail opens.
- Positive feedback.
- External review velocity if available.
- Seasonality and local events later.

Avoid manipulation:

- Rate limit engagement events.
- Ignore suspicious repeated events.
- Do not count bots or internal admin traffic.
- Use decay windows.

## 14. Technical Stack

### Mobile App

Use:

- React Native.
- Expo.
- TypeScript.
- Expo Router.
- TanStack Query.
- Zustand for client/UI state only.
- Zod for API validation.
- MMKV for lightweight local storage.
- SecureStore for sensitive tokens.
- Sentry for crash reporting.
- Expo EAS Build/Submit/Update.

Expo is a full-stack React Native framework, and EAS Update serves updates for projects using `expo-updates`, making it suitable for professional mobile release workflows.

### Backend

Use:

- FastAPI.
- Python 3.12+.
- PostgreSQL.
- PostGIS.
- SQLAlchemy 2.0.
- Alembic.
- Redis.
- Pydantic.
- Celery or Dramatiq for background jobs.
- OpenTelemetry.
- Sentry.
- Docker.

FastAPI is a strong choice because this app benefits from Python geospatial/data/AI workflows.

### Infrastructure

Use:

- Dockerized services.
- Managed PostgreSQL with PostGIS.
- Managed Redis.
- Object storage for images/assets if needed.
- CDN for cached images and static assets.
- CI/CD with GitHub Actions.
- Production secrets manager.
- Environment separation: local, staging, production.

## 15. System Architecture

### High-Level Architecture

```txt
Mobile App
  -> API Gateway / FastAPI Backend
      -> Auth Module
      -> User/Profile Module
      -> Location/Discovery Module
      -> Places Module
      -> Recommendation Module
      -> Personalization Module
      -> AI Enrichment Module
      -> Analytics Module
      -> Admin/Moderation Module
      -> Provider Integrations
          -> Google Places API
          -> Future providers
      -> PostgreSQL + PostGIS
      -> Redis Cache
      -> Background Workers
      -> Observability Stack
```

### Core Backend Modules

```txt
app/
  main.py
  core/
    config.py
    security.py
    database.py
    redis.py
    logging.py
    telemetry.py
    rate_limits.py
    errors.py
  modules/
    auth/
      auth.router.py
      auth.service.py
      auth.repository.py
      auth.schemas.py
      auth.errors.py
    users/
      users.router.py
      users.service.py
      users.repository.py
      users.schemas.py
      users.types.py
    places/
      places.router.py
      places.service.py
      places.repository.py
      places.schemas.py
      places.providers.py
      places.normalizer.py
      places.dedupe.py
    discovery/
      discovery.router.py
      discovery.service.py
      discovery.schemas.py
      discovery.ranking.py
      discovery.explanations.py
    personalization/
      personalization.service.py
      personalization.repository.py
      personalization.schemas.py
      personalization.events.py
    ai_enrichment/
      ai_enrichment.service.py
      ai_enrichment.schemas.py
      ai_enrichment.prompts.py
      ai_enrichment.jobs.py
    analytics/
      analytics.router.py
      analytics.service.py
      analytics.repository.py
      analytics.schemas.py
    moderation/
      moderation.router.py
      moderation.service.py
      moderation.repository.py
      moderation.schemas.py
    admin/
      admin.router.py
      admin.service.py
      admin.schemas.py
  jobs/
    refresh_places.py
    enrich_places.py
    compute_trending.py
    cleanup_events.py
  migrations/
  tests/
```

Rules:

- Routers only handle HTTP.
- Services contain business logic.
- Repositories handle database access.
- Pydantic validates input/output.
- No fake repositories in production.
- No in-memory production state.
- No raw SQL unless PostGIS query needs it and ORM cannot express it cleanly.

## 16. Mobile App Architecture

Use feature-based architecture.

```txt
src/
  app/
    _layout.tsx
    index.tsx
    place/[placeId].tsx
    saved.tsx
    preferences.tsx
  modules/
    auth/
      auth.api.ts
      auth.queries.ts
      auth.schemas.ts
      auth.types.ts
      auth.store.ts
      components/
      screens/
    location/
      location.permissions.ts
      location.store.ts
      location.hooks.ts
    discovery/
      discovery.api.ts
      discovery.queries.ts
      discovery.schemas.ts
      discovery.types.ts
      components/
        PlaceCard.tsx
        DiscoveryFeed.tsx
        DiscoveryFilters.tsx
      screens/
        DiscoveryScreen.tsx
    places/
      places.api.ts
      places.queries.ts
      places.schemas.ts
      places.types.ts
      components/
        PlaceHero.tsx
        PlaceFacts.tsx
        PlaceActions.tsx
      screens/
        PlaceDetailsScreen.tsx
    saved/
      saved.api.ts
      saved.queries.ts
      saved.mutations.ts
      saved.schemas.ts
      saved.types.ts
      screens/
    preferences/
      preferences.api.ts
      preferences.queries.ts
      preferences.mutations.ts
      preferences.schemas.ts
      preferences.types.ts
      screens/
  shared/
    api/
      client.ts
      errors.ts
    ui/
      Button.tsx
      Card.tsx
      Sheet.tsx
      EmptyState.tsx
      LoadingState.tsx
    utils/
      formatDistance.ts
      formatRating.ts
      location.ts
```

Rules:

- Route files compose screens only.
- Business logic stays inside modules.
- TanStack Query handles server state.
- Zustand handles local UI state only.
- Zod validates API boundaries.
- No production `any`.
- No default exports.
- No class components.

## 17. Database Plan

Use PostgreSQL + PostGIS.

### Main Tables

#### users

```sql
users (
  id uuid primary key,
  email text unique,
  display_name text,
  avatar_url text,
  auth_provider text not null,
  role text not null default 'user',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz
)
```

#### user_preferences

```sql
user_preferences (
  user_id uuid primary key references users(id),
  interests jsonb not null,
  budget_preference text,
  walking_preference text,
  travel_pace text,
  language_code text not null default 'en',
  accessibility_needs jsonb not null default '{}',
  avoided_categories jsonb not null default '[]',
  updated_at timestamptz not null
)
```

#### places

```sql
places (
  id uuid primary key,
  name text not null,
  normalized_name text not null,
  provider_primary text not null,
  provider_place_id text not null,
  location geography(Point, 4326) not null,
  address text,
  country_code text,
  city text,
  categories jsonb not null,
  rating numeric,
  review_count integer,
  price_level text,
  website_uri text,
  phone_number text,
  opening_hours jsonb,
  photos jsonb not null default '[]',
  business_status text,
  raw_provider_payload jsonb not null,
  data_freshness_at timestamptz not null,
  moderation_status text not null default 'approved',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique(provider_primary, provider_place_id)
)
```

Indexes:

```sql
create index places_location_gix on places using gist(location);
create index places_city_idx on places(city);
create index places_categories_gin on places using gin(categories);
create index places_rating_idx on places(rating);
```

#### place_enrichments

```sql
place_enrichments (
  place_id uuid primary key references places(id),
  summary text,
  tourist_appeal text,
  best_for jsonb not null default '[]',
  practical_notes jsonb not null default '[]',
  estimated_visit_minutes integer,
  best_time_to_visit text,
  hidden_gem_score numeric,
  photo_spot_score numeric,
  family_friendly boolean,
  rainy_day_friendly boolean,
  accessibility_notes text,
  ai_model text,
  ai_confidence text,
  source_fields_used jsonb not null default '[]',
  reviewed_by_admin boolean not null default false,
  updated_at timestamptz not null
)
```

#### saved_places

```sql
saved_places (
  id uuid primary key,
  user_id uuid not null references users(id),
  place_id uuid not null references places(id),
  collection_name text not null default 'want_to_visit',
  created_at timestamptz not null,
  unique(user_id, place_id, collection_name)
)
```

#### user_place_events

```sql
user_place_events (
  id uuid primary key,
  user_id uuid references users(id),
  anonymous_session_id text,
  place_id uuid references places(id),
  event_type text not null,
  latitude numeric,
  longitude numeric,
  metadata jsonb not null default '{}',
  created_at timestamptz not null
)
```

Event types:

- impression
- open_details
- save
- unsave
- directions_tap
- share
- skip
- report
- rating_submitted

#### place_trending_scores

```sql
place_trending_scores (
  place_id uuid primary key references places(id),
  score_24h numeric not null default 0,
  score_7d numeric not null default 0,
  score_30d numeric not null default 0,
  computed_at timestamptz not null
)
```

#### place_reports

```sql
place_reports (
  id uuid primary key,
  user_id uuid references users(id),
  place_id uuid not null references places(id),
  reason text not null,
  description text,
  status text not null default 'open',
  created_at timestamptz not null,
  resolved_at timestamptz
)
```

#### audit_logs

```sql
audit_logs (
  id uuid primary key,
  actor_user_id uuid references users(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}',
  ip_address text,
  user_agent text,
  created_at timestamptz not null
)
```

## 18. API Design

Use REST for v1. Keep endpoints simple and stable.

### Auth

```txt
POST /auth/register
POST /auth/login
POST /auth/logout
POST /auth/refresh
GET  /auth/me
```

### Preferences

```txt
GET  /preferences/me
PUT  /preferences/me
```

### Discovery

```txt
POST /discovery/nearby
```

Request:

```json
{
  "latitude": 32.0853,
  "longitude": 34.7818,
  "radiusMeters": 2500,
  "filters": {
    "openNow": true,
    "categories": ["culture", "food"],
    "budget": "mid_range"
  },
  "limit": 30
}
```

Response:

```json
{
  "results": [
    {
      "placeId": "uuid",
      "name": "string",
      "categoryLabels": ["Culture", "Photo spot"],
      "distanceMeters": 420,
      "rating": 4.7,
      "reviewCount": 1540,
      "isOpenNow": true,
      "summary": "Short factual tourist summary.",
      "reason": "Open now, close to you, and matches your culture preference.",
      "score": 0.91,
      "photoUrl": "https://..."
    }
  ]
}
```

### Places

```txt
GET /places/{place_id}
POST /places/{place_id}/refresh
POST /places/{place_id}/report
```

### Saved Places

```txt
GET    /saved-places
POST   /saved-places
DELETE /saved-places/{place_id}
```

### Events

```txt
POST /events/place
```

### Admin

```txt
GET  /admin/places/pending
PUT  /admin/places/{place_id}/moderation
PUT  /admin/places/{place_id}/enrichment
GET  /admin/reports
PUT  /admin/reports/{report_id}
```

## 19. Discovery Request Flow

```txt
User opens app
  -> Mobile gets location permission
  -> Mobile sends /discovery/nearby
  -> Backend checks cache by geohash/radius/filter
  -> Backend loads internal nearby places from PostGIS
  -> If coverage is weak or stale, backend calls provider APIs
  -> Backend normalizes provider data
  -> Backend upserts places
  -> Backend enriches missing data async if needed
  -> Ranking engine scores places
  -> Diversity layer reshuffles near-ties
  -> Explanation generator creates reasons
  -> API returns ranked results
  -> Mobile renders feed
  -> Analytics event records impressions
```

## 20. Caching Strategy

Caching is essential because place APIs can be expensive.

### Cache Levels

1. Redis cache for discovery queries.
2. Database cache for normalized places.
3. CDN/image cache for place photos if allowed by provider terms.
4. Provider refresh jobs to avoid repeated live calls.

### Cache Keys

Use geohash-based keys:

```txt
discovery:{geohash}:{radius}:{filtersHash}:{language}:{version}
```

### Freshness Rules

- Highly popular places: refresh every 24-72 hours.
- Normal places: refresh every 7-30 days.
- Opening hours: refresh more aggressively.
- Reported places: refresh immediately.
- Newly discovered provider result: save immediately with freshness timestamp.

Respect provider terms and attribution requirements.

## 21. Location & Privacy

### Required Privacy Rules

- Ask for location only when needed.
- Explain why location is needed.
- Support manual location search if user denies permission.
- Do not store precise live location history by default.
- Store event latitude/longitude only when necessary and preferably rounded.
- Allow user to delete account and data.
- Do not expose user location to other users.
- Use HTTPS only.
- Encrypt secrets.
- Use secure token storage on device.

### Location Precision

For analytics, use rounded coordinates or geohash precision, unless exact location is required for a feature.

## 22. Security Requirements

- JWT access/refresh tokens or managed auth provider.
- Refresh token rotation.
- Password hashing with Argon2id if using email/password.
- Rate limiting per IP/user/device.
- Input validation on every endpoint.
- Output validation for AI responses.
- SQL injection prevention through ORM/parameterized queries.
- Secrets stored only in secret manager/env.
- Admin RBAC.
- Audit logs for admin actions.
- Abuse detection for fake events.
- Sentry error monitoring.
- OpenTelemetry traces.

## 23. Admin Dashboard

The admin dashboard is required for production quality.

### Admin Features

- View places by city/category/status.
- Edit internal enrichment fields.
- Review AI summaries.
- Resolve inaccurate info reports.
- Mark places as approved/hidden/needs_review.
- View trending places.
- View provider freshness.
- View API cost metrics.
- Manage editorial tags.
- Audit admin actions.

Use a simple web dashboard, not a mobile admin panel.

Recommended stack:

- React.
- TypeScript.
- Tailwind.
- TanStack Router.
- TanStack Query.
- Zod.

## 24. Quality Control System

Place quality matters more than feature quantity.

### Quality Rules

- Do not show places with missing names or coordinates.
- Avoid low-rated places unless they are important landmarks.
- Downgrade places with weak tourist relevance.
- Downgrade places with too few reviews unless marked as hidden gem.
- Do not show closed places as top results unless the user is planning later.
- Use report signals to reduce ranking until reviewed.

### Inaccurate Info Flow

1. User reports issue.
2. Place gets `needs_review` flag if report threshold is reached.
3. Admin reviews provider data and internal fields.
4. Place data refreshed from provider.
5. Admin resolves report.
6. Audit log records action.

## 25. UX/UI Standards

The app should feel premium, not like a database list.

### Design Principles

- Fast first result.
- Beautiful place cards.
- Large photos.
- Clear reasons.
- Minimal filters.
- Map and list synchronized.
- One-tap directions.
- No clutter.
- No overwhelming category tree.
- Always show distance and open status.
- Make empty states helpful.

### Critical Screens

- Permission explanation screen.
- Discovery feed.
- Map view.
- Place detail.
- Saved places.
- Preferences.
- Offline/error state.
- Report inaccurate info.

### Empty States

Examples:

- “No great places found nearby. Try increasing distance.”
- “Location is off. Search a city manually.”
- “Most places nearby are closed. Showing places opening soon.”

## 26. Offline & Poor Network Behavior

Tourists often have bad network.

Production requirements:

- Cache last successful discovery results.
- Cache saved places.
- Show stale data clearly.
- Allow opening saved place details offline when cached.
- Retry failed requests.
- Graceful loading skeletons.
- Never show broken blank screens.

## 27. Observability & Analytics

### Product Analytics

Track:

- Onboarding completion.
- Location permission accept/deny.
- Discovery request success/failure.
- Place impressions.
- Place opens.
- Saves.
- Directions taps.
- Reports.
- Filter usage.
- Retention.
- City coverage quality.

### Engineering Observability

Track:

- API latency.
- Provider API latency.
- Provider error rates.
- Cache hit rate.
- Ranking service latency.
- AI enrichment failures.
- Background job failures.
- Database slow queries.
- Mobile crashes.

## 28. Testing Strategy

### Backend Tests

- Unit tests for ranking algorithm.
- Unit tests for provider normalizers.
- Unit tests for scoring functions.
- Unit tests for validation schemas.
- Integration tests for discovery endpoint.
- Integration tests for PostGIS nearby queries.
- Integration tests for save/unsave flow.
- Contract tests for provider adapters.
- Admin RBAC tests.
- Rate-limit tests.

### Mobile Tests

- Component tests for place cards.
- Screen tests for discovery feed.
- Permission flow tests.
- API error state tests.
- Saved places tests.
- Zod response validation tests.

### End-to-End Tests

- New user grants location and sees places.
- User denies location and searches manually.
- User saves a place.
- User opens details and taps directions.
- User changes preferences and ranking changes.
- Admin hides a place and it disappears from discovery.

### Ranking Tests

Create test fixtures from real normalized provider records in staging, not fake production data.

Validate:

- Closed places are not ranked first.
- Far places do not dominate unless very high quality.
- Diversity prevents all top results from one category.
- Preference match affects score but does not destroy tourist relevance.

## 29. CI/CD

### Required Pipeline

On pull request:

- Type check.
- Lint.
- Format check.
- Unit tests.
- Backend integration tests.
- Mobile tests.
- Build check.
- Migration check.

On merge to main:

- Deploy backend to staging.
- Run migrations on staging.
- Build mobile preview.
- Run smoke tests.

Production:

- Manual approval for app/backend production release.
- Database migration backup.
- Rollback plan.
- Sentry release tracking.

## 30. Deployment Environments

### Local

- Docker Compose for PostgreSQL/PostGIS and Redis.
- Real provider API keys in local env only for developers.
- Seed only developer-owned local fixtures, never production mock data.

### Staging

- Real APIs with staging keys/quotas.
- Staging database.
- Internal testers.
- Production-like monitoring.

### Production

- Managed database.
- Autoscaling backend.
- Real user analytics.
- Rate limits.
- Alerting.
- Backups.

## 31. Monetization

Do not hurt trust with aggressive ads in v1.

Best monetization path:

### Free Version

- Nearby discovery.
- Basic filters.
- Save places.
- Directions.

### Premium Later

- Advanced preferences.
- Offline saved city packs.
- Smart route planning.
- Unlimited trip collections.
- AI personal guide explanations.
- Multi-day planning.
- Premium map layers.

### B2B Later

Only after consumer trust exists:

- Tourism boards.
- Hotels.
- City guides.
- Curated partner collections.

Never sell ranking boosts as “best places.” Paid placement can destroy trust. If ads ever exist, label them clearly and separate them from organic recommendations.

## 32. Roadmap

### Phase 1 — Production MVP

Goal: best nearby discovery in one launch city.

Build:

- Auth/guest mode.
- Location permission.
- Nearby feed.
- Place details.
- Map view.
- Save places.
- Preferences.
- Google Places integration.
- PostGIS DB.
- Ranking engine v1.
- AI summaries from retrieved data.
- Admin moderation.
- Analytics.
- Observability.

### Phase 2 — Quality & Personalization

Build:

- Better implicit preference model.
- Trending system.
- Better explanations.
- Place freshness jobs.
- Report handling improvements.
- More cities.
- Offline saved places.

### Phase 3 — Trip Utility

Build:

- Smart itinerary lite.
- Route ordering.
- Weather-aware recommendations.
- Event-aware recommendations.
- Group/couple preference blending.

### Phase 4 — Scale & Monetization

Build:

- Premium plan.
- Offline city packs.
- More data providers.
- Editorial collections.
- Hotel/tourism partnerships.

## 33. Biggest Risks & Mitigations

### Risk: Generic Google Maps Clone

Mitigation:

- Focus on tourist-specific ranking, summaries, and explanations.
- Make the app faster for the “what should I do near me?” job.

### Risk: Bad Recommendations

Mitigation:

- Strong ranking tests.
- Admin review tools.
- Report flow.
- Conservative AI usage.

### Risk: Expensive Provider API Calls

Mitigation:

- Field masks.
- Geohash caching.
- Database normalization.
- Refresh jobs.
- Strict quota monitoring.

### Risk: AI Hallucinations

Mitigation:

- Retrieval-only generation.
- Structured output schemas.
- Source fields required.
- Confidence levels.
- Admin review for important places.

### Risk: Privacy Concerns

Mitigation:

- Clear location permission explanation.
- Manual location fallback.
- Minimal location storage.
- Data deletion.

### Risk: Too Many Features

Mitigation:

- Keep v1 centered on nearby discovery.
- Avoid social/travel booking complexity early.

## 34. AI Agent Build Instructions

The AI coding agent must follow these rules:

1. Build production code only.
2. Do not use mock data in production paths.
3. Do not create fake place providers as production implementations.
4. Use real database persistence.
5. Use real migrations.
6. Use real environment configuration.
7. Validate all input and output.
8. Use feature-based architecture.
9. Keep route files thin.
10. Keep business logic in services.
11. Keep database access in repositories.
12. Add tests for ranking, discovery, provider normalization, and critical flows.
13. Add logging, error handling, and observability from the start.
14. Add admin tools for data quality.
15. Never let AI-generated text override factual provider data.
16. No production `any` in TypeScript.
17. No default exports in frontend modules.
18. No class components.
19. No in-memory production state.
20. No placeholder TODO logic in production code.

## 35. Definition of Done

The app is production-ready only when:

- A tourist can open the app and see real nearby places.
- Results are ranked by a tested recommendation engine.
- Place data comes from real provider APIs and internal DB.
- Places persist in PostgreSQL/PostGIS.
- AI summaries are generated only from retrieved factual data.
- User can save places.
- User can view details and navigate.
- User can update preferences.
- Admin can moderate places and reports.
- Analytics events are captured.
- API has validation, rate limits, auth, and error handling.
- CI/CD runs tests and builds.
- Staging and production environments exist.
- Monitoring and crash reporting are active.
- No mock data exists in production flows.

## 36. Final Product Focus

The product should win by doing one thing extremely well:

> Show tourists the best nearby places right now, with trustworthy reasons, beautiful UX, and personalization that improves over time.

Do not scatter into social networking, bookings, or creator marketplaces until the core discovery experience is excellent.

## 37. Source Notes Used For This Plan

- Google Places API Nearby Search supports searching places by location/type and requires careful field selection for cost and latency control.
- Google Places API field masks are required for Places API responses and help control returned data.
- Google Places API Place Details can provide deeper place information like address, phone number, rating, reviews, and opening hours.
- Expo and EAS are appropriate for professional React Native build, submit, and update workflows.
- OpenAI Structured Outputs are appropriate for enforcing JSON Schema contracts for AI-generated enrichment.

