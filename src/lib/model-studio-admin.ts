import { createEditorPanels } from "emdash-studio/admin";
import { readLakefrontPage } from "./model-studio-pages";

export { pages } from "emdash-studio/admin";
export const contentEditorPanels = createEditorPanels({ page: { readContent: readLakefrontPage } });
