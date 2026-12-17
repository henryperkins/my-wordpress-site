export interface EditorPanelOptions {
  collection?: string;
  titleField?: string;
  excerptField?: string | null;
  bodyField?: string;
}

export interface StudioEditorPanel {
  id: string;
  title: string;
  collections: string[];
  minRole: number;
  isVisible(context: { editorDraft?: unknown }): boolean;
  component(props: { editorDraft: unknown; entry: { id: string }; locale: string }): unknown;
}

export function createEditorPanels(options?: EditorPanelOptions): StudioEditorPanel[];
export const contentEditorPanels: StudioEditorPanel[];
export const pages: Record<string, () => unknown>;
