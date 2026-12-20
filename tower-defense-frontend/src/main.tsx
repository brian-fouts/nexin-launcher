import { trackLoads } from "./loadWatch";
trackLoads(); // first: every download from here on counts toward "loaded" (loadWatch.ts)
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { mountFps } from "./fpsMeter";
import { bootRejoin, nav } from "./game/rejoin";
import { LAUNCHER_URL } from "./game/protocol";

// a reload after hello (the ticket is gone from the URL): one hop to the launcher's /rejoin/<id> (rejoin R5)
const boot = bootRejoin(window.location.search, LAUNCHER_URL, sessionStorage, Date.now());
if (boot.kind === "hop") nav.replace(boot.url);
else {
  mountFps(); // owner: every game shows its framerate at all times, its ping next to it
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App notice={boot.kind === "notice" ? boot.text : ""} />
    </StrictMode>
  );
}
