import { snapshotLoader } from './snapshot';

export interface DocumentationSnapshot {
  version: string;
  documents: {
    id: string;
    title: string;
    description: string;
    url: string;
    content: string;
  }[];
}

export const loadDocs = snapshotLoader<DocumentationSnapshot>('docs.json');

/** The longest page or section ID get_doc accepts. */
export const maxDocIdLength = 200;

interface SearchResult {
  id: string;
  title: string;
  description: string;
  url: string;
  snippet: string;
}

export function searchDocs(
  snapshot: DocumentationSnapshot,
  query: string,
  limit = 5
): { version: string; results: SearchResult[] } {
  const terms = query.toLowerCase().match(/[\p{L}\p{N}_$]+/gu) ?? [];
  const firstTerm = terms[0];
  if (!firstTerm) {
    return { version: snapshot.version, results: [] };
  }
  const matches = snapshot.documents.flatMap((document) => {
    const title = document.title.toLowerCase();
    const description = document.description.toLowerCase();
    const sections = readSections(document.content);
    const searchable = blankHeadingIds(document.content, sections);
    const content = searchable.toLowerCase();
    const text = `${title}\n${description}\n${content}`;
    if (!terms.every((term) => text.includes(term))) {
      return [];
    }
    const score = terms.reduce(
      (score, term) =>
        score + (title.includes(term) ? 10 : 0) + (description.includes(term) ? 3 : 0),
      0
    );
    const headingHits = sections
      .filter((section) => section.level === 2)
      .reduce((sum, section) => sum + countHeadingTerms(section, terms), 0);
    return [
      {
        document,
        searchable,
        sections,
        score,
        relevance: countTerms(content, terms) + headingHits * 10,
      },
    ];
  });
  matches.sort(
    (left, right) =>
      right.score - left.score ||
      right.relevance - left.relevance ||
      (left.document.id < right.document.id ? -1 : 1)
  );
  return {
    version: snapshot.version,
    results: matches.slice(0, limit).map(({ document, searchable, sections }) => {
      // The page's leading # heading is the intro; later # headings are sections.
      const leading = sections[0]?.level === 1 ? sections[0] : undefined;
      const subsections = leading ? sections.slice(1) : sections;
      const intro: Section = {
        anchor: '',
        heading: leading?.heading ?? '',
        level: 1,
        start: 0,
        end: subsections[0]?.start ?? document.content.length,
      };
      // A section whose heading names the query beats one that only mentions it.
      const best = [intro, ...subsections]
        .map((section) => ({
          section,
          headingHits: countHeadingTerms(section, terms),
          bodyHits: countTerms(searchable.slice(section.start, section.end).toLowerCase(), terms),
          // get_doc caps ID length; a test keeps the bundled docs' anchors unique.
          reachable:
            section === intro || `${document.id}#${section.anchor}`.length <= maxDocIdLength,
        }))
        .filter(({ headingHits, bodyHits }) => headingHits + bodyHits > 0)
        .sort(
          (left, right) =>
            right.headingHits - left.headingHits ||
            right.bodyHits - left.bodyHits ||
            Number(right.reachable) - Number(left.reachable) ||
            left.section.end - left.section.start - (right.section.end - right.section.start)
        )[0];
      const { section, reachable } = best ?? { section: intro, reachable: true };
      const { start, end } = section;
      const anchor = reachable ? section.anchor : '';
      const text = searchable.slice(start, end).toLowerCase();
      const first = Math.min(...terms.map((term) => text.indexOf(term)).filter((at) => at >= 0));
      const from = start + (Number.isFinite(first) ? Math.max(0, first - 80) : 0);
      const { content: _content, ...metadata } = document;
      return {
        ...metadata,
        ...(anchor ? { id: `${document.id}#${anchor}`, url: `${document.url}#${anchor}` } : {}),
        snippet: document.content.slice(from, Math.min(end, from + 320)).trim(),
      };
    }),
  };
}

export function getDoc(
  snapshot: DocumentationSnapshot,
  id: string
): DocumentationSnapshot['documents'][number] & { version: string } {
  const hash = id.indexOf('#');
  const pageId = hash < 0 ? id : id.slice(0, hash);
  const document = snapshot.documents.find((document) => document.id === pageId);
  if (!document) {
    throw new Error(`Unknown documentation ID: ${id}. Use search_docs to find a page.`);
  }
  if (hash < 0) {
    return { version: snapshot.version, ...document };
  }
  const anchor = id.slice(hash + 1);
  const section = readSections(document.content).find((section) => section.anchor === anchor);
  if (!section) {
    throw new Error(
      `Unknown section: ${id}. Find section IDs with search_docs, or read ${pageId} with get_doc.`
    );
  }
  return {
    version: snapshot.version,
    ...document,
    id,
    url: `${document.url}#${anchor}`,
    content: document.content.slice(section.start, section.end).trimEnd(),
  };
}

interface Section {
  anchor: string;
  heading: string;
  level: number;
  start: number;
  end: number;
  /** The heading's `{#id}` through its line end, which search blanks. */
  id?: { start: number; end: number };
}

/** Splits Markdown into heading sections whose anchors match the IDs the docs site renders. */
export function readSections(content: string): Section[] {
  const headings: Omit<Section, 'end'>[] = [];
  const slugs = new Map<string, number>();
  let fence = '';
  let start = 0;
  for (const line of content.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    const heading = /^( {0,3}(#{1,6})[ \t]+)(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
    if (marker && !fence) {
      fence = marker[1];
    } else if (marker && marker[1].startsWith(fence) && !marker[2].trim()) {
      fence = '';
    } else if (heading && !fence) {
      const [, prefix, hashes, text] = heading;
      // The docs site keeps ids written in the source; Qwik Router's rehypeSlug slugs the rest.
      const [, label = text, explicitId] = /^(.*?)[ \t]*\{#([^\s}]+)\}$/.exec(text) ?? [];
      let anchor = explicitId ?? slug(label);
      const base = anchor;
      while (!explicitId && slugs.has(anchor)) {
        const count = (slugs.get(base) ?? 0) + 1;
        slugs.set(base, count);
        anchor = `${base}-${count}`;
      }
      if (!explicitId) {
        slugs.set(anchor, 0);
      }
      const id = { start: start + prefix.length + label.length, end: start + line.length };
      headings.push({
        anchor,
        heading: label.toLowerCase(),
        level: hashes.length,
        start,
        ...(explicitId ? { id } : {}),
      });
    }
    start += line.length + 1;
  }
  return headings.map((heading, index) => ({
    ...heading,
    end:
      headings.slice(index + 1).find((next) => next.level <= heading.level)?.start ??
      content.length,
  }));
}

/** Matches github-slugger, which the docs site uses, on the rendered heading text. */
function slug(markdown: string) {
  return markdown
    .replace(
      /`([^`]*)`|\[([^\]]*)\]\([^)]*\)|<\/?[a-z][^>]*>|\\(.)|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/giu,
      (_match, code?: string, label?: string, escaped?: string) => code ?? label ?? escaped ?? ''
    )
    .toLowerCase()
    .replace(/[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

/** Blanks the `{#id}`s of headings, keeping offsets, so ids add no hits. */
function blankHeadingIds(content: string, sections: Section[]) {
  let searchable = '';
  let from = 0;
  for (const { id } of sections) {
    if (id) {
      searchable += content.slice(from, id.start).padEnd(id.end - from);
      from = id.end;
    }
  }
  return searchable + content.slice(from);
}

function countTerms(text: string, terms: string[]) {
  let count = 0;
  for (const term of terms) {
    for (let at = text.indexOf(term); at >= 0; at = text.indexOf(term, at + term.length)) {
      count++;
    }
  }
  return count;
}

function countHeadingTerms(section: Section, terms: string[]) {
  return terms.filter((term) => section.heading.includes(term)).length;
}
