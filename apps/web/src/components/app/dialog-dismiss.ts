export function controlValue(control: { type: string; value: string; checked: boolean }): string {
  if (control.type === 'checkbox' || control.type === 'radio') return control.checked ? '1' : '0';
  return control.value;
}

export function formSnapshot(values: string[]): string {
  return values.join('\u0001');
}

/** Escape closes a pristine form. Unsaved edits ask before discarding. */
export function escapeAction(baseline: string, current: string): 'close' | 'confirm' {
  return baseline === current ? 'close' : 'confirm';
}

export type DismissLayer = {
  onEscape: () => void;
};

export function createDismissStack() {
  const layers: DismissLayer[] = [];
  return {
    mount(layer: DismissLayer): () => void {
      layers.push(layer);
      return () => {
        const index = layers.lastIndexOf(layer);
        if (index >= 0) layers.splice(index, 1);
      };
    },
    top(): DismissLayer | null {
      return layers.at(-1) ?? null;
    },
    depth(): number {
      return layers.length;
    },
  };
}

export const dialogDismissStack = createDismissStack();
