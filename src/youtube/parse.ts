/** Reading YouTube's search results page. Pure functions, no React, so they are easy to test. */

export type YtResult = { id: string; title: string; channel?: string };

/** Reads a JSON string body ("Café \"live\"") into plain text. */
function jsonText(s: string): string {
  try { return JSON.parse(`"${s}"`); } catch { return s; }
}

/** The videos on a YouTube search results page, in order (no Shorts, no ads, no duplicates). */
export function parseResults(html: string): YtResult[] {
  const out: YtResult[] = [];
  const seen = new Set<string>();
  const re = /"(?:videoRenderer|videoWithContextRenderer|compactVideoRenderer)":\{"videoId":"([A-Za-z0-9_-]{11})"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < 20) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const chunk = html.slice(m.index, m.index + 6000);
    const title = /"(?:title|headline)":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/.exec(chunk)
      ?? /"(?:title|headline)":\{"simpleText":"((?:[^"\\]|\\.)*)"/.exec(chunk);
    const channel = /"(?:ownerText|longBylineText|shortBylineText)":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/.exec(chunk);
    out.push({ id, title: title ? jsonText(title[1]) : '', channel: channel ? jsonText(channel[1]) : undefined });
  }
  return out;
}
