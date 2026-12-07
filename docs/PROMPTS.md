# Cómo promptear cada fase

Copiá y pegá cada prompt en Claude Code, abierto en esta carpeta
(la carpeta del proyecto). Hacé **una fase por vez**: probala y hacé commit
antes de pasar a la siguiente.

**Tips generales**
- Empezá cada prompt con "Leé `docs/PLAN.md`" para que tenga el contexto.
- La doc de eve está en `node_modules/eve/docs/`. Pedile que la lea antes de escribir código:
  así usa la API real y no la inventa.
- Al final de cada fase pedí: "corré `npm run typecheck`, probalo con `eve dev --no-ui`
  y marcá la fase como ✅ en `docs/PLAN.md`".
- Si algo falla, pegale el error tal cual.

---

## Fase 1 — Cerebro local (Ollama)

**Antes (lo hacés vos):** instalá Ollama desde https://ollama.com/download y después corré:

```powershell
ollama pull qwen3:8b
```

**Prompt:**

```text
Leé docs/PLAN.md y node_modules/eve/docs/agent-config.md (la parte de modelos locales).
Configurá agent/agent.ts para que el modelo se elija con la variable COACH_MODEL_PROVIDER:
"ollama" usa @ai-sdk/openai-compatible con OLLAMA_BASE_URL y OLLAMA_MODEL, y "gemini" usa
@ai-sdk/google con gemini flash. Instalá los paquetes, creá .env.local a partir de
.env.example con ollama, poné modelContextWindowTokens acorde, corré typecheck y probá con
eve dev --no-ui mandando "Hi! I want to practice my English" por la API HTTP.
Mostrame la respuesta del profe.
```

Para chatear vos con el profe por texto:

```powershell
npm exec -- eve dev
```

---

## Fase 2 — Memoria y tools

```text
Leé docs/PLAN.md y la doc de eve sobre memory, state y tools (node_modules/eve/docs).
Creá:
1. agent/memory/learner.ts: perfil de la alumna (nivel, intereses, metas, errores frecuentes).
2. Tools en agent/tools/: log_mistake (original, corrección, categoría gramatical,
   explicación), save_vocab (palabra, significado, ejemplo), get_progress (resumen de errores
   por categoría, vocab y racha) y end_session_summary.
Los datos tienen que guardarse en un formato que después pueda leer un dashboard
(por ejemplo JSON en un store simple). Actualizá instructions.md para que el profe use las
tools sin mencionarlas en la charla. Probalo con una charla corta con errores a propósito
y mostrame qué quedó guardado.
```

---

## Fase 3 — Subagents y skills

```text
Leé docs/PLAN.md y node_modules/eve/docs/subagents y skills.mdx.
Creá dos subagents:
- corrector: recibe una frase de la alumna y devuelve los errores en formato estructurado
  (original, corrección, categoría, explicación corta en español). El profe lo usa y
  registra los errores con log_mistake.
- planner: lee el progreso (get_progress) y arma un plan semanal con temas, gramática y
  vocabulario a practicar.
Y skills de modos de práctica: small-talk, job-interview, travel, pronunciation.
Probá que el profe delega en el corrector y que el planner devuelve un plan.
```

---

## Fase 4 — Voz local (Whisper + Kokoro + web)

**Antes (lo hacés vos):** necesitás Python 3.11+ (para Whisper) y, si querés, Docker
(Kokoro-FastAPI tiene imagen con GPU). Claude te puede guiar en la instalación.

**Prompt:**

```text
Leé docs/PLAN.md y node_modules/eve/docs/channels y guides/frontend.
Agregá una UI web (eve add channel/web o el frontend que recomiende la doc) con:
- botón de micrófono (mantener apretado para hablar) y transcripción en vivo de la charla,
- voz → texto con un servidor Whisper local (faster-whisper en mi GPU RTX 3070) en
  WHISPER_URL; si detecta español, mandar también la traducción al inglés al profe,
- texto → voz con Kokoro-FastAPI en KOKORO_URL (voz natural en inglés),
- si esos servicios no están disponibles, usar la Web Speech API del navegador.
Armá scripts para levantar Whisper y Kokoro en Windows, explicame paso a paso
cómo instalarlos y probalo de punta a punta.
```

---

## Fase 5 — Schedules y dashboard

```text
Leé docs/PLAN.md y node_modules/eve/docs/schedules.mdx.
1. Schedule daily-challenge (todos los días 9:00, timezone America/Argentina/Buenos_Aires):
   genera un mini desafío según mis errores frecuentes y lo guarda.
2. Schedule weekly-plan (domingos 20:00): usa el subagent planner para armar el plan de la
   semana y guardarlo.
3. Una página de dashboard en la web: errores por categoría (gráfico), palabras nuevas,
   racha de días practicando, desafío de hoy y plan de la semana, con botón para
   regenerar el plan.
Mostrame cómo disparar los schedules a mano en desarrollo (dispatch route) y probalo.
```

---

## Fase 6 — Deploy en Vercel (gratis)

**Antes (lo hacés vos):** creá una cuenta gratis en https://vercel.com y una API key gratis
de Gemini en https://aistudio.google.com/apikey.

**Prompt:**

```text
Leé docs/PLAN.md y node_modules/eve/docs/guides/deployment/vercel.mdx.
Prepará el deploy: en producción el modelo es gemini (capa gratis), la voz usa la Web
Speech API del navegador, y la memoria/datos tienen que persistir en Vercel (si los
archivos no persisten, proponé un store gratis). Revisá la auth del channel eve para que
el demo funcione. Decime qué variables de entorno cargar en Vercel y guiame con
npx eve deploy. Probá la URL de producción.
```

---

## Fase 7 — Entrega del concurso

```text
Leé docs/PLAN.md. Prepará la entrega del eve Builder Challenge:
1. Revisá que no haya secretos en el repo ni en el historial de git.
2. Mejorá el README (en inglés) con capturas, arquitectura y cómo correrlo.
3. Escribí un guion de 60–90 segundos para el video demo.
4. Escribí la descripción de ≤ 100 caracteres y el texto del post en X.
5. Cuando yo te confirme, hacé el repo público con gh.
```

Después vos: grabás el video, lo subís a YouTube, publicás el post en X etiquetando a
@eve y completás el formulario en https://eve.dev/challenge antes del **11 de diciembre**.
