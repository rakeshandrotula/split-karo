import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider as MuiThemeProvider, CssBaseline } from '@mui/material';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ThemeProvider, useTheme } from '@/contexts/ThemeContext';
import { buildMuiTheme } from '@/theme/muiTheme';
import { AppShell } from '@/components/AppShell';
import { LoginPage } from '@/pages/LoginPage';
import { GroupsPage } from '@/pages/GroupsPage';
import { GroupPage } from '@/pages/GroupPage';
import { JoinPage } from '@/pages/JoinPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { PrivacyPage } from '@/pages/PrivacyPage';
import { FeedbackPage } from '@/pages/FeedbackPage';
import { NewGroupPage } from '@/pages/NewGroupPage';
import { ExpensePage } from '@/pages/ExpensePage';
import { SettleUpPage } from '@/pages/SettleUpPage';
import { Skeleton } from '@/components/ui/skeleton';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="space-y-4 py-8">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }

  return <>{children}</>;
}

function ThemedApp() {
  const { theme } = useTheme();
  const muiTheme = buildMuiTheme(theme);

  return (
    <MuiThemeProvider theme={muiTheme}>
      <CssBaseline />
      <AuthProvider>
        <HashRouter>
          <AppShell>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/join/:token" element={<JoinPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/feedback" element={<FeedbackPage />} />
              <Route
                path="/"
                element={
                  <RequireAuth>
                    <GroupsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/groups/new"
                element={
                  <RequireAuth>
                    <NewGroupPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/group/:id"
                element={
                  <RequireAuth>
                    <GroupPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/group/:id/expense/new"
                element={
                  <RequireAuth>
                    <ExpensePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/group/:id/expense/:expenseId/edit"
                element={
                  <RequireAuth>
                    <ExpensePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/group/:id/settle"
                element={
                  <RequireAuth>
                    <SettleUpPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/profile"
                element={
                  <RequireAuth>
                    <ProfilePage />
                  </RequireAuth>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AppShell>
        </HashRouter>
        <Toaster richColors position="bottom-center" />
      </AuthProvider>
    </MuiThemeProvider>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ThemedApp />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
