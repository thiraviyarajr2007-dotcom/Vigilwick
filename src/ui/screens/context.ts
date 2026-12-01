import type { Opened } from '../session';

export interface Ctx {
  opened: Opened;
  /** Fragments received so far on the testimony screen. */
  fragments: number;
  rerender: () => void;
}
