---
'@qwik.dev/router': patch
---

fix(router): a declared rewrite that middleware sends to another page (such as a 404) now loads that page under the URL on client navigation, instead of failing its loader. Only for declared rewrites, once per URL within 10 seconds.
