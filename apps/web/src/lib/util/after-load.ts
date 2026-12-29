/** Runs `task` once the page has loaded and the browser is idle, so what it
 *  downloads doesn't compete with the first paint. Returns a cancel function. */
export function afterLoad(task: () => void): () => void {
  let cancelIdle: (() => void) | undefined
  const schedule = () => {
    // Older Safari has no requestIdleCallback.
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(task)
      cancelIdle = () => window.cancelIdleCallback(id)
    } else {
      const id = setTimeout(task, 200)
      cancelIdle = () => clearTimeout(id)
    }
  }
  if (document.readyState === "complete") schedule()
  else window.addEventListener("load", schedule, { once: true })
  return () => {
    window.removeEventListener("load", schedule)
    cancelIdle?.()
  }
}
