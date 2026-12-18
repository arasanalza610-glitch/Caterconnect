import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
import { registerWorker } from "./push";
import { LangProvider } from "./i18n";

// Registering on load is what lets the browser offer a real install prompt, and it
// is also how a new build reaches a phone that already has the app open.
const hadController = !!navigator.serviceWorker?.controller;
let reloading = false;
navigator.serviceWorker?.addEventListener("controllerchange", () => {
  // A worker that takes over mid-session is a new build: load it once.
  if (!hadController || reloading) return;
  reloading = true;
  window.location.reload();
});

void (async () => {
  const reg = await registerWorker();
  if (!reg) return;
  void reg.update().catch(() => {});
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void reg.update().catch(() => {});
  });
})();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LangProvider>
      <App />
    </LangProvider>
  </React.StrictMode>
);
