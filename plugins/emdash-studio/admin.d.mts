export interface EditorPanelOptions {
  collection?: string;
  titleField?: string;
  excerptField?: string | null;
  bodyField?: string;
  /** Opt in to page checks with a site-specific, local reader for the active layout. */
  page?: {
    collection?: string;
    titleField?: string;
    summaryField?: string | null;
    keywordsField?: string | null;
    readContent(fields: Record<string, unknown>): {
      body: string | unknown[];
      headingIssue?: string;
      notice?: string;
    };
  };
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
