import { StrictMode, useMemo, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import "./index.css";
import { AuthProvider } from "./app/clerk";
import { useAccountScope } from "./app/api";
import { router } from "./app/router";
import { applyDisplay } from "./app/display";
import { applyTheme } from "./app/theme";
import { installDragScroll } from "./lib/drag-scroll";
import { installHaptics } from "./lib/haptics";
import { startPwa } from "./app/install/pwa";
import { watchStaleBuild } from "./app/stale-build";
import { initSentry, watchErrors } from "./lib/sentry";
import { shareTarget } from "./app/install/share-target";
import { trackPage } from "./lib/analytics";

// Shared into the installed app (manifest share_target, GET /share?title&text&url): a link goes to Conference
// check, anything else to Ask AI. Done before the router starts, so the address bar never shows /share.
if (location.pathname === "/share") {
  history.replaceState(null, "", shareTarget(new URLSearchParams(location.search)));
}

// Size, contrast and motion preferences hold before the first paint.
applyDisplay();
applyTheme();

/** Reset every cache on Clerk account changes, including older query hooks that use static keys. */
function AccountQueries({ children }: {children: ReactNode}) {
  const account = useAccountScope();
  const queries = useMemo(() => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1 } } }), [account]);
  useEffect(() => () => { void queries.cancelQueries(); queries.clear(); }, [queries]);
  return <QueryClientProvider key={account} client={queries}>{children}</QueryClientProvider>;
}

initSentry(); // only in a production build with VITE_SENTRY_DSN set (src/lib/sentry.ts)
watchErrors(); // without Sentry: our own crash log (client_errors)
watchStaleBuild(); // after a deploy, a page left open reloads into the new build (src/app/stale-build.ts)
installDragScroll();
installHaptics(); // a tap under the finger on phones; see src/lib/haptics.ts
startPwa(); // install prompt, installed state, the service worker (production), the app badge; src/app/install/pwa.ts

router.subscribe("onResolved",()=>trackPage(location.pathname));
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      <AccountQueries>
        <RouterProvider router={router} />
      </AccountQueries>
    </AuthProvider>
  </StrictMode>,
);
