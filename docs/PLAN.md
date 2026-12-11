# Plan: Flamingo, un tutor de inglés por voz hecho con eve

> Proyecto para el **eve Builder Challenge** (entrega: 11 de diciembre de 2026).
> Objetivo: practicar inglés hablando, sin límite y gratis, con alguien que te corrige.
> Empezó con el nombre "Coach"; hoy se llama Flamingo.

## 1. Visión

Un tutor de inglés con el que hablas por voz, como en una charla normal. Te responde, te corrige
sin cortar el ritmo, recuerda tus errores entre sesiones y decide qué conviene practicar. Si no
sabes cómo decir algo, lo dices en español y te muestra cómo lo diría un hablante nativo.

Un panel de progreso muestra tu nivel medido, tus errores frecuentes, las palabras nuevas, tu
racha y el plan de la semana que arma el propio agente.

## 2. Principios

1. **Gratis**: todo corre en planes gratuitos o en tu propia computadora (ver el README).
2. **eve es el protagonista**: instrucciones dinámicas, hooks, skills, subagentes, tools,
   schedules, canales y autenticación. La voz es solo "la boca y los oídos".
3. **Primero el agente, después la voz**: si el agente funciona bien por texto, la voz suma.
4. **Pensado para el celular**: nada se mueve bajo tus ojos, nada queda oculto, todo responde
   al toque.
5. **Basado en evidencia**: cada decisión de aprendizaje tiene su fuente en
   [`RESEARCH.md`](RESEARCH.md).

## 3. Arquitectura

```
 🎤 voz ─► reconocimiento del navegador (o Whisper en tu PC) ─► texto ─┐
                                                                        ▼
 ┌────────────────────── AGENTE EVE: Flamingo ───────────────────────────┐
 │ instructions.md        personalidad y método del tutor                │
 │ instructions/          notas en vivo: nivel, tu mundo, qué repasar    │
 │ hooks/                 después de cada turno: errores, palabras, nivel│
 │ skills/                escenas: charla, trabajo, viajes, comida…      │
 │ subagents/             planner, pronunciation, corrector              │
 │ tools/                 resúmenes, retos, plan semanal, progreso       │
 │ schedules/             reto diario y plan semanal                     │
 │ channels/eve.ts        cada visitante es quien llama a su sesión      │
 │ channels/flamingo.ts   progreso, frases, voz Kokoro, inicio de sesión │
 └───────────────────────────────────────────────────────────────────────┘
                                                                        │ texto
 🔊 voz ◄─ Kokoro (frases fijas pregrabadas; respuestas generadas) ◄────┘
```

## 4. Estado

| Fase | Entregable | Estado |
|---|---|---|
| 0. Base | Repo, scaffold de eve, persona del tutor | ✅ |
| 1. Cerebro | Gemini (plan gratis) con respaldo entre modelos; Ollama en local | ✅ |
| 2. Memoria | Errores, vocabulario, datos del alumno y nivel medido (A1 a C2) | ✅ |
| 3. Subagentes y skills | `planner`, `pronunciation`, `corrector`; escenas de práctica | ✅ |
| 4. Voz | Kokoro en el servidor, frases pregrabadas, reconocimiento del navegador | ✅ |
| 5. Progreso | Panel, reto diario y plan semanal | ✅ |
| 6. Deploy | Vercel con `eve deploy`, CI en GitHub Actions, PWA instalable | ✅ |
| 7. Aprendizaje | Repaso espaciado, diagnóstico de sonidos, autocorrección ([`RESEARCH.md`](RESEARCH.md)) | ✅ |
| 8. Personalización | Flamingo te conoce; progreso por visitante; inicio de sesión con Google opcional | ✅ |
| 9. Entrega | README con capturas, repo público, publicación y formulario | En curso |

## 5. Lo que queda por hacer

- Probar en teléfonos reales (hasta ahora, perfiles emulados en las pruebas automáticas).
- Los schedules (reto diario y plan semanal) corren sin saber para qué visitante: hoy cada
  visitante genera los suyos con un toque en el panel.
- Voz pregrabada solo para la voz por defecto; las otras cuatro se generan en el momento.
- Modo inverso: hablantes de inglés que aprenden español.

## 6. Límites conocidos del plan gratuito

- El plan gratis de Gemini tiene tope de uso: con varias personas a la vez las respuestas
  pueden tardar, y la app pasa sola a otro modelo gratuito.
- Las respuestas de chat se sintetizan en el momento (unos segundos por frase).
- El almacenamiento gratuito tiene un tope mensual de escrituras.
