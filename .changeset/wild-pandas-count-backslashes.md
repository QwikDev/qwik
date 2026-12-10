---
'@builder.io/qwik': patch
---

fix: count the backslashes when unescaping the qwik/json payload, so state holding the literal text `\x3Cscript` no longer produces invalid JSON that kills JSON.parse and every event handler on the page
