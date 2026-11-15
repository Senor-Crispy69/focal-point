import React, { createContext, useContext, useEffect } from 'react';
import { ThemeId } from '../types/rsvp';

export interface ThemePalette {
  id: ThemeId;
  name: string;
  description: string;
  bgPrimary: string;
  bgSurface: string;
  bgElevated: string;
  textPrimary: string;
  textMuted: string;
  orpAccent: string;
  borderColor: string;
}

export const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  'oled-dark': {
    id: 'oled-dark',
    name: 'OLED Dark',
    description: 'True black background for zero light bleed and maximum contrast',
    bgPrimary: '#000000',
    bgSurface: '#0F0F0F',
    bgElevated: '#1C1C1E',
    textPrimary: '#FFFFFF',
    textMuted: '#A1A1AA',
    orpAccent: '#FF3B30',
    borderColor: '#27272A',
  },
  'soft-dark': {
    id: 'soft-dark',
    name: 'Soft Dark',
    description: 'Soothing charcoal background with bright crisp white text & amber focal anchor',
    bgPrimary: '#121212',
    bgSurface: '#1E1E1E',
    bgElevated: '#27272A',
    textPrimary: '#FFFFFF',
    textMuted: '#A1A1AA',
    orpAccent: '#FBBF24',
    borderColor: '#3F3F46',
  },
  'sepia': {
    id: 'sepia',
    name: 'Sepia Warm',
    description: 'Warm parchment palette with deep espresso ink & rubric crimson focal anchor',
    bgPrimary: '#F4ECD8',
    bgSurface: '#EAE0C8',
    bgElevated: '#DFD3B6',
    textPrimary: '#18110B',
    textMuted: '#544432',
    orpAccent: '#991B1B',
    borderColor: '#C8B693',
  },
  'high-contrast-light': {
    id: 'high-contrast-light',
    name: 'High-Contrast Light',
    description: 'Crisp daylight readability with pure black ink & ruby focal anchor',
    bgPrimary: '#FFFFFF',
    bgSurface: '#F3F4F6',
    bgElevated: '#E5E7EB',
    textPrimary: '#000000',
    textMuted: '#374151',
    orpAccent: '#991B1B',
    borderColor: '#D1D5DB',
  },
};

interface ThemeContextValue {
  activeTheme: ThemeId;
  palette: ThemePalette;
  orpAccentColor: string;
  setTheme: (theme: ThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  activeTheme: 'oled-dark',
  palette: THEME_PALETTES['oled-dark'],
  orpAccentColor: '#FF3B30',
  setTheme: () => {},
});

export interface ThemeProviderProps {
  activeTheme: ThemeId;
  orpAccentColor?: string;
  onThemeChange: (theme: ThemeId) => void;
  children: React.ReactNode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  activeTheme,
  orpAccentColor,
  onThemeChange,
  children,
}) => {
  const palette = THEME_PALETTES[activeTheme] ?? THEME_PALETTES['oled-dark'];
  const effectiveOrpColor = orpAccentColor || palette.orpAccent;

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', activeTheme);
    root.style.setProperty('--bg-primary', palette.bgPrimary);
    root.style.setProperty('--bg-surface', palette.bgSurface);
    root.style.setProperty('--bg-elevated', palette.bgElevated);
    root.style.setProperty('--text-primary', palette.textPrimary);
    root.style.setProperty('--text-muted', palette.textMuted);
    root.style.setProperty('--orp-accent', effectiveOrpColor);
    root.style.setProperty('--border-color', palette.borderColor);
  }, [activeTheme, palette, effectiveOrpColor]);

  return (
    <ThemeContext.Provider
      value={{
        activeTheme,
        palette,
        orpAccentColor: effectiveOrpColor,
        setTheme: onThemeChange,
      }}
    >
      <div
        className="fixed inset-0 w-screen h-[100dvh] overflow-hidden overscroll-none transition-colors duration-150"
        style={{
          backgroundColor: palette.bgPrimary,
          color: palette.textPrimary,
        }}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
export default ThemeProvider;
