# Flamingo en tu PC

Flamingo corre en tu propia computadora y se publica con Tailscale Funnel. Es gratis, no pide
tarjeta y no tiene límites de CPU: ningún proveedor puede pausar la app por "uso excesivo".

## Por qué se dejó Vercel

En diciembre de 2026 Vercel pausó la cuenta (y con ella todos sus proyectos) por superar la CPU
activa del plan Hobby: 6 h 6 min de 4 h en 30 días, el 99,5 % de Flamingo. Esto es lo que se midió
en esta PC (16 núcleos):

| Qué | CPU | Espera del usuario |
|---|---|---|
| Kokoro: una respuesta típica del chat (5 s de audio) | ~13 s | 1,7 s |
| Kokoro: cargar el modelo | 1,2 s | 1 s |
| eve, Gemini, progreso | casi nada (espera respuestas de afuera) | — |

Kokoro reparte el trabajo entre todos los núcleos: cada respuesta hablada suma ~13 s de CPU.
Con 4 h al mes eso da unas 1.100 respuestas. En tu PC esa CPU es tuya y no tiene tope, y con el
servidor de voz en la GPU (RTX 3070) la misma respuesta tarda **~0,3 s** y casi no usa CPU.

Los celulares no generan voz: reciben el audio ya hecho (~280 kB por respuesta de 5 s). Generar
Kokoro en el navegador funciona en computadoras con GPU (~3 s por respuesta, tras bajar 326 MB
una vez), pero sin GPU tarda más de lo que dura el audio (~16 s), así que en celulares no sirve.

## Qué corre dónde

| Parte | Dónde |
|---|---|
| Voz de Flamingo (Kokoro) | La GPU de tu PC (`voice-server/`, inglés); el español, la CPU de eve. Las frases fijas son archivos pregrabados |
| Cerebro | Gemini, plan gratis (la PC solo espera la respuesta) |
| Oído en los chats | El reconocedor de voz del navegador o el teléfono de cada usuario |
| Oído en Pronunciar | Gemini; si está saturado, el reconocedor del teléfono |
| Progreso y cuentas | `.data/live/` en tu PC |
| App web | `dist/`, servida por `scripts/serve.mjs` |
| Dirección pública | Tailscale Funnel (`https://<tu-pc>.<tu-red>.ts.net`) |

## Encenderlo

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-live.ps1
```

Construye la app, abre tres ventanas (voz en el 8000, eve en el 3000 y la app en el 8080) y
espera a que eve responda. La primera vez el servidor de voz instala Python y baja los modelos. Abre `http://localhost:8080` para probarlo.

## Publicarlo con Tailscale Funnel (una sola vez)

1. Instala Tailscale: `winget install Tailscale.Tailscale`, e inicia sesión con tu cuenta.
2. Activa Funnel: `tailscale funnel --bg 8080`. La primera vez muestra un enlace para permitir
   Funnel en tu red; ábrelo, apruébalo y vuelve a correr el comando.
3. `tailscale funnel status` muestra la dirección pública. Queda activa tras reiniciar.
4. En Google Cloud, proyecto **Flamingo** → APIs y servicios → Credenciales → cliente
   **Flamingo web**, agrega esa dirección en "Orígenes autorizados de JavaScript" para que el
   inicio de sesión con Google funcione ahí.

## Mientras está publicado

- La PC tiene que estar encendida y sin suspenderse (Configuración → Sistema → Energía).
- Haz copia de `.data/live/` de vez en cuando: ahí está el progreso de todos.
- Para publicar cambios: `git pull` y vuelve a correr `start-live.ps1` (cierra antes sus dos
  ventanas).
- El CI de GitHub solo corre tests: no publica ni le pega a la app en vivo.
