// One line of text for WhatsApp: what the work is, when, where and how many people.
// The link opens the app, so the person who gets it can see the same post.
export function whatsappShare(lines: (string | null | undefined)[]) {
  const text = lines.filter(Boolean).join("\n");
  return "https://wa.me/?text=" + encodeURIComponent(text);
}

export function shareText(parts: (string | null | undefined)[]) {
  return parts.filter(Boolean).join(" · ");
}
