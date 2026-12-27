import * as React from "react";
import { StudioApp } from "./studio-app.jsx";

export function PlatformAdmin() {
	return <StudioApp />;
}
export const pages = { "/studio": PlatformAdmin };
