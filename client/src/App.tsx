import { lazy, Suspense } from "react";
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme-provider";
import AnalyticsTracker from "@/components/analytics-tracker";
import { LanguageProvider } from "@/contexts/language-context";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import ProjectDetail from "@/pages/project-detail";

// Admin editors are loaded on demand so they never weigh on the public bundle.
const ContentEditor = lazy(() => import("@/pages/admin/content-editor"));
const TranslationsEditor = lazy(() => import("@/pages/admin/translations-editor"));

function AdminRoute({ component: Component }: { component: React.ComponentType }) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading…</p>}>
      <Component />
    </Suspense>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/project/:id" component={ProjectDetail} />
      <Route path="/admin/content">{() => <AdminRoute component={ContentEditor} />}</Route>
      <Route path="/admin/translations">{() => <AdminRoute component={TranslationsEditor} />}</Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="light" storageKey="muuyal-ui-theme">
        <LanguageProvider>
          <TooltipProvider>
            <AnalyticsTracker />
            <Toaster />
            <Router />
          </TooltipProvider>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
