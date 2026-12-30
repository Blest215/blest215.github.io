import { Marked } from 'marked';

// Kramdown allowed emphasis before Korean particles (e.g. **term)**이다).
// Keep that archived formatting without rewriting code blocks or source files.
const parser = new Marked({ extensions: [{
  name: 'koreanStrong', level: 'inline',
  start: (source) => source.indexOf('**'),
  tokenizer(source) {
    const match = /^\*\*([^\n]+?)\*\*(?=[가-힣])/u.exec(source);
    if (match) return { type: 'koreanStrong', raw: match[0], tokens: this.lexer.inlineTokens(match[1]) };
  },
  renderer(token) { return `<strong>${this.parser.parseInline(token.tokens)}</strong>`; },
}, {
  name: 'resourceImage', level: 'inline',
  start: (source) => source.indexOf('!['),
  tokenizer(source) {
    const match = /^!\[([^\]\n]*)\]\((\/(?:assets|resources)\/[^)\n]+)\)/.exec(source);
    if (match) return {
      type: 'image', raw: match[0], text: match[1],
      tokens: this.lexer.inlineTokens(match[1]),
      href: match[2].replace(/^\/assets\//, '/resources/').replace(/ /g, '%20'),
    };
  },
}] });

export const markdown = (text) => parser.parse(text);
