<br>
<p align="center">
  <img alt="Qwik Logo" width="400" src="https://raw.githubusercontent.com/QwikDev/qwik/main/packages/docs/public/logos/qwik.svg" />
</p>
<br>
<p align="center">
   <a href="https://github.com/QwikDev/qwik/actions/workflows/ci.yml"><img src="https://github.com/QwikDev/qwik/actions/workflows/ci.yml/badge.svg?event=push" alt="Qwik CI"></a>
</p>
<br>
<br>

<h1 align="center">Instant-loading web apps, without effort</h1>

<b>
  This is the branch for Qwik v2, currently a release candidate. For v1, see the
  `v1` branch.
</b>

Qwik offers the fastest possible page load times - regardless of the complexity of your website. Qwik is so fast because it allows fully interactive sites to load with almost no JavaScript and [pick up from where the server left off](https://next.qwik.dev/docs/concepts/resumable/).

As users interact with the site, only the necessary parts of the site load on-demand. This [precision lazy-loading](https://next.qwik.dev/docs/concepts/progressive/) is what makes Qwik so quick.

## Getting Started

```sh
npm create qwik@rc
# or
pnpm create qwik@rc
# or
yarn create qwik@rc
# or
bun create qwik@rc
```

- Understand the difference between [resumable and replayable](https://next.qwik.dev/docs/concepts/resumable/) applications.
- Learn about Qwik's high level [mental model](https://next.qwik.dev/docs/concepts/think-qwik/).

## Nightlies

We use pkg.pr.new to make packages available for each PR and for the branches. To get the latest build, run this in your app, with the packages it uses. To try a PR, write its number instead of `main`:

```sh
pnpm add https://pkg.pr.new/QwikDev/qwik/@qwik.dev/core@main
pnpm add https://pkg.pr.new/QwikDev/qwik/@qwik.dev/router@main
pnpm add https://pkg.pr.new/QwikDev/qwik/@qwik.dev/react@main
pnpm add https://pkg.pr.new/QwikDev/qwik/@qwik.dev/devtools@main
```

## Resources

- [Docs](https://next.qwik.dev/)
- [Examples](https://next.qwik.dev/examples/introduction/hello-world/)
- [Tutorials](https://next.qwik.dev/tutorial/welcome/overview/)
- [Videos](https://next.qwik.dev/media/#videos)
- [Podcasts](https://next.qwik.dev/media/#podcasts)
- [Presentations](https://next.qwik.dev/media/#presentations)
- [Blogs](https://next.qwik.dev/media/#blogs)

## Community

- Ping us at [@QwikDev](https://twitter.com/QwikDev)
- Join our [Discord](https://qwik.dev/chat) community
- Join all the [other community groups](https://next.qwik.dev/ecosystem/#community)

## Development

- See [Contributing.md](https://github.com/QwikDev/qwik/blob/main/CONTRIBUTING.md) for more information on how to build Qwik from the source and contribute!

## Related

- [Partytown](https://partytown.qwik.dev/): Relocate resource intensive third-party scripts off of the main thread and into a web worker 🎉.
- [Mitosis](https://github.com/BuilderIO/mitosis): Write components once, run everywhere. Compiles to Vue, React, Solid, Angular, Svelte, and more.
- [Builder](https://github.com/BuilderIO/builder): Drag and drop page builder and CMS for React, Vue, Angular, and more.

<br>
<br>

<table align="center">
  <tr align="center">
    <td>special sponsor</td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://www.builder.io/m/developers" rel="noopener">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="https://i.imgur.com/eT9FjKT.png">
          <img width="250" alt="Special sponsor Builder.io" src="https://i.imgur.com/32mv01X.png">
        </picture>
      </a>
    </td>
  </tr>
  <tr align="center">
    <td>sponsors</td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://kunaico.com/" target="_blank" rel="noopener">
        <img width="250" src=".github/assets/kunaico.svg" alt="Kunaico logo">
      </a>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="http://hirez.io/" target="_blank" rel="noopener">
        <picture>
          <source srcset="https://i.imgur.com/DHhJM0J.png" media="(prefers-color-scheme: dark)">
          <source srcset="https://i.imgur.com/DIbsvQC.png" media="(prefers-color-scheme: light)">
          <img width="250" src="https://i.imgur.com/DIbsvQC.png" alt="Hirez logo">
        </picture>
      </a>    
    </td>
  </tr>
</table>
