export const showDone = (_: Event, button: Element) => {
  const result = button.parentElement!.querySelector('[data-testid=result]')!;
  result.textContent = '1';
  result.setAttribute('data-done', '');
};
