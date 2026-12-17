/**
 * Offers `text` to the user as a downloaded file (docs/spec.md D-79), through a temporary
 * `blob:` URL and a click on a detached link. The URL is released on the next turn of the event
 * loop, after the browser has started the download.
 */
export function saveTextFile(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 0);
}
