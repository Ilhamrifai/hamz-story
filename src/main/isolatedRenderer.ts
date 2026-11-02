import type { WebContents } from 'electron'

// Generated animation code must never inherit application IPC or project events.
const isolated = new WeakSet<WebContents>()
export function isolateRenderer(contents: WebContents): void { isolated.add(contents) }
export function isIsolatedRenderer(contents: WebContents): boolean { return isolated.has(contents) }
