# @qwik.dev/city

## 2.0.0-rc.7

### Minor Changes

- ✨ the experimental `blockSSR` loader option is now `blocking`, and its feature flag is `streamedLoaders`. with the flag on, loaders stream by default and `blocking: true` makes one block. (by [@maiieul](https://github.com/maiieul) in [#9741](https://github.com/QwikDev/qwik/pull/9741))

  to upgrade from `blockSSR`: replace `experimental: ['blockSSR']` with `['streamedLoaders']` and `blockSSR: true` with `blocking: true`, remove `blockSSR: false`, and add `blocking: true` to every other loader that guards the route, redirects, rewrites, sets a status, or writes headers or cookies.

- ✨ a loader's `validation` option now types the validator's failure, as a validator passed as an extra argument does. (by [@maiieul](https://github.com/maiieul) in [#9741](https://github.com/QwikDev/qwik/pull/9741))

### Patch Changes

- 🐞🩹 the Deno adapter now builds the server with the `deno`, `webworker` and `worker` export conditions, so dependencies resolve to their Deno and worker builds (by [@NaitLee](https://github.com/NaitLee) in [#9735](https://github.com/QwikDev/qwik/pull/9735))

- 🐞🩹 prevent bracket-style form fields from bypassing the array index limit (by [@Varixo](https://github.com/Varixo) in [`d659092`](https://github.com/QwikDev/qwik/commit/d659092355447fe5cf443538b1a191b2fb68d4dd))

- 🐞🩹 `<Link download>` lets the browser download the file instead of navigating on the client (by [@wmertens](https://github.com/wmertens) in [#9791](https://github.com/QwikDev/qwik/pull/9791))

- 🐞🩹 pages with many `<Link>`s ship less serialized state (by [@wmertens](https://github.com/wmertens) in [#9791](https://github.com/QwikDev/qwik/pull/9791))

- 🐞🩹 preserve original casing for static route paths in SSG output. Prerendered pages in mixed-case directories are no longer written to their lowercase URLs. (by [@MFA-G](https://github.com/MFA-G) in [#9796](https://github.com/QwikDev/qwik/pull/9796))

- 🐞🩹 markdown files with special characters in their path no longer break the generated module (by [@Varixo](https://github.com/Varixo) in [`6b27124`](https://github.com/QwikDev/qwik/commit/6b2712408b5b1a02462661d67d510e4b3f16001e))

- 🐞🩹 route middleware no longer runs before a page request is redirected to add or remove its trailing slash (by [@JayChauhan2](https://github.com/JayChauhan2) in [#9888](https://github.com/QwikDev/qwik/pull/9888))

- 🐞🩹 client-side navigation to an endpoint, or to a URL the app has no page for, lets the browser load it instead of rendering a page on the client (by [@wmertens](https://github.com/wmertens) in [#9791](https://github.com/QwikDev/qwik/pull/9791))

- 🐞🩹 a root layout's loaders load when `/` is an endpoint, such as a redirect, and strict loader requests resolve by their own path (by [@wmertens](https://github.com/wmertens) in [#9791](https://github.com/QwikDev/qwik/pull/9791))

- 🐞🩹 client navigation to a path that starts with `//` fetches route data, loaders and actions from the page's own origin instead of another host (by [@wmertens](https://github.com/wmertens) in [#9791](https://github.com/QwikDev/qwik/pull/9791))

- 🐞🩹 running tests or the dev server no longer leaves a `dummy-non-existing-folder/package.json` in the project (by [@sidiqosman](https://github.com/sidiqosman) in [#9875](https://github.com/QwikDev/qwik/pull/9875))

- Updated dependencies [[`e8c11ac`](https://github.com/QwikDev/qwik/commit/e8c11ac024b930ba753123a182659e06202b6fa4), [`1f9aba9`](https://github.com/QwikDev/qwik/commit/1f9aba900bc1b996ccef50694a5317c2482eaa96), [`c9de740`](https://github.com/QwikDev/qwik/commit/c9de740c114050ece8b33c3059779409e82b2e5c), [`a96aae3`](https://github.com/QwikDev/qwik/commit/a96aae3df0de7f55cee8d2367beb874b364397a0), [`050f12e`](https://github.com/QwikDev/qwik/commit/050f12e6419ae9ceab851beef40e57048a7281ef), [`0f1068f`](https://github.com/QwikDev/qwik/commit/0f1068fcb265a6619c11aff334f2836fecf341e0), [`0389798`](https://github.com/QwikDev/qwik/commit/0389798862cae06b6dffc6a2f05d994bfea6e1f1), [`0389798`](https://github.com/QwikDev/qwik/commit/0389798862cae06b6dffc6a2f05d994bfea6e1f1), [`0389798`](https://github.com/QwikDev/qwik/commit/0389798862cae06b6dffc6a2f05d994bfea6e1f1), [`0389798`](https://github.com/QwikDev/qwik/commit/0389798862cae06b6dffc6a2f05d994bfea6e1f1), [`0389798`](https://github.com/QwikDev/qwik/commit/0389798862cae06b6dffc6a2f05d994bfea6e1f1), [`0389798`](https://github.com/QwikDev/qwik/commit/0389798862cae06b6dffc6a2f05d994bfea6e1f1), [`27ed1e3`](https://github.com/QwikDev/qwik/commit/27ed1e3af25500ec5dccedef5eee3bf563133b6e), [`eb20f20`](https://github.com/QwikDev/qwik/commit/eb20f20cf13b4261d89f69ba8dbc2dc9f8e3bb1b), [`560d2d4`](https://github.com/QwikDev/qwik/commit/560d2d4a388ac80b93abe47070765a0a3feabe31), [`2e71350`](https://github.com/QwikDev/qwik/commit/2e71350be93833471e7326f9e4c3af99c3bdcc70), [`55741ce`](https://github.com/QwikDev/qwik/commit/55741ce020958ba619edcb84ea84b35e0c0a7e60), [`e35dd0e`](https://github.com/QwikDev/qwik/commit/e35dd0e8a107deabf7c244031c2f2a62269d0688), [`e71d0b9`](https://github.com/QwikDev/qwik/commit/e71d0b9b4928720fc7cdbb096424693f0656aec8), [`56ba681`](https://github.com/QwikDev/qwik/commit/56ba68115d5ce9efa970de2cfee9ac89cee1e9b3), [`cf106f7`](https://github.com/QwikDev/qwik/commit/cf106f77a988bb4c8a841c486aced17e308a7031), [`97f3a19`](https://github.com/QwikDev/qwik/commit/97f3a194fe3457f8a10d26d980d8036f6d136db9), [`b1b5373`](https://github.com/QwikDev/qwik/commit/b1b5373a7fce78bb86a447a249842af6da57ba0e), [`e95a797`](https://github.com/QwikDev/qwik/commit/e95a797d69ae4d4213d65faa5f217ba27859addb), [`a0d1ac3`](https://github.com/QwikDev/qwik/commit/a0d1ac31bb23aad686eeda3a0c0a2d71cbd16ce3), [`95dd04e`](https://github.com/QwikDev/qwik/commit/95dd04e31ce69d022d29edc2a8657ec1c1f5e7d8), [`6663a31`](https://github.com/QwikDev/qwik/commit/6663a31661556b6f60f9e333d12ed20e23cab9be), [`5de8c01`](https://github.com/QwikDev/qwik/commit/5de8c011990ced7d6d31f86f88727fa2a5e533d2), [`024933c`](https://github.com/QwikDev/qwik/commit/024933c3d3eddde7cd73cbe168c4dd1d984f64d3), [`e6aaf0d`](https://github.com/QwikDev/qwik/commit/e6aaf0ddb364023e72fbfa7d34034d39d47469a9), [`9643552`](https://github.com/QwikDev/qwik/commit/964355233b931d884dee07f421d3a3410c550f73), [`96eaf51`](https://github.com/QwikDev/qwik/commit/96eaf51811ec74f796ed7d9e2bf3b50ba4c0a82a)]:
  - @qwik.dev/core@2.0.0-rc.7

## 2.0.0-rc.6

### Major Changes

- feat!: default loader serialization to auto, including unrendered fields in html; set defaultLoadersSerializationStrategy to never for previous behavior (by [@Varixo](https://github.com/Varixo) in [#9430](https://github.com/QwikDev/qwik/pull/9430))

### Patch Changes

- 🐞🩹 keep devtools compatible with current framework apis and dependencies. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#9507](https://github.com/QwikDev/qwik/pull/9507))

- 🐞🩹 include the named submit button when a GET form navigates (in [`b2b22e7`](https://github.com/QwikDev/qwik/commit/b2b22e7aa22c9e9261a283427f4d57a88700d61d))

- ✨ core and the router start loading with the page's head, without waiting for its stylesheets, and core's handlers load with core. A Vite plugin can link its own chunks the same way with `registerEagerModules`. (by [@maiieul](https://github.com/maiieul) in [#9658](https://github.com/QwikDev/qwik/pull/9658))

- 🐞🩹 a Link click preloads the new page's code at once, not after its route modules load (by [@maiieul](https://github.com/maiieul) in [#9515](https://github.com/QwikDev/qwik/pull/9515))

- perf: a hovered or focused Link preloads its route first (by [@maiieul](https://github.com/maiieul) in [#9541](https://github.com/QwikDev/qwik/pull/9541))

- 🐞🩹 a Link whose href has a malformed escape no longer throws while rendering (by [@maiieul](https://github.com/maiieul) in [#9515](https://github.com/QwikDev/qwik/pull/9515))

- 🐞🩹 `nav()` and actions now refresh a route loader with a `search` option after a navigation that changed only search params it does not list (by [@rapporian](https://github.com/rapporian) in [#9674](https://github.com/QwikDev/qwik/pull/9674))

- perf: the router loads as one chunk with the page, so a navigation or a form action no longer waits for it (by [@maiieul](https://github.com/maiieul) in [#9623](https://github.com/QwikDev/qwik/pull/9623))

- 🐞🩹 `nav()` preloads the new page's code with its route modules, not a round trip after them (by [@maiieul](https://github.com/maiieul) in [#9515](https://github.com/QwikDev/qwik/pull/9515))

- 🐞🩹 a navigation preloads only the page and the layouts it adds, not the layouts both pages share (by [@maiieul](https://github.com/maiieul) in [#9517](https://github.com/QwikDev/qwik/pull/9517))

- perf: more chunks are preloaded ahead of time, handlers first (by [@maiieul](https://github.com/maiieul) in [#9537](https://github.com/QwikDev/qwik/pull/9537))

- 🐞🩹 the router config preloads with the router code that needs it, saving a round trip on `nav()` and form actions (by [@maiieul](https://github.com/maiieul) in [#9515](https://github.com/QwikDev/qwik/pull/9515))

- 🐞🩹 correct ssg warnings and isolate server entries per build (by [@itsnjstyle27](https://github.com/itsnjstyle27) in [#9379](https://github.com/QwikDev/qwik/pull/9379))

- 🐞🩹 ssg now generates the page for an empty rest param in a nested route (by [@wmertens](https://github.com/wmertens) in [#9506](https://github.com/QwikDev/qwik/pull/9506))

- 🐞🩹 prerendered immutable loader data no longer 404s on client fetch (by [@ZainnQureshii](https://github.com/ZainnQureshii) in [#9599](https://github.com/QwikDev/qwik/pull/9599))

- 🐞🩹 prevent response stream failures from crashing the server (by [@alloutflo](https://github.com/alloutflo) in [#9393](https://github.com/QwikDev/qwik/pull/9393))

- 🐞🩹 prevent client disconnects from crashing streamed SSR servers (by [@Varixo](https://github.com/Varixo) in [`abc25dd`](https://github.com/QwikDev/qwik/commit/abc25ddaf1dda7c62a3667022c69181e841bd93b))

- Updated dependencies [[`062a66c`](https://github.com/QwikDev/qwik/commit/062a66c1931f9af30dcbeb435882c95572b17641), [`c1d679d`](https://github.com/QwikDev/qwik/commit/c1d679dc2c88ff956a680971eed00a190a9a772e), [`1056db6`](https://github.com/QwikDev/qwik/commit/1056db61c9b5082350b459031b55db9994a592eb), [`ef4a6ea`](https://github.com/QwikDev/qwik/commit/ef4a6ea08d8211d647f5c8777719ec9ed3235ad0), [`6fc4fd1`](https://github.com/QwikDev/qwik/commit/6fc4fd1f5e7a07e7d2f584ddc7c56f5261dce627), [`68cd53d`](https://github.com/QwikDev/qwik/commit/68cd53dea3804ea6615033086986cb5604e0ec00), [`05702ff`](https://github.com/QwikDev/qwik/commit/05702ff6a5639d00985611a517c9bf468fee9241), [`9b312a9`](https://github.com/QwikDev/qwik/commit/9b312a9b25a555dbf0eb94aeada9c3b6d012755d), [`3f0d60e`](https://github.com/QwikDev/qwik/commit/3f0d60e152ca1dbd85a5affb32246972bbe8f9b5), [`bb6b21f`](https://github.com/QwikDev/qwik/commit/bb6b21f542c9079cf49afe471addc7311ac6e75f), [`1e0ee24`](https://github.com/QwikDev/qwik/commit/1e0ee24452b0c8f97cfe3f405325f2ae277c620b), [`65b6be2`](https://github.com/QwikDev/qwik/commit/65b6be2b4bac2474b2dfa5639fcd5f780f5356a9), [`a52839d`](https://github.com/QwikDev/qwik/commit/a52839dcf291f7ff658825510dd9880bbf3adf35), [`353dcc0`](https://github.com/QwikDev/qwik/commit/353dcc002e568932224dbfb4edf3d7344fbe8f42), [`b474c39`](https://github.com/QwikDev/qwik/commit/b474c39f40f7d68e94182c7f9d959558e7a4ace0), [`df20fb5`](https://github.com/QwikDev/qwik/commit/df20fb5e5c026f664887e8ac620a60238b9fe738), [`c21344f`](https://github.com/QwikDev/qwik/commit/c21344f7fb6fd3462239d77154cf28a55b2aeb6f), [`d1aeb62`](https://github.com/QwikDev/qwik/commit/d1aeb6208585efdcb1d9ab6484bdba15d4fc29bd), [`6c086c6`](https://github.com/QwikDev/qwik/commit/6c086c647bc530b1e304a8d152d6fa4569b81e84), [`e665568`](https://github.com/QwikDev/qwik/commit/e66556849da179381fdeceffc594e3af4b31d5be), [`f3198e9`](https://github.com/QwikDev/qwik/commit/f3198e9fc8e610c3f7b85fc7b5fcb88c25d451d7), [`6374f06`](https://github.com/QwikDev/qwik/commit/6374f0682359efed79b771fa52e83cd707a5cf0b), [`a4abcc1`](https://github.com/QwikDev/qwik/commit/a4abcc1ad08dbf91cf4984dca47dae02ea29e9fc), [`f1c2e69`](https://github.com/QwikDev/qwik/commit/f1c2e69a668fac97e18e35fdc41658c3d8ee32bd), [`822f10f`](https://github.com/QwikDev/qwik/commit/822f10fb2e5329cffe2031a178474829cf5ecfb4), [`eef6f7c`](https://github.com/QwikDev/qwik/commit/eef6f7cee17d4bcd652d55bfaec7a25120ce60f0), [`d23b8ea`](https://github.com/QwikDev/qwik/commit/d23b8eadf4bd343e4818d8f53c4f8fb20cbc6787), [`af05522`](https://github.com/QwikDev/qwik/commit/af055226497ea2f11fb2b698d9111848e88a5443), [`538b0ab`](https://github.com/QwikDev/qwik/commit/538b0ab39d7d2e96440bfd2b0f167dfd41b6e5cd), [`e604399`](https://github.com/QwikDev/qwik/commit/e60439920cb372993b9a03c95b6efdb8dcd2443a), [`9ec8a0b`](https://github.com/QwikDev/qwik/commit/9ec8a0bb061a45c12e0abf9dc48451e62f7ba5ae), [`9da4e08`](https://github.com/QwikDev/qwik/commit/9da4e08e31785be2716ba97ea954fb2ba3416bb8), [`8df62e9`](https://github.com/QwikDev/qwik/commit/8df62e90da501f00896126bd96b4499bd54318c1), [`5acb520`](https://github.com/QwikDev/qwik/commit/5acb520b738304a061353b43efc7b7382a35cc29), [`72f9e0c`](https://github.com/QwikDev/qwik/commit/72f9e0c86acd8e8f2748044a63193d863e62bfd7), [`b570589`](https://github.com/QwikDev/qwik/commit/b57058928b686b07af4467371bae2eb24bcb86cd), [`e42c5ec`](https://github.com/QwikDev/qwik/commit/e42c5ec0e9ff50f158ffea13db73513a83aebc5e), [`e42c5ec`](https://github.com/QwikDev/qwik/commit/e42c5ec0e9ff50f158ffea13db73513a83aebc5e), [`e42c5ec`](https://github.com/QwikDev/qwik/commit/e42c5ec0e9ff50f158ffea13db73513a83aebc5e), [`8d13335`](https://github.com/QwikDev/qwik/commit/8d13335988d46dc6e29ac4cff10fc611bbea8f00), [`54a70de`](https://github.com/QwikDev/qwik/commit/54a70de91fae228603515d441199b251b24efecf), [`9cc189c`](https://github.com/QwikDev/qwik/commit/9cc189cc42bfe7c4adb309e03d8727293b139a17), [`5e4a3aa`](https://github.com/QwikDev/qwik/commit/5e4a3aaeeef3563517bf8ea5d487292f8af22980), [`7b6669c`](https://github.com/QwikDev/qwik/commit/7b6669cb44e7c8ed195d9e6d8a321ff338717408), [`c9044f9`](https://github.com/QwikDev/qwik/commit/c9044f992599ed6228440b89fd3573c605783293), [`f02b1c4`](https://github.com/QwikDev/qwik/commit/f02b1c43f401893069de22ebc4d8bfc5232dfc3e), [`b9c38b9`](https://github.com/QwikDev/qwik/commit/b9c38b9c6c226d683f60f9b96a0db1a20fcc7cf9), [`4745a02`](https://github.com/QwikDev/qwik/commit/4745a02457dd9a04908cebd7ab6a372c97813c2c), [`0ee6c62`](https://github.com/QwikDev/qwik/commit/0ee6c62d93a950bb37a897cdb2a8682d48a033b0), [`67b2000`](https://github.com/QwikDev/qwik/commit/67b20003f0d9567ecfcca7eecf04e1dd03ee3150), [`5b349ae`](https://github.com/QwikDev/qwik/commit/5b349aee0ddb64bff6e677069d404b8e5323d995), [`124a8e5`](https://github.com/QwikDev/qwik/commit/124a8e5edda3ae5a99b8d0ee3870613cfc4021a5), [`f4a9e1e`](https://github.com/QwikDev/qwik/commit/f4a9e1e79609719b4f0db6b6e498c5fefe9f9667), [`2aeebc6`](https://github.com/QwikDev/qwik/commit/2aeebc6f883f9b8512d636adcd1f3166e8f158b7), [`ce30588`](https://github.com/QwikDev/qwik/commit/ce30588314660c2b8c46f33a33a840a4b9d29ca6), [`50b3460`](https://github.com/QwikDev/qwik/commit/50b3460c5f7b556ec4f5be9a34f5808dc1106e00), [`1dfe56d`](https://github.com/QwikDev/qwik/commit/1dfe56d3e34dd41b03163864278fe53436932901), [`af05522`](https://github.com/QwikDev/qwik/commit/af055226497ea2f11fb2b698d9111848e88a5443), [`73d3974`](https://github.com/QwikDev/qwik/commit/73d397436febbeb1d4b2659b0b169612b41827dd), [`609b5a8`](https://github.com/QwikDev/qwik/commit/609b5a8e8a70dfff2edd6db4a31dfd1b82da239f), [`07324ad`](https://github.com/QwikDev/qwik/commit/07324adfba18a91dd4d7a80628e5fa774f48bb24), [`f9c385d`](https://github.com/QwikDev/qwik/commit/f9c385d572592de560f4e08c68de017d88390a5f), [`5d8bf72`](https://github.com/QwikDev/qwik/commit/5d8bf722d44918b7de33163c2500a1367946f8af), [`18e4d42`](https://github.com/QwikDev/qwik/commit/18e4d4228bef006c0a0b9b73a16cde2f63c158e8), [`9f76abb`](https://github.com/QwikDev/qwik/commit/9f76abb16be76242fdf8227643559d1f91a9be38), [`fd199c3`](https://github.com/QwikDev/qwik/commit/fd199c3b4e21bc8fa38bdf962aad47aa1c8b1d64), [`ffa2938`](https://github.com/QwikDev/qwik/commit/ffa293805f122b229d657be45f65013e78ed25a2), [`2544b4d`](https://github.com/QwikDev/qwik/commit/2544b4d1c9c8b06464a6f32cf83033619b72e87a), [`fecd951`](https://github.com/QwikDev/qwik/commit/fecd951c8f7a415b58b6cfca0caa66bb4240101c), [`cd53810`](https://github.com/QwikDev/qwik/commit/cd53810653aef94efd34696f165b4cb5194ca554), [`00b5a94`](https://github.com/QwikDev/qwik/commit/00b5a94fdfa16463aa50fec7973b8385bcbcd915), [`abc25dd`](https://github.com/QwikDev/qwik/commit/abc25ddaf1dda7c62a3667022c69181e841bd93b), [`27b694e`](https://github.com/QwikDev/qwik/commit/27b694ef645b05e5a151f03f5a4b336379306d42), [`37e227f`](https://github.com/QwikDev/qwik/commit/37e227ff09392bec46c2854d84a8e0adae0d4c4e), [`45ffe5e`](https://github.com/QwikDev/qwik/commit/45ffe5ec0bc6bf6c1b4fcd034fec5890f823c377), [`fd5985f`](https://github.com/QwikDev/qwik/commit/fd5985f275c295f822dd33993a64f0e04fb09a3a), [`90687a8`](https://github.com/QwikDev/qwik/commit/90687a83fc77a78886e80bc1d87fb9c69f1406c3), [`fba5470`](https://github.com/QwikDev/qwik/commit/fba5470df18d5b2284f6db2e2fa314fcbb7d21e5), [`b3d87c2`](https://github.com/QwikDev/qwik/commit/b3d87c2351d5e8cffe91274af62bdc25e5074cb8), [`3d737df`](https://github.com/QwikDev/qwik/commit/3d737dfcf998ba19aeb95f8325e1181c9415159f), [`84aa68b`](https://github.com/QwikDev/qwik/commit/84aa68bc9cd6f78a6589a4126ee767ad21f26e82), [`6819edb`](https://github.com/QwikDev/qwik/commit/6819edbd13fa879d51f017bce476d3c7b0b50d5e)]:
  - @qwik.dev/core@2.0.0-rc.6

## 2.0.0-rc.5

### Minor Changes

- ✨ add the ssg `retries` option to re-render a failed route before the build fails (by [@maiieul](https://github.com/maiieul) in [#8979](https://github.com/QwikDev/qwik/pull/8979))

### Patch Changes

- 🐞🩹 preload bundles for catch-all routes on link prefetch and navigation (by [@Varixo](https://github.com/Varixo) in [#9304](https://github.com/QwikDev/qwik/pull/9304))

- 🐞🩹 log and finish the response when SSR fails in dev after the response has started (by [@akasakariko](https://github.com/akasakariko) in [#9293](https://github.com/QwikDev/qwik/pull/9293))

- perf: browser apps load the serializer only with segments that need it (by [@Varixo](https://github.com/Varixo) in [#9323](https://github.com/QwikDev/qwik/pull/9323))

- 🐞🩹 avoid quadratic parameter-value joins when matching long catch-all request paths (by [@Varixo](https://github.com/Varixo) in [#9320](https://github.com/QwikDev/qwik/pull/9320))

- 🐞🩹 skip rerunning loader subscribers when the first client fetch has the same eTag as SSR (by [@Varixo](https://github.com/Varixo) in [#9221](https://github.com/QwikDev/qwik/pull/9221))

- 🐞🩹 `onRequest` now sees the page URL when a root layout loader is requested in dev (by [@fixfon](https://github.com/fixfon) in [#9342](https://github.com/QwikDev/qwik/pull/9342))

- 🐞🩹 settle failed action submissions and prevent duplicate form requests (by [@Varixo](https://github.com/Varixo) in [#9275](https://github.com/QwikDev/qwik/pull/9275))

- 🐞🩹 keep a Back pressed during an in-flight navigation (by [@akasakariko](https://github.com/akasakariko) in [#9262](https://github.com/QwikDev/qwik/pull/9262))

- 🐞🩹 prevent unintended full-page animations during typed view transitions (by [@Nelmad](https://github.com/Nelmad) in [#9375](https://github.com/QwikDev/qwik/pull/9375))

- 🐞🩹 reject unsafe redirect URLs in client actions and loaders (by [@Varixo](https://github.com/Varixo) in [`b9ebe9d`](https://github.com/QwikDev/qwik/commit/b9ebe9d4e6b1b63042eeb826155fe619cda4bc4a))

- 🐞🩹 production crashes now reach `next(err)` and the server logs (by [@maiieul](https://github.com/maiieul) in [#9341](https://github.com/QwikDev/qwik/pull/9341))

- 🐞🩹 client-side navigation to a URL that only exists through a server `rewrite()` now shows the rewritten page instead of a 404, and keeps the original URL in the address bar. Submitting an action on such a page keeps it rendered too, and navigating to a route that only redirects (no page component) now follows the redirect. (by [@omerman](https://github.com/omerman) in [#9225](https://github.com/QwikDev/qwik/pull/9225))

- 🐞🩹 reject `server$` calls that get an HTML page or another non-server$ response instead of resolving `undefined` (by [@thelastbackspace](https://github.com/thelastbackspace) in [#9378](https://github.com/QwikDev/qwik/pull/9378))

- 🐞🩹 service workers that share modules with the app now register (by [@mevichitra](https://github.com/mevichitra) in [#9227](https://github.com/QwikDev/qwik/pull/9227))

- 🐞🩹 a crashed ssg worker no longer stalls the build until it times out (by [@maiieul](https://github.com/maiieul) in [#8979](https://github.com/QwikDev/qwik/pull/8979))

- 🐞🩹 ssg no longer silently skips routes that render a 5xx error page (by [@maiieul](https://github.com/maiieul) in [#8979](https://github.com/QwikDev/qwik/pull/8979))

- 🐞🩹 check the origin of POST, PUT, PATCH, and DELETE requests, including browser hyperlink pings, to prevent CSRF bypasses (by [@Varixo](https://github.com/Varixo) in [`2fe4e50`](https://github.com/QwikDev/qwik/commit/2fe4e503400a7884871ae0618fa1cf7b58ab087d))

- Updated dependencies [[`cdc83fd`](https://github.com/QwikDev/qwik/commit/cdc83fd09ee06e8e6ff0f993ce9fd3afd2949482), [`e697f17`](https://github.com/QwikDev/qwik/commit/e697f1793f6a5d56e55349762b36099e43d4c75f), [`978d9c0`](https://github.com/QwikDev/qwik/commit/978d9c07b3ed21d9b000be646064247625efc8a7), [`1b2efae`](https://github.com/QwikDev/qwik/commit/1b2efae231d4724768ff0eb71f24da09dd71adca), [`31bcb99`](https://github.com/QwikDev/qwik/commit/31bcb993f3081ac74863d3b890a5708007e30e80), [`f59f39b`](https://github.com/QwikDev/qwik/commit/f59f39b7cc7ab2dbb480f7e41d7361672b878fc7), [`89be75b`](https://github.com/QwikDev/qwik/commit/89be75bd035e3f3de54686d33e55194b197a163e), [`ecf178f`](https://github.com/QwikDev/qwik/commit/ecf178fd70cbb5619fbe6dda1d6364c851350ff8), [`6dd1965`](https://github.com/QwikDev/qwik/commit/6dd1965e9dbe051b5983ac798ce16528917f5a12), [`7fad75a`](https://github.com/QwikDev/qwik/commit/7fad75a03b51aa02c039b810559fad52f4f16c97), [`1edf36c`](https://github.com/QwikDev/qwik/commit/1edf36c54d9a4cc020e92417150724b81006984d), [`1ad577e`](https://github.com/QwikDev/qwik/commit/1ad577ef5ba1dd23831e016642affce7f8d41f94), [`e654d7b`](https://github.com/QwikDev/qwik/commit/e654d7b993cc3f464790d63a04f7881cfaa430fd), [`0be23e5`](https://github.com/QwikDev/qwik/commit/0be23e5e5291d1fd44a12a76aa9fd11b3bbbb411), [`0e88000`](https://github.com/QwikDev/qwik/commit/0e88000819435e4f87112a97a3452558a138596c), [`f2e9164`](https://github.com/QwikDev/qwik/commit/f2e91645f98d4e6d78edaa084270595a4e7b363a), [`cc8f3e1`](https://github.com/QwikDev/qwik/commit/cc8f3e1cafe53e43fb49007eac1af16784e34e07), [`29a7306`](https://github.com/QwikDev/qwik/commit/29a7306d7a8039d0cdc4b30f5bf138f73da9326d), [`15e246c`](https://github.com/QwikDev/qwik/commit/15e246c6204d3ff20a28d5fe1e1ce244ee405862), [`9e8ca24`](https://github.com/QwikDev/qwik/commit/9e8ca2490797e9ceb14d9178f86cdb2cba14e443), [`bb258cb`](https://github.com/QwikDev/qwik/commit/bb258cbd96e17d299358db778c37aedb525dd253), [`5248e3b`](https://github.com/QwikDev/qwik/commit/5248e3b8aa31385bf609cd15c3d896a6a8164168), [`bd7741c`](https://github.com/QwikDev/qwik/commit/bd7741c1f9fa6b05c5ff427a12c169b6219af79f), [`88d5c81`](https://github.com/QwikDev/qwik/commit/88d5c815cc3c02bdf256b00084a9296c8dd21b54), [`b8d9d70`](https://github.com/QwikDev/qwik/commit/b8d9d70d311725db42f9468b8203a8eee8b56f05), [`f227fe4`](https://github.com/QwikDev/qwik/commit/f227fe4751ec3fda64e4ca2e68a9841cf5d7a6e6), [`a1f47ae`](https://github.com/QwikDev/qwik/commit/a1f47aef6f2e0cbc28c342d76644850dcf4bed61), [`0255c74`](https://github.com/QwikDev/qwik/commit/0255c743fe5fd5307846d8b22e805a0b45809fc9), [`0452ebe`](https://github.com/QwikDev/qwik/commit/0452ebe43d25b071e7a287d44d97f272ea8b8339), [`43f92cb`](https://github.com/QwikDev/qwik/commit/43f92cbd432bb360ac75c62ca009235b74a42da2), [`c60de66`](https://github.com/QwikDev/qwik/commit/c60de66c08a4cf870806652edec5b88a1049c6cd), [`ad9281d`](https://github.com/QwikDev/qwik/commit/ad9281d9333c473c1e33ec244ba3d7b44f160147), [`7c782ea`](https://github.com/QwikDev/qwik/commit/7c782ead9b8d064937ce0b790ce91fd55ed4a434), [`1de5b49`](https://github.com/QwikDev/qwik/commit/1de5b49c099916b2820ecc631f5d821c7c5ae9d4), [`3cc490a`](https://github.com/QwikDev/qwik/commit/3cc490a115efac0870df4446a28c6fa22c59b9fb), [`9396750`](https://github.com/QwikDev/qwik/commit/9396750264f37531bd261413702b38656c6a4851)]:
  - @qwik.dev/core@2.0.0-rc.5

## 2.0.0-rc.4

### Patch Changes

- 🐞🩹 default cache keys no longer share entries across request hosts (by [@Varixo](https://github.com/Varixo) in [`4951656`](https://github.com/QwikDev/qwik/commit/4951656e77894c4d1bd5c4d6f2edbf031c15a825))

- 🐞🩹 error responses from middleware and route loaders are no longer cached. (by [@maiieul](https://github.com/maiieul) in [#9051](https://github.com/QwikDev/qwik/pull/9051))

- 🐞🩹 prevent sibling routes from capturing group layout loader requests (by [@Varixo](https://github.com/Varixo) in [#9276](https://github.com/QwikDev/qwik/pull/9276))

- 🐞🩹 `DocumentHeadTags` no longer renders a head script's or style's content a second time as a `script` or `style` attribute (by [@Pancio-code](https://github.com/Pancio-code) in [#9266](https://github.com/QwikDev/qwik/pull/9266))

- 🐞🩹 `<Link>` no longer sets the invalid `aria-pressed` on links during navigation; style `[data-navigating]` instead (by [@Varixo](https://github.com/Varixo) in [#9277](https://github.com/QwikDev/qwik/pull/9277))

- 🐞🩹 prevent missing loader values during redirects after resume (by [@Varixo](https://github.com/Varixo) in [#9292](https://github.com/QwikDev/qwik/pull/9292))

- 🐞🩹 prevent native form submissions failing with ancestor route loaders (by [@akasakariko](https://github.com/akasakariko) in [#9234](https://github.com/QwikDev/qwik/pull/9234))

- 🐞🩹 q-loader requests run every blocking loader of the route, whatever the export order (by [@Varixo](https://github.com/Varixo) in [`ace029c`](https://github.com/QwikDev/qwik/commit/ace029ca85ee3d781dbc6b617e4938ea0c13909c))

- 🐞🩹 modifier-key clicks on same-page links no longer reload or scroll the current page (by [@rapporian](https://github.com/rapporian) in [#9253](https://github.com/QwikDev/qwik/pull/9253))

- 🐞🩹 prevent shared function pollution when parsing conflicting form field paths (by [@Varixo](https://github.com/Varixo) in [`f643573`](https://github.com/QwikDev/qwik/commit/f643573c49bb39a1bad08f63e848b053bf2de569))

- 🐞🩹 visible link bundle prefetch now works for dynamic routes (by [@Varixo](https://github.com/Varixo) in [#9222](https://github.com/QwikDev/qwik/pull/9222))

- Updated dependencies [[`271d87f`](https://github.com/QwikDev/qwik/commit/271d87fd1aac314dbafb330939d4eb763a7a7d79), [`f8ffdf3`](https://github.com/QwikDev/qwik/commit/f8ffdf3ee1a8e96b2481040bafc3f07a2ad05c50), [`399ead2`](https://github.com/QwikDev/qwik/commit/399ead29930f007e68f28e2f23ce112f7e8f0a44), [`de6ea1f`](https://github.com/QwikDev/qwik/commit/de6ea1fcdd99f2d17f70b272bbe64aad61c4ac11), [`b8dd34d`](https://github.com/QwikDev/qwik/commit/b8dd34df3ba6192ea3e47e4276b3bcd6c5c6265f), [`37a7753`](https://github.com/QwikDev/qwik/commit/37a77538283faf8dab102cefe04c553b0b8c11c6), [`6462cc1`](https://github.com/QwikDev/qwik/commit/6462cc19dfab5c5d62d8a1239e6aa036c18bc414), [`4760c63`](https://github.com/QwikDev/qwik/commit/4760c63cf8625c43feea617063c67ca0be1ff2b6), [`9ee6404`](https://github.com/QwikDev/qwik/commit/9ee6404f89f792a0f2520f87ef89970801ccfae3), [`def81f4`](https://github.com/QwikDev/qwik/commit/def81f4f4fc5d4c3887ba138bbc04e7c9fab6395), [`51b7c19`](https://github.com/QwikDev/qwik/commit/51b7c19a18c48fbcc2ed19b76683a8221cd5b234), [`c447c30`](https://github.com/QwikDev/qwik/commit/c447c30823e730a186c46a655c39041f69ead8fd), [`5cecd98`](https://github.com/QwikDev/qwik/commit/5cecd98ee345ac00643199afc98f5db754292fb0), [`200bac0`](https://github.com/QwikDev/qwik/commit/200bac0901c3f00339a7e359906ee2f4b1cb1ff9), [`75454ad`](https://github.com/QwikDev/qwik/commit/75454ad87e23f8b00334350c6fa554e7baf803a3), [`e0ffc00`](https://github.com/QwikDev/qwik/commit/e0ffc0050fad9d7c3b3402d2b14af90d454ff263), [`5fc6a5a`](https://github.com/QwikDev/qwik/commit/5fc6a5a02d5d772948b5a3f6d044d159adcc6bb4), [`2d32d87`](https://github.com/QwikDev/qwik/commit/2d32d87076baa25352e12667bc35519917e1b002), [`6bbbcc2`](https://github.com/QwikDev/qwik/commit/6bbbcc2303b2dce213be1b9d00039284f3e026d5), [`fa14e0e`](https://github.com/QwikDev/qwik/commit/fa14e0e234967480cc39a5b0d2e10220a3e2443c), [`96a3b84`](https://github.com/QwikDev/qwik/commit/96a3b84cb4ab1fc4278b48ae879c2e7089725d0f), [`86d92ab`](https://github.com/QwikDev/qwik/commit/86d92ab74c27a30d9b509e494036c67cf50dfe91), [`42a901d`](https://github.com/QwikDev/qwik/commit/42a901d3667c0b9d96e6e78f6d05e13eee979b50), [`823236a`](https://github.com/QwikDev/qwik/commit/823236afac4ca8cc17466da29c6be5e39c9dd7d0), [`2eac456`](https://github.com/QwikDev/qwik/commit/2eac456c28dc0d19d951f0c4bf5904e65600a544), [`9b7824c`](https://github.com/QwikDev/qwik/commit/9b7824ce03d752bfa14481ae06bd2c37db5e28de)]:
  - @qwik.dev/core@2.0.0-rc.4

## 2.0.0-rc.3

### Patch Changes

- 🐞🩹 let `<Form onSubmitCompleted$>` accept an inline handler again, like native `on*$` events (by [@tzdesign](https://github.com/tzdesign) in [#9204](https://github.com/QwikDev/qwik/pull/9204))

- 🐞🩹 the router serializes less state into every page (by [@maiieul](https://github.com/maiieul) in [#9090](https://github.com/QwikDev/qwik/pull/9090))

- 🐞🩹 `routeLoader$` signal `invalidate()` and `usePoll` now re-fetch, honoring the loader's cache headers (by [@wmertens](https://github.com/wmertens) in [#9202](https://github.com/QwikDev/qwik/pull/9202))

- 🐞🩹 type `routeLoader$` signals as computed signals so `invalidate()` and `usePoll` type-check (by [@wmertens](https://github.com/wmertens) in [#9202](https://github.com/QwikDev/qwik/pull/9202))

- 🐞🩹 `useLocation().isNavigating` stays true until a navigation that reuses the current route component has rendered its new loader data (by [@intellix](https://github.com/intellix) in [#9201](https://github.com/QwikDev/qwik/pull/9201))

- 🐞🩹 exclude /manifest.json (not /mainifest.json) from the Netlify Edge function by default (by [@musatoktas](https://github.com/musatoktas) in [#9187](https://github.com/QwikDev/qwik/pull/9187))

- 🐞🩹 match routes that continue after a `[...rest]` segment, such as `[...path]/product/[id]` (by [@tzdesign](https://github.com/tzdesign) in [#9198](https://github.com/QwikDev/qwik/pull/9198))

- 🐞🩹 SPA navigation no longer needs serialized router tasks in every page (by [@maiieul](https://github.com/maiieul) in [#9091](https://github.com/QwikDev/qwik/pull/9091))

- 🐞🩹 `cacheControl` with zero values no longer drops directives or sets an empty header (by [@intellix](https://github.com/intellix) in [#9173](https://github.com/QwikDev/qwik/pull/9173))

- Updated dependencies [[`1b6a280`](https://github.com/QwikDev/qwik/commit/1b6a280e18c23fa12fad674ed1d97ba0d5c1f8c5), [`b1b6348`](https://github.com/QwikDev/qwik/commit/b1b634884225ab5264da90b620a7429058c39959), [`1520d59`](https://github.com/QwikDev/qwik/commit/1520d594520e084dba41bdb113bf9ef80a6317f4), [`dc8f84e`](https://github.com/QwikDev/qwik/commit/dc8f84e6f646de7c6fc59f97dd28cf622181857c), [`db38699`](https://github.com/QwikDev/qwik/commit/db3869989e9fb9a3e73d837ff5a7b6cb5116ce94), [`4fc6e66`](https://github.com/QwikDev/qwik/commit/4fc6e660a7529be2414eb1298418395e65801dd0)]:
  - @qwik.dev/core@2.0.0-rc.3

## 2.0.0-rc.2

### Patch Changes

- 🐞🩹 enforce the request body limit (`requestBodyLimit`, 10 MiB by default) in the Bun, Cloudflare Pages, Netlify Edge and Vercel Edge adapters (by [@Varixo](https://github.com/Varixo) in [`8327fb7`](https://github.com/QwikDev/qwik/commit/8327fb70604ba4e5b693ae74ade3c5f5196f49b4))

- 🐞🩹 `redirect()` now strips ASCII tab/LF/CR from the URL, so targets like `/<TAB>/example.com` can no longer redirect to another origin (by [@Varixo](https://github.com/Varixo) in [`b15de41`](https://github.com/QwikDev/qwik/commit/b15de41e955f9e8cd04a2c307cb2c1322b6bf19f))

- Updated dependencies [[`9ef4079`](https://github.com/QwikDev/qwik/commit/9ef40794be3ca6d0f7a6001d14b5afa3e69f07c5), [`ea4ebd4`](https://github.com/QwikDev/qwik/commit/ea4ebd4c950513c4104f1dbd2e578847256b9875)]:
  - @qwik.dev/core@2.0.0-rc.2

## 2.0.0-rc.1

### Patch Changes

- 🐞🩹 route params with dashes, like `[user-id]`, match again (by [@intellix](https://github.com/intellix) in [#9148](https://github.com/QwikDev/qwik/pull/9148))

- 🐞🩹 routeLoader$ params are empty when refetched with trailingSlash false (by [@intellix](https://github.com/intellix) in [#9169](https://github.com/QwikDev/qwik/pull/9169))

- 🐞🩹 back/forward right after a reload no longer leaves the previous page under the new URL (by [@Varixo](https://github.com/Varixo) in [#9119](https://github.com/QwikDev/qwik/pull/9119))

- Updated dependencies [[`07babad`](https://github.com/QwikDev/qwik/commit/07babad0ec9d9ba3dc9ef13da3312676380c8331), [`fd5584b`](https://github.com/QwikDev/qwik/commit/fd5584ba52b35825fc261ee040558af9998b7d1f), [`06af6bd`](https://github.com/QwikDev/qwik/commit/06af6bd25eb92943940344da4beacfd06de227c0), [`ccdf03d`](https://github.com/QwikDev/qwik/commit/ccdf03d743051e9e4a370d99b0bb46af5dea8775), [`33a6d7e`](https://github.com/QwikDev/qwik/commit/33a6d7e7f9a8f19b736468bc5150666d38e66f6d), [`3a38a40`](https://github.com/QwikDev/qwik/commit/3a38a4014b49002d9d03751560f3da3a9cd58a8e), [`37c720c`](https://github.com/QwikDev/qwik/commit/37c720cfcbad92117f6e59769f315bcc988da0d3), [`1e4e07f`](https://github.com/QwikDev/qwik/commit/1e4e07f1d3df0bab5f5dc0e303709848d3629c50), [`6e5ec7b`](https://github.com/QwikDev/qwik/commit/6e5ec7bbfc946850ec372ca4feda2716bb8d5daa), [`d001863`](https://github.com/QwikDev/qwik/commit/d001863a168fc0e55099b3619c3cbd3ebab81db5)]:
  - @qwik.dev/core@2.0.0-rc.1

## 2.0.0-rc.0

### Major Changes

- breaking: the most specific route now wins regardless of group order, and catch-alls also receive unmatched urls below static routes (by [@blakeley](https://github.com/blakeley) in [#8899](https://github.com/QwikDev/qwik/pull/8899))

### Patch Changes

- fix(http): ignore HTTP/2 client-abort write errors in the Node adapter (by [@intellix](https://github.com/intellix) in [#9088](https://github.com/QwikDev/qwik/pull/9088))

- 🐞🩹 urls like `/constructor` or `/tostring` now reach dynamic routes instead of 404ing (by [@blakeley](https://github.com/blakeley) in [#8899](https://github.com/QwikDev/qwik/pull/8899))

- Updated dependencies [[`d339e78`](https://github.com/QwikDev/qwik/commit/d339e78cee517b56ab8281c7618a2d2bdc573e5f)]:
  - @qwik.dev/core@2.0.0-rc.0

## 2.0.0-beta.47

### Patch Changes

- Updated dependencies [[`1fd91de`](https://github.com/QwikDev/qwik/commit/1fd91def81d00453064bd9d3bb97cfb52b85d5f9)]:
  - @qwik.dev/core@2.0.0-beta.47

## 2.0.0-beta.46

### Minor Changes

- ✨ read the route config through `getRouterConfig()`, `getRoutes()`, `getBasePathname()` and `getTrailingSlash()` (by [@wmertens](https://github.com/wmertens) in [#8609](https://github.com/QwikDev/qwik/pull/8609))

### Patch Changes

- 🐞🩹 scope ancestor route loader params to the params matched at their own path (by [@ixcans](https://github.com/ixcans) in [#8945](https://github.com/QwikDev/qwik/pull/8945))

- 🐞🩹 SSG no longer times out when building with bun (by [@wmertens](https://github.com/wmertens) in [#9075](https://github.com/QwikDev/qwik/pull/9075))

- 🐞🩹 preserve simultaneous route action submissions (by [@Varixo](https://github.com/Varixo) in [#9028](https://github.com/QwikDev/qwik/pull/9028))

- 🐞🩹 qwik libraries kept external on the server can use the router (by [@wmertens](https://github.com/wmertens) in [#8609](https://github.com/QwikDev/qwik/pull/8609))

- 🐞🩹 link now calls onPointerEnter$ on pointerenter instead of onMouseOver$ (by [@maiieul](https://github.com/maiieul) in [#9039](https://github.com/QwikDev/qwik/pull/9039))

- 🐞🩹 link prefetchBundles intent and commit strategies now prefetch bundles (by [@maiieul](https://github.com/maiieul) in [#9039](https://github.com/QwikDev/qwik/pull/9039))

- 🐞🩹 types now resolve with typescript `moduleResolution: node16` (by [@wmertens](https://github.com/wmertens) in [#9070](https://github.com/QwikDev/qwik/pull/9070))

- 🐞🩹 keep default loader responses out of shared caches (by [@Varixo](https://github.com/Varixo) in [#9033](https://github.com/QwikDev/qwik/pull/9033))

- 🐞🩹 keep the preloader out of the core startup chunk without losing early preload hints. (by [@maiieul](https://github.com/maiieul) in [#9019](https://github.com/QwikDev/qwik/pull/9019))

- 🐞🩹 keep rewritten pages cached under their original paths (by [@Varixo](https://github.com/Varixo) in [#9031](https://github.com/QwikDev/qwik/pull/9031))

- ✨ rename the experimental `<Suspense>` and `<ErrorBoundary>` to `<Pending>` and `<Catch>`, enabled with the `pendingBoundary` and `catchBoundary` flags. The render result's `errorBoundaryCaught` is now `hasCaughtError`. (by [@maiieul](https://github.com/maiieul) in [#9043](https://github.com/QwikDev/qwik/pull/9043))

- 🐞🩹 route folders starting with `_` no longer clash with internal route data, and ssg prerenders them (by [@wmertens](https://github.com/wmertens) in [#9077](https://github.com/QwikDev/qwik/pull/9077))

- 🐞🩹 serve virtual CSS modules from Vite plugins in dev, and stop them crashing the dev server (by [@jantimon](https://github.com/jantimon) in [#9086](https://github.com/QwikDev/qwik/pull/9086))

- 🐞🩹 `<ServiceWorkerRegister />` registers the service worker again (by [@wmertens](https://github.com/wmertens) in [#8609](https://github.com/QwikDev/qwik/pull/8609))

- 🐞🩹 respect `ssg.maxWorkers` in adapter options (by [@wmertens](https://github.com/wmertens) in [#9075](https://github.com/QwikDev/qwik/pull/9075))

- 🐞🩹 ignore spoofable `X-Forwarded-Host`/`X-Forwarded-Proto` headers unless `trustForwardedHeaders` is enabled (by [@wmertens](https://github.com/wmertens) in [#9049](https://github.com/QwikDev/qwik/pull/9049))

- Updated dependencies [[`25f4fe9`](https://github.com/QwikDev/qwik/commit/25f4fe9d490a6e715de73c96e4f22b360c33dda2), [`0a3b5d7`](https://github.com/QwikDev/qwik/commit/0a3b5d7dfaae047ac08cf34cde474879bfda421f), [`5e6675b`](https://github.com/QwikDev/qwik/commit/5e6675bc2446e05ce3c8cf2b5604af5f767f16ac), [`5829032`](https://github.com/QwikDev/qwik/commit/5829032a7db6884f5a1e29af66436c212ca03fdb), [`b61a401`](https://github.com/QwikDev/qwik/commit/b61a401567aace2c265f34e73c34e329e4a385cd), [`cf735fa`](https://github.com/QwikDev/qwik/commit/cf735faef3bed31ea8d816daf2c849091cbf4550), [`d7965d2`](https://github.com/QwikDev/qwik/commit/d7965d20fbcb5bc2b9bd29370c32cecc00ab87d9), [`9568362`](https://github.com/QwikDev/qwik/commit/95683626fe55469ae504fcff45bd09bf3686441b), [`36eb61b`](https://github.com/QwikDev/qwik/commit/36eb61b24bcc98127ba065d37c991df744d403ad), [`7e69829`](https://github.com/QwikDev/qwik/commit/7e69829dd8d388a4806a8fa8b9d2d311eb316475), [`1b7db99`](https://github.com/QwikDev/qwik/commit/1b7db991650132a6e688d91dbc65d8d2aabad9a7), [`1d3ece3`](https://github.com/QwikDev/qwik/commit/1d3ece320eb1b0054fdabacfee3ec188ff36ccaa), [`fa3399e`](https://github.com/QwikDev/qwik/commit/fa3399e04fbe17e4620b0c69b01ec0e2221f6233), [`9a5047d`](https://github.com/QwikDev/qwik/commit/9a5047d4794c607d9aff04f50a19edb2b4985753), [`f7ed58c`](https://github.com/QwikDev/qwik/commit/f7ed58cfcf3710960e99fd058c0bb1103018aee5), [`ec6c309`](https://github.com/QwikDev/qwik/commit/ec6c309bf4e8e08f98d9bb4b955f450e302bdd25), [`0f31f81`](https://github.com/QwikDev/qwik/commit/0f31f816f53c2302cad42cd00f467d49e2c7cbd3), [`dd6c9ab`](https://github.com/QwikDev/qwik/commit/dd6c9ab0d1fb0a0d39bae1f875d61ad62eaa8476), [`303cec7`](https://github.com/QwikDev/qwik/commit/303cec712f049a49d62ad95fdb7410d26d5222d6), [`ac34465`](https://github.com/QwikDev/qwik/commit/ac344657de0cb4787a2d59a1254f91fed8ab8e94)]:
  - @qwik.dev/core@2.0.0-beta.46

## 2.0.0-beta.45

### Patch Changes

- 🐞🩹 prevent protocol-relative redirects using backslashes (by [@gioboa](https://github.com/gioboa) in [`340b419`](https://github.com/QwikDev/qwik/commit/340b41959f0c4f0b10df9c81bddefb0dd07d0beb))

- Updated dependencies []:
  - @qwik.dev/core@2.0.0-beta.45

## 2.0.0-beta.44

### Major Changes

- refactor: hide `pending` and `error` from public computed and loader signal types (by [@Varixo](https://github.com/Varixo) in [#9013](https://github.com/QwikDev/qwik/pull/9013))

### Patch Changes

- 🐞🩹 prevent private responses from entering shared Cloudflare caches (by [@gioboa](https://github.com/gioboa) in [`e8ca1a3`](https://github.com/QwikDev/qwik/commit/e8ca1a3c48b0fdf4a4e05ff888f6f0ac4c3af6b3))

- 🐞🩹 prevent excessive array lengths from form field indexes (by [@gioboa](https://github.com/gioboa) in [`16a6dc0`](https://github.com/QwikDev/qwik/commit/16a6dc069a4bc390c8e7cad2645c2b9174187a6d))

- 🐞🩹 server$ functions are registered at startup in development builds too (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 preserve async request and locale context on edge runtimes (by [@Varixo](https://github.com/Varixo) in [#8999](https://github.com/QwikDev/qwik/pull/8999))

- 🐞🩹 run non-blocking route loaders without async local storage (by [@Varixo](https://github.com/Varixo) in [#8995](https://github.com/QwikDev/qwik/pull/8995))

- 🛠 build the library packages with the TypeScript optimizer (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 node middleware errored on prerendered pages in dotted folders (by [@maiieul](https://github.com/maiieul) in [#9024](https://github.com/QwikDev/qwik/pull/9024))

- 🐞🩹 the router config no longer evaluates app route and server$ modules during the runtime's own import phase, eliminating module-order TDZ errors in bundled SSR output and making the middleware importable outside an app build (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 route loader factories no longer throw a TDZ error in bundled SSR builds (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- 🐞🩹 the generated route trie no longer changes order between builds (by [@wmertens](https://github.com/wmertens) in [#9017](https://github.com/QwikDev/qwik/pull/9017))

- 🐞🩹 serve static files correctly under a base pathname (by [@KayanoLiam](https://github.com/KayanoLiam) in [#9010](https://github.com/QwikDev/qwik/pull/9010))

- 🐞🩹 prevent stale loader and action results during route transitions (by [@Varixo](https://github.com/Varixo) in [#9006](https://github.com/QwikDev/qwik/pull/9006))

- 🐞🩹 export the Editable type that routeActionQrl's return type already exposed (by [@scottweaver](https://github.com/scottweaver) in [#8872](https://github.com/QwikDev/qwik/pull/8872))

- Updated dependencies [[`6c54265`](https://github.com/QwikDev/qwik/commit/6c54265e9f9cbe221f89b96c8c250f9944f83552), [`cd3f0e3`](https://github.com/QwikDev/qwik/commit/cd3f0e3db01f07568dc30956d08a15f54c50bd8e), [`98594eb`](https://github.com/QwikDev/qwik/commit/98594eb151908e15823e1c19c71c882a03066bad), [`1be61e9`](https://github.com/QwikDev/qwik/commit/1be61e91c016fd4604908daabba7b3cd5bb34bf5), [`f428c1b`](https://github.com/QwikDev/qwik/commit/f428c1b17613c93db52ce7ae901d3f4c94213346), [`15597bc`](https://github.com/QwikDev/qwik/commit/15597bcdd8ec3b16529059f3cc843f0be68f5909), [`0dda81d`](https://github.com/QwikDev/qwik/commit/0dda81d5e226ce9a3d2790c3b1f053d5fdcd2ef6), [`c91e22f`](https://github.com/QwikDev/qwik/commit/c91e22f782e8b25488b3b239a1f1ff06a7e7dd17), [`4b24e0f`](https://github.com/QwikDev/qwik/commit/4b24e0f4ac74b3959af3cee8ef5c62daa632a42d), [`5c6ad93`](https://github.com/QwikDev/qwik/commit/5c6ad93ca533b388f94cab1970182017da2c9393), [`7288b1c`](https://github.com/QwikDev/qwik/commit/7288b1cdc5c9cba6f2a9b266ddc077740cde8c70), [`32254ce`](https://github.com/QwikDev/qwik/commit/32254cee4c695e7ea2ee387dd1a4f33b5334abbe), [`3a56931`](https://github.com/QwikDev/qwik/commit/3a56931267cdf17d12cdca1483a37189daf6b60e), [`36aa99a`](https://github.com/QwikDev/qwik/commit/36aa99a4707039df890f1060d57a4d8f01c2706e), [`71056a2`](https://github.com/QwikDev/qwik/commit/71056a24ea4308618797d9f98b442affb21dd797), [`b1b7f4c`](https://github.com/QwikDev/qwik/commit/b1b7f4cec3389efda5387703816261a5147ab2c8), [`a8019c2`](https://github.com/QwikDev/qwik/commit/a8019c27433f96777ad8a09abc550f775c477286), [`7039868`](https://github.com/QwikDev/qwik/commit/70398687861064b4b5c3fd05777badfea5494db8), [`a2389c0`](https://github.com/QwikDev/qwik/commit/a2389c028d659e1e4297e10f249c36ce00b36306), [`b293470`](https://github.com/QwikDev/qwik/commit/b2934706a53167320e4d310e8c57575f85a52cd5), [`aa450bb`](https://github.com/QwikDev/qwik/commit/aa450bbc0543f87add499426d7c913c20763134e), [`00f58cb`](https://github.com/QwikDev/qwik/commit/00f58cb106705e436d12406280580ff3de96f3f5), [`e26dd68`](https://github.com/QwikDev/qwik/commit/e26dd68aa26e65f0679dfa06f7bbebaadfebd021), [`db3299b`](https://github.com/QwikDev/qwik/commit/db3299b789764f04780ed6b42a442565be19f3b2), [`e896b74`](https://github.com/QwikDev/qwik/commit/e896b74989ca0c5c806a1e430682405c282b8da0), [`888321b`](https://github.com/QwikDev/qwik/commit/888321b1e2b39e2ebacc7bb6be311ff6cc1a9f13), [`abbce63`](https://github.com/QwikDev/qwik/commit/abbce632fd06b0ecc7d4c67426c7c87bcdae2c82), [`8966a3d`](https://github.com/QwikDev/qwik/commit/8966a3d2e5904ff098184ab3b7343c212251b27c), [`3cd8b63`](https://github.com/QwikDev/qwik/commit/3cd8b6337c996367d991d04476b9ad81f737a836), [`cceadf3`](https://github.com/QwikDev/qwik/commit/cceadf34680763ea6c5efca71dcd5abceff1f572), [`1001564`](https://github.com/QwikDev/qwik/commit/1001564e3d5072b52150cae437bcbdacbca96e3c), [`a913337`](https://github.com/QwikDev/qwik/commit/a913337b080c006ccef570c531bfa9c8a82cdf9e), [`9786577`](https://github.com/QwikDev/qwik/commit/9786577589308edf70ab4d3f0c6aef2e4e21463b), [`2714a6e`](https://github.com/QwikDev/qwik/commit/2714a6e672e547ffd8d63484ab2885b085ad0775), [`3b7b79e`](https://github.com/QwikDev/qwik/commit/3b7b79e7da9026e885c6df572173d568639e20cc), [`7ff2d85`](https://github.com/QwikDev/qwik/commit/7ff2d8523596d4052e389847faf0ed923e74eca2), [`3dfe6f9`](https://github.com/QwikDev/qwik/commit/3dfe6f9fc85a4ac636bbf8a70f173809d3772bb1), [`5593372`](https://github.com/QwikDev/qwik/commit/559337226e87efe98c2642d09e271f3d43c6aa21), [`8816987`](https://github.com/QwikDev/qwik/commit/881698790db8dc20e865600ae22d465aa725b418), [`cb91be2`](https://github.com/QwikDev/qwik/commit/cb91be28581d4e11812fdfdaa2301970d8de3efe), [`d86162d`](https://github.com/QwikDev/qwik/commit/d86162d46b7525351e57bb2f57726ac80df2f069), [`7552514`](https://github.com/QwikDev/qwik/commit/7552514e51395b74bbbddc14bf2e44644beab23d), [`ea3c397`](https://github.com/QwikDev/qwik/commit/ea3c39717119ea100d405d0d75177e33ab8a7d7d), [`0c31699`](https://github.com/QwikDev/qwik/commit/0c31699ab58183c8c1961d3c908ba77559d1f10b), [`e3795ff`](https://github.com/QwikDev/qwik/commit/e3795ff40871545d96b2a2c39aa5b60a254288d5), [`70d6f3d`](https://github.com/QwikDev/qwik/commit/70d6f3d04e1e5ee608b2587e8cf39ec108d5fa11), [`a24ca25`](https://github.com/QwikDev/qwik/commit/a24ca25d4aae218f30fd606d4f24ea5a998a754e), [`6e2764d`](https://github.com/QwikDev/qwik/commit/6e2764d04158d1d3928ea7c55a0cd30b1d65b87a), [`e5d6ecc`](https://github.com/QwikDev/qwik/commit/e5d6ecce5ef96d647104fdbc7f01fafb0b8118aa), [`061e294`](https://github.com/QwikDev/qwik/commit/061e2945d9b84f7eede41411a49ea03de824668b), [`5ade4ec`](https://github.com/QwikDev/qwik/commit/5ade4ecd62cfaae8595fc3a48a253148d457e838), [`596fca1`](https://github.com/QwikDev/qwik/commit/596fca1b7366c923470a10a9b8ad9f7a82fb8625), [`c25867d`](https://github.com/QwikDev/qwik/commit/c25867def4d2a11d84f8497925771789e04ce298), [`50ff284`](https://github.com/QwikDev/qwik/commit/50ff284d22f62a0fb5a67c907e6340a2b49a0e9b)]:
  - @qwik.dev/core@2.0.0-beta.44

## 2.0.0-beta.43

### Patch Changes

- 🐞🩹 redirect prerendered routes to the configured slash form (by [@wmertens](https://github.com/wmertens) in [#8973](https://github.com/QwikDev/qwik/pull/8973))

- 🐞🩹 avoid duplicate loader fetches during SPA navigation (by [@Varixo](https://github.com/Varixo) in [#8982](https://github.com/QwikDev/qwik/pull/8982))

- 🐞🩹 fail the SSG route when an `<ErrorBoundary>` catches instead of baking the fallback at 200 (by [@maiieul](https://github.com/maiieul) in [#8978](https://github.com/QwikDev/qwik/pull/8978))

- 🐞🩹 serve wasm files with the correct content type (by [@NiltonCadamuro](https://github.com/NiltonCadamuro) in [#8972](https://github.com/QwikDev/qwik/pull/8972))

- Updated dependencies [[`7ddca83`](https://github.com/QwikDev/qwik/commit/7ddca83ef78fa1b46ed3d747c1be5515617a3137), [`f2db108`](https://github.com/QwikDev/qwik/commit/f2db108d91938ad604769330ff1ff7466dab6c85), [`aec4012`](https://github.com/QwikDev/qwik/commit/aec401259f1cb44fa21a892281642b4ff5408c00), [`1ecc815`](https://github.com/QwikDev/qwik/commit/1ecc815d368f34056b2c5d3491d31f05b84d18c4)]:
  - @qwik.dev/core@2.0.0-beta.43

## 2.0.0-beta.42

### Major Changes

- ✨ `<ErrorBoundary>` moves to `@qwik.dev/core` behind the experimental `errorBoundary` flag and `useErrorBoundary()` is removed. `fallback$` receives `(error, reset)`, `onError$` reports caught errors, and production redacts server-origin errors to a generic message + digest while client-origin errors render as thrown. (by [@maiieul](https://github.com/maiieul) in [#8745](https://github.com/QwikDev/qwik/pull/8745))

### Patch Changes

- ✨ `renderToStream` reports a pre-flush `<ErrorBoundary>` catch via `onBeforeFirstFlush`; the router sends `Cache-Control: no-store` for those pages and for error documents. (by [@maiieul](https://github.com/maiieul) in [#8745](https://github.com/QwikDev/qwik/pull/8745))

- Updated dependencies [[`e29c4d8`](https://github.com/QwikDev/qwik/commit/e29c4d8476154aa5c0f2282cc4c685436c69fd30), [`2fb7a08`](https://github.com/QwikDev/qwik/commit/2fb7a08d1662c7a5f1a413b6836e741322ab35f7), [`9ccb82a`](https://github.com/QwikDev/qwik/commit/9ccb82a033e552052f5b77d5a36e10e4300b0164), [`50c9666`](https://github.com/QwikDev/qwik/commit/50c9666e28b761fb85060ce0a02ce880a461ee98), [`15de952`](https://github.com/QwikDev/qwik/commit/15de952ee4cd454e2c433df74ff0cfa20bc3ebc6)]:
  - @qwik.dev/core@2.0.0-beta.42

## 2.0.0-beta.41

### Patch Changes

- 🐞🩹 preserve route loader mappings for long windows paths (by [@Varixo](https://github.com/Varixo) in [#8939](https://github.com/QwikDev/qwik/pull/8939))

- 🐞🩹 drop the `./service-worker` export — it pointed at a file the package doesn't ship, and `setupServiceWorker` is a no-op in v2 anyway (by [@ixcans](https://github.com/ixcans) in [#8963](https://github.com/QwikDev/qwik/pull/8963))

- 🐞🩹 prerendered pages without a trailing slash now redirect instead of returning 404 (by [@maiieul](https://github.com/maiieul) in [#8960](https://github.com/QwikDev/qwik/pull/8960))

- 🐞🩹 preserve bodyless Cloudflare responses (by [@Fnine59](https://github.com/Fnine59) in [#8949](https://github.com/QwikDev/qwik/pull/8949))

- 🐞🩹 preserve document head after client head errors (by [@Fnine59](https://github.com/Fnine59) in [#8938](https://github.com/QwikDev/qwik/pull/8938))

- `zod$` now detects schemas via `z.ZodType` instead of the zod-3-only `z.Schema` alias, fixing a server-side TypeError (and 500s on every zod$ action) when the router resolves zod 4 in hoisted installs. (by [@blakeley](https://github.com/blakeley) in [#8898](https://github.com/QwikDev/qwik/pull/8898))

- 🐞🩹 preserve no-trailing-slash static routes (by [@ShiroKSH](https://github.com/ShiroKSH) in [#8902](https://github.com/QwikDev/qwik/pull/8902))

- 🐞🩹 preserve route params on loaders using a `search` filter (by [@tidiview](https://github.com/tidiview) in [#8965](https://github.com/QwikDev/qwik/pull/8965))

- 🐞🩹 HEAD requests for prerendered pages returned 404 instead of the page headers (by [@maiieul](https://github.com/maiieul) in [#8960](https://github.com/QwikDev/qwik/pull/8960))

- 🐞🩹 refresh wrapped route loader data after SPA navigation (by [@Varixo](https://github.com/Varixo) in [#8948](https://github.com/QwikDev/qwik/pull/8948))

- Updated dependencies [[`fcced61`](https://github.com/QwikDev/qwik/commit/fcced613a9c0277203b13c2e32a815f02d4ff6cd), [`870529c`](https://github.com/QwikDev/qwik/commit/870529c8194c40fee6a35a5723e0c9171ec5f60d), [`f513eda`](https://github.com/QwikDev/qwik/commit/f513eda07a639399fff044f88607a71670e94d14), [`e4ae649`](https://github.com/QwikDev/qwik/commit/e4ae649364ab3fc7d1fc5f8e98808c5993b4f140)]:
  - @qwik.dev/core@2.0.0-beta.41

## 2.0.0-beta.40

### Major Changes

- ✨ require Vite 8 and Rolldown. `manualChunks` is no longer supported because Qwik needs Rollup's `outputOpts.manualChunks.onlyExplicitManualChunks` which does not exist in Rolldown's `manualChunks` compatibility API. The qwikVite plugin now relies on Rolldown's equivalent `outputOpts.codeSplitting.includeDependenciesRecursively`. If you used Rollup's `manualChunks`, you need to update your code to Rolldown's `outputOpts.codeSplitting.groups` instead. (by [@maiieul](https://github.com/maiieul) in [#8909](https://github.com/QwikDev/qwik/pull/8909))

### Patch Changes

- Updated dependencies [[`7fa1f70`](https://github.com/QwikDev/qwik/commit/7fa1f7060eb3ee0b8841c85a9101d002c7328d92)]:
  - @qwik.dev/core@2.0.0-beta.40

## 2.0.0-beta.39

### Major Changes

- ✨ routeLoader$ caching is controlled by the new `cacheControl` option, replacing `expires`/`poll` (by [@wmertens](https://github.com/wmertens) in [#8904](https://github.com/QwikDev/qwik/pull/8904))

### Minor Changes

- ✨ loaders re-fetch on every navigation via the browser cache, and unchanged responses no longer rerender (by [@wmertens](https://github.com/wmertens) in [#8904](https://github.com/QwikDev/qwik/pull/8904))

### Patch Changes

- 🐞🩹 preserve search params when submitting route actions (by [@Varixo](https://github.com/Varixo) in [#8846](https://github.com/QwikDev/qwik/pull/8846))

- 🐞🩹 enforce blocking loader guards for q-loader requests. (by [@Varixo](https://github.com/Varixo) in [#8852](https://github.com/QwikDev/qwik/pull/8852))

- 🐞🩹 prevent action query parameter pollution (by [@Varixo](https://github.com/Varixo) in [#8862](https://github.com/QwikDev/qwik/pull/8862))

- 🐞🩹 prevent error pages from exposing route data (by [@Varixo](https://github.com/Varixo) in [#8858](https://github.com/QwikDev/qwik/pull/8858))

- 🐞🩹 resolves virtual image modules on hmr or client-side navigation. (by [@saboooor](https://github.com/saboooor) in [#8864](https://github.com/QwikDev/qwik/pull/8864))

- 🐞🩹 avoid eager container resume for capture-free sibling handlers (by [@Varixo](https://github.com/Varixo) in [#8919](https://github.com/QwikDev/qwik/pull/8919))

- 🐞🩹 `<Link />` data prefetch doesn't fetch already present and still valid loader data (by [@wmertens](https://github.com/wmertens) in [#8870](https://github.com/QwikDev/qwik/pull/8870))

- 🐞🩹 scope cached loader request state to loader paths. (by [@Varixo](https://github.com/Varixo) in [#8856](https://github.com/QwikDev/qwik/pull/8856))

- 🐞🩹 isolate server function requests from route middleware. (by [@Varixo](https://github.com/Varixo) in [#8853](https://github.com/QwikDev/qwik/pull/8853))

- 🐞🩹 ignore strict loader route hints outside dev mode. (by [@Varixo](https://github.com/Varixo) in [#8850](https://github.com/QwikDev/qwik/pull/8850))

- Updated dependencies [[`ab4874d`](https://github.com/QwikDev/qwik/commit/ab4874d4cd04ab69bcfd7c79e48f5aa04e6f5542), [`dfe3f66`](https://github.com/QwikDev/qwik/commit/dfe3f66c0fe1477e87390402cee7d77f18241795), [`fc8037b`](https://github.com/QwikDev/qwik/commit/fc8037ba9ce4efbfa3bb769b358f15c9b1ab06b9), [`afbdb6b`](https://github.com/QwikDev/qwik/commit/afbdb6b9c0546d6083bccedcb4f1aaa9055c21f0), [`8d9ac4c`](https://github.com/QwikDev/qwik/commit/8d9ac4cfe5e3ec058cf3aee6f6bd8ba27fffc31d), [`3818442`](https://github.com/QwikDev/qwik/commit/3818442ba7abbae148017af2b267d3b62513bd57), [`cf694e5`](https://github.com/QwikDev/qwik/commit/cf694e5413f897852468b09cbad708ae1436789f), [`cbbfaed`](https://github.com/QwikDev/qwik/commit/cbbfaed0a60c6d4730ad2e1cc9b0a8708c9c6503), [`ce80852`](https://github.com/QwikDev/qwik/commit/ce808523c93e970480bc80916f544f780e1be156), [`e4851c5`](https://github.com/QwikDev/qwik/commit/e4851c5f67bb64330f147719637a51eba2bde630), [`53231e8`](https://github.com/QwikDev/qwik/commit/53231e8cc638346c303c48f0ccb7807a81b09530), [`87e4382`](https://github.com/QwikDev/qwik/commit/87e4382f200aee942600c151811b87375f14c94f), [`10d3b57`](https://github.com/QwikDev/qwik/commit/10d3b57badcdc8c097b21a9ff4d60b02fe8767f7), [`e0b6229`](https://github.com/QwikDev/qwik/commit/e0b62293724db4e9cba2bbcd8c85a5fab5509b8f), [`65661bf`](https://github.com/QwikDev/qwik/commit/65661bf49bcf419c4f8fdd43520b2f8c06dcdd73), [`c31d772`](https://github.com/QwikDev/qwik/commit/c31d772fb6123f5488976f2d574adea988a8c4e0), [`265803d`](https://github.com/QwikDev/qwik/commit/265803d43ec4f7c9ae60f1ebc405fdab5035cd2b)]:
  - @qwik.dev/core@2.0.0-beta.39

## 2.0.0-beta.38

### Major Changes

- BREAKING: 404.tsx and error.tsx now render inside their layouts (with `@layout`/`!` modifiers), a route miss resolves the nearest 404.tsx, and the 404 page is prerendered for static hosts. Rename `404.tsx` to `404!.tsx` if you do not want to add the layout. (by [@briancarbone](https://github.com/briancarbone) in [#8762](https://github.com/QwikDev/qwik/pull/8762))

- BREAKING: SPA view transitions are now opt-in; set `viewTransition={true}` on `QwikRouterProvider` to re-enable them. (by [@maiieul](https://github.com/maiieul) in [#8778](https://github.com/QwikDev/qwik/pull/8778))

- ✨ relocate built assets with output.assetFileNames; remove build.assetsDir handling (by [@maiieul](https://github.com/maiieul) in [#8817](https://github.com/QwikDev/qwik/pull/8817))

- ✨ rename the `Link` `prefetchBundle` prop to `prefetchBundles` (by [@maiieul](https://github.com/maiieul) in [#8828](https://github.com/QwikDev/qwik/pull/8828))

### Minor Changes

- feat(router): automatically omit fully-prerendered, server-free routes from the production SSR route plan so their chunks tree-shake out of size-capped server bundles. (by [@briancarbone](https://github.com/briancarbone) in [#8742](https://github.com/QwikDev/qwik/pull/8742))

- ✨ route loaders gain a `blockSSR` option (default `true`); set `blockSSR: false` to run a loader in the background without blocking SSR (experimental, requires the `blockSSR` feature flag) (by [@wmertens](https://github.com/wmertens) in [#8793](https://github.com/QwikDev/qwik/pull/8793))

- ✨ returning `ev.redirect()`, `ev.error()` or `ev.rewrite()` from a loader, action, request handler or server function now behaves the same as throwing them (by [@wmertens](https://github.com/wmertens) in [#8775](https://github.com/QwikDev/qwik/pull/8775))

- feat(router): add an `exclude` option to `rewriteRoutes` to skip generating localized routes for matching path patterns. (by [@briancarbone](https://github.com/briancarbone) in [#8751](https://github.com/QwikDev/qwik/pull/8751))

- ✨ render SSG in a dedicated Vite build environment, so prerendered route code stays out of the deployed server bundle (by [@briancarbone](https://github.com/briancarbone) in [#8760](https://github.com/QwikDev/qwik/pull/8760))

  SSG now runs from the `buildApp` step of the Vite builder. The Qwik CLI and adapters already build via `createBuilder().buildApp()`, so they need no change. Code that prerenders by calling Vite's programmatic `build()` directly must switch to `builder.buildApp()`, otherwise the SSG step is silently skipped.

- ✨ add configurable server request body limits (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

### Patch Changes

- 🐞🩹 render navigation state before loading the next route (by [@Varixo](https://github.com/Varixo) in [#8821](https://github.com/QwikDev/qwik/pull/8821))

- 🐞🩹 prerendered routes are now correctly excluded from the server route plan (by [@briancarbone](https://github.com/briancarbone) in [#8759](https://github.com/QwikDev/qwik/pull/8759))

- fix(router): honor the `routeLoader$` `id` option so loaders created through a shared wrapper (which share one optimizer-assigned QRL hash) get distinct ids instead of all but the first being silently deduped in `getModuleRouteLoaders`. A dev-mode warning is now logged when two distinct loaders share an id. (by [@maiieul](https://github.com/maiieul) in [#8749](https://github.com/QwikDev/qwik/pull/8749))

- 🐞🩹 prevent cold dev route loader requests from failing during SPA navigation (by [@Varixo](https://github.com/Varixo) in [#8787](https://github.com/QwikDev/qwik/pull/8787))

- 🐞🩹 keep expiring loader responses private by default (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 action redirects work again (by [@wmertens](https://github.com/wmertens) in [#8780](https://github.com/QwikDev/qwik/pull/8780))

- 🐞🩹 resolve image jsx imports with extra query parameters. (by [@Varixo](https://github.com/Varixo) in [#8753](https://github.com/QwikDev/qwik/pull/8753))

- 🐞🩹 avoid prefetching loader data already fetched by route loaders (by [@wmertens](https://github.com/wmertens) in [#8836](https://github.com/QwikDev/qwik/pull/8836))

- 🐞🩹 keep Azure response collection work proportional to output size (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 keep deeply nested form parsing work proportional (by [@Varixo](https://github.com/Varixo) in [#8839](https://github.com/QwikDev/qwik/pull/8839))

- 🐞🩹 ensure SPA navigation correctly refreshes route loader data for catch-all routes, including when loader data is shared through context (by [@Varixo](https://github.com/Varixo) in [#8748](https://github.com/QwikDev/qwik/pull/8748))

- 🐞🩹 routeLoader$ fail() now sets the loader value to { failed } instead of throwing an error, as it was before. (by [@wmertens](https://github.com/wmertens) in [#8756](https://github.com/QwikDev/qwik/pull/8756))

- 🐞🩹 prerendered route loaders no longer 404 when the client and server are built as separate processes (by [@briancarbone](https://github.com/briancarbone) in [#8760](https://github.com/QwikDev/qwik/pull/8760))

- 🐞🩹 route loader no longer resolves to undefined on the first dev SPA navigation (by [@briancarbone](https://github.com/briancarbone) in [#8770](https://github.com/QwikDev/qwik/pull/8770))

- 🐞🩹 `routeLoader$` not re-running during SPA navigation between URLs that match the same catchall route (by [@Varixo](https://github.com/Varixo) in [#8730](https://github.com/QwikDev/qwik/pull/8730))

- 🐞🩹 prefix dev CSS and HMR URLs with Vite base (by [@Varixo](https://github.com/Varixo) in [#8837](https://github.com/QwikDev/qwik/pull/8837))

- 🐞🩹 refetch re-exported route loaders after navigation (by [@wmertens](https://github.com/wmertens) in [#8792](https://github.com/QwikDev/qwik/pull/8792))

- 🐞🩹 route action type allows `invalidate` without validators (by [@wmertens](https://github.com/wmertens) in [#8807](https://github.com/QwikDev/qwik/pull/8807))

- 🐞🩹 preserve scroll after spa action submits (by [@Varixo](https://github.com/Varixo) in [#8797](https://github.com/QwikDev/qwik/pull/8797))

- 🐞🩹 hot-reload route-imported CSS in dev without a server restart (by [@briancarbone](https://github.com/briancarbone) in [#8725](https://github.com/QwikDev/qwik/pull/8725))

- 🐞🩹 streaming server$ no longer crashes the Bun server on client disconnect (by [@aggyomfg](https://github.com/aggyomfg) in [#8798](https://github.com/QwikDev/qwik/pull/8798))

- 🐞🩹 register aliased server functions used only in client code like visible tasks (by [@Varixo](https://github.com/Varixo) in [#8818](https://github.com/QwikDev/qwik/pull/8818))

- 🐞🩹 adapter post-build runs with ssg disabled, and the ssg build skips minify/sourcemaps (by [@wmertens](https://github.com/wmertens) in [#8806](https://github.com/QwikDev/qwik/pull/8806))

- 🐞🩹 the ssg build no longer bundles the unused deploy server entry (by [@wmertens](https://github.com/wmertens) in [#8806](https://github.com/QwikDev/qwik/pull/8806))

- 🐞🩹 a prerendered route's loader with no static sidecar now falls through to SSR instead of failing as a missing static asset (by [@briancarbone](https://github.com/briancarbone) in [#8760](https://github.com/QwikDev/qwik/pull/8760))

- 🐞🩹 preserve strict loader URL isolation during route resolution (by [@wmertens](https://github.com/wmertens) in [#8836](https://github.com/QwikDev/qwik/pull/8836))

- 🐞🩹 ensure dev SPA navigation loads route loader data correctly for catch-all and base-prefixed routes (by [@Varixo](https://github.com/Varixo) in [#8805](https://github.com/QwikDev/qwik/pull/8805))

- Updated dependencies [[`96fe9e1`](https://github.com/QwikDev/qwik/commit/96fe9e1ab0364a335eb6c73f29c52c7919222045), [`b0bdbf3`](https://github.com/QwikDev/qwik/commit/b0bdbf39b06f1319e65bd2d1927404eac52d02d6), [`77ae28f`](https://github.com/QwikDev/qwik/commit/77ae28fc2c489ae189627d7a8f16b6af55577318), [`dbdf85f`](https://github.com/QwikDev/qwik/commit/dbdf85f43e387cdc22c36ce37a7364af5935139e), [`570aec5`](https://github.com/QwikDev/qwik/commit/570aec54af282e4082eb48898fa5d79e236157a4), [`b5a74df`](https://github.com/QwikDev/qwik/commit/b5a74df3364a8eaca6dcda9a911b07da7d318e5c), [`3672ae5`](https://github.com/QwikDev/qwik/commit/3672ae5684d50ecaeea6e41a77d9c54b8a9abf74), [`2e2a913`](https://github.com/QwikDev/qwik/commit/2e2a913b9f2e41a7fe0ece00b23f5583579dfd62), [`1921d7a`](https://github.com/QwikDev/qwik/commit/1921d7aab649dadb9983219f1ea2a82ef6f8854f), [`8e75051`](https://github.com/QwikDev/qwik/commit/8e75051373365379c3d60e62962e8cf58efa7bc2), [`e28ae7c`](https://github.com/QwikDev/qwik/commit/e28ae7cf6f42b15b3bb17986c1cd7d7ffd91adee), [`3710734`](https://github.com/QwikDev/qwik/commit/371073430d82ee63e5e7ea45099d8982d4b0ce62), [`e9d5d98`](https://github.com/QwikDev/qwik/commit/e9d5d987e31a94dc485270c57a17ffcba4d77cb6), [`12387da`](https://github.com/QwikDev/qwik/commit/12387daadac9e4500d3ecd30337cfe6efa1d2958), [`e70b299`](https://github.com/QwikDev/qwik/commit/e70b2990e0d2d790330c2f9f09cec1c976b8a9cc), [`9fd1303`](https://github.com/QwikDev/qwik/commit/9fd13034deb207dac109892d26a4721ae84914a9), [`bed0127`](https://github.com/QwikDev/qwik/commit/bed01275184b3c4c0cd5b2cc371bb8edfb8e8994), [`1da9aa6`](https://github.com/QwikDev/qwik/commit/1da9aa6922bd6f8d2a55880aca96e44195e26351), [`f9a0e83`](https://github.com/QwikDev/qwik/commit/f9a0e8341aaf97050938d0ba902ff50e1daf6a18), [`2a47192`](https://github.com/QwikDev/qwik/commit/2a4719239b12e208d02d47e65d460330493c3997), [`3a0df67`](https://github.com/QwikDev/qwik/commit/3a0df6762362ed51e360d0d01d6ec6e669c22b18), [`ee013ae`](https://github.com/QwikDev/qwik/commit/ee013ae349671a7801e29efbcce248c026cb949f), [`d3b6678`](https://github.com/QwikDev/qwik/commit/d3b6678e20e4c7686f06d9bc29d53f50d78e703f), [`885367a`](https://github.com/QwikDev/qwik/commit/885367a31146c6c79c60b908b9eaa755375749a7), [`8fc5762`](https://github.com/QwikDev/qwik/commit/8fc576269a4c3fb77026bcbdf589f2cdc329ee9c), [`03fae8a`](https://github.com/QwikDev/qwik/commit/03fae8a49437d96b7ad7883750307ec7499a18ea), [`fd9f197`](https://github.com/QwikDev/qwik/commit/fd9f197c2774fbad8adb2b007dfa46a0b4698533), [`4917019`](https://github.com/QwikDev/qwik/commit/491701965da5d529d9a6b26686c7fff43529c1ed), [`abaae23`](https://github.com/QwikDev/qwik/commit/abaae232518707219a69e1247a6400cf569f5dd7), [`15ea2d8`](https://github.com/QwikDev/qwik/commit/15ea2d88f0cae45e81f5b1dea231b5f7349da28d)]:
  - @qwik.dev/core@2.0.0-beta.38

## 2.0.0-beta.37

### Major Changes

- BREAKING: Route loaders are now AsyncSignals. This means that `value.failed` is no longer used to indicate a loader failure. Instead, if a loader fails, the error will be stored in `error`, and reading `value` will throw that error. (by [@wmertens](https://github.com/wmertens) in [#8501](https://github.com/QwikDev/qwik/pull/8501))

  This also means that you can now pass `expires`, `poll`, and `allowStale` options to route loaders. See the documentation for more details on these options and how to use them.

- BREAKING: `routeLoader$` cannot read action state any more, so that they are cacheable and predictable. All use cases can be achieved in other ways, like reading the action signal directly in the component or having the loader read from URL-derived state that the action updates. (by [@wmertens](https://github.com/wmertens) in [#8501](https://github.com/QwikDev/qwik/pull/8501))

- BREAKING: Qwik Router no longer retrieves `q-data.json` files on every SPA navigation. You can remove any caching rules for these. (by [@wmertens](https://github.com/wmertens) in [#8501](https://github.com/QwikDev/qwik/pull/8501))

  Instead, Qwik Router now retrieves `q-loader-${hash}.${manifestHash}.json` for RouteLoader data. You can specify expiry for each RouteLoader individually, and it is automatically used to set browser caching headers. The `manifestHash` ensures that when you build a new version of your app, the old cached data will be invalidated and the new data will be fetched.

  The default expiry for RouteLoader data is 2 minutes, so that prefetching and caching of RouteLoader data is useful. You control this with the `expiry` option on each RouteLoader, and you can set it to `0` to disable caching.

  Furthermore, any RouteLoader that has `expiry: 0` will be generated as a file during SSG, which allows SPA navigation to work even without a server.

  Note: Be careful with caching for RouteLoaders that return user-specific data, especially regarding logout and CDN caching. Use low expiry times for these and use `eTag` to still allow caching benefits.

- BREAKING: `cacheKey` functions now get `(requestEv: RequestEvent, eTag: string)` as arguments, instead of `(status: number, eTag: string, pathname: string)` (by [@wmertens](https://github.com/wmertens) in [#8699](https://github.com/QwikDev/qwik/pull/8699))

### Minor Changes

- 🐞🩹 Route loaders now redirect in their JSON response instead of using HTTP redirect (by [@wmertens](https://github.com/wmertens) in [#8501](https://github.com/QwikDev/qwik/pull/8501))

- ✨ route loaders now accept `eTag` to shortcut data retrieval when the data has not changed. See the documentation for more details on this option and how to use it. (by [@wmertens](https://github.com/wmertens) in [#8501](https://github.com/QwikDev/qwik/pull/8501))

- ✨ Routeloaders now support a `cacheKey` and `eTag` property, similar to SSR `pageConfig`. The only difference is that the full value is known before sending, so cached entries generate an ETag before returning the initial request instead of after rendering as with SSR. (by [@wmertens](https://github.com/wmertens) in [#8699](https://github.com/QwikDev/qwik/pull/8699))

- ✨ When `routeConfig` provides a `cacheKey` but no `eTag`, SSR will determine an ETag value by hashing the rendered output. When the cache entry is later retrieved, the ETag is provided to the client and later requests can use the ETag for conditional requests. (by [@wmertens](https://github.com/wmertens) in [#8699](https://github.com/QwikDev/qwik/pull/8699))

- ✨ route loaders now accept `search` to only allow certain query parameters to trigger the loader. This means that random search parameters won't cause the loader to re-run. If you do not pass `search`, then all search parameters will be passed to the loader and will trigger it when they change. (by [@wmertens](https://github.com/wmertens) in [#8501](https://github.com/QwikDev/qwik/pull/8501))

  However, `qwikRouter` now has the option `strictLoaders` which is `true` by default, which means that if you do not specify `search` for a loader, then it will not receive any search parameters and will not re-run when the search parameters change.

### Patch Changes

- fix(router): Update route loader metadata in the dev route trie when route source files change. (by [@wmertens](https://github.com/wmertens) in [#8501](https://github.com/QwikDev/qwik/pull/8501))

- ✨ expose `RequestEvent.internalRequest` for framework-internal JSON requests. (by [@wmertens](https://github.com/wmertens) in [#8698](https://github.com/QwikDev/qwik/pull/8698))

- fix(router): run q-loader requests through the full page middleware chain and handle unfollowed HTTP redirects. (by [@wmertens](https://github.com/wmertens) in [#8698](https://github.com/QwikDev/qwik/pull/8698))

- fix(router): fetch non-serialized route loader data after resume (by [@Varixo](https://github.com/Varixo) in [#8706](https://github.com/QwikDev/qwik/pull/8706))

- 🐞🩹 don't run middleware defined in index.\* for a routeloader on the same path, unless the routeloader is defined in index (by [@wmertens](https://github.com/wmertens) in [#8697](https://github.com/QwikDev/qwik/pull/8697))

- 🐞🩹 fix "assignment to constant variable" errors when route loaders cache filtered search state across SPA navigations (by [@Varixo](https://github.com/Varixo) in [#8709](https://github.com/QwikDev/qwik/pull/8709))

- Updated dependencies [[`d4f40ac`](https://github.com/QwikDev/qwik/commit/d4f40acdcbd437095c34255e878338f1e88f207b), [`a8509c1`](https://github.com/QwikDev/qwik/commit/a8509c1c312a3c9c9434b4050650970807ca38e0), [`9ff0dd4`](https://github.com/QwikDev/qwik/commit/9ff0dd4351154098ae098358089a510ed2e0d770), [`3dcb29b`](https://github.com/QwikDev/qwik/commit/3dcb29b803acb9de1d124fb1ac685b68d647be6c)]:
  - @qwik.dev/core@2.0.0-beta.37

## 2.0.0-beta.36

### Minor Changes

- ✨ make `usePreventNavigate$` and `request.rewrite()` stable by removing their experimental feature flags. (by [@Varixo](https://github.com/Varixo) in [#8631](https://github.com/QwikDev/qwik/pull/8631))

### Patch Changes

- fix(router): SSG builds with edge/worker adapters no longer crash on Rollup (by [@maiieul](https://github.com/maiieul) in [#8673](https://github.com/QwikDev/qwik/pull/8673))

- Updated dependencies [[`f58ad60`](https://github.com/QwikDev/qwik/commit/f58ad60517d41e6886a952e0e52c2219bc64fec8), [`85905cf`](https://github.com/QwikDev/qwik/commit/85905cf2f08bc7b633eb2b376831e0180715dbef), [`612b3bd`](https://github.com/QwikDev/qwik/commit/612b3bd645b065eaf1469416c9096b44ae2daebb), [`d7d965d`](https://github.com/QwikDev/qwik/commit/d7d965d31e58dffd22d17e938847f7fb064e4cbc), [`b9cd8fa`](https://github.com/QwikDev/qwik/commit/b9cd8fa3def420b878023cb7d7ba2e840aa3d467), [`93cdfe5`](https://github.com/QwikDev/qwik/commit/93cdfe5e5d0c095197354ebaf69560dbfd46b9b1), [`bdbd076`](https://github.com/QwikDev/qwik/commit/bdbd07647760a230015a0fe3842b4a00e1a12094), [`5098ffa`](https://github.com/QwikDev/qwik/commit/5098ffa3899418570f7ceb18b27f6b38f22812db), [`6e00744`](https://github.com/QwikDev/qwik/commit/6e00744fb604943ee15930b57960954e74000299), [`ce6a45e`](https://github.com/QwikDev/qwik/commit/ce6a45e8908645a6ce0be3faa260824ae26c0fb7), [`137c075`](https://github.com/QwikDev/qwik/commit/137c0753547fb768524e00a19e972545b988d55c), [`5fd7174`](https://github.com/QwikDev/qwik/commit/5fd71742091c703d37c786a3650705a4d0af7221), [`23af20e`](https://github.com/QwikDev/qwik/commit/23af20e3662b060b2210eb8efa3d5857b9c752a9), [`42104ec`](https://github.com/QwikDev/qwik/commit/42104ec3d184955ea8f1299df3df20a3d754334f), [`0b52ad2`](https://github.com/QwikDev/qwik/commit/0b52ad2ec06d89779caabd9726eaa80118f08b1b)]:
  - @qwik.dev/core@2.0.0-beta.36

## 2.0.0-beta.35

### Minor Changes

- ✨ add worker$ support running heavy work in Web Workers (by [@Varixo](https://github.com/Varixo) in [#8572](https://github.com/QwikDev/qwik/pull/8572))

### Patch Changes

- fix(router): Node SSR no longer hangs when using `compression` (or other middleware that wraps `res.write` / `res.end`). (by [@maiieul](https://github.com/maiieul) in [#8620](https://github.com/QwikDev/qwik/pull/8620))

- 🐞🩹 handle aborted Node response streams without crashing and resolve the Node response stream contract (by [@Varixo](https://github.com/Varixo) in [#8613](https://github.com/QwikDev/qwik/pull/8613))

- fix(router): The Vite dev won't crash anymore when `src/entry.ssr` is missing (e.g. in monorepos) (by [@maiieul](https://github.com/maiieul) in [#8601](https://github.com/QwikDev/qwik/pull/8601))

- 🐞🩹 handle callback-only response end in Vite HTML transform (by [@Varixo](https://github.com/Varixo) in [#8597](https://github.com/QwikDev/qwik/pull/8597))

- Updated dependencies [[`8fdf639`](https://github.com/QwikDev/qwik/commit/8fdf6393312a10407db8d9a0b0199d77e2a208c7), [`8dbdc12`](https://github.com/QwikDev/qwik/commit/8dbdc1253d7ab4fe9bcef520d79b1c85aac3b372), [`b6f7556`](https://github.com/QwikDev/qwik/commit/b6f755677abc91b4a873afa2b50930d4354ecee9), [`5cb730f`](https://github.com/QwikDev/qwik/commit/5cb730f56b2500fca0c0acd06249f8b1f4612f40), [`c5f5bb0`](https://github.com/QwikDev/qwik/commit/c5f5bb0c89037848db7c7aee90e0d6daf2f97d3e), [`dc9a8e8`](https://github.com/QwikDev/qwik/commit/dc9a8e8ba830663c5b4ef1297079a976d8b258c6), [`ea33c02`](https://github.com/QwikDev/qwik/commit/ea33c02d179a52e438446ad3d511c1e77e45fa79), [`b90aa3f`](https://github.com/QwikDev/qwik/commit/b90aa3fa64464fda83b790f5f8f122a2a8e7ea5b), [`a8e3dc0`](https://github.com/QwikDev/qwik/commit/a8e3dc0694954aee6d9348b85a5c6cbb9b05b71d), [`5fd8f65`](https://github.com/QwikDev/qwik/commit/5fd8f65c5c7999785304580a92f7bfc7b57a9e68)]:
  - @qwik.dev/core@2.0.0-beta.35

## 2.0.0-beta.34

### Patch Changes

- fix(core): Q3 error "Only primitive and object literals can be serialized" no longer throws for route loaders and actions. (by [@maiieul](https://github.com/maiieul) in [#8592](https://github.com/QwikDev/qwik/pull/8592))

  fix(router): `QwikRouterMockProvider`'s `loaders` mocks stopped working due to a V2 refactor. They now properly mimick V2's implementation and work as expected.

- Updated dependencies [[`bbc7916`](https://github.com/QwikDev/qwik/commit/bbc79162eb9c0ecbd0a066a7ef440ee5a8a27c43)]:
  - @qwik.dev/core@2.0.0-beta.34

## 2.0.0-beta.33

### Minor Changes

- ✨ add configurable Link component prefetch data strategies (by [@Varixo](https://github.com/Varixo) in [#8548](https://github.com/QwikDev/qwik/pull/8548))

### Patch Changes

- 🐞🩹 Node SSR streaming to honor downstream backpressure (by [@Varixo](https://github.com/Varixo) in [#8557](https://github.com/QwikDev/qwik/pull/8557))

- Updated dependencies [[`1d532e2`](https://github.com/QwikDev/qwik/commit/1d532e2e34cda06c0edde5a0609f5ab1f873b811), [`3755593`](https://github.com/QwikDev/qwik/commit/375559368bb849d460d044c1bb9a3bafa8d38c94), [`ae7e595`](https://github.com/QwikDev/qwik/commit/ae7e595bae8383bf46a20cf6fa92356698c7abf2), [`dbb1541`](https://github.com/QwikDev/qwik/commit/dbb154108c5279f68b48dc02aab762cd51fc787d)]:
  - @qwik.dev/core@2.0.0-beta.33

## 2.0.0-beta.32

### Minor Changes

- ✨ the `notFound` exports of the router factory functions no longer do anything, because the `router` exports handle not-found routes. (by [@wmertens](https://github.com/wmertens) in [#8534](https://github.com/QwikDev/qwik/pull/8534))

### Patch Changes

- 🐞🩹 intermittent Deno build failure in apps that use async tasks (by [@Varixo](https://github.com/Varixo) in [#8550](https://github.com/QwikDev/qwik/pull/8550))

- 🐞🩹 fix an SPA routing bug where using browser back/forward after a manual refresh could change the URL without rerendering the page (by [@Varixo](https://github.com/Varixo) in [#8544](https://github.com/QwikDev/qwik/pull/8544))

- 🐞🩹 image imports `foo.png?jsx` are now more robust (by [@wmertens](https://github.com/wmertens) in [#8533](https://github.com/QwikDev/qwik/pull/8533))

- Updated dependencies [[`ccb7579`](https://github.com/QwikDev/qwik/commit/ccb7579d4db0d63c106ed3f5e221fd52dbab6c92), [`06d82e0`](https://github.com/QwikDev/qwik/commit/06d82e0d657f56e4d767bbcc0aab3dacf9be50ba), [`7ae409d`](https://github.com/QwikDev/qwik/commit/7ae409deb7432f800c1a33206108e059cc4af1dd), [`e3eaa4e`](https://github.com/QwikDev/qwik/commit/e3eaa4efbd8afba3f5541f772ecd63ec9775d8a6), [`7ae409d`](https://github.com/QwikDev/qwik/commit/7ae409deb7432f800c1a33206108e059cc4af1dd), [`06d82e0`](https://github.com/QwikDev/qwik/commit/06d82e0d657f56e4d767bbcc0aab3dacf9be50ba), [`d4def9d`](https://github.com/QwikDev/qwik/commit/d4def9de48174787d9944a161cb6a9627764c714), [`fe3c4e2`](https://github.com/QwikDev/qwik/commit/fe3c4e23a1bf6e12842ad88f6392f3d62a5db80b)]:
  - @qwik.dev/core@2.0.0-beta.32

## 2.0.0-beta.31

### Minor Changes

- ✨ `documentHead` now includes the manifest hash, which can be used for cache busting or eTag generation. (by [@wmertens](https://github.com/wmertens) in [#8503](https://github.com/QwikDev/qwik/pull/8503))

### Patch Changes

- 🐞🩹 Some smaller fixes to the router: (by [@wmertens](https://github.com/wmertens) in [#8503](https://github.com/QwikDev/qwik/pull/8503))
  - prevent crashing due to container missing during navigation
  - don't append `/` to paths that are not known
  - remove `qwikRouterConfig` from router creation, it's entirely internally managed

- Updated dependencies [[`dabcbdf`](https://github.com/QwikDev/qwik/commit/dabcbdfd4c060e1b561af67c6b030e6e06f30d1a), [`cf1544f`](https://github.com/QwikDev/qwik/commit/cf1544f6cd46cc16d76a07be45dfd70b79160b3e), [`c491ceb`](https://github.com/QwikDev/qwik/commit/c491ceba151b7356e936acd6566daa9a19916d56), [`74fdc9d`](https://github.com/QwikDev/qwik/commit/74fdc9d935520455974a4e13beeae1ab11a48629), [`60b52cd`](https://github.com/QwikDev/qwik/commit/60b52cd0d63405d79c62d6016ba888cddca86cde), [`251e213`](https://github.com/QwikDev/qwik/commit/251e213dae1206c00b54375aa04297d1d15f9bbb)]:
  - @qwik.dev/core@2.0.0-beta.31

## 2.0.0-beta.30

### Patch Changes

- 🐞🩹 SPA navigation should not be skipped on webkit engine (by [@Varixo](https://github.com/Varixo) in [#8446](https://github.com/QwikDev/qwik/pull/8446))

- Updated dependencies [[`8100990`](https://github.com/QwikDev/qwik/commit/810099008ff0468d5c531842e9588b52a4c09e34), [`ca477f8`](https://github.com/QwikDev/qwik/commit/ca477f86a8616a80ec278ae6db6c264d965f2e85), [`7404b3b`](https://github.com/QwikDev/qwik/commit/7404b3b79b33341176f0e57e7aafea564ea04f68), [`bc8487d`](https://github.com/QwikDev/qwik/commit/bc8487d62cbd2177fca11af830ac08ca3b267d5e), [`e10382a`](https://github.com/QwikDev/qwik/commit/e10382aba5a0db50891e9b072982f48d2d68a467), [`3f1ede7`](https://github.com/QwikDev/qwik/commit/3f1ede71c7b1a646ad6f9a86669eb8f387c153e8), [`b04c6b3`](https://github.com/QwikDev/qwik/commit/b04c6b3b95888b0db7df7ada33bfb5bbbda5dd19), [`d82733c`](https://github.com/QwikDev/qwik/commit/d82733cb95ddb5283a2e7ad051cbe2357cd3a35d)]:
  - @qwik.dev/core@2.0.0-beta.30

## 2.0.0-beta.29

### Major Changes

- BREAKING: The route configuration object has changed. The routes are now a more efficient trie structure and the config no longer includes `menus`. This should not impact you. (by [@wmertens](https://github.com/wmertens) in [#8414](https://github.com/QwikDev/qwik/pull/8414))

### Minor Changes

- ✨ SSG now runs in a separate process using Workers, and it can be re-run by running `server/run-ssg.js` (by [@wmertens](https://github.com/wmertens) in [#8414](https://github.com/QwikDev/qwik/pull/8414))

- ✨ eTag and in-memory cache for SSR pages. You can define an `eTag` property on your page modules, which will be used to generate an ETag header for the response, and which is checked before rendering the page, returning 304 if possible. (by [@wmertens](https://github.com/wmertens) in [#8414](https://github.com/QwikDev/qwik/pull/8414))
  If you define a `cacheKey` function on your page module, it will be used to generate a cache key for the page, which is used to store the rendered HTML in an in-memory cache. This allows for faster responses for pages that are expensive to render and do not change often. The cache can be cleared using the `clearSsrCache` function from the request handler middleware.

- ✨ Add `routeConfig` export as a unified alternative to separate `head`, `eTag`, and `cacheKey` exports (by [@wmertens](https://github.com/wmertens) in [#8414](https://github.com/QwikDev/qwik/pull/8414))

  The new `routeConfig` export groups all page-level configuration into a single export with the same resolution rules as `head` (static object or function). When a module exports `routeConfig`, separate `head`, `eTag`, and `cacheKey` exports on that module are ignored.

- ✨ Custom `404.tsx` error pages are now shown in dev mode, and you can now also create `error.tsx` pages for other HTTP status codes. (by [@wmertens](https://github.com/wmertens) in [#8414](https://github.com/QwikDev/qwik/pull/8414))
  Read the HTTP status with `useHttpStatus()`.

### Patch Changes

- fix(router): make sure css gets found on the correct module graph (by [@saboooor](https://github.com/saboooor) in [#8423](https://github.com/QwikDev/qwik/pull/8423))

- Updated dependencies []:
  - @qwik.dev/core@2.0.0-beta.29

## 2.0.0-beta.28

### Minor Changes

- ✨ the Vite environment API is now better supported. This means that you can build multiple environments simultaneously without Qwik having a problem, with `vite build --app`. (by [@wmertens](https://github.com/wmertens) in [#6903](https://github.com/QwikDev/qwik/pull/6903))

  However, Qwik Router adapters still require running `build.server` separately for now because they use a different vite configuration file.

  The minimum supported version of Vite is now 6.0.0.

- ✨ Hot Module Replacement (HMR) support. You now get instant updates in the browser when you change your source code, without losing state. This happens without forcing a resume at load, so everything is fast. (by [@wmertens](https://github.com/wmertens) in [#8421](https://github.com/QwikDev/qwik/pull/8421))
  The slight disadvantage is that all components now send their state during development (because now they can always rerender on the client). You can disable HMR and fall back to full page reloads by setting `{devTools: {hmr: false}}` in the `qwikVite()` plugin configuration.

### Patch Changes

- Updated dependencies [[`640e8d3`](https://github.com/QwikDev/qwik/commit/640e8d31dab44540adc0c15ea19c829e836a7c94), [`d304830`](https://github.com/QwikDev/qwik/commit/d30483000452f7df0df4ce34070039c80c4718f2)]:
  - @qwik.dev/core@2.0.0-beta.28

## 2.0.0-beta.27

### Patch Changes

- Updated dependencies [[`e8158b9`](https://github.com/QwikDev/qwik/commit/e8158b96be68e2423fcb3da4362e46920d6af03e), [`e8158b9`](https://github.com/QwikDev/qwik/commit/e8158b96be68e2423fcb3da4362e46920d6af03e), [`e8158b9`](https://github.com/QwikDev/qwik/commit/e8158b96be68e2423fcb3da4362e46920d6af03e)]:
  - @qwik.dev/core@2.0.0-beta.27

## 2.0.0-beta.26

### Minor Changes

- ✨ rewrite absolute url error will throw 400 instead of 500 (by [@Varixo](https://github.com/Varixo) in [#8389](https://github.com/QwikDev/qwik/pull/8389))

### Patch Changes

- 🐞🩹 Server-Timing header should be available in dev mode (by [@Varixo](https://github.com/Varixo) in [#8389](https://github.com/QwikDev/qwik/pull/8389))

- Updated dependencies [[`82edabf`](https://github.com/QwikDev/qwik/commit/82edabfedb59ef817ae2c37ae8e4e67dbee26a3f), [`827f389`](https://github.com/QwikDev/qwik/commit/827f38924a17bd6a5bc808fb61f791cb8ed1f6a0), [`a22a98d`](https://github.com/QwikDev/qwik/commit/a22a98d363fecec6da736cf1655ea9b5f27c19f4), [`f64f15f`](https://github.com/QwikDev/qwik/commit/f64f15f60ca7009dcf4101604ad9c58edd777e06)]:
  - @qwik.dev/core@2.0.0-beta.26

## 2.0.0-beta.25

### Patch Changes

- Updated dependencies [[`232a9f5`](https://github.com/QwikDev/qwik/commit/232a9f525d22fbcf4cbb10b954555d2051c1aec3), [`0ec8a0c`](https://github.com/QwikDev/qwik/commit/0ec8a0cb84fc42bbd79b145f511676fcf17db977), [`20a9d64`](https://github.com/QwikDev/qwik/commit/20a9d64169c9467627fc4d5e4a1d1f55dea83ade), [`cc7ac1c`](https://github.com/QwikDev/qwik/commit/cc7ac1c0391e01b01e6768b1fe92c2c0da9b2327), [`dc3c216`](https://github.com/QwikDev/qwik/commit/dc3c216b80236c00d2efc6b72ef82ce53030b147)]:
  - @qwik.dev/core@2.0.0-beta.25

## 2.0.0-beta.24

### Patch Changes

- Updated dependencies [[`a986de2`](https://github.com/QwikDev/qwik/commit/a986de20bde8489bf41e8d543754b0cf228dbd86), [`d36a103`](https://github.com/QwikDev/qwik/commit/d36a1031a123b7fa39db1193f1b92d0468f30b68), [`37fa0a7`](https://github.com/QwikDev/qwik/commit/37fa0a7437886d1d236e9099b04c4af9cef3aee6), [`59fadcf`](https://github.com/QwikDev/qwik/commit/59fadcf8f8edf5b309762c3aa3b3feba3bfc4d3d), [`37cb49e`](https://github.com/QwikDev/qwik/commit/37cb49e2418c4bfbc97cf27791e71fc34966d84d), [`fb5c9f3`](https://github.com/QwikDev/qwik/commit/fb5c9f39f732b1ca7986108bcc559e9601df93a9), [`adc03b1`](https://github.com/QwikDev/qwik/commit/adc03b1caa82ea3f9b43541e7f20a976cb1a5641), [`7d4f8ae`](https://github.com/QwikDev/qwik/commit/7d4f8aec6e4267f48c96c801a5587f6ee358b842), [`bedef2e`](https://github.com/QwikDev/qwik/commit/bedef2e8ef9f72efd0634c4f562005be90911232)]:
  - @qwik.dev/core@2.0.0-beta.24

## 2.0.0-beta.23

### Patch Changes

- Updated dependencies []:
  - @qwik.dev/core@2.0.0-beta.23

## 2.0.0-beta.22

### Patch Changes

- Updated dependencies [[`93636f3`](https://github.com/QwikDev/qwik/commit/93636f3a41c1c37c2d2199be1cf1fbb0979a6d70), [`efa0a01`](https://github.com/QwikDev/qwik/commit/efa0a0110098fa6aa9a6c917779901cb6001a451), [`6f9200a`](https://github.com/QwikDev/qwik/commit/6f9200a38647fc02b230fd1ca4a44b74c9b5b177)]:
  - @qwik.dev/core@2.0.0-beta.22

## 2.0.0-beta.21

### Patch Changes

- Updated dependencies [[`831947d`](https://github.com/QwikDev/qwik/commit/831947d3528de7afa48876b90beaf5b826e64595)]:
  - @qwik.dev/core@2.0.0-beta.21

## 2.0.0-beta.20

### Patch Changes

- 🐞🩹 ignore .well-known path (by [@Varixo](https://github.com/Varixo) in [#8295](https://github.com/QwikDev/qwik/pull/8295))

- Updated dependencies [[`fc0e457`](https://github.com/QwikDev/qwik/commit/fc0e457ed6214f7e6781e6731f7ffe508973acea), [`835ebdf`](https://github.com/QwikDev/qwik/commit/835ebdfa75bdf05b1d14db5310fda99e57551426), [`98ec1f7`](https://github.com/QwikDev/qwik/commit/98ec1f7fe2a5d120cd83df430f7a5c84b0810298)]:
  - @qwik.dev/core@2.0.0-beta.20

## 2.0.0-beta.19

### Patch Changes

- Updated dependencies [[`ef7f3be`](https://github.com/QwikDev/qwik/commit/ef7f3bed4f5d89e0ff5bb06a6e185ec45e48f9fc)]:
  - @qwik.dev/core@2.0.0-beta.19

## 2.0.0-beta.18

### Patch Changes

- 🐞🩹 navigate to new page even if transition is failed (by [@Varixo](https://github.com/Varixo) in [#8271](https://github.com/QwikDev/qwik/pull/8271))

- Updated dependencies [[`4fdff10`](https://github.com/QwikDev/qwik/commit/4fdff105ba29c4a2793fcc196cee283a7d709cd5), [`a4ae2ef`](https://github.com/QwikDev/qwik/commit/a4ae2ef19d2802dd3afa2ddf7c7e6b8431198e36), [`5f9af9e`](https://github.com/QwikDev/qwik/commit/5f9af9e95f522d74d72fe6c6df680ac95618f829), [`e83a97d`](https://github.com/QwikDev/qwik/commit/e83a97d7bdf799b1510a352b90b6f44b25af11f9), [`68e723a`](https://github.com/QwikDev/qwik/commit/68e723ae5526064813c95072f9a18e1af23e90cb), [`8829960`](https://github.com/QwikDev/qwik/commit/88299606d7977ae54d4d4e131472812cf3ed6bdb), [`d92665e`](https://github.com/QwikDev/qwik/commit/d92665e800b55ec2fef7f06c9cca317bb8c79493), [`6e73033`](https://github.com/QwikDev/qwik/commit/6e7303326759a9ecafa27e63adf6ac01f09fc6c9), [`0ce16bc`](https://github.com/QwikDev/qwik/commit/0ce16bc17836ae02ce210783dc78350980ec9e98), [`f0dbc1c`](https://github.com/QwikDev/qwik/commit/f0dbc1c64048ad5157cae42dc34494fa4b8d1010), [`7606dbe`](https://github.com/QwikDev/qwik/commit/7606dbe570ee0e97a2d26d0b0f69d3e499ea83b5), [`e8ffc2b`](https://github.com/QwikDev/qwik/commit/e8ffc2b0cd7725ffa8f57f9d03aa33ed05de7ac0), [`df3ed1a`](https://github.com/QwikDev/qwik/commit/df3ed1acbe8b818bf20ee4ec1a4ef7ac35e57843), [`253d190`](https://github.com/QwikDev/qwik/commit/253d1905e0dde9f8c363ac2dfd9835201d8b3db9), [`8e6f545`](https://github.com/QwikDev/qwik/commit/8e6f545576e49a989fb7f28f439658cd98866fb0)]:
  - @qwik.dev/core@2.0.0-beta.18

## 2.0.0-beta.17

### Patch Changes

- Updated dependencies [[`5680f10`](https://github.com/QwikDev/qwik/commit/5680f109180bae1028fd2589f2ecbde655ace6c0), [`d1d9c65`](https://github.com/QwikDev/qwik/commit/d1d9c65f44c928597b95ef3d2ec7afc0c7ae904d), [`7f1aaa2`](https://github.com/QwikDev/qwik/commit/7f1aaa2a97e0944ac032e3753641272f7bccc9ec), [`d7b141d`](https://github.com/QwikDev/qwik/commit/d7b141d91b74af8187e2f6a19e74bb8ce7391d17)]:
  - @qwik.dev/core@2.0.0-beta.17

## 2.0.0-beta.16

### Patch Changes

- Updated dependencies [[`27d4724`](https://github.com/QwikDev/qwik/commit/27d4724ba25197862fcf398c42ab65d033aa30e0)]:
  - @qwik.dev/core@2.0.0-beta.16

## 2.0.0-beta.15

### Patch Changes

- Updated dependencies [[`8af7775`](https://github.com/QwikDev/qwik/commit/8af7775a53c2ddb952b04360a79106b5c500b822), [`1fc309c`](https://github.com/QwikDev/qwik/commit/1fc309cc59227aa4913e70c0749e0c2aacc190db), [`23b3dcd`](https://github.com/QwikDev/qwik/commit/23b3dcddc25a1988ec96c024acd71e2a931edff4), [`86e3a98`](https://github.com/QwikDev/qwik/commit/86e3a98a4ee8fb53ffe0c26bf2788749ed949ff6), [`9627e22`](https://github.com/QwikDev/qwik/commit/9627e2211e07754f57dfb58aeabea96a47b58cfe), [`f026a32`](https://github.com/QwikDev/qwik/commit/f026a326ad2914a4e124602b6d491323928ffb73), [`12fee1f`](https://github.com/QwikDev/qwik/commit/12fee1f322a4645105acb9dc9522ff48f3b10291), [`dce9976`](https://github.com/QwikDev/qwik/commit/dce9976fb80a9d9f5f4e2a6f862c712c24993223)]:
  - @qwik.dev/core@2.0.0-beta.15

## 2.0.0-beta.14

### Major Changes

- BREAKING: the CJS/UMD builds have been removed; ESM is well-supported everywhere and allows better optimizations. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#8103](https://github.com/QwikDev/qwik/pull/8103))

### Minor Changes

- ✨ extend routeLoader$ signal type and eslint rule (by [@Varixo](https://github.com/Varixo) in [#8126](https://github.com/QwikDev/qwik/pull/8126))

### Patch Changes

- Updated dependencies [[`2d69c94`](https://github.com/QwikDev/qwik/commit/2d69c9421bb5dd81aa884def45d5059e2bd8c31f), [`d8767fb`](https://github.com/QwikDev/qwik/commit/d8767fb3ff186446aa7254047c28ee2292133c63), [`3bbd3d8`](https://github.com/QwikDev/qwik/commit/3bbd3d8040b6bf12e62b1e92570ec34df7ea5a72), [`e20e531`](https://github.com/QwikDev/qwik/commit/e20e53148d59dd370774552b4bfb69129547523e), [`022969a`](https://github.com/QwikDev/qwik/commit/022969ace44a07a40ab73daeae0e414fc3200ba9), [`0c81e2a`](https://github.com/QwikDev/qwik/commit/0c81e2aecffea24e2539a7750fcddb9547f2d863), [`a369eeb`](https://github.com/QwikDev/qwik/commit/a369eebb2637fbd46ca13960277e9c45f41422b7), [`0a69921`](https://github.com/QwikDev/qwik/commit/0a69921049732b732d39bc36824ab1f11d68c21e), [`dd12f2f`](https://github.com/QwikDev/qwik/commit/dd12f2f7df28ef4cc480a01498b0c573307b2644)]:
  - @qwik.dev/core@2.0.0-beta.14

## 2.0.0-beta.13

### Patch Changes

- Updated dependencies [[`bd53d10`](https://github.com/QwikDev/qwik/commit/bd53d109adfee68209c512a714c26da4202d8c7e), [`2c85df4`](https://github.com/QwikDev/qwik/commit/2c85df498514334be05e5a86fe27557195db7f65), [`822feb0`](https://github.com/QwikDev/qwik/commit/822feb0a8258c56c407c75508a2f8f19ad8e2a31), [`e1ca73e`](https://github.com/QwikDev/qwik/commit/e1ca73eaa230eb012f77f6ffa77a943e4d65f22f), [`2403f6a`](https://github.com/QwikDev/qwik/commit/2403f6a38aa9e45a4a068bd237c72375e6db61db)]:
  - @qwik.dev/core@2.0.0-beta.13

## 2.0.0-beta.12

### Minor Changes

- ✨ if a server$ function throws an error that is not a `ServerError`, it will now log the error on the server (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7826](https://github.com/QwikDev/qwik/pull/7826))

### Patch Changes

- ✨ withLocale() uses AsyncLocalStorage for server-side requests when available. This allows async operations to retain the correct locale context. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7826](https://github.com/QwikDev/qwik/pull/7826))

- Updated dependencies [[`3167c1f`](https://github.com/QwikDev/qwik/commit/3167c1fca733f64d50a182ab8e3a22408728c4b5), [`dbd78f6`](https://github.com/QwikDev/qwik/commit/dbd78f6ecfcd7f2d87658e59200455ca3b0436f7), [`5ffe97c`](https://github.com/QwikDev/qwik/commit/5ffe97c8f0b17a33679f9a51f81903d242ef6653), [`d48c3d2`](https://github.com/QwikDev/qwik/commit/d48c3d2f466be1cc5f3fbcce6d827178f81be497), [`96514d3`](https://github.com/QwikDev/qwik/commit/96514d365a1f410e55859652272e21afa75d516c), [`bdc690d`](https://github.com/QwikDev/qwik/commit/bdc690ddfdf89caf63b83132d029ea1b90947f6f), [`0793bb4`](https://github.com/QwikDev/qwik/commit/0793bb42ecc65aae4e5ad90b2421cbc43b7fbe1c), [`66a3cc8`](https://github.com/QwikDev/qwik/commit/66a3cc81b14d6a4c3e6487fb4199be0c3a8fc8e5), [`4794f2a`](https://github.com/QwikDev/qwik/commit/4794f2a5342a64d5b85284f5d14ca7a2740be156), [`3167c1f`](https://github.com/QwikDev/qwik/commit/3167c1fca733f64d50a182ab8e3a22408728c4b5), [`117116d`](https://github.com/QwikDev/qwik/commit/117116db64649e9686c0382229704acc33d8ec5f), [`74c570c`](https://github.com/QwikDev/qwik/commit/74c570c22436cbd5417ae4036f309ccdb3d72dc4), [`7d809e7`](https://github.com/QwikDev/qwik/commit/7d809e7471d655f9fceda0b9ecd9f0a3973dc87f)]:
  - @qwik.dev/core@2.0.0-beta.12

## 2.0.0-beta.11

### Major Changes

- 💥 Breaking (slightly): The order of head export merging has been slightly. Plain objects now override outer ones. Functions still are run inner-first. (by [@wmertens](https://github.com/wmertens) in [#7970](https://github.com/QwikDev/qwik/pull/7970))

### Patch Changes

- 🐞🩹 trim script added by vite in dev mode (by [@Varixo](https://github.com/Varixo) in [#7981](https://github.com/QwikDev/qwik/pull/7981))

- Updated dependencies [[`ceaa368`](https://github.com/QwikDev/qwik/commit/ceaa36852711ca0fdf9045cea039bec6ac24a560), [`0581cba`](https://github.com/QwikDev/qwik/commit/0581cba3d902af54434230357d870481d99d626e), [`991cec0`](https://github.com/QwikDev/qwik/commit/991cec0ba8ede1782e26ac9c25061855a9e6f07c)]:
  - @qwik.dev/core@2.0.0-beta.11

## 2.0.0-beta.10

### Minor Changes

- ✨ split Qwik Core and Router dev experience. Core now only adjusts the html using the Vite hook for it, so it can work in any environment or client-only. You can make a Qwik application client-only by running `qwik add csr` now. (by [@wmertens](https://github.com/wmertens) in [#7890](https://github.com/QwikDev/qwik/pull/7890))
- ✨ Qwik Route now runs dev mode using the node middleware, which is the same as production, and can now hot-reload when routes are added. It does this by transforming the response while it streams to add the dev scripts. This opens the door for Vite Environment support.
- ✨ `qwikVite()` SSR builds now reads the manifest from the client build whenever possible. You can still pass in the manifest yourself if needed.
- 🐞🩹 Qwik Router's Vite plugin no longer imports Qwik Core, a cause of duplicate imports in dev and preview mode.
- 🐞🩹 Sometimes, SSG hangs after completion. The cause is still unknown, but now there is a workaround by forcing the process to exit after SSG is done.

### Patch Changes

- Updated dependencies [[`60ffa2e`](https://github.com/QwikDev/qwik/commit/60ffa2ee21090ffc3d4d2bb6eaaf6d7e33089286), [`68ca2ef`](https://github.com/QwikDev/qwik/commit/68ca2ef1ba73c2d12cbb98196675b105bdd2531e)]:
  - @qwik.dev/core@2.0.0-beta.10

## 2.0.0-beta.9

### Patch Changes

- 🐞🩹 trigger params change after navigation (by [@Varixo](https://github.com/Varixo) in [#7816](https://github.com/QwikDev/qwik/pull/7816))

## 2.0.0-beta.8

### Patch Changes

- 🐞🩹 Zod validator uses defined locale for the current request (by [@knoid](https://github.com/knoid) in [#7804](https://github.com/QwikDev/qwik/pull/7804))

## 2.0.0-beta.7

### Minor Changes

- ✨ useQwikRouter() hook replaces QwikRouterProvider. This gives access to the context immediately and is slightly more efficient. (by [@wmertens](https://github.com/wmertens) in [#7731](https://github.com/QwikDev/qwik/pull/7731))

- ✨ add `DocumentHeadTags` component and make the `head.styles` and `head.scripts` types more like the `head.meta` and `head.links` types. (by [@wmertens](https://github.com/wmertens) in [#7775](https://github.com/QwikDev/qwik/pull/7775))

- ✨ `createRenderer()` wraps the `renderToStream()` function with Qwik Router types, for nicer `entry.ssr` files. (by [@wmertens](https://github.com/wmertens) in [#7770](https://github.com/QwikDev/qwik/pull/7770))

- ✨ You can now put `documentHead` into the rendering functions as part of the `serverData` option. This is useful for passing title, meta tags, scripts, etc. to the `useDocumentHead()` hook from within the server. (by [@wmertens](https://github.com/wmertens) in [#7770](https://github.com/QwikDev/qwik/pull/7770))

## 2.0.0-beta.6

### Minor Changes

- ✨ qwikRouter middleware no longer needs qwikRouterConfig, it handles it internally (by [@wmertens](https://github.com/wmertens) in [#7748](https://github.com/QwikDev/qwik/pull/7748))

- 🐞🩹 the SSR internal build imports `@qwik-router-not-found-paths` and `@qwik-router-static-paths` are no longer used. Instead, the data is embedded directly. This might be a breaking change for some users that forked an adapter, in that case just remove the imports. (by [@wmertens](https://github.com/wmertens) in [#7755](https://github.com/QwikDev/qwik/pull/7755))

### Patch Changes

- Bugfix - rename the view transition type in CSS to prevent default view transition on SPA navigation (by [@GrandSchtroumpf](https://github.com/GrandSchtroumpf) in [#7713](https://github.com/QwikDev/qwik/pull/7713))

- 🐞🩹 getting invoke context for loaders in production (by [@Varixo](https://github.com/Varixo) in [#7730](https://github.com/QwikDev/qwik/pull/7730))

- ✨ Server output chunk files are now under their own build/ subdir, like the client build. This makes it easier to override the chunk filenames. This is possible because the Router metadata files are now an earlier part of the build process. (by [@wmertens](https://github.com/wmertens) in [#7748](https://github.com/QwikDev/qwik/pull/7748))

## 2.0.0-beta.5

### Patch Changes

- 🐞🩹 adding popstate and scroll event for SPA navigation (by [@Varixo](https://github.com/Varixo) in [#7706](https://github.com/QwikDev/qwik/pull/7706))

- 🐞🩹 nested not serialized loaders (by [@Varixo](https://github.com/Varixo) in [#7704](https://github.com/QwikDev/qwik/pull/7704))

## 2.0.0-beta.4

### Minor Changes

- ✨ implement route loaders serialization RFC with the correct "data shaken" (by [@Varixo](https://github.com/Varixo) in [#7466](https://github.com/QwikDev/qwik/pull/7466))

## 2.0.0-beta.3

## 2.0.0-beta.2

## 2.0.0-beta.1

### Patch Changes

- Implement View Transition on SPA navigation (by [@GrandSchtroumpf](https://github.com/GrandSchtroumpf) in [#7391](https://github.com/QwikDev/qwik/pull/7391))

## 2.0.0-alpha.10

## 2.0.0-alpha.9

## 2.0.0-alpha.8

### Patch Changes

- 🐞🩹 using routeLoader$ result as component prop (by [@Varixo](https://github.com/Varixo) in [#7384](https://github.com/QwikDev/qwik/pull/7384))

## 2.0.0-alpha.7

## 2.0.0-alpha.6

## 2.0.0-alpha.5

## 2.0.0-alpha.4

## 2.0.0-alpha.3

## 2.0.0-alpha.2

## 2.0.0-alpha.1

## 2.0.0-alpha.0

### Major Changes

- Renamed "Qwik City" to "Qwik Router" and package to "@qwik.dev/router" (by [@shairez](https://github.com/shairez) in [#7008](https://github.com/QwikDev/qwik/pull/7008))

## 1.19.0

### Minor Changes

- ✨ allow mocking route loaders & actions in `QwikCityMockProvider` (by [@alexismch](https://github.com/alexismch) in [#8102](https://github.com/QwikDev/qwik/pull/8102))

### Patch Changes

- 🐞🩹 qwik-city spa routeStateInternal and routeLocation url origins mismatch (by [@maiieul](https://github.com/maiieul) in [#8234](https://github.com/QwikDev/qwik/pull/8234))

- feat(qwik-city): add getOrigin option to QwikCityBunOptions and QwikCityDenoOptions for improved URL handling (by [@JerryWu1234](https://github.com/JerryWu1234) in [#8251](https://github.com/QwikDev/qwik/pull/8251))

- Make RequestEvents readonly instead of frozen (by [@DustinJSilk](https://github.com/DustinJSilk) in [#8135](https://github.com/QwikDev/qwik/pull/8135))

## 1.18.0

### Patch Changes

- execute cleanup cb for all component tree while calling dispose.cleanup method returned by render fn (by [@sashkashishka](https://github.com/sashkashishka) in [#8164](https://github.com/QwikDev/qwik/pull/8164))

## 1.17.2

### Patch Changes

- 🐞🩹 history behavior in some edge cases has been brought inline with the E2E tests that were accidentally disabled. (the tests can't be disabled any more either) (by [@wmertens](https://github.com/wmertens) in [`206f3e0`](https://github.com/QwikDev/qwik/commit/206f3e07caad5a5736f160c09a618f348896860d))

- 🐞🩹 SPA routing is broken unless origin matches value in in vite.config #8093 (by [@termermc](https://github.com/termermc) in [#8097](https://github.com/QwikDev/qwik/pull/8097))

  If the SSG origin was set to `localhost:3000` and a user visited from `127.0.0.1:3000`, SPA routing would be broken.

  Internally, useNavigate's context provider `goto` checks the new destination with the last route location. If the
  origin is different, it just does a normal browser navigation. This makes sense; links to other origins cannot use
  SPA routing. However, the initial route it compares was using an origin that came from the server environment.

  Now, the first navigation will set that initial route to the browser's actual href, eliminating the erroneous
  origin mismatch for SPA navigations.

- 🐞🩹 `this` in various Qwik-City handlers is now `RequestEvent` again. (by [@wmertens](https://github.com/wmertens) in [#8111](https://github.com/QwikDev/qwik/pull/8111))

## 1.17.1

### Patch Changes

- 🐞🩹 `zod` is now imported as `import * as z from 'zod'`, which vastly improves bundling. The Insights app client code reduced by 12kB. (by [@wmertens](https://github.com/wmertens) in [#8042](https://github.com/QwikDev/qwik/pull/8042))

## 1.17.0

### Patch Changes

- 🐞🩹 SSG sometimes hangs after completion, now we forcibly exit the SSG process when this happens. (by [@wmertens](https://github.com/wmertens) in [#7957](https://github.com/QwikDev/qwik/pull/7957))

- 🐞🩹 return 404 for missing /build/ files. (by [@gioboa](https://github.com/gioboa) in [#7914](https://github.com/QwikDev/qwik/pull/7914))

- 🐞🩹 redirecting internal q-data.json requests will keep the q-data.json suffix so that the client can still fetch the correct one (by [@wmertens](https://github.com/wmertens) in [#7988](https://github.com/QwikDev/qwik/pull/7988))

- 🐞🩹 solve type error when using async \_resolved function (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7426](https://github.com/QwikDev/qwik/pull/7426))

- 🐞🩹 while prefetching Link data, don't navigate to captive portals (by [@wmertens](https://github.com/wmertens) in [#7988](https://github.com/QwikDev/qwik/pull/7988))

## 1.16.1

### Patch Changes

- 🐞🩹 fix behaviour of checkOrigin: "lax-proto" in createQwikCity (by [@asaharan](https://github.com/asaharan) in [#7865](https://github.com/QwikDev/qwik/pull/7865))

- 🛠 Add check-client command to verify bundle freshness (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7517](https://github.com/QwikDev/qwik/pull/7517))

- 🐞🩹 return 404 with invalid URL. (by [@gioboa](https://github.com/gioboa) in [#7902](https://github.com/QwikDev/qwik/pull/7902))

- ✨ All qwik packages are now marked as side effect free in their package.json. This should remove a few unecessary empty imports added by rollup and then not tree-shaken like `import "./preloader.js"`. (by [@maiieul](https://github.com/maiieul) in [#7908](https://github.com/QwikDev/qwik/pull/7908))

- ✨ SPA Link navigation now preloads the next route bundles on click with maximum probability, speeding up SPA navigation. (by [@maiieul](https://github.com/maiieul) in [#7849](https://github.com/QwikDev/qwik/pull/7849))

- 🐞🩹 Your service-worker.js won't be unregistered anymore if you added custom logic to it. (by [@maiieul](https://github.com/maiieul) in [#7872](https://github.com/QwikDev/qwik/pull/7872))

  > Note: Qwik 1.14.0 and above now use `<link rel="modulepreload">` by default. If you didn't add custom service-worker logic, you should remove your service-worker.ts file(s) for the `ServiceWorkerRegister` Component to actually unregister the service-worker.js and delete its related cache. Make sure to keep the `ServiceWorkerRegister` Component in your app (without any service-worker.ts file) as long as you want to unregister the service-worker.js for your users.

## 1.16.0

### Minor Changes

- ✨ bump Vite to v7 (by [@gioboa](https://github.com/gioboa) in [#7762](https://github.com/QwikDev/qwik/pull/7762))

### Patch Changes

- 🐞🩹 Keeping the service worker components now properly unregisters them. (by [@maiieul](https://github.com/maiieul) in [#7781](https://github.com/QwikDev/qwik/pull/7781))

- 🐞🩹 redirects no longer take their parent layout's Cache-Control value by default and are instead set to `no-store`. This prevents issues in redirection logic. We might introduce another API to enable caching redirects in the future. (by [@maiieul](https://github.com/maiieul) in [#7811](https://github.com/QwikDev/qwik/pull/7811))

- 🐞🩹 Keeping the service worker components now also removes their associated Cache storage. (by [@maiieul](https://github.com/maiieul) in [#7782](https://github.com/QwikDev/qwik/pull/7782))

## 1.15.0

### Minor Changes

- ✨ Added rewrite() to the RequestEvent object. It works like redirect but does not change the URL, (by [@omerman](https://github.com/omerman) in [#7562](https://github.com/QwikDev/qwik/pull/7562))
  think of it as an internal redirect.

  Example usage:

  ```ts
  export const onRequest: RequestHandler = async ({ url, rewrite }) => {
    if (url.pathname.includes('/articles/the-best-article-in-the-world')) {
      const artistId = db.getArticleByName('the-best-article-in-the-world');

      // Url will remain /articles/the-best-article-in-the-world, but under the hood,
      // will render /articles/${artistId}
      throw rewrite(`/articles/${artistId}`);
    }
  };
  ```

### Patch Changes

- 🐞🩹 Change Content-Type header in qwik requests to respect RFC 7231 (by [@joaomaridalho](https://github.com/joaomaridalho) in [#7690](https://github.com/QwikDev/qwik/pull/7690))

- 🐞🩹 link/useNavigate with query params don't override loader/middleware redirect with query params anymore. (by [@maiieul](https://github.com/maiieul) in [#7733](https://github.com/QwikDev/qwik/pull/7733))

- 🐞🩹 allow cross-protocol requests from the same domain (by [@gioboa](https://github.com/gioboa) in [#7693](https://github.com/QwikDev/qwik/pull/7693))

- 🛠 update devDependencies and configurations (by [@JerryWu1234](https://github.com/JerryWu1234) in [#7695](https://github.com/QwikDev/qwik/pull/7695))

- 🐞🩹 Duplicate ServerError class during dev mode (by [@wmertens](https://github.com/wmertens) in [#7724](https://github.com/QwikDev/qwik/pull/7724))

## 1.14.1

## 1.14.0

### Minor Changes

- 🐞🩹 qwik-city no longer forces `q-data.json` downloads, instead relying on the cache headers. This means that you have to make sure your `q-data.json` is served with `Cache-Control` headers that suit you. That file contains all the information about the route and is read for each qwik-city navigation. By default the data is cached for one hour. (by [@wmertens](https://github.com/wmertens) in [#7537](https://github.com/QwikDev/qwik/pull/7537))

- 🛠 the service workers have been deprecated and replaced with entries that unregister them. If you have it enabled in production, you can remove it after a while once you are sure all your users have the new version. (by [@wmertens](https://github.com/wmertens) in [#7453](https://github.com/QwikDev/qwik/pull/7453))

### Patch Changes

- 🐞🩹 linting errors which were previously being ignored across the monorepo. (by [@better-salmon](https://github.com/better-salmon) in [#7418](https://github.com/QwikDev/qwik/pull/7418))

- 🐞🩹 Link SPA subsequent navigation now properly prefetch the next routes. (by [@maiieul](https://github.com/maiieul) in [#7590](https://github.com/QwikDev/qwik/pull/7590))

- 🐞🩹 SPA Link now handle subsequent onQVisible$ passed as props. (by [@maiieul](https://github.com/maiieul) in [#7612](https://github.com/QwikDev/qwik/pull/7612))

## 1.13.0

### Minor Changes

- 🐞🩹 server$ errors can be caught by @plugin middleware (by [@DustinJSilk](https://github.com/DustinJSilk) in [#7185](https://github.com/QwikDev/qwik/pull/7185))

- refactor: Error types are standardised across server$ functions and routeLoaders (by [@DustinJSilk](https://github.com/DustinJSilk) in [#7185](https://github.com/QwikDev/qwik/pull/7185))

- ✨ 499 is now a valid status code (by [@DustinJSilk](https://github.com/DustinJSilk) in [#7185](https://github.com/QwikDev/qwik/pull/7185))

- 🐞🩹 server$ functions now correctly throw 4xx errors on the client (by [@DustinJSilk](https://github.com/DustinJSilk) in [#7185](https://github.com/QwikDev/qwik/pull/7185))

### Patch Changes

- 🐞🩹 Error boundary `ErrorBoundary` and fix `useErrorBoundary` (by [@damianpumar](https://github.com/damianpumar) in [#7342](https://github.com/QwikDev/qwik/pull/7342))

- 🐞🩹 Write Response object in the send request event even on redirects (by [@nelsonprsousa](https://github.com/nelsonprsousa) in [#7422](https://github.com/QwikDev/qwik/pull/7422))

## 1.12.1

### Patch Changes

- 🐞🩹 MDX content now accepts a prop of type `components` that lets you use your own custom components (by [@double-thinker](https://github.com/double-thinker) in [#7277](https://github.com/QwikDev/qwik/pull/7277))

  To add custom components to your MDX content, you can now do this:

  ```tsx
  // routes/example/index.tsx
  import Content from './markdown.mdx';
  import MyComponent from '../../components/my-component/my-component';
  import { component$ } from '@builder.io/qwik';

  export default component$(() => <Content components={{ MyComponent }} />);
  ```

  You can also use props in JS expressions. See https://mdxjs.com/docs/using-mdx/#props

- 🐞🩹 mdx not rendering (by [@shairez](https://github.com/shairez) in [#7168](https://github.com/QwikDev/qwik/pull/7168))

- 📃 added a "Qwik for Mobile" guide to build iOS and Android Qwik apps (by [@srapport](https://github.com/srapport) in [#7205](https://github.com/QwikDev/qwik/pull/7205))

- 🐞🩹 some qrls weren't fetched correctly on page load (by [@shairez](https://github.com/shairez) in [#7286](https://github.com/QwikDev/qwik/pull/7286))

## 1.12.0

### Patch Changes

- 🐞🩹 the previous URL now is undefined on first render. (by [@damianpumar](https://github.com/damianpumar) in [#7082](https://github.com/QwikDev/qwik/pull/7082))

- 🐞🩹 server$ functions now correctly throw errors for > 500 error codes (by [@DustinJSilk](https://github.com/DustinJSilk) in [#7078](https://github.com/QwikDev/qwik/pull/7078))

## 1.11.0

## 1.10.0

### Patch Changes

- 🐞🩹 MDX content no longer ignores Layout components. See [the MDX docs](https://mdxjs.com/docs/using-mdx/#layout) for more information. (by [@danielvaijk](https://github.com/danielvaijk) in [#6845](https://github.com/QwikDev/qwik/pull/6845))

- 🐞🩹 SSG errors now show the path that failed (by [@wmertens](https://github.com/wmertens) in [#6998](https://github.com/QwikDev/qwik/pull/6998))

- 🐞🩹 Fixed action redirect regression where searchParams were appended (by [@brandonpittman](https://github.com/brandonpittman) in [#6927](https://github.com/QwikDev/qwik/pull/6927))

- 🐞🩹 Redirect, error, and fail request events no longer forcefully delete user-defined Cache-Control HTTP header value. (by [@nelsonprsousa](https://github.com/nelsonprsousa) in [#6991](https://github.com/QwikDev/qwik/pull/6991))

- 🐞🩹 `vite` is now a peer dependency of `qwik`, `qwik-city`, `qwik-react` and `qwik-labs`, so that there can be no duplicate imports. This should not have consequences, since all apps also directly depend on `vite`. (by [@wmertens](https://github.com/wmertens) in [#6945](https://github.com/QwikDev/qwik/pull/6945))

- 🐞🩹 Fixed MDX layout default export being ignored by transformer. (by [@danielvaijk](https://github.com/danielvaijk) in [#6845](https://github.com/QwikDev/qwik/pull/6845))

- 🐞🩹 Prevent unexpected caching for q-data.json (by [@genki](https://github.com/genki) in [#6808](https://github.com/QwikDev/qwik/pull/6808))

- 🐞🩹 Multiple rewrite routes pointing to the same route is no longer an error. (by [@JerryWu1234](https://github.com/JerryWu1234) in [#6970](https://github.com/QwikDev/qwik/pull/6970))

## 1.9.1

### Patch Changes

- ✨ Experimental feature - `noSPA`. (by [@wmertens](https://github.com/wmertens) in [#6937](https://github.com/QwikDev/qwik/pull/6937))
  This disables history patching, slightly reducing code size and startup time. Use this when your application is MPA only, meaning you don't use the Link component. To enable this, add it to the `experimental` array of the `qwikVite` plugin (not the `qwikCity` plugin).

## 1.9.0

### Minor Changes

- ✨ **(EXPERIMENTAL)** valibot$ validator and a fix for zod$ types. (by [@fabian-hiller](https://github.com/fabian-hiller) in [#6752](https://github.com/QwikDev/qwik/pull/6752))

  To use it, you need to pass `experimental: ['valibot']` as an option to the `qwikVite` plugin as such:

  ```ts
  // vite.config.ts

  export default defineConfig(({ command, mode }): UserConfig => {
    return {
      plugins: [
        // ... other plugins like qwikCity() etc
        qwikVite({
          experimental: ['valibot']
          // ... other options
        }),

      ],
      // ... rest of the config
    };
  }

  ```

- ✨ **(EXPERIMENTAL)** `usePreventNavigate` lets you prevent navigation while your app's state is unsaved. It works asynchronously for SPA navigation and falls back to the browser's default dialogs for other navigations. To use it, add `experimental: ['preventNavigate']` to your `qwikVite` options. (by [@wmertens](https://github.com/wmertens) in [#6825](https://github.com/QwikDev/qwik/pull/6825))

### Patch Changes

- 🐞🩹 added .ico to be detected by isStaticFile (by [@intellix](https://github.com/intellix) in [#6860](https://github.com/QwikDev/qwik/pull/6860))

- 🐞🩹 fixed delays caused from inefficient Service Worker prefetching (buffering) (by [@shairez](https://github.com/shairez) in [#6863](https://github.com/QwikDev/qwik/pull/6863))

## 1.8.0

## 1.7.3

## 1.7.2

### Patch Changes

- - built files are now under dist/ or lib/. All tools that respect package export maps should just work. (by [@wmertens](https://github.com/wmertens) in [#6715](https://github.com/QwikDev/qwik/pull/6715))
    If you have trouble with Typescript, ensure that you use `moduleResolution: "Bundler"` in your `tsconfig.json`.
  - `@qwik.dev/core` no longer depends on `undici`

- During dev mode, qwik-city will no longer serve files from `dist/`, which are very likely to be stale/incorrect. Furthermore, query parameters are taken into account when serving files (like production servers would do). (by [@wmertens](https://github.com/wmertens) in [#6694](https://github.com/QwikDev/qwik/pull/6694))

- qwik-city is now more careful about redirects after requesting routeLoader data (by [@wmertens](https://github.com/wmertens) in [#6740](https://github.com/QwikDev/qwik/pull/6740))

- strip internal search parameters in canonical URLs (by [@wmertens](https://github.com/wmertens) in [#6694](https://github.com/QwikDev/qwik/pull/6694))

- Support entry.ts routes in dev mode now that dist/ is no longer served, and special-case `repl-sw.js` in the docs. (by [@wmertens](https://github.com/wmertens) in [#6706](https://github.com/QwikDev/qwik/pull/6706))
