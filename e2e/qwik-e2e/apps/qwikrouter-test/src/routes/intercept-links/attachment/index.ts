import type { RequestHandler } from '@qwik.dev/router';

export const onGet: RequestHandler = async (ev) => {
  ev.headers.set('Content-Disposition', 'attachment; filename="report.txt"');
  ev.text(200, 'report');
};
