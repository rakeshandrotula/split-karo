import { createTheme } from '@mui/material/styles';

export function buildMuiTheme(mode: 'light' | 'dark') {
  const isDark = mode === 'dark';

  return createTheme({
    palette: {
      mode,
      primary: {
        main: '#d71921',
        contrastText: '#ffffff',
      },
      secondary: {
        main: isDark ? '#e5e5e5' : '#171717',
      },
      background: {
        default: isDark ? '#080808' : '#f5f5f5',
        paper: isDark ? 'rgba(18, 18, 20, 0.74)' : 'rgba(255, 255, 255, 0.72)',
      },
    },
    shape: {
      borderRadius: 16,
    },
    typography: {
      fontFamily: "'Space Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    },
  });
}
