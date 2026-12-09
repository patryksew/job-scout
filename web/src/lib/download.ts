export function triggerBlobDownload(blob: Blob, fileName: string) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}

export function parseCvFilenameFromHeaders(
  res: Response,
  fallback: string
): string {
  const headerName = res.headers.get("X-CV-Filename")?.trim();
  if (headerName) return headerName;

  const cd = res.headers.get("Content-Disposition") ?? "";
  const utfMatch = cd.match(/filename\*=UTF-8''([^;]+)/i);
  if (utfMatch?.[1]) {
    try {
      return decodeURIComponent(utfMatch[1].trim());
    } catch {
      // Ignore malformed encoding and try ASCII filename
    }
  }
  const asciiMatch = cd.match(/filename="([^"]+)"/i);
  if (asciiMatch?.[1]) {
    return asciiMatch[1].trim();
  }
  return fallback;
}
