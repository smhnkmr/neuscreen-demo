/**
 * Convert VTT content to plain text (no timestamps).
 */
export function vttToText(vtt: string): string {
  return vtt
    .split('\n')
    .filter(line => !line.startsWith('WEBVTT') && !line.match(/^\d{2}:\d{2}/) && !line.match(/^\s*$/) && !line.match(/^\d+$/))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Convert VTT content to timestamped "[HH:MM:SS] text" format.
 */
export function vttToTimestamped(vtt: string): string {
  const cues: string[] = [];
  const lines = vtt.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const timeMatch = lines[i].match(/(\d{2}:\d{2}:\d{2})\.\d+ --> /);
    if (timeMatch && lines[i + 1]) {
      const text = lines[i + 1].trim();
      if (text) {
        cues.push(`[${timeMatch[1]}] ${text}`);
      }
    }
  }
  return cues.join('\n');
}
