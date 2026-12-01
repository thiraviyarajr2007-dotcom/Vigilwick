import type { Markup } from './html';

export interface Screen {
  body: Markup;
  title: string;
  /** Called after the body is in the document. Return a teardown. */
  mount?: (root: HTMLElement) => (() => void) | void;
}
