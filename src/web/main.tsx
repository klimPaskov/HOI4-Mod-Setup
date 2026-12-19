import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createAccountServices } from "../accounts";
import { AccountsHost } from "../ui/accounts";
import WebApp from "./WebApp";
import "../styles.css";
import "./web.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AccountsHost create={createAccountServices}>
      <WebApp />
    </AccountsHost>
  </StrictMode>,
);
