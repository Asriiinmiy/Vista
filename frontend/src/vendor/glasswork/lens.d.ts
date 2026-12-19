export function liquidGlass(
  el: HTMLElement,
  options: { enabled: boolean },
): { update(options: { enabled: boolean }): void; destroy(): void }
