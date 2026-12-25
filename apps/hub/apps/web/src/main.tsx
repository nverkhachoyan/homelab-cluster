import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { RefreshProvider } from "./hooks/usePolling";
import { ToastProvider } from "./hooks/useToast";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/controls.css";
import "./styles/cards.css";
import "./styles/tasks.css";
import "./styles/climate.css";
import "./styles/smarthome.css";
import "./styles/frigate.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ToastProvider>
      <RefreshProvider>
        <App />
      </RefreshProvider>
    </ToastProvider>
  </StrictMode>,
);
