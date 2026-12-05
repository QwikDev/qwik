import { component$ } from '@qwik.dev/core';

type Settings = { theme: string };

export const Header = component$((props: { settings: Settings }) => {
  if (props.settings.theme === 'dark') {
    return <b>dark header</b>;
  }
  return <i>light header</i>;
});

export const Sidebar = component$((props: { settings: Settings }) => {
  if (props.settings.theme === 'dark') {
    return <b>dark sidebar</b>;
  }
  return <i>light sidebar</i>;
});

export const Footer = component$((props: { settings: Settings }) => {
  if (props.settings.theme === 'dark') {
    return <b>dark footer</b>;
  }
  return <i>light footer</i>;
});
