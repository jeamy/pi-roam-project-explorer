// Opening a place of another Pi in the tab that Pi already has: the overview's page asks the tab to go there, and the
// explorer's code in that tab does, as at a press on a link of its own, so nothing loads again. A tab that doesn't answer
// (no explorer there, signed out, still loading) is sent to the address instead.

const OPEN = "jeamy.project-explorer.open";
const OPENED = "jeamy.project-explorer.opened";
/** How long a tab has to answer: one in the background may be slow to wake. */
const ANSWER_MS = 1_000;

/** Shows place `id` of the Pi at `base` (`<origin>/w/<its top place>`) in that Pi's tab `tab`. Call it from a press. */
export function openInTab(base: string, id: string, tab: string, page: Window = window): void {
	const url = `${base}/${id}`;
	const { origin } = new URL(base);
	// Finds the tab of that name without loading anything, else makes an empty one.
	const target = page.open("", tab);
	if (target === null) return;
	target.focus();
	if (isEmpty(target)) {
		target.location.href = url;
		return;
	}
	const done = () => {
		page.clearTimeout(timer);
		page.removeEventListener("message", onAnswer);
	};
	const onAnswer = (event: MessageEvent) => {
		if (event.source === target && event.origin === origin && event.data?.type === OPENED && event.data.id === id)
			done();
	};
	const timer = page.setTimeout(() => {
		done();
		target.location.href = url;
	}, ANSWER_MS);
	page.addEventListener("message", onAnswer);
	target.postMessage({ type: OPEN, id }, origin);
}

/** Whether `target` is a new empty tab: another site's page, which one in use shows, can't be read. */
function isEmpty(target: Window): boolean {
	try {
		return target.location.href === "about:blank";
	} catch {
		return false;
	}
}

/** Calls `open` with the place a page of one of `origins()` asks this tab to show, until the returned function is called. */
export function answerTabs(
	origins: () => readonly string[],
	open: (id: string) => void,
	page: Window = window,
): () => void {
	const onMessage = (event: MessageEvent) => {
		const { data, origin, source } = event;
		if (!origins().includes(origin) || data?.type !== OPEN || typeof data.id !== "string") return;
		open(data.id);
		source?.postMessage({ type: OPENED, id: data.id }, { targetOrigin: origin });
	};
	page.addEventListener("message", onMessage);
	return () => page.removeEventListener("message", onMessage);
}
