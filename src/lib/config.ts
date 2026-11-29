// What a build of the app comes with, set when it's built (.env.local, or the build's own
// variables in Workers Builds).

/** The app's Google sign-in client. Without it the app has no Google Drive sync. */
export const GOOGLE_CLIENT_ID: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined;

/** Whether this build syncs with Google Drive. Without it, WebDAV and backup files only. */
export const DRIVE_AVAILABLE = Boolean(GOOGLE_CLIENT_ID);
