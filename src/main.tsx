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

// A new build that lands while the app is already open on the phone is invisible: the
// worker keeps serving the page it has, and the file name of the bundle never comes up
// again. So the app asks the site which bundle it is on now, with a cache-buster, and
// reloads once when that name is not the one running. The name is kept for the session,
// so a slow cache at the host can never turn this into a reload loop.
const runningBundle = (document.querySelector('script[type="module"]')?.getAttribute("src") ?? "").match(
  /assets\/index-[A-Za-z0-9_-]+\.js/
);
let askedForBuild = false;
async function lookForNewBuild() {
  if (askedForBuild || !runningBundle) return;
  askedForBuild = true;
  try {
    const res = await fetch("./index.html?build=" + Date.now(), { cache: "no-store" });
    if (!res.ok) return;
    const live = (await res.text()).match(/assets\/index-[A-Za-z0-9_-]+\.js/);
    if (!live || live[0] === runningBundle[0]) return;
    const KEY = "hh-build";
    if (sessionStorage.getItem(KEY) === live[0]) return;
    sessionStorage.setItem(KEY, live[0]);
    window.location.reload();
  } catch {
    // offline: the worker's cached shell is what the phone has
  } finally {
    askedForBuild = false;
  }
}

void (async () => {
  const reg = await registerWorker();
  void lookForNewBuild();
  if (!reg) return;
  void reg.update().catch(() => {});
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void reg.update().catch(() => {});
    void lookForNewBuild();
  });
})();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LangProvider>
      <App />
    </LangProvider>
  </React.StrictMode>
);
