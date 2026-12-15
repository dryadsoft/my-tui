import {describe, expect, it} from 'vitest';
import {filterProjects, matchParts} from '../src/search.js';

describe('matchParts', () => {
  it('prefers the first contiguous name match over an earlier subsequence', () => {
    expect(matchParts('A Big Client · ABC · Abc', '  abc  ')).toEqual([
      {text: 'A Big Client · ', matched: false},
      {text: 'ABC', matched: true},
      {text: ' · Abc', matched: false},
    ]);
  });

  it('highlights sequential matches in the original case', () => {
    expect(matchParts('A Big Client', 'abc')).toEqual([
      {text: 'A', matched: true},
      {text: ' ', matched: false},
      {text: 'B', matched: true},
      {text: 'ig ', matched: false},
      {text: 'C', matched: true},
      {text: 'lient', matched: false},
    ]);
  });

  it('leaves names plain for blank, path-only, or incomplete matches', () => {
    const project = {name: 'Landing', path: '/work/staging'};
    expect(filterProjects([project], 'staging')).toEqual([project]);
    for (const query of ['   ', 'staging', 'lax']) {
      expect(matchParts(project.name, query)).toEqual([{text: project.name, matched: false}]);
    }
  });

  it('keeps emoji and combining characters with their original graphemes', () => {
    expect(matchParts('한👩🏽‍💻 글판', '💻판')).toEqual([
      {text: '한', matched: false},
      {text: '👩🏽‍💻', matched: true},
      {text: ' 글', matched: false},
      {text: '판', matched: true},
    ]);
    expect(matchParts('A\u0301B', 'a')).toEqual([
      {text: 'A\u0301', matched: true},
      {text: 'B', matched: false},
    ]);
  });

  it('keeps original offsets after a letter expands when lowercased', () => {
    expect(matchParts('İStudio', 'studio')).toEqual([
      {text: 'İ', matched: false},
      {text: 'Studio', matched: true},
    ]);
  });
});
