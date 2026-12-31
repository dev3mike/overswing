/** The page is fixed, so an element that is missing is a mistake in index.html. */
export const $ = <T extends Element = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
