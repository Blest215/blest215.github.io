export const otherLanguage = lang => lang === 'en' ? 'ko' : 'en';
const routePath = (lang, route) => [lang === 'en' ? 'en' : '', route].filter(Boolean).join('/');
export function href(lang, route = '') {
  const pathname = routePath(lang, route);
  return pathname ? `/${pathname}/` : '/';
}

export function dateLabel(date, lang) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
}

export function sitePaths(posts) {
  const translated = new Set(posts.en.map(post => post.slug));
  return ['ko', 'en'].flatMap(lang => {
    const other = otherLanguage(lang);
    const summaries = posts[lang].map(({ date, title, subtitle, category, url }) => ({ date, title, subtitle, category, url }));

    function page(kind, post = null) {
      const route = post ? `posts/${post.slug}` : kind;
      const alternate = !post || lang === 'en' || translated.has(post.slug) ? href(other, route) : null;
      return {
        params: { route: routePath(lang, route) || undefined },
        props: { kind, lang, route, alternate, post, posts: kind === 'posts' || kind === '' ? summaries : [] },
      };
    }

    return [
      page(''), page('about'), page('posts'), page('cv'),
      ...posts[lang].map(post => page('post', post)),
    ];
  });
}
