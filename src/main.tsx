import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import "./index.css";
import { AuthProvider } from "./app/clerk";
import { router } from "./app/router";
import { applyDisplay } from "./app/display";
import { applyTheme } from "./app/theme";
import { installDragScroll } from "./lib/drag-scroll";
import { installHaptics } from "./lib/haptics";

// Size, contrast and motion preferences hold before the first paint.
applyDisplay();
applyTheme();

const queries = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } });

installDragScroll();
installHaptics(); // a tap under the finger on phones; see src/lib/haptics.ts

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <QueryClientProvider client={queries}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AuthProvider>
  </StrictMode>,
);
