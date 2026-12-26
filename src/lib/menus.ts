import { getMenuWithCacheHint, sanitizeHref } from "emdash";
import { enquiryAction } from "./enquiry-content";
import { journey } from "./enquiry-journey";
import { isEditorialView } from "./published-content";
import type { Menu, MenuItem } from "./types";

// Every menu the layout renders, including search_popular for the search modal. The footer lists the primary menu's
// top-level links beside footer_legal and footer_contact. Editors manage them under Menus in the admin.
export const MENUS = ["primary", "header_cta", "footer_contact", "footer_legal", "search_popular"] as const;
export type MenuName = (typeof MENUS)[number];

export async function loadMenus() {
	const results = await Promise.all(MENUS.map((name) => getMenuWithCacheHint(name)));
	const menus = {} as Record<MenuName, Menu | null>;
	MENUS.forEach((name, i) => {
		menus[name] = results[i]?.data ?? null;
	});
	return { menus, hints: results.map((result) => result.cacheHint) };
}

export const itemsOf = (menu?: Menu | null): MenuItem[] => menu?.items ?? [];

/** The header's button, which the 404 page repeats. Visitors read the released label; an editor sees the saved one. */
export const headerAction = (menu?: Menu | null): MenuItem | undefined => {
	const item = itemsOf(menu)[0];
	return item && journey("problems") && !isEditorialView() ? enquiryAction(item) : item;
};

/** The first address in the footer's contact menu, as a mailto: link. */
export const menuEmail = (menu?: Menu | null) =>
	itemsOf(menu).map((item) => sanitizeHref(item.url)).find((url) => url.toLowerCase().startsWith("mailto:"));

export const linkAttrs = (item: { url: string; target?: string | null }) => ({
	href: sanitizeHref(item.url),
	target: item.target || undefined,
	rel: item.target === "_blank" ? "noopener noreferrer" : undefined,
});

// Section shortcuts belong in the page body. Omit them from both copies of
// the primary menu, including on older sites still using section destinations.
export const pageItems = (items: MenuItem[]): MenuItem[] =>
	items.filter(item => !item.url.includes("#")).map(item =>
		item.children?.length ? { ...item, children: pageItems(item.children as MenuItem[]) } : item);

/** Match the current page even on a deep link, referral or form retry. */
export const isCurrent = (url: string, current: URL): boolean => {
	try {
		const target = new URL(url, current);
		const trim = (path: string) => path.replace(/\/+$/, "") || "/";
		return target.origin === current.origin && trim(target.pathname) === trim(current.pathname);
	} catch {
		return false;
	}
};

// A placeholder anchor identifies the current page without reloading it,
// discarding form fields, or turning a menu choice into a scroll action.
export const pageAttrs = (item: MenuItem, current: URL) =>
	isCurrent(item.url, current) ? { "aria-current": "page" as const } : linkAttrs(item);
