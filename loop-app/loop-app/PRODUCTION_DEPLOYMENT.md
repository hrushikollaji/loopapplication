# 🚀 PRODUCTION HARDENING - DEPLOYMENT GUIDE

**Status:** ✅ Phase 1-5 Complete  
**Date:** 2026-08-13  
**Total Implementation Time:** ~4 hours  

---

## 📋 What Was Implemented Today

### Phase 1: Foundation ✅
- ✅ Created `lib/logger.ts` – Structured logging with Pino
- ✅ Created `lib/db-errors.ts` – Database error handler with user-friendly messages
- ✅ Added `pino` & `pino-pretty` to package.json

### Phase 2: Claude API Error Handling ✅
- ✅ Updated `lib/claude.ts`:
  - Added `ClaudeError` class for typed error handling
  - Added retry logic with exponential backoff (up to 3 retries)
  - Improved JSON validation with better error messages
  - Added comprehensive logging at each step
  - Updated all 4 functions: `classifyFeedback()`, `askLoop()`, `generateExecutiveSummary()`, `generateThemeLabel()`

### Phase 3: Feedback API Error Handling ✅
- ✅ Updated `app/api/feedback/classify/route.ts`:
  - Added full try/catch error handling
  - Per-item error tracking in batch operations
  - Database error translation to HTTP responses
  - Detailed logging for debugging
  - Graceful partial success handling (200 if any classified)

- ✅ Updated `app/api/feedback/route.ts`:
  - **GET**: Added Zod query validation for all parameters (dates, enums, pagination)
  - **GET**: Added database error handling
  - **POST**: Added database error handling
  - Fixed unsafe date parsing and enum validation

### Phase 4: Ask LOOP Endpoint ✅
- ✅ Updated `app/api/ask-loop/route.ts`:
  - Added error handling for embeddings API
  - Implemented graceful fallback: semantic → keyword search
  - Added detailed error logging
  - Database error handling
  - Returns partial results even on Claude failure (503 status)

### Phase 5: Rate Limiting ✅
- ✅ Created `lib/ratelimit.ts` with Upstash Redis:
  - `expensiveOpsRatelimit`: 10 requests/hour for classify, cluster
  - `aiQueryRatelimit`: 30 requests/hour for Ask LOOP, search queries
  - `apiRatelimit`: 100 requests/hour for general endpoints

- ✅ Updated `app/api/feedback/classify/route.ts` with rate limiting
- ✅ Updated `app/api/ask-loop/route.ts` with rate limiting
- ✅ Added `@upstash/ratelimit` & `@upstash/redis` to package.json

### Phase 6: Documentation ✅
- ✅ Created `.env.local.example` with Upstash configuration
- ✅ Updated CODE_REVIEW.md with findings
- ✅ Updated REMEDIATION_GUIDE.md with implementation details

---

## 🔧 Installation & Deployment Steps

### Step 1: Install Dependencies
```bash
cd loop-app
npm install
```

This installs:
- `pino` (v8.16.2) – Production-grade logging
- `pino-pretty` (v10.2.3) – Pretty logging in development
- `@upstash/ratelimit` (v1.1.0) – Rate limiting
- `@upstash/redis` (v1.28.4) – Redis client

### Step 2: Set Up Upstash Redis
1. Go to https://console.upstash.com/redis
2. Create a new Redis database (free tier available)
3. Copy the **REST URL** and **REST TOKEN**
4. Add to `.env.local`:
   ```bash
   UPSTASH_REDIS_REST_URL=https://your-region-rest-redis.upstash.io
   UPSTASH_REDIS_REST_TOKEN=your_token_here
   ```

### Step 3: Verify Environment Variables
Ensure your `.env.local` has:
```bash
# Existing
DATABASE_URL=...
NEXTAUTH_URL=...
NEXTAUTH_SECRET=...
ANTHROPIC_API_KEY=...
VOYAGE_API_KEY=...

# New
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
LOG_LEVEL=debug  # or info, warn, error
```

### Step 4: Local Testing
```bash
# Test in development
npm run dev

# Run unit tests
npm run test

# Build for production
npm run build

# Test production build
npm start
```

### Step 5: Verify Error Handling Works

#### Test Classification with Logging
```bash
curl -X POST http://localhost:3000/api/feedback/classify \
  -H "Content-Type: application/json" \
  -d '{
    "workspaceId":"clxyz123",
    "feedbackIds":["fb1","fb2"]
  }'

# Check terminal for detailed logs showing:
# - Input validation
# - Rate limit check
# - Classification progress per item
# - Any errors with retry attempts
# - Final summary
```

#### Test Query Validation
```bash
# Should return 400 with validation errors
curl "http://localhost:3000/api/feedback?workspaceId=invalid&from=bad-date"

# Response includes:
# {
#   "error": "Invalid query parameters",
#   "details": { ... }
# }
```

#### Test Ask LOOP Fallback
```bash
# If embeddings fail, should use keyword search
curl -X POST http://localhost:3000/api/ask-loop \
  -H "Content-Type: application/json" \
  -d '{
    "workspaceId":"clxyz123",
    "question":"What do users think about pricing?"
  }'

# Response includes retrieval method:
# {
#   "answer": "...",
#   "retrieval": "semantic" or "keyword-fallback",
#   "sources": [...]
# }
```

#### Test Rate Limiting
```bash
# Hit classify endpoint 11 times rapidly
for i in {1..11}; do
  curl -X POST http://localhost:3000/api/feedback/classify \
    -H "Content-Type: application/json" \
    -d '{"workspaceId":"...","feedbackIds":["..."]}'
  sleep 0.5
done

# 11th request should return 429:
# {
#   "error": "Too many classification requests...",
#   "retryAfter": 3600
# }
```

### Step 6: Deploy to Staging
```bash
# Make sure everything builds
npm run build

# Deploy to Vercel (if using)
vercel deploy --prod

# Or to your hosting platform
# Update environment variables in dashboard
```

### Step 7: Monitor Logs in Production

With Pino logging, you'll see logs like:
```
[2026-08-13T10:30:45.123Z] INFO: Classifying feedback {feedbackId: "fb123", sentiment: "POSITIVE"}
[2026-08-13T10:31:02.456Z] WARN: Embedding failed, falling back to keyword search
[2026-08-13T10:31:15.789Z] ERROR: Classification failed permanently {error: "...", code: "RATE_LIMIT"}
```

For production, consider:
- **Sentry** for error tracking: https://sentry.io
- **DataDog** for monitoring: https://www.datadoghq.com
- **LogRocket** for session replay: https://logrocket.com

---

## ✅ Pre-Production Checklist

- [ ] All dependencies installed locally
- [ ] Upstash Redis account created and credentials added to .env.local
- [ ] Local tests pass: `npm run test`
- [ ] Build completes without errors: `npm run build`
- [ ] Development server runs: `npm run dev`
- [ ] Classification endpoint tested with logging
- [ ] Query validation tested (invalid dates, bad enums)
- [ ] Ask LOOP fallback tested
- [ ] Rate limiting tested (11th request returns 429)
- [ ] Environment variables configured in staging
- [ ] Vercel/hosting platform updated with new env vars
- [ ] Staging build deployed successfully
- [ ] Staging API endpoints responding
- [ ] Logs visible in application monitoring tool
- [ ] Team review of changes
- [ ] Production environment variables set up
- [ ] Production deployment executed
- [ ] Production monitoring and alerting configured
- [ ] Runbooks created for error scenarios

---

## 📊 What Changed (File Summary)

| File | Changes | Impact |
|------|---------|--------|
| `lib/logger.ts` | NEW | Structured logging foundation |
| `lib/db-errors.ts` | NEW | Centralized error handling |
| `lib/ratelimit.ts` | NEW | Rate limiting for expensive ops |
| `lib/claude.ts` | UPDATED | Error handling + retry logic on all functions |
| `app/api/feedback/route.ts` | UPDATED | Query validation (GET), error handling (POST) |
| `app/api/feedback/classify/route.ts` | UPDATED | Comprehensive error handling + rate limiting |
| `app/api/ask-loop/route.ts` | UPDATED | Fallback strategy + error handling + rate limiting |
| `package.json` | UPDATED | Added pino, @upstash/* dependencies |
| `.env.local.example` | NEW | Upstash configuration template |

---

## 🎯 What's Fixed

### Critical Issues Resolved ✅

1. **No error handling on Claude API** → Now catches, retries, and logs all errors
2. **No error handling on Voyage AI** → Now catches and falls back to keyword search
3. **No rate limiting** → Now enforces limits with 429 responses
4. **Unsafe date parsing** → Now validates with Zod before parsing
5. **No database error handling** → Now translates Prisma errors to user-friendly responses
6. **No logging** → Now logs all operations with Pino structured logging

### Impact on Users

**Before:**
- Embedding API fails → 500 error, Ask LOOP broken
- Claude API rate limit hit → 500 error, classification broken
- Invalid query params → Possible 500 error or silent failures
- Database error → 500 error with no logging

**After:**
- Embedding API fails → Falls back to keyword search, Ask LOOP still works
- Claude API rate limit → Returns 429, user knows to retry later
- Invalid query params → Returns 400 with detailed validation errors
- Database error → Returns appropriate HTTP status with user-friendly message, logged for debugging

---

## 🔍 Performance Considerations

### Database Queries
- Ask LOOP: Loads all embeddings into memory (fine <10K items)
  - **TODO (Future):** Implement pgvector + ANN index for >10K items
  - **TODO (Future):** Add pagination to embeddings query

### Rate Limits
- Conservative limits (10/hour for expensive ops) to protect API costs
- **TODO (Future):** Make configurable per workspace tier

### Logging
- Development: Colorized, human-readable output
- Production: Structured JSON logs (compatible with DataDog, CloudWatch)
- **TODO (Future):** Add sampling for high-volume log reduction

---

## 📞 Support & Troubleshooting

### If Rate Limiting Isn't Working
- Check Upstash Redis connection: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- Look for errors in logs with prefix `UPSTASH`
- Fallback behavior: requests proceed if Redis unavailable

### If Logging Isn't Showing
- Check `LOG_LEVEL` env var (default: debug in dev, info in prod)
- In development: should see colorized output in terminal
- In production: check application logs (Vercel, Docker, etc.)

### If Ask LOOP Fails
- Check logs for "Embedding failed" → keyword fallback
- Check logs for "Claude API failed" → returns 503
- Partial results still returned on Claude failure

### If Classification Fails
- Check rate limit: `X-RateLimit-Remaining` header
- Check individual error logs per feedback item
- Partial success: some items classified even if some failed

---

## 🎓 Key Learnings

### Error Handling Strategy
- **Retry transient failures** (timeouts, rate limits) with exponential backoff
- **Fail fast on validation** (schema, auth) without retry
- **Graceful degradation** (Ask LOOP keyboard search fallback)
- **Partial success** (classify: report how many succeeded)

### Logging Best Practices
- Log entry + exit of operations
- Include request IDs for tracing
- Log business events (classification succeeded)
- Log technical events (database error, rate limit hit)
- Use structured JSON logs (Pino) for parsing

### Rate Limiting Strategy
- **Expensive ops** (AI calls): aggressive limits
- **Query ops** (search): moderate limits
- **General API**: high limits
- **Graceful degradation**: allow requests if Redis unavailable

---

## 📚 Next Steps (After Production)

### Immediate (Week 1)
- Monitor production logs for errors
- Adjust rate limits if needed
- Verify cost implications of API calls

### Short Term (Week 2-3)
- Implement database-level error metrics
- Add alerting for repeated error patterns
- Create runbooks for common issues

### Medium Term (Month 1)
- Migrate Ask LOOP to pgvector for >10K items
- Implement request tracing with correlation IDs
- Add performance monitoring (APM)

### Long Term (Quarter 1)
- Optimize embeddings pipeline
- Implement caching layer for frequently asked questions
- Add analytics dashboard for API usage

---

**Questions?** Check CODE_REVIEW.md and REMEDIATION_GUIDE.md for detailed explanations.

