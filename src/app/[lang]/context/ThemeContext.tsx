'use client'

import React, {
  createContext,
  useContext,
  useSyncExternalStore,
  ReactNode,
} from 'react'
import { ThemeProvider as MuiThemeProvider } from '@mui/material/styles'
import { lightTheme, darkTheme } from '@/app/theme/theme'

// theme enum
export enum ThemeMode {
  light = 'light',
  dark = 'dark',
  system = 'system',
}

export type ThemeModeType = 'light' | 'dark' | 'system'

interface ThemeContextType {
  setTheme: (theme: ThemeModeType) => void
  currentTheme: ThemeModeType
  resolvedTheme: 'light' | 'dark'
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

export const useThemeContext = () => {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useThemeContext must be used within a ThemeProvider')
  }
  return context
}

interface ThemeProviderProps {
  children: ReactNode
}

const THEME_STORAGE_KEY = 'theme-mode'
const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)'

// The saved theme preference, read from localStorage. The server (and hydration)
// sees 'system': the saved value applies right after, without a hydration mismatch.
const savedThemeListeners = new Set<() => void>()
const subscribeSavedTheme = (onChange: () => void) => {
  savedThemeListeners.add(onChange)
  return () => {
    savedThemeListeners.delete(onChange)
  }
}
const readSavedTheme = (): ThemeModeType => {
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY)
  return savedTheme && savedTheme in ThemeMode
    ? (savedTheme as ThemeModeType)
    : 'system'
}

// The system color scheme, following its changes
const subscribeSystemTheme = (onChange: () => void) => {
  const mediaQuery = window.matchMedia(DARK_SCHEME_QUERY)
  mediaQuery.addEventListener('change', onChange)
  return () => mediaQuery.removeEventListener('change', onChange)
}
const readSystemTheme = (): 'light' | 'dark' =>
  window.matchMedia(DARK_SCHEME_QUERY).matches ? 'dark' : 'light'

export const ThemeProvider = ({ children }: ThemeProviderProps) => {
  const currentTheme = useSyncExternalStore(
    subscribeSavedTheme,
    readSavedTheme,
    () => 'system' as const,
  )
  const systemTheme = useSyncExternalStore(
    subscribeSystemTheme,
    readSystemTheme,
    () => 'light' as const,
  )
  const resolvedTheme = currentTheme === 'system' ? systemTheme : currentTheme

  // Persist only on explicit user choice, so a remount cannot overwrite it
  const setTheme = (theme: ThemeModeType) => {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
    savedThemeListeners.forEach((onChange) => onChange())
  }

  const theme = resolvedTheme === ThemeMode.light ? lightTheme : darkTheme

  return (
    <ThemeContext.Provider
      value={{
        setTheme,
        currentTheme,
        resolvedTheme,
      }}
    >
      <MuiThemeProvider theme={theme}>{children}</MuiThemeProvider>
    </ThemeContext.Provider>
  )
}
