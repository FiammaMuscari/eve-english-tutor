# Flamingo gratis y sin caerse

```
Celular ── Vercel (app + cerebro: eve) ── Gemini → Groq
              │   progreso: Supabase
              └─ voz: tu PC (GPU, Kokoro) por su dirección pública
                  si la PC no responde: la voz del propio celular
```

- **El candado:** en Vercel, Kokoro no corre nunca (`agent/lib/tts.ts` y `agent/channels/flamingo.ts`).
  Generar la voz en la CPU de Vercel fue el 99,5 % del consumo que pausó la cuenta en diciembre de
  2026. Ahora Vercel solo espera respuestas (Gemini, Supabase, la PC), y esa espera casi no cuenta.
- **La voz:** Vercel pasa cada pedido de voz a la PC (`FLAMINGO_VOICE_FROM`). La GPU hace una
  respuesta en ~0,3 s y viaja en MP3 (~15 kB). Si la PC está apagada o tarda más de 8 s, habla la
  voz del dispositivo y la conversación sigue.
- **El progreso:** Supabase (`FLAMINGO_STORAGE=supabase`), compartido por Vercel y la PC. El Blob de
  Vercel ya no se usa.
- **Varios a la vez:** la primera frase de cada uno va antes que la segunda de nadie.

## Variables del proyecto en Vercel

| Variable | Qué es | Secreta |
|---|---|---|
| `FLAMINGO_STORAGE` | `supabase` | no |
| `SUPABASE_URL` | dirección del proyecto de Supabase | no |
| `SUPABASE_SECRET_KEY` | clave `sb_secret_…` | sí |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini (AI Studio) | sí |
| `GROQ_API_KEY` | Groq, cerebro de reserva (opcional) | sí |
| `GOOGLE_CLIENT_ID` | inicio de sesión con Google | no |
| `FLAMINGO_VOICE_FROM` | dirección pública de la PC (`https://<pc>.<red>.ts.net`) | no |

## Supabase (ya creado)

Proyecto **flamingo** (São Paulo, plan gratis), tabla `flamingo_docs`:

```sql
create table flamingo_docs (
  path text primary key,
  body jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table flamingo_docs enable row level security;
```

Copiar progreso de una carpeta (no pisa nada; `--replace` hace que la carpeta gane):

```powershell
node scripts/to-supabase.mjs .data/live
```

## La PC (voz)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-live.ps1 -Shared
```

Con `-Shared` usa Supabase. Para que Vercel le pida la voz, la PC necesita una dirección pública:
Tailscale Funnel (`tailscale funnel --bg 8080`, ver `docs/SELF-HOSTING.md`).
