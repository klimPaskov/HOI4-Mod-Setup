import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import WebApp from "./WebApp";
import "../styles.css";
import "./web.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WebApp />
  </StrictMode>,
);

// Test mount, drop when the real account mount merges (accounts acceptance only).
if (import.meta.env.VITE_HOI4_ACCOUNTS_ACCEPTANCE === "1") void import("../accounts/acceptance-mount").then((module) => module.mountAccountsForAcceptance());
