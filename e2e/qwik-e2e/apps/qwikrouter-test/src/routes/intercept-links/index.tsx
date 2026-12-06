import { component$ } from '@qwik.dev/core';
import { Link } from '@qwik.dev/router';

export default component$(() => {
  return (
    <div>
      <h1 id="intercept-links-page">Plain links</h1>
      <a id="plain" href="/qwikrouter-test/intercept-links/target/">
        Plain link
      </a>
      <Link id="router-link" href="/qwikrouter-test/intercept-links/target/">
        Router link
      </Link>
      <a id="new-tab" href="/qwikrouter-test/intercept-links/target/" target="_blank">
        New tab
      </a>
      <a id="external" href="/qwikrouter-test/intercept-links/target/" rel="external">
        External
      </a>
      <a id="download" href="/qwikrouter-test/intercept-links/target/" download>
        Download
      </a>
      <a id="file" href="/qwikrouter-test/api/builder.io/oss.json">
        File
      </a>
    </div>
  );
});
