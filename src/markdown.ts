/**
 * T-117 (D-589): just enough Markdown for an incident note: paragraphs,
 * headings, lists, **bold**, *italic*, `code` and [links](https://...).
 * Everything is escaped first, so a note can never put HTML or script on the
 * page; links go only to http(s) and mailto addresses.
 */

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function inline(raw: string): string {
  const codes: string[] = [];
  let s = escapeHtml(raw).replace(/`([^`]+)`/g, (_, c: string) => {
    codes.push(`<code>${c}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, label: string, href: string) => {
    // href is already escaped; undo &amp; only to test the scheme.
    const plain = href.replace(/&amp;/g, "&");
    return /^(https?:\/\/|mailto:)/i.test(plain) ? `<a href="${href}" rel="noopener noreferrer">${label}</a>` : whole;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => codes[Number(i)]);
}

export function renderMarkdown(md: string): string {
  const out: string[] = [];
  let para: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;
  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (const line of md.replace(/\r\n?/g, "\n").split("\n")) {
    const t = line.trim();
    const heading = /^(#{1,6})\s+(.*)$/.exec(t);
    const bullet = /^[-*+]\s+(.*)$/.exec(t);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(t);
    if (!t) {
      flushPara();
      flushList();
    } else if (heading) {
      flushPara();
      flushList();
      // Incident notes sit under the page's h3, so their headings start at h4.
      const level = Math.min(6, heading[1].length + 3);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (bullet || numbered) {
      flushPara();
      const tag = bullet ? "ul" : "ol";
      if (list && list.tag !== tag) flushList();
      list ??= { tag, items: [] };
      list.items.push((bullet ?? numbered)![1]);
    } else if (list && /^\s{2,}/.test(line)) {
      list.items[list.items.length - 1] += ` ${t}`;
    } else {
      flushList();
      para.push(t);
    }
  }
  flushPara();
  flushList();
  return out.join("\n");
}
