import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Talk } from "./Talk";
import { Dashboard } from "./Dashboard";
import "./styles.css";

function App() {
  const [tab, setTab] = useState<"talk" | "dashboard">("talk");
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">C</span>
          <div>
            <strong>Coach</strong>
            <small>your English speaking partner</small>
          </div>
        </div>
        <nav>
          <button className={tab === "talk" ? "active" : ""} onClick={() => setTab("talk")}>
            Talk
          </button>
          <button
            className={tab === "dashboard" ? "active" : ""}
            onClick={() => setTab("dashboard")}
          >
            Dashboard
          </button>
        </nav>
      </header>
      {/* Keep Talk mounted so the conversation survives tab switches. */}
      <main style={{ display: tab === "talk" ? "block" : "none" }}>
        <Talk />
      </main>
      {tab === "dashboard" && (
        <main>
          <Dashboard />
        </main>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
