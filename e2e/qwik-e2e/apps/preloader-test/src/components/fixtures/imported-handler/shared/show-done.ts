export const title = 'Handler imported from a module the render also uses';

export const showDone = (_: Event, button: Element) => {
  const result = button.parentElement!.querySelector('[data-testid=result]')!;
  result.textContent = '1';
  result.setAttribute('data-done', '');
};
