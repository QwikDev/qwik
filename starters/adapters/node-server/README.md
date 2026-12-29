## Node Server

This app has a minimal server, using the built-in `http.createServer` API.
This should be faster and less overhead than Express or other frameworks.

Its only dependency is [`compression`](https://github.com/expressjs/compression), which sends responses with gzip or Brotli.

After running a full build, you can preview the build using the command:

```
npm run serve
```

Then visit [http://localhost:3004/](http://localhost:3004/)
