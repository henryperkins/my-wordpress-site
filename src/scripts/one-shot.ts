// A rapid resize or accessibility toggle can cancel a CSS animation before
// the browser delivers a media-query change. Retire the trigger on the
// animation's own timeline, even if those change events are coalesced.
export function retireAfterAnimation(section: Element, selector: string, attribute: string) {
	const clear = () => section.removeAttribute(attribute);
	const animation = section.querySelector(selector)?.getAnimations()[0];
	if (animation) void animation.finished.then(clear, clear);
	else clear(); // The animation already ended before the script loaded.
}
