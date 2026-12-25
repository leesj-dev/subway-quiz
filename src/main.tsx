import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";

import { App } from "@/components/App";
import { ErrorScreen } from "@/components/ErrorScreen";
import { ThemeToggle } from "@/components/ThemeToggle";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorScreen>
      <App />
    </ErrorScreen>
    <ThemeToggle />
    {/* 방 코드가 통계에 남지 않게 주소의 ? 뒤는 떼고 보낸다. */}
    <Analytics beforeSend={(event) => ({ ...event, url: event.url.split("?")[0] })} />
  </StrictMode>,
);
