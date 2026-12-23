import { component$, useComputed$ } from '@qwik.dev/core';

type Settings = { theme: string };

export const Header = component$((props: { settings: Settings }) => {
  const title = useComputed$(() => `Header (${props.settings.theme})`);
  return props.settings.theme === 'dark' ? <header>{title.value}</header> : <h3>{title.value}</h3>;
});

export const Sidebar = component$((props: { settings: Settings }) => {
  const title = useComputed$(() => `Sidebar (${props.settings.theme})`);
  return props.settings.theme === 'dark' ? <aside>{title.value}</aside> : <h3>{title.value}</h3>;
});

export const Footer = component$((props: { settings: Settings }) => {
  const title = useComputed$(() => `Footer (${props.settings.theme})`);
  return props.settings.theme === 'dark' ? <footer>{title.value}</footer> : <h3>{title.value}</h3>;
});
