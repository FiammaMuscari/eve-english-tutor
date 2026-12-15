# Flamingo's brain and voice on a free Hugging Face Space (CPU basic: 2 vCPU, 16 GB).
# The app itself is on Cloudflare Pages; this answers its /eve/… requests (cloudflare/backends.js).
# Progress lives in Supabase (FLAMINGO_STORAGE=supabase): the Space's disk is wiped on restart.
#
# Space secrets: SUPABASE_URL, SUPABASE_SECRET_KEY, GOOGLE_GENERATIVE_AI_API_KEY, GROQ_API_KEY,
# GOOGLE_CLIENT_ID. See docs/HOSTING.md.
FROM node:24-slim

# Hugging Face runs the container as user 1000.
RUN useradd -m -u 1000 flamingo || true
WORKDIR /app
RUN chown 1000:1000 /app
USER 1000

COPY --chown=1000 package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY --chown=1000 . .
RUN npx eve build

# Kokoro (~310 MB) is downloaded now, not when the first learner talks.
RUN node scripts/fetch-kokoro.mjs

ENV NODE_ENV=production \
    FLAMINGO_STORAGE=supabase \
    FLAMINGO_VOICE_CACHE_MB=300 \
    PORT=7860
EXPOSE 7860
CMD ["npx", "eve", "start", "--port", "7860", "--host", "0.0.0.0"]
