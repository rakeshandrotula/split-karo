import { createTheme } from '@mui/material/styles';

export function buildMuiTheme(mode: 'light' | 'dark') {
  const isDark = mode === 'dark';

  return createTheme({
    palette: {
      mode,
      primary: {
        main: isDark ? '#60a5fa' : '#2563eb',
        contrastText: isDark ? '#0b1120' : '#ffffff',
      },
      secondary: {
        main: isDark ? '#38bdf8' : '#0284c7',
      },
      background: {
        default: isDark ? '#070b14' : '#f4f7fb',
        paper: isDark ? 'rgba(17, 25, 40, 0.72)' : 'rgba(255, 255, 255, 0.78)',
      },
    },
    shape: {
      borderRadius: 16,
    },
    typography: {
      fontFamily: "'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    },
  });
}
