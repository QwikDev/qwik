import { routeLoader$ } from '@qwik.dev/router';
import { releaseGated } from '../../../../../../../utils/release-gate';

export const useSlow = routeLoader$(
  ({ query }) => releaseGated('streamed-loader', query.get('release'), () => 'streamed value'),
  { blockSSR: false }
);
