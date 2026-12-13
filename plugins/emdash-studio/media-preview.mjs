// Two local illustrations for the fictional demo. No metadata enters the SVG.
export function previewImage(filename) {
	if (!["shore.jpg", "lake-walk.webp"].includes(filename)) return null;
	const walk = filename === "lake-walk.webp";
	const scene =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
		(walk ? "0 0 640 480" : "0 110 640 274") +
		'">' +
		'<defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="#689ab2"/><stop offset=".6" stop-color="#faddb7"/></linearGradient></defs>' +
		'<path fill="url(#s)" d="M0 0h640v480H0z"/><circle cx="435" cy="179" r="44" fill="#fff4d6"/>' +
		'<path fill="#769196" d="M0 145l118 68 88-47 170 73 95-25 169-82v240H0z"/>' +
		'<path fill="#34636b" d="M0 182l97 35 48-6 145 43 175-13 175-61v140H0z"/>' +
		'<path fill="#6aabae" d="M0 260h640v220H0z"/><path fill="#ffe3b8" d="M407 265h65l-21 6 41 6-96 1 37-7zM405 286h67l-60 5zM395 301h92l-78 5z"/>' +
		'<path fill="#194653" d="M0 203l67 42 32-4 65 28 55 5-120 15L0 360z"/>' +
		(walk
			? '<path fill="#457360" d="M0 299Q330 319 455 480H0z"/><path fill="#e2be86" d="M0 301Q300 339 381 480H171Q241 385 0 305z"/><path fill="#153e3b" d="M12 298L50 174l33 124H61v18H42v-18zM72 314l33-82 27 82h-18v13H98v-13z"/>'
			: "") +
		"</svg>";
	return "data:image/svg+xml," + encodeURIComponent(scene);
}
