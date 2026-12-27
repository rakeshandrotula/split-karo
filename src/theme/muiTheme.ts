import { createTheme } from '@mui/material/styles';

export function buildMuiTheme(mode: 'light' | 'dark') {
  const isDark = mode === 'dark';

  return createTheme({
    palette: {
      mode,
      primary: {
        main: isDark ? '#2dd4bf' : '#0d9488',
        contrastText: isDark ? '#042f2e' : '#ffffff',
      },
      secondary: {
        main: isDark ? '#38bdf8' : '#0284c7',
      },
      background: {
        default: isDark ? '#070b14' : '#f4f7f9',
        paper: isDark ? 'rgba(17, 25, 40, 0.72)' : 'rgba(255, 255, 255, 0.78)',
      },
    },
    shape: {
      borderRadius: 16,
    },
    typography: {
      fontFamily:
        'Inter, -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif',
      button: {
        textTransform: 'none',
        fontWeight: 600,
      },
    },
    components: {
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
            backdropFilter: 'blur(18px) saturate(180%)',
            WebkitBackdropFilter: 'blur(18px) saturate(180%)',
            border: isDark
              ? '1px solid rgba(255, 255, 255, 0.12)'
              : '1px solid rgba(255, 255, 255, 0.65)',
            boxShadow: isDark
              ? '0 8px 32px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.08)'
              : '0 8px 30px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
            transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease',
          },
        },
      },
      MuiButton: {
        styleOverrides: {
          root: {
            borderRadius: 999,
            transition: 'all 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            '&:active': {
              transform: 'scale(0.97)',
            },
          },
        },
      },
    },
  });
}
