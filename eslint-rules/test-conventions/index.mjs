import { testTagsRule } from './tags.mjs';
import { titleKeywordsRule } from './title-keywords.mjs';
import { titleWordsRule } from './title-words.mjs';

export const testConventionsPlugin = {
  rules: {
    'title-keywords': titleKeywordsRule,
    'title-words': titleWordsRule,
    tags: testTagsRule,
  },
};
