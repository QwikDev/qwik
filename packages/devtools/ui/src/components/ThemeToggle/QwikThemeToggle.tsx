import { component$, event$, isServer } from '@qwik.dev/core';
import { themeStorageKey } from '../router-head/theme-script';
import { IconMoonOutline, IconSparkles, IconSunOutline } from '../Icons/Icons';
import './themeToggle.css';

type ThemeName = 'dark' | 'light' | 'auto';

let activeTheme: ThemeName = 'auto';
let themeWriteFailed = false;

export const getTheme = (): ThemeName => (isServer ? 'auto' : getBrowserTheme());

export const getBrowserTheme = (): ThemeName => {
  if (themeWriteFailed) {
    return activeTheme;
  }
  try {
    const storedTheme = localStorage.getItem(themeStorageKey) as ThemeName | null;
    return storedTheme || 'auto';
  } catch {
    return activeTheme;
  }
};

export const setTheme = (theme: ThemeName) => {
  if (theme === 'auto') {
    document.firstElementChild?.removeAttribute('data-theme');
  } else {
    document.firstElementChild?.setAttribute('data-theme', theme!);
  }

  activeTheme = theme;
  try {
    localStorage.setItem(themeStorageKey, theme);
    themeWriteFailed = false;
  } catch (error) {
    themeWriteFailed = true;
    console.warn('[Qwik DevTools] Failed to persist theme preference:', error);
  }
};

export const QwikThemeToggle = component$(() => {
  const onClick$ = event$(() => {
    let currentTheme = getTheme();
    if (currentTheme === 'dark') {
      currentTheme = 'light';
    } else if (currentTheme === 'light') {
      currentTheme = 'auto';
    } else if (currentTheme === 'auto') {
      currentTheme = 'dark';
    }
    setTheme(currentTheme);
  });

  return (
    <>
      <button
        onClick$={onClick$}
        class="bg-background text-foreground group relative flex h-8 w-8 items-center justify-center rounded-md hover:opacity-60"
      >
        <div class="absolute inset-0 grid place-items-center transition-transform duration-200 ease-out group-hover:scale-110 group-active:scale-75">
          <IconSunOutline class="themeIcon light col-start-1 row-start-1" />
          <IconMoonOutline class="themeIcon dark col-start-1 row-start-1" />
          <IconSparkles class="themeIcon auto col-start-1 row-start-1" />
        </div>
      </button>
    </>
  );
});
