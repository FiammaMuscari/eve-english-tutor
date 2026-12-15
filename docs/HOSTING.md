# Flamingo gratis y sin caerse

Flamingo corre en servicios gratis, sin tarjeta, y en tu PC:

```
App web (estática) ── Cloudflare Pages: abre siempre, CDN mundial
   │  /eve/… → functions/eve/[[path]].js → el primer servidor que responda
   ▼
① tu PC (GPU, Tailscale Funnel)   ② Hugging Face Space (CPU, Dockerfile)
   │
   ├─ Cerebro: Gemini → Groq → Ollama (solo en la PC)
   └─ Progreso: Supabase, compartido por ① y ②
```

- Si la PC está apagada, responde el Space; si el Space duerme, responde la PC.
- Cada alumno sigue en el mismo servidor mientras ese servidor responda (una cookie).
- La voz viaja en MP3: ~15 kB por respuesta en vez de ~140 kB.
- Si la primera frase tarda más de 4 s, habla la voz del dispositivo.
- Con varios alumnos a la vez, la primera frase de cada uno va antes que la segunda de nadie.

## 1. Supabase (progreso)

1. Crea un proyecto gratis en supabase.com.
2. En **SQL Editor**, corre esto:

   ```sql
   create table flamingo_docs (
     path text primary key,
     body jsonb not null,
     version bigint not null default 1,
     updated_at timestamptz not null default now()
   );
   alter table flamingo_docs enable row level security;
   ```

3. En **Project Settings → API**, copia la URL y la clave secreta (`sb_secret_…`). Pégalas en
   `.env.local` como `SUPABASE_URL=` y `SUPABASE_SECRET_KEY=`.
4. Sube el progreso que hay en la PC. No pisa nada que ya esté en Supabase:

   ```powershell
   node scripts/to-supabase.mjs .data/live
   ```

## 2. Hugging Face Space (servidor ②)

1. En huggingface.co, crea un Space: **Docker**, **CPU basic** (gratis). Ponlo privado.
2. En **Settings → Variables and secrets**, agrega estos secretos:
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
   - `GOOGLE_GENERATIVE_AI_API_KEY`
   - `GROQ_API_KEY`
   - `GOOGLE_CLIENT_ID`
3. Sube el código al repositorio git del Space. El `Dockerfile` de la raíz arma todo y deja
   Kokoro descargado.
4. Crea un token de lectura en huggingface.co/settings/tokens. Cloudflare lo usa para entrar al
   Space privado.

## 3. Tu PC (servidor ①)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-live.ps1 -Shared
```

Usa Supabase en vez de `.data/live` y suma Ollama como último cerebro de reserva.

## 4. Cloudflare Pages (la app)

1. En dash.cloudflare.com, ve a **Workers & Pages → Create → Pages** y conecta el repo de GitHub.
   - Build command: `npm run build`
   - Output: `dist`
2. En **Settings → Variables**, agrega:
   - `FLAMINGO_BACKENDS` = `pc=https://<tu-pc>.ts.net,space=https://<usuario>-<space>.hf.space`
   - `HF_TOKEN` (secreto): el token de lectura del paso 2.
3. En Google Cloud, en el cliente **Flamingo web**, agrega la dirección `*.pages.dev` en
   "Orígenes autorizados de JavaScript".

## Probarlo en tu PC

```powershell
npx wrangler pages dev dist --port 8788 --binding "FLAMINGO_BACKENDS=pc=http://127.0.0.1:3000"
```
