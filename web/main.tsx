import "./theme"; // first: light or dark before anything paints
import "./install"; // catches Chrome's install prompt before anything renders
import { tr } from "./i18n";
import "./learner"; // then: every request carries this device's learner id
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Talk } from "./Talk";
import { Dashboard } from "./Dashboard";
import { FlamingoF } from "./art";
import { ProgressIcon, TalkIcon } from "./icons";
import "./styles.css";

function App() {
  const [tab, setTab] = useState<"talk" | "progress">("talk");
  return (
    <div className="app">
      <header className="topbar">
        <h1 className="wordmark" aria-label="Flamingo">
          <FlamingoF className="wordmark-f" />
          <span aria-hidden>lamingo</span>
        </h1>
        <nav>
          <button className={tab === "talk" ? "active" : ""} onClick={() => setTab("talk")} title={tr("Hablar")} aria-label={tr("Hablar")}>
            <TalkIcon />
          </button>
          <button className={tab === "progress" ? "active" : ""} onClick={() => setTab("progress")} title={tr("Mi progreso")} aria-label={tr("Mi progreso")}>
            <ProgressIcon />
          </button>
        </nav>
      </header>
      {/* Keep Talk mounted so the conversation survives tab switches. */}
      <main style={{ display: tab === "talk" ? "flex" : "none" }}>
        <Talk active={tab === "talk"} />
      </main>
      {/* Progress stays mounted too: opening it shows the last data at once and refreshes in place. */}
      <main style={tab === "progress" ? undefined : { display: "none" }}>
        <Dashboard active={tab === "progress"} />
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Installable app (PWA). Only in production builds: in dev a cached shell would hide edits.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
