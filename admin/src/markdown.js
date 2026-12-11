function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inline(value) {
  const slots = [];
  const parked = String(value).replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)/g, (_, alt, src) => {
    const i = slots.length;
    slots.push(
      `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="max-width:100%;height:auto;display:block;margin:12px 0;border-radius:8px;" />`,
    );
    return `\u0000IMG${i}\u0000`;
  });
  let html = escapeHtml(parked)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
  slots.forEach((tag, i) => {
    html = html.replace(`\u0000IMG${i}\u0000`, tag);
  });
  return html;
}

export function renderMarkdown(source) {
  const lines = String(source || '').replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }
    if (line.startsWith('> ')) {
      const bits = [];
      while (index < lines.length && lines[index].startsWith('> ')) {
        bits.push(inline(lines[index].slice(2)));
        index += 1;
      }
      html.push(`<blockquote><p>${bits.join('<br>')}</p></blockquote>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const bits = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index])) {
        bits.push(`<li>${inline(lines[index].replace(/^[-*]\s+/, ''))}</li>`);
        index += 1;
      }
      html.push(`<ul>${bits.join('')}</ul>`);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const bits = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index])) {
        bits.push(`<li>${inline(lines[index].replace(/^\d+\.\s+/, ''))}</li>`);
        index += 1;
      }
      html.push(`<ol>${bits.join('')}</ol>`);
      continue;
    }
    const bits = [];
    while (index < lines.length && lines[index].trim() && !/^(#{1,3}\s|>\s|[-*]\s|\d+\.\s)/.test(lines[index])) {
      bits.push(inline(lines[index]));
      index += 1;
    }
    html.push(`<p>${bits.join('<br>')}</p>`);
  }
  return html.join('');
}
