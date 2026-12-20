"use client";

import { useEffect, useState } from "react";

const ALLOWED_TAGS = new Set([
  "A",
  "BLOCKQUOTE",
  "BR",
  "EM",
  "H2",
  "H3",
  "HR",
  "LI",
  "OL",
  "P",
  "S",
  "STRONG",
  "UL",
]);

function safeHref(value: string): string | null {
  try {
    const url = new URL(value, window.location.origin);
    if (!["http:", "https:", "mailto:"].includes(url.protocol)) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function sanitizeArticleHtml(source: string): string {
  const parsed = new DOMParser().parseFromString(source, "text/html");
  const clean = document.createElement("div");

  function copyChildren(sourceNode: ParentNode, targetNode: ParentNode) {
    sourceNode.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        targetNode.appendChild(document.createTextNode(child.textContent ?? ""));
        return;
      }
      if (!(child instanceof Element)) {
        return;
      }
      if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "MATH"].includes(child.tagName)) {
        return;
      }
      if (!ALLOWED_TAGS.has(child.tagName)) {
        copyChildren(child, targetNode);
        return;
      }

      const element = document.createElement(child.tagName.toLowerCase());
      if (child.tagName === "A") {
        const href = child.getAttribute("href");
        const safe = href ? safeHref(href) : null;
        if (safe) {
          element.setAttribute("href", safe);
          element.setAttribute("rel", "noopener noreferrer");
        }
      }
      copyChildren(child, element);
      targetNode.appendChild(element);
    });
  }

  copyChildren(parsed.body, clean);
  return clean.innerHTML;
}

export function RichArticleBody({ content }: { content: string }) {
  const [safeHtml, setSafeHtml] = useState<string | null>(null);

  useEffect(() => {
    setSafeHtml(sanitizeArticleHtml(content));
  }, [content]);

  if (safeHtml === null) {
    return <p className="whitespace-pre-line">{content}</p>;
  }

  return (
    <div
      className="news-article-body space-y-4 [&_a]:text-[var(--portal-accent)] [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-slate-300 [&_blockquote]:pl-4 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:text-xl [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:whitespace-pre-line [&_ul]:list-disc [&_ul]:pl-6"
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
