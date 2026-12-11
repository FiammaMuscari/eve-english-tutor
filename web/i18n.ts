/**
 * The app's own words, in the learner's language. Learning English, a Spanish speaker reads the
 * app in Spanish; learning Spanish, an English speaker reads it in English. The app is written in
 * Spanish, and `tr` gives the English when that's the side in use (learner.ts decides, at load).
 */
import { learning } from "./learner";

const EN: Record<string, string> = {
  // Top bar and start screen
  Hablar: "Talk",
  "Mi progreso": "My progress",
  Temas: "Topics",
  Libre: "Free talk",
  Pronunciar: "Pronounce",
  Charla: "Small talk",
  Trabajo: "Work",
  "Sonido y ajustes": "Sound & settings",
  "📲 Instalar app": "📲 Install app",
  "Tema elegido: toca a Flamingo para empezar": "Chosen topic: tap Flamingo to start",
  "Idioma que quieres aprender": "Language you want to learn",
  "Cambiar de tema": "Change topic",
  // Dock
  Chat: "Chat",
  Siguiente: "Next",
  Ajustes: "Settings",
  Nueva: "New",
  "Otra frase": "Another phrase",
  "Seguir a la próxima frase": "On to the next phrase",
  "Ver la solución y pasar al siguiente ejercicio": "See the answer and go to the next exercise",
  "Siguiente: solución y otro ejercicio": "Next: the answer and another exercise",
  // Talk screen
  "🎯 Di esta frase en voz alta": "🎯 Say this phrase out loud",
  "Escuchar la frase": "Hear the phrase",
  "Escuchar de nuevo": "Hear it again",
  "Escuchar a Flamingo de nuevo": "Hear Flamingo again",
  "Callar a Flamingo": "Stop Flamingo",
  "Repasa antes de seguir": "Review before moving on",
  "Habla cuando quieras": "Speak whenever you're ready",
  "Te escucho…": "I'm listening…",
  "Empezar de nuevo": "Start over",
  "↺ De nuevo": "↺ Again",
  "🔊 Toca a Flamingo para oírla otra vez": "🔊 Tap Flamingo to hear it again",
  "Toca el micrófono y dila 🎤": "Tap the mic and say it 🎤",
  "Toca el micrófono para responder 🎤": "Tap the mic to answer 🎤",
  "Escuché:": "I heard:",
  "Revisando cómo sonó…": "Checking how it sounded…",
  "El oído preciso está ocupado: sigo con el del teléfono. Dila otra vez.": "The precise ear is busy: switching to your phone's. Say it again.",
  "Ver traducción": "Show translation",
  "Ocultar traducción": "Hide translation",
  "No se pudo traducir · reintentar ↻": "Couldn't translate · retry ↻",
  "Reintentar ↻": "Retry ↻",
  "🦩 Flamingo está tardando más de lo normal…": "🦩 Flamingo is taking longer than usual…",
  "No te escuché bien. Toca el micrófono y repítelo.": "I didn't catch that. Tap the mic and say it again.",
  "Me escuché a mí mismo. Dilo de nuevo (mejor con auriculares).": "I heard myself. Say it again (headphones help).",
  // Chat popup
  Escribir: "Write",
  "Aquí verás las frases que practiques, para oírlas de nuevo.": "The phrases you practice show up here, to hear them again.",
  "Aquí verás lo que hablen.": "Your conversation shows up here.",
  // Settings
  "🔊 Sonido": "🔊 Sound",
  "Flamingo habla en voz alta": "Flamingo speaks out loud",
  "Tipo de voz": "Voice type",
  Natural: "Natural",
  Rápida: "Fast",
  "Voz de estudio (Kokoro). La genera el servidor: gratis, y tu celular solo recibe el audio.":
    "Studio voice (Kokoro). Made by the server: free, and your phone only gets the audio.",
  "La voz de tu dispositivo: no usa internet para hablar, pero suena más robótica.":
    "Your device's own voice: it needs no internet, but sounds more robotic.",
  Voz: "Voice",
  Velocidad: "Speed",
  Lenta: "Slow",
  Pausada: "Relaxed",
  Normal: "Normal",
  Volumen: "Volume",
  "Probar la voz": "Try the voice",
  "🎙️ Micrófono": "🎙️ Microphone",
  "Del navegador · texto en vivo": "Browser · live text",
  "Whisper · en esta PC · revisa la pronunciación": "Whisper · on this PC · checks pronunciation",
  "Manos libres: envía cuando dejas de hablar (en Pronunciar, el micrófono también se abre solo)":
    "Hands-free: sends when you stop talking (in Pronounce, the mic also opens by itself)",
  "Revisar antes de enviar": "Review before sending",
  "⏱️ Ritmo": "⏱️ Pace",
  Ritmo: "Pace",
  Tranquilo: "Calm",
  Ágil: "Brisk",
  "Sin reloj": "No clock",
  "2 minutos por ejercicio": "2 minutes per exercise",
  "1 minuto por ejercicio": "1 minute per exercise",
  "Nada pasa solo: tú decides cuándo seguir": "Nothing moves on by itself: you decide",
  "👤 Cuenta": "👤 Account",
  "ID de este dispositivo:": "This device's ID:",
  Copiar: "Copy",
  "ID copiado": "ID copied",
  // Account
  "Cerrar sesión": "Sign out",
  "Sesión iniciada": "Signed in",
  "No se pudo iniciar sesión.": "Couldn't sign in.",
  // Progress
  "🔥 Tu práctica": "🔥 Your practice",
  "👄 Pronunciación": "👄 Pronunciation",
  "🦩 Flamingo te conoce": "🦩 Flamingo knows you",
  "Cuéntale a qué te dedicas y qué te gusta: hablará de tu mundo.": "Tell Flamingo what you do and what you like: it will talk about your world.",
  "🔁 Vuelven hoy": "🔁 Back today",
  "🗣️ Repite estas": "🗣️ Say these again",
  "⚠️ Ojo con": "⚠️ Watch out for",
  "✏️ Lo último": "✏️ Latest",
  "Ver todo": "See all",
  "Práctica: nivel": "Practice: level",
  "ya aprendidas": "already learned",
  "Traduciendo…": "Translating…",
  Hola: "Hi",
  "Ver menos": "See less",
  Escuchar: "Listen",
  racha: "streak",
  claridad: "clarity",
  palabras: "words",
  correcciones: "corrections",
  Tiempos: "Tenses",
  Gramática: "Grammar",
  Palabras: "Words",
  Preposiciones: "Prepositions",
  Artículos: "Articles",
  Orden: "Word order",
  Calcos: "Literal translations",
  Pronunciación: "Pronunciation",
  Otros: "Other",
  // Speech recognition
  "Este navegador no reconoce la voz (Firefox no lo permite). Abre Flamingo en Chrome, Edge o Safari; en el chat también puedes tocar «Escribir».":
    "This browser can't recognize speech (Firefox doesn't allow it). Open Flamingo in Chrome, Edge or Safari; in the chat you can also tap «Write».",
  "El micrófono está bloqueado: permítelo desde el candado de la barra de direcciones.": "The microphone is blocked: allow it from the lock in the address bar.",
  "No puedo usar el micrófono: puede que otra app lo esté usando.": "I can't use the microphone: another app may be using it.",
  "El reconocimiento de voz necesita conexión a internet.": "Speech recognition needs an internet connection.",
};

/** The app's text in the learner's language. Unknown strings stay as written. */
export function tr(spanish: string): string {
  return learning === "es" ? (EN[spanish] ?? spanish) : spanish;
}

/** For tests: every key, to check nothing visible is left untranslated. */
export const TRANSLATED = Object.keys(EN);
