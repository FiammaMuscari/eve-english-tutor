import { useEffect, useRef, useState } from "react";
import { useEveAgent } from "eve/react";
import {
  browserSttAvailable,
  getVoiceStatus,
  speak,
  startListening,
  stopSpeaking,
  type Listener,
  type VoiceStatus,
} from "./voice";

type Part = { type: string; text?: string; id?: string };
type Msg = { id: string; role: string; parts: Part[] };

const textOf = (m: Msg) =>
  m.parts
    .filter((p) => p.type === "text" && p.text)
    .map((p) => p.text)
    .join("")
    // Hide model "thinking" blocks if the local model emits them inline.
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, "")
    .trim();

export function Talk() {
  const agent = useEveAgent({ prewarm: true });
  const [voice, setVoice] = useState<VoiceStatus>({ stt: false, tts: false });
  const [voiceOn, setVoiceOn] = useState(true);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const listener = useRef<Listener | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const prevStatus = useRef(agent.status);

  const messages = (agent.messages as unknown as Msg[])
    .map((m) => ({ ...m, text: textOf(m) }))
    .filter((m) => m.text);
  const busy = agent.status === "busy";

  useEffect(() => {
    getVoiceStatus().then(setVoice);
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, messages.at(-1)?.text]);

  // When Coach finishes a reply, read it aloud.
  useEffect(() => {
    if (prevStatus.current === "busy" && agent.status === "idle" && voiceOn) {
      const last = messages.at(-1);
      if (last?.role === "assistant") void speak(last.text, voice.tts);
    }
    prevStatus.current = agent.status;
  }, [agent.status]);

  async function send(text: string) {
    if (!text.trim() || agent.status === "resuming") return;
    setError(null);
    await agent.send(text.trim());
  }

  async function toggleMic() {
    setError(null);
    if (!listening) {
      stopSpeaking();
      try {
        listener.current = await startListening(voice.stt);
        setListening(true);
      } catch (err) {
        setError(String((err as Error).message ?? err));
      }
      return;
    }
    setListening(false);
    setTranscribing(true);
    try {
      const heard = await listener.current?.stop();
      if (!heard) return;
      const message = heard.translation
        ? `${heard.text}\n\n[I said this in Spanish. Whisper's English translation: "${heard.translation}"]`
        : heard.text;
      await send(message);
    } catch (err) {
      setError(String((err as Error).message ?? err));
    } finally {
      setTranscribing(false);
    }
  }

  // Hold the space bar to talk (when not typing).
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat && document.activeElement?.tagName !== "INPUT" && !listening) {
        e.preventDefault();
        void toggleMic();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space" && document.activeElement?.tagName !== "INPUT" && listening) {
        e.preventDefault();
        void toggleMic();
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  });

  const engine = voice.stt ? "Whisper (local)" : browserSttAvailable() ? "browser" : "not available";
  const ttsEngine = voice.tts ? "Kokoro (local)" : "browser voice";

  return (
    <section className="talk">
      <div className="transcript">
        {messages.length === 0 && (
          <div className="empty">
            <h2>Hi! Ready to practice?</h2>
            <p>
              Press the mic (or hold <kbd>Space</kbd>) and say hello. Coach will answer, correct you
              gently and remember what you practice.
            </p>
            <div className="starters">
              {["Hi Coach! Let's chat about my weekend.", "Can we practice a job interview?", "Help me with my pronunciation."].map(
                (s) => (
                  <button key={s} onClick={() => void send(s)}>
                    {s}
                  </button>
                ),
              )}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.role}`}>
            {m.role === "assistant" && (
              <button className="replay" title="Listen again" onClick={() => void speak(m.text, voice.tts)}>
                🔊
              </button>
            )}
            <p>{m.text.split("\n\n[I said this in Spanish")[0]}</p>
          </div>
        ))}
        {busy && <div className="bubble assistant typing">Coach is thinking…</div>}
        <div ref={bottom} />
      </div>

      {error && <div className="error">{error}</div>}
      {agent.error && <div className="error">{String(agent.error.message ?? agent.error)}</div>}

      <div className="controls">
        <button
          className={`mic ${listening ? "on" : ""}`}
          disabled={transcribing || agent.status === "resuming"}
          onClick={() => void toggleMic()}
          title={listening ? "Stop and send" : "Start talking"}
        >
          {transcribing ? "…" : listening ? "■" : "🎤"}
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
            setDraft("");
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={listening ? "Listening… press again to send" : "…or type here"}
          />
        </form>
        <label className="toggle">
          <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} />
          Voice
        </label>
        <button className="ghost" onClick={() => { stopSpeaking(); agent.newSession(); }}>
          New chat
        </button>
      </div>
      <p className="engines">
        Listening: {engine} · Speaking: {ttsEngine}
      </p>
    </section>
  );
}
