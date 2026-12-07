# Plan: Coach — profe de inglés por voz con eve

> Proyecto para el **eve Builder Challenge** (entrega antes del **11 de diciembre de 2026**).
> Objetivo personal: practicar inglés hablando, sin límite y gratis, con alguien que me corrija.

## 1. Visión

Un profe de inglés con el que hablás por voz, como una charla normal. Te responde, te corrige
sin cortarte el ritmo, recuerda tus errores entre sesiones y planifica qué practicar.
Si no sabés cómo decir algo, lo decís en español y te enseña cómo se dice en inglés.

Además, un **dashboard** muestra tu progreso: errores frecuentes, palabras nuevas, racha de
práctica y el plan de la semana que arma el propio agente.

## 2. Principios

1. **Gratis**: todo corre local (Ollama + Whisper + Kokoro). En el deploy, el modelo usa la
   capa gratis de Gemini.
2. **eve es el protagonista**: subagents, schedules, memoria, tools, skills y channels. La voz
   es solo la "boca y los oídos".
3. **Primero texto, después voz**: si el agente funciona bien por texto, la voz es un
   agregado. Si no llegamos con la voz, igual hay proyecto.

## 3. Arquitectura

```
 🎤 voz ──► Whisper (STT, local GPU) ──► texto ─┐
   (si hablás en español, Whisper lo traduce)    │
                                                 ▼
 ┌──────────────────── AGENTE EVE (root: "coach") ──────────────────────┐
 │ instructions.md   personalidad y método del profe                    │
 │ memory/learner    perfil, nivel, errores frecuentes (entre sesiones) │
 │ tools/            log_mistake · get_progress · save_vocab ·          │
 │                   end_session_summary · how_to_say                   │
 │ skills/           modos: small talk, entrevista, viaje, pronunciación│
 │ subagents/                                                           │
 │   corrector   analiza tu frase y devuelve errores estructurados      │
 │   planner     arma el plan semanal según tu progreso                 │
 │ schedules/                                                           │
 │   daily-challenge   todos los días: mini desafío del día             │
 │   weekly-plan       domingos: revisa la semana y arma el plan nuevo  │
 │ channels/   eve (HTTP, viene por defecto) · web (UI de voz + dash)   │
 └──────────────────────────────────────────────────────────────────────┘
                                                 │ texto
 🔊 voz ◄── Kokoro (TTS, local) ◄────────────────┘
```

### Cómo encaja cada pieza de eve

| Pieza de eve | Para qué la usamos |
|---|---|
| `instructions.md` | Persona del profe: cálido, charla natural, corrige con el "sandwich" (responde → tip → sigue). |
| `memory/` | Recordar tu nivel, intereses y errores frecuentes entre sesiones. |
| `tools/` | Registrar errores, vocabulario, progreso y resúmenes en datos estructurados (alimentan el dashboard). |
| `subagents/corrector` | Analiza cada frase tuya y devuelve los errores en formato estructurado, así el conversador no pierde el hilo. |
| `subagents/planner` | Lee el historial y arma el plan de la semana (temas, gramática, vocabulario). |
| `schedules/` | Desafío diario y plan semanal automáticos. |
| `skills/` | Modos de práctica intercambiables. |
| `channels/web` | Interfaz de voz con transcripción en vivo + dashboard. |

## 4. Modelos (estrategia gratis)

| Entorno | Cerebro (LLM) | Voz → texto | Texto → voz |
|---|---|---|---|
| **Local** (tu PC: RTX 3070 8 GB, 16 GB RAM) | Ollama `qwen3:8b` (entra en 8 GB de VRAM, soporta tool calling) | Whisper (`faster-whisper`, modelo `small`) en GPU | Kokoro (`Kokoro-FastAPI`, compatible con la API de OpenAI) |
| **Deploy** (Vercel) | Gemini Flash, capa gratis (`@ai-sdk/google`) | Web Speech API del navegador | Web Speech API del navegador |

- El deploy **no puede** usar Ollama porque Vercel no llega a tu PC (lo dice la doc de eve).
- Capa gratis de Gemini: tiene límites diarios y Google puede usar las conversaciones para
  entrenar. Para el demo alcanza.
- Cambiar de modelo es una línea en `agent/agent.ts` (elegido según una variable de entorno).

## 5. Roadmap (4 días)

| Fase | Día | Entregable | Estado |
|---|---|---|---|
| 0. Setup | 7 dic | Repo privado, scaffold eve, plan, persona del profe | ✅ |
| 1. Cerebro local | 7–8 dic | Ollama + `qwen3:8b` conectado, el profe charla por texto en `eve dev` | ⬜ |
| 2. Memoria y tools | 8 dic | `memory/learner`, tools de errores, vocab y progreso | ⬜ |
| 3. Subagents y skills | 8–9 dic | `corrector`, `planner`, modos de práctica | ⬜ |
| 4. Voz local | 9 dic | Web UI + Whisper + Kokoro, transcripción en vivo | ⬜ |
| 5. Schedules y dashboard | 9–10 dic | Desafío diario, plan semanal, dashboard de progreso | ⬜ |
| 6. Deploy | 10 dic | Gemini (capa gratis) + `eve deploy` + voz del navegador | ⬜ |
| 7. Entrega | 10–11 dic | README en inglés, video demo, repo **público**, post en X, formulario | ⬜ |

**Mínimo para entregar** (si se complica): fases 0–3 + 6 + 7. La voz y el dashboard suman
mucho, pero el corazón es el agente.

## 6. Riesgos

| Riesgo | Plan B |
|---|---|
| `qwen3:8b` falla con las tools | Probar `gemma4` o `qwen3:4b`; o usar Gemini también en local. |
| Whisper + LLM + Kokoro no entran juntos en 8 GB de VRAM | Whisper en CPU (`base`/`small` int8) o Kokoro en CPU (es liviano). |
| La memoria en archivos no persiste en Vercel | Proveedor de memoria externo (Upstash tiene capa gratis) o guardar en el navegador. |
| No llegamos con la voz | Entregar por texto + Web Speech API del navegador. |
| El repo tiene que ser público para concursar | Revisar que no haya secretos (`.env` ya está en `.gitignore`) y hacerlo público el día 10. |

## 7. Requisitos del concurso (checklist)

- [ ] Código en un repo **público**
- [ ] Video demo (opcional, pero da prioridad)
- [ ] Seguir a @eve en X
- [ ] Post público etiquetando a @eve, mencionando el Builder Challenge, con descripción y link al repo
- [ ] Formulario en https://eve.dev/challenge (repo, descripción ≤ 100 caracteres, video)
