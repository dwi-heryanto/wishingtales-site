/**
 * Pure helpers shared by the printable booklet page and the EPUB builder.
 * No React or Node imports, so both the site and the build script can use them.
 */

const SCENE_BREAK = /^(?:\*\s*){3,}$|^-{3,}$|^(?:_\s*){3,}$/;

export function escapeXhtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function linkHref(href: string): string | null {
  if (href.startsWith("https://")) return href;
  if (href.startsWith("/")) return "https://wishingtales.tech" + href;
  return null;
}

function inlineXhtml(text: string): string {
  const nodes: string[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(escapeXhtml(text.slice(last, match.index)));
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push("<strong>" + escapeXhtml(token.slice(2, -2)) + "</strong>");
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      const label = link ? link[1] : token;
      const href = link ? linkHref(link[2]) : null;
      nodes.push(href ? '<a href="' + escapeXhtml(href) + '">' + escapeXhtml(label) + "</a>" : escapeXhtml(label));
    } else {
      nodes.push("<em>" + escapeXhtml(token.slice(1, -1)) + "</em>");
    }
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(escapeXhtml(text.slice(last)));
  return nodes.join("");
}

/** Convert the story markdown subset into well-formed XHTML blocks. */
export function markdownToXhtml(markdown: string): string {
  const blocks = markdown
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks
    .map((block) => {
      if (SCENE_BREAK.test(block.replace(/\s/g, ""))) return '<p class="scene-break">***</p>';
      if (block.startsWith("### ")) return "<h3>" + inlineXhtml(block.slice(4)) + "</h3>";
      if (block.startsWith("## ")) return "<h2>" + inlineXhtml(block.slice(3)) + "</h2>";
      if (block.startsWith("> ")) {
        const quoted = block
          .split("\n")
          .map((line) => line.replace(/^> ?/, ""))
          .join(" ");
        return "<blockquote><p>" + inlineXhtml(quoted) + "</p></blockquote>";
      }
      if (/^[-*] /m.test(block) && block.split("\n").every((line) => /^[-*] /.test(line))) {
        return (
          "<ul>" +
          block
            .split("\n")
            .map((line) => "<li>" + inlineXhtml(line.replace(/^[-*] /, "")) + "</li>")
            .join("") +
          "</ul>"
        );
      }
      return "<p>" + inlineXhtml(block.replace(/\n/g, " ")) + "</p>";
    })
    .join("\n");
}

export function bookletPath(slug: string): string {
  return "/booklets/" + slug + "/";
}

export function activityPath(slug: string): string {
  return "/activities/" + slug + "/";
}

export function bookletFileName(slug: string): string {
  return "/books/" + slug + ".epub";
}
