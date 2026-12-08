export function downloadBlob(blob: Blob, filename?: string): void {
  const name = filename || `screenrec-${Date.now()}.webm`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
