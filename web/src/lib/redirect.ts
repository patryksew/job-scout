/**
 * Accepts only same-origin relative paths (blocks `//evil.com`, `/\evil.com`, etc.).
 */
export function safeRedirectPath(path: string | null | undefined): string {
  if (
    typeof path !== "string" ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(path)
  ) {
    return "/";
  }
  return path;
}
